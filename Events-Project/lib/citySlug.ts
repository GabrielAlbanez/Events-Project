/**
 * URL slugs for city pages: "São José dos Campos, SP" → "sao-jose-dos-campos-sp".
 * The slug always ends with the UF, so cities with the same name in different states never collide.
 */
const MAX_SLUG_LENGTH = 120;

export function citySlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH);
}

/** Shape check before any lookup: lowercase words joined by hyphens, ending with a two-letter UF. */
export function isCitySlug(value: string): boolean {
  return value.length <= MAX_SLUG_LENGTH && /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/.test(value);
}

/** Reverse lookup: the city name (as shown on the site) whose slug matches, or null. */
export function cityFromSlug(slug: string, names: Iterable<string>): string | null {
  if (!isCitySlug(slug)) return null;
  for (const name of names) if (citySlug(name) === slug) return name;
  return null;
}

/** "Campinas, SP" → "Campinas": the city part only, for headings that already say the state elsewhere. */
export function cityShortName(name: string): string {
  const comma = name.lastIndexOf(", ");
  return comma > 0 ? name.slice(0, comma) : name;
}
