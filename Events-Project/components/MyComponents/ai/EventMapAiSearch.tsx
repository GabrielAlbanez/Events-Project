"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowRight, Check, Laptop, PartyPopper, Plus, Search, Ticket, X, type LucideIcon } from "lucide-react";
import { DayMonthBlock } from "@/components/MyComponents/home/discoveryVisuals";
import { cleanOptions, guardSearch } from "@/lib/ai/searchGuard";
import { understandSearch } from "@/lib/ai/searchLocal";
import { differenceLabel, type NearMatch } from "@/lib/ai/searchMatch";
import type { SearchIntent } from "@/types/ai";
import { isAiResult } from "./AiSearchBox";
import { SearchAlertButton } from "./SearchAlertButton";
import styles from "./EventMapAiSearch.module.css";

/** One filter the home applies now. The panel chips use the same list, so both always show the same filters. */
export type SearchTag = { key: string; label: string; clear: () => void };

type EventMapAiSearchProps = {
  /** Categories and cities of the loaded agenda, so the AI only picks real ones. */
  categories: string[];
  cities: string[];
  /** True while the agenda or the visitor's location is still loading. */
  pending: boolean;
  /** Events the home filters show now. */
  resultCount: number;
  /** Filters applied now (keyword first): after a search each one is a tag that removes it, without asking the AI again. */
  tags: SearchTag[];
  /** The same filters as an intent: near matches and the alert use only what is left. */
  current: SearchIntent;
  /** Applies the understood intent to the existing home filters. */
  onApply: (intent: SearchIntent) => void;
  /** Takes the visitor to the results; resolves when they are on screen. */
  onReveal: () => Promise<void>;
  /** Real events closest to a search that found nothing. */
  findNear: (intent: SearchIntent) => NearMatch[];
  onClear: () => void;
  /** Opens the regular filters (mobile) or brings them into view (desktop); `focus` moves focus to their first field. */
  onOpenFilters: (focus: boolean) => void;
  /** Season example (e.g. Réveillon) shown first in the rotating placeholder, and alone with reduced motion. */
  seasonExample?: string;
  /** City added after the season example where it fits (480px and up), so a 375px phone shows it without ellipsis. */
  seasonPlace?: string;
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
const failure = "Não foi possível usar a busca com IA agora. Use os Filtros.";

export function EventMapAiSearch({ categories, cities, pending, resultCount, tags, current, onApply, onReveal, findNear, onClear, onOpenFilters, seasonExample, seasonPlace }: EventMapAiSearchProps) {
  const shownExamples = useMemo(() => seasonExample ? [seasonExample, ...examples] : examples, [seasonExample]);
  const ids = useId();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [intent, setIntent] = useState<SearchIntent | null>(null);
  const understood = intent?.understood ?? "";
  /** A search was applied: its filters show as tags, with the live count, until the text is cleared. */
  const [shown, setShown] = useState(false);
  /** Whether the home filters came from this search: only then clearing the text clears them too. */
  const applied = useRef(false);
  /** False for the fallback after an AI failure: the visitor stays by the message and the opened filters. */
  const revealNext = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const tagList = useRef<HTMLUListElement>(null);
  /** Position of the tag just removed: focus goes to the tag now there, else to the search field. */
  const pendingFocus = useRef<number | null>(null);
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
    const timer = window.setTimeout(() => setExample(value => (value + 1) % shownExamples.length), EXAMPLE_MS);
    return () => window.clearTimeout(timer);
  }, [example, rotating, shownExamples.length]);
  /** Reduced motion: no rotation, only the season example or else the closing invitation. */
  const shownExample = reducedMotion ? (seasonExample ? 0 : shownExamples.length - 1) : example % shownExamples.length;
  const controller = useRef<AbortController | null>(null);
  const revealRef = useRef(onReveal);
  useEffect(() => { revealRef.current = onReveal; }, [onReveal]);
  useEffect(() => () => controller.current?.abort(), []);

  const busy = phase !== "idle";

  const search = async (value: string) => {
    if (busy) return;
    const q = value.trim().slice(0, MAX_CHARS);
    setShown(false);
    if (q.length < 3) { setError("Escreva o que você procura, por exemplo: festas em Campinas neste sábado."); return; }
    const current = new AbortController();
    controller.current = current;
    setError("");
    setPhase("interpreting");
    const show = (value: SearchIntent, reveal = true) => {
      setIntent(value);
      applied.current = true;
      revealNext.current = reveal;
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
    // No answer from the AI (error or timeout): the message points to the filters (opened on mobile) and the local
    // reading still filters, keeping the asked date ("festa sexta campinas" → that Friday, else "este mês").
    const fail = () => {
      setError(failure);
      onOpenFilters(false);
      if (local?.kind === "partial") show(local.fallback, false);
      else setPhase("idle");
    };
    try {
      const response = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q, categories: categories.slice(0, 40), cities: cities.slice(0, 40) }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (controller.current !== current) return;
      if (current.signal.aborted || !isAiResult(data)) { fail(); return; }
      if (!data.ok) { setError(data.error); setPhase("idle"); return; }
      show(data.data);
    } catch {
      if (controller.current !== current) return;
      fail();
    } finally {
      window.clearTimeout(timer);
    }
  };

  // The filters are on the agenda: wait for it (and for the location, when asked) before showing results.
  useEffect(() => {
    if (phase !== "finding" || pending || !intent) return;
    setShown(true);
    setPhase(resultCount > 0 && revealNext.current ? "organizing" : "idle");
  }, [phase, pending, resultCount, intent]);
  useEffect(() => {
    if (phase !== "organizing") return;
    let active = true;
    const pause = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : UNDERSTOOD_MS;
    const timer = window.setTimeout(() => void revealRef.current().finally(() => { if (active) setPhase("idle"); }), pause);
    return () => { active = false; window.clearTimeout(timer); };
  }, [phase]);

  // Count, near matches and the alert follow the filters as they are now (a removed tag updates them at once).
  const near = useMemo(() => shown && !busy && resultCount === 0 ? findNear(current) : [], [shown, busy, resultCount, current, findNear]);
  // Without the keyword the typed sentence no longer matches the filters: the field empties, the other tags stay.
  const removeTag = (index: number) => { pendingFocus.current = index; if (tags[index]?.key === "q") setText(""); tags[index]?.clear(); };
  useEffect(() => {
    const index = pendingFocus.current;
    if (index === null) return;
    pendingFocus.current = null;
    const buttons = tagList.current?.querySelectorAll<HTMLButtonElement>("button[data-tag]") ?? [];
    (buttons.length ? buttons[Math.min(index, buttons.length - 1)] : inputRef.current)?.focus();
  }, [tags]);
  const tagText = tags.map(tag => tag.label).join(", ") || "todos os eventos";
  const summary = !shown ? "" : `${resultCount === 0 ? "Nenhum evento cadastrado combina com" : resultCount === 1 ? "1 evento encontrado para" : `${resultCount} eventos encontrados para`} ${tagText}${near.length > 0 ? `. ${near.length === 1 ? "1 evento parecido" : `${near.length} eventos parecidos`} na lista.` : ""}`;
  // A new alert (and its saved state) for each set of filters it would save.
  const alertKey = [current.q, current.categoria, current.cidade, current.gratis, current.preco].join("|");

  const words = text.trim().split(/\s+/).slice(0, 14);
  const filters = (value: string, met = true) => <ul className={styles.filters} data-met={met}>{value.split(" · ").map((item, index) => <li key={item} style={at(index)}>{met && <Check size={14} strokeWidth={3} aria-hidden="true" />}{item}</li>)}</ul>;

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void search(text); };
  const clear = () => { setShown(false); setText(""); setError(""); if (applied.current) { applied.current = false; onClear(); } };

  return <form onSubmit={submit} aria-label="EventMap AI" aria-busy={busy} data-busy={busy} className={styles.root}>
    <label htmlFor={`${ids}-q`} className="sr-only">O que você está procurando?</label>
    <div className={styles.bar}>
      <div className={styles.field}>
        <Search size={22} aria-hidden="true" className={styles.icon} />
        <div className={styles.inputBox}>
          {!text && <span aria-hidden="true" className={styles.example}><span key={shownExample}>{shownExamples[shownExample]}{seasonExample && seasonPlace && shownExample === 0 && <span className={styles.examplePlace}> em {seasonPlace}</span>}</span></span>}
          <input ref={inputRef} id={`${ids}-q`} value={text} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onChange={event => { setText(event.target.value); setError(""); }} maxLength={MAX_CHARS} readOnly={busy} autoComplete="off" enterKeyHint="search" aria-describedby={`${ids}-note ${ids}-status`} />
        </div>
        {(text || shown) && !busy && <button type="button" onClick={clear} aria-label="Limpar busca" className={styles.clear}><X size={18} aria-hidden="true" /></button>}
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
      {!error && !shown && <ul aria-label="Sugestões de pesquisa" className={styles.suggestions}>
        {suggestions.map(({ label, query, icon: Icon }) => <li key={query}><button type="button" onClick={() => { setText(query); void search(query); }}><Icon size={17} aria-hidden="true" />{label}</button></li>)}
      </ul>}
      <div id={`${ids}-status`} className={styles.status}>
        {error && <p className={styles.error}>{error}</p>}
        {shown && !busy && <>
          <p><strong>{resultCount === 0 ? (tags.length ? "Nenhum evento cadastrado combina com:" : "Nenhum evento disponível agora.") : resultCount === 1 ? "1 evento encontrado" : `${resultCount} eventos encontrados`}</strong></p>
          <ul ref={tagList} className={styles.tags} data-met={resultCount > 0} aria-label="Filtros da busca">
            {tags.map((tag, index) => <li key={tag.key} style={at(index)}><button type="button" data-tag={tag.key} onClick={() => removeTag(index)} aria-label={`Remover filtro: ${tag.label}`}><span>{tag.label}</span><X size={15} strokeWidth={2.6} aria-hidden="true" /></button></li>)}
            <li style={at(tags.length)}><button type="button" className={styles.addFilter} onClick={() => onOpenFilters(true)} aria-label="Adicionar filtro"><Plus size={16} strokeWidth={2.6} aria-hidden="true" />filtro</button></li>
          </ul>
          {near.length > 0 && <div className={styles.near}>
            <p>Mas olha o que chegou perto:</p>
            <ul>{near.map(({ event, differences }, index) => <li key={event.id} style={at(index)}><Link href={`/eventos/${encodeURIComponent(event.id)}`}>
              <DayMonthBlock date={event.dataInicio} />
              <span className={styles.nearText}><strong>{event.nome}</strong><span>{event.endereco || "Local a confirmar"}</span></span>
              <span className={styles.nearTag}>{differences.map(item => differenceLabel(item, event)).join(" · ") || "parecido"}</span>
            </Link></li>)}</ul>
          </div>}
          <SearchAlertButton key={alertKey} intent={current} />
        </>}
      </div>
    </div>
    <p aria-live="polite" className="sr-only">{phase !== "idle" ? messages[phase] : [error, summary].filter(Boolean).join(" ")}</p>
    <p id={`${ids}-note`} className={styles.note}>Busca com IA. Não inclua dados pessoais.</p>
  </form>;
}
