import type { Prisma, PrismaClient } from "@prisma/client";
import { createNotificationOnce } from "../notifications/create";
import { textFlags } from "./textFlags";

export interface FlagSource { kind: "CHAT" | "PROFILE"; sourceId: string; userId: string; eventId?: string | null; text: string }
type FlagDb = Pick<PrismaClient, "contentFlag" | "user" | "notification">;

/**
 * Records a flag for an admin. Best effort and always after the message or profile was saved:
 * it never blocks, delays in a transaction or removes anything. An edited profile is looked at again.
 */
export async function flagContent(db: FlagDb, source: FlagSource): Promise<boolean> {
  const reasons = textFlags(source.text);
  if (!reasons.length) return false;
  try {
    const data = { userId: source.userId, eventId: source.eventId ?? null, excerpt: source.text.replace(/\s+/g, " ").trim().slice(0, 300), reasons };
    const where = { kind_sourceId: { kind: source.kind, sourceId: source.sourceId } };
    const previous = await db.contentFlag.findUnique({ where, select: { excerpt: true } });
    if (previous?.excerpt === data.excerpt) return false;
    await db.contentFlag.upsert({ where, create: { kind: source.kind, sourceId: source.sourceId, ...data }, update: { ...data, status: "OPEN", createdAt: new Date(), reviewedAt: null, reviewedById: null } });
    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true }, take: 50 });
    // One unread notice is enough: the page lists everything.
    for (const admin of admins) await createNotificationOnce(db as unknown as Pick<Prisma.TransactionClient, "notification">, { userId: admin.id, type: "ADMIN", title: "Conteúdo para revisar", message: "Uma mensagem ou perfil foi sinalizado pelas regras do site.", href: "/admin/sinalizacoes", groupKey: "content-flags" }, "unread");
    return true;
  } catch {
    console.warn("content-flag", "status=error");
    return false;
  }
}
