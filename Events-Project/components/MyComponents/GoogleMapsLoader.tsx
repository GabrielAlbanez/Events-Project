"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";

export type MapsStatus = { isLoaded: boolean; isLoading: boolean; error: string | null };
type MapsContextValue = MapsStatus & {
  enabled: boolean;
  configured: boolean;
  enableMaps: () => void;
  disableMaps: () => void;
  /** Event page "Ver mapa": loads the SDK on that event page only, without turning maps on for other events or screens. */
  requestEventMap: () => void;
  /** Home "Ver no mapa": loads the SDK for this visit of the home only; the main map keeps its consent card. */
  requestHomeMap: () => void;
  /** SDK status for the home week map (loaded by maps turned on or by requestHomeMap). */
  homeMap: MapsStatus;
};
const preferenceKey = "eventmap:maps-enabled";
const idle: MapsStatus = { isLoaded: false, isLoading: false, error: null };
export const GoogleMapsContext = createContext<MapsContextValue>({
  ...idle, enabled: false, configured: false,
  enableMaps: () => undefined, disableMaps: () => undefined, requestEventMap: () => undefined, requestHomeMap: () => undefined, homeMap: idle,
});
export const useGoogleMaps = () => useContext(GoogleMapsContext);
const Runtime = dynamic(() => import("./GoogleMapsRuntime"), { ssr: false });

export default function GoogleMapsLoader({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<MapsStatus>({ isLoaded: false, isLoading: true, error: null });
  // Path of the event page whose "Ver mapa" was tapped: opening another event from inside the site does not carry the request over.
  const [eventMapFor, setEventMapFor] = useState<string | null>(null);
  const eventPage = /^\/eventos\/[^/]+$/.test(pathname);
  const eventMapRequested = eventPage && eventMapFor === pathname;
  const needed = pathname === "/" || pathname === "/EventsCreated" || pathname === "/CriarEvento" || /^\/eventos\/[^/]+\/editar$/.test(pathname)
    || (eventPage && (enabled || eventMapRequested));
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  useEffect(() => {
    try { setEnabled(window.sessionStorage.getItem(preferenceKey) === "1"); }
    catch { /* A escolha continua disponível em memória quando o armazenamento está bloqueado. */ }
  }, []);
  const enableMaps = useCallback(() => {
    try { window.sessionStorage.setItem(preferenceKey, "1"); } catch { /* Preferência somente em memória. */ }
    setEnabled(true);
  }, []);
  const disableMaps = useCallback(() => {
    try { window.sessionStorage.removeItem(preferenceKey); } catch { /* Nenhuma preferência persistida. */ }
    setEnabled(false);
    // Desmontar o mapa não encerra os scripts do fornecedor já carregados.
    // A navegação completa inicia um documento novo sem o runtime do Google.
    window.location.reload();
  }, []);
  const requestEventMap = useCallback(() => setEventMapFor(pathname), [pathname]);
  // Home week map "Ver no mapa": valid while the visitor stays on the home; leaving it drops the request.
  const [homeMapAsked, setHomeMapAsked] = useState(false);
  const home = pathname === "/";
  useEffect(() => { if (!home) setHomeMapAsked(false); }, [home]);
  const requestHomeMap = useCallback(() => setHomeMapAsked(true), []);
  const homeMapRequested = home && homeMapAsked;
  const mainActive = needed && Boolean(apiKey) && (enabled || eventPage);
  const active = mainActive || (homeMapRequested && Boolean(apiKey));
  const unavailable: MapsStatus = { ...idle, error: needed && !apiKey ? "O mapa está indisponível no momento. Use a lista de eventos ou digite o endereço." : null };
  const value: MapsContextValue = {
    // Loaded only for the home week map: the other maps (main map included) see the SDK as off, as before.
    ...(mainActive ? status : unavailable),
    enabled, configured: Boolean(apiKey), enableMaps, disableMaps, requestEventMap, requestHomeMap,
    homeMap: active ? status : unavailable,
  };
  return <GoogleMapsContext.Provider value={value}>{active && apiKey && <Runtime apiKey={apiKey} onStatus={setStatus} />}{children}</GoogleMapsContext.Provider>;
}
