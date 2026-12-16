import type { ListingOgImageProps } from "@/lib/og/listingOgImage";
import { shareDateLabel } from "@/lib/shareText";

/**
 * Share preview of /cidades/[slug]: pure text rules (count line, next events, fallbacks), kept apart from the
 * image route so they can be tested offline without rendering a PNG.
 */

export const CITY_OG_MAX_ITEMS = 3;

export type CityOgEvent = { nome: string; dataInicio: string; startTime?: string | null };
export type CityOgPage = { name: string; count: number; events: ReadonlyArray<CityOgEvent> };
export type CityOgContent = { data: Omit<ListingOgImageProps, "fallback"> | null; fallback: string };

const LOWERCASE_WORDS = new Set(["de", "da", "do", "das", "dos", "e"]);

/** "sao-jose-dos-campos-sp" → "Sao Jose dos Campos, SP". Only used when the city data could not be read. */
export function cityNameFromSlug(slug: string): string {
  const parts = slug.split("-").filter(Boolean);
  const uf = parts.length > 1 ? parts.pop()?.toUpperCase() : undefined;
  const words = parts.map((word, index) => (index > 0 && LOWERCASE_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)));
  return uf ? `${words.join(" ")}, ${uf}` : words.join(" ");
}

/** "1 evento futuro" / "16 eventos futuros": the same number the page description shows. */
export const futureEventsLabel = (count: number) => `${count} ${count === 1 ? "evento futuro" : "eventos futuros"}`;

/**
 * R2/R3: city name, real count and the next 3 events (already earliest first in the page data). A city with no
 * event shows an invitation instead of a zero; `null` (lookup failed) gives the fallback card: brand + city name.
 */
export function cityOgProps(page: CityOgPage | null, slug: string): CityOgContent {
  const fallback = `Eventos em ${page?.name ?? cityNameFromSlug(slug)}`;
  if (!page) return { data: null, fallback };
  if (page.count <= 0 || page.events.length === 0) return { data: { title: page.name, subtitle: "Veja a agenda no EventMap", items: [] }, fallback };
  return {
    data: {
      title: page.name,
      subtitle: futureEventsLabel(page.count),
      items: page.events.slice(0, CITY_OG_MAX_ITEMS).map(event => ({ name: event.nome, when: shareDateLabel(event.dataInicio, event.startTime) })),
    },
    fallback,
  };
}
