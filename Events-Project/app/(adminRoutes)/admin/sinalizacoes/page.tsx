import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { ContentFlagList, type ContentFlagItem } from "@/components/MyComponents/admin/ContentFlagList";
import { Button } from "@/components/ui/button";
import { Highlight } from "@/components/ui/highlight";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { StateCard } from "@/components/ui/state-card";
import { getAuthenticatedAdminId } from "@/lib/adminAuth";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Conteúdo sinalizado" };

async function loadFlags(): Promise<ContentFlagItem[] | null> {
  try {
    const rows = await prisma.contentFlag.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, kind: true, excerpt: true, reasons: true, createdAt: true, eventId: true, user: { select: { name: true } }, event: { select: { nome: true } } } });
    return rows.map(row => ({ id: row.id, kind: row.kind, excerpt: row.excerpt, reasons: row.reasons, createdAt: row.createdAt.toISOString(), eventId: row.eventId, eventName: row.event?.nome ?? null, userName: row.user.name ?? "Participante" }));
  } catch {
    console.warn("content-flags-page", "status=error");
    return null;
  }
}

export default async function ContentFlagsPage() {
  // The middleware already blocks non-admins; the role is checked again before any data is loaded.
  if (!await getAuthenticatedAdminId()) redirect("/");
  const flags = await loadFlags();
  return <PageShell width="default" decor="none" innerClassName="space-y-6">
    <PageHeader size="sm" eyebrow="Administração" title={<>Conteúdo <Highlight>sinalizado</Highlight></>} description="Mensagens de chats de eventos e perfis de conexões que as regras do site marcaram. Nada foi apagado ou bloqueado: a decisão é sua." />
    {!flags ? <StateCard tone="error" icon={AlertCircle} title="Não foi possível carregar" description="O banco não respondeu. Tente de novo em instantes." action={<Button asChild variant="outline"><a href="/admin/sinalizacoes">Tentar novamente</a></Button>} />
      : flags.length === 0 ? <StateCard icon={ShieldCheck} title="Nada para revisar" description="Quando algo for sinalizado, você recebe uma notificação e o item aparece aqui." />
      : <ContentFlagList initial={flags} />}
  </PageShell>;
}
