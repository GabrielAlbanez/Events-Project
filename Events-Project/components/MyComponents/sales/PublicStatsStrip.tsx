"use client";

import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CalendarCheck, MapPinned, QrCode, UserCheck, UsersRound } from "lucide-react";
import { useMotionAllowed } from "@/components/MyComponents/landing/useLandingMotion";
import { PUBLIC_STAT_MIN } from "@/lib/growth/marketing";
import { cn } from "@/lib/utils";
import { formatCount, type PublicStatItem, type PublicStatKey } from "./salesData";
import { useInViewport } from "./useInViewport";

const ICONS: Record<PublicStatKey, LucideIcon> = {
  publishedEvents: MapPinned, eventsHosted: CalendarCheck, registrations: UserCheck, checkIns: QrCode, organizers: UsersRound,
};

/** Counts up once when it scrolls into view; the final (real) value is what renders on the server and under reduced motion. */
function CountUp({ value, run }: { value: number; run: boolean }) {
  const [shown, setShown] = useState(value);
  const started = useRef(false);
  useEffect(() => {
    if (!run || started.current) return;
    started.current = true;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1100);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [run, value]);
  return <>{formatCount(shown)}</>;
}

/**
 * Real platform totals. Renders nothing without data; counters below PUBLIC_STAT_MIN never reach this
 * component (visiblePublicStats), and are filtered again here as a guard.
 */
export function PublicStatsStrip({ items, variant = "light", className }: { items: PublicStatItem[]; variant?: "light" | "dark"; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInViewport(ref, "0px 0px -15% 0px");
  const motion = useMotionAllowed();
  const shown = items.filter((item) => item.value >= PUBLIC_STAT_MIN);
  if (shown.length === 0) return null;
  const dark = variant === "dark";

  return (
    <div ref={ref} className={className}>
      <ul aria-label="Números reais do EventMap" className={cn("grid grid-cols-2 overflow-hidden rounded-[22px] border sm:flex sm:flex-wrap", dark ? "border-white/15 bg-white/5" : "bg-card shadow-[var(--em-shadow-card)]")}>
        {shown.map(({ key, value, label }) => {
          const Icon = ICONS[key];
          return (
            <li key={key} className={cn("flex min-w-0 flex-1 items-center gap-3 border-b border-r p-4 sm:min-w-[180px] sm:p-5", dark ? "border-white/10" : "border-border")}>
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", dark ? "bg-cta/15 text-cta" : "bg-primary/10 text-brand")}><Icon className="size-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block font-mono text-2xl font-bold tabular-nums tracking-tight">{motion ? <CountUp value={value} run={visible} /> : formatCount(value)}</span>
                <span className={cn("block text-sm leading-5", dark ? "text-white/70" : "text-muted-foreground")}>{label}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className={cn("mt-2 text-xs", dark ? "text-white/60" : "text-muted-foreground")}>Números reais da plataforma, atualizados a cada 10 minutos.</p>
    </div>
  );
}
