"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Copy, Map as MapIcon, Navigation } from "lucide-react";
import { toast } from "react-toastify";
import { useGoogleMaps } from "@/components/MyComponents/GoogleMapsLoader";
import { detailCard, detailPill } from "./surface";

const EventLocationMap = dynamic(() => import("./EventLocationMap"), { ssr: false });

type EventLocationCardProps = { address: string; name: string; rest: string; lat?: number | null; lng?: number | null; children?: ReactNode };

/** Decorative streets drawn here: no image, no SDK and no request to Google until the visitor asks for the map. */
function MapSketch() {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 600 180" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
    <g className="fill-emerald-600/[.14] dark:fill-emerald-400/[.1]"><path d="M36 20c40-14 96 4 102 44s-34 70-84 62S-4 34 36 20Z" /><path d="M418 96c34-22 104-10 116 28s-20 68-68 66-88-66-48-94Z" /></g>
    <g className="stroke-foreground/[.13]" fill="none" strokeLinecap="round"><path d="M-10 122C120 96 250 132 372 104s170-20 240-8" strokeWidth="9" /><path d="M214 -10c22 66-8 122 24 200" strokeWidth="9" /><path d="M446 -10c-14 60 16 130-8 200" strokeWidth="7" /></g>
    <g className="stroke-foreground/[.08]" fill="none" strokeWidth="2.5"><path d="M0 44h600M0 158h600M92 0v180M330 0v180M540 0v180" /><path d="M0 8l240 172M300 0l300 150M120 180L372 0" /></g>
  </svg>;
}

export function EventLocationCard({ address, name, rest, lat, lng, children }: EventLocationCardProps) {
  const { enabled, configured, isLoaded, error, requestEventMap } = useGoogleMaps();
  const pathname = usePathname();
  // Tied to the page like the loader's request, so a card kept alive across events never waits for a map nobody asked for.
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const asked = askedFor === pathname;
  const [focusOnMap, setFocusOnMap] = useState(false);
  const mapBoxRef = useRef<HTMLDivElement>(null);
  const showMap = asked || enabled;
  const coords = typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0) ? { lat, lng } : null;
  const point = coords ? `${coords.lat},${coords.lng}` : address;
  // Styled map through the SDK the main map uses; the plain Google embed stays as the fallback (no key, no coordinates or load error).
  const sdkMap = showMap && coords !== null && configured && !error;
  const sdkPending = sdkMap && !isLoaded;
  const mapReady = (sdkMap && isLoaded) || (showMap && !sdkMap);
  // "Ver mapa" disappears once tapped: move keyboard and screen reader focus to the map (or the fallback) instead of the page top.
  useEffect(() => {
    if (!focusOnMap || !mapReady) return;
    mapBoxRef.current?.focus({ preventScroll: true });
    setFocusOnMap(false);
  }, [focusOnMap, mapReady]);
  function askForMap() { setAskedFor(pathname); setFocusOnMap(true); requestEventMap(); }
  async function copyAddress() {
    try { await navigator.clipboard.writeText(address); toast("Endereço copiado", { type: "success", toastId: "event-address" }); }
    catch { toast("Não foi possível copiar. Selecione o endereço na tela.", { type: "error", toastId: "event-address" }); }
  }
  return <div className={`${detailCard} flex flex-col lg:row-span-2`} data-detail-card="local">
    <h2 className="sr-only">Local</h2>
    <div className="min-w-0"><span className="block break-words text-[17px] font-semibold leading-6">{name}</span>{rest && <span className="mt-0.5 block break-words text-sm leading-6 text-muted-foreground">{rest}</span>}</div>
    {/* Desktop: map beside the actions, so this card ends level with date + price. */}
    <div className="flex flex-1 flex-col lg:mt-4 lg:flex-row lg:gap-3">
      <div ref={mapBoxRef} tabIndex={-1} role={showMap ? "region" : undefined} aria-label={showMap ? `Mapa do local: ${name}` : undefined} className="relative min-h-[128px] flex-1 max-lg:mt-4 overflow-hidden rounded-[14px] bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
        {sdkMap && isLoaded && coords
          ? <EventLocationMap lat={coords.lat} lng={coords.lng} name={name} />
          : showMap && !sdkMap
          ? <iframe title={`Mapa: ${name}`} src={`https://www.google.com/maps?q=${encodeURIComponent(point)}&z=15&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="absolute inset-0 h-full min-h-[200px] w-full lg:min-h-0 border-0" />
          : <>
            <MapSketch />
            <svg aria-hidden="true" viewBox="0 0 32 40" className="absolute left-1/2 top-[14px] h-11 w-9 -translate-x-1/2 drop-shadow-[0_4px_6px_rgb(0_0_0/0.35)]"><path d="M16 1C7.7 1 1 7.6 1 15.7 1 26.6 16 39 16 39s15-12.4 15-23.3C31 7.6 24.3 1 16 1Z" className="fill-cta stroke-cta-foreground" strokeWidth="1.5" /><circle cx="16" cy="15.5" r="5.5" className="fill-cta-foreground" /></svg>
            {sdkPending
              ? <span role="status" className={`${detailPill} pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap`}><MapIcon aria-hidden="true" className="h-4 w-4" />Carregando mapa…</span>
              : <button type="button" onClick={askForMap} className={`${detailPill} absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap`}><MapIcon aria-hidden="true" className="h-4 w-4" />Ver mapa<span className="sr-only"> do Google aqui na página</span></button>}
          </>}
        {showMap && <span aria-hidden="true" className="block h-[200px] lg:h-[168px]" />}
      </div>
      <div className="lg:w-[208px] lg:shrink-0">
        <div className="flex flex-wrap gap-2 max-lg:mt-3 lg:flex-col lg:flex-nowrap">
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`} target="_blank" rel="noopener noreferrer" className={`${detailPill} flex-1 whitespace-nowrap lg:flex-none`}><Navigation aria-hidden="true" className="h-4 w-4" />Como chegar<span className="sr-only"> no Google Maps (abre em nova aba)</span></a>
          <button type="button" onClick={() => void copyAddress()} className={`${detailPill} flex-1 whitespace-nowrap max-sm:px-3 lg:flex-none`}><Copy aria-hidden="true" className="h-4 w-4" />Copiar endereço</button>
        </div>
        {children && <div className="mt-1 -mb-2">{children}</div>}
      </div>
    </div>
  </div>;
}
