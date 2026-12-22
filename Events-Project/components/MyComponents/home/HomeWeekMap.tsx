"use client";

import { useEffect, useMemo, useRef, useState, type ComponentType, type MouseEvent, type RefObject } from "react";
import Link from "next/link";
import { ArrowRight, LocateFixed, Map as MapIcon } from "lucide-react";
import { useGoogleMaps } from "@/components/MyComponents/GoogleMapsLoader";
import { detailCta, detailLink, detailPill } from "@/components/MyComponents/event-detail/surface";
import type { WeekMapCanvasProps } from "@/components/MyComponents/home/HomeWeekMapCanvas";
import { WEEK_MAP_REGION as REGION, WEEK_MAP_REGION_LABEL as REGION_LABEL } from "@/components/MyComponents/home/homeWeekMapUi";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { groupWeekMapPlaces, weekMapCountLabel, weekMapDateLabel, weekMapEvents, weekMapPriceLabel, type WeekMapPoint } from "@/lib/homeWeekMap";
import type { Evento } from "@/types";

type HomeWeekMapProps = {
  events: Evento[];
  /** City picked on the home ("" = every city). */
  city: string;
  cityOf: (address: string | null | undefined) => string | null;
  /** Visitor location already shared on the home (memory only). */
  origin: WeekMapPoint | null;
  /** The home's own "use my location" (explicit click only). */
  onLocate: () => void | Promise<void>;
  /** The home scrolls inside this box, not the window: the observers use it as root. */
  scrollRoot: RefObject<HTMLDivElement | null>;
};
type Canvas = ComponentType<WeekMapCanvasProps>;

const plainClick = (event: MouseEvent<HTMLAnchorElement>) => event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * "No mapa esta semana": the next 7 days of the home on a small map. Nothing from Google loads before the visitor taps
 * "Ver no mapa", unless the maps were already turned on in this tab. No events with a real point: nothing is rendered.
 */
export default function HomeWeekMap({ events, city, cityOf, origin, onLocate, scrollRoot }: HomeWeekMapProps) {
  // The week depends on the visitor's clock: computed after mount only, so the server HTML never disagrees with it.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const list = useMemo(() => (now ? weekMapEvents(events, { now, city, cityOf, origin }) : []), [now, events, city, cityOf, origin]);
  if (list.length === 0) return null;
  return <WeekMapBlock list={list} origin={origin} onLocate={onLocate} scrollRoot={scrollRoot} />;
}

function WeekMapBlock({ list, origin, onLocate, scrollRoot }: { list: Evento[]; origin: WeekMapPoint | null; onLocate: () => void | Promise<void>; scrollRoot: RefObject<HTMLDivElement | null> }) {
  const { enabled, configured, requestHomeMap, homeMap } = useGoogleMaps();
  const places = useMemo(() => groupWeekMapPlaces(list), [list]);
  const sectionRef = useRef<HTMLElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const [tapped, setTapped] = useState(false);
  const [near, setNear] = useState(false);
  const [focusMap, setFocusMap] = useState(false);
  const [rejected, setRejected] = useState(false);
  // The map code is its own chunk, fetched with the SDK: the home's first load stays as it was.
  const [canvas, setCanvas] = useState<{ Map: Canvas } | null>(null);
  const [canvasFailed, setCanvasFailed] = useState(false);
  const failed = !configured || Boolean(homeMap.error) || rejected || canvasFailed;
  const wanted = tapped || (near && enabled);

  useEffect(() => {
    if (!wanted || canvas) return;
    let live = true;
    import("@/components/MyComponents/home/HomeWeekMapCanvas")
      .then((module) => { if (live) setCanvas({ Map: module.default }); })
      .catch(() => { if (live) setCanvasFailed(true); });
    return () => { live = false; };
  }, [wanted, canvas]);

  // A key Google refuses (wrong, expired or not allowed on this domain) loads the SDK but draws an error box: list instead.
  useEffect(() => {
    if (!wanted) return;
    const page = window as Window & { gm_authFailure?: () => void };
    const previous = page.gm_authFailure;
    page.gm_authFailure = () => { setRejected(true); previous?.(); };
    return () => { page.gm_authFailure = previous; };
  }, [wanted]);
  // The map box that had the focus is gone: the list takes it, so keyboard users do not land on the page top.
  useEffect(() => {
    if (rejected && (!document.activeElement || document.activeElement === document.body)) regionRef.current?.focus({ preventScroll: true });
  }, [rejected]);
  const showMap = wanted && homeMap.isLoaded && canvas !== null && !failed;

  // Seen (counted once per mount) and near (200px from the screen, for tabs that already turned the maps on).
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const root = scrollRoot.current;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      trackMarketing("home_map_view");
      seen.disconnect();
    }, { root });
    const close = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setNear(true);
      close.disconnect();
    }, { root, rootMargin: "200px 0px" });
    seen.observe(node);
    close.observe(node);
    return () => { seen.disconnect(); close.disconnect(); };
  }, [scrollRoot]);

  // "Ver no mapa" disappears once tapped: keyboard and screen reader focus moves to the map instead of the page top.
  useEffect(() => {
    if (!focusMap || !(showMap || failed)) return;
    regionRef.current?.focus({ preventScroll: true });
    setFocusMap(false);
  }, [focusMap, showMap, failed]);

  function openMap() {
    trackMarketing("home_map_open");
    setTapped(true);
    setFocusMap(true);
    requestHomeMap();
  }
  function openFullMap(event: MouseEvent<HTMLAnchorElement>) {
    trackMarketing("home_map_full_click");
    if (window.location.pathname !== "/" || !plainClick(event)) return;
    event.preventDefault();
    const url = new URL(window.location.href);
    url.hash = "home-discovery";
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    window.dispatchEvent(new CustomEvent("eventmap:discovery", { detail: { focusSearch: false } }));
  }
  const count = weekMapCountLabel(list.length);

  return <section ref={sectionRef} aria-labelledby="home-week-map-title" className="mx-auto w-full min-w-0 max-w-[1200px] overflow-x-clip px-4 py-10 sm:px-6 md:px-8 md:py-14" data-home-week-map>
    <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <h2 id="home-week-map-title" className="text-[1.75rem] font-bold leading-[1.1] tracking-tight md:text-[2.25rem]">
          No{" "}
          <span className="relative inline-block text-[#4E7A00] dark:text-cta">mapa<svg aria-hidden="true" viewBox="0 0 140 14" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-cta"><path d="M3 9C34 4 70 3 137 6M10 12c30-3 62-4 104-3" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" fill="none" /></svg></span>
          {" "}esta semana
        </h2>
        {count && <p className="mt-3 text-[15px] leading-6 text-muted-foreground">{count}</p>}
      </div>
    </div>

    {failed
      ? <FailureList list={list} regionRef={regionRef} />
      : showMap && canvas
      ? <canvas.Map places={places} origin={origin} regionRef={regionRef} />
      : <div className="mt-6"><div ref={regionRef} tabIndex={-1} role="region" aria-label={REGION_LABEL} className={REGION}><Placeholder pending={wanted} onOpen={openMap} /></div></div>}

    {!failed && <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
      <Link href="/#home-discovery" onClick={openFullMap} className={`${detailLink} inline-flex min-h-11 items-center gap-1.5 text-sm`}>Abrir mapa completo<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
      {showMap && !origin && <button type="button" onClick={() => void onLocate()} className={`${detailPill} whitespace-nowrap`}><LocateFixed aria-hidden="true" className="h-4 w-4" />Usar minha localização</button>}
    </div>}
  </section>;
}

/** Decorative streets and pins drawn here: no image, no SDK and no request to Google before the tap. */
function Placeholder({ pending, onOpen }: { pending: boolean; onOpen: () => void }) {
  return <>
    <svg aria-hidden="true" focusable="false" viewBox="0 0 800 360" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
      <g className="fill-emerald-600/[.14] dark:fill-emerald-400/[.1]"><path d="M40 30c52-18 128 6 136 58s-46 92-112 82S-12 48 40 30Z" /><path d="M560 210c46-30 140-14 156 38s-26 92-92 88-118-88-64-126Z" /></g>
      <g className="stroke-foreground/[.13]" fill="none" strokeLinecap="round"><path d="M-10 240C160 206 330 254 496 216s226-26 320-10" strokeWidth="10" /><path d="M286 -10c30 90-10 166 32 380" strokeWidth="10" /><path d="M596 -10c-18 80 22 176-10 380" strokeWidth="8" /></g>
      <g className="stroke-foreground/[.08]" fill="none" strokeWidth="2.5"><path d="M0 70h800M0 300h800M120 0v360M440 0v360M720 0v360" /><path d="M0 12l320 348M400 0l400 300M160 360L500 0" /></g>
    </svg>
    {[{ x: "22%", y: "22%" }, { x: "58%", y: "34%" }, { x: "78%", y: "16%" }].map((pin) => <svg key={pin.x} aria-hidden="true" viewBox="0 0 32 40" style={{ left: pin.x, top: pin.y }} className="absolute h-10 w-8 -translate-x-1/2 drop-shadow-[0_4px_6px_rgb(0_0_0/0.3)]"><path d="M16 1C7.7 1 1 7.6 1 15.7 1 26.6 16 39 16 39s15-12.4 15-23.3C31 7.6 24.3 1 16 1Z" className="fill-cta stroke-cta-foreground" strokeWidth="1.5" /><circle cx="16" cy="15.5" r="5.5" className="fill-cta-foreground" /></svg>)}
    <div className="absolute inset-x-3 bottom-3 flex flex-col items-center gap-2 text-center">
      {pending
        ? <span role="status" className={`${detailPill} pointer-events-none whitespace-nowrap shadow-surface`}><MapIcon aria-hidden="true" className="h-4 w-4" />Carregando mapa…</span>
        : <button type="button" onClick={onOpen} className={`${detailCta} whitespace-nowrap shadow-surface`}><MapIcon aria-hidden="true" className="h-4 w-4" />Ver no mapa</button>}
      <p className="max-w-full rounded-full bg-background/90 px-3 py-1 text-xs leading-5 text-muted-foreground">Ao abrir, seu navegador se conecta ao Google. <Link href="/privacidade#preferencias" className="font-semibold text-foreground underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground">Privacidade</Link></p>
    </div>
  </>;
}

/** Map failed (no key, Google down, error or 15 s): the same events as a plain list, never a blank box. */
function FailureList({ list, regionRef }: { list: Evento[]; regionRef: RefObject<HTMLDivElement | null> }) {
  return <div ref={regionRef} tabIndex={-1} className="mt-6 rounded-[22px] bg-muted/70 p-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground dark:bg-card sm:p-3">
    <p className="px-3 pb-1 pt-2 text-sm text-muted-foreground">O mapa não abriu agora. Veja os eventos da semana em lista.</p>
    <ul className="divide-y divide-border">
      {list.map((event) => {
        const price = weekMapPriceLabel(event);
        return <li key={event.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3">
          <span className="min-w-0 flex-1 basis-56">
            <span className="block break-words text-[15px] font-semibold leading-6">{event.nome}</span>
            <span className="block text-sm leading-5 text-muted-foreground">{weekMapDateLabel(event)}{price && <> · <span className="font-semibold text-foreground">{price}</span></>}</span>
          </span>
          <Link href={`/eventos/${event.id}`} onClick={() => trackMarketing("home_map_event_click")} className={`${detailPill} whitespace-nowrap`}>Ver evento<span className="sr-only">: {event.nome}</span><ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
        </li>;
      })}
    </ul>
  </div>;
}
