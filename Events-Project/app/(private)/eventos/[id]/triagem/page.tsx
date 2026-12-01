import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { getAuthenticatedUser } from "@/lib/adminAuth";
import { authPathWithReturn } from "@/lib/authReturn";
import { eventTriageTimeline } from "@/lib/moderation/timeline";
import prisma from "@/lib/prisma";
import { TriageRefresh } from "@/components/MyComponents/triage/TriageRefresh";
import { TriageTimelineView } from "@/components/MyComponents/triage/TriageTimelineView";
import { Button } from "@/components/ui/button";
import { Highlight } from "@/components/ui/highlight";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { StateCard } from "@/components/ui/state-card";
import type { TriageTimeline } from "@/types/triage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Passo a passo da triagem", robots: { index: false, follow: false } };

type Loaded = { status: "guest" } | { status: "error" } | { status: "ready"; timeline: TriageTimeline | null };

async function load(id: string): Promise<Loaded> {
  try {
    const user = await getAuthenticatedUser();
    if (!user) return { status: "guest" };
    return { status: "ready", timeline: await eventTriageTimeline(prisma, id, user) };
  } catch {
    console.warn("event-triage-page", "status=error");
    return { status: "error" };
  }
}

const publicStatuses: ReadonlyArray<TriageTimeline["current"]["status"]> = ["PUBLISHED", "CANCELLED", "ENDED"];

/** Step-by-step triage, for the event's organizer and admins. Anyone else gets a 404. */
export default async function EventTriagePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const loaded = await load(params.id);
  if (loaded.status === "guest") redirect(authPathWithReturn("/login", `/eventos/${encodeURIComponent(params.id)}/triagem`));
  if (loaded.status === "error") return <PageShell width="narrow" decor="ring">
    <StateCard tone="error" icon={AlertCircle} title="Não foi possível carregar o passo a passo" description="Tente novamente em instantes. O andamento do evento não muda por causa deste erro." action={<><TriageRefresh label="Tentar novamente" /><Button asChild variant="ghost"><Link href="/myEvents">Meus eventos</Link></Button></>} />
  </PageShell>;

  const { timeline } = loaded;
  if (!timeline) notFound();
  const eventPath = `/eventos/${encodeURIComponent(timeline.event.id)}`;
  const { status } = timeline.current;

  return <PageShell width="narrow" decor="ring" innerClassName="space-y-6">
    <PageHeader size="sm" eyebrow="Triagem" title={<>Passo a passo da <Highlight>triagem</Highlight></>} description={<span className="break-words">{timeline.event.name}</span>} actions={<TriageRefresh watch={status === "PENDING"} />} />
    <nav aria-label="Ações do evento" className="flex flex-wrap gap-2">
      {timeline.viewer === "organizer" && status === "CHANGES_REQUESTED" && <Button asChild variant="cta"><Link href={`${eventPath}/editar`}>Corrigir evento</Link></Button>}
      {publicStatuses.includes(status) && <Button asChild variant="outline"><Link href={eventPath}>Ver evento</Link></Button>}
      {timeline.viewer === "admin"
        ? <Button asChild variant="outline"><Link href="/EventsCreated">Abrir central de revisão</Link></Button>
        : <Button asChild variant="outline"><Link href="/myEvents">Meus eventos</Link></Button>}
    </nav>
    <section aria-labelledby="triage-history-title">
      <h2 id="triage-history-title" className="sr-only">Situação e histórico</h2>
      <TriageTimelineView timeline={timeline} />
    </section>
  </PageShell>;
}
