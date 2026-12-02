"use client";

import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { m, PresenceContext, useReducedMotion } from "framer-motion";
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Button as HeroButton } from "@heroui/react";
import { AlertTriangle, Check, CheckCircle2, ChevronDown, Flag, Globe, ImageOff, MoreHorizontal } from "lucide-react";
import { EventStatusBadge } from "@/components/ui/status-badge";
import { importedBadge } from "@/lib/aiEvents/sources";
import { cityOf, effectiveStatus, queueTabs, relativeStart, reviewProblems, shortPrice, type QueueTab } from "@/lib/adminReviewQueue";
import { cn } from "@/lib/utils";
import type { Evento } from "@/types";
import { reviewEase, reviewSpring, statusAccent, tabAccent } from "./adminReviewTheme";
import { AiViewfinder } from "./AdminAiReview";
import { TriageBadge } from "./AdminTriageBadge";

export const queuePanelId = "admin-review-queue-panel";
const tabId = (tab: QueueTab) => `admin-review-tab-${tab}`;
const useSafeLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Animated number for sighted users; assistive tech reads only the final value. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  const node = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  useSafeLayoutEffect(() => {
    const element = node.current;
    if (!element) return;
    const from = shown.current;
    shown.current = value;
    if (reduced || from === value) { element.textContent = String(value); return; }
    element.textContent = String(from);
    let frame = 0;
    const start = performance.now();
    const tick = (time: number) => {
      const progress = Math.min((time - start) / 600, 1);
      element.textContent = String(Math.round(from + (value - from) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); element.textContent = String(value); };
  }, [value, reduced]);
  return <span className={className}><span ref={node} aria-hidden="true">{value}</span><span className="sr-only">{value}</span></span>;
}

/** Always-visible queues; the rest live in the "Mais" menu (and join the tab row while selected). */
const primaryTabs: readonly QueueTab[] = ["pending", "changes", "published"];
const shortLabels: Partial<Record<QueueTab, string>> = { changes: "Correção" };
const labelOf = (id: QueueTab) => queueTabs.find(tab => tab.id === id)?.label ?? id;

export function QueueTabs({ active, counts, onChange }: { active: QueueTab; counts: Record<QueueTab, number>; onChange: (tab: QueueTab) => void }) {
  const refs = useRef<Partial<Record<QueueTab, HTMLButtonElement | null>>>({});
  const shown = primaryTabs.includes(active) ? primaryTabs : [...primaryTabs, active];
  const more = queueTabs.filter(tab => !shown.includes(tab.id));
  useEffect(() => { refs.current[active]?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [active]);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = shown.indexOf(active);
    const target = event.key === "ArrowRight" ? (index + 1) % shown.length : event.key === "ArrowLeft" ? (index - 1 + shown.length) % shown.length : event.key === "Home" ? 0 : event.key === "End" ? shown.length - 1 : -1;
    if (target < 0) return;
    event.preventDefault();
    onChange(shown[target]);
    refs.current[shown[target]]?.focus();
  }
  return <div className="flex items-stretch border-b border-border">
    <div role="tablist" aria-label="Filas de revisão" onKeyDown={onKeyDown} className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-20px),transparent)] [&::-webkit-scrollbar]:hidden">
      {shown.map(id => {
        const selected = id === active;
        const count = counts[id];
        const short = shortLabels[id];
        return <button key={id} ref={node => { refs.current[id] = node; }} id={tabId(id)} type="button" role="tab" aria-selected={selected} aria-controls={queuePanelId} tabIndex={selected ? 0 : -1} onClick={() => onChange(id)} className={cn(tabAccent[id], "relative inline-flex min-h-12 shrink-0 items-center gap-1 rounded-t-lg px-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none sm:gap-2 sm:px-3", selected ? "font-semibold text-foreground" : "font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
          {short ? <><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{labelOf(id)}</span></> : labelOf(id)}
          <span data-empty={count === 0 ? "true" : undefined} className={cn("min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums", count === 0 ? "bg-transparent font-medium text-muted-foreground" : selected ? "bg-[hsl(var(--status)/0.14)] text-[hsl(var(--status))]" : "bg-muted text-foreground/80")}>{count}</span>
          {selected && <m.span layoutId="admin-review-tab-indicator" transition={reviewSpring} aria-hidden="true" className="absolute inset-x-1.5 bottom-0 h-[3px] rounded-t-full bg-[hsl(var(--status))]" />}
        </button>;
      })}
    </div>
    <Dropdown placement="bottom-end">
      <DropdownTrigger><HeroButton variant="light" aria-label="Mais filas: cancelados, encerrados e todos" className="h-12 min-w-11 shrink-0 gap-1 rounded-b-none rounded-t-lg px-2 text-sm font-medium text-muted-foreground data-[hover=true]:bg-muted/60 sm:px-3"><MoreHorizontal className="h-5 w-5 sm:hidden" aria-hidden="true" /><span className="max-sm:hidden">Mais</span><ChevronDown className="h-4 w-4 max-sm:hidden" aria-hidden="true" /></HeroButton></DropdownTrigger>
      <DropdownMenu aria-label="Outras filas" items={more} onAction={key => onChange(key as QueueTab)}>
        {tab => <DropdownItem key={tab.id} className="min-h-11" textValue={tab.label} endContent={<span className="text-xs font-semibold tabular-nums text-muted-foreground">{counts[tab.id]}</span>}>{tab.label}</DropdownItem>}
      </DropdownMenu>
    </Dropdown>
  </div>;
}

export const queueTabLabelId = tabId;

function RowThumb({ src, scanning }: { src: string; scanning: boolean }) {
  const source = src?.trim();
  const [failed, setFailed] = useState("");
  return <span data-row-art className="relative block h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-muted ring-1 ring-black/5 dark:ring-white/10 sm:w-[84px]">
    {source && failed !== source ? <img src={source} alt="" loading="lazy" decoding="async" onError={() => setFailed(source)} className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover/row:scale-105 motion-reduce:transition-none motion-reduce:group-hover/row:scale-100" /> : <span className="flex h-full w-full items-center justify-center text-muted-foreground"><ImageOff className="h-4 w-4" aria-hidden="true" /></span>}
    {scanning && <AiViewfinder />}
  </span>;
}

/** Place of the row in a "Validar com IA" run: waiting its turn, being checked now, or checked in this run. */
export type RowScan = "queued" | "scanning" | "done" | null;

/** Urgency colors only where a decision is pending. */
const toneClass = { soon: "font-semibold text-amber-800 dark:text-amber-300", live: "font-semibold text-emerald-800 dark:text-emerald-300", past: "font-medium text-destructive", later: "" } as const;
const quickAction = "inline-flex size-11 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none";

type RowProps = {
  event: Evento;
  index: number;
  now: Date;
  /** The status badge shows only where statuses vary (Todos). */
  showStatus: boolean;
  selected: boolean;
  checked: boolean;
  disabled: boolean;
  entrance: boolean;
  layoutTick: number;
  scan: RowScan;
  /** Real step the server is on for this event, while it is being checked. */
  scanStep?: string;
  successLabel?: string;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onPublish: (event: Evento) => void;
  onRequestCorrection: (event: Evento) => void;
};

export const QueueRow = memo(function QueueRow({ event, index, now, showStatus, selected, checked, disabled, entrance, layoutTick, scan, scanStep, successLabel, onOpen, onToggle, onPublish, onRequestCorrection }: RowProps) {
  const reduced = useReducedMotion();
  // CSS entrance, fixed at mount: rows must stay visible even if the lazy motion features are late or fail to load.
  const [enter] = useState(entrance);
  const status = effectiveStatus(event);
  const pending = status === "PENDING";
  const scanning = scan === "scanning";
  const problems = reviewProblems(event, now).length;
  const when = relativeStart(event, now);
  const city = cityOf(event.endereco);
  const price = shortPrice(event);
  const origin = event.aiImport ? importedBadge(event.aiImport.sourceUrl) : null;
  // A row slides out only when its id is in the confirmed set passed through AnimatePresence `custom`.
  const variants = { exit: (confirmed: ReadonlySet<string> | undefined) => !reduced && confirmed?.has(event.id) ? { opacity: 0, x: -28, transition: { duration: 0.24, ease: reviewEase } } : { opacity: 0, transition: { duration: 0 } } };
  // One badge at most, only when it adds information: the confirmed decision, the verdict (stamped in when this run produced it), or the status where statuses vary.
  const badge = successLabel
    ? <m.span initial={reduced ? false : { opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={reviewSpring} className="inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-full bg-cta px-2 text-xs font-semibold text-cta-foreground"><Check className="h-3 w-3" aria-hidden="true" />{successLabel}</m.span>
    : scanning ? null
    : event.triage ? <m.span key={event.triage.createdAt} initial={scan === "done" && !reduced ? { opacity: 0, scale: 1.35 } : false} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.24, ease: reviewEase }} className="inline-flex"><TriageBadge triage={event.triage} compact /></m.span>
    : showStatus ? <EventStatusBadge status={status} className="min-h-6 px-2 py-0.5" />
    : null;
  return <m.li layout={reduced ? false : "position"} layoutDependency={layoutTick} variants={variants} initial={false} animate={{ opacity: 1, x: 0 }} exit="exit" transition={{ duration: 0.3, ease: reviewEase, layout: reviewSpring }} style={enter ? { animationDelay: `${Math.min(index, 7) * 35}ms` } : undefined} className={cn(statusAccent[status], enter && !reduced && "duration-300 animate-in fade-in slide-in-from-bottom-2 fill-mode-backwards motion-reduce:animate-none", "group/row relative flex items-center gap-0.5 py-1 pl-1 pr-1 sm:gap-1 sm:px-2")}>
    {scanning && <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-primary/[0.06] shadow-[inset_3px_0_0_hsl(var(--primary))]" />}
    {/* Outside the row's presence: framer-motion keeps an unmounted child registered, and a row once selected would never finish leaving. */}
    {selected && <PresenceContext.Provider value={null}><m.span layoutId="admin-review-row-selection" transition={reviewSpring} aria-hidden="true" className="absolute inset-0 bg-[hsl(var(--status)/0.08)] shadow-[inset_3px_0_0_hsl(var(--status))]" /></PresenceContext.Provider>}
    <label className="relative flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggle(event.id)} aria-label={`Selecionar ${event.nome}`} className="size-4 rounded accent-[hsl(var(--primary))]" />
    </label>
    {/* Rows waiting for the AI are dimmed through opacity on the content only, so the checkbox stays readable. */}
    <button type="button" data-queue-row={event.id} aria-busy={scanning || undefined} aria-current={selected ? "true" : undefined} onClick={() => onOpen(event.id)} className={cn("relative flex min-w-0 flex-1 scroll-my-24 items-center gap-3 rounded-xl p-1.5 text-left transition-[background-color,transform,opacity] duration-200 hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.995] motion-reduce:transform-none motion-reduce:transition-none", scan === "queued" && "opacity-50")}>
      <RowThumb src={event.banner} scanning={scanning} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-snug tracking-tight">{event.nome}</span>
        {scanning ? <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] font-medium text-brand"><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" /><span className="truncate">{scanStep ?? "Validando"}…</span></span>
          : <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
            <span className="flex min-w-0 items-center">
              <span className={cn("shrink-0 whitespace-nowrap", when && pending && toneClass[when.tone])}>{when?.label ?? "Sem data"}</span>
              {city && <span className="truncate"><span aria-hidden="true" className="px-1">·</span><span className="sr-only">, </span>{city}</span>}
              {price && <span className="shrink-0 whitespace-nowrap"><span aria-hidden="true" className="px-1">·</span><span className="sr-only">, </span>{price}</span>}
            </span>
            {problems > 0 && <span title={`${problems} ${problems === 1 ? "ponto" : "pontos"} a conferir nos dados`} className="inline-flex shrink-0 text-amber-700 dark:text-amber-300"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">, {problems} {problems === 1 ? "ponto" : "pontos"} a conferir nos dados</span></span>}
            {origin && <span title={origin} className="inline-flex shrink-0"><Globe className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">, {origin}</span></span>}
          </span>}
      </span>
      {badge && <span className={cn("shrink-0", pending && "transition-opacity duration-150 motion-reduce:transition-none lg:group-focus-within/row:opacity-0 lg:group-hover/row:opacity-0")}>{badge}</span>}
    </button>
    {/* Desktop quick actions take the badge's place on hover or keyboard focus (the badge fades out), so nothing overlaps. */}
    {pending && <div className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 opacity-0 transition-opacity duration-150 motion-reduce:transition-none lg:flex lg:group-focus-within/row:pointer-events-auto lg:group-focus-within/row:opacity-100 lg:group-hover/row:pointer-events-auto lg:group-hover/row:opacity-100">
      <button type="button" className={cn(quickAction, "hover:text-emerald-700 dark:hover:text-emerald-300")} disabled={disabled || scanning} aria-label={`Publicar ${event.nome}`} title="Publicar" onClick={() => onPublish(event)}><CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" /></button>
      <button type="button" className={cn(quickAction, "hover:text-amber-700 dark:hover:text-amber-300")} disabled={disabled || scanning} aria-label={`Pedir correção de ${event.nome}`} title="Pedir correção" onClick={() => onRequestCorrection(event)}><Flag className="h-[18px] w-[18px]" aria-hidden="true" /></button>
    </div>}
  </m.li>;
});

/** Single, one-shot celebration for a cleared queue. */
export function QueueClearedMark() {
  return <span className="relative mb-1 flex size-16 items-center justify-center">
    <span className="relative flex size-14 items-center justify-center rounded-full bg-cta text-cta-foreground shadow-[0_10px_24px_-10px_hsl(var(--cta))] duration-500 animate-in fade-in zoom-in-50 motion-reduce:animate-none"><Check className="h-7 w-7" strokeWidth={2.75} aria-hidden="true" /></span>
  </span>;
}
