"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import Link from "next/link";
import { GoogleMap, Marker } from "@react-google-maps/api";
import { useTheme } from "next-themes";
import { toast } from "react-toastify";
import { ArrowRight, Copy, MapPin, Navigation, X } from "lucide-react";
import { DARK_MAP_STYLE, LIGHT_MAP_STYLE, createEventMarkerIcon } from "@/components/MyComponents/mapLook";
import { detailCta, detailLink, detailPill } from "@/components/MyComponents/event-detail/surface";
import { WEEK_MAP_REGION as REGION, WEEK_MAP_REGION_LABEL as REGION_LABEL } from "@/components/MyComponents/home/homeWeekMapUi";
import { trackMarketing } from "@/lib/growth/trackMarketing";
import { weekMapDateLabel, weekMapPriceLabel, weekMapRouteUrl, type WeekMapPlace, type WeekMapPoint } from "@/lib/homeWeekMap";
import type { Evento } from "@/types";

/** Loaded only after the tap (its own chunk): the home's first load does not carry the map code. */
type Place = WeekMapPlace<Evento>;
export type WeekMapCanvasProps = { places: Place[]; origin: WeekMapPoint | null; regionRef: RefObject<HTMLDivElement | null> };

const PLACE_EVENTS_SHOWN = 5;
const PIN_ICON = createEventMarkerIcon("#C7F34A", "#10151F", 36, 46);
const USER_MARKER_URL = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="16" fill="#2455FF" opacity=".16"/><circle cx="17" cy="17" r="8" fill="#2455FF" stroke="#fff" stroke-width="3"/></svg>');
/** Same lime pin with a small dark count in the corner; the pin tip stays at the bottom centre, where Google anchors it. */
const groupIcons = new Map<number, { url: string }>();
/** Cached per count: the same icon object on every render, so Google never redraws a pin that did not change. */
const groupPinIcon = (count: number) => {
  const shown = Math.min(count, 10);
  const cached = groupIcons.get(shown);
  if (cached) return cached;
  const icon = makeGroupPinIcon(shown);
  groupIcons.set(shown, icon);
  return icon;
};
const makeGroupPinIcon = (count: number) => ({
  url:"data:image/svg+xml;charset=UTF-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="48" height="46" viewBox="0 0 48 46"><g transform="translate(6 0) scale(1.2857)"><path d="M14 1C7 1 1.5 6.5 1.5 13.5 1.5 23 14 34.5 14 34.5S26.5 23 26.5 13.5C26.5 6.5 21 1 14 1Z" fill="#C7F34A" stroke="#10151F" stroke-width="2"/><circle cx="14" cy="13" r="4.5" fill="#10151F"/></g><circle cx="38" cy="10" r="9" fill="#10151F" stroke="#C7F34A" stroke-width="2"/><text x="38" y="14" text-anchor="middle" font-family="Arial,sans-serif" font-size="${count > 9 ? 9 : 11}" font-weight="700" fill="#fff">${count > 9 ? "9+" : count}</text></svg>`),
});
const containerStyle = { width: "100%", height: "100%" } as const;
/** Drawn on the map canvas (no image over the page that would hold a one-finger scroll); one object, so no redraw per render. */
const MARKER_OPTIONS: google.maps.MarkerOptions = { optimized: true };
/** Shops, hospitals and other places stay out so the event pins are the only markers. */
const QUIET_POI: google.maps.MapTypeStyle = { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] };
const MAX_ZOOM = 15;
/** Pixels a finger may move between press and release and still count as a tap on a pin. */
const TAP_SLOP = 12;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The map itself (rendered only after the SDK loaded): lime pins, one per spot, and the card of the chosen pin.
 * "cooperative": one finger scrolls the page, two fingers (or Ctrl + wheel) move the map. Optimized markers draw on the
 * canvas, so a pin never puts an image over the page that would hold a one-finger scroll.
 */
export default function MapWithCard({ places, origin, regionRef }: WeekMapCanvasProps) {
  const { resolvedTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  const [map, setMap] = useState<google.maps.Map | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [fromKeyboard, setFromKeyboard] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const placeButtons = useRef(new Map<string, HTMLButtonElement>());
  const selected = places.find((place) => place.key === selectedKey) ?? null;
  const [initialCenter] = useState(() => (places[0] ? { lat: places[0].lat, lng: places[0].lng } : origin ?? { lat: -22.9, lng: -47.06 }));
  const options = useMemo<google.maps.MapOptions>(() => ({
    disableDefaultUI: true,
    keyboardShortcuts: false,
    clickableIcons: false,
    gestureHandling: "cooperative",
    backgroundColor: dark ? "#141820" : "#F3F5F4",
    styles: [...(dark ? DARK_MAP_STYLE : LIGHT_MAP_STYLE), QUIET_POI],
  }), [dark]);
  const userIcon = useMemo<google.maps.Icon>(() => ({ url: USER_MARKER_URL, anchor: new google.maps.Point(17, 17) }), []);

  // Frame every pin (and the visitor, when shared) with a margin; never closer than street level.
  // Keyed by the coordinates: a live list update with the same spots must not move a map the visitor is using.
  const fitKey = [...places, ...(origin ? [origin] : [])].map((point) => `${point.lat},${point.lng}`).join("|");
  useEffect(() => {
    if (!map || !fitKey) return;
    const points: WeekMapPoint[] = fitKey.split("|").map((pair) => { const [lat, lng] = pair.split(",").map(Number); return { lat, lng }; });
    if (points.length === 1) { map.setCenter(points[0]); map.setZoom(MAX_ZOOM); return; }
    const bounds = new google.maps.LatLngBounds();
    for (const point of points) bounds.extend(point);
    const listener = google.maps.event.addListenerOnce(map, "idle", () => { if ((map.getZoom() ?? 0) > MAX_ZOOM) map.setZoom(MAX_ZOOM); });
    map.fitBounds(bounds, 48);
    return () => listener.remove();
  }, [map, fitKey]);

  const close = useCallback(() => {
    const key = selectedKey;
    setSelectedKey(null);
    if (fromKeyboard && key) placeButtons.current.get(key)?.focus({ preventScroll: true });
  }, [selectedKey, fromKeyboard]);
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, close]);
  // The card opens below the map on phones: bring it into view, and give it the focus when a key opened it.
  useEffect(() => {
    if (!selectedKey) return;
    const card = cardRef.current;
    if (!card) return;
    card.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
    if (fromKeyboard) card.focus({ preventScroll: true });
  }, [selectedKey, fromKeyboard]);

  function choose(key: string, keyboard: boolean) {
    trackMarketing("home_map_pin_click");
    setFromKeyboard(keyboard);
    setSelectedKey(key);
  }
  // A swipe that starts on a pin is a scroll, not a tap: Google still reports it as a click when the page did not move.
  const press = useRef({ x: 0, y: 0, moved: 0 });
  function onPressStart(event: PointerEvent<HTMLDivElement>) { press.current = { x: event.clientX, y: event.clientY, moved: 0 }; }
  function onPressMove(event: PointerEvent<HTMLDivElement>) {
    const start = press.current;
    start.moved = Math.max(start.moved, Math.hypot(event.clientX - start.x, event.clientY - start.y));
  }
  function choosePin(key: string) {
    if (press.current.moved > TAP_SLOP) return;
    choose(key, false);
  }

  return <div className="relative mt-6">
    <div ref={regionRef} tabIndex={-1} role="region" aria-label={REGION_LABEL} className={REGION} onPointerDownCapture={onPressStart} onPointerMoveCapture={onPressMove}>
    <GoogleMap mapContainerStyle={containerStyle} center={initialCenter} zoom={13} options={options} onLoad={setMap} onUnmount={() => setMap(null)}>
      {places.map((place) => <Marker key={place.key} position={place} icon={place.events.length > 1 ? groupPinIcon(place.events.length) : PIN_ICON} title={place.events.length > 1 ? `${place.events.length} eventos: ${place.address}` : place.events[0].nome} zIndex={place.key === selectedKey ? 2 : 1} onClick={() => choosePin(place.key)} options={MARKER_OPTIONS} />)}
      {origin && <Marker position={origin} icon={userIcon} title="Você está aqui" clickable={false} zIndex={0} options={MARKER_OPTIONS} />}
    </GoogleMap>
    {/* Keyboard and screen readers: the pins as buttons, hidden until one of them gets the focus. */}
    <ul aria-label="Eventos no mapa" className="sr-only focus-within:not-sr-only focus-within:absolute focus-within:inset-x-2 focus-within:top-2 focus-within:z-20 focus-within:flex focus-within:max-h-[calc(100%-1rem)] focus-within:flex-wrap focus-within:gap-2 focus-within:overflow-y-auto focus-within:rounded-[16px] focus-within:bg-background/95 focus-within:p-2">
      {places.map((place) => <li key={place.key}>
        <button type="button" ref={(node) => { if (node) placeButtons.current.set(place.key, node); else placeButtons.current.delete(place.key); }} onClick={() => choose(place.key, true)} className={`${detailPill} max-w-full text-left`}>
          <MapPin aria-hidden="true" className="h-4 w-4 shrink-0" /><span className="truncate">{place.events.length > 1 ? `${place.events.length} eventos em ${place.address}` : `${place.events[0].nome}, ${weekMapDateLabel(place.events[0])}`}</span>
        </button>
      </li>)}
    </ul>
    </div>
    {selected && <PlaceCard cardRef={cardRef} place={selected} onClose={close} />}
  </div>;
}

type PlaceCardProps = { place: Place; onClose: () => void; cardRef: RefObject<HTMLDivElement | null> };
/** Card of a pin inside the block (no Google InfoWindow): below the map on phones, over its lower-left corner on desktop. */
function PlaceCard({ place, onClose, cardRef }: PlaceCardProps) {
  const single = place.events.length === 1 ? place.events[0] : null;
  const shown = place.events.slice(0, PLACE_EVENTS_SHOWN);
  const more = place.events.length - shown.length;
  async function copyAddress() {
    trackMarketing("home_map_copy_click");
    try { await navigator.clipboard.writeText(place.address); toast("Endereço copiado", { type: "success", toastId: "home-week-map-address" }); }
    catch { toast("Não foi possível copiar. Selecione o endereço na tela.", { type: "error", toastId: "home-week-map-address" }); }
  }
  const price = single ? weekMapPriceLabel(single) : null;
  return <div ref={cardRef} tabIndex={-1} role="group" aria-labelledby="home-week-map-card-title" className="z-10 mt-3 rounded-[22px] border border-border bg-card p-4 text-foreground shadow-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground max-md:relative md:absolute md:bottom-10 md:left-3 md:mt-0 md:max-h-[calc(100%-3.25rem)] md:w-[360px] md:overflow-y-auto">
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        {single
          ? <>
            <h3 id="home-week-map-card-title" className="break-words text-[17px] font-semibold leading-6">{single.nome}</h3>
            <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{weekMapDateLabel(single)}{price && <> · <span className="font-semibold text-foreground">{price}</span></>}</p>
          </>
          : <>
            <h3 id="home-week-map-card-title" className="text-[17px] font-semibold leading-6">{place.events.length} eventos neste local</h3>
          </>}
        <p className="mt-1 break-words text-sm leading-5 text-muted-foreground">{place.address}</p>
      </div>
      <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-foreground"><X aria-hidden="true" className="h-5 w-5" /></button>
    </div>
    {!single && <ul className="mt-3 divide-y divide-border">
      {shown.map((event) => {
        const eventPrice = weekMapPriceLabel(event);
        return <li key={event.id} className="flex min-w-0 items-center justify-between gap-3 py-2">
          <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold leading-5">{event.nome}</span><span className="block text-xs leading-5 text-muted-foreground">{weekMapDateLabel(event)}{eventPrice && ` · ${eventPrice}`}</span></span>
          <Link href={`/eventos/${event.id}`} onClick={() => trackMarketing("home_map_event_click")} className={`${detailCta} shrink-0 whitespace-nowrap px-4`}>Ver evento<span className="sr-only">: {event.nome}</span></Link>
        </li>;
      })}
    </ul>}
    {more > 0 && <a href={`/?q=${encodeURIComponent(place.address.slice(0, 100))}#home-discovery`} className={`${detailLink} mt-1 inline-flex min-h-11 items-center text-sm`}>+{more} no mesmo local</a>}
    <div className="mt-3 flex flex-wrap gap-2">
      {single && <Link href={`/eventos/${single.id}`} onClick={() => trackMarketing("home_map_event_click")} className={`${detailCta} flex-1 whitespace-nowrap`}>Ver evento<ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>}
      <a href={weekMapRouteUrl(place.address)} target="_blank" rel="noopener noreferrer" onClick={() => trackMarketing("home_map_route_click")} className={`${detailPill} flex-1 whitespace-nowrap`}><Navigation aria-hidden="true" className="h-4 w-4" />Como chegar<span className="sr-only"> no Google Maps (abre em nova aba)</span></a>
      <button type="button" onClick={() => void copyAddress()} className={`${detailPill} flex-1 whitespace-nowrap`}><Copy aria-hidden="true" className="h-4 w-4" />Copiar endereço</button>
    </div>
  </div>;
}
