"use client";
import { useId, useMemo, useState, type SyntheticEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock, LayoutGrid, MapPin, Tag } from "lucide-react";
import { Evento } from "@/types";
import { PresenceGrid } from "@/components/animations/PresenceGrid";
import { EventDateBlock } from "@/components/MyComponents/EventDateBlock";
import { HomeEventImage } from "@/components/MyComponents/home/HomeEventImage";
import { FeaturedBadge, FeaturedRing, featuredSurface } from "@/components/MyComponents/FeaturedBadge";
import { agendaToday, buildAgendaSections, canFeatureSection, distinctDates, eventDayKey, groupRecurringEvents, shortLocation, stripTrailingDates, type AgendaGroup, type AgendaSection } from "@/lib/agendaGroups";

const groupKey = (item: { group: AgendaGroup<Evento> }) => item.group.key;
const wholePrice = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const centsPrice = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
/** "Grátis", "R$ 310" or "R$ 40,50"; null (hidden) when the event has no price information. */
export function eventPrice(event: Evento): string | null {
  if (event.isFree) return "Grátis";
  if (event.priceCents == null || event.priceCents <= 0) return null;
  return (event.priceCents % 100 === 0 ? wholePrice : centsPrice).format(event.priceCents / 100);
}
/** "Outros" says nothing on a card; only real categories get a tag. */
const visibleCategory = (category: string | null | undefined) => category && category.trim().toLocaleLowerCase("pt-BR") !== "outros" ? category.trim() : null;
const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
/** Same selected look as the agenda toolbar pills: filled lime, dark text. */
const segmentActive = "bg-cta text-cta-foreground shadow-sm";
const segmentIdle = "text-foreground/75 hover:bg-muted hover:text-foreground";
const shortDay = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });
const longDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" });
const dayFromKey = (key: string) => { const [year, month, day] = key.split("-").map(Number); return new Date(year, month - 1, day); };
const compactDay = (key: string) => shortDay.format(dayFromKey(key)).replace(/\./g, "").replace(" de ", " ");
/** "Quarta-feira, 9 de dez": phones get the abbreviated month so the day heading stays on one line. */
const mediumDay = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "short" });
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
const dayHeading = (key: string, format: Intl.DateTimeFormat) => capitalize(format.format(dayFromKey(key)).replace(/\./g, ""));

/** Banner usable as a CSS background (same rule as HomeEventImage); null falls back to the sharp image only. */
function backdropUrl(banner: string | null | undefined): string | null {
  const value = typeof banner === "string" ? banner.trim() : "";
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return value;
  if (/^https?:\/\//i.test(value)) { try { const url = new URL(value); return url.hostname && !url.username && !url.password ? url.href : null; } catch { return null; } }
  return null;
}

const backdropFilter = "blur(22px) brightness(.72) saturate(1.25)";

/**
 * Cover that never crops text posters: artwork with about the box's shape fills it (light crop at most);
 * posters (portrait, square, very wide) are contained over a blurred copy of themselves.
 * The blur is a CSS background on a plain span: Safari on iOS skipped `filter` on the absolutely positioned <img>,
 * which left a dark band around contained covers.
 */
function EventCover({ event, sizes, className = "", priority = false, zoom = true }: { event: Evento; sizes: string; className?: string; priority?: boolean; zoom?: boolean }) {
  const [fill, setFill] = useState(false);
  const backdrop = backdropUrl(event.banner);
  const onLoad = (load: SyntheticEvent<HTMLImageElement>) => {
    const image = load.currentTarget, box = image.parentElement;
    if (!image.naturalWidth || !image.naturalHeight || !box?.clientWidth || !box.clientHeight) return;
    const shape = (image.naturalWidth / image.naturalHeight) / (box.clientWidth / box.clientHeight);
    setFill(shape > 0.78 && shape < 1.32);
  };
  return <span className={"relative block overflow-hidden bg-[#1a1f33] " + className}>
    {backdrop && !fill && <span aria-hidden="true" className="absolute -inset-6 bg-cover bg-center opacity-80" style={{ backgroundImage: `url(${JSON.stringify(backdrop)})`, filter: backdropFilter, WebkitFilter: backdropFilter, transform: "translateZ(0)" }} />}
    <HomeEventImage banner={event.banner} category={event.category} index={0} sizes={sizes} priority={priority} onLoad={onLoad} className={(fill ? "object-cover" : "object-contain") + (zoom ? " motion-safe:transition-transform motion-safe:duration-500 [@media(hover:hover)_and_(pointer:fine)]:motion-safe:group-hover:scale-[1.03]" : "")} />
  </span>;
}

type CardProps = { group: AgendaGroup<Evento>; spotlight?: boolean; priority?: boolean };

/**
 * Agenda card: one link for the whole card (name = event title), cover without cropping, date tile + time,
 * short location, discreet price and, for a recurring event, its other upcoming dates.
 */
export function AgendaEventCard({ group, spotlight = false, priority = false }: CardProps) {
  const event = group.primary;
  const id = useId();
  const price = eventPrice(event);
  const category = visibleCategory(event.category);
  const location = shortLocation(event.endereco) || "Local a confirmar";
  const dates = distinctDates(group);
  const title = dates > 1 ? stripTrailingDates(event.nome) : event.nome;
  const otherDays = Array.from(new Set(group.upcoming.map(item => eventDayKey(item.dataInicio)).filter((day): day is string => day !== null && day !== eventDayKey(event.dataInicio))));
  const shownDays = otherDays.slice(0, 3);
  const excerpt = spotlight ? event.descricao?.replace(/\s+/g, " ").trim() : "";
  // Paid highlight: glow + rotating gradient border on the card itself (no wrapper, same size as a regular card).
  return <article className={"em-motion-lift group relative h-full min-w-0 overflow-hidden rounded-[22px] border border-border/85 bg-card shadow-[var(--em-shadow-card)] hover:border-primary/30 hover:shadow-[var(--em-shadow-elevated)]" + (spotlight ? " md:rounded-[26px]" : "") + (event.featured ? " " + featuredSurface : "")}>
    {event.featured && <FeaturedRing />}
    <Link href={"/eventos/" + encodeURIComponent(event.id)} aria-labelledby={id + "-title"} aria-describedby={id + "-meta"} className={"flex h-full min-w-0 flex-col rounded-[21px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" + (spotlight ? " md:grid md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" : "")}>
      <span className="relative block shrink-0">
        <EventCover event={event} priority={priority} sizes={spotlight ? "(max-width: 767px) 92vw, 52vw" : "(max-width: 639px) 92vw, (max-width: 1279px) 46vw, 31vw"} className={"aspect-[1.91/1]" + (spotlight ? " md:aspect-auto md:h-full md:min-h-[300px] lg:min-h-[340px]" : "")} />
        {(category || event.featured) && <span className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
          {category && <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-cta px-2.5 py-1 text-xs font-bold text-cta-foreground shadow-[0_6px_16px_-10px_rgb(0_0_0/0.5)]"><Tag className="h-3 w-3 shrink-0" strokeWidth={2.4} aria-hidden="true" /><span className="truncate">{category}</span></span>}
          {event.featured && <FeaturedBadge tone="ink" className="px-2.5 py-1 text-xs" />}
        </span>}
      </span>
      <span className={"flex min-w-0 flex-1 flex-col gap-2.5 p-4 sm:p-5" + (spotlight ? " md:gap-3 md:p-6 lg:gap-3.5 lg:p-8" : "")}>
        {spotlight && <span className="em-eyebrow max-md:hidden">Próximo na agenda</span>}
        <span className="flex min-w-0 items-start gap-3.5">
          <EventDateBlock date={event.dataInicio} tone="brand" className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {event.startTime && <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{event.startTime}</span>}
              {dates > 1 && <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-brand"><CalendarPlus className="h-3 w-3 shrink-0" aria-hidden="true" />{dates} datas</span>}
            </span>
            <h3 id={id + "-title"} className={"mt-1 line-clamp-2 break-words text-[17px] font-bold leading-snug tracking-[-0.02em] sm:text-[18px]" + (spotlight ? " md:line-clamp-3 md:text-[23px] md:leading-[1.2] lg:text-[28px] lg:leading-[1.15] lg:tracking-[-0.03em]" : "")}>{title}</h3>
          </span>
        </span>
        <span id={id + "-meta"} className="flex min-w-0 flex-col gap-1.5">
          {event.status === "CANCELLED" && <span className="text-sm font-semibold text-destructive">Evento cancelado</span>}
          {event.status === "ENDED" && <span className="text-sm text-muted-foreground">Evento encerrado</span>}
          <span className="flex min-w-0 items-center gap-2 text-[13.5px] text-muted-foreground"><MapPin className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" /><span className="truncate">{location}</span></span>
          {shownDays.length > 0 && <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground"><CalendarDays className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" /><span className="truncate"><span className="sr-only">Outras datas: </span><span aria-hidden="true">Também </span>{shownDays.map(compactDay).join(", ")}{otherDays.length > shownDays.length ? ` e mais ${otherDays.length - shownDays.length}` : ""}</span></span>}
          {excerpt && <span className="line-clamp-3 text-[15px] leading-relaxed text-muted-foreground max-lg:hidden">{excerpt}</span>}
        </span>
        <span className="mt-auto flex items-center justify-between gap-3 pt-1">
          {price ? <span className={"text-sm font-semibold tabular-nums " + (event.isFree ? "text-[#3A5C00] dark:text-cta" : "text-foreground")}>{price}</span> : <span />}
          <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-brand transition-colors group-hover:border-primary/40 group-hover:bg-primary/5"><ArrowUpRight className="h-4 w-4" /></span>
        </span>
      </span>
    </Link>
  </article>;
}

const single = (event: Evento): AgendaGroup<Evento> => ({ key: event.id, primary: event, occurrences: [event], upcoming: [] });
/** Plain card grid, one card per event (promoter page, personal agenda). */
export function EventCards({ events }: { events: Evento[] }) {
  const items = useMemo(() => events.map(event => ({ group: single(event) })), [events]);
  return <PresenceGrid className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" itemClassName="min-w-0" items={items} getKey={groupKey} renderItem={item => <AgendaEventCard group={item.group} />} />;
}

/** Sticky heading under the site header and the agenda toolbar (`--agenda-sticky-top`, set by the page). */
/** Sticky from md up only: on phones two stacked sticky layers left seams on iOS Safari and covered too much of the screen. */
const stickyHeading = "-mx-4 bg-background px-4 py-3 sm:-mx-6 sm:px-6 md:sticky md:top-[var(--agenda-sticky-top,var(--site-header-height,76px))] md:z-20 lg:-mx-10 lg:px-10";
function sectionHint(section: AgendaSection<Evento>): string | null {
  if (!section.from) return null;
  if (section.id === "hoje") return longDay.format(dayFromKey(section.from));
  if (section.id === "mais-adiante") return "a partir de " + compactDay(section.from);
  if (section.to && section.to !== section.from) return `${compactDay(section.from)} a ${compactDay(section.to)}`;
  return compactDay(section.from);
}

/** Cards mode of the public agenda: recurring dates merged, grouped in "Hoje / Este fim de semana / ..." sections. */
function AgendaSections({ events }: { events: Evento[] }) {
  const today = agendaToday();
  const sections = useMemo(() => buildAgendaSections(groupRecurringEvents(events, today), today), [events, today]);
  const spotlightSection = sections.find(section => canFeatureSection(section.id))?.id;
  return <div className="space-y-6 sm:space-y-8">{sections.map(section => {
    const spotlight = section.id === spotlightSection;
    const items = section.groups.map((group, index) => ({ group, spotlight: spotlight && index === 0 }));
    const span = section.groups.length === 1 ? "md:[&>*:first-child]:col-span-full" : "md:[&>*:first-child]:col-span-2";
    const hint = sectionHint(section);
    return <section key={section.id} aria-labelledby={"agenda-" + section.id} className="min-w-0">
      <div className={stickyHeading}>
        <h2 id={"agenda-" + section.id} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span className={"text-lg font-bold tracking-[-0.02em] sm:text-xl " + (section.id === "encerrados" ? "text-muted-foreground" : "text-foreground")}>{section.label}</span>
          {/* Hint and count wrap as one piece: "· N eventos" never ends up alone on a line. */}
          <span className="flex min-w-0 max-w-full items-baseline gap-x-2.5">
            {hint && <span className="min-w-0 truncate text-sm font-medium text-muted-foreground first-letter:uppercase">{hint}</span>}
            <span className="shrink-0 text-sm text-muted-foreground"><span aria-hidden="true">· </span>{section.groups.length} {section.groups.length === 1 ? "evento" : "eventos"}</span>
          </span>
        </h2>
      </div>
      <PresenceGrid className={"mt-2 grid gap-5 sm:grid-cols-2 xl:grid-cols-3 " + (spotlight ? span : "")} itemClassName="min-w-0" items={items} getKey={groupKey} renderItem={item => <AgendaEventCard group={item.group} spotlight={item.spotlight} priority={item.spotlight} />} />
    </section>;
  })}</div>;
}

/** YYYY-MM in the viewer's local calendar (toISOString would jump to next month late on the last day in Brazil). */
export function localMonth(now = new Date()): string {
  return now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
}
/** YYYY-MM-DD in the viewer's local calendar, the same reading `matchesPeriod` uses for event dates. */
function localDay(date: Date): string {
  return localMonth(date) + "-" + String(date.getDate()).padStart(2, "0");
}
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long" });
function shiftMonth(month: string, amount: number): string {
  const [year, value] = month.split("-").map(Number);
  return localMonth(new Date(year, value - 1 + amount, 1));
}
export type EventViewMode = "cards" | "calendar";
/** Eventos/Calendário segmented control; the agenda page renders it in its own toolbar. */
export function ViewModeToggle({ mode, onChange, className = "" }: { mode: EventViewMode; onChange: (mode: EventViewMode) => void; className?: string }) {
  return <div role="group" aria-label="Visualização de eventos" className={"inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card p-1 shadow-[var(--em-shadow-card)] " + className}>{(["cards", "calendar"] as const).map(value => { const Icon = value === "cards" ? LayoutGrid : CalendarDays; return <button key={value} type="button" aria-pressed={mode === value} onClick={() => onChange(value)} className={"inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors sm:flex-none sm:px-4 " + focusRing + " " + (mode === value ? segmentActive : segmentIdle)}><Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />{value === "cards" ? "Eventos" : "Calendário"}</button>; })}</div>;
}

/** One row per date (recurring events are not merged here), grouped by day within the chosen month. */
function CalendarList({ events, month, onMonthChange, sticky }: { events: Evento[]; month: string; onMonthChange: (month: string) => void; sticky: boolean }) {
  const grouped = useMemo(() => { const groups = new Map<string, Evento[]>(); events.filter(event => event.dataInicio.slice(0, 7) === month).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio) || (a.startTime ?? "").localeCompare(b.startTime ?? "")).forEach(event => groups.set(event.dataInicio, [...(groups.get(event.dataInicio) ?? []), event])); return Array.from(groups.entries()); }, [events, month]);
  const nextMonthWithEvents = useMemo(() => events.map(event => event.dataInicio.slice(0, 7)).filter(value => /^\d{4}-\d{2}$/.test(value) && value > month).sort()[0] ?? null, [events, month]);
  const today = new Date();
  const todayKey = localDay(today);
  const tomorrowKey = localDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  if (grouped.length === 0) return <div className="rounded-[22px] border border-dashed border-border bg-card px-6 py-10 text-center"><CalendarDays className="mx-auto mb-3 h-6 w-6 text-brand" aria-hidden="true" /><p className="font-semibold">Nenhum evento neste mês.</p><p className="mt-1 text-sm text-muted-foreground">Escolha outro mês ou volte para a visualização em cards.</p>{nextMonthWithEvents && <button type="button" onClick={() => onMonthChange(nextMonthWithEvents)} className={"mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-semibold text-brand hover:border-primary/40 hover:bg-primary/5 " + focusRing}>Ir para {monthLabel.format(dayFromKey(nextMonthWithEvents + "-01"))}<ChevronRight className="h-4 w-4" aria-hidden="true" /></button>}</div>;
  return <ol className="space-y-6">{grouped.map(([day, items]) => {
    const key = day.slice(0, 10);
    const relative = key === todayKey ? "Hoje" : key === tomorrowKey ? "Amanhã" : null;
    return <li key={day}>
      {/* Phones: the "Hoje"/"Amanhã" chip on its own line, then date and count on one line (abbreviated month, truncated if needed). */}
      <h2 className={"flex flex-col items-start gap-1 text-sm sm:flex-row sm:items-baseline sm:gap-x-2 " + (sticky ? stickyHeading : "mb-3")}>
        {relative && <span className="inline-flex shrink-0 items-center rounded-full bg-cta px-2.5 py-0.5 text-xs font-bold text-cta-foreground">{relative}</span>}
        <span className="flex w-full min-w-0 items-baseline gap-x-2 sm:w-auto">
          <span className="min-w-0 truncate text-base font-bold tracking-tight text-foreground"><span className="sm:hidden">{dayHeading(key, mediumDay)}</span><span className="max-sm:hidden">{dayHeading(key, longDay)}</span></span>
          <span className="shrink-0 text-muted-foreground"><span aria-hidden="true">· </span>{items.length} {items.length === 1 ? "evento" : "eventos"}</span>
        </span>
      </h2>
      <ul className={"space-y-2.5" + (sticky ? " mt-1" : "")}>{items.map(event => {
        const category = visibleCategory(event.category);
        const price = eventPrice(event);
        return <li key={event.id}><Link href={"/eventos/" + encodeURIComponent(event.id)} className={"group relative flex min-h-[92px] items-center gap-3 rounded-2xl border border-border/85 bg-card p-2 pr-3 shadow-[var(--em-shadow-card)] transition-colors hover:border-primary/30 sm:gap-4 " + focusRing + (event.featured ? " " + featuredSurface : "")}>
          {event.featured && <FeaturedRing />}
          <span className="relative shrink-0"><EventCover event={event} sizes="140px" zoom={false} className="h-[76px] w-[104px] rounded-xl sm:w-[136px]" />{event.featured && <FeaturedBadge className="absolute left-1.5 top-1.5 gap-0.5 px-1.5 py-[3px] text-[10px] [&_svg]:size-2.5" />}</span>
          <span className="min-w-0 flex-1 py-0.5">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="h-3 w-3 shrink-0" aria-hidden="true" /><span className="truncate">{event.startTime || "Horário a confirmar"}</span>{category && <span className="max-sm:hidden inline-flex items-center rounded-full bg-cta/25 px-2 py-0.5 text-[11px] font-semibold text-foreground dark:bg-cta/15">{category}</span>}</span>
            <span className="mt-1 line-clamp-2 text-[15px] font-semibold leading-5 tracking-tight group-hover:text-brand">{event.nome}</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3 w-3 shrink-0 text-brand" aria-hidden="true" /><span className="truncate">{shortLocation(event.endereco) || "Local a confirmar"}</span>{price && <span className={"shrink-0 font-semibold " + (event.isFree ? "text-[#3A5C00] dark:text-cta" : "text-foreground")}><span aria-hidden="true">· </span>{price}</span>}</span>
          </span>
          <span aria-hidden="true" className="hidden h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-brand transition-colors group-hover:border-primary/40 group-hover:bg-primary/5 sm:grid"><ChevronRight className="h-4 w-4" /></span>
        </Link></li>;
      })}</ul>
    </li>;
  })}</ol>;
}

/**
 * With `mode`/`onModeChange` the view is controlled by the parent, which renders its own toggle.
 * `layout="agenda"` (public agenda page) merges recurring dates into one card, groups cards in sections
 * and uses sticky headings; the default "grid" keeps one card per event.
 */
export default function TableEventsClient({ events, mode: controlledMode, onModeChange, layout = "grid" }: { events: Evento[]; adminId?: string; role?: string | null; mode?: EventViewMode; onModeChange?: (mode: EventViewMode) => void; layout?: "grid" | "agenda" }) {
  const [localMode, setLocalMode] = useState<EventViewMode>("cards");
  const mode = controlledMode ?? localMode;
  const setMode = onModeChange ?? setLocalMode;
  const controlled = controlledMode !== undefined;
  const [month, setMonth] = useState(() => localMonth());
  const published = useMemo(() => events.filter(event => event.validate && event.status !== "CANCELLED"), [events]);
  const showBar = !controlled || mode === "calendar";
  const currentMonth = localMonth();
  /** Dates listed in the chosen month (same rows as the calendar list), e.g. "12 eventos em dezembro". */
  const monthCount = useMemo(() => published.filter(event => event.dataInicio.slice(0, 7) === month).length, [published, month]);
  const monthDate = dayFromKey(month + "-01");
  const monthCountText = `${monthCount} ${monthCount === 1 ? "evento" : "eventos"} em ${monthName.format(monthDate)}`;
  return <section className="space-y-5">
    {showBar && <div className="flex flex-wrap items-center justify-between gap-3">
      {!controlled && <ViewModeToggle mode={mode} onChange={setMode} />}
      {mode === "calendar" && <>
        <div role="group" aria-label="Mês" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-card p-1 shadow-[var(--em-shadow-card)]">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Mês anterior" className={"grid h-11 w-11 place-items-center rounded-full text-foreground/80 hover:bg-muted " + focusRing}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <p className="min-w-[8.25rem] whitespace-nowrap text-center text-sm font-semibold first-letter:uppercase sm:min-w-[10.5rem] sm:px-1">{monthLabel.format(monthDate)}</p>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Próximo mês" className={"grid h-11 w-11 place-items-center rounded-full text-foreground/80 hover:bg-muted " + focusRing}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        {/* Screen readers hear the new month and its count when the month changes. Not shown on screen:
            when every date falls in the month it would repeat the total above the list. */}
        <p aria-live="polite" className="sr-only">{capitalize(monthLabel.format(monthDate))}: {monthCountText}</p>
        {/* Flexible right column: on phones the label wraps inside it instead of dropping to a third line. */}
        {month !== currentMonth && <div className="flex min-w-0 flex-1 justify-end text-right">
          <button type="button" onClick={() => setMonth(currentMonth)} className={"min-h-11 rounded-full px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline sm:px-3 " + focusRing}>Voltar para este mês</button>
        </div>}
      </>}
    </div>}
    {published.length === 0 ? <p className="rounded-[22px] border border-dashed border-border bg-card p-8 text-center text-muted-foreground">Nenhum evento encontrado. Experimente outros filtros.</p>
      : mode === "cards" ? (layout === "agenda" ? <AgendaSections events={published} /> : <EventCards events={published} />)
      : <CalendarList events={published} month={month} onMonthChange={setMonth} sticky={layout === "agenda"} />}
  </section>;
}
