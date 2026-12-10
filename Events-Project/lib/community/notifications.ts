import { createNotification, createNotifications, validateNotification } from "@/lib/notifications/create";
import { notificationCopy } from "@/lib/notifications/catalog";
import { Prisma } from "@prisma/client";
import { signal } from "./common";

export async function notifyCommunityUser(tx: Prisma.TransactionClient, eventId: string, userId: string | null, title: string, message: string): Promise<void> {
  if (!userId || !await tx.user.findUnique({ where: { id: userId }, select: { id: true } })) return;
  await createNotification(tx, notificationCopy({ ...{ userId, title, message, href: `/eventos/${eventId}/comunidade` }, type: "COMMUNITY" }));
  await signal(tx, `user:${userId}`);
}
/**
 * Official announcement → confirmed and checked-in attendees (OPP-07), one batched insert.
 * The groupKey deduplicates retried transactions; the push payload shows only public text.
 */
export async function notifyAnnouncementAudience(tx: Prisma.TransactionClient, eventId: string, eventName: string, announcementTitle: string, actorId: string): Promise<number> {
  const registrations = await tx.eventRegistration.findMany({ where: { eventId, status: { in: ["CONFIRMED", "CHECKED_IN"] } }, select: { userId: true } });
  const recipients = Array.from(new Set(registrations.map(registration => registration.userId))).filter(userId => userId !== actorId);
  if (!recipients.length) return 0;
  const groupKey = `announcement:${eventId}:${announcementTitle}`.slice(0, 160);
  const already = new Set((await tx.notification.findMany({ where: { userId: { in: recipients }, groupKey, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } }, select: { userId: true } })).map(notice => notice.userId));
  const fresh = recipients.filter(userId => !already.has(userId));
  if (fresh.length) await createNotifications(tx, fresh.map(userId => notificationCopy({ userId, title: `Comunicado: ${eventName}`, message: announcementTitle, href: `/eventos/${eventId}/comunidade`, type: "EVENT_CHANGE" as const, groupKey })));
  return fresh.length;
}
/** Title of the grouped question notice: one question keeps the original copy, more show the count. */
export function questionNoticeTitle(eventName: string, count: number): string {
  const name = eventName || "seu evento";
  return count > 1 ? `${count} perguntas novas: ${name}` : `Nova pergunta: ${name}`;
}
/** Questions already grouped in an unread notice, read back from its own title (no extra column). */
export function questionNoticeCount(title: string): number {
  const match = /^(\d+) perguntas novas: /.exec(title);
  return match ? Math.max(Number(match[1]), 1) : 1;
}
/**
 * A new question reaches the organizer and the event team, never the person who asked.
 * One unread notice per event shows the latest question and how many arrived since the last read,
 * so a busy live event does not flood the bell; it moves to the top and is pushed again.
 * Batched so the transaction stays short: one lookup, one updateMany per distinct unread count (at most the team size), one createMany each for notices and signals.
 * The push payload hides community text (lib/notifications/push.ts).
 */
export async function notifyQuestionAsked(tx: Prisma.TransactionClient, eventId: string, eventName: string, organizerId: string | null, actorId: string, question: string): Promise<number> {
  const team = await tx.communityTeamMember.findMany({ where: { eventId }, select: { userId: true } });
  const recipients = Array.from(new Set([organizerId, ...team.map(member => member.userId)]))
    .filter((userId): userId is string => !!userId && userId !== actorId);
  if (!recipients.length) return 0;
  const groupKey = `question:${eventId}`;
  const copy = (userId: string, count: number) => notificationCopy({ userId, title: questionNoticeTitle(eventName, count), message: question, href: `/eventos/${eventId}/comunidade`, type: "COMMUNITY" as const, groupKey });
  const unread = await tx.notification.findMany({ where: { userId: { in: recipients }, groupKey, readAt: null }, select: { id: true, userId: true, title: true } });
  const byCount = new Map<number, { ids: string[]; userId: string }>();
  for (const notice of unread) {
    const count = questionNoticeCount(notice.title) + 1;
    const group = byCount.get(count) ?? { ids: [], userId: notice.userId };
    group.ids.push(notice.id);
    byCount.set(count, group);
  }
  const createdAt = new Date();
  for (const [count, group] of Array.from(byCount)) {
    const { userId: _userId, ...data } = validateNotification(copy(group.userId, count));
    await tx.notification.updateMany({ where: { id: { in: group.ids }, readAt: null }, data: { ...data, createdAt, pushedAt: null } });
  }
  const notified = new Set(unread.map(notice => notice.userId));
  await createNotifications(tx, recipients.filter(userId => !notified.has(userId)).map(userId => copy(userId, 1)));
  await tx.communitySignal.createMany({ data: recipients.map(userId => ({ room: `user:${userId}` })) });
  return recipients.length;
}
export async function notifyQuestionAnswer(tx: Prisma.TransactionClient, eventId: string, authorId: string, previous: string, answer: string): Promise<void> {
  if (previous !== answer) await notifyCommunityUser(tx, eventId, authorId, "Sua pergunta foi respondida", "A organização respondeu à sua pergunta. Confira a comunidade do evento.");
}
export async function notifyTaskHelp(tx: Prisma.TransactionClient, eventId: string, ownerId: string | null, previous: string, status: string, title: string): Promise<void> {
  if (status === "HELP" && previous !== "HELP") await notifyCommunityUser(tx, eventId, ownerId, "A equipe precisa de ajuda", `Ajuda solicitada na tarefa: ${title}`);
}
