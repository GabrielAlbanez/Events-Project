import prisma from "@/lib/prisma";
import { catalogOptions } from "@/lib/eventCity";

/**
 * Categories and cities the AI search may pick, built on the server from the published catalog
 * (the page's own lists are no longer trusted: they reached the prompt unchecked).
 * Cached per server instance for a few minutes; on a database error the last good lists are kept.
 */
export type SearchOptions = { categories: string[]; cities: string[] };
const TTL_MS = 5 * 60 * 1000;
let cached: { at: number; value: SearchOptions } | null = null;
let loading: Promise<SearchOptions> | null = null;

export async function loadSearchOptions(now = Date.now()): Promise<SearchOptions> {
  if (cached && now - cached.at < TTL_MS) return cached.value;
  if (loading) return loading;
  loading = (async () => {
    try {
      // Same events the home shows: published and validated.
      const events = await prisma.events.findMany({ where: { status: "PUBLISHED", validate: true }, select: { category: true, endereco: true } });
      const value = catalogOptions(events);
      cached = { at: Date.now(), value };
      return value;
    } catch {
      console.warn("ai-search", "status=options-unavailable");
      return cached?.value ?? { categories: [], cities: [] };
    } finally {
      loading = null;
    }
  })();
  return loading;
}
