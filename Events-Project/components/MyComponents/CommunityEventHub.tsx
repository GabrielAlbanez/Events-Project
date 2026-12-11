"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, ChevronRight, CircleAlert, ClipboardList, ListOrdered, MessageCircle, PackageSearch, Megaphone, RefreshCw, Star, UsersRound } from "lucide-react";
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
import { CommunityHubSkeleton, CommunityShortcutsSkeleton, CommunityLiveStatus, CommunityShortcuts } from "./CommunityLiveTop";
import { CommunityTabBar, communityTabId, type CommunityTab } from "./CommunityTabBar";
import { communityToastMessage, questionCounts, type QuestionFilter } from "@/lib/community/livePage";
import { CommunityFeedback, CommunityLostFound, CommunityPolls, CommunityProgram, CommunityQueues, CommunityTeam } from "./CommunityEventSections";
import { CommunityQuestions } from "./CommunityQuestionsPanel";
import { CommunityAnnouncements } from "./CommunityAnnouncementsPanel";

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
  const [selected, setSelected] = useState<CommunitySection>("announcements");
  const [questionFilter, setQuestionFilter] = useState<QuestionFilter>("pending");
  useEffect(() => { setSelected("announcements"); }, [resource.identity]);
  const realtime = useCommunityRealtime({ eventId }, resource.refresh);
  const available = sections.filter(section => section.id !== "team" || resource.data?.permissions.manage || resource.data?.permissions.team);
  const section = available.find(item => item.id === selected) ?? available[0];
  const Section = section.component;
  useToastMessage(communityToastMessage(resource.message, resource.messageInline, COMMUNITY_SAVED_MESSAGE), resource.message === COMMUNITY_SAVED_MESSAGE ? "success" : "error");
  const panel = useRef<HTMLDivElement>(null);
  const ids = useId();
  const panelId = `${ids}-panel`;
  const changes = useCommunityChanges({ data: resource.data, identity: resource.identity, revision: resource.revision, source: resource.lastChangeSource, selected: section.id, panel });
  const team = !!(resource.data?.permissions.team || resource.data?.permissions.manage);
  const pending = resource.data ? questionCounts(resource.data.questions).pending : 0;
  // Team: the Perguntas counter is the number of unanswered questions and does not reset on open. Everything else keeps "changes since last read".
  // Opening Perguntas starts on "Sem resposta" when there is any; answering the last one does not switch the filter by itself.
  const select = (id: CommunitySection) => {
    if (id === "questions" && section.id !== "questions") setQuestionFilter(pending > 0 ? "pending" : "answered");
    setSelected(id);
  };
  const openPending = () => { setQuestionFilter("pending"); setSelected("questions"); };
  const tabs: CommunityTab[] = available.map(({ id, label, icon }) => {
    const count = id === "questions" && team ? pending : changes.counts[id] ?? 0;
    const countText = id === "questions" && team ? (count > 99 ? "99+" : String(count)) : count >= 9 ? "9+" : String(count);
    const countLabel = id === "questions" && team ? `${count} ${count === 1 ? "pergunta sem resposta" : "perguntas sem resposta"}` : `${count >= 9 ? "9 ou mais" : count} mudanças desde a última leitura`;
    return { id, label, icon, count, countText, countLabel };
  });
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
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
    {/* Side column on desktop (summary + shortcuts); on mobile it stays above the tabs, in the same DOM order. */}
    <aside aria-label="Resumo e atalhos" className="min-w-0 space-y-3 empty:hidden lg:sticky lg:top-[calc(var(--site-header-height,76px)+1rem)] lg:col-start-2 lg:row-start-1">
    {team && pending > 0 && <button type="button" onClick={openPending} className="flex min-h-14 w-full items-center gap-3 rounded-[22px] border border-primary/25 bg-primary/5 px-4 py-2 text-left shadow-sm transition-colors motion-reduce:transition-none hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"><span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><CircleAlert className="size-5" /></span><span className="min-w-0 flex-1 text-sm font-semibold">{pending} {pending === 1 ? "pergunta sem resposta" : "perguntas sem resposta"}</span><ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" /></button>}
    {resource.data ? <CommunityShortcuts eventId={eventId} team={resource.data.permissions.team || resource.data.permissions.manage} today={resource.data.event.today === true} /> : resource.loading && <CommunityShortcutsSkeleton />}
    </aside>
    <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
    <CommunityStaleBanner error={resource.error} hasData={!!resource.data} online={resource.online} refreshing={resource.refreshing} refresh={() => void resource.refresh()} />
    {resource.loading ? <CommunityHubSkeleton /> : resource.error && !resource.data ? <CommunityCard><p role="alert" className="text-sm">{resource.error}</p><CommunityAction busy={false} onClick={() => void resource.refresh()}>Tentar novamente</CommunityAction></CommunityCard> : resource.data && <>
      {!resource.data.permissions.authenticated && <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4"><p className="text-sm">Você pode acompanhar a comunidade. Entre para perguntar, votar e participar.</p><Link href="/login" className="inline-flex min-h-11 items-center rounded-full bg-cta px-4 text-sm font-semibold text-cta-foreground">Entrar</Link></div>}
      <div aria-live="polite" className="space-y-2 empty:-mb-6">{changes.notices.map(notice => {
        const snapshot = resource.data;
        if (!snapshot) return null;
        const queue = notice.kind === "queue-called" ? snapshot.queues.find(item => item.id === notice.id) : null;
        const activity = notice.kind === "activity-live" ? snapshot.program.find(item => item.id === notice.id) : null;
        if (queue && (queue.state === "CLOSED" || queue.mine?.status !== "CALLED") || activity && activity.status !== "LIVE" || !queue && !activity) return null;
        return <aside key={notice.kind + notice.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4"><p className="min-w-0 break-words text-sm font-medium">{queue ? `Chegou sua vez em ${queue.title}. Confira as orientações da fila.` : `${activity?.title} começou. Confira a programação.`}</p><div className="flex flex-wrap gap-3"><button type="button" className="min-h-11 text-sm font-semibold text-brand underline underline-offset-4" onClick={() => select(queue ? "queues" : "program")}>{queue ? "Ver fila" : "Ver programação"}</button><button type="button" className="min-h-11 text-sm text-muted-foreground underline underline-offset-4" onClick={() => changes.dismiss(notice)}>Dispensar aviso</button></div></aside>;
      })}</div>
      <CommunityTabBar tabs={tabs} selected={section.id} onSelect={select} idPrefix={ids} panelId={panelId} />
      <div ref={panel} key={section.id + ":" + resource.identity} id={panelId} role="tabpanel" aria-labelledby={communityTabId(ids, section.id)} tabIndex={0} className="rounded-[22px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{section.id === "questions" ? <CommunityQuestions data={resource.data} busy={resource.busy} act={resource.act} userId={resource.userId} message={resource.message} saved={resource.saved} filter={questionFilter} onFilterChange={setQuestionFilter} /> : section.id === "announcements" ? <CommunityAnnouncements data={resource.data} busy={resource.busy} act={resource.act} userId={resource.userId} message={resource.message} saved={resource.saved} /> : <Section data={resource.data} busy={resource.busy} act={resource.act} userId={resource.userId} />}</div>
    </>}
    </div>
    </div>
  </div></div></CommunityInteractionBoundary>;
}
