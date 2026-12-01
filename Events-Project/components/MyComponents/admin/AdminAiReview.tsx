"use client";

import { m, useReducedMotion } from "framer-motion";
import { AlertTriangle, Archive, Check, CheckCircle2, CircleDashed, Clock3, Loader2, Minus, ShieldAlert, Sparkles, Square, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AiReviewRun } from "@/hooks/useAiReviewRun";
import { cn } from "@/lib/utils";
import type { AiReviewResult, TriageRecordItem, TriageStepId } from "@/types/triage";
import { CountUp } from "./AdminReviewQueue";
import { reviewEase, reviewSpring } from "./adminReviewTheme";

export const aiResults: ReadonlyArray<{ id: AiReviewResult; label: string; plural: string; icon: LucideIcon; dot: string }> = [
  { id: "approved", label: "aprovado", plural: "aprovados", icon: CheckCircle2, dot: "text-cta" },
  { id: "check", label: "a conferir", plural: "a conferir", icon: AlertTriangle, dot: "text-amber-300" },
  { id: "risk", label: "com risco", plural: "com risco", icon: ShieldAlert, dot: "text-red-300" },
  { id: "expired", label: "vencido", plural: "vencidos", icon: Clock3, dot: "text-white/80" },
];

const steps: ReadonlyArray<{ id: TriageStepId; label: string; working: string }> = [
  { id: "data", label: "Dados do evento", working: "Conferindo data, local e preço" },
  { id: "source", label: "Fonte oficial", working: "Relendo a página de origem" },
  { id: "safety", label: "Segurança e duplicados", working: "Procurando golpe e repetição" },
  { id: "ai", label: "Capa e texto com IA", working: "A IA está olhando a capa e o texto" },
];

export const isRunning = (run: AiReviewRun) => run.status === "running" || run.status === "stopping";

/** Light sweeping over an artwork while the event is being checked. Decorative. */
export function AiScan({ className }: { className?: string }) {
  return <span aria-hidden="true" data-ai-scan className={cn("pointer-events-none absolute inset-0 overflow-hidden bg-primary/15", className)}>
    <span className="em-ai-scan absolute inset-0 block bg-[linear-gradient(to_bottom,transparent_55%,hsl(var(--cta)/0.38)_96%,hsl(var(--cta))_100%)]" />
  </span>;
}

type BandProps = {
  run: AiReviewRun;
  counts: Record<AiReviewResult, number>;
  expired: number;
  filter: AiReviewResult | null;
  busy: boolean;
  onFilter: (result: AiReviewResult | null) => void;
  onStop: () => void;
  onPublish: () => void;
  onArchive: () => void;
};

const bandButton = "border border-white/30 text-white hover:bg-white/15 hover:text-white focus-visible:ring-white";

/** Lower part of the blue header: live progress, then the results and what to do with them. */
export function AiReviewBand({ run, counts, expired, filter, busy, onFilter, onStop, onPublish, onArchive }: BandProps) {
  const running = isRunning(run);
  const reviewed = aiResults.some(item => counts[item.id] > 0);
  if (!running && !reviewed && !expired && !run.message && !run.failed) return null;
  return <div className="border-t border-white/20 bg-black/10 px-4 pb-5 pt-3 sm:px-6">
    {running && <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-cta text-cta-foreground" aria-hidden="true">
        <span className="em-ai-pulse absolute inset-0 rounded-full bg-cta" /><Sparkles className="relative h-5 w-5" />
      </span>
      <div className="min-w-[12rem] flex-1">
        <p className="text-sm font-semibold sm:text-base">{run.status === "stopping" ? "Terminando os que já começaram…" : <>Validando <CountUp value={run.done} className="tabular-nums text-cta" /> de <span className="tabular-nums">{run.total}</span></>}</p>
        <div role="progressbar" aria-label="Validação com IA" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={run.done} className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
          <m.div initial={false} animate={{ scaleX: run.total ? run.done / run.total : 0 }} transition={{ duration: 0.6, ease: reviewEase }} style={{ transformOrigin: "left" }} className="h-full w-full rounded-full bg-cta" />
        </div>
      </div>
      <Button type="button" variant="ghost" className={bandButton} disabled={run.status === "stopping"} onClick={onStop}><Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />Parar</Button>
      <ul aria-label="Resultados desta validação" className="flex w-full flex-wrap gap-x-4 gap-y-1 text-sm text-white/90">
        {aiResults.filter(item => run.tally[item.id] > 0).map(item => <li key={item.id} className="inline-flex items-center gap-1.5"><item.icon className={cn("h-4 w-4", item.dot)} aria-hidden="true" /><CountUp value={run.tally[item.id]} className="font-semibold tabular-nums text-white" /> {run.tally[item.id] === 1 ? item.label : item.plural}</li>)}
      </ul>
    </div>}

    {!running && <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      {reviewed && <div role="group" aria-label="Filtrar pelo resultado da IA" className="flex flex-wrap gap-2">
        {aiResults.filter(item => counts[item.id] > 0).map(item => {
          const active = filter === item.id;
          return <button key={item.id} type="button" aria-pressed={active} onClick={() => onFilter(active ? null : item.id)} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-reduce:transition-none", active ? "border-white bg-white text-slate-900" : "border-white/30 text-white hover:bg-white/15")}>
            <item.icon className={cn("h-4 w-4", active ? "text-slate-700" : item.dot)} aria-hidden="true" /><span className="tabular-nums">{counts[item.id]}</span> {counts[item.id] === 1 ? item.label : item.plural}
          </button>;
        })}
      </div>}
      <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
        {expired > 0 && <Button type="button" variant="ghost" className={bandButton} disabled={busy} onClick={onArchive}><Archive className="h-4 w-4" aria-hidden="true" />Retirar {expired} {expired === 1 ? "vencido" : "vencidos"}</Button>}
        {counts.approved > 0 && <Button type="button" variant="cta" className="font-semibold focus-visible:ring-white" disabled={busy} onClick={onPublish}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{counts.approved === 1 ? "Publicar o aprovado" : `Publicar os ${counts.approved} aprovados`}</Button>}
      </div>
    </div>}
    {!running && (run.message || run.failed > 0) && <p role="status" className="mt-2 flex items-start gap-2 text-sm text-white"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" /><span>{run.message}{run.failed > 0 && ` ${run.failed} ${run.failed === 1 ? "evento não pôde ser validado" : "eventos não puderam ser validados"}.`}</span></p>}
  </div>;
}

const stepStyle: Record<TriageRecordItem["status"], { icon: LucideIcon; className: string; label: string }> = {
  pass: { icon: Check, className: "bg-emerald-600 text-white", label: "aprovado" },
  fix: { icon: AlertTriangle, className: "bg-amber-400 text-amber-950", label: "a conferir" },
  review: { icon: ShieldAlert, className: "bg-destructive text-destructive-foreground", label: "risco" },
  skipped: { icon: Minus, className: "bg-muted text-muted-foreground", label: "não se aplica" },
};

/** The four steps of the event on screen, marked only as the server confirms each one. */
export function AiReviewSteps({ items, done, total }: { items: TriageRecordItem[]; done: number; total: number }) {
  const reduced = useReducedMotion();
  return <section aria-label="Validação com IA em andamento" className="overflow-hidden rounded-2xl border border-primary/25 bg-primary/5 p-3">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />Validando com IA<span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">{done} de {total}</span></h3>
    <ol className="mt-2.5 space-y-2">
      {steps.map((step, index) => {
        const item = items.find(value => value.id === step.id);
        const working = !item && index === items.length;
        const style = item ? stepStyle[item.status] : null;
        const Icon = style?.icon ?? (working ? Loader2 : CircleDashed);
        return <li key={step.id} className="flex items-start gap-2.5">
          <m.span key={item ? "done" : "wait"} initial={reduced || !item ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reviewSpring} aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-full", style?.className ?? (working ? "text-brand" : "text-muted-foreground/60"))}><Icon className={cn("h-3.5 w-3.5", working && "h-4 w-4 motion-safe:animate-spin")} strokeWidth={2.5} /></m.span>
          <div className="min-w-0 pt-0.5">
            <p className={cn("text-sm font-medium", !item && !working && "text-muted-foreground")}>{step.label}{style && <span className="sr-only">: {style.label}</span>}</p>
            {working && <p className="text-xs text-muted-foreground">{step.working}…</p>}
            {item && (item.status === "fix" || item.status === "review") && <p className="break-words text-xs text-muted-foreground">{item.messages.join(" ")}</p>}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
