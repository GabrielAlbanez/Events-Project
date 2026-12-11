"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import type { CommunitySection } from "@/lib/community/liveChanges";
import { cn } from "@/lib/utils";

export type CommunityTab = { id: CommunitySection; label: string; icon: LucideIcon; count: number; countLabel: string; countText: string };

export const communityTabId = (prefix: string, id: CommunitySection) => `${prefix}-tab-${id}`;

/** One-row, horizontally scrollable tab bar that sticks under the site header. Arrows, Home and End move between tabs. */
export function CommunityTabBar({ tabs, selected, onSelect, idPrefix, panelId }: { tabs: CommunityTab[]; selected: CommunitySection; onSelect: (id: CommunitySection) => void; idPrefix: string; panelId: string }) {
  const list = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState(false);
  const widthKey = tabs.map(tab => tab.id + tab.countText).join("|");
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const update = () => setFade(element.scrollLeft + element.clientWidth < element.scrollWidth - 2);
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { element.removeEventListener("scroll", update); observer.disconnect(); };
  }, [widthKey]);
  // Bring the active tab into the visible part of the bar (also when chosen from a shortcut or notice) without scrolling the page.
  useEffect(() => {
    const element = list.current;
    const tab = element?.querySelector<HTMLElement>(`[data-tab="${selected}"]`);
    if (!element || !tab) return;
    const margin = 40;
    const left = tab.offsetLeft - margin, right = tab.offsetLeft + tab.offsetWidth + margin - element.clientWidth;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (element.scrollLeft > left) element.scrollTo({ left: Math.max(0, left), behavior: smooth ? "smooth" : "auto" });
    else if (element.scrollLeft < right) element.scrollTo({ left: right, behavior: smooth ? "smooth" : "auto" });
  }, [selected]);
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(tab => tab.id === selected);
    const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index - 1 + tabs.length) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault();
    onSelect(tabs[next].id);
    list.current?.querySelector<HTMLElement>(`[data-tab="${tabs[next].id}"]`)?.focus();
  }
  return <div className="sticky top-[var(--site-header-height,76px)] z-30 -mx-4 bg-background px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
    <div className="relative border-b border-border">
      <div ref={list} role="tablist" aria-label="Seções da comunidade" onKeyDown={move} className="relative flex gap-1 overflow-x-auto overscroll-x-contain py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(({ id, label, icon: Icon, count, countLabel, countText }) => {
          const active = id === selected;
          return <button
            key={id}
            id={communityTabId(idPrefix, id)}
            data-tab={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={panelId}
            tabIndex={active ? 0 : -1}
            onClick={() => onSelect(id)}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {label}
            {count > 0 && <><span aria-hidden="true" className={cn("inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/10 text-brand")}>{countText}</span><span className="sr-only">, {countLabel}</span></>}
          </button>;
        })}
      </div>
      {fade && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-background to-transparent" />}
    </div>
  </div>;
}
