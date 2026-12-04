import prisma from "@/lib/prisma";

export type PublicStats = {
  /** Events on the map right now. */
  publishedEvents: number;
  /** Published plus already ended events. */
  eventsHosted: number;
  /** Confirmed and checked-in registrations. */
  registrations: number;
  checkIns: number;
  organizers: number;
  generatedAt: string;
};

const TTL_MS = 10 * 60_000;
let cache: { at: number; value: PublicStats } | null = null;
let pending: Promise<PublicStats> | null = null;

async function load(): Promise<PublicStats> {
  const [publishedEvents, eventsHosted, registrations, checkIns, organizers] = await Promise.all([
    prisma.events.count({ where: { status: "PUBLISHED" } }),
    prisma.events.count({ where: { status: { in: ["PUBLISHED", "ENDED"] } } }),
    prisma.eventRegistration.count({ where: { status: { in: ["CONFIRMED", "CHECKED_IN"] } } }),
    prisma.eventRegistration.count({ where: { status: "CHECKED_IN" } }),
    prisma.user.count({ where: { role: "PROMOTER" } }),
  ]);
  return { publishedEvents, eventsHosted, registrations, checkIns, organizers, generatedAt: new Date().toISOString() };
}

/** Real totals for the sales pages, cached per instance. Null when the database is unreachable and nothing is cached. */
export async function getPublicStats(now = Date.now()): Promise<PublicStats | null> {
  if (cache && now - cache.at < TTL_MS) return cache.value;
  try {
    pending ??= load().finally(() => { pending = null; });
    const value = await pending;
    cache = { at: now, value };
    return value;
  } catch {
    return cache?.value ?? null;
  }
}

/** Test hook. */
export function resetPublicStatsCache() { cache = null; pending = null; }
