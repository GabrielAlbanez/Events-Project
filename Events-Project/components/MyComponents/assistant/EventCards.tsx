"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ArrowRight, CalendarDays, ExternalLink, MapPin, TriangleAlert, UserRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { EventBrief, EventDetails, PendingEvent, StoredTriage } from "@/lib/assistant/tools/read";
import { eventsOf, type Ask, type ToolMessage } from "./conversation";
import styles from "./Assistant.module.css";

const linkClass = "inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function Fact({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <span className="flex min-w-0 items-start gap-1.5"><Icon aria-hidden="true" className="mt-[3px] h-3.5 w-3.5 shrink-0 text-brand" /><span className="min-w-0 break-words">{children}</span></span>;
}

/** When, where and who. Used inside a button too, so there are only spans here. */
function Facts({ event }: { event: EventBrief }) {
  return <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] leading-5 text-muted-foreground">
    <Fact icon={CalendarDays}>{event.schedule}</Fact>
    {event.city && <Fact icon={MapPin}>{event.city}</Fact>}
    <Fact icon={UserRound}><span className="sr-only">Organizador: </span>{event.organizer}</Fact>
  </span>;
}

const Starts = ({ event }: { event: EventBrief }) => event.startsIn ? <span className="inline-flex items-center rounded-full bg-cta/20 px-2.5 py-0.5 text-xs font-semibold leading-5 text-[color:var(--em-highlight-ink)]">{event.startsIn}</span> : null;

export function EventFacts({ event }: { event: EventBrief }) {
  return <div className="min-w-0 space-y-2">
    <p className="break-words text-[17px] font-bold leading-snug tracking-[-0.02em]">{event.name}</p>
    <Starts event={event} />
    <Facts event={event} />
  </div>;
}

/** Another tab: leaving the admin pages would end the conversation. */
export function EventPageLink({ event }: { event: Pick<EventBrief, "id" | "name"> }) {
  return <a href={`/eventos/${encodeURIComponent(event.id)}`} target="_blank" rel="noopener noreferrer" className={linkClass}>
    Abrir página do evento<span className="sr-only">: {event.name} (outra aba)</span><ExternalLink aria-hidden="true" className="h-4 w-4" />
  </a>;
}

function Problems({ problems }: { problems: string[] }) {
  return problems.length ? <span className="flex w-fit max-w-full items-start gap-1.5 rounded-xl bg-destructive/10 px-2.5 py-0.5 text-xs font-medium leading-5"><TriangleAlert aria-hidden="true" className="mt-[3px] h-3.5 w-3.5 shrink-0 text-destructive" /><span className="min-w-0 break-words"><span className="sr-only">Atenção: </span>{problems.join(", ")}</span></span> : null;
}

const isPendingEvent = (event: EventBrief): event is PendingEvent => "problems" in event;

/** Numbered, because the admin can say "o segundo". A tap opens the summary without spending AI. */
function EventList({ events, onAsk, busy }: { events: EventBrief[]; onAsk: (ask: Ask) => void; busy: boolean }) {
  return <ol className="space-y-2.5">
    {events.map((event, index) => <li key={event.id} className={styles.item} style={{ "--delay": `${Math.min(index, 6) * 45}ms` } as CSSProperties}>
      <button type="button" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: `Resumo de ${event.name}`, tool: "get_event_summary", params: { eventId: event.id } })} className={cn("em-surface group flex w-full items-start gap-3 p-3.5 text-left sm:gap-4 sm:p-4", styles.tappable)}>
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-primary/10 text-base font-bold tabular-nums text-brand">{index + 1}</span>
        <span className="min-w-0 flex-1 space-y-1.5">
          <span className="line-clamp-2 break-words text-[15px] font-bold leading-snug tracking-[-0.01em]">{event.name}</span>
          <Facts event={event} />
          <span className="flex flex-wrap items-center gap-1.5 empty:hidden">
            <Starts event={event} />
            {isPendingEvent(event) ? <Problems problems={event.problems} /> : <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold leading-5 text-muted-foreground">{event.status}</span>}
          </span>
        </span>
        <span className="sr-only">Ver resumo</span>
        <ArrowRight aria-hidden="true" className={cn("mt-3 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-brand", styles.arrow)} />
      </button>
    </li>)}
  </ol>;
}

function DetailsCard({ event }: { event: EventDetails }) {
  const facts = [["Situação", event.status], ["Local", event.address], ["Preço", event.price], ["Categoria", event.category], ["Classificação", event.ageRating], ["Análise", event.triage], ["Último recado", event.reviewNote]].filter(([, value]) => value);
  return <article className="em-surface space-y-3.5 p-4 sm:p-5">
    <EventFacts event={event} />
    <Problems problems={event.problems} />
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 rounded-[14px] bg-muted/60 px-3.5 py-3 text-sm leading-6">
      {facts.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="min-w-0 break-words font-medium">{value}</dd></div>)}
    </dl>
    {event.description && <p className="line-clamp-6 whitespace-pre-line break-words text-sm leading-6 text-muted-foreground">{event.description}</p>}
    <EventPageLink event={event} />
  </article>;
}

function TriageCard({ event, triage }: { event: EventBrief; triage: StoredTriage | null }) {
  return <article className="em-surface space-y-3.5 p-4 sm:p-5">
    <EventFacts event={event} />
    <p className="break-words text-sm font-semibold leading-6">{triage ? triage.result : "Este evento ainda não foi analisado."}</p>
    {triage?.stale && <p className="text-sm leading-6 text-muted-foreground">O evento mudou depois dessa análise.</p>}
    {triage && triage.reasons.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">{triage.reasons.map((reason, index) => <li key={index} className="break-words">{reason}</li>)}</ul>}
  </article>;
}

/** Another page of the admin, in this tab: Mira's window closes and the conversation stays. */
export function AdminLink({ href, label, onNavigate }: { href: string; label: string; onNavigate: (href: string) => void }) {
  return <Link href={href} onClick={event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onNavigate(href); }} className={linkClass}>{label}<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>;
}

/** What a tool found. Counts and "not found" stay out: the sentence next to them already says it. */
export function ToolCard({ message, onAsk, onNavigate, busy }: { message: ToolMessage; onAsk: (ask: Ask) => void; onNavigate: (href: string) => void; busy: boolean }) {
  const { result } = message;
  const pageLink = (href: string, label: string) => <AdminLink href={href} label={label} onNavigate={onNavigate} />;

  if (result.status === "ok") {
    const { data } = result;
    if ("href" in data) return pageLink(data.href, `Ir para ${data.label}`);
    if (message.name === "count_pending_reports") return "pending" in data && data.pending > 0 ? pageLink("/admin/reports", "Ver denúncias") : null;
    if ("address" in data) return <DetailsCard event={data} />;
    if ("event" in data) return <TriageCard event={data.event} triage={data.triage} />;
  }
  const events = eventsOf(message);
  if (!events?.length) return null;
  const more = result.status === "ok" && "remaining" in result.data ? result.data.remaining : 0;
  return <div className="space-y-3">
    <EventList events={events} onAsk={onAsk} busy={busy} />
    {more > 0 && <Button type="button" variant="outline" size="sm" aria-disabled={busy} onClick={() => onAsk({ kind: "tool", label: "Ver os próximos da fila", tool: "list_pending", params: { afterId: events[events.length - 1].id } })}>Ver os próximos</Button>}
  </div>;
}
