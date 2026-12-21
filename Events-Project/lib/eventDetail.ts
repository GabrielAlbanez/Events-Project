// Texts of the event page header, date card and location card. Pure and synchronous: every rule is tested offline with a
// fixed `now` (scripts/verify-evento-detalhe.cjs), including midnight and the turn of the year.
import { eventIsPast } from "@/lib/eventDrawerCase";
import { eventInstant } from "@/lib/eventTime";

export const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const DAY_MS = 86_400_000;

export type EventSchedule = { dataInicio: string; dataFim?: string | null; startTime?: string | null; endTime?: string | null; timezone?: string | null };

/** Calendar day of a stored date ("2026-12-31" or an older ISO value); "" when it is not one. */
const dayOf = (value: string | null | undefined): string => /^\d{4}-\d{2}-\d{2}/.test(value ?? "") ? (value as string).slice(0, 10) : "";
const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const clock = (value: string | null | undefined): string | null => /^\d{2}:\d{2}$/.test(value ?? "") ? value as string : null;

/** Calendar day at `now` in the event's own timezone; an invalid timezone falls back to Brasília. */
export function todayIn(timezone: string | null | undefined, now: Date): string {
  const read = (zone: string) => new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try { return read(timezone || DEFAULT_TIMEZONE); } catch { return read(DEFAULT_TIMEZONE); }
}

/** "hoje", "amanhã", "em N dias" in the event's timezone. Null once the event is over or when its date is unknown. */
export function countdownLabel(event: EventSchedule, now: Date): string | null {
  const start = dayOf(event.dataInicio);
  if (!start || Number.isNaN(dayNumber(start)) || eventIsPast(event, now)) return null;
  const days = dayNumber(start) - dayNumber(todayIn(event.timezone, now));
  // Already started and not over (several days, or a party past midnight): it is still happening today.
  if (days <= 0) return "hoje";
  return days === 1 ? "amanhã" : `em ${days} dias`;
}

// Dates are calendar days: formatted in UTC from a UTC date, so the server timezone never moves them.
const format = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
const bare = (text: string) => text.replace(/\./g, "");
/** "Quinta, 31 de dezembro"; the year only when it is not the current one. */
function longDate(day: string, currentYear: string): string {
  const weekday = capitalize(format(day, { weekday: "long" }).replace("-feira", ""));
  return `${weekday}, ${format(day, { day: "numeric", month: "long" })}${day.slice(0, 4) === currentYear ? "" : ` de ${day.slice(0, 4)}`}`;
}

export type ScheduleTexts = {
  iso: string;
  /** "DEZ" and "31" for the calendar block. */
  month: string;
  day: string;
  /** "Quinta, 31 de dezembro". */
  date: string;
  /** "até sábado, 2 de janeiro de 2027": only when the event spans several days. */
  until: string | null;
  /** "21:00 → 02:30 (+1 dia)". */
  time: string | null;
  /** Same content for screen readers, without the arrow. */
  timeSpoken: string | null;
  /** "Qui, 31 dez": the header that follows the scroll. */
  short: string;
};

/** Texts of the date card. Null when the stored date is not a calendar day. */
export function scheduleTexts(event: EventSchedule, now: Date): ScheduleTexts | null {
  const start = dayOf(event.dataInicio);
  if (!start || Number.isNaN(dayNumber(start))) return null;
  const storedEnd = dayOf(event.dataFim) || start;
  const startTime = clock(event.startTime), endTime = clock(event.endTime);
  const span = Math.max(0, dayNumber(storedEnd) - dayNumber(start));
  // Ends in the early hours of the next day: stored on the next day, or on the same day with an end before the start.
  // Less than 24 hours apart; a longer event ("sexta e sábado") shows its last day instead.
  const overnight = Boolean(startTime && endTime && endTime < startTime && span <= 1);
  const currentYear = todayIn(event.timezone, now).slice(0, 4);
  const time = startTime
    ? endTime ? `${startTime} → ${endTime}${overnight ? " (+1 dia)" : ""}` : startTime
    : endTime ? `Até ${endTime}` : null;
  const timeSpoken = startTime
    ? endTime ? `Das ${startTime} às ${endTime}${overnight ? " do dia seguinte" : ""}` : `Às ${startTime}`
    : time;
  const last = longDate(storedEnd, currentYear);
  return {
    iso: start,
    month: bare(format(start, { month: "short" })).toLocaleUpperCase("pt-BR"),
    day: String(Number(start.slice(8))),
    date: longDate(start, currentYear),
    until: span > 0 && !overnight ? `até ${last.charAt(0).toLocaleLowerCase("pt-BR")}${last.slice(1)}` : null,
    time,
    timeSpoken,
    short: `${capitalize(bare(format(start, { weekday: "short" })))}, ${Number(start.slice(8))} ${bare(format(start, { month: "short" }))}`,
  };
}

const friendlyZones: Record<string, string> = {
  "America/Sao_Paulo": "horário de Brasília", "America/Bahia": "horário de Brasília", "America/Fortaleza": "horário de Brasília", "America/Recife": "horário de Brasília",
  "America/Maceio": "horário de Brasília", "America/Belem": "horário de Brasília", "America/Araguaina": "horário de Brasília", "America/Santarem": "horário de Brasília",
  "America/Manaus": "horário de Manaus", "America/Cuiaba": "horário de Cuiabá", "America/Campo_Grande": "horário de Campo Grande", "America/Porto_Velho": "horário de Porto Velho",
  "America/Boa_Vista": "horário de Boa Vista", "America/Rio_Branco": "horário do Acre", "America/Eirunepe": "horário do Acre", "America/Noronha": "horário de Fernando de Noronha",
};

/**
 * Friendly timezone text, only when the visitor's clock shows another time than the event's on its own date.
 * Zones with the same time (Brasília and Bahia) need no note. Never returns a raw id such as "America/Sao_Paulo".
 */
export function timezoneNote(event: EventSchedule, browserTimezone: string | null | undefined): string | null {
  const zone = event.timezone || DEFAULT_TIMEZONE;
  if (!browserTimezone || browserTimezone === zone) return null;
  const day = dayOf(event.dataInicio);
  const time = clock(event.startTime) ?? clock(event.endTime) ?? "12:00";
  const here = eventInstant(day, time, zone), there = eventInstant(day, time, browserTimezone);
  if (!here || !there || here.getTime() === there.getTime()) return null;
  const known = friendlyZones[zone];
  if (known) return known;
  try {
    const name = new Intl.DateTimeFormat("pt-BR", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(here).find(part => part.type === "timeZoneName")?.value;
    if (name && !name.includes("/") && !/^(GMT|UTC)/.test(name)) return name.charAt(0).toLocaleLowerCase("pt-BR") + name.slice(1);
  } catch { /* Unknown zone: the generic text below still warns the visitor. */ }
  return "horário local do evento";
}

/**
 * The event stores one address line, not a venue name. Splits it without inventing anything:
 * "Allianz Parque - Av. X, 1705, São Paulo - SP" → "Allianz Parque"; "Rua X, 52, Campinas, SP" → "Rua X, 52".
 */
export function splitAddress(address: string): { name: string; rest: string } {
  const text = address.trim();
  const comma = text.indexOf(",");
  const first = comma < 0 ? text : text.slice(0, comma);
  const dash = first.indexOf(" - ");
  if (dash > 0) return { name: first.slice(0, dash).trim(), rest: text.slice(dash + 3).trim() };
  if (comma < 0) return { name: text, rest: "" };
  // The street number belongs to the name.
  const number = /^,\s*(\d+[^\s,]*|s\/n\.?)(?=\s*(?:,|-|$))\s*[,-]?\s*/i.exec(text.slice(comma));
  return number
    ? { name: `${first.trim()}, ${number[1]}`, rest: text.slice(comma + number[0].length).trim() }
    : { name: first.trim(), rest: text.slice(comma + 1).trim() };
}

/** "Allianz Parque · São Paulo"; the city only when the address has one and the name does not repeat it. */
export function placeLine(address: string, city: string | null): string {
  const { name } = splitAddress(address);
  const town = city?.split(",")[0].trim();
  return town && !name.toLocaleLowerCase("pt-BR").includes(town.toLocaleLowerCase("pt-BR")) ? `${name} · ${town}` : name;
}

/** Category chip: "Outros" is the database default, so it says nothing about the event. */
export const categoryChip = (category: string | null | undefined): string | null => {
  const text = category?.trim();
  return text && text.toLocaleLowerCase("pt-BR") !== "outros" ? text : null;
};

/** Banner accepted by next/image: a site path or an http(s) URL without credentials; anything else counts as no image. */
export function bannerSource(banner: string | null | undefined): string | null {
  const source = banner?.trim() ?? "";
  if (source.startsWith("/")) return source.startsWith("//") || source.includes("\\") ? null : source;
  if (!/^https?:\/\//i.test(source)) return null;
  try { const url = new URL(source); return url.hostname && !url.username && !url.password ? source : null; } catch { return null; }
}
/** External banner hosts are not in the next/image allowlist (next.config): they are served as they are. */
export const isExternalImage = (source: string): boolean => /^https?:\/\//i.test(source);

/** "Você e mais 87 pessoas confirmadas", or "87 confirmados" for who is not registered. The count includes the visitor. */
export function peopleLabel(confirmed: number, going: boolean): string | null {
  if (!going) return confirmed > 0 ? `${confirmed} ${confirmed === 1 ? "confirmado" : "confirmados"}` : null;
  const others = Math.max(0, confirmed - 1);
  return others === 0 ? "Você confirmou presença" : `Você e mais ${others} ${others === 1 ? "pessoa confirmada" : "pessoas confirmadas"}`;
}
