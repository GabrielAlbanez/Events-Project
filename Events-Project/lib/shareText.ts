import { eventCity } from "@/lib/eventCity";

/** Query marker added to shared event links. Closed list: anything else is ignored by the engagement route. */
export const SHARE_REFS = ["share"] as const;
export type ShareRef = (typeof SHARE_REFS)[number];
export const SHARE_NAME_MAX = 80;

export function isShareRef(value: unknown): value is ShareRef {
  return typeof value === "string" && (SHARE_REFS as readonly string[]).includes(value);
}

/**
 * Visit origins the event page reports with its view: a shared link or an event link in the weekend digest e-mail.
 * Only "share" feeds the share-visit counter; a "digest" arrival counts as a normal view (no digest counter column).
 */
export const VISIT_REFS = [...SHARE_REFS, "digest"] as const;
export type VisitRef = (typeof VISIT_REFS)[number];

export function isVisitRef(value: unknown): value is VisitRef {
  return typeof value === "string" && (VISIT_REFS as readonly string[]).includes(value);
}

export type ShareTextInput = {
  nome: string;
  dataInicio: string;
  startTime?: string | null;
  /** Raw event address; the city line comes from eventCity() and is omitted when it is unknown. */
  endereco?: string | null;
  isFree?: boolean | null;
  /** Only a known price (e.g. "R$ 40,00"). Pass nothing when the page does not know it: no value is ever invented. */
  priceLabel?: string | null;
};

const clean = (value: string) => value.replace(/\./g, "").trim();

/** "2026-12-13" + "20:00" → "sáb, 13 dez · 20h". Dates are calendar days, so they are formatted in UTC to avoid shifting. */
export function shareDateLabel(dataInicio: string, startTime?: string | null): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataInicio);
  if (!day) return null;
  const date = new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])));
  if (Number.isNaN(date.getTime())) return null;
  const weekday = clean(new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(date));
  const month = clean(new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(date));
  const time = startTime ? /^(\d{1,2}):(\d{2})/.exec(startTime) : null;
  const hour = time ? `${Number(time[1])}h${time[2] === "00" ? "" : time[2]}` : null;
  return `${weekday}, ${date.getUTCDate()} ${month}${hour ? ` · ${hour}` : ""}`;
}

/** Ready-to-send share message: name, date, city and price. Unknown lines are omitted. */
export function buildShareText({ nome, dataInicio, startTime, endereco, isFree, priceLabel }: ShareTextInput): string {
  const name = nome.trim();
  const title = name.length > SHARE_NAME_MAX ? `${name.slice(0, SHARE_NAME_MAX - 1).trimEnd()}…` : name;
  const date = shareDateLabel(dataInicio, startTime);
  const city = eventCity(endereco);
  const price = isFree ? "Grátis" : priceLabel?.trim() || null;
  return [`🎉 ${title}`, date && `📅 ${date}`, city && `📍 ${city}`, price && `🎟️ ${price}`].filter(Boolean).join("\n");
}

/** Any public page link with the share marker (e.g. "/reveillon/campinas-sp"). Never carries who shared it. */
export function sharePageUrl(origin: string, path: string): string {
  const url = new URL(path, origin);
  url.searchParams.set("ref", "share");
  return url.href;
}

/** Public event link with the share marker. Never carries who shared it. */
export function shareUrl(origin: string, eventId: string): string {
  return sharePageUrl(origin, "/eventos/" + encodeURIComponent(eventId));
}
