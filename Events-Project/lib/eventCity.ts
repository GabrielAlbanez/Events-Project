/**
 * City names read from event addresses: shared by the home (filters, chips) and the server (AI search options),
 * so both always produce the same list.
 */

/**
 * "Rua X, 10 - Centro, Campinas - SP, 13000-000, Brasil" or "Rua X, Campinas, SP" → "Campinas, SP".
 * Returns null when the address has no recognizable city/UF pair (it is only a display/filter hint).
 */
export function eventCity(address: string | null | undefined): string | null {
  if (!address) return null;
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index--) {
    const joined = /^([^\d]+?)\s+-\s+([A-Z]{2})$/.exec(parts[index]);
    if (joined) return `${joined[1].trim()}, ${joined[2]}`;
    if (/^[A-Z]{2}$/.test(parts[index]) && index > 0 && !/\d/.test(parts[index - 1])) {
      const city = parts[index - 1].split(" - ").pop()?.trim();
      if (city) return `${city}, ${parts[index]}`;
    }
  }
  return null;
}

/**
 * "Arena Campinas, SP" → "Campinas, SP" when the trailing words match a city already parsed from another address
 * (venue names often precede " - UF"). Unknown multi-word names are kept as they are.
 */
export function resolveCity(name: string | null, known: ReadonlySet<string>): string | null {
  if (!name) return null;
  const comma = name.lastIndexOf(", ");
  const words = name.slice(0, comma).split(/\s+/);
  const uf = name.slice(comma + 2);
  for (let start = 1; start < words.length; start++) {
    const candidate = `${words.slice(start).join(" ")}, ${uf}`;
    if (known.has(candidate)) return candidate;
  }
  return name;
}

const byCount = (counts: Map<string, number>) => Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([name]) => name);

/** Categories and cities present in a catalog, most frequent first: the same lists the home builds from its events. */
export function catalogOptions(events: ReadonlyArray<{ category?: string | null; endereco?: string | null }>): { categories: string[]; cities: string[] } {
  const known = new Set(events.map((event) => eventCity(event.endereco)).filter((name): name is string => Boolean(name)));
  const cities = new Map<string, number>(), categories = new Map<string, number>();
  for (const event of events) {
    const city = resolveCity(eventCity(event.endereco), known);
    if (city) cities.set(city, (cities.get(city) ?? 0) + 1);
    if (event.category) categories.set(event.category, (categories.get(event.category) ?? 0) + 1);
  }
  return { categories: byCount(categories), cities: byCount(cities) };
}
