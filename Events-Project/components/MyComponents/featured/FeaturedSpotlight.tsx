"use client";

import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Clock, MapPin, Tag } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Evento } from "@/types";
import { eventInstant } from "@/lib/eventTime";
import { Highlight } from "@/components/ui/highlight";
import { HomeEventImage } from "@/components/MyComponents/home/HomeEventImage";
import { FeaturedBadge } from "@/components/MyComponents/FeaturedBadge";
import { FeaturedRing } from "./FeaturedRing";
import styles from "./featured.module.css";

function dateParts(event: Evento) {
  const date = eventInstant(event.dataInicio, event.startTime, event.timezone);
  if (!date) return null;
  const timeZone = event.timezone || "America/Sao_Paulo";
  return {
    day: new Intl.DateTimeFormat("pt-BR", { day: "2-digit", timeZone }).format(date),
    month: new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone }).format(date).replace(".", ""),
    weekday: new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone }).format(date),
    full: new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone }).format(date),
  };
}

/** "Grátis" or the ticket value; null (hidden) when the event has no price information. */
function priceLabel(event: Evento): string | null {
  if (event.isFree) return "Grátis";
  if (typeof event.priceCents === "number" && Number.isFinite(event.priceCents) && event.priceCents > 0) {
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(event.priceCents / 100);
  }
  return null;
}

function SpotlightCard({ event, index, count }: { event: Evento; index: number; count: number }) {
  const date = dateParts(event);
  const price = priceLabel(event);
  const titleId = useId();
  return <Link href={`/eventos/${encodeURIComponent(event.id)}`} className={`${styles.spotlightCard} ${styles.surface}`} data-spotlight-card aria-labelledby={titleId}>
    <FeaturedRing phase={index * 2.7} />
    <div className={styles.spotlightMedia}>
      <div className={`absolute inset-0 ${styles.zoom}`}><HomeEventImage banner={event.banner} category={event.category} index={index} priority={index === 0} sizes={count === 1 ? "(max-width: 767px) 92vw, 56vw" : "(max-width: 639px) 86vw, (max-width: 1099px) 70vw, 560px"} className={styles.spotlightImage} /></div>
      <span className={styles.spotlightPills}>
        <FeaturedBadge tone="ink" className="px-3 py-1.5 text-xs [&_svg]:size-3.5" />
        {event.category && <span className={styles.spotlightCategory}><Tag size={13} strokeWidth={2.4} aria-hidden="true" /><span className="truncate">{event.category}</span></span>}
      </span>
    </div>
    <div className={styles.spotlightBody}>
      <div className={styles.spotlightHead}>
        {date && <span className={styles.spotlightDate} aria-hidden="true"><strong>{date.day}</strong><span>{date.month}</span></span>}
        <div className="min-w-0 flex-1">
          {/* The link is named by the title plus the sponsored label, so the paid nature is announced first. */}
          <h3 id={titleId} className={styles.spotlightName}><span className="sr-only">Evento em destaque patrocinado: </span>{event.nome}</h3>
          <p className={styles.spotlightMeta}><Clock size={15} aria-hidden="true" /><span>{date ? `${date.full}${date.weekday ? ` • ${date.weekday}` : ""}${event.startTime ? ` • ${event.startTime}` : ""}` : "Data a confirmar"}</span></p>
          <p className={styles.spotlightMeta}><MapPin size={15} aria-hidden="true" /><span>{event.endereco || "Local a confirmar"}</span></p>
        </div>
      </div>
      <div className={styles.spotlightFooter}>
        {price && <span className={styles.spotlightPrice}>{price}</span>}
        <span className={styles.spotlightAction} aria-hidden="true">Ver detalhes <ArrowRight size={16} /></span>
      </div>
    </div>
  </Link>;
}

/**
 * Home spotlight for running paid highlights: large framed cards in a native scroll-snap row,
 * with previous/next buttons, arrow keys (focus moves card by card) and a live "1 de N" counter.
 * Rendered only when there is at least one featured event; every card keeps the sponsored label.
 */
export function FeaturedSpotlight({ events }: { events: Evento[] }) {
  const trackId = useId();
  const track = useRef<HTMLUListElement>(null);
  const count = events.length;
  // Assume the row scrolls until measured, so the controls hold their space from the first paint (no layout shift).
  const [state, setState] = useState({ index: 0, start: true, end: count <= 1 });

  const measure = useCallback(() => {
    const node = track.current;
    if (!node) return;
    const items = Array.from(node.querySelectorAll<HTMLElement>("[data-spotlight-item]"));
    const left = node.scrollLeft;
    let index = 0;
    items.forEach((item, position) => { if (item.offsetLeft - items[0].offsetLeft <= left + 8) index = position; });
    const max = node.scrollWidth - node.clientWidth;
    setState(current => {
      const next = { index, start: left <= 4, end: left >= max - 4 };
      return current.index === next.index && current.start === next.start && current.end === next.end ? current : next;
    });
  }, []);

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    let frame = 0;
    const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    measure();
    node.addEventListener("scroll", onScroll, { passive: true });
    const resize = new ResizeObserver(onScroll);
    resize.observe(node);
    return () => { cancelAnimationFrame(frame); node.removeEventListener("scroll", onScroll); resize.disconnect(); };
  }, [measure, count]);

  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const goTo = (target: number, focus = false) => {
    const node = track.current;
    const items = node ? Array.from(node.querySelectorAll<HTMLElement>("[data-spotlight-item]")) : [];
    const item = items[Math.max(0, Math.min(items.length - 1, target))];
    if (!node || !item) return;
    node.scrollTo({ left: item.offsetLeft - items[0].offsetLeft, behavior: reduced() ? "auto" : "smooth" });
    if (focus) item.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-spotlight-item]"));
    const current = items.findIndex(item => item.contains(document.activeElement));
    event.preventDefault();
    goTo((current < 0 ? state.index : current) + (event.key === "ArrowRight" ? 1 : -1), true);
  };
  const scrollable = !(state.start && state.end);

  if (!count) return null;
  return <section className={styles.spotlight} aria-labelledby={`${trackId}-title`} data-featured-spotlight>
    <div className={styles.spotlightHeader}>
      <div>
        <p className={styles.spotlightEyebrow}>Destaques patrocinados</p>
        <h2 id={`${trackId}-title`} className={styles.spotlightTitle}>Eventos em <Highlight>destaque</Highlight></h2>
        <p className={styles.spotlightLead}>Organizadores destacam estes eventos por alguns dias. Todo destaque pago aparece com o selo “Destaque”.</p>
      </div>
      {count > 1 && <div className={styles.spotlightControls} role="group" aria-label="Navegar entre destaques" data-scrollable={scrollable}>
        <button type="button" onClick={() => goTo(state.index - 1)} disabled={state.start} aria-controls={trackId} aria-label="Destaque anterior"><ChevronLeft size={20} aria-hidden="true" /></button>
        <button type="button" onClick={() => goTo(state.index + 1)} disabled={state.end} aria-controls={trackId} aria-label="Próximo destaque"><ChevronRight size={20} aria-hidden="true" /></button>
      </div>}
    </div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{count > 1 ? `Destaque ${state.index + 1} de ${count}` : ""}</p>
    <ul id={trackId} ref={track} className={styles.spotlightTrack} data-count={count} aria-roledescription="carrossel" aria-label="Eventos em destaque patrocinados" onKeyDown={onKeyDown}>
      {events.map((event, index) => <li key={event.id} className={styles.spotlightItem} data-spotlight-item aria-roledescription="slide" aria-label={`${index + 1} de ${count}`}><SpotlightCard event={event} index={index} count={count} /></li>)}
    </ul>
  </section>;
}
