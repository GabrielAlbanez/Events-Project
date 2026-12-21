"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { Check, QrCode } from "lucide-react";
import type { FooterAction, FooterView } from "@/lib/eventFooter";

type EventFooterBarProps = {
  view: FooterView;
  eventId: string;
  ticketUrl?: string;
  /** Set for visitors: joining starts at the sign-in page. */
  loginHref: string | null;
  joining: boolean;
  onJoin: () => void;
  onExternal: () => void;
  /** One line about who sees the registration data; shown only next to a button that registers. */
  privacy: ReactNode;
};

const base = "em-motion-press inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2 text-center text-[15px] font-bold leading-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-wait disabled:opacity-60 max-[379px]:px-4 max-[379px]:text-sm";
const look: Record<FooterAction["style"], string> = {
  primary: `${base} bg-cta text-cta-foreground hover:brightness-105`,
  outline: `${base} border border-foreground/25 text-foreground hover:bg-muted`,
};
const small = "relative inline-flex min-h-6 before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-[''] items-center text-xs font-semibold leading-4 text-foreground underline decoration-foreground/40 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground";

/** Fixed bar of the event page, below 1280px (wider screens keep the actions panel in view). What it shows comes from lib/eventFooter. */
export function EventFooterBar({ view, eventId, ticketUrl, loginHref, joining, onJoin, onExternal, privacy }: EventFooterBarProps) {
  useEffect(() => {
    // The site footer reads this variable to stay clear of the bar (see ClientProviders).
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--event-cta-space", "8rem");
    return () => { rootStyle.removeProperty("--event-cta-space"); };
  }, []);
  const target = ({ kind, label, qr }: Pick<FooterAction, "kind" | "label" | "qr">, className: string) => {
    const content = <>{qr && <QrCode aria-hidden="true" className="h-5 w-5 shrink-0" />}{label}</>;
    switch (kind) {
      case "ticket": return <a href="#ticket-title" className={className}>{content}</a>;
      case "registration": return <a href="#registration-title" className={className}>{content}</a>;
      case "wallet": return <Link href="/ingressos" className={className}>{content}</Link>;
      case "feedback": return <Link href={`/eventos/${encodeURIComponent(eventId)}/comunidade`} className={className}>{content}<span className="sr-only"> este evento</span></Link>;
      case "external": return <a href={ticketUrl} target="_blank" rel="noopener noreferrer" onClick={onExternal} className={className}>{content}<span className="sr-only"> (abre em nova aba)</span></a>;
      case "join": return loginHref ? <Link href={loginHref} className={className}>{content}</Link> : <button type="button" disabled={joining} onClick={onJoin} className={className}>{joining ? "Enviando..." : content}</button>;
    }
  };
  return <div role="region" aria-label="Ação rápida do evento" data-event-footer className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md sm:px-6 xl:hidden">
    <div className="mx-auto flex min-h-12 max-w-6xl items-center justify-between gap-3">
      <div className="min-w-0">
        <p className={`flex items-center gap-1.5 font-bold tabular-nums ${view.title.length > 14 ? "text-[15px] leading-5" : "text-[17px] leading-6"}`}>{view.going && <Check aria-hidden="true" strokeWidth={3} className="h-5 w-5 shrink-0 text-[color:var(--em-highlight-ink)]" />}<span className="min-w-0 break-words">{view.title}</span></p>
        {view.note && !view.link && <p className="text-xs leading-4 text-muted-foreground">{view.note}</p>}
        {view.link && target(view.link, small)}
      </div>
      {view.action && target(view.action, look[view.action.style])}
    </div>
    {view.action?.kind === "join" && <p data-sticky-privacy className="mx-auto mt-1 max-w-6xl truncate text-xs leading-4 text-muted-foreground">{privacy}</p>}
  </div>;
}
