import { eventInstant } from "@/lib/eventTime";
import { eventStart, isUpcomingEvent, type TimedEvent } from "@/lib/organizerInsights";

/**
 * "Réveillon em {Cidade}" pages: pure rules shared by the page, its share image, the city strip, the sitemap and the
 * offline verify. No database or framework imports here.
 */

const ZONE = "America/Sao_Paulo";
/** Cities with a Réveillon page. Any other slug answers 404. */
export const REVEILLON_CITIES = { "campinas-sp": { name: "Campinas" } } as const;
export type ReveillonCitySlug = keyof typeof REVEILLON_CITIES;
export const REVEILLON_MAX_EVENTS = 50;
/** Same interval as the city pages: a new party shows up within an hour, with no deploy. */
export const REVEILLON_REVALIDATE_SECONDS = 3600;

export const isReveillonCitySlug = (value: string): value is ReveillonCitySlug => Object.hasOwn(REVEILLON_CITIES, value);
export const reveillonPath = (slug: ReveillonCitySlug) => "/reveillon/" + encodeURIComponent(slug);

function saoPauloDate(now: Date): { year: number; month: number; day: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now).filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
  return { year: parts.year, month: parts.month, day: parts.day };
}

/** R1: the next New Year's Eve is 31/12 of this year; on 1 and 2 January it is still the one that just happened. */
export function reveillonYear(now: Date): number {
  const today = saoPauloDate(now);
  return today.month === 1 && today.day <= 2 ? today.year - 1 : today.year;
}

/** R2 date window, São Paulo time: from 30/12/Y 00:00 up to (not including) 02/01/(Y+1) 00:00. */
export function reveillonWindow(year: number): { from: Date; until: Date } {
  const from = eventInstant(`${year}-12-30`, "00:00", ZONE);
  const until = eventInstant(`${year + 1}-01-02`, "00:00", ZONE);
  if (!from || !until) throw new Error("INVALID_REVEILLON_YEAR");
  return { from, until };
}

/** Accents and case are ignored: "Réveillon", "REVEILLON", "Ano Novo", "Virada", "New Year". */
const KEYWORDS = /(^|[^a-z0-9])(reveillon|ano novo|virada|new year)/;
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ");

/** R2 title rule. The description never counts (loose words there caused false matches before). */
export function isReveillonTitle(title: string | null | undefined): boolean {
  return Boolean(title) && KEYWORDS.test(plain(title as string));
}

export type ReveillonCandidate = TimedEvent & { id: string; nome: string };

/**
 * R2 + R3 for events already known to be in the city: a keyword in the title AND a start inside the window,
 * published and not over (the city page's own "upcoming" rule). Start date ascending, then title A-Z; at most 50.
 */
export function selectReveillonEvents<T extends ReveillonCandidate>(events: ReadonlyArray<T>, now: Date): T[] {
  const { from, until } = reveillonWindow(reveillonYear(now));
  return events
    .map(event => ({ event, start: eventStart(event) }))
    .filter((item): item is { event: T; start: Date } => item.start !== null
      && item.start.getTime() >= from.getTime() && item.start.getTime() < until.getTime()
      && isReveillonTitle(item.event.nome) && isUpcomingEvent(item.event, now))
    .sort((a, b) => a.start.getTime() - b.start.getTime() || a.event.nome.localeCompare(b.event.nome, "pt-BR"))
    .slice(0, REVEILLON_MAX_EVENTS)
    .map(item => item.event);
}

/** Database prefilter on the stored wall-clock day ("YYYY-MM-DD"), one day wider on each side; exact check in memory. */
export function reveillonDayRange(year: number): { gte: string; lte: string } {
  return { gte: `${year}-12-29`, lte: `${year + 1}-01-02￿` };
}

/** City the home strip points to (the only one with a Réveillon page today). */
export const REVEILLON_HOME_CITY: ReveillonCitySlug = "campinas-sp";
/** Date tag on the Réveillon shortcut cards (home and city page). */
export const REVEILLON_DATE_TAG = "31 dez";

/**
 * Réveillon season on the home, São Paulo time: from 15/12 to 01/01, both days included. This is the only "is it the
 * season?" rule; the home banner, title, carousel, chips and numbers all read it (through the server summary).
 */
export function isReveillonSeason(now: Date): boolean {
  const { month, day } = saoPauloDate(now);
  return (month === 12 && day >= 15) || (month === 1 && day === 1);
}

/** Calendar days (São Paulo) from today to 31/12 of the coming New Year: 15 on 16/12, 0 on 31/12, -1 on 01/01. */
export function daysToReveillon(now: Date): number {
  const today = saoPauloDate(now);
  return Math.round((Date.UTC(reveillonYear(now), 11, 31) - Date.UTC(today.year, today.month - 1, today.day)) / 86_400_000);
}

/** Days line: "Faltam 15 dias para a virada", "Falta 1 dia para a virada", "É hoje a virada!" and "Feliz 2027!" on 01/01. */
export function reveillonDaysLabel(now: Date): string {
  const days = daysToReveillon(now);
  if (days > 1) return `Faltam ${days} dias para a virada`;
  if (days === 1) return "Falta 1 dia para a virada";
  if (days === 0) return "É hoje a virada!";
  return `Feliz ${reveillonYear(now) + 1}!`;
}

/** Lowest ticket among the parties: "free" when one is free, the lowest positive price otherwise, null with no price. */
export type ReveillonPriceFrom = { kind: "free" } | { kind: "paid"; cents: number } | null;
export function reveillonPriceFrom(events: ReadonlyArray<{ isFree?: boolean | null; priceCents?: number | null }>): ReveillonPriceFrom {
  if (events.some(event => event.isFree === true)) return { kind: "free" };
  const prices = events.map(event => event.priceCents).filter((cents): cents is number => typeof cents === "number" && Number.isFinite(cents) && cents > 0);
  return prices.length ? { kind: "paid", cents: Math.min(...prices) } : null;
}

/** "a partir de R$ 80" / "a partir de R$ 79,90" / "com opção gratuita"; null hides the price part. */
export function reveillonPriceLabel(price: ReveillonPriceFrom): string | null {
  if (!price) return null;
  if (price.kind === "free") return "com opção gratuita";
  const digits = price.cents % 100 ? 2 : 0;
  return `a partir de ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(price.cents / 100)}`;
}

/** What the home needs in the season, computed on the server from the Réveillon page query (never invented). */
export type ReveillonHomeSeason = {
  /** Parties in the home city, date order (same list and number as /reveillon/campinas-sp). */
  ids: string[];
  count: number;
  cityName: string;
  daysLabel: string;
  /** "a partir de R$ 80", or null when no party has price information. */
  priceLabel: string | null;
};

/** Season summary, or null when the home stays normal: outside 15/12 to 01/01 or no party. */
export function reveillonHomeSeason(parties: { ids: string[]; price: ReveillonPriceFrom }, now: Date): ReveillonHomeSeason | null {
  const ids = parties.ids.filter(id => typeof id === "string" && id.length > 0);
  if (!isReveillonSeason(now) || ids.length < 1) return null;
  return { ids, count: ids.length, cityName: REVEILLON_CITIES[REVEILLON_HOME_CITY].name, daysLabel: reveillonDaysLabel(now), priceLabel: reveillonPriceLabel(parties.price) };
}

/** The search text the banner and the "Réveillon" chip run; the home list matches it with the season ids. */
export const REVEILLON_SEARCH = "Réveillon";
export const isReveillonSearch = (value: string) => plain(value.trim()) === "reveillon";

/** "1 festa" / "3 festas". */
export const partyCount = (count: number) => `${count} ${count === 1 ? "festa" : "festas"}`;

/** Every text with the number comes from here, so the page, metadata, image, share text and city strip agree. */
export function reveillonCopy(cityName: string, count: number, now: Date) {
  const label = reveillonYear(now) + 1;
  const parties = partyCount(count);
  return {
    label,
    title: `Réveillon em ${cityName}`,
    subtitle: `${parties} para a virada de ${label}`,
    metaTitle: `Réveillon ${label} em ${cityName} | EventMap`,
    description: count > 0
      ? `${parties} de Réveillon em ${cityName} para a virada de ${label}. Veja horários e locais no EventMap.`
      : `Festas de Réveillon em ${cityName} para a virada de ${label} no EventMap. Ainda não há festas publicadas.`,
    imageLine: `${parties} · virada de ${label}`,
    shareText: `Réveillon em ${cityName}: ${parties} no EventMap`,
    empty: `Ainda não há festas de Réveillon publicadas em ${cityName}`,
  };
}
