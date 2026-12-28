"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Evento } from "@/types";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHideGlobalRealtimeNotice, useSocket, useSocketStatus } from "@/context/SocketContext";
import TableEventsClient, { ViewModeToggle, type EventViewMode } from "@/components/MyComponents/TableEventsClient";
import { AdminReviewWorkspace } from "@/components/MyComponents/admin/AdminReviewWorkspace";
import { DECIDED_EVENT, type DecidedEvent } from "@/components/MyComponents/assistant/kept";
import PublicEventFilters, { DiscoveryFilter, emptyDiscoveryFilter, filterDiscovery } from "@/components/MyComponents/PublicEventFilters";
import { AlertCircle, CalendarDays, MapPin, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { matchesPeriod, type DiscoveryPeriod } from "@/lib/discoveryPeriod";
import { agendaToday, groupRecurringEvents } from "@/lib/agendaGroups";
import { categoryVisual } from "@/components/MyComponents/home/discoveryVisuals";
import styles from "./agenda.module.css";
import { FadeInView } from "@/components/animations/FadeInView";
import { LoadingShimmer } from "@/components/animations/LoadingShimmer";
import { Button } from "@/components/ui/button";
import { getScrollParent, useMediaQuery } from "@/components/MyComponents/landing/useLandingMotion";

const periods: { label: string; value: DiscoveryPeriod }[] = [
  { label: "Todos", value: "todos" },
  { label: "Hoje", value: "hoje" },
  { label: "Fim de semana", value: "fim-de-semana" },
  { label: "Este mês", value: "mes" },
];
const pill = "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const pillIdle = "border-transparent bg-transparent text-foreground/80 hover:border-border hover:bg-muted/70";
/** The one selected look of the agenda (period, category, filters, view toggle): filled lime, dark text. */
const pillActive = "border-cta-foreground/10 bg-cta text-cta-foreground shadow-sm";
/** Unselected choice inside the filters sheet: outlined so it reads as a chip on the sheet surface. */
const pillSheet = "border-border bg-card text-foreground hover:bg-muted";
const focusableInSheet = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Tab and Shift+Tab cycle inside the open sheet. Runs on document, so it also catches focus that fell back to the
 * body (a tap on plain text inside the sheet): that Tab goes to the first control, Shift+Tab to the last.
 */
function trapSheetTab(event: KeyboardEvent, sheet: HTMLElement | null) {
  if (event.key !== "Tab" || !sheet) return;
  const items = Array.from(sheet.querySelectorAll<HTMLElement>(focusableInSheet)).filter(item => item.getClientRects().length > 0);
  if (items.length === 0) return;
  const first = items[0], last = items[items.length - 1];
  const active = document.activeElement;
  const inside = active instanceof Node && sheet.contains(active);
  if (event.shiftKey && (!inside || active === first)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (!inside || active === last)) { event.preventDefault(); first.focus(); }
}

const PUBLIC_EVENTS = "/api/AllEvents";
const ADMIN_EVENTS = "/api/admin/events";

/** `initialEvents`: public catalog rendered on the server (null when the database was slow or down: skeleton, then fetch). */
export default function AgendaClient({ initialEvents }: { initialEvents: Evento[] | null }) {
  const { data: user } = useCurrentUser();
  const identity = useRef(`${user?.id ?? "anonymous"}:${user?.role ?? "public"}`);
  identity.current = `${user?.id ?? "anonymous"}:${user?.role ?? "public"}`;
  const latestRequest = useRef(0);
  const socket = useSocket();
  const socketConnected = useSocketStatus();
  // The page shows its own live indicator and offline banner, so the floating global notice stays hidden.
  useHideGlobalRealtimeNotice();
  const [discovery, setDiscovery] = useState<DiscoveryFilter>(emptyDiscoveryFilter);
  const [events, setEvents] = useState<Evento[]>(initialEvents ?? []);
  const [searchTerm, setSearchTerm] = useState("");
  const [period, setPeriod] = useState<DiscoveryPeriod>("todos");
  const [viewMode, setViewMode] = useState<EventViewMode>("cards");
  const [isLoading, setIsLoading] = useState(initialEvents === null);
  const endpoint = user?.role === "ADMIN" ? ADMIN_EVENTS : PUBLIC_EVENTS;
  /** Source of the list on screen: the server render already shows the public catalog. */
  const shownEndpoint = useRef<string | null>(initialEvents === null ? null : PUBLIC_EVENTS);
  const [error, setError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const filtersPanelRef = useRef<HTMLDivElement>(null);
  const sheetCloseRef = useRef<HTMLButtonElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  /** Below 640px "Filtros" opens a bottom sheet; from 640px up the popover stays as it was. False on the server and first paint. */
  const isPhone = useMediaQuery("(max-width: 639px)");
  /** Remounts the sheet's filter fields on "Limpar", so their own messages and the travel-time choice reset too. */
  const [filtersResetKey, setFiltersResetKey] = useState(0);

  const fetchEvents = useCallback(async () => {
    const requestedIdentity = `${user?.id ?? "anonymous"}:${user?.role ?? "public"}`;
    // Only the newest request may write, so a slow older response cannot undo a confirmed review decision.
    const request = ++latestRequest.current;
    const isCurrent = () => request === latestRequest.current && requestedIdentity === identity.current;
    try {
      const response = await fetch(user?.role === "ADMIN" ? ADMIN_EVENTS : PUBLIC_EVENTS);
      if (!response.ok) throw new Error("Request failed");
      const result: Evento[] = await response.json();
      if (!Array.isArray(result)) throw new Error("Invalid response");
      if (!isCurrent()) return;
      setEvents(result);
      setError("");
    } catch {
      if (!isCurrent()) return;
      setError("Não foi possível carregar os eventos. Tente novamente.");
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [user?.role, user?.id]);

  useEffect(() => {
    // A list from the same source (server render, public sign-in) stays on screen while it refreshes; another source starts from the skeleton.
    if (shownEndpoint.current !== endpoint) {
      shownEndpoint.current = endpoint;
      setEvents([]);
      setIsLoading(true);
    }
    void fetchEvents();
    const handleUpdate = () => void fetchEvents();
    socket.on("update-events", handleUpdate);
    socket.on("connect", handleUpdate);
    return () => {
      socket.off("update-events", handleUpdate);
      socket.off("connect", handleUpdate);
    };
  }, [endpoint, fetchEvents, socket]);

  const handleAdminChanged = useCallback((payload?: { validatedEventIds?: string[] }) => {
    if (payload) socket.emit("events-changed", payload);
    else socket.emit("events-changed");
    void fetchEvents();
  }, [fetchEvents, socket]);

  const isAdmin = user?.role === "ADMIN";
  // A decision confirmed in the assistant updates the queue like one made with the buttons of this page.
  useEffect(() => {
    if (!isAdmin) return;
    const onDecided = (event: Event) => handleAdminChanged((event as DecidedEvent).detail);
    window.addEventListener(DECIDED_EVENT, onDecided);
    return () => window.removeEventListener(DECIDED_EVENT, onDecided);
  }, [handleAdminChanged, isAdmin]);
  const showsToolbar = !isAdmin && !isLoading && !error;
  // Section headings stick right under the toolbar: publish its height as --agenda-sticky-top, and mark it while stuck.
  useEffect(() => {
    const page = pageRef.current, toolbar = toolbarRef.current, sentinel = sentinelRef.current;
    if (!showsToolbar || !page || !toolbar || !sentinel) return;
    const resize = new ResizeObserver(() => page.style.setProperty("--agenda-sticky-top", `calc(var(--site-header-height, 76px) + ${toolbar.offsetHeight}px)`));
    resize.observe(toolbar);
    const header = parseFloat(getComputedStyle(page).getPropertyValue("--site-header-height")) || 76;
    const stuck = new IntersectionObserver(([entry]) => { toolbar.dataset.stuck = String(!entry.isIntersecting && entry.boundingClientRect.top < header + 1); }, { rootMargin: `-${header + 1}px 0px 0px 0px` });
    stuck.observe(sentinel);
    return () => { resize.disconnect(); stuck.disconnect(); };
  }, [showsToolbar]);
  const closeFilters = useCallback(() => { setFiltersOpen(false); filtersButtonRef.current?.focus(); }, []);
  // The filters panel closes on Escape (focus back on its button) and on a click outside it.
  // The phone sheet closes through its backdrop instead, which also brings focus back to "Filtros".
  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeFilters();
      else if (isPhone) trapSheetTab(event, filtersPanelRef.current);
    };
    const onPointer = (event: PointerEvent) => {
      if (isPhone) return;
      const target = event.target as Node;
      if (!filtersPanelRef.current?.contains(target) && !filtersButtonRef.current?.contains(target)) setFiltersOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onPointer); };
  }, [filtersOpen, isPhone, closeFilters]);
  // Crossing 640px (rotation, resize) swaps sheet and popover: close it instead of reopening it in the other form.
  useEffect(() => { setFiltersOpen(false); }, [isPhone]);
  // While the sheet is open the page behind it does not scroll (it scrolls inside the site shell, not the window),
  // and focus starts on its close button.
  useEffect(() => {
    if (!filtersOpen || !isPhone) return;
    const scroller = getScrollParent(pageRef.current);
    const previousScroller = scroller?.style.overflow ?? "";
    const previousBody = document.body.style.overflow;
    if (scroller) scroller.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    sheetCloseRef.current?.focus();
    return () => {
      if (scroller) scroller.style.overflow = previousScroller;
      document.body.style.overflow = previousBody;
    };
  }, [filtersOpen, isPhone]);
  // The chip carousel fades out on the right only while there is more to scroll (the fade itself is phone-only CSS).
  useEffect(() => {
    const chips = chipsRef.current;
    if (!showsToolbar || !chips) return;
    const update = () => { chips.dataset.fade = String(chips.scrollLeft + chips.clientWidth < chips.scrollWidth - 1); };
    update();
    chips.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(chips);
    Array.from(chips.children).forEach(child => resize.observe(child));
    return () => { chips.removeEventListener("scroll", update); resize.disconnect(); };
  }, [showsToolbar, events]);

  const filteredEvents = useMemo(() => filterDiscovery(events, discovery).filter((event) => {
    const query = searchTerm.trim().toLocaleLowerCase("pt-BR");
    return matchesPeriod(event, period) && (!query || [event.nome, event.descricao, event.dataInicio, event.dataFim]
      .some((value) => value?.toLocaleLowerCase("pt-BR").includes(query)));
  }), [events, searchTerm, discovery, period]);
  const visibleEvents = useMemo(() => filteredEvents.filter(event => event.validate && event.status !== "CANCELLED"), [filteredEvents]);
  const publicResultCount = visibleEvents.length;
  /** Real published catalog (same rule as the list) for the header count and the category pills. */
  const publishedEvents = useMemo(() => events.filter(event => event.validate && event.status !== "CANCELLED"), [events]);
  const today = agendaToday();
  /** Cards count merged recurring dates as one event, like the list shows them. */
  const resultEventCount = useMemo(() => groupRecurringEvents(visibleEvents, today).length, [visibleEvents, today]);
  const publishedEventCount = useMemo(() => groupRecurringEvents(publishedEvents, today).length, [publishedEvents, today]);
  // "Outros" sorts last; a single category is not a useful filter, so its row is hidden.
  const categories = useMemo(() => Array.from(new Set(publishedEvents.map(event => event.category).filter((category): category is NonNullable<Evento["category"]> => Boolean(category))))
    .sort((a, b) => Number(a === "Outros") - Number(b === "Outros") || a.localeCompare(b, "pt-BR")), [publishedEvents]);
  const showCategories = categories.length > 1;
  const clearDiscovery = (patch: Partial<DiscoveryFilter>) => setDiscovery(current => ({ ...current, ...patch, travelMinutes: null, travelDurations: {} }));
  const appliedChips: { key: string; label: string; clear: () => void }[] = [
    ...(period !== "todos" ? [{ key: "period", label: periods.find(item => item.value === period)?.label ?? "Período", clear: () => setPeriod("todos") }] : []),
    ...(discovery.category ? [{ key: "category", label: discovery.category, clear: () => clearDiscovery({ category: "" }) }] : []),
    ...(discovery.free ? [{ key: "free", label: "Grátis", clear: () => clearDiscovery({ free: false }) }] : []),
    ...(discovery.maxPrice ? [{ key: "price", label: `Até R$ ${discovery.maxPrice}`, clear: () => clearDiscovery({ maxPrice: "" }) }] : []),
    ...(discovery.radius && discovery.origin ? [{ key: "radius", label: `Até ${discovery.radius} km`, clear: () => clearDiscovery({ radius: "" }) }] : []),
  ];
  const secondaryFilters = [discovery.free, discovery.maxPrice, discovery.radius && discovery.origin, discovery.travelMinutes !== null].filter(Boolean).length;
  const hasActiveFilters = Boolean(searchTerm.trim() || appliedChips.length || discovery.travelMinutes !== null);
  const clearAll = () => { setSearchTerm(""); setPeriod("todos"); setDiscovery(emptyDiscoveryFilter); };
  /** Sheet "Limpar": period, category, price, distance and travel time; the typed search stays. */
  const clearSheetFilters = () => { setPeriod("todos"); setDiscovery(emptyDiscoveryFilter); setFiltersResetKey(key => key + 1); };

  if (user?.role === "ADMIN") {
    return <AdminReviewWorkspace key={user.id} adminId={user.id} events={events} onEventsChange={setEvents} isLoading={isLoading} error={error} socketConnected={socketConnected} onRefresh={fetchEvents} onChanged={handleAdminChanged} />;
  }

  const filteredOfTotal = hasActiveFilters && publishedEventCount > resultEventCount;
  const datesNote = publicResultCount > resultEventCount ? ` em ${publicResultCount} datas` : "";
  /** Calendar mode shows its own month count; in cards mode the count is new information only after filtering. */
  const showResultCount = viewMode === "cards" && filteredOfTotal;
  return (
    <div ref={pageRef} className="em-page mx-auto flex min-h-full w-full max-w-7xl flex-col px-4 pb-10 pt-5 sm:px-6 sm:pb-14 sm:pt-7 lg:px-10 lg:pt-9" data-decor="ring">
      <FadeInView className="mb-3 w-full sm:mb-4">
        <header className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1.5">
            <h1 className={`em-title ${styles.title}`}>Agenda de eventos<svg className={styles.titleUnderline} viewBox="0 0 240 24" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M4 19 C 70 9, 150 4, 236 7" /></svg></h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {!isLoading && !error && publishedEventCount > 0 && <span><strong className="font-bold tabular-nums text-foreground">{publishedEventCount}</strong> {publishedEventCount === 1 ? "evento publicado" : "eventos publicados"}</span>}
              {socketConnected && <span className="inline-flex items-center gap-1.5 text-[13px]" title="A lista se atualiza sozinha quando eventos são publicados ou alterados"><span aria-hidden="true" className={styles.liveDot} />Ao vivo<span className="sr-only">: a lista se atualiza sozinha</span></span>}
            </p>
          </div>
          <Link href="/#home-discovery" className={styles.mapButton} aria-label="Explorar no mapa" title="Explorar no mapa"><MapPin size={17} aria-hidden="true" /><span className={styles.mapButtonLabel}>Explorar no mapa</span></Link>
        </header>
      </FadeInView>
      {!socketConnected && <div className="mb-3 flex w-full items-center justify-between gap-3 rounded-[18px] border border-amber-300/50 bg-amber-50 px-4 py-2 text-[13px] leading-5 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"><p role="status">Atualizações automáticas indisponíveis. Atualize a lista para ver mudanças.</p><Button type="button" variant="outline" className="min-h-11 shrink-0 rounded-full px-3 sm:px-4" disabled={isLoading} onClick={() => void fetchEvents()}><RotateCcw className="h-4 w-4" aria-hidden="true" />Atualizar<span className="max-sm:hidden">lista</span></Button></div>}
      {isLoading ? (
        <div role="status" aria-live="polite" aria-busy="true" className="w-full">
          <span className="sr-only">Carregando eventos...</span>
          <div aria-hidden="true" className={styles.toolbarWrap}><div className={`${styles.toolbar} ${styles.toolbarSkeleton}`}><div className="h-11 min-w-0 flex-1 rounded-[14px] bg-muted lg:max-w-[320px]" /><div className="flex gap-2 overflow-hidden max-lg:hidden">{[72, 64, 118, 92, 88, 104].map((width, index) => <div key={index} className="h-11 shrink-0 rounded-full bg-muted" style={{ width }} />)}</div><div className="ml-auto h-11 w-[104px] rounded-full bg-muted" /></div></div>
          <div aria-hidden="true" className="mt-6 h-6 w-40 rounded-full bg-muted" />
          <div aria-hidden="true" className="mt-4 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 5 }, (_, index) => <div key={index} className={"overflow-hidden rounded-[22px] border border-border bg-card shadow-[var(--em-shadow-card)]" + (index === 0 ? " md:col-span-2 md:grid md:grid-cols-[1.25fr_1fr]" : "")}>
              <div className={"relative aspect-[1.91/1] overflow-hidden bg-muted" + (index === 0 ? " md:aspect-auto md:min-h-[300px] lg:min-h-[340px]" : "")}><LoadingShimmer className="h-full w-full text-brand/20" /></div>
              <div className="space-y-3 p-5"><div className="flex gap-3.5"><div className="h-[68px] w-14 shrink-0 rounded-2xl bg-primary/10" /><div className="flex-1 space-y-3 pt-1"><div className="h-3 w-1/4 rounded-full bg-muted" /><div className="h-5 w-4/5 rounded-full bg-muted" /></div></div><div className="h-3 w-2/3 rounded-full bg-muted" /><div className="flex items-center justify-between pt-2"><div className="h-3 w-14 rounded-full bg-muted" /><div className="h-9 w-9 rounded-full bg-muted" /></div></div>
            </div>)}
          </div>
        </div>
      ) : error ? (
        <div role="alert" className="mt-3 flex min-h-80 w-full flex-col items-center justify-center gap-4 rounded-[22px] border border-border bg-card p-6 text-center shadow-[var(--em-shadow-card)]"><span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive"><AlertCircle className="h-6 w-6" aria-hidden="true" /></span><h2 className="text-xl font-semibold tracking-tight">A agenda está indisponível</h2><p className="max-w-md text-sm leading-6 text-muted-foreground">{error}</p><Button type="button" className="min-h-11 rounded-full bg-cta px-5 text-cta-foreground hover:bg-cta/90" onClick={() => { setIsLoading(true); void fetchEvents(); }}><RotateCcw className="h-4 w-4" aria-hidden="true" />Tentar novamente</Button></div>
      ) : (
        <>
          <div ref={sentinelRef} aria-hidden="true" className="h-px" />
          <div ref={toolbarRef} className={styles.toolbarWrap} data-stuck="false">
            <div className={styles.toolbar}>
              <label className={styles.field}>
                <Search className={styles.fieldIcon} size={18} aria-hidden="true" />
                <span className="sr-only">Buscar eventos</span>
                <input type="search" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder={isPhone ? "Buscar eventos" : "Buscar por nome ou data"} />
                {searchTerm && <button type="button" className={styles.clear} onClick={() => setSearchTerm("")} aria-label="Limpar busca"><X className="h-4 w-4" aria-hidden="true" /></button>}
              </label>
              <div ref={chipsRef} className={styles.chips}>
                <div role="group" aria-label="Período" className="flex shrink-0 gap-1">
                  {periods.map(item => <button key={item.value} type="button" aria-pressed={period === item.value} onClick={() => setPeriod(item.value)} className={`${pill} ${period === item.value ? pillActive : pillIdle}`}>{item.label}</button>)}
                </div>
                {showCategories && <>
                  <span aria-hidden="true" className={styles.divider} />
                  <div role="group" aria-label="Categorias" className="flex shrink-0 gap-1">
                    {categories.map(category => { const { icon: Icon } = categoryVisual(category); const active = discovery.category === category; return <button key={category} type="button" aria-pressed={active} onClick={() => clearDiscovery({ category: active ? "" : category })} className={`${pill} font-medium ${active ? pillActive : pillIdle}`}><Icon className="h-4 w-4" aria-hidden="true" />{category}{active && <X className="h-3.5 w-3.5" aria-hidden="true" />}</button>; })}
                  </div>
                </>}
              </div>
              <button ref={filtersButtonRef} type="button" aria-expanded={filtersOpen} aria-controls="agenda-more-filters" aria-haspopup={isPhone ? "dialog" : undefined} onClick={() => setFiltersOpen(open => !open)} className={`${pill} ${styles.filtersButton} ${secondaryFilters > 0 ? pillActive : filtersOpen ? "border-border bg-muted text-foreground" : "border-border bg-card text-foreground"}`}>
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filtros
                {secondaryFilters > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-cta-foreground px-1.5 text-[11px] font-bold text-cta">{secondaryFilters}<span className="sr-only"> {secondaryFilters === 1 ? "filtro ativo" : "filtros ativos"}</span></span>}
              </button>
              {!isPhone && <div ref={filtersPanelRef} id="agenda-more-filters" role="region" aria-label="Mais filtros" hidden={!filtersOpen} className={styles.panel}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <p className="text-base font-bold tracking-tight">Mais filtros</p>
                  <button type="button" onClick={() => { setFiltersOpen(false); filtersButtonRef.current?.focus(); }} aria-label="Fechar filtros" className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-4 w-4" aria-hidden="true" /></button>
                </div>
                <PublicEventFilters variant="panel" events={events} value={discovery} onChange={setDiscovery} />
              </div>}
              {/* Phones: a bottom sheet in <body>, above the bottom navigation. It stays mounted while closed (hidden),
                  so nothing typed or chosen is lost; filters apply at once and the footer shows the list count. */}
              {isPhone && createPortal(<div className={styles.sheetRoot} hidden={!filtersOpen}>
                <div aria-hidden="true" className={styles.sheetBackdrop} onClick={closeFilters} />
                <div ref={filtersPanelRef} id="agenda-more-filters" role="dialog" aria-modal="true" aria-labelledby="agenda-filters-title" className={styles.sheet}>
                  <div aria-hidden="true" className={styles.sheetHandle} />
                  <div className={styles.sheetHeader}>
                    <h2 id="agenda-filters-title" className="text-lg font-bold tracking-tight">Filtros</h2>
                    <button ref={sheetCloseRef} type="button" onClick={closeFilters} aria-label="Fechar filtros" className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-5 w-5" aria-hidden="true" /></button>
                  </div>
                  <div className={styles.sheetBody}>
                    <div role="group" aria-labelledby="agenda-sheet-period" className="grid gap-2">
                      <p id="agenda-sheet-period" className="text-xs font-semibold text-foreground">Quando</p>
                      <div className="flex flex-wrap gap-2">{periods.map(item => <button key={item.value} type="button" aria-pressed={period === item.value} onClick={() => setPeriod(item.value)} className={`${pill} ${period === item.value ? pillActive : pillSheet}`}>{item.label}</button>)}</div>
                    </div>
                    {showCategories && <div role="group" aria-labelledby="agenda-sheet-category" className="mt-5 grid gap-2">
                      <p id="agenda-sheet-category" className="text-xs font-semibold text-foreground">Categoria</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" aria-pressed={!discovery.category} onClick={() => clearDiscovery({ category: "" })} className={`${pill} ${!discovery.category ? pillActive : pillSheet}`}>Todas</button>
                        {categories.map(category => { const { icon: Icon } = categoryVisual(category); const active = discovery.category === category; return <button key={category} type="button" aria-pressed={active} onClick={() => clearDiscovery({ category })} className={`${pill} font-medium ${active ? pillActive : pillSheet}`}><Icon className="h-4 w-4" aria-hidden="true" />{category}</button>; })}
                      </div>
                    </div>}
                    <div className="mt-5 border-t border-border pt-5"><PublicEventFilters key={filtersResetKey} variant="sheet" events={events} value={discovery} onChange={setDiscovery} /></div>
                  </div>
                  <div className={styles.sheetFooter}>
                    <button type="button" onClick={clearSheetFilters} className={`${pill} flex-1 justify-center ${pillSheet}`}>Limpar</button>
                    <button type="button" onClick={closeFilters} className={`${pill} flex-[2] justify-center ${pillActive}`}>{resultEventCount === 0 ? "Nenhum evento" : `Ver ${resultEventCount} ${resultEventCount === 1 ? "evento" : "eventos"}`}</button>
                  </div>
                </div>
              </div>, document.body)}
            </div>
          </div>
          <div className="mt-3 w-full sm:mt-4">
            {/* Phones: the toggle takes the whole first line. The result count only shows when filters narrowed the list
                (otherwise the header already shows the same number); screen readers always hear it. */}
            <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
              <p role="status" aria-live="polite" className={showResultCount ? "text-sm text-muted-foreground" : "sr-only"}><strong className="text-base font-bold tabular-nums text-foreground">{resultEventCount}</strong> {resultEventCount === 1 ? "evento" : "eventos"}{filteredOfTotal ? (resultEventCount === 1 ? " encontrado" : " encontrados") : ""}{datesNote}</p>
              <ViewModeToggle mode={viewMode} onChange={setViewMode} className="w-full sm:ml-auto sm:w-auto" />
            </div>
            {appliedChips.length > 0 && <ul aria-label="Filtros aplicados" className={`${styles.chipRow} mb-3`}>
              {appliedChips.map(chip => <li key={chip.key}><button type="button" onClick={chip.clear} aria-label={`Remover filtro ${chip.label}`} className={`${pill} gap-1.5 border-border bg-card pl-4 pr-3 text-xs text-foreground hover:border-primary/40 hover:bg-primary/5`}>{chip.label}<X className="h-3.5 w-3.5" aria-hidden="true" /></button></li>)}
              <li><button type="button" onClick={clearAll} className={`${pill} border-transparent px-3 text-xs text-brand underline-offset-4 hover:underline`}>Limpar tudo</button></li>
            </ul>}
            {publicResultCount === 0 ? <div className="mt-2 flex flex-col items-center rounded-[22px] border border-dashed border-border bg-card px-6 py-12 text-center shadow-[var(--em-shadow-card)]">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cta/25 text-foreground"><CalendarDays className="h-6 w-6" aria-hidden="true" /></span>
              <h2 className="mt-4 text-xl font-semibold tracking-tight">{publishedEvents.length === 0 ? "Ainda não há eventos publicados" : "Nenhum evento encontrado"}</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{publishedEvents.length === 0 ? "Assim que novos eventos forem publicados, eles aparecem aqui automaticamente." : "Experimente outra busca, período ou categoria."}</p>
              {hasActiveFilters ? <Button type="button" onClick={clearAll} className="mt-5 min-h-11 rounded-full bg-cta px-5 text-cta-foreground hover:bg-cta/90">Limpar filtros</Button> : <Button asChild variant="outline" className="mt-5 min-h-11 rounded-full"><Link href="/#home-discovery"><MapPin className="h-4 w-4" aria-hidden="true" />Explorar no mapa</Link></Button>}
            </div> : <TableEventsClient role={user?.role ?? ""} events={filteredEvents} adminId={user?.id ?? ""} mode={viewMode} onModeChange={setViewMode} layout="agenda" />}
          </div>
        </>
      )}
    </div>
  );
}
