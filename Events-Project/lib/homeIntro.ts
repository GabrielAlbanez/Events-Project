/**
 * Home entrance animation. An inline <head> script marks <html data-home-intro="play"> on the first
 * real load of "/" in each tab and clears it after the intro; CSS animates only under that mark,
 * so client navigation, later visits and pages without JavaScript render static.
 */
export const HOME_INTRO_ATTRIBUTE = "data-home-intro";
export const HOME_INTRO_STORAGE_KEY = "eventmap:home-intro";
export const HOME_INTRO_CLEAR_MS = 2000;

/** Self-contained, runs before the page paints. Blocked storage still plays the intro. */
export const homeIntroScript = `(function(){try{if(window.location.pathname!=="/")return;var seen=false;try{seen=sessionStorage.getItem(${JSON.stringify(HOME_INTRO_STORAGE_KEY)})==="1";sessionStorage.setItem(${JSON.stringify(HOME_INTRO_STORAGE_KEY)},"1")}catch(e){}if(seen)return;var root=document.documentElement;root.setAttribute(${JSON.stringify(HOME_INTRO_ATTRIBUTE)},"play");setTimeout(function(){root.removeAttribute(${JSON.stringify(HOME_INTRO_ATTRIBUTE)})},${HOME_INTRO_CLEAR_MS})}catch(e){}})();`;

export function isHomeIntroPlaying(): boolean {
  return typeof document !== "undefined" && document.documentElement.getAttribute(HOME_INTRO_ATTRIBUTE) === "play";
}

/** Count-up frame for the home figures: integer value eased with 1-(1-t)^3, reaching `target` once `elapsedMs >= durationMs`. */
export function countUpValue(target: number, elapsedMs: number, durationMs: number): number {
  if (!(durationMs > 0) || elapsedMs >= durationMs) return target;
  const progress = Math.max(0, elapsedMs) / durationMs;
  const value = Math.round(target * (1 - Math.pow(1 - progress, 3)));
  return target >= 0 ? Math.min(target, value) : Math.max(target, value);
}
