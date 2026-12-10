"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ClipboardList, ListOrdered, MessageCircle, PackageSearch, Megaphone, RefreshCw, Star, UsersRound } from "lucide-react";
import { useCommunityChanges } from "@/hooks/useCommunityChanges";
import type { CommunitySection } from "@/lib/community/liveChanges";
import type { CommunityEventSnapshot } from "@/types/community";
import { FadeInView } from "@/components/animations/FadeInView";
import { useCommunityRealtime } from "@/hooks/useCommunityRealtime";
import { useToastMessage } from "@/hooks/useToastMessage";
import { COMMUNITY_SAVED_MESSAGE, useCommunityResource } from "./CommunityResource";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CommunityAction, CommunityCard, CommunityInteractionBoundary, CommunityStaleBanner } from "./CommunityUI";
import { CommunityHubSkeleton, CommunityLiveStatus, CommunityShortcuts } from "./CommunityLiveTop";
import { CommunityAnnouncements, CommunityFeedback, CommunityLostFound, CommunityPolls, CommunityProgram, CommunityQuestions, CommunityQueues, CommunityTeam } from "./CommunityEventSections";

const sections = [
  { id: "announcements", label: "Avisos", icon: Megaphone, component: CommunityAnnouncements },
  { id: "questions", label: "Perguntas", icon: MessageCircle, component: CommunityQuestions },
  { id: "polls", label: "Enquetes", icon: ClipboardList, component: CommunityPolls },
  { id: "program", label: "Programação", icon: CalendarDays, component: CommunityProgram },
  { id: "queues", label: "Filas", icon: ListOrdered, component: CommunityQueues },
  { id: "team", label: "Equipe", icon: UsersRound, component: CommunityTeam },
  { id: "lost", label: "Achados", icon: PackageSearch, component: CommunityLostFound },
  { id: "feedback", label: "Avaliação", icon: Star, component: CommunityFeedback },
] as const;

export default function CommunityEventHub({ eventId }: { eventId: string }) {
  const resource = useCommunityResource<CommunityEventSnapshot>(`/api/community/events/${encodeURIComponent(eventId)}`);
  useToastMessage(resource.message, resource.message === COMMUNITY_SAVED_MESSAGE ? "success" : "error");
  const [selected, setSelected] = useState<CommunitySection>("announcements");
  useEffect(() => { setSelected("announcements"); }, [resource.identity]);
  const realtime = useCommunityRealtime({ eventId }, resource.refresh);
  const available = sections.filter(section => section.id !== "team" || resource.data?.permissions.manage || resource.data?.permissions.team);
  const section = available.find(item => item.id === selected) ?? available[0];
  const Section = section.component;
  const panel = useRef<HTMLDivElement>(null);
  const changes = useCommunityChanges({ data: resource.data, identity: resource.identity, revision: resource.revision, source: resource.lastChangeSource, selected: section.id, panel });
  return <CommunityInteractionBoundary online={resource.online}><div className="em-page w-full min-w-0 px-4 py-6 sm:px-6 lg:px-10" data-decor="ring"><div className="mx-auto max-w-5xl space-y-6">
    <FadeInView><header className="flex items-start gap-3">
      <Link href={`/eventos/${encodeURIComponent(eventId)}`} aria-label="Detalhes do evento" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors motion-reduce:transition-none hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"><ArrowLeft aria-hidden="true" className="size-5" /></Link>
      <div className="min-w-0 flex-1">
        <p className="em-eyebrow hidden sm:inline-flex">Comunidade do evento</p>
        <h1 title={resource.data?.event.name} className="em-title line-clamp-2 break-words text-[22px] leading-tight sm:mt-2 sm:text-[clamp(30px,3.4vw,40px)] sm:leading-[1.06]">{resource.data?.event.name ?? (resource.loading ? <><span className="sr-only">Carregando o evento</span><span aria-hidden="true" className="block h-7 w-3/4 animate-pulse rounded-full bg-muted motion-reduce:animate-none" /></> : "Comunidade do evento")}</h1>
        <p className="em-subtitle mt-2 hidden sm:block">Leia os avisos oficiais, tire dúvidas e acompanhe as atividades em um só lugar.</p>
        <div className="mt-1.5 sm:mt-3"><CommunityLiveStatus realtime={realtime} error={resource.error} lastSuccessfulAt={resource.lastSuccessfulAt} /></div>
      </div>
      <Button type="button" variant="outline" size="icon" aria-label="Atualizar agora" title="Atualizar agora" disabled={resource.loading || resource.refreshing || !resource.online} onClick={() => void resource.refresh()} className="shrink-0 rounded-full"><RefreshCw aria-hidden="true" className={cn("size-5", resource.refreshing && "animate-spin motion-reduce:animate-none")} /></Button>
    </header></FadeInView>
    {resource.data && <CommunityShortcuts eventId={eventId} team={resource.data.permissions.team || resource.data.permissions.manage} today={resource.data.event.today === true} />}
    <CommunityStaleBanner error={resource.error} hasData={!!resource.data} online={resource.online} refreshing={resource.refreshing} refresh={() => void resource.refresh()} />
    {resource.loading ? <CommunityHubSkeleton /> : resource.error && !resource.data ? <CommunityCard><p role="alert" className="text-sm">{resource.error}</p><CommunityAction busy={false} onClick={() => void resource.refresh()}>Tentar novamente</CommunityAction></CommunityCard> : resource.data && <>
      {!resource.data.permissions.authenticated && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4"><p className="text-sm">Você pode acompanhar a comunidade. Entre para perguntar, votar e participar.</p><Link href="/login" className="inline-flex min-h-11 items-center rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground">Entrar</Link></div>}
      <div aria-live="polite" className="space-y-2">{changes.notices.map(notice => {
        const snapshot = resource.data;
        if (!snapshot) return null;
        const queue = notice.kind === "queue-called" ? snapshot.queues.find(item => item.id === notice.id) : null;
        const activity = notice.kind === "activity-live" ? snapshot.program.find(item => item.id === notice.id) : null;
        if (queue && (queue.state === "CLOSED" || queue.mine?.status !== "CALLED") || activity && activity.status !== "LIVE" || !queue && !activity) return null;
        return <aside key={notice.kind + notice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4"><p className="min-w-0 break-words text-sm font-medium">{queue ? `Chegou sua vez em ${queue.title}. Confira as orientações da fila.` : `${activity?.title} começou. Confira a programação.`}</p><div className="flex flex-wrap gap-3"><button type="button" className="min-h-10 text-sm font-semibold text-brand underline underline-offset-4" onClick={() => setSelected(queue ? "queues" : "program")}>{queue ? "Ver fila" : "Ver programação"}</button><button type="button" className="min-h-10 text-sm text-muted-foreground underline underline-offset-4" onClick={() => changes.dismiss(notice)}>Dispensar aviso</button></div></aside>;
      })}</div>
      <nav aria-label="Seções da comunidade" className="grid grid-cols-2 gap-2 rounded-[22px] border bg-card p-2 sm:grid-cols-4 shadow-[var(--em-shadow-card)]">{available.map(item => { const Icon = item.icon; return <button key={item.id} type="button" aria-current={section.id === item.id ? "page" : undefined} onClick={() => setSelected(item.id)} className={`flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${section.id === item.id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}><Icon className="size-4 shrink-0" aria-hidden="true" />{item.label}{!!changes.counts[item.id] && <span className="grid size-5 shrink-0 place-items-center rounded-full bg-foreground/10 text-[11px]" aria-label={`${changes.counts[item.id] === 9 ? "9 ou mais" : changes.counts[item.id]} mudanças desde a última leitura`}>{changes.counts[item.id] === 9 ? "9+" : changes.counts[item.id]}</span>}</button>; })}</nav>
      <div ref={panel} key={section.id + ":" + resource.identity}><Section data={resource.data} busy={resource.busy} act={resource.act} userId={resource.userId} /></div>
    </>}
  </div></div></CommunityInteractionBoundary>;
}
