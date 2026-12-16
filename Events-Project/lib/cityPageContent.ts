import { cityShortName } from "@/lib/citySlug";

/** Pure text and links of the city pages, kept out of the page module so they can be tested offline. */

export const cityPath = (slug: string) => "/cidades/" + encodeURIComponent(slug);
/** The city's weekend page ("Este fim de semana" chip, share link). */
export const cityWeekendPath = (slug: string) => cityPath(slug) + "/fim-de-semana";
const eventPath = (id: string) => "/eventos/" + encodeURIComponent(id);

/**
 * Home with the filter already applied. Uses only parameters the home already reads: the city goes in `q`
 * (the home search matches the address), the period in `periodo` and free events in `gratis=1`.
 */
export function homeFilterHref(city: string, filter: { periodo?: "hoje" | "fim-de-semana"; gratis?: boolean }): string {
  const query = new URLSearchParams({ q: cityShortName(city) });
  if (filter.periodo) query.set("periodo", filter.periodo);
  if (filter.gratis) query.set("gratis", "1");
  return `/?${query.toString()}#home-discovery`;
}

export function cityTitle(name: string): string {
  return `Eventos em ${name} | EventMap`;
}

/** Real count only: the number always comes from the published upcoming events of the city. */
export function cityDescription(page: { name: string; count: number }): string {
  const label = page.count === 1 ? "evento futuro" : "eventos futuros";
  return `${page.count} ${label} em ${page.name}: shows, festas, cursos e mais. Veja datas, locais e ingressos.`;
}

/** schema.org ItemList with one entry per listed event, each pointing to /eventos/{id}. */
export function cityItemList(page: { name: string; events: ReadonlyArray<{ id: string; nome: string }> }, base: URL | null) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `Eventos em ${page.name}`,
    numberOfItems: page.events.length,
    itemListElement: page.events.map((event, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: base ? new URL(eventPath(event.id), base).href : eventPath(event.id),
      name: event.nome,
    })),
  };
}

/** JSON for a <script type="application/ld+json">: `<` is escaped so no text can close the script tag. */
export function jsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
