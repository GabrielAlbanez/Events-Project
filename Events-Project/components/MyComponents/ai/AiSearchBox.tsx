"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { LazyMotion, m, useReducedMotion } from "framer-motion";
import { ArrowRight, CircleAlert, Gift, Loader2, Music, Pencil, Sparkles, Ticket, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { animationConfig, loadAnimationFeatures } from "@/components/animations/config";
import { cn } from "@/lib/utils";
import type { AiResult, SearchIntent } from "@/types/ai";
import { isSearchDay } from "@/lib/discoveryPeriod";

type AiSearchBoxProps = {
  /** Categories present in the loaded events (sent so the AI only picks real ones). */
  categories: string[];
  /** Applies the understood intent to the existing home filters. */
  onApply: (intent: SearchIntent) => void;
  /** Undoes what the last AI search applied. */
  onClear: () => void;
  className?: string;
};

/** Tapping one searches right away. Each one becomes real filters (price, day, free). */
const examples = [
  { text: "Grátis no fim de semana", Icon: Gift },
  { text: "Show hoje à noite", Icon: Music },
  { text: "Sábado até R$ 50", Icon: Ticket },
] as const;
const unavailable = "Não foi possível usar a busca com IA agora. Use a busca comum.";
/** Same limit as the hero search and "Monte meu rolê": a stuck network never leaves "Buscando…" spinning. */
const CLIENT_TIMEOUT_MS = 20000;

export function isAiResult(value: unknown): value is AiResult<SearchIntent> {
  if (!value || typeof value !== "object") return false;
  const result = value as { ok?: unknown; data?: unknown; error?: unknown };
  if (result.ok === false) return typeof result.error === "string";
  if (result.ok !== true || !result.data || typeof result.data !== "object") return false;
  const data = result.data as Record<string, unknown>;
  return typeof data.q === "string" && Array.isArray(data.termos) && data.termos.every(item => typeof item === "string") && typeof data.periodo === "string" && typeof data.categoria === "string" && typeof data.cidade === "string" && typeof data.gratis === "boolean" && typeof data.preco === "string" && typeof data.nearMe === "boolean" && typeof data.understood === "string"
    // Optional asked day: absent, "" or a real YYYY-MM-DD.
    && (data.dia === undefined || data.dia === "" || isSearchDay(data.dia));
}

/** "Buscar com IA": a sentence in natural language turned into the home filters. */
export function AiSearchBox({ categories, onApply, onClear, className }: AiSearchBoxProps) {
  const ids = useId();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [understood, setUnderstood] = useState("");
  const controller = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  /** Where focus goes once the panel closes: the trigger, or what the search understood. */
  const focusAfter = useRef<"trigger" | "summary" | null>(null);

  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);
  // Runs after the panel, the summary bar or the trigger is on screen, so the focus target exists.
  useEffect(() => {
    if (open) { inputRef.current?.focus(); return; }
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "summary") summaryRef.current?.focus();
    else if (target === "trigger") triggerRef.current?.focus();
  }, [open, understood]);

  const run = async (value: string) => {
    // One request at a time: repeated taps on an example or on the button are ignored while it runs.
    if (controller.current) return;
    const q = value.trim().slice(0, 300);
    if (q.length < 3) { setError("Escreva o que você procura, por exemplo: show de samba sábado até 50 reais."); return; }
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError("");
    // A flag, not the abort reason: older iPhones (before iOS 16.4) drop the reason, and the timeout must still show its message.
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; current.abort(); }, CLIENT_TIMEOUT_MS);
    // Closing the panel aborts silently; only the time limit shows the message.
    const cancelled = () => current.signal.aborted && !timedOut;
    try {
      const response = await fetch("/api/ai/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q, categories: categories.slice(0, 40) }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (cancelled()) return;
      if (timedOut || !isAiResult(data)) { setError(unavailable); return; }
      if (!data.ok) { setError(data.error); return; }
      setUnderstood(data.data.understood || "sua busca");
      onApply(data.data);
      focusAfter.current = "summary";
      setOpen(false);
    } catch {
      if (!cancelled()) setError(unavailable);
    } finally {
      window.clearTimeout(timer);
      if (controller.current === current) { setLoading(false); controller.current = null; }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void run(text); };
  // An example searches right away: it fills the field and sends that same text.
  const pickExample = (example: string) => { if (controller.current) return; setText(example); void run(example); };

  const close = () => {
    controller.current?.abort();
    controller.current = null;
    setLoading(false);
    setError("");
    focusAfter.current = understood ? "summary" : "trigger";
    setOpen(false);
  };
  // Escape closes only this panel: the home sheet around it stays open.
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => { if (event.key === "Escape") { event.stopPropagation(); close(); } };

  const clear = () => {
    controller.current?.abort();
    controller.current = null;
    setLoading(false);
    setUnderstood("");
    setText("");
    setError("");
    // The bar with the clear button disappears: focus goes back to the trigger that replaces it.
    focusAfter.current = "trigger";
    onClear();
  };

  const still = reduced !== false;

  return <div className={className}>
    <div aria-live="polite" className="empty:hidden">
      {understood && !open && <div className="mt-2 flex min-h-12 items-center gap-2 rounded-2xl border border-primary/20 bg-primary/[0.06] py-1 pl-2 pr-1">
        <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand"><Sparkles className="h-4 w-4" /></span>
        <p ref={summaryRef} tabIndex={-1} className="min-w-0 flex-1 break-words text-xs leading-5 outline-none"><span className="font-semibold">Entendi:</span> {understood}</p>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(true)} className="shrink-0 px-3 text-brand"><Pencil aria-hidden="true" />Editar<span className="sr-only"> busca com IA</span></Button>
        <button type="button" onClick={clear} aria-label="Limpar busca com IA" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden="true" className="h-4 w-4" /></button>
      </div>}
    </div>
    {open ? <LazyMotion features={loadAnimationFeatures} strict>
      <m.form
        onSubmit={submit}
        onKeyDown={onKeyDown}
        aria-label="Buscar com IA"
        aria-busy={loading}
        initial={still ? false : { opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={still ? { duration: 0 } : { duration: 0.18, ease: animationConfig.ease }}
        className="mt-2 space-y-3 rounded-[22px] border border-primary/25 bg-card p-3 shadow-sm sm:p-4"
      >
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Sparkles className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1 pt-0.5">
            <label htmlFor={`${ids}-q`} className="block text-sm font-bold leading-tight tracking-[-0.01em]">Buscar com IA</label>
            <p id={`${ids}-hint`} className="mt-0.5 text-xs leading-5 text-muted-foreground">Diga do seu jeito; a IA aplica os filtros.</p>
          </div>
          <button type="button" onClick={close} aria-label="Fechar busca com IA" className="-mr-1.5 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden="true" className="h-5 w-5" /></button>
        </div>

        {/* Send button inside the field, like the hero search: the whole width stays for the text on phones. */}
        <div className="relative">
          {/* 16px on phones: iOS zooms the page into any field with smaller text. */}
          <input ref={inputRef} id={`${ids}-q`} value={text} onChange={(change) => { setText(change.target.value); setError(""); }} maxLength={300} readOnly={loading} autoComplete="off" enterKeyHint="search" placeholder="Ex.: samba até R$ 50" aria-describedby={`${ids}-hint ${ids}-status ${ids}-note`} className="h-12 w-full rounded-2xl border border-border bg-muted/50 pl-4 pr-14 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring/30 read-only:opacity-70 sm:text-sm" />
          <Button type="submit" variant="cta" size="icon" aria-disabled={loading} className="absolute right-1 top-1 h-10 w-10 rounded-xl aria-disabled:opacity-60">{loading ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <ArrowRight aria-hidden="true" />}<span className="sr-only">{loading ? "Buscando…" : "Buscar"}</span></Button>
        </div>

        <div>
          <p id={`${ids}-examples`} className="text-xs font-semibold text-muted-foreground">Ou toque em um exemplo</p>
          <div role="group" aria-labelledby={`${ids}-examples`} className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:-mx-4 sm:flex-wrap sm:overflow-visible sm:px-4 [&::-webkit-scrollbar]:hidden">
            {examples.map(({ text: example, Icon }) => <button key={example} type="button" aria-disabled={loading} onClick={() => pickExample(example)} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border bg-card py-2 pl-2.5 pr-4 text-xs font-semibold transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-brand"><Icon className="h-3.5 w-3.5" /></span>
              {example}
            </button>)}
          </div>
        </div>

        <div id={`${ids}-status`} aria-live="polite" className="empty:hidden">
          {loading ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />Entendendo sua busca…</p>
            : error ? <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/[0.06] p-3 text-xs leading-5 text-destructive"><CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><p className="min-w-0 break-words">{error}</p></div>
            : null}
        </div>

        <p id={`${ids}-note`} className="text-[11px] leading-4 text-muted-foreground">Busca com IA. Não escreva dados pessoais.</p>
      </m.form>
    </LazyMotion>
    : !understood && <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-expanded={false} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-2 min-h-11")}><Sparkles aria-hidden="true" className="text-brand" />Buscar com IA</button>}
  </div>;
}
