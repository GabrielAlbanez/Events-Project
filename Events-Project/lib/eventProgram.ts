import prisma from "@/lib/prisma";
import { entryData, textValue } from "@/lib/community/json";
import { DEFAULT_TIMEZONE, todayIn } from "@/lib/eventDetail";

export type ProgramItem = { id: string; title: string; iso: string; /** "21:30", or "sáb, 2 de jan · 21:30" on another day. */ when: string; status: "UPCOMING" | "LIVE" | "DONE" };
export type ProgramRow = { id: string; data: Parameters<typeof entryData>[0] };

/** Activities the organizer saved in the event community, in order and in the event's timezone. Incomplete rows are left out. */
export function programItems(rows: ProgramRow[], startDay: string, timezone: string | null | undefined): ProgramItem[] {
  const text = (date: Date, options: Intl.DateTimeFormatOptions) => {
    const read = (timeZone: string) => new Intl.DateTimeFormat("pt-BR", { ...options, timeZone }).format(date);
    try { return read(timezone || DEFAULT_TIMEZONE); } catch { return read(DEFAULT_TIMEZONE); }
  };
  return rows.flatMap((row) => {
    const data = entryData(row.data);
    const title = textValue(data.title).trim(), date = new Date(textValue(data.startsAt));
    if (!title || Number.isNaN(date.getTime())) return [];
    const time = text(date, { hour: "2-digit", minute: "2-digit" });
    const sameDay = todayIn(timezone, date) === startDay.slice(0, 10);
    const status: ProgramItem["status"] = data.status === "LIVE" || data.status === "DONE" ? data.status : "UPCOMING";
    return [{ id: row.id, title, iso: date.toISOString(), when: sameDay ? time : `${text(date, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")} · ${time}`, status }];
  }).sort((a, b) => a.iso.localeCompare(b.iso));
}

/** Read-only and optional: a failure only hides "Programação". */
export async function getEventProgram(eventId: string, startDay: string, timezone: string | null | undefined): Promise<ProgramItem[]> {
  const rows = await prisma.communityEntry.findMany({ where: { eventId, kind: "program" }, select: { id: true, data: true }, orderBy: { createdAt: "asc" }, take: 100 }).catch(() => []);
  return programItems(rows, startDay, timezone);
}
