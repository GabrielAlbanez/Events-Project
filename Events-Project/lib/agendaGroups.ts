import { parseEventDate } from "@/lib/discoveryPeriod";

/**
 * Pure helpers for the public agenda ("Agenda de eventos"): merging the dates of a recurring event
 * into one card, splitting the result into "Hoje / Este fim de semana / ..." sections and shortening
 * addresses for cards. No React, no browser APIs, so they run in offline tests.
 */

/** The fields the agenda needs; `Evento` satisfies it. `recurrenceSeriesId` is used when the API sends it. */
export type AgendaEvent = {
  id: string;
  nome: string;
  endereco?: string | null;
  dataInicio: string;
  dataFim?: string | null;
  startTime?: string | null;
  recurrenceSeriesId?: string | null;
};

export type AgendaGroup<T extends AgendaEvent> = {
  key: string;
  /** Next occurrence that has not ended yet (or the latest one when all ended); the card links to it. */
  primary: T;
  /** Every occurrence, in chronological order. */
  occurrences: T[];
  /** Occurrences after `primary` that have not ended, for "+3 datas". */
  upcoming: T[];
};

export type AgendaSectionId = "em-andamento" | "hoje" | "esta-semana" | "fim-de-semana" | "proximos-7-dias" | "mais-adiante" | "data-a-confirmar" | "encerrados";

export type AgendaSection<T extends AgendaEvent> = {
  id: AgendaSectionId;
  label: string;
  /** Inclusive local days (YYYY-MM-DD) covered by the section, for the heading hint. */
  from?: string;
  to?: string;
  groups: AgendaGroup<T>[];
};

export const agendaSectionLabels: Record<AgendaSectionId, string> = {
  "em-andamento": "Em andamento",
  hoje: "Hoje",
  "esta-semana": "Esta semana",
  "fim-de-semana": "Este fim de semana",
  "proximos-7-dias": "Próximos dias",
  "mais-adiante": "Mais adiante",
  "data-a-confirmar": "Data a confirmar",
  encerrados: "Encerrados",
};
const sectionOrder: AgendaSectionId[] = ["em-andamento", "hoje", "esta-semana", "fim-de-semana", "proximos-7-dias", "mais-adiante", "data-a-confirmar", "encerrados"];

const pad = (value: number) => String(value).padStart(2, "0");
/** YYYY-MM-DD in the viewer's local calendar. */
export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
/** Events are dated in Brasília time (`timezone: "America/Sao_Paulo"`), so the agenda's "today" is too. */
export const AGENDA_TIME_ZONE = "America/Sao_Paulo";
const agendaDayParts = new Intl.DateTimeFormat("en-US", { timeZone: AGENDA_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/**
 * Today (YYYY-MM-DD) in Brasília time. The server (UTC) and the browser get the same key, so the agenda sections
 * in the server HTML match the hydrated page, also between 21:00 and midnight.
 */
export function agendaToday(now: Date = new Date()): string {
  const parts = Object.fromEntries(agendaDayParts.formatToParts(now).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
/** Local day key of an event date string, or null when it cannot be read. */
export function eventDayKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = parseEventDate(value);
  return parsed ? localDayKey(parsed) : null;
}
function addDays(day: string, amount: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return localDayKey(new Date(year, month - 1, date + amount));
}
function dayOfWeek(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).getDay();
}

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");
/** One trailing date fragment: " 03/12/2026", " | 06.12", " - 05/12", " (05/12)", " dia 5/12". */
const trailingDate = /\s*(?:[|\-–—:·,•]\s*)?(?:\b(?:dia|em)\s+)?\(?\s*\d{1,2}([/.-])\d{1,2}(?:\1\d{2,4})?\s*\)?\s*$/u;

/** Name without trailing date fragments, as written ("Entre Elos e Tensões. Existo."); the original name when nothing would be left. */
export function stripTrailingDates(name: string): string {
  let title = name.trim();
  for (let previous = ""; previous !== title;) { previous = title; title = title.replace(trailingDate, "").trim(); }
  return title || name.trim();
}
/** Event name without trailing date fragments, accents, case and punctuation; used to recognise the same event on other dates. */
export function normalizeEventTitle(name: string): string {
  const title = stripTrailingDates(name);
  return title === name.trim() && trailingDate.test(title) ? "" : fold(title).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function normalizeAddress(address: string | null | undefined): string {
  return fold(address ?? "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** Same series id when present; otherwise same normalized name AND same non-empty address. Unrelated events keep their own key. */
export function recurrenceKey(event: AgendaEvent): string {
  if (event.recurrenceSeriesId) return "series:" + event.recurrenceSeriesId;
  const title = normalizeEventTitle(event.nome);
  const address = normalizeAddress(event.endereco);
  return title && address ? `title:${title}|${address}` : "event:" + event.id;
}

function chronological(a: AgendaEvent, b: AgendaEvent): number {
  const dayA = eventDayKey(a.dataInicio), dayB = eventDayKey(b.dataInicio);
  if (dayA !== dayB) return dayA === null ? 1 : dayB === null ? -1 : dayA.localeCompare(dayB);
  return (a.startTime ?? "").localeCompare(b.startTime ?? "") || a.nome.localeCompare(b.nome, "pt-BR") || a.id.localeCompare(b.id);
}
/** Last local day of the event (end date, or start date when the end is missing or earlier). */
function lastDay(event: AgendaEvent): string | null {
  const start = eventDayKey(event.dataInicio);
  const end = eventDayKey(event.dataFim) ?? start;
  if (!start || !end) return start ?? end;
  return end > start ? end : start;
}

/**
 * Merges occurrences of the same event into one group, ordered by each group's next date.
 * `today` is the viewer's local day (YYYY-MM-DD).
 */
export function groupRecurringEvents<T extends AgendaEvent>(events: readonly T[], today: string): AgendaGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const event of events) {
    const key = recurrenceKey(event);
    const list = byKey.get(key);
    if (list) list.push(event); else byKey.set(key, [event]);
  }
  const groups: AgendaGroup<T>[] = [];
  byKey.forEach((list, key) => {
    const occurrences = [...list].sort(chronological);
    const notEnded = occurrences.filter(event => { const end = lastDay(event); return end === null || end >= today; });
    const primary = notEnded[0] ?? occurrences[occurrences.length - 1];
    groups.push({ key, primary, occurrences, upcoming: notEnded.filter(event => event !== primary) });
  });
  return groups.sort((a, b) => chronological(a.primary, b.primary));
}

/** Number of different days a group happens on ("4 datas"); same-day sessions count once. */
export function distinctDates(group: AgendaGroup<AgendaEvent>): number {
  return new Set(group.occurrences.map(event => eventDayKey(event.dataInicio) ?? event.id)).size;
}

/**
 * Section of one group, decided by its next occurrence, so sections read in date order:
 * Hoje, Esta semana (days before the weekend), Este fim de semana (coming Saturday/Sunday), Próximos dias (up to today + 7), Mais adiante.
 */
export function agendaSectionOf(event: AgendaEvent, today: string): AgendaSectionId {
  const start = eventDayKey(event.dataInicio);
  if (!start) return "data-a-confirmar";
  const end = lastDay(event) ?? start;
  if (end < today) return "encerrados";
  if (start < today) return "em-andamento";
  if (start === today) return "hoje";
  const weekend = weekendRange(today);
  if (weekend && start < weekend.from) return "esta-semana";
  if (weekend && start >= weekend.from && start <= weekend.to) return "fim-de-semana";
  if (start <= addDays(today, 7)) return "proximos-7-dias";
  return "mais-adiante";
}
/** Days of the coming weekend after today, or null on Sunday (the weekend is "Hoje"). */
function weekendRange(today: string): { from: string; to: string } | null {
  const weekday = dayOfWeek(today);
  if (weekday === 0) return null;
  if (weekday === 6) return { from: addDays(today, 1), to: addDays(today, 1) };
  const saturday = addDays(today, 6 - weekday);
  return { from: saturday, to: addDays(saturday, 1) };
}

/** Groups split into the agenda sections, in reading order; empty sections are left out. */
export function buildAgendaSections<T extends AgendaEvent>(groups: readonly AgendaGroup<T>[], today: string): AgendaSection<T>[] {
  const buckets = new Map<AgendaSectionId, AgendaGroup<T>[]>();
  for (const group of groups) {
    const id = agendaSectionOf(group.primary, today);
    const list = buckets.get(id);
    if (list) list.push(group); else buckets.set(id, [group]);
  }
  const weekend = weekendRange(today);
  const ranges: Partial<Record<AgendaSectionId, { from?: string; to?: string }>> = {
    hoje: { from: today, to: today },
    "esta-semana": weekend ? { from: addDays(today, 1), to: addDays(weekend.from, -1) } : undefined,
    "fim-de-semana": weekend ?? undefined,
    "proximos-7-dias": { from: weekend ? addDays(weekend.to, 1) : addDays(today, 1), to: addDays(today, 7) },
    "mais-adiante": { from: addDays(today, 8) },
  };
  return sectionOrder.flatMap(id => {
    const list = buckets.get(id);
    if (!list?.length) return [];
    // Ongoing and past events read best newest-first only in "Encerrados".
    const ordered = id === "encerrados" ? [...list].reverse() : list;
    return [{ id, label: agendaSectionLabels[id], ...ranges[id], groups: ordered }];
  });
}

/** Sections whose first card may be shown larger: only real upcoming dates. */
export function canFeatureSection(id: AgendaSectionId): boolean {
  return id !== "encerrados" && id !== "data-a-confirmar";
}

const cep = /\b\d{5}-?\d{3}\b/g;
const state = /^[A-Z]{2}$/;
const cityWithState = /^(.+?)\s*[-–]\s*[A-Z]{2}$/;
const notNeighborhood = /^(?:\d|km\b|n[º°o.]|s\/n|bloco|bl\b|apto|apt\b|sala|loja|conj|cj\b|andar|lote|quadra|casa|brasil$)/i;

/**
 * Short card location: "Taquaral, Campinas" when a neighborhood is present, otherwise "Rua X, Campinas".
 * Never returns the CEP or the street number. Falls back to the trimmed address when it cannot be read.
 */
export function shortLocation(address: string | null | undefined): string {
  const raw = (address ?? "").replace(cep, "").trim();
  if (!raw) return "";
  const parts = raw.split(",").map(part => part.trim()).filter(part => part && !/^brasil$/i.test(part));
  let cityIndex = -1;
  let city = "";
  for (let index = parts.length - 1; index > 0 && cityIndex < 0; index--) {
    const withState = cityWithState.exec(parts[index]);
    if (withState) { cityIndex = index; city = withState[1]; }
    else if (state.test(parts[index])) { cityIndex = index - 1; city = parts[index - 1]; }
  }
  if (cityIndex <= 0 || !city) return parts.length > 1 ? `${parts[0]}, ${parts[parts.length - 1]}` : raw;
  const street = parts[0].replace(/\s*[-–]\s*.*$/, "").trim();
  // Neighborhood: last " - " piece of the part before the city ("1313 - Bl A - Taquaral"), or that whole part ("Cambuí").
  const beforeCity = cityIndex > 1 ? parts[cityIndex - 1] : "";
  const pieces = beforeCity.split(/\s+[-–]\s+/).map(piece => piece.trim());
  const candidate = pieces[pieces.length - 1] ?? "";
  const neighborhood = candidate && !notNeighborhood.test(candidate) ? candidate : "";
  if (neighborhood && fold(neighborhood) !== fold(city)) return `${neighborhood}, ${city}`;
  return street && fold(street) !== fold(city) ? `${street}, ${city}` : city;
}
