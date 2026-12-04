"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { CalendarDays, Loader2, MapPin, Route, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { AiResult, OutingPlan, OutingStop } from "@/types/ai";

const examples = ["Sábado à noite, até R$ 80", "Domingo com criança", "Algo grátis este mês"];
const unavailable = "Não foi possível montar o rolê agora. Tente novamente em instantes.";
const stopFields: Array<keyof OutingStop> = ["id", "name", "category", "dateLabel", "timeLabel", "place", "priceLabel", "reason"];

function isStop(value: unknown): value is OutingStop {
  if (!value || typeof value !== "object") return false;
  const stop = value as Record<string, unknown>;
  return stopFields.every((field) => typeof stop[field] === "string") && stop.id !== "";
}

function isPlanResult(value: unknown): value is AiResult<OutingPlan> {
  if (!value || typeof value !== "object") return false;
  const result = value as { ok?: unknown; data?: unknown; error?: unknown };
  if (result.ok === false) return typeof result.error === "string";
  if (result.ok !== true || !result.data || typeof result.data !== "object") return false;
  const data = result.data as Record<string, unknown>;
  return typeof data.understood === "string" && Array.isArray(data.stops) && data.stops.length > 0 && data.stops.every(isStop);
}

/** "Monte meu rolê": 1 to 3 real events suggested from a sentence, in a dialog so the panel stays compact. */
export function OutingPlanner({ className }: { className?: string }) {
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<OutingPlan | null>(null);
  const controller = useRef<AbortController | null>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);
  // Announces the result and brings it into view (also closes the virtual keyboard).
  useEffect(() => { if (plan) resultTitle.current?.focus(); }, [plan]);

  const changeOpen = (next: boolean) => {
    if (!next) { controller.current?.abort(); controller.current = null; setLoading(false); setError(""); }
    setOpen(next);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (controller.current) return;
    const request = text.trim().slice(0, 300);
    setPlan(null);
    if (request.length < 5) { setError("Conte o que você quer, por exemplo: sábado, até R$ 80, com criança."); return; }
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: request }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (current.signal.aborted) return;
      if (!isPlanResult(data)) { setError(unavailable); return; }
      if (!data.ok) { setError(data.error); return; }
      setPlan({ understood: data.data.understood, stops: data.data.stops.slice(0, 3) });
    } catch {
      if (!current.signal.aborted) setError(unavailable);
    } finally {
      if (controller.current === current) { setLoading(false); controller.current = null; }
    }
  };

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <button type="button" className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-xs font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ""}`}><Route aria-hidden="true" className="h-4 w-4" />Monte meu rolê</button>
    </DialogTrigger>
    {/* React events bubble through the portal: Escape here must not also collapse the home panel. */}
    <DialogContent onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }} onOpenAutoFocus={(event) => { event.preventDefault(); inputRef.current?.focus(); }} className="max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-lg grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto rounded-[22px] p-4 pt-5 sm:rounded-[22px] sm:p-6">
      <DialogHeader className="pr-8 text-left">
        <DialogTitle className="flex items-center gap-2 leading-snug"><Route aria-hidden="true" className="h-5 w-5 shrink-0 text-brand" />Monte meu rolê</DialogTitle>
        <DialogDescription>Diga quando, com quem e quanto quer gastar. A sugestão usa só eventos publicados no site.</DialogDescription>
      </DialogHeader>
      <form onSubmit={(event) => void submit(event)} aria-label="Monte meu rolê" className="space-y-3">
        <div>
          <label htmlFor={`${ids}-text`} className="text-sm font-semibold">O que você quer fazer?</label>
          <Textarea ref={inputRef} id={`${ids}-text`} value={text} onChange={(change) => setText(change.target.value)} maxLength={300} readOnly={loading} placeholder="Ex.: sábado à tarde, show de samba, até R$ 80" aria-describedby={`${ids}-note`} className="mt-1 min-h-20" />
        </div>
        <div role="group" aria-label="Exemplos de pedido" className="flex flex-wrap gap-2">
          {examples.map((example) => <button key={example} type="button" aria-disabled={loading} onClick={() => { if (loading) return; setText(example); setError(""); inputRef.current?.focus(); }} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-xs font-semibold hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:opacity-60">{example}</button>)}
        </div>
        <Button type="submit" variant="cta" aria-disabled={loading} className="w-full aria-disabled:opacity-60 sm:w-auto">{loading && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{loading ? "Montando…" : plan ? "Montar de novo" : "Montar rolê"}</Button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div aria-live="polite" className="empty:hidden">{loading && <p className="text-sm text-muted-foreground">Procurando eventos que combinam…</p>}</div>
      {plan && <section aria-labelledby={`${ids}-result`} className="border-t border-border pt-4">
        <h3 ref={resultTitle} id={`${ids}-result`} tabIndex={-1} className="scroll-mt-4 text-base font-bold tracking-[-0.02em] outline-none">{plan.stops.length === 1 ? "Sugestão com 1 evento" : `Sugestão com ${plan.stops.length} eventos`}</h3>
        {plan.understood && <p className="mt-1 break-words text-sm text-muted-foreground"><span className="font-semibold">Entendi:</span> {plan.understood}</p>}
        <ol className="mt-3 space-y-3">
          {plan.stops.map((stop, index) => <li key={stop.id} className="flex gap-3 rounded-[18px] border border-border bg-card p-4 text-sm">
            <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-brand">{index + 1}</span>
            <div className="min-w-0 flex-1">
              {stop.category && <p className="text-xs text-muted-foreground">{stop.category}</p>}
              <h4 className="break-words font-semibold leading-snug">{stop.name}</h4>
              <ul className="mt-2 space-y-1 text-muted-foreground">
                <li className="flex items-start gap-2"><CalendarDays aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><span className="min-w-0 break-words">{stop.dateLabel}{stop.timeLabel ? ` · ${stop.timeLabel}` : ""}</span></li>
                <li className="flex items-start gap-2"><MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><span className="min-w-0 break-words">{stop.place}</span></li>
                <li className="flex items-start gap-2"><Ticket aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" /><span className="min-w-0 break-words">{stop.priceLabel}</span></li>
              </ul>
              {stop.reason && <p className="mt-2 break-words leading-6">{stop.reason}</p>}
              <Link href={`/eventos/${encodeURIComponent(stop.id)}`} className="mt-1 inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">Ver evento<span className="sr-only">: {stop.name}</span><span aria-hidden="true">&nbsp;→</span></Link>
            </div>
          </li>)}
        </ol>
      </section>}
      <p id={`${ids}-note`} className="text-xs leading-5 text-muted-foreground">Sugestão gerada por IA com eventos do site. Confira data, horário e valor antes de ir. Não escreva dados pessoais.</p>
    </DialogContent>
  </Dialog>;
}
