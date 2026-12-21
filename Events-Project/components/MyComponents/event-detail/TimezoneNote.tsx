"use client";

import { useEffect, useState } from "react";
import { timezoneNote, type EventSchedule } from "@/lib/eventDetail";

/** "horário de Brasília", only for visitors whose clock differs from the event's. The server cannot know it, so it appears after mount. */
export function TimezoneNote({ schedule }: { schedule: EventSchedule }) {
  const { dataInicio, startTime, endTime, timezone } = schedule;
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { setNote(timezoneNote({ dataInicio, startTime, endTime, timezone }, Intl.DateTimeFormat().resolvedOptions().timeZone)); }, [dataInicio, startTime, endTime, timezone]);
  return note ? <span className="block text-sm text-muted-foreground" data-timezone-note>{note}</span> : null;
}
