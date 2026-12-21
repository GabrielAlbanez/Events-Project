import { ExternalLink } from "lucide-react";
import type { EventSchedule, ScheduleTexts } from "@/lib/eventDetail";
import { detailCard, detailPill } from "./surface";
import { TimezoneNote } from "./TimezoneNote";

type EventDateCardProps = { eventId: string; schedule: EventSchedule; texts: ScheduleTexts | null; /** False in the preview: the calendar file is public only for published events. */ calendar: boolean; googleCalendarUrl: string | null };

/** Calendar block, weekday and time. Texts come from lib/eventDetail, in the event's own timezone. */
export function EventDateCard({ eventId, schedule, texts, calendar, googleCalendarUrl }: EventDateCardProps) {
  return <div className={`${detailCard} flex flex-col justify-between`} data-detail-card="data">
    <div className="flex items-center gap-4">
      {texts && <span aria-hidden="true" className="w-16 shrink-0 overflow-hidden rounded-[14px] bg-background text-center shadow-[0_1px_2px_rgb(16_21_31/0.12)]">
        <span className="block bg-cta py-1 text-xs font-bold leading-4 tracking-[0.06em] text-cta-foreground">{texts.month}</span>
        <span className="block pb-2 pt-1.5 text-[28px] font-extrabold leading-8 tracking-[-0.03em] tabular-nums">{texts.day}</span>
      </span>}
      <div className="min-w-0">
        <h2 className="sr-only">Data e horário</h2>
        <p className="text-[17px] font-semibold leading-6">{texts ? <time dateTime={texts.iso}>{texts.date}</time> : "Data a confirmar"}{texts?.until && <span className="block text-sm font-medium text-muted-foreground">{texts.until}</span>}</p>
        {texts?.time && <div className="mt-0.5 text-[15px] leading-6 text-muted-foreground"><span aria-hidden="true" className="tabular-nums">{texts.time}</span><span className="sr-only">{texts.timeSpoken}</span><TimezoneNote schedule={schedule} /></div>}
      </div>
    </div>
    {calendar && <div className="mt-4 flex flex-wrap gap-2">
      <a className={`${detailPill} flex-1 whitespace-nowrap sm:flex-none`} href={"/api/event-calendar/" + encodeURIComponent(eventId)}><span aria-hidden="true">+ Agenda</span><span className="sr-only">Adicionar à agenda (arquivo .ics)</span></a>
      {googleCalendarUrl && <a className={`${detailPill} flex-1 whitespace-nowrap sm:flex-none`} href={googleCalendarUrl} target="_blank" rel="noopener noreferrer">Google Agenda<ExternalLink aria-hidden="true" className="h-4 w-4" /><span className="sr-only"> (abre em nova aba)</span></a>}
    </div>}
  </div>;
}
