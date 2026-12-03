import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { isNotificationHref, notificationCatalog } from "./catalog";

const schema = z.object({
  userId: z.string().min(1), title: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(160), href: z.string().refine(isNotificationHref, "Destino de notificação inválido."),
  type: z.enum(["EVENT_CHANGE", "EVENT_REMINDER", "COMMUNITY", "CONNECTION", "CHECKIN", "ADMIN", "SYSTEM"]).default("SYSTEM"),
  priority: z.enum(["normal", "high"]).optional(), groupKey: z.string().max(160).nullable().optional(),
  image: z.string().trim().max(2048).nullable().optional(),
});
export type CreateNotificationInput = z.input<typeof schema>;
type NotificationStore = Pick<Prisma.TransactionClient, "notification">;
export function validateNotification(input: CreateNotificationInput) {
  const parsed = schema.parse(input);
  return { ...parsed, priority: parsed.priority ?? notificationCatalog[parsed.type].priority };
}
export async function createNotification(db: NotificationStore, input: CreateNotificationInput) {
  return db.notification.create({ data: validateNotification(input) });
}
/** Idempotent by (userId, groupKey): retried webhooks or repeated requests never notify twice. */
export async function createNotificationOnce(db: NotificationStore, input: CreateNotificationInput & { groupKey: string }, scope: "ever" | "unread" = "ever") {
  const data = validateNotification(input);
  const existing = await db.notification.findFirst({ where: { userId: data.userId, groupKey: input.groupKey, ...(scope === "unread" ? { readAt: null } : {}) }, select: { id: true } });
  return existing ?? db.notification.create({ data });
}
/** One unread notice per group that always shows the latest copy: it moves to the top and is pushed again. */
export async function upsertUnreadNotification(db: NotificationStore, input: CreateNotificationInput & { groupKey: string }) {
  const data = validateNotification(input);
  const existing = await db.notification.findFirst({ where: { userId: data.userId, groupKey: input.groupKey, readAt: null }, select: { id: true } });
  return existing ? db.notification.update({ where: { id: existing.id }, data: { ...data, createdAt: new Date(), pushedAt: null } }) : db.notification.create({ data });
}
export async function createNotifications(db: NotificationStore, inputs: CreateNotificationInput[]) {
  const data = inputs.map(validateNotification);
  return data.length ? db.notification.createMany({ data }) : { count: 0 };
}
