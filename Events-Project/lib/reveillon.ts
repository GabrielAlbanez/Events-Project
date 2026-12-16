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
 * Home strip window, São Paulo time: December only, so it leaves on its own after 31/12 23:59:59 (on 01/01 the
 * page still lists the parties of the night before, but the home no longer advertises them).
 */
export function isReveillonHomeStripTime(now: Date): boolean {
  return saoPauloDate(now).month === 12;
}

/** Number shown on the home strip, or null when the strip must not render (outside the window or no party). */
export function reveillonHomeStripCount(count: number, now: Date): number | null {
  return isReveillonHomeStripTime(now) && Number.isFinite(count) && count >= 1 ? count : null;
}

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
