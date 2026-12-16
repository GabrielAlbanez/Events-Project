import prisma from "@/lib/prisma";
import { publicEventSelect, toPublicEvent, type PublicEvent } from "@/lib/eventQueries";
import { cityUpcomingEventIds, requestDedupe } from "@/lib/services/cityPages";
import { REVEILLON_CITIES, isReveillonCitySlug, reveillonDayRange, reveillonYear, selectReveillonEvents, type ReveillonCitySlug } from "@/lib/reveillon";

export type ReveillonPage = { slug: ReveillonCitySlug; cityName: string; count: number; events: PublicEvent[] };

/**
 * Réveillon parties of a city (R1-R3 of the spec): the city page's upcoming events for that slug, narrowed to the
 * New Year window and a Réveillon keyword in the title. `now` is a parameter so the offline verify can fix the date.
 */
export async function getReveillonEvents(citySlug: string, now: Date): Promise<PublicEvent[]> {
  if (!isReveillonCitySlug(citySlug)) return [];
  const ids = await cityUpcomingEventIds(citySlug);
  if (ids.length === 0) return [];
  const rows = await prisma.events.findMany({
    where: { id: { in: ids }, status: "PUBLISHED", dataInicio: reveillonDayRange(reveillonYear(now)) },
    select: publicEventSelect,
  });
  return selectReveillonEvents(rows.map(toPublicEvent), now);
}

/**
 * One read per request, shared by the page, its metadata and the city strip, so every surface shows the same N.
 * null for a slug without a Réveillon page (the page answers 404). Database errors propagate to the caller.
 */
export const getReveillonPage = requestDedupe(async (slug: string): Promise<ReveillonPage | null> => {
  if (!isReveillonCitySlug(slug)) return null;
  const events = await getReveillonEvents(slug, new Date());
  return { slug, cityName: REVEILLON_CITIES[slug].name, count: events.length, events };
});

/** Number of parties for the sitemap and the city strip. Never throws: a failure counts as 0 (the link is left out). */
export async function countReveillonEvents(slug: string): Promise<number> {
  try {
    return (await getReveillonPage(slug))?.count ?? 0;
  } catch {
    return 0;
  }
}
