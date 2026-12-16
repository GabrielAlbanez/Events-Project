import { matchesPeriod } from "@/lib/discoveryPeriod";
import { eventStart, isUpcomingEvent, type TimedEvent } from "@/lib/organizerInsights";

/**
 * "Fim de semana em {Cidade}" (/cidades/[slug]/fim-de-semana): pure rules shared by the page, its share image and the
 * offline verify. No database or framework imports here. The weekend is the home filter's own rule
 * (`matchesPeriod(event, "fim-de-semana", now)`): Saturday 00:00 up to Monday 00:00, so page and filter never differ.
 */

const ZONE = "America/Sao_Paulo";
/** Same interval as the city pages: a new event shows up within an hour, with no deploy. */
export const WEEKEND_REVALIDATE_SECONDS = 3600;

/**
 * Why this exists: `matchesPeriod` reads the *local* fields of `now` (getDay, getDate). In the browser that is the
 * visitor's clock, but the page runs on the server in UTC, where Sunday 21:00 in Brasília is already Monday 00:00 and
 * would jump to the next weekend. This returns a Date whose local fields (year, month, day, weekday, hour) are the
 * São Paulo wall clock, whatever the server zone is. Use it only as `now` for these calendar rules, never as an instant.
 */
export function saoPauloWallClock(now: Date): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(now).filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
  return new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

export type WeekendWindow = { saturday: Date; sunday: Date; label: string };

const pad = (value: number) => String(value).padStart(2, "0");
const dayMonth = (date: Date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
const dayKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/**
 * The Saturday and Sunday `matchesPeriod` uses for this `wallClock` (same arithmetic; Monday to Friday → next weekend,
 * Saturday and Sunday → the current one). Label: "19 e 20/12" when both days are in the current month; otherwise the
 * full dates, "31/10 e 01/11" or "02/01 e 03/01" (spec, test 10), so a weekend in another month is never misread.
 */
export function weekendWindow(wallClock: Date): WeekendWindow {
  const saturday = new Date(wallClock.getFullYear(), wallClock.getMonth(), wallClock.getDate());
  const weekday = saturday.getDay();
  saturday.setDate(saturday.getDate() + (weekday === 0 ? -1 : (6 - weekday + 7) % 7));
  const sunday = new Date(saturday);
  sunday.setDate(sunday.getDate() + 1);
  const sameMonth = saturday.getMonth() === sunday.getMonth()
    && saturday.getMonth() === wallClock.getMonth() && saturday.getFullYear() === wallClock.getFullYear();
  const label = sameMonth ? `${saturday.getDate()} e ${dayMonth(sunday)}` : `${dayMonth(saturday)} e ${dayMonth(sunday)}`;
  return { saturday, sunday, label };
}

export type WeekendCandidate = TimedEvent & { id: string; nome: string };

/**
 * R2 + R3 on the city's events: the home's weekend rule with the São Paulo clock, still published and not over at
 * `now` (the city page's own "upcoming" rule). Start ascending, then title A-Z.
 */
export function selectWeekendEvents<T extends WeekendCandidate>(events: ReadonlyArray<T>, now: Date): T[] {
  const wallClock = saoPauloWallClock(now);
  return events
    .filter(event => isUpcomingEvent(event, now) && matchesPeriod({ dataInicio: event.dataInicio, dataFim: event.dataFim || undefined }, "fim-de-semana", wallClock))
    .map(event => ({ event, start: eventStart(event)?.getTime() ?? 0 }))
    .sort((a, b) => a.start - b.start || a.event.nome.localeCompare(b.event.nome, "pt-BR"))
    .map(item => item.event);
}

export type WeekendDay<T> = { id: "sabado" | "domingo"; title: string; events: T[] };

/** Two sections; an event that starts before Sunday (Friday night, Saturday) goes in "Sábado". Empty sections are left out. */
export function groupWeekendDays<T extends { dataInicio: string }>(events: ReadonlyArray<T>, window: WeekendWindow): WeekendDay<T>[] {
  const sunday = dayKey(window.sunday);
  const days: WeekendDay<T>[] = [
    { id: "sabado", title: `Sábado, ${dayMonth(window.saturday)}`, events: events.filter(event => event.dataInicio.slice(0, 10) < sunday) },
    { id: "domingo", title: `Domingo, ${dayMonth(window.sunday)}`, events: events.filter(event => event.dataInicio.slice(0, 10) >= sunday) },
  ];
  return days.filter(day => day.events.length > 0);
}

/** "1 evento" / "3 eventos". */
export const eventsLabel = (count: number) => `${count} ${count === 1 ? "evento" : "eventos"}`;

/** Every text with the number or the dates comes from here, so page, metadata, image and share text agree. */
export function weekendCopy(cityName: string, label: string, count: number) {
  const events = eventsLabel(count);
  const title = `Fim de semana em ${cityName}`;
  return {
    title,
    heading: `${title} · ${label}`,
    subtitle: events,
    metaTitle: `${title} · ${label} | EventMap`,
    description: count > 0
      ? `${events} em ${cityName} no fim de semana de ${label}. Veja horários e locais no EventMap.`
      : `Agenda do fim de semana de ${label} em ${cityName} no EventMap. Ainda não há eventos publicados.`,
    imageLine: count > 0 ? `${label} · ${events}` : `Sábado e domingo, ${label}`,
    shareText: `${title} (${label}): ${events} no EventMap`,
    empty: `Nenhum evento publicado para este fim de semana em ${cityName}`,
  };
}
