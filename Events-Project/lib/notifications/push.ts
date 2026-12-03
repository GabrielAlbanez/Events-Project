import { getNotificationType, notificationCopy, safeNotificationHref } from "./catalog";

const MEDIA_PATH = /^\/v1\/media\/(profile|events)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** Sender photo for the push icon: a same-origin path or an https URL, never anything the device could misuse. */
function pushImage(value?: string | null): string | undefined {
  const source = value?.trim();
  if (!source || source.length > 2048 || /[\\\u0000- ]/.test(source)) return undefined;
  const media = MEDIA_PATH.exec(source);
  if (media) return (media[1].toLowerCase() === "profile" ? "/api/profile-media/" : "/api/party-profile-media/") + media[2];
  if (source.startsWith("/") && !source.startsWith("//")) return source;
  try { const url = new URL(source); return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined; } catch { return undefined; }
}

export function notificationPushPayload(notice: { id: string; userId: string; type?: string | null; priority?: string | null; href: string; title?: string; message?: string; groupKey?: string | null; image?: string | null }) {
  const type = getNotificationType(notice.type);
  // Community notices can contain private room names and team task details.
  const publicContext = type === "EVENT_REMINDER" || type === "EVENT_CHANGE";
  // Match chat messages show the sender and the text; the service worker shows them only to the signed-in recipient.
  const chat = type === "CONNECTION" && typeof notice.groupKey === "string" && notice.groupKey.startsWith("party-message:");
  const detailed = publicContext || chat;
  const copy = notificationCopy({ title: detailed ? notice.title ?? "EventMap" : "EventMap", message: detailed ? notice.message ?? "Você tem uma atualização" : "Você tem uma atualização" });
  const image = chat ? pushImage(notice.image) : undefined;
  return { id: notice.id, userId: notice.userId, type, priority: notice.priority === "high" ? "high" : "normal", ...copy, href: safeNotificationHref(notice.href), ...(chat ? { chat: true } : {}), ...(image ? { image } : {}) };
}
