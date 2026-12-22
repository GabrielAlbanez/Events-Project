// Pure rules of the home "No mapa esta semana" block: which events, in which order, grouped into pins. Client-safe.
import { isMappableCoord, matchesNextDays } from "@/lib/discoveryPeriod";

export type WeekMapEvent = {
  id: string;
  nome: string;
  endereco: string;
  dataInicio: string;
  dataFim?: string;
  startTime?: string | null;
  lat?: number | null;
  lng?: number | null;
  isFree?: boolean;
  priceCents?: number | null;
};
export type WeekMapPoint = { lat: number; lng: number };
export type WeekMapPlace<T extends WeekMapEvent = WeekMapEvent> = { key: string; lat: number; lng: number; address: string; events: T[] };

export const WEEK_MAP_DAYS = 7;
export const WEEK_MAP_LIMIT = 20;

type WeekMapOptions = {
  now: Date;
  /** City picked on the home ("" = every city). */
  city: string;
  cityOf: (address: string | null | undefined) => string | null;
  /** Visitor location already shared on the home: nearest first. */
  origin: WeekMapPoint | null;
  limit?: number;
};

const startKey = (event: WeekMapEvent) => `${event.dataInicio.slice(0, 10)} ${event.startTime ?? "99:99"}`;

/**
 * Events of the next 7 days with a real point, in the chosen city only, by start date (or by distance when the
 * visitor location is known), at most `limit` (20). Search, period, category and other home filters are ignored.
 */
export function weekMapEvents<T extends WeekMapEvent>(events: readonly T[], { now, city, cityOf, origin, limit = WEEK_MAP_LIMIT }: WeekMapOptions): T[] {
  const inWindow = events.filter((event) => isMappableCoord(event.lat, event.lng) && matchesNextDays(event, WEEK_MAP_DAYS, now) && (!city || cityOf(event.endereco) === city));
  const byDate = (a: T, b: T) => startKey(a).localeCompare(startKey(b)) || a.id.localeCompare(b.id);
  if (!origin) return inWindow.sort(byDate).slice(0, limit);
  const distance = (event: T) => ((event.lat as number) - origin.lat) ** 2 + (((event.lng as number) - origin.lng) * Math.cos(origin.lat * Math.PI / 180)) ** 2;
  return inWindow.sort((a, b) => distance(a) - distance(b) || byDate(a, b)).slice(0, limit);
}

/** Same spot (lat/lng rounded to 4 decimals, about 11 m) = one pin; pins keep the order of their first event. */
export function groupWeekMapPlaces<T extends WeekMapEvent>(events: readonly T[]): WeekMapPlace<T>[] {
  const places = new Map<string, WeekMapPlace<T>>();
  for (const event of events) {
    if (!isMappableCoord(event.lat, event.lng)) continue;
    const lat = event.lat as number, lng = event.lng as number;
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const place = places.get(key);
    if (place) place.events.push(event);
    else places.set(key, { key, lat, lng, address: event.endereco, events: [event] });
  }
  return [...places.values()];
}

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"] as const;

/** "sex, 25 de dezembro · 22:00" (the event's own calendar day and time, like the home cards). */
export function weekMapDateLabel(event: Pick<WeekMapEvent, "dataInicio" | "startTime">): string {
  const day = /^(\d{4})-(\d{2})-(\d{2})/.exec(event.dataInicio);
  if (!day) return "Data a confirmar";
  const [year, month, date] = [Number(day[1]), Number(day[2]), Number(day[3])];
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()];
  const time = event.startTime && /^\d{2}:\d{2}$/.test(event.startTime) ? ` · ${event.startTime}` : "";
  return `${weekday}, ${date} de ${MONTHS[month - 1]}${time}`;
}

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** "Grátis", a real price ("R$ 50,00") or null when the price is unknown (never invented). */
export function weekMapPriceLabel(event: Pick<WeekMapEvent, "isFree" | "priceCents">): string | null {
  if (event.isFree) return "Grátis";
  return typeof event.priceCents === "number" && Number.isFinite(event.priceCents) && event.priceCents > 0 ? currency.format(event.priceCents / 100) : null;
}

/** "1 evento nos próximos 7 dias" / "N eventos …"; null for 0 (the block is not shown then). */
export function weekMapCountLabel(count: number): string | null {
  if (!Number.isFinite(count) || count < 1) return null;
  return `${count} ${count === 1 ? "evento" : "eventos"} nos próximos ${WEEK_MAP_DAYS} dias`;
}

/** Google Maps route to the address, opened in a new tab (same URL as the event page). */
export const weekMapRouteUrl = (address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
