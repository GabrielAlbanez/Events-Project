"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, type PanInfo } from "framer-motion";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { NotificationDTO } from "@/types/features";
import { isChatNotification, safeNotificationHref } from "@/lib/notifications/catalog";
import { ProfileAvatar } from "./ProfileAvatar";
import { relativeNotificationTime } from "./notifications/NotificationList";
import { glassSurface, NotificationAppMark } from "./notifications/glass";

const DISPLAY_MS = 4000;
const SPRING = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;
/** Swipe up (or sideways) past these distances, or flick fast enough, to dismiss. */
const SWIPE_UP = 44;
const SWIPE_SIDE = 80;
const FLICK = 600;

function NotificationBanner({ item, paused, behind, onDismiss }: { item: NotificationDTO; paused: boolean; behind: boolean; onDismiss: () => void }) {
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const remaining = useRef(DISPLAY_MS);
  const dragged = useRef(false);
  const leaving = useRef(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useEffect(() => {
    if (paused) return;
    const start = performance.now();
    const timer = window.setTimeout(() => dismiss.current(), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - start));
    };
  }, [paused]);

  function onDragEnd(_: PointerEvent | MouseEvent | TouchEvent, { offset, velocity }: PanInfo) {
    const up = offset.y < -SWIPE_UP || (offset.y < -16 && velocity.y < -FLICK);
    const side = Math.abs(offset.x) > SWIPE_SIDE || (Math.abs(offset.x) > 24 && Math.abs(velocity.x) > FLICK);
    if ((!up && !side) || leaving.current) return;
    leaving.current = true;
    if (reduced) { dismiss.current(); return; }
    // Fly out in the swipe direction, then remove (replaces the drag snap-back).
    const flight = up
      ? animate(y, -window.innerHeight * 0.4, { duration: 0.2, ease: "easeIn" })
      : animate(x, Math.sign(offset.x) * window.innerWidth, { duration: 0.2, ease: "easeIn" });
    void flight.then(() => dismiss.current());
  }

  const href = safeNotificationHref(item.href);
  const time = relativeNotificationTime(item.createdAt).toLocaleLowerCase("pt-BR");

  return (
    <motion.div
      className={`group pointer-events-auto relative touch-none select-none rounded-[22px] ${glassSurface}`}
      style={{ x, y }}
      drag={!behind}
      dragDirectionLock
      dragConstraints={{ top: 0, bottom: 0, left: 0, right: 0 }}
      dragElastic={{ top: 0.9, bottom: 0.06, left: 0.7, right: 0.7 }}
      dragMomentum={false}
      onDragStart={() => { dragged.current = true; }}
      onDragEnd={onDragEnd}
      onPointerDown={() => { dragged.current = false; }}
    >
      <Link
        href={href}
        draggable={false}
        tabIndex={behind ? -1 : undefined}
        onClick={event => {
          if (event.detail && dragged.current) {
            event.preventDefault();
            return;
          }
          onDismiss();
        }}
        className="block rounded-[22px] px-3.5 pb-3 pt-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        <span className="flex items-center gap-1.5 pr-9">
          <NotificationAppMark className="size-[18px]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">EventMap</span>
          <time dateTime={item.createdAt} className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">{time}</time>
        </span>
        <span className="mt-1.5 flex items-start gap-3">
          <span className="min-w-0 flex-1" role="alert">
            <span className="block truncate text-[15px] font-semibold leading-5">{item.title}</span>
            <span className="mt-0.5 line-clamp-2 break-words text-sm leading-5 text-foreground/75">{item.message}</span>
          </span>
          {isChatNotification(item) ? (
            <ProfileAvatar src={item.image} name={item.title} size={40} decorative className="size-10 shrink-0 rounded-full object-cover" fallbackClassName="bg-cta text-xs font-bold leading-none text-cta-foreground" />
          ) : null}
        </span>
      </Link>
      <button
        type="button"
        aria-label="Dispensar notificação"
        tabIndex={behind ? -1 : undefined}
        className="absolute right-0.5 top-0 grid size-11 place-items-center rounded-full text-muted-foreground transition-opacity hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-primary motion-reduce:transition-none [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:focus-visible:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
        onClick={onDismiss}
      >
        <span className="grid size-6 place-items-center rounded-full bg-foreground/[0.07]">
          <X className="size-3.5" aria-hidden="true" />
        </span>
      </button>
    </motion.div>
  );
}

/**
 * In-app banners. Several arrivals collapse into a stack (newest in front, older ones peeking
 * behind with a "+N" hint); tapping the stack or the hint expands it.
 */
export function NotificationBanners({ items, onDismiss }: { items: NotificationDTO[]; onDismiss: (id: string) => void }) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || pressed || focused;
  const stack = items.slice().reverse();
  const hidden = stack.length - 1;

  // Portal to <body>: rendered inside the sticky header (z-index 40), the banners could not rise above other page layers.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (stack.length < 2) setExpanded(false); }, [stack.length]);

  useEffect(() => {
    if (!pressed) return;
    const release = () => setPressed(false);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [pressed]);

  if (!mounted) return null;
  return createPortal(
    <section
      aria-label="Notificações recentes"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-[110] mx-auto flex max-w-[400px] flex-col items-center"
    >
      <div
        className={`grid w-full ${expanded ? "gap-2" : ""}`}
        onPointerEnter={event => { if (event.pointerType === "mouse") setHovered(true); }}
        onPointerLeave={() => setHovered(false)}
        onPointerDown={() => setPressed(true)}
        onFocus={() => setFocused(true)}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      >
        <AnimatePresence initial={false}>
          {stack.map((item, index) => {
            const behind = !expanded && index > 0;
            const depth = expanded ? 0 : Math.min(index, 2);
            return (
              <motion.div
                key={item.id}
                aria-hidden={behind || undefined}
                className="relative w-full"
                style={{ gridArea: expanded ? undefined : "1 / 1", zIndex: stack.length - index, originY: 1 }}
                layout={reduced ? false : "position"}
                initial={reduced ? false : { opacity: 0, y: -72, scale: 0.96 }}
                animate={{ opacity: !expanded && index > 2 ? 0 : 1, y: depth * 11, scale: 1 - depth * 0.05 }}
                exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -28, scale: 0.96, transition: { duration: 0.18 } }}
                transition={reduced ? { duration: 0 } : SPRING}
              >
                <NotificationBanner item={item} paused={paused} behind={behind} onDismiss={() => onDismiss(item.id)} />
                {behind && <div className="pointer-events-auto absolute inset-0 cursor-pointer rounded-[22px]" onClick={() => setExpanded(true)} />}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "Recolher notificações" : `Mostrar mais ${hidden} ${hidden === 1 ? "notificação" : "notificações"}`}
          onClick={() => setExpanded(value => !value)}
          className={`pointer-events-auto mt-2 inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-xs font-semibold ${glassSurface} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${expanded ? "" : "translate-y-4"}`}
        >
          {expanded ? <><ChevronUp className="size-3.5" aria-hidden="true" />Mostrar menos</> : <>+{hidden}<ChevronDown className="size-3.5" aria-hidden="true" /></>}
        </button>
      )}
    </section>,
    document.body,
  );
}
