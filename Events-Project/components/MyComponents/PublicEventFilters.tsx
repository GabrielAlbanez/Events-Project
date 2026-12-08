"use client";

import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Evento } from "@/types";
import { useGoogleMaps } from "./GoogleMapsLoader";
import { GoogleMapsPreference } from "./GoogleMapsPreference";

export type DiscoveryFilter = { category: string; free: boolean; maxPrice: string; radius: string; origin: {lat:number;lng:number} | null; travelMinutes: number | null; travelDurations: Record<string, number> };
export const emptyDiscoveryFilter: DiscoveryFilter = {category:'',free:false,maxPrice:'',radius:'',origin:null,travelMinutes:null,travelDurations:{}};

export function filterDiscovery(events: Evento[], filter: DiscoveryFilter) {
 return events.filter(event => { if(filter.category && event.category!==filter.category)return false;if(filter.free && !event.isFree)return false;if(filter.maxPrice && !event.isFree && (event.priceCents==null || event.priceCents<=0 || event.priceCents>Number(filter.maxPrice)*100))return false;if(filter.radius && filter.origin){if(event.lat==null || event.lng==null)return false;const rad=(value:number)=>value*Math.PI/180;const dlat=rad(event.lat-filter.origin.lat),dlng=rad(event.lng-filter.origin.lng);const a=Math.sin(dlat/2)**2+Math.cos(rad(filter.origin.lat))*Math.cos(rad(event.lat))*Math.sin(dlng/2)**2;const distance=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));if(distance>Number(filter.radius))return false;}if(filter.travelMinutes !== null && (filter.travelDurations[event.id] == null || filter.travelDurations[event.id] > filter.travelMinutes))return false;return true; });
}

type RouteMatrixLibrary = { RouteMatrix: { computeRouteMatrix: (request: { origins: Array<{lat:number;lng:number}>; destinations: Array<{lat:number;lng:number}>; travelMode: "DRIVING"; fields: string[] }) => Promise<{ matrix: { rows: Array<{ items: Array<{ condition: string; durationMillis?: number }> }> } }> } };
class TravelFilterError extends Error {}
const routesUnavailableMessage = "Não foi possível calcular trajetos. Verifique se a Routes API e o faturamento do Google Maps estão habilitados.";
function directDistance(origin: {lat:number;lng:number}, event: Evento) {
 const latitude = event.lat ?? 0;
 const longitude = event.lng ?? 0;
 return (latitude-origin.lat)**2 + ((longitude-origin.lng)*Math.cos(origin.lat*Math.PI/180))**2;
}

type PublicEventFiltersProps = {
 events: Evento[];
 value: DiscoveryFilter;
 onChange: (value: DiscoveryFilter) => void;
 onOpen?: () => void;
 /** Below sm, collapse to a "Filtros" pill that fits a toolbar row and spans the row when open. From sm up nothing changes. */
 compact?: boolean;
 /** "panel" renders the fields without the collapsible summary (for a popover that owns the toggle) and leaves out
  *  the category select, which that toolbar already offers as pills. Default "details" keeps the original accordion.
  *  "sheet" is "panel" for the phone bottom sheet, minus its "Limpar filtros" link: the sheet footer owns clearing. */
 variant?: "details" | "panel" | "sheet";
};

export default function PublicEventFilters({ events, value, onChange, onOpen, compact = false, variant = "details" }: PublicEventFiltersProps) {
 const [locationMessage, setLocationMessage] = useState("");
 const [travelChoice, setTravelChoice] = useState("");
 const [travelLoading, setTravelLoading] = useState(false);
 const [travelMessage, setTravelMessage] = useState("");
 const { isLoaded: mapsLoaded, enabled: mapsEnabled } = useGoogleMaps();
 const generation = useRef(0);
 const currentValue = useRef(value);
 // Latest-value ref (idempotent during render). A pending location/travel reply is stale when the
 // generation moved or when the filters it was started with are no longer the current ones.
 currentValue.current = value;
 const isCurrent = (request: number, startedWith: DiscoveryFilter) => request === generation.current && currentValue.current === startedWith;
 useEffect(() => () => { generation.current++; }, []);
 const eventSignature = events.map((event) => `${event.id}:${event.lat ?? ""}:${event.lng ?? ""}`).join("|");
 const previousEventSignature = useRef(eventSignature);
 useEffect(() => {
  if (previousEventSignature.current !== eventSignature) {
   generation.current++;
   setTravelLoading(false);
   previousEventSignature.current = eventSignature;
   if (value.travelMinutes !== null) {
    onChange({ ...value, travelMinutes: null, travelDurations: {} });
    setTravelMessage("A lista de eventos mudou. Calcule novamente o tempo de viagem.");
   }
  }
 }, [eventSignature, value, onChange]);
 const categories = Array.from(new Set(events.map(event => event.category).filter((category): category is NonNullable<Evento["category"]> => Boolean(category))));
 const input = "min-h-11 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/20   ";
 function changeOtherFilter(next: DiscoveryFilter) {
  generation.current++;
  setTravelLoading(false);
  onChange({ ...next, travelMinutes: null, travelDurations: {} });
  if (value.travelMinutes !== null) setTravelMessage("Os filtros mudaram. Calcule novamente o tempo de viagem.");
 }

 async function calculateTravel() {
  if (!travelChoice) { onChange({ ...value, travelMinutes: null, travelDurations: {} }); setTravelMessage(""); return; }
  const request = ++generation.current, startedWith = value;
  setTravelLoading(true);
  setTravelMessage("");
  try {
   if (!mapsLoaded || !window.google?.maps) throw new TravelFilterError("O mapa está indisponível. Verifique a conexão e tente novamente.");
   if (!navigator.geolocation) throw new TravelFilterError("Este navegador não oferece localização.");
   const location = await new Promise<{lat:number;lng:number}>((resolve,reject) => navigator.geolocation.getCurrentPosition(
    (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
    () => reject(new TravelFilterError("Permita o acesso à sua localização para calcular o tempo de viagem.")),
    { timeout: 10000, maximumAge: 60000 }
   ));
   const candidates = filterDiscovery(events, { ...value, travelMinutes: null, travelDurations: {} }).filter((event) => event.lat != null && event.lng != null).sort((a,b) => directDistance(location,a)-directDistance(location,b)).slice(0,25);
   if (!isCurrent(request, startedWith)) return;
   if (candidates.length === 0) throw new TravelFilterError("Nenhum evento com localização está disponível para o cálculo.");
   let matrix: Awaited<ReturnType<RouteMatrixLibrary["RouteMatrix"]["computeRouteMatrix"]>>["matrix"];
   try {
    const { RouteMatrix } = await google.maps.importLibrary("routes") as unknown as RouteMatrixLibrary;
    const matrixRequest = RouteMatrix.computeRouteMatrix({
     origins: [location],
     destinations: candidates.map((event) => ({ lat: event.lat!, lng: event.lng! })),
     travelMode: "DRIVING",
     fields: ["condition", "durationMillis"],
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { ({ matrix } = await Promise.race([matrixRequest, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new TravelFilterError("O cálculo demorou demais. Tente novamente.")), 15000); })])); }
    finally { if (timer) clearTimeout(timer); }
   } catch {
    throw new TravelFilterError(routesUnavailableMessage);
   }
   const durations: Record<string,number> = {};
   if (!isCurrent(request, startedWith)) return;
   matrix.rows[0]?.items.forEach((item,index) => {
    if (item.condition === "ROUTE_EXISTS" && item.durationMillis != null) durations[candidates[index].id] = Math.ceil(item.durationMillis/60000);
   });
   onChange({ ...currentValue.current, origin: location, travelMinutes: Number(travelChoice), travelDurations: durations });
   setTravelMessage(`Tempo de carro calculado para ${candidates.length} evento${candidates.length === 1 ? "" : "s"} mais próximo${candidates.length === 1 ? "" : "s"}.${events.length > candidates.length ? " Os demais não entram neste filtro." : ""}`);
  } catch (error) {
   if (!isCurrent(request, startedWith)) return;
   setTravelMessage(error instanceof TravelFilterError ? error.message : routesUnavailableMessage);
  } finally {
   // Only a newer request owns the spinner; a filter change made outside must not leave it stuck.
   if (request === generation.current) setTravelLoading(false);
  }
 }

 const activeFilters = [value.category, value.free, value.maxPrice, value.radius, value.travelMinutes !== null].filter(Boolean).length;
 const panel = variant === "panel" || variant === "sheet";
 const sheet = variant === "sheet";
 const fields = (
  <>
   <div className={(panel ? "" : "mt-4 border-t border-border pt-4 ") + "grid min-w-0 gap-4 sm:grid-cols-2"}>
    {!panel && <label className="grid min-w-0 gap-2 text-xs font-semibold text-foreground">
     Categoria
     <select className={input} value={value.category} onChange={event => changeOtherFilter({ ...value, category: event.target.value })}>
      <option value="">Todas</option>
      {categories.map(category => <option key={category} value={category}>{category}</option>)}
     </select>
    </label>}

    <label className={"grid min-w-0 gap-2 text-xs font-semibold text-foreground" + (panel ? " sm:col-span-2" : "")}>
     Preço máximo (R$)
     <input className={input} type="number" min="0" value={value.maxPrice} placeholder="Sem limite" onChange={event => changeOtherFilter({ ...value, maxPrice: event.target.value })} />
    </label>

    <label className={"flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm font-medium sm:col-span-2 " + (value.free ? "border-cta-foreground/15 bg-cta text-cta-foreground" : "border-border bg-card text-foreground")}>
     <input className="h-4 w-4 shrink-0 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" type="checkbox" checked={value.free} onChange={event => changeOtherFilter({ ...value, free: event.target.checked })} />
     Somente gratuitos
    </label>

    <div className="min-w-0 space-y-2 sm:col-span-2">
     <label className="grid min-w-0 gap-2 text-xs font-semibold text-foreground">
      Perto de mim
      <select className={input} value={value.radius} onChange={event => {
       const radius = event.target.value;
       if (!radius) { changeOtherFilter({ ...value, radius: "" }); return; }
       if (value.origin) { changeOtherFilter({ ...value, radius }); return; }
       changeOtherFilter({ ...value, radius });
       setLocationMessage("Para aplicar a distância, escolha Usar minha localização.");
      }}>
       <option value="">Qualquer distância</option>
       <option value="5">Até 5 km</option>
       <option value="10">Até 10 km</option>
       <option value="25">Até 25 km</option>
       <option value="50">Até 50 km</option>
      </select>
     </label>
     {value.radius && !value.origin && <button type="button" className="min-h-11 rounded-lg px-2 text-sm font-semibold text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => {
       const radius = value.radius;
       if (!navigator.geolocation) { setLocationMessage("Este navegador não oferece localização. Use os outros filtros."); return; }
       setLocationMessage("Obtendo localização...");
       const request = ++generation.current, startedWith = value;
       navigator.geolocation.getCurrentPosition(position => {
        if (!isCurrent(request, startedWith)) return;
        setLocationMessage("Localização aplicada ao filtro.");
        changeOtherFilter({ ...currentValue.current, radius, origin: { lat: position.coords.latitude, lng: position.coords.longitude } });
       }, () => {
        if (!isCurrent(request, startedWith)) return;
        changeOtherFilter({ ...currentValue.current, radius: "" });
        setLocationMessage("Não foi possível obter a localização. Permita o acesso no navegador ou use os outros filtros.");
       }, { timeout: 10000, maximumAge: 60000 });
      }}>Usar minha localização</button>}
     <p className="text-xs leading-relaxed text-muted-foreground">Sua localização é solicitada ao escolher Usar minha localização. A distância é calculada neste navegador. Eventos sem coordenadas não entram nesse filtro.</p>
    </div>
    <div className="space-y-3 border-t border-border pt-4 sm:col-span-2">
      {!mapsEnabled && <GoogleMapsPreference compact />}
      <label htmlFor="travel-time-filter" className="grid gap-2 text-xs font-semibold text-foreground">Tempo de carro a partir de mim
        <select id="travel-time-filter" className={input} value={travelChoice} onChange={(event) => { generation.current++; setTravelLoading(false); setTravelChoice(event.target.value); }}>
          <option value="">Sem filtro de tempo</option><option value="15">Até 15 minutos</option><option value="30">Até 30 minutos</option><option value="60">Até 1 hora</option>
        </select>
      </label>
      <button type="button" disabled={travelLoading || Boolean(travelChoice && !mapsLoaded)} onClick={() => void calculateTravel()} className="min-h-11 w-full rounded-xl border border-primary/30 bg-primary/10 px-4 text-sm font-semibold text-brand hover:bg-primary/15 disabled:opacity-50">{travelLoading ? "Calculando trajetos..." : travelChoice ? "Usar minha localização e calcular viagem" : "Remover filtro de tempo"}</button>
      <p className="text-xs leading-relaxed text-muted-foreground">Ao calcular, sua localização e os destinos são enviados ao Google. Ative o mapa para usar esse recurso. Até 25 eventos próximos são considerados por vez.</p>
      {travelMessage && <p role="status" className="text-xs text-foreground">{travelMessage}</p>}
    </div>
   </div>
   {locationMessage && <p role="status" className="mt-3 text-xs text-muted-foreground">{locationMessage}</p>}
   {!sheet && <button className="mt-4 rounded-md text-sm font-semibold text-brand underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" type="button" onClick={() => { generation.current++; setTravelLoading(false); onChange(emptyDiscoveryFilter); setLocationMessage(""); setTravelChoice(""); setTravelMessage(""); }}>Limpar filtros</button>}
  </>
 );
 if (panel) return <div className="min-w-0">{fields}</div>;
 return (
  <details onToggle={event => { if (event.currentTarget.open) onOpen?.(); }} className={compact ? "group min-w-0 open:order-last open:basis-full open:rounded-2xl open:border open:border-border open:bg-card open:p-3 sm:rounded-2xl sm:border sm:border-border sm:bg-card sm:p-4 sm:open:p-4" : "group rounded-2xl border border-border bg-card p-4"}>
   <summary className={compact ? "flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground marker:hidden group-open:border-transparent group-open:px-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-0 sm:rounded-md sm:border-0 sm:bg-transparent sm:px-0 sm:group-open:px-0 [&::-webkit-details-marker]:hidden" : "flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-foreground marker:hidden focus-visible:rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"}>
    {compact && <span className="flex items-center gap-2 sm:hidden"><SlidersHorizontal aria-hidden="true" className="h-4 w-4 text-brand" />Filtros{activeFilters > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">{activeFilters}<span className="sr-only"> {activeFilters === 1 ? "filtro ativo" : "filtros ativos"}</span></span>}</span>}
    <span aria-hidden="true" className={(compact ? "hidden sm:inline " : "") + "text-brand transition-transform group-open:rotate-90"}>▸</span>
    <span className={compact ? "hidden sm:inline" : undefined}>Mais filtros</span>
    <span className={(compact ? "hidden sm:inline " : "") + "ml-auto text-xs font-normal text-muted-foreground"}>Categoria, preço e localização</span>
   </summary>
   {fields}
  </details>
 );
}
