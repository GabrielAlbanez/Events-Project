export type DiscoveryPeriod = "todos" | "hoje" | "fim-de-semana" | "mes";
export function parseEventDate(value: string) {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
export function matchesPeriod(event: { dataInicio: string; dataFim?: string }, period: DiscoveryPeriod, now = new Date()) {
  if (period === "todos") return true;
  const start = parseEventDate(event.dataInicio);
  if (!start) return false;
  const end = parseEventDate(event.dataFim || event.dataInicio) || start;
  const eventEnd = new Date(Math.max(start.getTime(), end.getTime()));
  eventEnd.setHours(23, 59, 59, 999);
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const until = new Date(from);
  if (period === "hoje") until.setDate(until.getDate() + 1);
  else if (period === "mes") { from.setDate(1); until.setMonth(until.getMonth() + 1, 1); }
  else {
    const day = from.getDay();
    from.setDate(from.getDate() + (day === 0 ? -1 : (6 - day + 7) % 7));
    until.setTime(from.getTime()); until.setDate(until.getDate() + 2);
  }
  return start < until && eventEnd >= from;
}

/**
 * From the start of today to the end of the `days`-th day (today counts as day 1), local clock, same overlap rule as
 * matchesPeriod: the event starts before the limit and has not ended before today.
 */
export function matchesNextDays(event: { dataInicio: string; dataFim?: string }, days: number, now = new Date()) {
  const start = parseEventDate(event.dataInicio);
  if (!start || !Number.isFinite(days) || days < 1) return false;
  const end = parseEventDate(event.dataFim || event.dataInicio) || start;
  const eventEnd = new Date(Math.max(start.getTime(), end.getTime()));
  eventEnd.setHours(23, 59, 59, 999);
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const until = new Date(from);
  until.setDate(until.getDate() + Math.floor(days));
  return start < until && eventEnd >= from;
}

/** A point a map can show: finite numbers inside the globe, and not 0,0 (an address that was never geocoded). */
export function isMappableCoord(lat: unknown, lng: unknown): boolean {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 && !(lat === 0 && lng === 0);
}

/** A real calendar day written as YYYY-MM-DD ("2026-02-31" is not one). */
export function isSearchDay(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!day) return false;
  const date = new Date(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3])));
  return date.toISOString().slice(0, 10) === value;
}
/** The calendar day of an event date ("2026-12-11" or "2026-12-11T00:00:00.000Z"), read like parseEventDate. */
function eventDay(value: string | undefined): string {
  if (!value) return "";
  const day = /^(\d{4}-\d{2}-\d{2})/.exec(value)?.[1];
  if (day) return day;
  const date = parseEventDate(value);
  return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}` : "";
}
/** The event happens on that day: its start-to-end range includes it (without an end date, only the start counts). */
export function matchesDay(event: { dataInicio: string; dataFim?: string }, day: string): boolean {
  const start = eventDay(event.dataInicio);
  if (!start || !isSearchDay(day)) return false;
  const end = eventDay(event.dataFim);
  return start <= day && day <= (end > start ? end : start);
}
const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"] as const;
/** "2026-12-11" → "sex, 11/12". */
export function searchDayLabel(day: string): string {
  if (!isSearchDay(day)) return "";
  const [year, month, date] = day.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, date)).getUTCDay()]}, ${String(date).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
}
