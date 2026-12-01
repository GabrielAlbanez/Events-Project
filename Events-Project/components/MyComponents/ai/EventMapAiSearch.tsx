"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import type { SearchIntent } from "@/types/ai";
import { isAiResult } from "./AiSearchBox";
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
  onClear: () => void;
};

/** Each phase is a real moment of the search: request in flight, filters on the agenda, results coming on screen. */
type Phase = "idle" | "interpreting" | "finding" | "organizing";
const messages: Record<Exclude<Phase, "idle">, string> = {
  interpreting: "Interpretando sua pesquisa…",
  finding: "Encontrando eventos disponíveis…",
  organizing: "Organizando recomendações…",
};
const suggestions = [
  { label: "Festas universitárias", query: "Festas universitárias neste fim de semana" },
  { label: "Grátis em Campinas", query: "Eventos gratuitos em Campinas" },
  { label: "Tecnologia", query: "Eventos de tecnologia" },
];
const MAX_CHARS = 500;
const CLIENT_TIMEOUT_MS = 20000;
const failure = "Não foi possível usar a busca com IA agora. Use a busca comum logo abaixo.";

export function EventMapAiSearch({ categories, cities, pending, resultCount, onApply, onReveal, onClear }: EventMapAiSearchProps) {
  const ids = useId();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [understood, setUnderstood] = useState("");
  const [found, setFound] = useState<{ understood: string; count: number } | null>(null);
  /** Whether the home filters came from this search: only then clearing the text clears them too. */
  const applied = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const revealRef = useRef(onReveal);
  useEffect(() => { revealRef.current = onReveal; }, [onReveal]);
  useEffect(() => () => controller.current?.abort(), []);

  const busy = phase !== "idle";

  const search = async (value: string) => {
    if (busy) return;
    const q = value.trim().slice(0, MAX_CHARS);
    setFound(null);
    if (q.length < 3) { setError("Escreva o que você procura, por exemplo: festas em Campinas neste sábado."); return; }
    const current = new AbortController();
    controller.current = current;
    const timer = window.setTimeout(() => current.abort("timeout"), CLIENT_TIMEOUT_MS);
    setError("");
    setPhase("interpreting");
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
      setUnderstood(data.data.understood);
      applied.current = true;
      onApply(data.data);
      setPhase("finding");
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
    if (phase !== "finding" || pending) return;
    setFound({ understood, count: resultCount });
    setPhase(resultCount > 0 ? "organizing" : "idle");
  }, [phase, pending, resultCount, understood]);
  useEffect(() => {
    if (phase !== "organizing") return;
    let active = true;
    void revealRef.current().finally(() => { if (active) setPhase("idle"); });
    return () => { active = false; };
  }, [phase]);

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void search(text); };
  const clear = () => { setFound(null); setText(""); setError(""); if (applied.current) { applied.current = false; onClear(); } };

  return <form onSubmit={submit} aria-label="EventMap AI" aria-busy={busy} data-busy={busy} className={styles.root}>
    <label htmlFor={`${ids}-q`} className="sr-only">O que você está procurando?</label>
    <div className={styles.field}>
      <Search size={21} aria-hidden="true" className={styles.icon} />
      <input id={`${ids}-q`} value={text} onChange={event => { setText(event.target.value); setError(""); }} maxLength={MAX_CHARS} readOnly={busy} autoComplete="off" enterKeyHint="search" placeholder="O que você quer fazer?" aria-describedby={`${ids}-note ${ids}-status`} />
      {(text || found) && !busy && <button type="button" onClick={clear} aria-label="Limpar busca" className={styles.clear}><X size={17} aria-hidden="true" /></button>}
      <button type="submit" disabled={busy} className={styles.submit}><span className={styles.submitText}>Buscar</span><ArrowRight size={18} aria-hidden="true" /></button>
      <span aria-hidden="true" className={styles.line} />
    </div>
    <div className={styles.below}>
      <div id={`${ids}-status`} aria-live="polite" className={styles.status}>
        {phase !== "idle" ? <p key={phase}>{messages[phase]}</p>
          : error ? <p key="error" className={styles.error}>{error}</p>
          : found ? <p key="found"><strong>{found.count === 0 ? "Nenhum evento cadastrado combina com:" : found.count === 1 ? "1 evento encontrado:" : `${found.count} eventos encontrados:`}</strong> {found.understood}</p>
          : null}
      </div>
      {!busy && !error && !found && <ul aria-label="Sugestões de pesquisa" className={styles.suggestions}>
        {suggestions.map(item => <li key={item.query}><button type="button" onClick={() => { setText(item.query); void search(item.query); }}>{item.label}</button></li>)}
      </ul>}
    </div>
    <p id={`${ids}-note`} className={styles.note}>Escreva do seu jeito. Busca assistida por IA: não inclua dados pessoais.</p>
  </form>;
}
