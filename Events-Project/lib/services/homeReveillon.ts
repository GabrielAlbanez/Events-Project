import { unstable_cache } from "next/cache";
import { getReveillonEvents } from "@/lib/services/reveillonPage";
import { REVEILLON_HOME_CITY, REVEILLON_REVALIDATE_SECONDS, isReveillonSeason, reveillonHomeSeason, reveillonPriceFrom, type ReveillonHomeSeason, type ReveillonPriceFrom } from "@/lib/reveillon";

const TTL_MS = REVEILLON_REVALIDATE_SECONDS * 1000;
type Parties = { ids: string[]; price: ReveillonPriceFrom };

/** Same query and rule as the Réveillon page, kept for an hour. A database error is thrown, so it is never cached as 0. */
const cachedParties = unstable_cache(
  async (): Promise<Parties> => {
    const events = await getReveillonEvents(REVEILLON_HOME_CITY, new Date());
    return { ids: events.map(event => event.id), price: reveillonPriceFrom(events) };
  },
  ["home-reveillon-season-v2"],
  { revalidate: REVEILLON_REVALIDATE_SECONDS },
);

// Last good list in this server instance: within the hour the home reads it from memory, after that it answers at
// once with the old list and refreshes in the background (same pattern as the footer cities).
let memo: { at: number; parties: Parties } | null = null;
let pending: Promise<Parties | null> | null = null;

function refresh(): Promise<Parties | null> {
  pending ??= cachedParties()
    .then(parties => { memo = { at: Date.now(), parties }; return parties; })
    .catch(() => null)
    .finally(() => { pending = null; });
  return pending;
}

/**
 * Réveillon season on the home (banner, title, carousel, chip and numbers), or null when the home stays normal:
 * outside 15/12 to 01/01 (São Paulo time), no party, database error, or a cold instance that did not answer within
 * `timeoutMs`. Never throws and never holds the home.
 */
export async function homeReveillonSeason(now = new Date(), timeoutMs = 400): Promise<ReveillonHomeSeason | null> {
  if (!isReveillonSeason(now)) return null;
  const known = memo;
  if (known) {
    if (Date.now() - known.at >= TTL_MS) void refresh();
    return reveillonHomeSeason(known.parties, now);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const parties = await Promise.race([
      refresh(),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); }),
    ]);
    return parties === null ? null : reveillonHomeSeason(parties, now);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
