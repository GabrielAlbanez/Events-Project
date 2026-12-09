"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Info, Loader2, Sparkles } from "lucide-react";
import type { AiResult, EventAnswer } from "@/types/ai";

const suggestions = ["Tem estacionamento?", "Pode levar criança?", "É acessível?"];
const unavailable = "Não foi possível responder agora. Tente novamente em instantes.";

function isAskResult(value: unknown): value is AiResult<EventAnswer> {
  if (!value || typeof value !== "object") return false;
  const result = value as { ok?: unknown; data?: unknown; error?: unknown };
  if (result.ok === false) return typeof result.error === "string";
  if (result.ok !== true || !result.data || typeof result.data !== "object") return false;
  const data = result.data as Record<string, unknown>;
  return typeof data.answer === "string" && typeof data.answered === "boolean";
}

/** "Pergunte sobre o evento": answers only with what the announcement says. */
export function EventAiAsk({ eventId }: { eventId: string }) {
  const ids = useId();
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ question: string; answer: EventAnswer } | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);

  const ask = async (text: string) => {
    if (controller.current) return;
    const asked = text.trim().slice(0, 200);
    setResult(null);
    if (asked.length < 5) { setError("Escreva sua pergunta, por exemplo: tem estacionamento?"); return; }
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventId, question: asked }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (current.signal.aborted) return;
      if (!isAskResult(data)) { setError(unavailable); return; }
      if (!data.ok) { setError(data.error); return; }
      setResult({ question: asked, answer: data.data });
    } catch {
      if (!current.signal.aborted) setError(unavailable);
    } finally {
      if (controller.current === current) { setLoading(false); controller.current = null; }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void ask(question); };

  return <div className="mt-6 rounded-[22px] border border-primary/15 bg-primary/[0.04] p-4 sm:p-5">
    <h3 id={`${ids}-title`} className="flex items-center gap-2 text-sm font-semibold text-brand"><Sparkles aria-hidden="true" className="h-4 w-4 shrink-0" />Pergunte sobre o evento</h3>
    <form onSubmit={submit} aria-labelledby={`${ids}-title`} className="mt-3">
      <label htmlFor={`${ids}-q`} className="text-sm text-muted-foreground">Sua pergunta</label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input id={`${ids}-q`} value={question} onChange={(change) => setQuestion(change.target.value)} maxLength={200} readOnly={loading} autoComplete="off" placeholder="Ex.: tem lugar para sentar?" aria-describedby={`${ids}-note`} className="min-h-11 w-full min-w-0 rounded-2xl border border-border bg-card px-4 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 sm:flex-1 sm:text-sm" />
        <button type="submit" aria-disabled={loading} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border border-cta bg-cta px-5 text-sm font-semibold text-cta-foreground hover:brightness-105 max-sm:border-primary max-sm:bg-transparent max-sm:text-brand max-sm:hover:bg-primary/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card aria-disabled:opacity-60">{loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}{loading ? "Perguntando…" : "Perguntar"}</button>
      </div>
      <div role="group" aria-label="Sugestões de pergunta" className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((suggestion) => <button key={suggestion} type="button" aria-disabled={loading} onClick={() => { if (loading) return; setQuestion(suggestion); void ask(suggestion); }} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-xs font-semibold hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-60">{suggestion}</button>)}
      </div>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <div aria-live="polite" aria-busy={loading} className="mt-3 empty:hidden">
      {loading ? <p className="text-sm text-muted-foreground">Consultando o anúncio…</p> : result && <div className={`rounded-2xl border p-4 text-sm leading-6 ${result.answer.answered ? "border-primary/25 bg-card" : "border-border bg-muted/40"}`}>
        <p className="break-words text-xs text-muted-foreground"><span className="font-semibold">Você perguntou:</span> {result.question}</p>
        {result.answer.answered
          ? <p className="mt-2 break-words text-foreground">{result.answer.answer}</p>
          : <>
            <p className="mt-2 flex items-start gap-2 text-muted-foreground"><Info aria-hidden="true" className="mt-1 h-4 w-4 shrink-0" /><span className="min-w-0 break-words">{result.answer.answer}</span></p>
            <Link href={`/eventos/${encodeURIComponent(eventId)}/comunidade`} className="mt-1 inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Perguntar à organização →</Link>
          </>}
      </div>}
    </div>
    <p id={`${ids}-note`} className="mt-3 text-xs leading-5 text-muted-foreground">Resposta gerada por IA só com o texto do anúncio. Confirme com a organização. Não escreva dados pessoais.</p>
  </div>;
}
