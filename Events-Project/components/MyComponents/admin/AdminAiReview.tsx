"use client";

import { m, useReducedMotion } from "framer-motion";
import { AlertTriangle, Archive, Check, CheckCircle2, CircleDashed, Clock3, Loader2, Minus, ScanLine, ShieldAlert, Sparkles, Square, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AiReviewRun } from "@/hooks/useAiReviewRun";
import { cn } from "@/lib/utils";
import type { AiReviewResult, TriageRecordItem, TriageStepId } from "@/types/triage";
import { CountUp } from "./AdminReviewQueue";
import { reviewEase, reviewSpring } from "./adminReviewTheme";

export const aiResults: ReadonlyArray<{ id: AiReviewResult; label: string; plural: string; icon: LucideIcon; tone: string }> = [
  { id: "approved", label: "aprovado", plural: "aprovados", icon: CheckCircle2, tone: "text-emerald-700 dark:text-emerald-300" },
  { id: "check", label: "a conferir", plural: "a conferir", icon: AlertTriangle, tone: "text-amber-700 dark:text-amber-300" },
  { id: "risk", label: "com risco", plural: "com risco", icon: ShieldAlert, tone: "text-destructive" },
  { id: "expired", label: "vencido", plural: "vencidos", icon: Clock3, tone: "text-muted-foreground" },
];

const steps: ReadonlyArray<{ id: TriageStepId; label: string; working: string }> = [
  { id: "data", label: "Dados do evento", working: "Conferindo data, local e preço" },
  { id: "source", label: "Fonte oficial", working: "Relendo a página de origem" },
  { id: "safety", label: "Segurança e duplicados", working: "Procurando golpe e repetição" },
  { id: "ai", label: "Capa e texto com IA", working: "A IA está olhando a capa e o texto" },
];

export const isRunning = (run: AiReviewRun) => run.status === "running" || run.status === "stopping";

/** What the server is checking now for one event: the first step it has not confirmed yet. */
export function aiStepLabel(items: readonly TriageRecordItem[]) {
  return steps.find(step => !items.some(item => item.id === step.id))?.working ?? "Fechando o resultado";
}

const corners = ["left-1 top-1 border-l-2 border-t-2 rounded-tl-[4px]", "right-1 top-1 border-r-2 border-t-2 rounded-tr-[4px]", "bottom-1 left-1 border-b-2 border-l-2 rounded-bl-[4px]", "bottom-1 right-1 border-b-2 border-r-2 rounded-br-[4px]"];

/**
 * Viewfinder over an artwork while the server checks the event: corner brackets lock on once,
 * then a thin line crosses the image top to bottom. Decorative; reduced motion keeps only the brackets.
 */
export function AiViewfinder({ className }: { className?: string }) {
  return <span aria-hidden="true" data-ai-scan className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
    <span className="absolute inset-0 bg-[hsl(222_47%_8%/0.3)]" />
    <span className="em-ai-scan absolute inset-0 block" style={{ background: "linear-gradient(to bottom, transparent calc(100% - 16px), hsl(var(--cta) / 0.32) calc(100% - 2px), hsl(var(--cta)) calc(100% - 2px))" }} />
    <m.span initial={{ opacity: 0, scale: 1.18 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22, ease: reviewEase }} className="absolute inset-0 block">
      {corners.map(corner => <span key={corner} className={cn("absolute size-2.5 border-white [filter:drop-shadow(0_0_1px_rgb(0_0_0/0.7))]", corner)} />)}
    </m.span>
  </span>;
}

/** Compact live progress of "Validar com IA", inside the header. The run's own progressbar. */
export function AiRunHud({ run, onStop }: { run: AiReviewRun; onStop: () => void }) {
  const stopping = run.status === "stopping";
  return <div className="mt-3 border-t border-border pt-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand" aria-hidden="true"><ScanLine className="h-[18px] w-[18px]" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{stopping ? "Terminando os que já começaram…" : "Validando com IA"}</p>
        <p className="text-xs text-muted-foreground"><CountUp value={run.done} className="font-semibold tabular-nums text-foreground" /> de <span className="tabular-nums">{run.total}</span> conferidos</p>
      </div>
      <ul aria-label="Resultados desta validação" className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-medium max-sm:order-last max-sm:w-full">
        {aiResults.filter(item => run.tally[item.id] > 0).map(item => <li key={item.id} className="inline-flex items-center gap-1"><item.icon className={cn("h-3.5 w-3.5", item.tone)} aria-hidden="true" /><span className="tabular-nums">{run.tally[item.id]}</span> {run.tally[item.id] === 1 ? item.label : item.plural}</li>)}
      </ul>
      <Button type="button" variant="outline" size="sm" disabled={stopping} onClick={onStop}><Square className="h-3 w-3 fill-current" aria-hidden="true" />Parar</Button>
    </div>
    <div role="progressbar" aria-label="Validação com IA" aria-valuemin={0} aria-valuemax={run.total} aria-valuenow={run.done} className="mt-2.5 h-1 overflow-hidden rounded-full bg-muted">
      <m.div initial={false} animate={{ scaleX: run.total ? run.done / run.total : 0 }} transition={{ duration: 0.4, ease: reviewEase }} style={{ transformOrigin: "left" }} className="h-full w-full rounded-full bg-primary" />
    </div>
  </div>;
}

type StripProps = {
  run: AiReviewRun;
  counts: Record<AiReviewResult, number>;
  expired: number;
  filter: AiReviewResult | null;
  busy: boolean;
  onFilter: (result: AiReviewResult | null) => void;
  onPublish: () => void;
  onArchive: () => void;
};

/** Light strip under the header: what the AI found, as filters, and what to do with it. Hidden while a run is in progress. */
export function AiResultsStrip({ run, counts, expired, filter, busy, onFilter, onPublish, onArchive }: StripProps) {
  const reviewed = aiResults.some(item => counts[item.id] > 0);
  if (isRunning(run) || (!reviewed && !expired && !run.message && !run.failed)) return null;
  return <section aria-label="Resultado da validação com IA" className="mb-3 rounded-[18px] border border-border bg-card px-3 py-2 shadow-[var(--em-shadow-card)] sm:px-4">
    <div className="flex flex-wrap items-center gap-2">
      {reviewed && <div role="group" aria-label="Filtrar pelo resultado da IA" className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Sparkles className="h-3.5 w-3.5 text-brand" aria-hidden="true" />IA</span>
        {aiResults.filter(item => counts[item.id] > 0).map(item => {
          const active = filter === item.id;
          return <button key={item.id} type="button" aria-pressed={active} onClick={() => onFilter(active ? null : item.id)} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none", active ? "border-primary/50 bg-primary/10 text-foreground" : "border-border hover:border-primary/40 hover:bg-primary/[0.05]")}>
            <item.icon className={cn("h-4 w-4", item.tone)} aria-hidden="true" /><span className="font-semibold tabular-nums">{counts[item.id]}</span> {counts[item.id] === 1 ? item.label : item.plural}
          </button>;
        })}
      </div>}
      {(expired > 0 || counts.approved > 0) && <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {expired > 0 && <Button type="button" variant="outline" disabled={busy} onClick={onArchive}><Archive className="h-4 w-4" aria-hidden="true" />Retirar {expired} {expired === 1 ? "vencido" : "vencidos"}</Button>}
        {counts.approved > 0 && <Button type="button" variant="cta" disabled={busy} onClick={onPublish}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />{counts.approved === 1 ? "Publicar o aprovado" : `Publicar os ${counts.approved} aprovados`}</Button>}
      </div>}
    </div>
    {(run.message || run.failed > 0) && <p role="status" className="mt-1.5 flex items-start gap-2 text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" /><span>{run.message}{run.failed > 0 && ` ${run.failed} ${run.failed === 1 ? "evento não pôde ser validado" : "eventos não puderam ser validados"}.`}</span></p>}
  </section>;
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
  const working = steps.find(step => !items.some(item => item.id === step.id))?.id;
  return <section aria-label="Validação com IA em andamento" className="overflow-hidden rounded-2xl border border-primary/25 bg-primary/5 p-3">
    <h3 className="flex items-center gap-2 text-sm font-semibold"><ScanLine className="h-4 w-4 text-brand" aria-hidden="true" />Validando com IA<span className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">{done} de {total}</span></h3>
    <ol className="mt-2.5 space-y-2">
      {steps.map(step => {
        const item = items.find(value => value.id === step.id);
        const current = !item && step.id === working;
        const style = item ? stepStyle[item.status] : null;
        const Icon = style?.icon ?? (current ? Loader2 : CircleDashed);
        return <li key={step.id} className="flex items-start gap-2.5">
          <m.span key={item ? "done" : "wait"} initial={reduced || !item ? false : { scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={reviewSpring} aria-hidden="true" className={cn("flex size-6 shrink-0 items-center justify-center rounded-full", style?.className ?? (current ? "text-brand" : "text-muted-foreground/60"))}><Icon className={cn("h-3.5 w-3.5", current && "h-4 w-4 motion-safe:animate-spin")} strokeWidth={2.5} /></m.span>
          <div className="min-w-0 pt-0.5">
            <p className={cn("text-sm font-medium", !item && !current && "text-muted-foreground")}>{step.label}{style && <span className="sr-only">: {style.label}</span>}</p>
            {current && <p className="text-xs text-muted-foreground">{step.working}…</p>}
            {item && (item.status === "fix" || item.status === "review") && <p className="break-words text-xs text-muted-foreground">{item.messages.join(" ")}</p>}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
