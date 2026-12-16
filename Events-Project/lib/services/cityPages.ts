import * as React from "react";
import { unstable_cache } from "next/cache";
import prisma from "@/lib/prisma";
import { eventCity, resolveCity } from "@/lib/eventCity";
import { citySlug, isCitySlug } from "@/lib/citySlug";
import { publicEventSelect, toPublicEvent, type PublicEvent } from "@/lib/eventQueries";
import { metricDayKey, splitPromoterEvents, type TimedEvent } from "@/lib/organizerInsights";

/** A city only gets a public page with at least this many upcoming published events: no thin or empty pages. */
export const CITY_PAGE_MIN_EVENTS = 3;
/** Events listed on one city page, earliest first. */
export const CITY_PAGE_MAX_EVENTS = 60;
const CITY_PAGE_MAX_ORGANIZERS = 12;
/** The city list is read from the database at most once per hour. */
export const CITY_INDEX_REVALIDATE_SECONDS = 3600;

export type CityIndexRow = TimedEvent & {
  id: string;
  endereco: string;
  updatedAt: Date | string;
  user: { id: string; name: string | null; role: string } | null;
};

export type CityOrganizer = { id: string; name: string | null };

export type CityEntry = {
  name: string;
  slug: string;
  count: number;
  /** ISO date: latest update among the city's events (sitemap lastModified). */
  lastModified: string;
  /** Upcoming events, earliest first. */
  eventIds: string[];
  /** Public organizer profiles (PROMOTER/ADMIN only, as in the sitemap), most events in the city first. */
  organizers: CityOrganizer[];
};

export type CityIndexItem = Pick<CityEntry, "name" | "slug" | "count" | "lastModified">;

export type CityPage = {
  name: string;
  slug: string;
  count: number;
  events: PublicEvent[];
  organizers: CityOrganizer[];
};

type Group = { names: Map<string, number>; ids: string[]; lastModified: number; organizers: Map<string, { name: string | null; events: number }> };

// The admin account holds imported events ("Curadoria EventMap"): it is the platform, not an organizer.
const isPublicOrganizer = (role: string | undefined) => role === "PROMOTER";

/**
 * Pure grouping used by every city surface. Cities come from `eventCity` + `resolveCity`, the same rule as the home
 * filters; grouping is by slug, so spelling variants of one city ("São Paulo" / "Sao Paulo") form one page.
 * Only upcoming published events count, and the order never looks at paid highlights.
 */
export function buildCityIndex(rows: ReadonlyArray<CityIndexRow>, now: Date, minEvents = CITY_PAGE_MIN_EVENTS): CityEntry[] {
  const upcoming = splitPromoterEvents([...rows], now).upcoming;
  const known = new Set(upcoming.map(event => eventCity(event.endereco)).filter((name): name is string => Boolean(name)));
  const groups = new Map<string, Group>();
  for (const event of upcoming) {
    const name = resolveCity(eventCity(event.endereco), known);
    if (!name) continue;
    const slug = citySlug(name);
    if (!isCitySlug(slug)) continue;
    const group: Group = groups.get(slug) ?? { names: new Map(), ids: [], lastModified: 0, organizers: new Map() };
    group.names.set(name, (group.names.get(name) ?? 0) + 1);
    group.ids.push(event.id);
    const updated = new Date(event.updatedAt).getTime();
    if (Number.isFinite(updated)) group.lastModified = Math.max(group.lastModified, updated);
    if (event.user && isPublicOrganizer(event.user.role)) {
      const organizer = group.organizers.get(event.user.id) ?? { name: event.user.name, events: 0 };
      organizer.events += 1;
      group.organizers.set(event.user.id, organizer);
    }
    groups.set(slug, group);
  }
  const entries: CityEntry[] = [];
  groups.forEach((group, slug) => {
    if (group.ids.length < minEvents) return;
    const name = Array.from(group.names.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))[0][0];
    const organizers = Array.from(group.organizers.entries())
      .sort((a, b) => b[1].events - a[1].events || (a[1].name ?? "").localeCompare(b[1].name ?? "", "pt-BR") || a[0].localeCompare(b[0]))
      .slice(0, CITY_PAGE_MAX_ORGANIZERS)
      .map(([id, organizer]) => ({ id, name: organizer.name }));
    entries.push({ name, slug, count: group.ids.length, lastModified: new Date(group.lastModified || now.getTime()).toISOString(), eventIds: group.ids, organizers });
  });
  return entries.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}

/** One query for every city: upcoming-ish published events (ending yesterday or later; exact end checked in memory). */
async function loadCityIndexRows(now: Date): Promise<CityIndexRow[]> {
  const yesterday = new Date(now.getTime() - 86400000);
  return prisma.events.findMany({
    where: { status: "PUBLISHED", dataFim: { gte: metricDayKey(yesterday) } },
    select: {
      id: true, endereco: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, timezone: true, status: true, updatedAt: true,
      user: { select: { id: true, name: true, role: true } },
    },
    orderBy: [{ dataInicio: "asc" }, { id: "asc" }],
  });
}

type AsyncLookup<A extends unknown[], R> = (...args: A) => Promise<R>;

// React.cache shares one result between generateMetadata and the page in a request. Outside the React server
// runtime (offline verify scripts) it may be missing: run uncached.
export function requestDedupe<A extends unknown[], R>(fn: AsyncLookup<A, R>): AsyncLookup<A, R> {
  const reactCache: unknown = (React as { cache?: unknown }).cache;
  return typeof reactCache === "function" ? (reactCache as (f: AsyncLookup<A, R>) => AsyncLookup<A, R>)(fn) : fn;
}

/*
 * The root layout reads cookies, so every route is dynamic and a page-level `revalidate` alone would not cache
 * anything: the city list lives in unstable_cache for an hour, so the database is read at most once per hour.
 */
const cachedCityEntries = unstable_cache(
  async (): Promise<CityEntry[]> => buildCityIndex(await loadCityIndexRows(new Date()), new Date()),
  ["city-pages-index-v1"],
  { revalidate: CITY_INDEX_REVALIDATE_SECONDS },
);

const listCityEntries = requestDedupe(async (): Promise<CityEntry[]> => cachedCityEntries());

/** Cities with a public page, most upcoming events first. */
export async function listCityIndex(): Promise<CityIndexItem[]> {
  return (await listCityEntries()).map(({ name, slug, count, lastModified }) => ({ name, slug, count, lastModified }));
}

/** The city page for a slug, or null when the city does not exist or is below the minimum (the page answers 404). */
export const getCityPage = requestDedupe(async (slug: string): Promise<CityPage | null> => {
  if (!isCitySlug(slug)) return null;
  const entry = (await listCityEntries()).find(city => city.slug === slug);
  if (!entry) return null;
  const ids = entry.eventIds.slice(0, CITY_PAGE_MAX_EVENTS);
  const rows = await prisma.events.findMany({ where: { id: { in: ids }, status: "PUBLISHED" }, select: publicEventSelect });
  // The index may be up to an hour old: re-check publication and end time on the rows read now.
  const events = splitPromoterEvents(rows.map(toPublicEvent), new Date()).upcoming;
  if (events.length < CITY_PAGE_MIN_EVENTS) return null;
  const count = Math.max(events.length, entry.count - (ids.length - events.length));
  return { name: entry.name, slug: entry.slug, count, events, organizers: entry.organizers };
});

/**
 * Ids of every upcoming event the city page counts for a slug (same city rule, same hour-long index), or [] when the
 * city has no page. Used by pages that list a subset of a city's agenda, such as the Réveillon page.
 */
export async function cityUpcomingEventIds(slug: string): Promise<string[]> {
  if (!isCitySlug(slug)) return [];
  return (await listCityEntries()).find(city => city.slug === slug)?.eventIds ?? [];
}

/** "Mais eventos em {Cidade}": the city page for an event address, only when that city has a page. Never throws. */
export async function cityPageForAddress(address: string | null | undefined): Promise<CityIndexItem | null> {
  const name = eventCity(address);
  if (!name) return null;
  try {
    const cities = await listCityIndex();
    const resolved = resolveCity(name, new Set(cities.map(city => city.name)));
    if (!resolved) return null;
    const slug = citySlug(resolved);
    return cities.find(city => city.slug === slug) ?? null;
  } catch {
    return null;
  }
}

export type TopCity = Pick<CityEntry, "name" | "slug">;
/** How many top cities the footer cache keeps; callers slice what they show. */
const TOP_CITIES_CACHED = 20;
const TOP_CITIES_TTL_MS = CITY_INDEX_REVALIDATE_SECONDS * 1000;

/** Only the few names and slugs the footer needs, in their own hour-long cache entry (not the whole city index). */
const cachedTopCities = unstable_cache(
  async (): Promise<TopCity[]> => (await cachedCityEntries()).slice(0, TOP_CITIES_CACHED).map(({ name, slug }) => ({ name, slug })),
  ["city-pages-footer-v1"],
  { revalidate: CITY_INDEX_REVALIDATE_SECONDS },
);

// Last good list in this server instance. Within the hour the root layout reads it from memory: no cache or database
// round trip per render. After the hour it still answers at once with the old list and refreshes in the background.
let topCitiesMemo: { at: number; cities: TopCity[] } | null = null;
let topCitiesPending: Promise<TopCity[] | null> | null = null;

function refreshTopCities(): Promise<TopCity[] | null> {
  topCitiesPending ??= cachedTopCities()
    .then(cities => { topCitiesMemo = { at: Date.now(), cities }; return cities; })
    .catch(() => null)
    .finally(() => { topCitiesPending = null; });
  return topCitiesPending;
}

/**
 * Footer links: the cities with the most upcoming events. Never throws and never holds a page for long: from memory
 * when warm; on a cold instance it waits at most `timeoutMs` and otherwise renders without city links this time
 * (the refresh keeps going and serves the next render).
 */
export async function listTopCities(limit: number, timeoutMs = 400): Promise<TopCity[]> {
  const memo = topCitiesMemo;
  if (memo) {
    if (Date.now() - memo.at >= TOP_CITIES_TTL_MS) void refreshTopCities();
    return memo.cities.slice(0, limit);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const cities = await Promise.race([
      refreshTopCities(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return cities ? cities.slice(0, limit) : [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}
