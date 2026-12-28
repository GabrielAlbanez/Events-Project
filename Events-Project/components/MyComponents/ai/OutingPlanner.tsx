"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { LazyMotion, m, useReducedMotion } from "framer-motion";
import { ArrowRight, CalendarDays, CircleAlert, Clock, Gift, GraduationCap, Loader2, MapPin, Music, Pencil, Route, SearchX, Ticket, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { animationConfig, loadAnimationFeatures } from "@/components/animations/config";
import { WhatsAppLogo } from "@/components/MyComponents/WhatsAppLogo";
import { normalizeEventImageUrl } from "@/lib/eventImageUrl";
import { promoEventUrl, whatsappShareUrl } from "@/lib/promoKit";
import { cn } from "@/lib/utils";
import type { AiResult, OutingPlan, OutingSimilar, OutingStop, OutingSuggestion } from "@/types/ai";

const examples = [
  { text: "Show sábado à noite", Icon: Music },
  { text: "Festa universitária", Icon: GraduationCap },
  { text: "Grátis no fim de semana", Icon: Gift },
] as const;
const unavailable = "Não foi possível procurar agora. Tente novamente em instantes.";
/** Same limit as the AI search: a stuck network never leaves "Procurando…" spinning. */
const CLIENT_TIMEOUT_MS = 20000;
const stopFields: Array<keyof OutingStop> = ["id", "name", "category", "dateLabel", "timeLabel", "place", "priceLabel", "reason", "startDay", "endDay", "cover"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isStop(value: unknown): value is OutingStop {
  if (!value || typeof value !== "object") return false;
  const stop = value as Record<string, unknown>;
  return stopFields.every((field) => typeof stop[field] === "string") && stop.id !== "";
}

function isSimilar(value: unknown): value is OutingSimilar {
  if (!isStop(value)) return false;
  const differences = (value as unknown as Record<string, unknown>).differences;
  return Array.isArray(differences) && differences.length <= 4 && differences.every((item) => typeof item === "string" && item.length <= 40);
}

function isSuggestion(value: unknown): value is OutingSuggestion {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.label === "string" && item.label !== "" && typeof item.text === "string" && item.text.trim().length >= 5 && item.text.length <= 300;
}

function isPlanResult(value: unknown): value is AiResult<OutingPlan> {
  if (!value || typeof value !== "object") return false;
  const result = value as { ok?: unknown; data?: unknown; error?: unknown };
  if (result.ok === false) return typeof result.error === "string";
  if (result.ok !== true || !result.data || typeof result.data !== "object") return false;
  const data = result.data as Record<string, unknown>;
  if (typeof data.understood !== "string" || !Array.isArray(data.stops) || !data.stops.every(isStop)) return false;
  if (data.message !== undefined && typeof data.message !== "string") return false;
  if (data.similar !== undefined && !(Array.isArray(data.similar) && data.similar.every(isSimilar))) return false;
  if (data.suggestions !== undefined && !(Array.isArray(data.suggestions) && data.suggestions.every(isSuggestion))) return false;
  // Without events the server always says what it did not find.
  return data.stops.length > 0 || typeof data.message === "string";
}

// ---------- Pure view helpers (exported for the offline checks) ----------

/** Lowercase, no accents or punctuation, single spaces. */
export const plainWords = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A reason that almost repeats the event name adds nothing: it shows only with at least 2 new words of 3+ letters. */
export function visibleReason(stop: Pick<OutingStop, "name" | "reason">): string {
  const name = new Set(plainWords(stop.name).split(" "));
  const fresh = plainWords(stop.reason).split(" ").filter((word) => word.length >= 3 && !name.has(word));
  return fresh.length >= 2 ? stop.reason.trim() : "";
}

/** "Outros" is the database default, not information. */
export function visibleCategory(category: string): string {
  const words = plainWords(category);
  return words && words !== "outros" ? category.trim() : "";
}

interface DayParts { weekday: string; day: string; month: string }
function dayParts(day: string): DayParts | null {
  if (!DAY.test(day)) return null;
  const date = new Date(day + "T12:00:00Z");
  if (Number.isNaN(date.getTime())) return null;
  // The day is already São Paulo's calendar day: format it at noon UTC so no timezone can move it.
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => (parts.find((item) => item.type === type)?.value ?? "").replace(/\./g, "").trim();
  return { weekday: part("weekday"), day: part("day"), month: part("month") };
}

/** "SÁB 12 DEZ", or "Data a confirmar". */
export function dayHeading(day: string): string {
  const parts = dayParts(day);
  return parts ? `${parts.weekday} ${parts.day} ${parts.month}`.toLocaleUpperCase("pt-BR") : "Data a confirmar";
}

/** "Sáb 12 dez", for the shared message. */
function dayShort(day: string): string {
  const parts = dayParts(day);
  if (!parts) return "Data a confirmar";
  return `${parts.weekday.charAt(0).toLocaleUpperCase("pt-BR")}${parts.weekday.slice(1)} ${parts.day} ${parts.month}`;
}

/** "12 a 14 dez" or "30 nov a 2 dez" for an event over several days; "" for a single day. */
export function dayRange(start: string, end: string): string {
  const from = dayParts(start), to = dayParts(end);
  if (!from || !to || end <= start) return "";
  return from.month === to.month ? `${from.day} a ${to.day} ${to.month}` : `${from.day} ${from.month} a ${to.day} ${to.month}`;
}

/** Today in São Paulo (YYYY-MM-DD). */
function saoPauloToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** "HOJE · QUA 10 DEZ", "AMANHÃ · QUI 11 DEZ" or just "SÁB 13 DEZ". */
export function dayTitle(day: string, today: string): string {
  const heading = dayHeading(day);
  if (!DAY.test(day) || !DAY.test(today)) return heading;
  const tomorrow = new Date(new Date(today + "T12:00:00Z").getTime() + 86400000).toISOString().slice(0, 10);
  return day === today ? `HOJE · ${heading}` : day === tomorrow ? `AMANHÃ · ${heading}` : heading;
}

export interface OutingDay { day: string; stops: OutingStop[] }
/** Timeline by start day. An event over several days appears once, on the day it starts. */
export function groupByDay(stops: OutingStop[]): OutingDay[] {
  const seen = new Set<string>();
  const unique = stops.filter((stop) => !seen.has(stop.id) && Boolean(seen.add(stop.id)));
  const dayOf = (stop: OutingStop) => (DAY.test(stop.startDay) ? stop.startDay : "");
  const ordered = unique.map((stop, index) => ({ stop, index })).sort((a, b) =>
    (dayOf(a.stop) || "9999").localeCompare(dayOf(b.stop) || "9999") || (a.stop.timeLabel || "99:99").localeCompare(b.stop.timeLabel || "99:99") || a.index - b.index);
  const days: OutingDay[] = [];
  for (const { stop } of ordered) {
    const last = days[days.length - 1];
    if (last && last.day === dayOf(stop)) last.stops.push(stop); else days.push({ day: dayOf(stop), stops: [stop] });
  }
  return days;
}

const STREET = /^(r|rua|av|avenida|al|alameda|estrada|estr|rod|rodovia|pca|praca|travessa|tv|largo|via)\b/;
/** Neighborhood and city ("Cambuí, Campinas") or venue and city ("Bar do Zé · Campinas") from a full address. */
export function shortPlace(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter((part) => part && !/^\d{5}-?\d{3}$/.test(part) && plainWords(part) !== "brasil");
  // "…, Campinas, SP": the state alone says nothing; the part before it is the city.
  if (parts.length > 1 && /^[A-Za-z]{2}$/.test(parts[parts.length - 1])) parts.pop();
  let city = "", district = "";
  for (const part of parts) { const match = /^(.+?)\s+-\s+[A-Za-z]{2}$/.exec(part); if (match) { city = match[1].trim(); break; } }
  for (const part of parts) { const match = /^\d+[A-Za-z]?\s+-\s+(.+)$/.exec(part); if (match) { district = match[1].trim(); break; } }
  const first = parts[0] ?? "";
  const venue = first && !STREET.test(plainWords(first)) && !/\d/.test(first) && !/\s+-\s+[A-Za-z]{2}$/.test(first) ? first : "";
  if (!city && parts.length > 1 && !/\d/.test(parts[parts.length - 1])) city = parts[parts.length - 1].replace(/\s+-\s+[A-Za-z]{2}$/, "");
  if (venue) return city && city !== venue ? `${venue} · ${city}` : venue;
  if (district) return city ? `${district}, ${city}` : district;
  return city || address.trim();
}

/** WhatsApp text: day, time, name and public link of each event, in timeline order. Never the visitor's request. */
export function outingShareText(days: OutingDay[], origin: string): string {
  const count = days.reduce((total, day) => total + day.stops.length, 0);
  const lines = [count === 1 ? "Bora? Achei este rolê no EventMap:" : "Bora? Achei estes rolês no EventMap:"];
  for (const { day, stops } of days) {
    for (const stop of stops) {
      const when = [dayRange(stop.startDay, stop.endDay) || dayShort(day), stop.timeLabel].filter(Boolean).join(" · ");
      const url = promoEventUrl(origin, stop.id);
      lines.push("", `📅 ${when}`, `*${stop.name.replace(/\*/g, "").trim()}*`, ...(url ? [url] : []));
    }
  }
  return lines.join("\n");
}

// ---------- View ----------

/** iOS keeps fixed elements behind the virtual keyboard: the sheet rises above the hidden part of the screen. */
function useKeyboardInset(active: boolean): { inset: number; height: number } {
  const [state, setState] = useState({ inset: 0, height: 0 });
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) { setState({ inset: 0, height: 0 }); return; }
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
      setState(inset > 0 ? { inset, height: Math.round(viewport.height) } : { inset: 0, height: 0 });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => { viewport.removeEventListener("resize", update); viewport.removeEventListener("scroll", update); };
  }, [active]);
  return state;
}

/** Fixed ratio (no layout shift), lazy, and an icon cover when the banner is missing or broken. */
function StopCover({ cover }: { cover: string }) {
  const [failed, setFailed] = useState(false);
  const src = normalizeEventImageUrl(cover);
  return <div className="relative aspect-[2/1] w-full overflow-hidden bg-primary/10">
    {src && !failed
      ? <Image src={src} alt="" fill loading="lazy" sizes="(min-width: 640px) 560px, 100vw" unoptimized={/^https?:\/\//i.test(src)} onError={() => setFailed(true)} className="object-cover" />
      : <span aria-hidden="true" className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-primary/5 to-cta/25 text-brand"><Ticket className="h-9 w-9" /></span>}
  </div>;
}

function StopCard({ stop }: { stop: OutingStop }) {
  const reason = visibleReason(stop);
  const category = visibleCategory(stop.category);
  const range = dayRange(stop.startDay, stop.endDay);
  const place = shortPlace(stop.place);
  return <article className="overflow-hidden rounded-[22px] border border-border bg-card shadow-sm">
    <div className="relative">
      <StopCover key={stop.cover} cover={stop.cover} />
      {category && <span className="absolute left-3 top-3 max-w-[calc(100%-1.5rem)] truncate rounded-full bg-background/90 px-2.5 py-1 text-xs font-semibold text-foreground shadow-sm">{category}</span>}
    </div>
    <div className="space-y-1.5 p-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-brand">
        {stop.timeLabel && <span className="inline-flex items-center gap-1"><Clock aria-hidden="true" className="h-3.5 w-3.5" />{stop.timeLabel}</span>}
        {range && <span className="inline-flex items-center gap-1"><CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />{range}</span>}
        {!stop.timeLabel && !range && <span>Horário não informado</span>}
      </p>
      <h5 title={stop.name} className="line-clamp-2 break-words text-base font-bold leading-snug tracking-[-0.01em]">{stop.name}</h5>
      {place && <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground"><MapPin aria-hidden="true" className="h-4 w-4 shrink-0" /><span title={stop.place} className="truncate">{place}</span></p>}
      {reason && <p className="line-clamp-2 break-words text-sm leading-6 text-foreground/80">{reason}</p>}
      {/* The price is never cut: on a narrow card "Ver evento" moves to the next line instead. */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 pt-1">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-2xl bg-muted px-3 py-1.5 text-xs font-semibold"><Ticket aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand" /><span className="min-w-0 break-words">{stop.priceLabel}</span></span>
        <Link href={`/eventos/${encodeURIComponent(stop.id)}`} className="-mr-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-semibold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Ver evento<span className="sr-only">: {stop.name}</span><ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
      </div>
    </div>
  </article>;
}

const PRICE_DIFFERENCE = /^(?:R\$|pago$)/;

/** A close event when nothing matched: date block, name, time and place, and what differs from the request. */
function SimilarCard({ item }: { item: OutingSimilar }) {
  const parts = dayParts(item.startDay);
  const place = shortPlace(item.place);
  const when = [item.timeLabel, dayRange(item.startDay, item.endDay)].filter(Boolean).join(" · ");
  // A price difference already shows the price.
  const showPrice = !item.differences.some((label) => PRICE_DIFFERENCE.test(label));
  return <Link href={`/eventos/${encodeURIComponent(item.id)}`} className="group flex items-start gap-3 rounded-[20px] border border-border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
    <span aria-hidden="true" className="flex w-12 shrink-0 flex-col items-center rounded-2xl bg-primary/10 py-1.5 text-brand">
      {parts ? <>
        <span className="text-[10px] font-bold uppercase leading-4 tracking-[0.06em]">{parts.weekday}</span>
        <span className="text-lg font-bold leading-5">{parts.day}</span>
        <span className="text-[10px] font-semibold uppercase leading-4">{parts.month}</span>
      </> : <CalendarDays className="my-2 h-5 w-5" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="sr-only">{dayHeading(item.startDay)}: </span>
      <span title={item.name} className="line-clamp-2 break-words text-sm font-bold leading-snug">{item.name}</span>
      {(when || place) && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{[when, place].filter(Boolean).join(" · ")}</span>}
      <span className="mt-2 flex flex-wrap gap-1.5">
        {item.differences.length > 0 && <span className="sr-only">Diferente do pedido: </span>}
        {item.differences.map((label) => <span key={label} className="rounded-full bg-foreground/[0.07] px-2 py-0.5 text-xs font-semibold">{label}</span>)}
        {showPrice && <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">{item.priceLabel}</span>}
      </span>
    </span>
    <ArrowRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-brand" />
  </Link>;
}

/** Same shape as the result: day label, cover and three lines. */
function PlanSkeleton() {
  const bar = "block rounded-full bg-muted animate-pulse motion-reduce:animate-none";
  return <div aria-hidden="true" className="space-y-3">
    <span className={cn(bar, "h-3 w-24")} />
    {[0, 1].map((index) => <div key={index} className="ml-[3px] border-l-2 border-border pl-4">
      <div className="overflow-hidden rounded-[22px] border border-border bg-card">
        <span className="block aspect-[2/1] w-full animate-pulse bg-muted motion-reduce:animate-none" />
        <span className="block space-y-2.5 p-4"><span className={cn(bar, "h-3 w-20")} /><span className={cn(bar, "h-4 w-4/5")} /><span className={cn(bar, "h-3 w-1/2")} /></span>
      </div>
    </div>)}
  </div>;
}

/**
 * "Achar meu rolê": up to 3 real events that pass the type, day, time and price asked in a sentence, in a bottom sheet
 * (phone) or dialog (desktop). Subject and city are read by the same AI search as the home. Without events, it says what
 * it did not find and lists "Parecidos" apart, with what differs from the request.
 */
export function OutingPlanner({ className }: { className?: string }) {
  const ids = useId();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(true);
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [formOpen, setFormOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<OutingPlan | null>(null);
  const controller = useRef<AbortController | null>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const focusInput = useRef(false);
  const keyboard = useKeyboardInset(open && sheet);

  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);
  // The result opens at the top of the sheet; focus announces it (and closes the virtual keyboard).
  useEffect(() => { if (!plan) return; bodyRef.current?.scrollTo({ top: 0 }); resultTitle.current?.focus({ preventScroll: true }); }, [plan]);
  useEffect(() => { if (formOpen && focusInput.current) { focusInput.current = false; inputRef.current?.focus(); } }, [formOpen]);

  const days = useMemo(() => (plan ? groupByDay(plan.stops) : []), [plan]);
  const today = useMemo(() => (plan ? saoPauloToday(new Date()) : ""), [plan]);
  // Built only on the client, from the public origin of the page: sharing never calls the AI.
  const shareHref = useMemo(() => (days.length && typeof window !== "undefined" ? whatsappShareUrl(outingShareText(days, window.location.origin)) : ""), [days]);

  const changeOpen = (next: boolean) => {
    if (next) setSheet(window.matchMedia("(max-width: 639px)").matches);
    else { controller.current?.abort(); controller.current = null; setLoading(false); setError(""); if (plan) { setText(submitted); setFormOpen(false); } }
    setOpen(next);
  };

  const run = async (value: string) => {
    // One request at a time: repeated taps on an example or on the button are ignored while it runs.
    if (controller.current) return;
    const request = value.trim().slice(0, 300);
    if (request.length < 5) { setError("Conte o que você quer, por exemplo: sábado, até R$ 80, com criança."); return; }
    const current = new AbortController();
    controller.current = current;
    setPlan(null);
    setLoading(true);
    setError("");
    // A flag, not abort(reason): iOS before 16.4 ignores the reason, and the time limit must still show the message.
    let timedOut = false;
    const timer = window.setTimeout(() => { timedOut = true; current.abort(); }, CLIENT_TIMEOUT_MS);
    // Closing the panel aborts silently; only the time limit shows the message.
    const cancelled = () => current.signal.aborted && !timedOut;
    try {
      const response = await fetch("/api/ai/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: request }),
        signal: current.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (cancelled()) return;
      if (current.signal.aborted) { setError(unavailable); return; }
      if (!isPlanResult(data)) { setError(unavailable); return; }
      if (!data.ok) { setError(data.error); return; }
      setSubmitted(request);
      setFormOpen(false);
      setPlan({ understood: data.data.understood, stops: data.data.stops.slice(0, 3), message: data.data.message, similar: (data.data.similar ?? []).slice(0, 3), suggestions: (data.data.suggestions ?? []).slice(0, 2) });
    } catch {
      if (!cancelled()) setError(unavailable);
    } finally {
      window.clearTimeout(timer);
      if (controller.current === current) { setLoading(false); controller.current = null; }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void run(text); };
  // An example builds right away: it fills the field and sends that same text.
  const pickExample = (example: string) => { if (controller.current) return; setText(example); void run(example); };
  // Editing only reopens the form with the text kept; nothing is sent until the visitor submits again.
  const edit = () => { focusInput.current = true; setError(""); setFormOpen(true); };
  const cancelEdit = () => { setText(submitted); setError(""); setFormOpen(false); };
  // A "não achei" button sends its wider request right away, with the form still collapsed.
  const pickSuggestion = (value: string) => { if (controller.current) return; setText(value); setSubmitted(value); void run(value); };

  const still = reduced !== false;
  const sheetStyle = (keyboard.inset > 0 ? { "--keyboard": `${keyboard.inset}px`, "--viewport": `${keyboard.height}px` } : {}) as CSSProperties;

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <button type="button" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "min-h-11", className)}><Route aria-hidden="true" className="text-brand" />Achar meu rolê</button>
    </DialogTrigger>
    <DialogPortal>
      <DialogOverlay />
      <LazyMotion features={loadAnimationFeatures} strict>
        {/* React events bubble through the portal: Escape here must not also collapse the home panel. */}
        <DialogPrimitive.Content asChild aria-modal="true" aria-describedby={`${ids}-desc`} onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }} onOpenAutoFocus={(event) => { event.preventDefault(); ((!formOpen ? resultTitle.current : sheet ? contentRef.current : inputRef.current) ?? contentRef.current)?.focus(); }}>
          <m.div
            ref={contentRef}
            tabIndex={-1}
            style={sheetStyle}
            initial={still ? false : sheet ? { y: "100%" } : { opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            transition={still ? { duration: 0 } : sheet ? { type: "spring", stiffness: 380, damping: 36 } : { duration: 0.18, ease: animationConfig.ease }}
            className="fixed inset-x-0 bottom-[var(--keyboard,0px)] z-[100] flex h-[min(94dvh,calc(var(--viewport,100dvh)_-_0.5rem))] flex-col overflow-hidden rounded-t-[28px] border border-border bg-background shadow-[var(--shadow-sheet)] outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[calc(100dvh_-_2rem)] sm:w-[calc(100%_-_2rem)] sm:max-w-xl sm:rounded-[28px] sm:[translate:-50%_-50%]"
          >
            <header className="flex shrink-0 items-start gap-3 border-b border-border px-4 py-3 sm:px-6 sm:py-4">
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-brand"><Route className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1 pt-0.5">
                <DialogTitle className="text-lg font-bold leading-tight tracking-[-0.02em]">Achar meu rolê</DialogTitle>
                <DialogDescription id={`${ids}-desc`} className="mt-0.5 text-xs leading-5">Diga o tipo de rolê, quando e quanto quer pagar. A gente procura entre os eventos do site.</DialogDescription>
              </div>
              <DialogClose className="-mr-2 -mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden="true" className="h-5 w-5" /><span className="sr-only">Fechar</span></DialogClose>
            </header>

            <div ref={bodyRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
              {formOpen ? <form id={`${ids}-form`} onSubmit={submit} aria-label="Achar meu rolê" className="space-y-4">
                <div>
                  <div className="flex min-h-6 items-center justify-between gap-2">
                    <label htmlFor={`${ids}-text`} className="text-sm font-semibold">O que você procura?</label>
                    {plan && !loading && <button type="button" onClick={cancelEdit} className="-mr-1 inline-flex min-h-11 items-center rounded-full px-2 text-xs font-semibold text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Cancelar</button>}
                  </div>
                  <Textarea ref={inputRef} id={`${ids}-text`} value={text} onChange={(change) => setText(change.target.value)} maxLength={300} readOnly={loading} placeholder="Ex.: eventos universitários no fim de semana, até R$ 50" aria-describedby={`${ids}-note`} className="mt-1 min-h-24 resize-none rounded-2xl text-base sm:text-sm" />
                </div>
                <div>
                  <p id={`${ids}-examples`} className="text-xs font-semibold text-muted-foreground">Ou toque em um exemplo</p>
                  <div role="group" aria-labelledby={`${ids}-examples`} className="mt-2 grid gap-2 sm:grid-cols-3">
                    {examples.map(({ text: example, Icon }) => <button key={example} type="button" aria-disabled={loading} onClick={() => pickExample(example)} className="flex min-h-12 items-center gap-3 rounded-2xl border border-border bg-card p-2 pr-3 text-left text-sm font-semibold transition-colors hover:border-primary/40 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60 sm:flex-col sm:items-start sm:gap-2 sm:p-3">
                      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand"><Icon className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1 leading-snug">{example}</span>
                      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground sm:hidden" />
                    </button>)}
                  </div>
                </div>
              </form> : submitted && <div className="flex min-h-12 items-center gap-2 rounded-2xl border border-border bg-muted/50 py-1 pl-4 pr-1">
                <p title={submitted} className="min-w-0 flex-1 truncate text-sm font-medium"><span className="sr-only">Seu pedido: </span>{submitted}</p>
                <Button type="button" variant="ghost" size="sm" onClick={edit} className="shrink-0 text-brand"><Pencil aria-hidden="true" />Editar<span className="sr-only"> pedido</span></Button>
              </div>}

              {error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/[0.06] p-3 text-sm text-destructive"><CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><p className="min-w-0 break-words">{error}</p></div>}
              <div aria-live="polite" className="empty:hidden">{loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />Procurando eventos que combinam…</p>}</div>
              {loading && <PlanSkeleton />}

              {plan && plan.stops.length > 0 && <section aria-labelledby={`${ids}-result`} className="space-y-4">
                <div>
                  <h3 ref={resultTitle} id={`${ids}-result`} tabIndex={-1} className="scroll-mt-4 text-base font-bold tracking-[-0.02em] outline-none">{plan.stops.length === 1 ? "Achamos 1 opção para você" : `Achamos ${plan.stops.length} opções para você`}</h3>
                  {plan.understood && <p className="mt-0.5 line-clamp-2 break-words text-xs leading-5 text-muted-foreground"><span className="font-semibold">Entendi:</span> {plan.understood}</p>}
                </div>
                <ol className="space-y-4">
                  {days.map(({ day, stops }) => <li key={day || "sem-data"}>
                    <h4 className="flex items-center gap-2 text-xs font-bold tracking-[0.08em] text-brand"><span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-primary ring-4 ring-primary/15" />{dayTitle(day, today)}</h4>
                    <ul className="ml-[3px] mt-2 space-y-3 border-l-2 border-border pl-4">
                      {stops.map((stop) => <li key={stop.id}><StopCard stop={stop} /></li>)}
                    </ul>
                  </li>)}
                </ol>
              </section>}

              {plan && plan.stops.length === 0 && <><section aria-labelledby={`${ids}-result`} className="rounded-[22px] border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><SearchX className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <h3 ref={resultTitle} id={`${ids}-result`} tabIndex={-1} className="scroll-mt-4 break-words text-base font-bold leading-snug tracking-[-0.02em] outline-none">{plan.message || "Não achei eventos para esse pedido."}</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">Tente outra data, outro valor ou menos detalhes.</p>
                    {plan.understood && <p className="mt-1 line-clamp-2 break-words text-xs leading-5 text-muted-foreground"><span className="font-semibold">Entendi:</span> {plan.understood}</p>}
                  </div>
                </div>
                {plan.suggestions && plan.suggestions.length > 0 && <div role="group" aria-label="Outras buscas" className="mt-3 flex flex-wrap gap-2">
                  {plan.suggestions.map((suggestion) => <Button key={suggestion.label} type="button" variant="outline" size="sm" aria-disabled={loading} onClick={() => pickSuggestion(suggestion.text)} className="min-h-11 aria-disabled:opacity-60">{suggestion.label}<ArrowRight aria-hidden="true" /></Button>)}
                </div>}
              </section>
              {plan.similar && plan.similar.length > 0 && <section aria-labelledby={`${ids}-similar`} className="space-y-2.5">
                <div>
                  <h3 id={`${ids}-similar`} className="text-sm font-bold tracking-[-0.01em]">Parecidos</h3>
                  <p className="text-xs leading-5 text-muted-foreground">Mas olha o que chegou perto:</p>
                </div>
                <ul className="space-y-2">
                  {plan.similar.map((item) => <li key={item.id}><SimilarCard item={item} /></li>)}
                </ul>
              </section>}</>}

              <p id={`${ids}-note`} className="text-xs leading-5 text-muted-foreground">Busca com ajuda de IA nos eventos do site. Confira data, horário e valor antes de ir. Não escreva dados pessoais.</p>
            </div>

            <footer className={cn("shrink-0 border-t border-border bg-background px-4 pt-3 sm:px-6 sm:pb-4", keyboard.inset > 0 ? "pb-3" : "pb-[max(0.75rem,env(safe-area-inset-bottom))]")}>
              {plan && plan.stops.length > 0 && !formOpen
                ? <Button asChild variant="cta" size="lg" className="w-full"><a href={shareHref} target="_blank" rel="noopener noreferrer"><WhatsAppLogo outlined />Enviar no WhatsApp</a></Button>
                : !formOpen && !loading
                  ? <Button type="button" variant="outline" size="lg" onClick={edit} className="w-full"><Pencil aria-hidden="true" />Mudar pedido</Button>
                  : <Button type="submit" form={`${ids}-form`} variant="cta" size="lg" aria-disabled={loading} className="w-full aria-disabled:opacity-60">{loading && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}{loading ? "Procurando…" : plan ? "Procurar de novo" : "Procurar rolê"}</Button>}
            </footer>
          </m.div>
        </DialogPrimitive.Content>
      </LazyMotion>
    </DialogPortal>
  </Dialog>;
}
