import { unstable_cache } from "next/cache";
import { getReveillonEvents } from "@/lib/services/reveillonPage";
import { REVEILLON_HOME_CITY, REVEILLON_REVALIDATE_SECONDS, reveillonHomeStripCount } from "@/lib/reveillon";

const TTL_MS = REVEILLON_REVALIDATE_SECONDS * 1000;

/** Same query and rule as the Réveillon page, kept for an hour. A database error is thrown, so it is never cached as 0. */
const cachedCount = unstable_cache(
  async (): Promise<number> => (await getReveillonEvents(REVEILLON_HOME_CITY, new Date())).length,
  ["home-reveillon-count-v1"],
  { revalidate: REVEILLON_REVALIDATE_SECONDS },
);

// Last good count in this server instance: within the hour the home reads it from memory, after that it answers at
// once with the old number and refreshes in the background (same pattern as the footer cities).
let memo: { at: number; count: number } | null = null;
let pending: Promise<number | null> | null = null;

function refresh(): Promise<number | null> {
  pending ??= cachedCount()
    .then(count => { memo = { at: Date.now(), count }; return count; })
    .catch(() => null)
    .finally(() => { pending = null; });
  return pending;
}

/**
 * Parties for the home strip, or null when the strip must not render: outside December (São Paulo time), no party,
 * database error, or a cold instance that did not answer within `timeoutMs`. Never throws and never holds the home.
 */
export async function homeReveillonCount(now = new Date(), timeoutMs = 400): Promise<number | null> {
  if (reveillonHomeStripCount(1, now) === null) return null;
  const known = memo;
  if (known) {
    if (Date.now() - known.at >= TTL_MS) void refresh();
    return reveillonHomeStripCount(known.count, now);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const count = await Promise.race([
      refresh(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return count === null ? null : reveillonHomeStripCount(count, now);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
