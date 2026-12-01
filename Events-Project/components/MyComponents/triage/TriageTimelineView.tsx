import { CheckCircle2, CircleMinus, History, PencilLine, RotateCcw, Sparkles, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { TriageApplied, TriageStepStatus, TriageStepView, TriageTimeline, TriageTimelineEntry } from "@/types/triage";

type Look = { label: string; tone: StatusTone; icon: LucideIcon };

/** Every status pairs colour with its own icon and text. */
const stepLooks: Record<TriageStepStatus, Look> = {
  pass: { label: "Aprovado", tone: "success", icon: CheckCircle2 },
  fix: { label: "Precisa de ajuste", tone: "warning", icon: PencilLine },
  review: { label: "Vai para a equipe", tone: "info", icon: UsersRound },
  skipped: { label: "Não executada", tone: "neutral", icon: CircleMinus },
};
const outcomeLooks: Record<TriageApplied, Look> = {
  published: { label: "Publicado", tone: "success", icon: CheckCircle2 },
  changes: { label: "Devolvido para ajustes", tone: "warning", icon: RotateCcw },
  admin: { label: "Enviado para a equipe", tone: "info", icon: UsersRound },
};
const bannerClasses: Record<TriageTimeline["current"]["waitingFor"], string> = {
  team: "border-primary/25 bg-primary/[0.06]",
  organizer: "border-amber-600/30 bg-amber-500/10",
  none: "border-border bg-muted/40",
};

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function EntryTime({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>Data não informada</span>;
  return <time dateTime={date.toISOString()}>{dateTime.format(date)}</time>;
}

function waitingLook(timeline: TriageTimeline): Look {
  if (timeline.current.waitingFor === "team") return { label: "Aguardando a equipe", tone: "info", icon: UsersRound };
  if (timeline.current.waitingFor === "organizer") return { label: timeline.viewer === "organizer" ? "Aguardando você" : "Aguardando o organizador", tone: "warning", icon: UserRound };
  return { label: "Nada pendente", tone: "neutral", icon: CheckCircle2 };
}

function Step({ step }: { step: TriageStepView }) {
  const look = stepLooks[step.status] ?? stepLooks.skipped;
  return <li className="py-3 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
      <div className="min-w-0">
        <p className="break-words text-sm font-medium">{step.label}</p>
        <p className="break-words text-xs leading-5 text-muted-foreground">{step.description}</p>
      </div>
      <StatusBadge tone={look.tone} icon={look.icon}>{look.label}</StatusBadge>
    </div>
    {step.messages.length > 0 && <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">{step.messages.map((message, index) => <li key={`${index}-${message}`} className="break-words">{message}</li>)}</ul>}
  </li>;
}

function Entry({ entry, compact }: { entry: TriageTimelineEntry; compact: boolean }) {
  const Heading = compact ? "h4" : "h3";
  const look = entry.kind === "triage" ? outcomeLooks[entry.outcome] ?? outcomeLooks.admin : null;
  return <div className="min-w-0 flex-1">
    <Heading className="break-words text-sm font-semibold leading-snug sm:text-base">{entry.title}</Heading>
    <p className="mt-0.5 break-words text-xs leading-5 text-muted-foreground"><EntryTime value={entry.at} /> · {entry.by}</p>
    {entry.kind === "action"
      ? entry.note && <p className="mt-2 whitespace-pre-wrap break-words rounded-[14px] bg-muted/50 p-3 text-sm leading-6">{entry.note}</p>
      : <div className={cn("mt-2 rounded-[18px] border border-border bg-card", compact ? "p-3" : "p-4")}>
        <div className="flex flex-wrap items-center gap-2">
          {look && <StatusBadge tone={look.tone} icon={look.icon}>{look.label}</StatusBadge>}
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className={cn("h-3.5 w-3.5 shrink-0", entry.aiUsed && "text-brand")} aria-hidden="true" />{entry.aiUsed ? "A IA participou desta triagem." : "A IA não participou desta triagem."}</span>
        </div>
        {entry.summary && <p className="mt-2 break-words text-sm leading-6">{entry.summary}</p>}
        {!entry.detailed && <p className="mt-2 text-sm leading-6 text-muted-foreground">Esta triagem é anterior ao passo a passo; só o resultado foi guardado.</p>}
        {entry.detailed && entry.steps.length > 0 && <ol aria-label="Etapas da triagem" className="mt-3 divide-y divide-border border-t border-border pt-3">{entry.steps.map((step, index) => <Step key={`${step.id}-${index}`} step={step} />)}</ol>}
      </div>}
  </div>;
}

type TriageTimelineViewProps = {
  timeline: TriageTimeline;
  /** Tighter spacing and deeper headings, for the admin review panel. */
  compact?: boolean;
  className?: string;
};

/** Step-by-step triage: where the event stands now and everything that happened, oldest first. */
export function TriageTimelineView({ timeline, compact = false, className }: TriageTimelineViewProps) {
  const { current, entries } = timeline;
  const waiting = waitingLook(timeline);
  return <div className={cn(compact ? "space-y-4" : "space-y-6", className)}>
    <div role="status" className={cn("rounded-[22px] border", compact ? "p-3" : "p-4 sm:p-5", bannerClasses[current.waitingFor] ?? bannerClasses.none)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={cn("min-w-0 break-words font-bold tracking-[-0.02em]", compact ? "text-base" : "text-lg")}><span className="sr-only">Situação atual: </span>{current.label}</p>
        <StatusBadge tone={waiting.tone} icon={waiting.icon}>{waiting.label}</StatusBadge>
      </div>
      <p className="mt-1.5 break-words text-sm leading-6 text-muted-foreground">{current.detail}</p>
    </div>
    {entries.length === 0
      ? <p className="rounded-[18px] border border-dashed border-border p-4 text-sm text-muted-foreground">Ainda não há etapas registradas para este evento.</p>
      : <>
        <ol aria-label="Histórico do evento, do mais antigo ao mais recente">
          {entries.map((entry, index) => {
            const last = index === entries.length - 1;
            const Icon = entry.kind === "triage" ? (outcomeLooks[entry.outcome] ?? outcomeLooks.admin).icon : History;
            return <li key={`${entry.kind}-${entry.id}-${index}`} className={cn("relative flex gap-3", !last && (compact ? "pb-4" : "pb-6"))}>
              {!last && <span aria-hidden="true" className="absolute bottom-0 left-4 top-8 w-px -translate-x-1/2 bg-border" />}
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
              <Entry entry={entry} compact={compact} />
            </li>;
          })}
        </ol>
        <p className="text-xs text-muted-foreground">Datas e horários de Brasília.</p>
      </>}
  </div>;
}
