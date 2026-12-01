"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Lightbulb, Loader2, X } from "lucide-react";

type Answer = { answer: string; answered: boolean };

/**
 * Organizers: an answer written only from the event's announcement. The question is typed here by the organizer;
 * no chat message is read or sent, and nothing is posted without pressing send.
 */
export function ReplySuggestion({ eventId, onUse }: { eventId: string; onUse: (text: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Answer | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const ask = async () => {
    const text = question.trim().slice(0, 200);
    setResult(null);
    if (text.length < 5) { setError("Escreva a dúvida, por exemplo: tem estacionamento?"); return; }
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ eventId, question: text }), signal: current.signal });
      const data = await response.json().catch(() => null) as { ok?: unknown; data?: Partial<Answer>; error?: unknown } | null;
      if (current.signal.aborted) return;
      if (data?.ok === true && typeof data.data?.answer === "string" && typeof data.data.answered === "boolean") setResult({ answer: data.data.answer, answered: data.data.answered });
      else setError(typeof data?.error === "string" ? data.error : "Não foi possível sugerir agora. Tente novamente.");
    } catch { if (!current.signal.aborted) setError("Não foi possível sugerir agora. Tente novamente."); }
    if (!current.signal.aborted) setLoading(false);
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mb-1 inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-brand hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Lightbulb aria-hidden="true" className="h-4 w-4" />Sugerir resposta</button>;
  return <section aria-label="Sugerir resposta" className="mb-2 rounded-2xl border bg-card p-3">
    <div className="flex items-center justify-between gap-2"><label htmlFor={id} className="text-sm font-semibold">Qual é a dúvida?</label><button type="button" aria-label="Fechar sugestão" onClick={() => { controller.current?.abort(); setLoading(false); setOpen(false); }} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden="true" className="h-4 w-4" /></button></div>
    <div className="flex gap-2"><input id={id} value={question} maxLength={200} onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void ask(); } }} placeholder="Ex.: tem estacionamento?" className="h-11 min-w-0 flex-1 rounded-xl border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" /><button type="button" disabled={loading} onClick={() => void ask()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">{loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}Sugerir</button></div>
    <p className="mt-2 text-xs text-muted-foreground">A IA usa só o anúncio do evento. Não cole mensagens nem dados pessoais de participantes.</p>
    <div aria-live="polite">{error && <p className="mt-2 text-sm text-destructive">{error}</p>}{result && <div className="mt-2 rounded-xl bg-muted/60 p-3 text-sm"><p className="break-words">{result.answer}</p>{result.answered && <button type="button" onClick={() => { onUse(result.answer); setOpen(false); setResult(null); setQuestion(""); }} className="mt-1 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Usar e revisar</button>}</div>}</div>
  </section>;
}
