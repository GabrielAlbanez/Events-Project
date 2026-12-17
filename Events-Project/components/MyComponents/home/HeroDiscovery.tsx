"use client";

import Link from "next/link";
import { ArrowRight, Calendar, CalendarDays, ChevronLeft, ChevronRight, Drama, Gamepad2, Globe, LayoutGrid, MapPin, Moon, Music, PartyPopper, Plus, Search, Sparkles, Tag, Ticket, Users, Utensils } from "lucide-react";
import { AnimatePresence, LazyMotion, m, type PanInfo, type Variants } from "framer-motion";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type MouseEvent } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Evento } from "@/types";
import type { DiscoveryPeriod } from "@/lib/discoveryPeriod";
import { eventInstant } from "@/lib/eventTime";
import { countUpValue, isHomeIntroPlaying } from "@/lib/homeIntro";
import { loadLayoutFeatures } from "@/components/animations/config";
import { HomeEventImage } from "./HomeEventImage";
import { FeaturedBadge, FeaturedRing } from "@/components/MyComponents/FeaturedBadge";
import type { SelectedPlace } from "@/components/MyComponents/PlaceAutocomplete";
import { catalogOptions } from "@/lib/eventCity";
import { agendaCityFor, type AgendaSuggestion } from "@/lib/locationSuggestions";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { LocationSuggest } from "./LocationSuggest";
import styles from "./HeroDiscovery.module.css";

/** A Google place picked in the hero (map already enabled): the home sorts events from it, like "Sua localização". */
export type HeroSearchOrigin = { lat: number; lng: number; label: string };
/** `city`: agenda city of a picked neighborhood/street ("Centro" alone would match every city's Centro). */
export type HeroSearchValues = { location: string; period: DiscoveryPeriod; category: string; origin?: HeroSearchOrigin; city?: string };

export function HeroSearch({ events, period, searchValue, categoryValue, onSearch }: { events: Evento[]; period: DiscoveryPeriod; searchValue: string; categoryValue: string; onSearch: (values: HeroSearchValues) => void }) {
  const fieldId = useId();
  const [location, setLocation] = useState(searchValue);
  const [selectedPeriod, setSelectedPeriod] = useState<DiscoveryPeriod>(period);
  const [category, setCategory] = useState(categoryValue);
  /** Text of the last picked suggestion (a submit of exactly that text is not "free text"). */
  const pickedRef = useRef<string | null>(null);
  /** Last Google pick: a later submit of its label repeats the same search instead of matching the long address. */
  const googlePickRef = useRef<{ label: string; location: string; origin: HeroSearchOrigin } | null>(null);
  /** Search text the parent will echo back after a Google pick: the field keeps showing the place label instead. */
  const echoRef = useRef<string | null>(null);
  useEffect(() => setSelectedPeriod(period), [period]);
  useEffect(() => {
    const echo = echoRef.current;
    echoRef.current = null;
    if (echo !== null && echo === searchValue) return;
    setLocation(searchValue);
  }, [searchValue]);
  useEffect(() => setCategory(categoryValue), [categoryValue]);
  const categories = useMemo(() => Array.from(new Set([...events.map(event => event.category), categoryValue].filter((value): value is string => typeof value === "string" && Boolean(value.trim())))).sort((a, b) => a.localeCompare(b, "pt-BR")), [events, categoryValue]);
  const cities = useMemo(() => catalogOptions(events).cities, [events]);
  const pickAgenda = (suggestion: AgendaSuggestion) => {
    pickedRef.current = suggestion.query.trim();
    googlePickRef.current = null;
    setLocation(suggestion.query);
    onSearch({ location: suggestion.query, period: selectedPeriod, category, ...(suggestion.kind === "place" && suggestion.detail ? { city: suggestion.detail } : {}) });
    trackMarketing("location_suggest_pick_local");
  };
  const pickPlace = (place: SelectedPlace, label: string) => {
    const text = label.slice(0, 100);
    const city = agendaCityFor(place.address, cities) ?? "";
    const origin: HeroSearchOrigin = { lat: place.lat, lng: place.lng, label: text };
    pickedRef.current = text.trim();
    googlePickRef.current = { label: text.trim(), location: city, origin };
    // Only a real change is echoed back by the parent; an unchanged value would leave a stale skip behind.
    echoRef.current = city !== searchValue ? city : null;
    setLocation(text);
    onSearch({ location: city, period: selectedPeriod, category, origin });
    trackMarketing("location_suggest_pick_google");
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = location.trim().slice(0, 100);
    const googlePick = googlePickRef.current;
    if (googlePick && text === googlePick.label) {
      onSearch({ location: googlePick.location, period: selectedPeriod, category, origin: googlePick.origin });
      return;
    }
    if (text && text !== pickedRef.current) trackMarketing("location_search_free_text");
    onSearch({ location: text, period: selectedPeriod, category });
  };
  return <form className={styles.search} onSubmit={submit} aria-label="Buscar eventos">
    <LocationSuggest id={`${fieldId}-location`} value={location} events={events} onValueChange={setLocation} onPickAgenda={pickAgenda} onPickPlace={pickPlace} />
    <div className={styles.field}><label htmlFor={`${fieldId}-period`} className={styles.fieldLabel}><Calendar size={16} aria-hidden="true" />Quando</label><Select value={selectedPeriod} onValueChange={value => setSelectedPeriod(value as DiscoveryPeriod)}><SelectTrigger id={`${fieldId}-period`} className={styles.selectTrigger}><SelectValue /></SelectTrigger><SelectContent className={styles.selectContent}><SelectItem className={styles.selectItem} value="todos">Qualquer data</SelectItem><SelectItem className={styles.selectItem} value="hoje">Hoje</SelectItem><SelectItem className={styles.selectItem} value="fim-de-semana">Fim de semana</SelectItem><SelectItem className={styles.selectItem} value="mes">Este mês</SelectItem></SelectContent></Select></div>
    <div className={styles.field}><label htmlFor={`${fieldId}-category`} className={styles.fieldLabel}><LayoutGrid size={16} aria-hidden="true" />Categoria</label><Select value={category ? `category:${category}` : "all"} onValueChange={value => setCategory(value === "all" ? "" : value.slice("category:".length))}><SelectTrigger id={`${fieldId}-category`} className={styles.selectTrigger}><SelectValue /></SelectTrigger><SelectContent className={styles.selectContent}><SelectItem className={styles.selectItem} value="all">Todas</SelectItem>{categories.map(value => <SelectItem className={styles.selectItem} key={value} value={`category:${value}`}>{value.trim()}</SelectItem>)}</SelectContent></Select></div>
    <button type="submit" className={styles.searchButton}><Search size={20} aria-hidden="true" />Buscar eventos</button>
  </form>;
}

function normalized(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLocaleLowerCase("pt-BR");
}

const CATEGORY_ICONS: [RegExp, typeof Music][] = [
  [/music|show|festival|jazz|samba|rock|pagode|sertanejo|balada|\bdj\b|concert/, Music],
  [/network|negocio|empreend|carreira|tecnolog|palestra|workshop|confer|meetup|startup|educa|curso/, Users],
  [/cultur|teatro|arte|comedia|circo|danca|cinema|exposi|museu|literat|stand/, Drama],
  [/gastro|comida|culinar|food|bebida|vinho|cerveja|cafe|restaurante/, Utensils],
  [/game|jogo|esport|geek|anime|nerd/, Gamepad2],
];

function categoryIcon(category: string): typeof Music {
  const key = normalized(category);
  return CATEGORY_ICONS.find(([pattern]) => pattern.test(key))?.[1] ?? Tag;
}

const MAX_CATEGORY_CHIPS = 5;

/**
 * Categories present in the loaded agenda (most frequent first); a chip runs the quick search with that category.
 * `onSeason` (Réveillon season) adds a first "Réveillon" chip: parties are found by title and date, not by a category field.
 */
export function HeroCategories({ events, loading, onSelect, onExplore, onSeason }: { events: Evento[]; loading: boolean; onSelect: (category: string) => void; onExplore: (event: MouseEvent<HTMLAnchorElement>) => void; onSeason?: () => void }) {
  const headingId = useId();
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of events) {
      const name = typeof event.category === "string" ? event.category.trim() : "";
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([name]) => name);
  }, [events]);
  if (!loading && categories.length === 0 && !onSeason) return null;
  return <nav className={styles.explore} aria-labelledby={headingId}>
    <div className={styles.exploreHead}>
      <h2 id={headingId}><Sparkles size={20} aria-hidden="true" />Explore por categoria</h2>
      <a href="#home-discovery" onClick={onExplore} className={styles.exploreAll}>Ver todas <ArrowRight size={16} aria-hidden="true" /></a>
    </div>
    {loading ? <div className={styles.chips} aria-hidden="true">{[0, 1, 2, 3, 4].map(item => <span key={item} className={styles.chipSkeleton} />)}</div> : <ul className={styles.chips}>
      {onSeason && <li><button type="button" className={styles.categoryChip} onClick={onSeason}><PartyPopper size={18} aria-hidden="true" />Réveillon</button></li>}
      {categories.slice(0, MAX_CATEGORY_CHIPS).map(category => {
        const Icon = categoryIcon(category);
        return <li key={category}><button type="button" className={styles.categoryChip} onClick={() => onSelect(category)}><Icon size={18} aria-hidden="true" />{category}</button></li>;
      })}
      <li><a href="#home-discovery" onClick={onExplore} className={styles.categoryChip} aria-label="Mais categorias no mapa"><Plus size={17} aria-hidden="true" />Mais</a></li>
    </ul>}
  </nav>;
}

const WEEK_MS = 7 * 86_400_000;
const COUNT_UP_MS = 700;
/** The stats band appears 1 s into the intro (LuxuryHome.module.css); earlier data waits at zero until then. */
const STATS_INTRO_START_MS = 1000;
const subscribeNever = () => () => {};
const formatFigure = (value: number) => new Intl.NumberFormat("pt-BR").format(value);

/**
 * Figure that counts up during the home intro. It counts only when it mounts on the client after hydration
 * (the data arrived later), while <html data-home-intro="play"> is present and reduced motion is off;
 * the server render, hydration and every other case show the final value directly.
 */
function StatFigure({ value }: { value: number }) {
  const mountedOnClient = useSyncExternalStore(subscribeNever, () => true, () => false);
  const [counting] = useState(() => mountedOnClient && isHomeIntroPlaying() && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [elapsed, setElapsed] = useState(counting ? 0 : COUNT_UP_MS);
  useEffect(() => {
    if (!counting) return;
    let frame = 0;
    let start: number | undefined;
    const tick = (now: number) => {
      start ??= Math.max(now, STATS_INTRO_START_MS);
      const next = Math.max(0, Math.min(COUNT_UP_MS, now - start));
      setElapsed(next);
      if (next < COUNT_UP_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [counting]);
  if (!counting) return <strong>{formatFigure(value)}</strong>;
  // Assistive technology reads the final figure once; the changing digits are decorative.
  return <strong><span className="sr-only">{formatFigure(value)}</span><span aria-hidden="true">{formatFigure(countUpValue(value, elapsed, COUNT_UP_MS))}</span></strong>;
}

/** Real figures from the published agenda already loaded by the home; empty values are hidden instead of showing zero. */
/** `season`: in the Réveillon season the categories cell becomes "N festas de Réveillon · a partir de R$ X" (server data). */
export function HeroStats({ events, loading, loadError, season }: { events: Evento[]; loading: boolean; loadError: boolean; season?: { count: number; priceLabel: string | null } }) {
  const figures = useMemo(() => {
    const limit = Date.now() + WEEK_MS;
    return {
      events: events.length,
      week: events.filter(event => { const start = eventInstant(event.dataInicio, event.startTime, event.timezone); return Boolean(start && start.getTime() <= limit); }).length,
      categories: new Set(events.map(event => (typeof event.category === "string" ? event.category.trim() : "")).filter(Boolean)).size,
    };
  }, [events]);
  const cells = [
    { key: "events", Icon: Ticket, value: figures.events, label: figures.events === 1 ? "evento disponível" : "eventos disponíveis" },
    { key: "week", Icon: CalendarDays, value: figures.week, label: figures.week === 1 ? "acontece nos próximos 7 dias" : "acontecem nos próximos 7 dias" },
    season
      ? { key: "reveillon", Icon: PartyPopper, value: season.count, label: `${season.count === 1 ? "festa" : "festas"} de Réveillon${season.priceLabel ? ` · ${season.priceLabel}` : ""}` }
      : { key: "categories", Icon: Globe, value: figures.categories, label: figures.categories === 1 ? "categoria para explorar" : "categorias para explorar" },
  ].filter(cell => loading || (!loadError && cell.value > 0));
  return <ul className={styles.stats} aria-label="A agenda em números" aria-busy={loading}>
    {cells.map(({ key, Icon, value, label }) => <li key={key} className={styles.stat}>
      <Icon size={34} strokeWidth={1.8} aria-hidden="true" className={styles.statIcon} />
      <span className={styles.statText}>{loading ? <><span className={styles.statSkeleton} aria-hidden="true" /><span className={styles.statLabelSkeleton} aria-hidden="true" /></> : <><StatFigure value={value} /><span>{label}</span></>}</span>
    </li>)}
    <li className={styles.stat}><span className={styles.statText}><strong className={styles.statBrand}>EventMap</strong><span>A sua plataforma de eventos.</span></span></li>
    {loading && <li className="sr-only" role="status">Carregando números da agenda…</li>}
  </ul>;
}

function eventDate(event: Evento): string {
  const date = eventInstant(event.dataInicio, event.startTime, event.timezone);
  if (!date) return "Data a confirmar";
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: event.timezone || "America/Sao_Paulo" }).format(date) + (event.startTime ? ` · ${event.startTime}` : "");
}

/** Short "City, UF" from a full address, e.g. "R. A, 10 - Centro, Campinas - SP, 13010-000, Brasil" → "Campinas, SP". */
function shortCity(address: string): string {
  const parts = address.split(",").map(part => part.trim()).filter(part => part && !/^\d{5}-?\d{3}$/.test(part) && !/^(brasil|brazil)$/i.test(part));
  for (let index = parts.length - 1; index >= 0; index--) {
    const match = /^(.+?)\s+-\s+([A-Z]{2})$/.exec(parts[index]);
    if (match) return `${match[1].split(" - ").pop()?.trim() || match[1]}, ${match[2]}`;
  }
  return parts.length > 1 ? parts.slice(-2).join(", ") : parts[0] || "Local a confirmar";
}

function priceLabel(event: Evento): string | null {
  if (event.isFree) return "Grátis";
  if (typeof event.priceCents !== "number" || !Number.isFinite(event.priceCents) || event.priceCents <= 0) return null;
  const digits = event.priceCents % 100 ? 2 : 0;
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: digits, maximumFractionDigits: 2 }).format(event.priceCents / 100);
}

const CARD_SIZES = "(max-width: 1023px) calc(100vw - 40px), 600px";
const SWIPE_DISTANCE = 60;
const SWIPE_VELOCITY = 500;
/** Decorative cards peeking behind the active one; they also preload the next slides' artwork. */
const BACK_CARDS = 2;

// Forward: the active card slides out on top while the next one comes forward from the stack. Backward: the reverse.
const SLIDE_VARIANTS: Variants = {
  enter: (direction: number) => direction > 0 ? { opacity: 0, x: 0, y: -18, scale: .95, zIndex: 1 } : { opacity: 0, x: -48, y: 0, scale: 1, zIndex: 1 },
  center: { opacity: 1, x: 0, y: 0, scale: 1, zIndex: 1 },
  exit: (direction: number) => direction > 0 ? { opacity: 0, x: -64, y: 0, scale: 1, zIndex: 2 } : { opacity: 0, x: 0, y: -18, scale: .95, zIndex: 0 },
};

type HeroCarouselProps = {
  events: Evento[];
  /** Recommendation reason by event id (signed-in viewers only), shown subtly in the info panel. */
  reasons?: Readonly<Partial<Record<string, string>>>;
  loading: boolean;
  loadError: boolean;
  onExplore: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Réveillon season: these slides get the "Réveillon" badge, the night tone and the days-to-New-Year line in the reason row. */
  season?: { ids: ReadonlySet<string>; daysLabel: string };
};

export function HeroCarousel({ events, reasons, loading, loadError, onExplore, season }: HeroCarouselProps) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(true);
  const dragged = useRef(false);
  const count = events.length;
  useEffect(() => { setIndex(current => count ? Math.min(current, count - 1) : 0); }, [count]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    const syncVisibility = () => setVisible(!document.hidden);
    sync(); syncVisibility();
    media.addEventListener("change", sync);
    document.addEventListener("visibilitychange", syncVisibility);
    return () => { media.removeEventListener("change", sync); document.removeEventListener("visibilitychange", syncVisibility); };
  }, []);
  // Autoplay (4.5s, the hero-timer in HeroDiscovery.module.css) is driven by the active progress segment's CSS animation, so pausing on hover/focus keeps the elapsed time.
  const playing = count > 1 && !hovered && !focused && !reduced && visible;
  const safeIndex = Math.min(index, Math.max(0, count - 1));
  const active = events[safeIndex];
  const move = (delta: number) => { if (count < 2) return; setDirection(delta < 0 ? -1 : 1); setIndex(current => (current + delta + count) % count); };
  const goTo = (target: number) => { if (count < 2 || target === safeIndex) return; setDirection(target > safeIndex ? 1 : -1); setIndex(target); };
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x <= -SWIPE_DISTANCE || info.velocity.x <= -SWIPE_VELOCITY) move(1);
    else if (info.offset.x >= SWIPE_DISTANCE || info.velocity.x >= SWIPE_VELOCITY) move(-1);
  };
  const category = active?.category?.trim();
  const price = active ? priceLabel(active) : null;
  const activeSeason = Boolean(active && season?.ids.has(active.id));
  const reason = active ? reasons?.[active.id]?.trim() : undefined;
  // Fixed-height slots: when any slide has tags or a reason, every slide reserves that row (empty when it has none),
  // so the card keeps one height across slides and the content below never jumps.
  const reserveTags = events.some(event => Boolean(event.category?.trim() || priceLabel(event)));
  const reserveReason = events.some(event => Boolean(reasons?.[event.id]?.trim() || season?.ids.has(event.id)));
  // Next events peek behind the active card (decorative) and their images load ahead of the transition.
  const backCards = count > 1 ? Array.from({ length: Math.min(BACK_CARDS, count - 1) }, (_, offset) => (safeIndex + offset + 1) % count) : [];
  // Nested LazyMotion loads domMax so drag works on top of the page-level domAnimation features.
  return <LazyMotion features={loadLayoutFeatures}><div className={styles.carousel} role="region" aria-label="Eventos em destaque" aria-roledescription="carrossel" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }} onKeyDown={event => { if (count > 1 && (event.key === "ArrowLeft" || event.key === "ArrowRight")) { event.preventDefault(); move(event.key === "ArrowLeft" ? -1 : 1); } }}>
    <span className={styles.blob} aria-hidden="true" />
    <div className={styles.stack} data-back={loading || !active ? 0 : backCards.length}>
      {loading ? <div className={styles.cardSkeleton} role="status"><span className="sr-only">Carregando eventos em destaque…</span><span className={styles.skeletonMedia} aria-hidden="true" /><span className={styles.skeletonBody} aria-hidden="true"><span /><span /><span /><span /></span></div> : active ? <>
        {backCards.map((eventIndex, depth) => <div key={events[eventIndex].id} className={styles.backCard} data-depth={depth + 1} aria-hidden="true">
          <HomeEventImage banner={events[eventIndex].banner} category={events[eventIndex].category} index={eventIndex} sizes={CARD_SIZES} className={styles.backImage} />
        </div>)}
        <m.article className={styles.card} data-progress={count > 1 ? "true" : undefined} aria-label={`${safeIndex + 1} de ${count}: ${active.nome}`} drag={count > 1 ? "x" : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.16} dragMomentum={false} onDragStart={() => { dragged.current = true; }} onDragEnd={onDragEnd} onPointerDown={() => { dragged.current = false; }} onClickCapture={event => { if (!dragged.current || event.detail === 0) return; event.preventDefault(); event.stopPropagation(); dragged.current = false; }}>
          <AnimatePresence initial={false} custom={direction}>
            <m.div key={active.id} className={styles.slide} data-season={activeSeason ? "reveillon" : undefined} custom={direction} variants={SLIDE_VARIANTS} initial="enter" animate="center" exit="exit" transition={{ duration: reduced ? 0 : .36, ease: [0.22, 1, 0.36, 1] }}>
              {/* The artwork keeps its own space; the event info sits on a solid panel below it, never over the image. */}
              <div className={styles.media}>
                <HomeEventImage banner={active.banner} category={active.category} index={safeIndex} priority={safeIndex === 0} sizes={CARD_SIZES} className={styles.image} />
              </div>
              <div className={styles.panel}>
                <div className={styles.panelBody}>
                  <p className={styles.meta}><span className={styles.date}><Calendar size={16} aria-hidden="true" />{eventDate(active)}</span><span className={styles.city}><MapPin size={16} aria-hidden="true" /><span>{shortCity(active.endereco || "")}</span></span></p>
                  {/* At most 2 lines with an ellipsis and always 2 lines tall; the full name stays in the tooltip and the card's aria-label. */}
                  <h2 className={styles.title} title={active.nome}>{active.nome}</h2>
                  {reserveTags && <p className={styles.tags} aria-hidden={category || price ? undefined : true}>{category && <span className={styles.tag} title={category}><Tag size={13} strokeWidth={2.4} aria-hidden="true" /><span>{category}</span></span>}{price && <span className={styles.priceChip} data-free={active.isFree ? "true" : undefined}>{price}</span>}</p>}
                  {reserveReason && <p className={styles.reason} aria-hidden={reason || activeSeason ? undefined : true}>{activeSeason && season ? <><Moon size={14} aria-hidden="true" /><span>{season.daysLabel}</span></> : reason ? <><Sparkles size={14} aria-hidden="true" /><span title={reason}><span className="sr-only">Sugestão: </span>{reason}</span></> : null}</p>}
                </div>
                <Link href={`/eventos/${encodeURIComponent(active.id)}`} className={styles.detailsButton} draggable={false}>Ver detalhes <ArrowRight size={17} aria-hidden="true" /></Link>
              </div>
            </m.div>
          </AnimatePresence>
          <span className={styles.topShade} aria-hidden="true" />
          {/* Story-style progress: past segments filled, the active one fills with the autoplay timer, future ones empty. */}
          {count > 1 && <div className={styles.progress} role="group" aria-label="Escolher evento em destaque">
            {events.map((event, position) => <button key={event.id} type="button" className={styles.segment} onClick={() => goTo(position)} aria-label={`Ir para o evento ${position + 1}: ${event.nome}`} aria-current={position === safeIndex ? "true" : undefined}>
              <span className={styles.segmentTrack} aria-hidden="true">{position === safeIndex ? <span key={`timer-${safeIndex}`} className={styles.segmentFill} data-mode={reduced ? "static" : playing ? "playing" : "paused"} onAnimationEnd={animation => { if (animation.target === animation.currentTarget && playing) move(1); }} /> : <span className={styles.segmentFill} data-state={position < safeIndex ? "past" : "future"} />}</span>
            </button>)}
          </div>}
          {/* Only a running paid highlight gets the sponsored "Destaque" label and ring; the carousel itself already says "suggestion", so other slides carry no label. */}
          {active.featured && <FeaturedRing width={3} />}
          {(active.featured || activeSeason) && <span className={styles.badgeSlot}>{active.featured && <FeaturedBadge className="gap-2 py-2.5 pl-[15px] pr-[18px] text-[12.5px] uppercase tracking-[0.03em] max-[639px]:py-2 max-[639px]:pl-3 max-[639px]:pr-3.5 max-[639px]:text-[11.5px] [&_svg]:size-[15px]" />}{activeSeason && <span className={styles.seasonBadge}><Moon size={14} aria-hidden="true" />Réveillon</span>}</span>}
          {count > 1 && <div className={styles.pager}>
            <button type="button" onClick={() => move(-1)} aria-label="Evento anterior"><ChevronLeft size={18} aria-hidden="true" /></button>
            <span aria-live={playing ? "off" : "polite"} aria-atomic="true"><span className="sr-only">Evento </span>{safeIndex + 1}/{count}</span>
            <button type="button" onClick={() => move(1)} aria-label="Próximo evento"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>}
        </m.article>
      </> : <div className={styles.placeholder}><p>{loadError ? "Não foi possível carregar os destaques agora." : "Os eventos em destaque aparecem aqui."}</p><a href="#home-discovery" onClick={onExplore}>Explorar no mapa</a></div>}
    </div>
  </div></LazyMotion>;
}
