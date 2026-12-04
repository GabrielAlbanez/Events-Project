"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import Link from "next/link";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "framer-motion";
import { Check, CheckCheck, Maximize2, Minimize2, X } from "lucide-react";
import type { NotificationDTO } from "@/types/features";
import { safeNotificationHref } from "@/lib/notifications/catalog";
import { usePartyInbox } from "@/hooks/usePartyInbox";
import { DialogClose, DialogDescription, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { NotificationEmpty, NotificationIcon, NotificationSkeleton, relativeNotificationTime } from "./NotificationList";
import { ConversationsPanel } from "./ConversationsPanel";
import { glassSurface } from "./glass";

export type NotificationCenterProps = {
  count: number;
  items: NotificationDTO[];
  loading: boolean;
  error: string;
  busy: boolean;
  onClose: () => void;
  onRetry: () => void;
  onRead: (id: string | null) => void;
  /** Tab shown when the center opens (the header conversations icon opens "conversations"). */
  initialTab?: CenterTab;
  /** Element that gets focus back on close when the center was not opened by the bell (Radix would focus the bell). */
  returnFocus?: RefObject<HTMLElement | null>;
};

export type CenterTab = "notifications" | "conversations";
type Tab = CenterTab;

/** Window event asking the bell to open the center: detail = { tab, opener }. Cancelled by the listener when handled. */
export const OPEN_CENTER_EVENT = "eventmap-open-center";
export type OpenCenterDetail = { tab: CenterTab; opener: HTMLElement | null };

const FULLSCREEN_KEY = "eventmap:notification-center:fullscreen";
const SPRING = { type: "spring", stiffness: 500, damping: 38 } as const;
const roundButton = "grid size-11 shrink-0 place-items-center rounded-full text-foreground/80 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary";
const roundButtonFace = "grid place-items-center rounded-full bg-primary/[0.09] text-brand transition-colors group-hover:bg-primary/[0.16] motion-reduce:transition-none dark:bg-primary/[0.18] dark:group-hover:bg-primary/[0.28]";

function badgeText(value: number) {
  return value > 99 ? "99+" : String(value);
}

/** "Hoje" for today, "Anteriores" for everything else (grouped list). */
function groupByDay(items: NotificationDTO[], now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const groups = [{ label: "Hoje", items: [] as NotificationDTO[] }, { label: "Anteriores", items: [] as NotificationDTO[] }];
  for (const item of items) {
    const time = Date.parse(item.createdAt);
    groups[Number.isFinite(time) && time >= today ? 0 : 1].items.push(item);
  }
  return groups.filter(group => group.items.length);
}

function GroupedNotifications({ items, busy, onRead, onNavigate }: { items: NotificationDTO[]; busy: boolean; onRead: (id: string) => void; onNavigate: () => void }) {
  const baseId = useId();
  return (
    <div className="space-y-5">
      {groupByDay(items).map((group, index) => (
        <section key={group.label} aria-labelledby={`${baseId}-${index}`}>
          <h3 id={`${baseId}-${index}`} className="px-2 pb-2 text-[15px] font-bold tracking-[-0.01em]">{group.label}</h3>
          <ol className="divide-y divide-primary/10 overflow-hidden rounded-[20px] bg-primary/[0.05] ring-1 ring-primary/10 dark:bg-primary/[0.1] dark:ring-primary/15">
            {group.items.map(item => (
              <li key={item.id} className="relative flex items-start gap-3 py-3 pl-4 pr-1 transition-colors hover:bg-primary/[0.06] motion-reduce:transition-none">
                {!item.readAt && <span className="absolute left-1.5 top-[26px] size-2 rounded-full bg-primary dark:bg-cta"><span className="sr-only">Não lida</span></span>}
                <NotificationIcon item={item} />
                <div className="min-w-0 flex-1 pr-1">
                  <div className="flex items-baseline gap-2">
                    <Link
                      href={safeNotificationHref(item.href)}
                      onClick={() => { if (!item.readAt) onRead(item.id); onNavigate(); }}
                      className={`min-w-0 flex-1 break-words text-sm leading-5 outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary ${item.readAt ? "font-semibold" : "font-bold"}`}
                    >
                      {item.title}
                    </Link>
                    <time dateTime={item.createdAt} className="shrink-0 text-xs tabular-nums text-muted-foreground">{relativeNotificationTime(item.createdAt)}</time>
                  </div>
                  <p className="mt-0.5 line-clamp-2 break-words text-sm leading-5 text-muted-foreground">{item.message}</p>
                </div>
                {!item.readAt && (
                  <button type="button" disabled={busy} onClick={() => onRead(item.id)} className={`group relative z-10 -my-1 ${roundButton} disabled:opacity-50`}>
                    <span className={`${roundButtonFace} size-8`}><Check className="size-4" aria-hidden="true" /></span>
                    <span className="sr-only">Marcar como lida: {item.title}</span>
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/** Lives inside Dialog.Content, so the conversation hook only runs while the center is open. */
function CenterBody({ count, items, loading, error, busy, onClose, onRetry, onRead, initialTab, fullscreen, onToggleFullscreen }: NotificationCenterProps & { fullscreen: boolean; onToggleFullscreen: () => void }) {
  const reduced = useReducedMotion();
  const id = useId();
  const [tab, setTab] = useState<Tab>(initialTab ?? "notifications");
  const inbox = usePartyInbox();
  const tabs: { key: Tab; label: string; badge: number; unit: [string, string] }[] = [
    { key: "notifications", label: "Notificações", badge: count, unit: ["não lida", "não lidas"] },
    { key: "conversations", label: "Conversas", badge: inbox.loading ? 0 : inbox.unreadTotal, unit: ["mensagem não lida", "mensagens não lidas"] },
  ];
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ notifications: null, conversations: null });

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const next: Tab = event.key === "Home" ? "notifications" : event.key === "End" ? "conversations" : tab === "notifications" ? "conversations" : "notifications";
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  return (
    <>
      <header className="shrink-0 px-4 pb-3 pt-4 sm:px-5">
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1 pl-1 pt-1">
            <DialogTitle className="text-[22px] font-bold leading-7 tracking-[-0.03em]">Central</DialogTitle>
            <DialogDescription className="mt-0.5 text-xs leading-5 text-muted-foreground">Notificações e conversas em um só lugar.</DialogDescription>
          </div>
          <button type="button" aria-pressed={fullscreen} aria-label={fullscreen ? "Sair da tela cheia" : "Abrir em tela cheia"} title={fullscreen ? "Sair da tela cheia" : "Abrir em tela cheia"} onClick={onToggleFullscreen} className={`group ${roundButton}`}>
            <span className={`${roundButtonFace} size-9`}>{fullscreen ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}</span>
          </button>
          <DialogClose asChild>
            <button type="button" aria-label="Fechar central de notificações" className={`group ${roundButton}`}>
              <span className={`${roundButtonFace} size-9`}><X className="size-[18px]" aria-hidden="true" /></span>
            </button>
          </DialogClose>
        </div>
        <div role="tablist" aria-label="Seções da central" className="mx-auto mt-3 grid w-full max-w-2xl grid-cols-2 rounded-full bg-primary/[0.08] p-1 ring-1 ring-primary/10 dark:bg-primary/[0.14] dark:ring-primary/20">
          {tabs.map(item => {
            const selected = tab === item.key;
            return (
              <button
                key={item.key}
                ref={node => { tabRefs.current[item.key] = node; }}
                type="button"
                role="tab"
                id={`${id}-tab-${item.key}`}
                aria-selected={selected}
                aria-controls={`${id}-panel-${item.key}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(item.key)}
                onKeyDown={onTabKeyDown}
                className={`relative min-h-11 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary motion-reduce:transition-none ${selected ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {selected && <motion.span layoutId={`${id}-segment`} aria-hidden="true" className="absolute inset-0 rounded-full bg-primary shadow-[0_6px_18px_-6px_hsl(var(--primary)/0.7)]" transition={reduced ? { duration: 0 } : SPRING} />}
                <span className="relative inline-flex items-center justify-center gap-1.5">
                  {item.label}
                  {item.badge > 0 && <span aria-hidden="true" className={`min-w-[18px] rounded-full px-1.5 text-center text-[11px] font-bold leading-[18px] tabular-nums ${selected ? "bg-cta text-cta-foreground" : "bg-primary text-primary-foreground"}`}>{badgeText(item.badge)}</span>}
                  {item.badge > 0 && <span className="sr-only">, {item.badge} {item.badge === 1 ? item.unit[0] : item.unit[1]}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 sm:px-4">
        <div className="mx-auto w-full max-w-2xl">
          {tab === "notifications" ? (
            <div role="tabpanel" id={`${id}-panel-notifications`} aria-labelledby={`${id}-tab-notifications`} aria-busy={loading} className="em-center-tab">
              <div className="flex min-h-11 items-center justify-between gap-2 pb-1 pl-2">
                <p className="text-xs text-muted-foreground" aria-hidden="true">{count > 0 ? `${count} ${count === 1 ? "não lida" : "não lidas"}` : "Tudo em dia"}</p>
                <Button variant="ghost" className="min-h-11 gap-2 rounded-full text-xs font-semibold text-brand" disabled={busy || count === 0} onClick={() => onRead(null)}><CheckCheck className="size-4" aria-hidden="true" />Marcar todas como lidas</Button>
              </div>
              {error && (
                <div role="alert" className="mb-3 rounded-2xl border border-destructive/30 p-3 text-sm">
                  <p>{error}</p>
                  <Button variant="ghost" className="mt-1 min-h-11" onClick={onRetry}>Tentar novamente</Button>
                </div>
              )}
              {loading ? <NotificationSkeleton compact /> : items.length ? <GroupedNotifications items={items} busy={busy} onRead={id => onRead(id)} onNavigate={onClose} /> : <NotificationEmpty />}
            </div>
          ) : (
            <div role="tabpanel" id={`${id}-panel-conversations`} aria-labelledby={`${id}-tab-conversations`} className="em-center-tab pt-2">
              <ConversationsPanel inbox={inbox} onNavigate={onClose} />
            </div>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-primary/10 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-4">
        <Link
          href={tab === "notifications" ? "/notificacoes" : "/conversas"}
          onClick={onClose}
          className="mx-auto flex min-h-11 w-full max-w-2xl items-center justify-center rounded-full bg-cta text-sm font-semibold text-cta-foreground shadow-[0_8px_20px_-10px_hsl(var(--cta)/0.9)] transition-colors hover:bg-cta/90 motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          {tab === "notifications" ? "Ver todas as notificações" : "Ver todas as conversas"}
        </Link>
      </footer>
    </>
  );
}

/**
 * Centered, frosted notification center with "Notificações" and "Conversas" segments and a
 * fullscreen toggle. Must be rendered inside the bell's Radix <Dialog> (focus trap, Esc, aria).
 */
export function NotificationCenter(props: NotificationCenterProps) {
  const reduced = useReducedMotion();
  const content = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const previous = useRef(fullscreen);

  useEffect(() => {
    try { setFullscreen(window.sessionStorage.getItem(FULLSCREEN_KEY) === "1"); } catch { /* storage unavailable: keep the default size */ }
  }, []);

  useEffect(() => {
    if (previous.current === fullscreen) return;
    previous.current = fullscreen;
    // A short transform/opacity settle instead of animating the size itself.
    if (!reduced) content.current?.animate?.([{ opacity: 0.85, transform: "scale(0.985)" }, { opacity: 1, transform: "scale(1)" }], { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  }, [fullscreen, reduced]);

  function toggleFullscreen() {
    setFullscreen(value => {
      try { window.sessionStorage.setItem(FULLSCREEN_KEY, value ? "0" : "1"); } catch { /* not persisted */ }
      return !value;
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key) || (event.target as HTMLElement).tagName === "INPUT") return;
    const targets = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not([disabled]):not([tabindex="-1"])'));
    const index = targets.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? targets.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + targets.length) % targets.length;
    event.preventDefault();
    targets[next]?.focus();
  }

  return (
    <DialogPortal>
      <DialogPrimitive.Overlay className="em-center-backdrop fixed inset-0 z-[100] bg-black/40 supports-[backdrop-filter]:bg-black/25 supports-[backdrop-filter]:backdrop-blur-[6px]" />
      <div className={`pointer-events-none fixed inset-0 z-[101] flex items-center justify-center ${fullscreen ? "p-0 sm:p-4" : "p-3 sm:p-6"}`}>
        <DialogPrimitive.Content
          ref={content}
          onKeyDown={onKeyDown}
          onCloseAutoFocus={event => { const target = props.returnFocus?.current; if (target?.isConnected) { event.preventDefault(); target.focus(); } }}
          data-fullscreen={fullscreen ? "" : undefined}
          className={`em-center-panel pointer-events-auto relative flex w-full flex-col overflow-hidden outline-none ${glassSurface} ${fullscreen ? "h-full max-w-none rounded-none border-0 sm:rounded-[28px] sm:border" : "h-[min(86dvh,700px)] max-w-[560px] rounded-[28px] sm:h-[min(80dvh,700px)]"}`}
        >
          <CenterBody {...props} fullscreen={fullscreen} onToggleFullscreen={toggleFullscreen} />
        </DialogPrimitive.Content>
      </div>
    </DialogPortal>
  );
}
