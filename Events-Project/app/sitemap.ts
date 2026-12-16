import type { MetadataRoute } from "next";
import prisma from "@/lib/prisma";
import { publicSiteUrl } from "@/lib/publicUrl";
import { listCityIndex, type CityIndexItem } from "@/lib/services/cityPages";
import { cityPath } from "@/lib/cityPageContent";
import { countReveillonEvents } from "@/lib/services/reveillonPage";
import { REVEILLON_CITIES, reveillonPath, type ReveillonCitySlug } from "@/lib/reveillon";

export const dynamic = "force-dynamic";

/** Newest real date, or undefined: a page without a real date gets no lastModified (never the build or request time). */
function newest(dates: (Date | string | null | undefined)[]): string | undefined {
  const times = dates.map(date => (date ? new Date(date).getTime() : NaN)).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toISOString() : undefined;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicSiteUrl();
  const reveillonSlugs = Object.keys(REVEILLON_CITIES) as ReveillonCitySlug[];
  const [events, cities, reveillonCounts] = await Promise.all([
    prisma.events.findMany({
      where: { status: "PUBLISHED" },
      select: { id: true, userId: true, updatedAt: true, user: { select: { role: true } } },
      orderBy: { id: "asc" },
    }),
    // City pages are extra: if their list cannot be read, the rest of the sitemap is still served.
    listCityIndex().catch((): CityIndexItem[] => []),
    // Réveillon pages only while they list a party: after New Year they drop out by themselves (never throws).
    Promise.all(reveillonSlugs.map(slug => countReveillonEvents(slug))),
  ]);
  const entry = (path: string, lastModified?: string): MetadataRoute.Sitemap[number] =>
    ({ url: new URL(path, origin).href, ...(lastModified ? { lastModified } : {}) });
  // Organizer pages list their published events: their date is the newest update among those events.
  // Admin-held events are "Curadoria EventMap" imports, so the admin account is not listed as an organizer.
  const promoterDates = new Map<string, (Date | string | null | undefined)[]>();
  for (const event of events) {
    if (!event.userId || event.user?.role !== "PROMOTER") continue;
    promoterDates.set(event.userId, [...(promoterDates.get(event.userId) ?? []), event.updatedAt]);
  }
  // Home and agenda show the published catalog; the city index shows the city pages.
  const catalogDate = newest(events.map(event => event.updatedAt));
  return [
    entry("/", catalogDate),
    entry("/EventsCreated", catalogDate),
    entry("/conheca"),
    entry("/cidades", newest(cities.map(city => city.lastModified))),
    ...events.flatMap(event => {
      const path = "/eventos/" + encodeURIComponent(event.id);
      // The community page changes with its posts, which have no single date here: no lastModified.
      return [entry(path, newest([event.updatedAt])), entry(path + "/comunidade")];
    }),
    ...Array.from(promoterDates, ([id, dates]) => entry("/promotores/" + encodeURIComponent(id), newest(dates))),
    ...cities.map(city => entry(cityPath(city.slug), city.lastModified)),
    ...reveillonSlugs.filter((_, index) => reveillonCounts[index] > 0).map(slug => entry(reveillonPath(slug))),
  ];
}
