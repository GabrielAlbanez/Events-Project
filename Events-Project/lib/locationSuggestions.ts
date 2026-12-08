/**
 * Agenda suggestions for the home "Local ou cidade" field: cities, neighborhoods and streets taken from the
 * addresses of the events already loaded (no network, no Google). Pure, so the server tests can run it.
 */
import { eventCity, resolveCity } from "@/lib/eventCity";

export type AgendaSuggestion = {
  kind: "city" | "place";
  /** Text shown in the list, e.g. "Campinas, SP" or "Taquaral". */
  label: string;
  /** City of a neighborhood/street ("Campinas, SP"); null for cities. */
  detail: string | null;
  /** Text the search runs with once picked. */
  query: string;
  /** Real number of loaded events behind the suggestion. */
  count: number;
};

export const AGENDA_SUGGESTION_MIN_CHARS = 2;
export const AGENDA_SUGGESTION_LIMIT = 6;

/** Lowercase, no accents, punctuation as spaces: "São Paulo, SP" → "sao paulo sp". */
export function normalizeLocation(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
}

/** True when the query starts a word of the label (accents and case ignored): "camp" matches "Campinas, SP". */
function matchesWordStart(label: string, query: string): boolean {
  return ` ${normalizeLocation(label)}`.includes(` ${query}`);
}

/** Neighborhood and street of an address, without numbers, ZIP codes, city or UF. */
function placesOf(address: string, city: string | null): string[] {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const cityName = city ? normalizeLocation(city.slice(0, city.lastIndexOf(", "))) : "";
  const found: string[] = [];
  const street = parts[0]?.split(" - ")[0]?.trim();
  // "Campinas, SP" (no street) would list the city again as a place.
  if (street && /[a-zA-ZÀ-ÿ]{3}/.test(street) && !/\d/.test(street) && normalizeLocation(street) !== cityName) found.push(street);
  for (const part of parts.slice(0, -1)) {
    const segments = part.split(" - ").map((segment) => segment.trim());
    if (segments.length < 2) continue;
    const district = segments[segments.length - 1];
    // "1313 - Bl A - Taquaral" → "Taquaral"; skips UF ("Campinas - SP"), numbers and short codes ("Bl A").
    if (/^[A-Z]{2}$/.test(district) || /\d/.test(district) || district.length < 3 || /^(bl|bloco|apto?|sala|casa|lote)\b/i.test(district)) continue;
    if (normalizeLocation(district) === cityName) continue;
    found.push(district);
  }
  return Array.from(new Set(found));
}

/**
 * Up to `limit` agenda suggestions for the typed text, most events first (cities before places on a tie).
 * Fewer than AGENDA_SUGGESTION_MIN_CHARS letters → none.
 */
export function locationSuggestions(
  events: ReadonlyArray<{ endereco?: string | null }>,
  text: string,
  limit = AGENDA_SUGGESTION_LIMIT,
): AgendaSuggestion[] {
  const query = normalizeLocation(text);
  if (query.replace(/\s/g, "").length < AGENDA_SUGGESTION_MIN_CHARS) return [];
  const known = new Set(events.map((event) => eventCity(event.endereco)).filter((name): name is string => Boolean(name)));
  const cities = new Map<string, number>();
  const places = new Map<string, { label: string; detail: string | null; count: number }>();
  for (const event of events) {
    const address = event.endereco?.trim();
    if (!address) continue;
    const city = resolveCity(eventCity(address), known);
    if (city) cities.set(city, (cities.get(city) ?? 0) + 1);
    for (const place of placesOf(address, city)) {
      const key = `${normalizeLocation(place)}|${city ?? ""}`;
      const current = places.get(key);
      if (current) current.count += 1;
      else places.set(key, { label: place, detail: city, count: 1 });
    }
  }
  const suggestions: AgendaSuggestion[] = [
    ...Array.from(cities.entries()).filter(([name]) => matchesWordStart(name, query)).map(([name, count]): AgendaSuggestion => ({ kind: "city", label: name, detail: null, query: name, count })),
    ...Array.from(places.values()).filter((place) => matchesWordStart(place.label, query)).map((place): AgendaSuggestion => ({ kind: "place", label: place.label, detail: place.detail, query: place.label, count: place.count })),
  ];
  return suggestions
    .sort((a, b) => b.count - a.count || (a.kind === b.kind ? 0 : a.kind === "city" ? -1 : 1) || a.label.localeCompare(b.label, "pt-BR"))
    .slice(0, Math.max(0, limit));
}

/**
 * Agenda city for a Google address ("Campinas - SP, Brasil" or "Taquaral, Campinas - SP, Brasil" → "Campinas, SP"),
 * or null when no loaded event is in that city.
 */
export function agendaCityFor(address: string, cities: ReadonlyArray<string>): string | null {
  const city = eventCity(address);
  if (!city) return null;
  const wanted = normalizeLocation(city);
  return cities.find((name) => normalizeLocation(name) === wanted) ?? null;
}

/** "Campinas, SP" typed or picked → the agenda city it names (accents/case ignored); null for other text. */
export function cityFromQuery(query: string, cities: ReadonlyArray<string>): string | null {
  const wanted = normalizeLocation(query);
  if (!wanted) return null;
  return cities.find((name) => normalizeLocation(name) === wanted) ?? null;
}
