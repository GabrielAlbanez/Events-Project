"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowRight, Check, Laptop, PartyPopper, Search, Ticket, X, type LucideIcon } from "lucide-react";
import { DayMonthBlock } from "@/components/MyComponents/home/discoveryVisuals";
import { cleanOptions, guardSearch } from "@/lib/ai/searchGuard";
import { understandSearch } from "@/lib/ai/searchLocal";
import { differenceLabel, type NearMatch } from "@/lib/ai/searchMatch";
import type { SearchIntent } from "@/types/ai";
import { isAiResult } from "./AiSearchBox";
import { SearchAlertButton } from "./SearchAlertButton";
import styles from "./EventMapAiSearch.module.css";

type EventMapAiSearchProps = {
  /** Categories and cities of the loaded agenda, so the AI only picks real ones. */
  categories: string[];
  cities: string[];
  /** True while the agenda or the visitor's location is still loading. */
  pending: boolean;
  /** Events the home filters show now. */
  resultCount: number;
  /** Applies the understood intent to the existing home filters. */
  onApply: (intent: SearchIntent) => void;
  /** Takes the visitor to the results; resolves when they are on screen. */
  onReveal: () => Promise<void>;
  /** Real events closest to a search that found nothing. */
  findNear: (intent: SearchIntent) => NearMatch[];
  onClear: () => void;
};

/** Each phase is a real moment of the search: request in flight, filters on the agenda, results coming on screen. */
type Phase = "idle" | "interpreting" | "finding" | "organizing";
const messages: Record<Exclude<Phase, "idle">, string> = {
  interpreting: "Interpretando sua pesquisa…",
  finding: "Encontrando eventos disponíveis…",
  organizing: "Organizando recomendações…",
};
const phases = ["interpreting", "finding", "organizing"] as const;
const suggestions: ReadonlyArray<{ label: string; query: string; icon: LucideIcon }> = [
  { label: "Festas universitárias", query: "Festas universitárias neste fim de semana", icon: PartyPopper },
  { label: "Grátis em Campinas", query: "Eventos gratuitos em Campinas", icon: Ticket },
  { label: "Tecnologia", query: "Eventos de tecnologia", icon: Laptop },
];
/** Shown one after the other, in a loop, in the empty field. Each fits a 390px phone without ellipsis (≤ 29 characters). */
const examples = [
  "O que você quer fazer?",
  "Samba no sábado, até 50 reais",
  "Festa universitária hoje",
  "Show ao vivo no fim de semana",
  "Barzinho em Barão Geraldo",
  "Algo grátis perto de mim",
  "Stand-up até 40 reais",
  "Programa infantil no domingo",
  "Balada sexta em Campinas",
  "Feira ou evento ao ar livre",
  "Workshop de tecnologia",
  "O que você quer fazer hoje?",
];
const EXAMPLE_MS = 2500;
/** Time to read what was understood before the page moves to the results. */
const UNDERSTOOD_MS = 1100;
/** A search read in the browser still shows the "interpreting" step for a moment, like one answered by the server. */
const LOCAL_MS = 700;
const at = (index: number) => ({ "--i": index }) as CSSProperties;
const MAX_CHARS = 500;
const CLIENT_TIMEOUT_MS = 20000;
const failure = "Não foi possível usar a busca com IA agora. Use a busca comum logo abaixo.";

export function EventMapAiSearch({ categories, cities, pending, resultCount, onApply, onReveal, findNear, onClear }: EventMapAiSearchProps) {
  const ids = useId();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [intent, setIntent] = useState<SearchIntent | null>(null);
  const understood = intent?.understood ?? "";
  const [found, setFound] = useState<{ understood: string; count: number; near: NearMatch[] } | null>(null);
  /** Whether the home filters came from this search: only then clearing the text clears them too. */
  const applied = useRef(false);
  const [example, setExample] = useState(0);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => { setReducedMotion(media.matches); setTabHidden(document.hidden); };
    sync();
    media.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => { media.removeEventListener("change", sync); document.removeEventListener("visibilitychange", sync); };
  }, []);
  // Loops while the field is idle; pauses on focus, typed text or a hidden tab, and resumes once blurred and empty.
  const rotating = !focused && !text && !reducedMotion && !tabHidden;
  useEffect(() => {
    if (!rotating) return;
    const timer = window.setTimeout(() => setExample(value => (value + 1) % examples.length), EXAMPLE_MS);
    return () => window.clearTimeout(timer);
  }, [example, rotating]);
  /** Reduced motion: no rotation, only the closing invitation. */
  const shownExample = reducedMotion ? examples.length - 1 : example;
  const controller = useRef<AbortController | null>(null);
  const revealRef = useRef(onReveal);
  useEffect(() => { revealRef.current = onReveal; }, [onReveal]);
  const nearRef = useRef(findNear);
  useEffect(() => { nearRef.current = findNear; }, [findNear]);
  useEffect(() => () => controller.current?.abort(), []);

  const busy = phase !== "idle";

  const search = async (value: string) => {
    if (busy) return;
    const q = value.trim().slice(0, MAX_CHARS);
    setFound(null);
    if (q.length < 3) { setError("Escreva o que você procura, por exemplo: festas em Campinas neste sábado."); return; }
    const current = new AbortController();
    controller.current = current;
    setError("");
    setPhase("interpreting");
    const show = (value: SearchIntent) => {
      setIntent(value);
      applied.current = true;
      onApply(value);
      setPhase("finding");
    };
    // Same pure reading the server does first: when every word is understood (shortcuts, "balada sexta em Campinas"),
    // the filters are applied here, without a request. Anything else goes to the server as before.
    const guard = guardSearch(q);
    const local = guard.ok ? understandSearch(guard.q, cleanOptions(categories), cleanOptions(cities), new Date()) : null;
    if (local?.kind === "intent") {
      await new Promise<void>(resolve => window.setTimeout(resolve, reducedMotion ? 0 : LOCAL_MS));
      if (controller.current !== current || current.signal.aborted) return;
      show(local.intent);
      return;
    }
    const timer = window.setTimeout(() => current.abort("timeout"), CLIENT_TIMEOUT_MS);
    try {
      const response = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q, categories: categories.slice(0, 40), cities: cities.slice(0, 40) }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (controller.current !== current) return;
      if (current.signal.aborted || !isAiResult(data)) { setError(failure); setPhase("idle"); return; }
      if (!data.ok) { setError(data.error); setPhase("idle"); return; }
      show(data.data);
    } catch {
      if (controller.current !== current) return;
      setError(failure);
      setPhase("idle");
    } finally {
      window.clearTimeout(timer);
    }
  };

  // The filters are on the agenda: wait for it (and for the location, when asked) before showing results.
  useEffect(() => {
    if (phase !== "finding" || pending || !intent) return;
    setFound({ understood: intent.understood, count: resultCount, near: resultCount === 0 ? nearRef.current(intent) : [] });
    setPhase(resultCount > 0 ? "organizing" : "idle");
  }, [phase, pending, resultCount, intent]);
  useEffect(() => {
    if (phase !== "organizing") return;
    let active = true;
    const pause = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : UNDERSTOOD_MS;
    const timer = window.setTimeout(() => void revealRef.current().finally(() => { if (active) setPhase("idle"); }), pause);
    return () => { active = false; window.clearTimeout(timer); };
  }, [phase]);

  const words = text.trim().split(/\s+/).slice(0, 14);
  const filters = (value: string, met = true) => <ul className={styles.filters} data-met={met}>{value.split(" · ").map((item, index) => <li key={item} style={at(index)}>{met && <Check size={14} strokeWidth={3} aria-hidden="true" />}{item}</li>)}</ul>;

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void search(text); };
  const clear = () => { setFound(null); setText(""); setError(""); if (applied.current) { applied.current = false; onClear(); } };

  return <form onSubmit={submit} aria-label="EventMap AI" aria-busy={busy} data-busy={busy} className={styles.root}>
    <label htmlFor={`${ids}-q`} className="sr-only">O que você está procurando?</label>
    <div className={styles.bar}>
      <div className={styles.field}>
        <Search size={22} aria-hidden="true" className={styles.icon} />
        <div className={styles.inputBox}>
          {!text && <span aria-hidden="true" className={styles.example}><span key={shownExample}>{examples[shownExample]}</span></span>}
          <input id={`${ids}-q`} value={text} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={event => { setText(event.target.value); setError(""); }} maxLength={MAX_CHARS} readOnly={busy} autoComplete="off" enterKeyHint="search" aria-describedby={`${ids}-note ${ids}-status`} />
        </div>
        {(text || found) && !busy && <button type="button" onClick={clear} aria-label="Limpar busca" className={styles.clear}><X size={18} aria-hidden="true" /></button>}
        <button type="submit" disabled={busy} className={styles.submit}><span className={styles.submitText}>{busy ? "Buscando" : "Buscar"}</span><span aria-hidden="true" className={styles.arrow}>{busy ? <span className={styles.bars}><i /><i /><i /></span> : <ArrowRight size={20} />}</span></button>
      </div>
    </div>
    <div className={styles.stage}><div className={styles.stageInner}>
      {phase !== "idle" && <div aria-hidden="true" className={styles.working}>
        <div className={styles.orb}><span className={styles.halo} /><span className={styles.halo} /><span className={styles.blob} /><span className={styles.orbit} /></div>
        <div className={styles.workingText}>
          <p key={phase} className={styles.message}>{messages[phase]}</p>
          {phase === "interpreting" ? <p className={styles.words} style={{ "--count": words.length } as CSSProperties}>{words.map((word, index) => <span key={index} style={at(index)}>{word}</span>)}</p> : filters(understood)}
          <div className={styles.steps}>{phases.map((item, index) => <i key={item} data-state={index < phases.indexOf(phase) ? "done" : item === phase ? "now" : "next"} />)}</div>
        </div>
      </div>}
    </div></div>
    <div className={styles.below} hidden={busy}>
      {!error && !found && <ul aria-label="Sugestões de pesquisa" className={styles.suggestions}>
        {suggestions.map(({ label, query, icon: Icon }) => <li key={query}><button type="button" onClick={() => { setText(query); void search(query); }}><Icon size={17} aria-hidden="true" />{label}</button></li>)}
      </ul>}
      <div id={`${ids}-status`} className={styles.status}>
        {error ? <p className={styles.error}>{error}</p>
          : found && !busy ? <><p><strong>{found.count === 0 ? "Nenhum evento cadastrado combina com:" : found.count === 1 ? "1 evento encontrado" : `${found.count} eventos encontrados`}</strong></p>{filters(found.understood, found.count > 0)}
            {found.near.length > 0 && <div className={styles.near}>
              <p>Mas olha o que chegou perto:</p>
              <ul>{found.near.map(({ event, differences }, index) => <li key={event.id} style={at(index)}><Link href={`/eventos/${encodeURIComponent(event.id)}`}>
                <DayMonthBlock date={event.dataInicio} />
                <span className={styles.nearText}><strong>{event.nome}</strong><span>{event.endereco || "Local a confirmar"}</span></span>
                <span className={styles.nearTag}>{differences.map(item => differenceLabel(item, event)).join(" · ") || "parecido"}</span>
              </Link></li>)}</ul>
            </div>}
            {intent && <SearchAlertButton key={found.understood} intent={intent} />}</>
          : null}
      </div>
    </div>
    <p aria-live="polite" className="sr-only">{phase !== "idle" ? messages[phase] : error || (found ? `${found.count === 0 ? "Nenhum evento cadastrado combina com" : found.count === 1 ? "1 evento encontrado para" : `${found.count} eventos encontrados para`} ${found.understood}${found.near.length > 0 ? `. ${found.near.length === 1 ? "1 evento parecido" : `${found.near.length} eventos parecidos`} na lista.` : ""}` : "")}</p>
    <p id={`${ids}-note`} className={styles.note}>Escreva do seu jeito. Busca assistida por IA: não inclua dados pessoais.</p>
  </form>;
}
