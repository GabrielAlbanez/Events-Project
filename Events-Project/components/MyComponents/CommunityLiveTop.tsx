"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { HeartHandshake, MessagesSquare, QrCode, UsersRound, type LucideIcon } from "lucide-react";
import type { CommunityRealtimeStatus } from "@/hooks/useCommunityRealtime";
import { liveLabel, liveState, timeAgo, type LiveState } from "@/lib/community/livePage";
import { cn } from "@/lib/utils";

const DOT: Record<LiveState, string> = {
  live: "bg-emerald-500",
  connecting: "bg-amber-500",
  fallback: "bg-amber-500",
  denied: "bg-muted-foreground/60",
  offline: "bg-destructive",
  error: "bg-destructive",
};

/** Status pill used only on the live event page. Only the state is announced; the "há X" counter is not, so screen readers do not repeat it every 10 s. */
export function CommunityLiveStatus({ realtime, error, lastSuccessfulAt }: { realtime: CommunityRealtimeStatus; error: string; lastSuccessfulAt: string | null }) {
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, [lastSuccessfulAt]);
  const state = liveState(online, error, realtime);
  const ago = state === "live" ? timeAgo(lastSuccessfulAt, now) : "";
  return <p className="inline-flex max-w-full min-w-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
    <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT[state])} />
    <span role="status" className={cn("min-w-0 truncate", state === "live" && "font-semibold text-foreground")}>{liveLabel(state)}</span>
    {ago && <span aria-hidden="true" className="shrink-0">· atualizado {ago}</span>}
  </p>;
}

type Shortcut = { href: string; label: string; full: string; icon: LucideIcon; highlight?: boolean };

/** Chat, Conexões, Amigos and (team only) Check-in: same destinations and conditions as the old link row. */
export function CommunityShortcuts({ eventId, team, today }: { eventId: string; team: boolean; today: boolean }) {
  const id = encodeURIComponent(eventId);
  const items: Shortcut[] = [
    { href: `/eventos/${id}/chat`, label: "Chat", full: "Chat dos participantes", icon: MessagesSquare },
    { href: `/eventos/${id}/conexoes`, label: "Conexões", full: "Conexões da festa", icon: HeartHandshake },
    { href: "/salas", label: "Amigos", full: "Combinar com amigos", icon: UsersRound },
    ...(team ? [{ href: `/myEvents/${id}/checkin`, label: "Check-in", full: "Fazer check-in", icon: QrCode, highlight: today }] : []),
  ];
  return <nav aria-label="Atalhos do evento">
    <ul className={cn("grid gap-2 lg:grid-cols-1", items.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
      {items.map(({ href, label, full, icon: Icon, highlight }) => <li key={href} className="min-w-0">
        <Link
          href={href}
          aria-label={highlight ? `${full}, o evento é hoje` : full}
          className={cn(
            "flex min-h-16 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-xs font-semibold shadow-sm lg:min-h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-4 lg:text-sm transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            highlight ? "border-transparent bg-cta text-cta-foreground hover:bg-cta/90" : "border-border bg-card text-foreground hover:bg-muted",
          )}
        >
          <Icon aria-hidden="true" className={cn("size-5 shrink-0", !highlight && "text-brand")} />
          <span className="max-w-full truncate lg:hidden">{label}</span>
          <span className="hidden min-w-0 truncate lg:inline">{full}</span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}

const bar = "block animate-pulse rounded-full bg-muted motion-reduce:animate-none";

/** Placeholder with the shortcuts footprint (row on mobile, list on desktop). */
export function CommunityShortcutsSkeleton() {
  return <div aria-hidden="true" className="grid grid-cols-3 gap-2 lg:grid-cols-1">{[0, 1, 2].map(index => <span key={index} className="block h-16 animate-pulse rounded-2xl bg-muted motion-reduce:animate-none lg:h-12" />)}</div>;
}

/** Same footprint as the loaded page (tab bar, first card), so nothing jumps when data arrives. */
export function CommunityHubSkeleton() {
  return <div role="status" className="space-y-4">
    <span className="sr-only">Carregando a comunidade...</span>
    <div aria-hidden="true" className="flex gap-2 overflow-hidden border-b border-border py-1">{[24, 28, 24, 32].map((width, index) => <span key={index} className={cn(bar, "h-11 shrink-0")} style={{ width: `${width * 4}px` }} />)}</div>
    <div aria-hidden="true" className="space-y-3 rounded-[22px] border border-border bg-card p-4 shadow-sm"><span className={cn(bar, "h-4 w-2/5")} /><span className={cn(bar, "h-3 w-4/5")} /><span className={cn(bar, "h-3 w-3/5")} /></div>
  </div>;
}
