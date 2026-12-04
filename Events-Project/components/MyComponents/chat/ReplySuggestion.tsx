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
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mb-1 inline-flex min-h-11 items-center gap-2 rounded-full border border-primary/15 bg-primary/[0.08] px-4 text-sm font-semibold text-brand transition-colors hover:bg-primary/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none dark:border-primary/25 dark:bg-primary/[0.16]"><Lightbulb aria-hidden="true" className="h-4 w-4" />Sugerir resposta</button>;
  return <section aria-label="Sugerir resposta" className="mb-2 rounded-[20px] border border-primary/15 bg-card p-3 shadow-[0_10px_30px_-18px_hsl(var(--primary)/0.55)] dark:border-primary/25">
    <div className="flex items-center justify-between gap-2"><label htmlFor={id} className="text-sm font-semibold">Qual é a dúvida?</label><button type="button" aria-label="Fechar sugestão" onClick={() => { controller.current?.abort(); setLoading(false); setOpen(false); }} className="group flex h-11 w-11 items-center justify-center rounded-full text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="grid size-9 place-items-center rounded-full bg-primary/[0.09] transition-colors group-hover:bg-primary/[0.16] motion-reduce:transition-none dark:bg-primary/[0.18]"><X aria-hidden="true" className="h-4 w-4" /></span></button></div>
    <div className="flex gap-2"><input id={id} value={question} maxLength={200} onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void ask(); } }} placeholder="Ex.: tem estacionamento?" className="h-11 min-w-0 flex-1 rounded-full border border-transparent bg-primary/[0.06] px-4 text-base outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-ring dark:bg-primary/[0.12]" /><button type="button" disabled={loading} onClick={() => void ask()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">{loading && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />}Sugerir</button></div>
    <p className="mt-2 text-xs text-muted-foreground">A IA usa só o anúncio do evento. Não cole mensagens nem dados pessoais de participantes.</p>
    <div aria-live="polite">{error && <p className="mt-2 text-sm text-destructive">{error}</p>}{result && <div className="mt-2 rounded-2xl bg-primary/[0.07] p-3 text-sm ring-1 ring-primary/10 dark:bg-primary/[0.14] dark:ring-primary/20"><p className="break-words">{result.answer}</p>{result.answered && <button type="button" onClick={() => { onUse(result.answer); setOpen(false); setResult(null); setQuestion(""); }} className="mt-1 inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Usar e revisar</button>}</div>}</div>
  </section>;
}
