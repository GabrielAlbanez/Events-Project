import type { MetadataRoute } from "next";
import prisma from "@/lib/prisma";
import { publicSiteUrl } from "@/lib/publicUrl";
import { listCityIndex, type CityIndexItem } from "@/lib/services/cityPages";
import { cityPath } from "@/lib/cityPageContent";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = publicSiteUrl();
  const [events, cities] = await Promise.all([
    prisma.events.findMany({
      where: { status: "PUBLISHED" },
      select: { id: true, userId: true, user: { select: { role: true } } },
      orderBy: { id: "asc" },
    }),
    // City pages are extra: if their list cannot be read, the rest of the sitemap is still served.
    listCityIndex().catch((): CityIndexItem[] => []),
  ]);
  const promoters = Array.from(new Set(events.flatMap(event =>
    event.userId && (event.user?.role === "ADMIN" || event.user?.role === "PROMOTER") ? [event.userId] : [])));
  const pages: MetadataRoute.Sitemap = ["/", "/EventsCreated", "/conheca", "/cidades",
    ...events.flatMap(event => {
      const path = "/eventos/" + encodeURIComponent(event.id);
      return [path, path + "/comunidade"];
    }),
    ...promoters.map(id => "/promotores/" + encodeURIComponent(id))]
    .map(path => ({ url: new URL(path, origin).href }));
  return pages.concat(cities.map(city => ({ url: new URL(cityPath(city.slug), origin).href, lastModified: city.lastModified })));
}
