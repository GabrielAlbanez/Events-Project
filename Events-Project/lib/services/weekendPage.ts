import type { PublicEvent } from "@/lib/eventQueries";
import { cityShortName } from "@/lib/citySlug";
import { getCityPage } from "@/lib/services/cityPages";
import { groupWeekendDays, saoPauloWallClock, selectWeekendEvents, weekendWindow, type WeekendDay, type WeekendWindow } from "@/lib/weekendPage";

export type WeekendPage = {
  /** "Campinas, SP" (city page name) and "Campinas" (titles). */
  name: string;
  short: string;
  slug: string;
  window: WeekendWindow;
  count: number;
  events: PublicEvent[];
  byDay: WeekendDay<PublicEvent>[];
};

/**
 * The weekend of a city (R1-R3): the city page's own events (same source and cache as /cidades/[slug], at most 60),
 * narrowed by the home's weekend rule. null when the city has no page (the route answers 404). The weekend is
 * computed from `now` on every call, never frozen at build time. Database errors propagate to the caller.
 */
export async function getWeekendPage(slug: string, now: Date): Promise<WeekendPage | null> {
  const city = await getCityPage(slug);
  if (!city) return null;
  const window = weekendWindow(saoPauloWallClock(now));
  const events = selectWeekendEvents(city.events, now);
  return { name: city.name, short: cityShortName(city.name), slug: city.slug, window, count: events.length, events, byDay: groupWeekendDays(events, window) };
}
