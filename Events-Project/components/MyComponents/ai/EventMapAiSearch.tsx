"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Info, Search, ShieldCheck, Sparkles, X } from "lucide-react";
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
const suggestions = ["Festas universitárias neste fim de semana", "Eventos gratuitos em Campinas", "Eventos de tecnologia"];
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
  const [showSafety, setShowSafety] = useState(false);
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
  const clear = () => { setFound(null); setText(""); setError(""); onClear(); };

  return <form onSubmit={submit} aria-label="EventMap AI" aria-busy={busy} data-busy={busy} className={styles.panel}>
    <span aria-hidden="true" className={styles.sparkles}><Sparkle /><Sparkle /></span>
    <span className={styles.badge}><Sparkles size={18} aria-hidden="true" />EventMap AI</span>
    <button type="button" className={styles.safety} aria-expanded={showSafety} aria-controls={`${ids}-safety`} onClick={() => setShowSafety(value => !value)}>
      <ShieldCheck size={18} aria-hidden="true" className={styles.lime} />Busca segura<Info size={16} aria-hidden="true" className={styles.muted} />
    </button>
    <label htmlFor={`${ids}-q`} className={styles.title}>O que você está procurando?</label>
    <p id={`${ids}-hint`} className={styles.hint}>Ex.: festas universitárias em Campinas neste fim de semana</p>
    <p id={`${ids}-safety`} hidden={!showSafety} className={styles.safetyText}>A IA só busca eventos cadastrados no EventMap. Não escreva dados pessoais: telefones, e-mails e links são removidos antes do envio.</p>
    <div className={styles.field}>
      <span aria-hidden="true" className={styles.fieldIcon}><Sparkles size={20} /></span>
      <input id={`${ids}-q`} value={text} onChange={event => setText(event.target.value)} maxLength={MAX_CHARS} readOnly={busy} autoComplete="off" enterKeyHint="search" placeholder="Descreva o tipo de evento…" aria-describedby={`${ids}-hint ${ids}-status`} />
      <button type="submit" disabled={busy} className={styles.submit}><Search size={18} aria-hidden="true" />{busy ? "Buscando…" : "Buscar com IA"}</button>
    </div>
    <div id={`${ids}-status`} aria-live="polite" className={styles.status}>
      {phase !== "idle" ? <p key={phase} className={styles.phase}><span aria-hidden="true" className={styles.orb}><Sparkles size={16} /></span>{messages[phase]}</p>
        : error ? <p key="error" className={styles.error}>{error}</p>
        : found ? <p key="found" className={styles.found}><span className={styles.foundText}><strong>{found.count === 0 ? "Nenhum evento cadastrado combina com:" : found.count === 1 ? "1 evento encontrado" : `${found.count} eventos encontrados`}</strong> {found.understood}</span><button type="button" onClick={clear} aria-label="Limpar busca do EventMap AI" className={styles.clear}><X size={17} aria-hidden="true" /></button></p>
        : null}
    </div>
    <ul aria-label="Sugestões de pesquisa" className={styles.suggestions}>
      {suggestions.map(item => <li key={item}><button type="button" disabled={busy} onClick={() => { setText(item); void search(item); }}>{item}</button></li>)}
    </ul>
  </form>;
}

function Sparkle() {
  return <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c1.2 7.2 4.8 10.8 12 12-7.2 1.2-10.8 4.8-12 12-1.2-7.2-4.8-10.8-12-12 7.2-1.2 10.8-4.8 12-12Z" /></svg>;
}
