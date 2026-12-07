import prisma from "@/lib/prisma";
import { eventCity, resolveCity } from "@/lib/eventCity";
import { citySlug } from "@/lib/citySlug";
import { listCityIndex, type CityIndexItem } from "@/lib/services/cityPages";
import { eventInstant } from "@/lib/eventTime";
import { createNotificationOnce } from "@/lib/notifications/create";
import { notificationCopy } from "@/lib/notifications/catalog";
import { isMailConfigured, sendMail } from "@/lib/mail/transport";
import { renderWeekendDigestEmail } from "@/lib/mail/templates";
import { signDigestToken } from "@/lib/digestToken";
import { publicSiteUrl } from "@/lib/publicUrl";

/**
 * Weekly opt-in digest: on Thursday, up to 5 published events of the coming weekend in the city the person chose.
 * Nobody gets anything without a DigestPreference row, and a week with fewer than 2 events sends nothing.
 */
export const DIGEST_TIMEZONE = "America/Sao_Paulo";
export const DIGEST_MAX_EVENTS = 5;
export const DIGEST_MIN_EVENTS = 2;
export const DIGEST_BATCH_SIZE = 200;
/** Anyone sent within this many days is skipped: running the cron twice in a week never sends twice. */
export const DIGEST_COOLDOWN_DAYS = 6;
const DAY_MS = 86_400_000;
/**
 * Work budget per cron run, kept well under the route's `maxDuration = 60` so the last batch and the response fit.
 * TODO(ops): confirm the duration limit of the Vercel plan before relying on 60 s; on a lower limit, lower
 * `DIGEST_TIME_BUDGET_MS` (env, in ms) or `maxDuration` together. A run that hits the budget stops cleanly with
 * `partial: true`, and the next run picks up whoever was left (they are still due).
 */
export const DEFAULT_DIGEST_TIME_BUDGET_MS = 40_000;
const MAX_DIGEST_TIME_BUDGET_MS = 50_000;
const CANDIDATE_LIMIT = 3_000;

/** Budget from `DIGEST_TIME_BUDGET_MS` when it is a sane number of ms (1 s to 50 s), else the 40 s default. */
export function digestTimeBudget(env: Record<string, string | undefined> = process.env): number {
  const raw = env.DIGEST_TIME_BUDGET_MS?.trim();
  const value = raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
  return Number.isSafeInteger(value) && value >= 1_000 && value <= MAX_DIGEST_TIME_BUDGET_MS ? value : DEFAULT_DIGEST_TIME_BUDGET_MS;
}

export type WeekendWindow = { friday: string; sunday: string; start: Date; end: Date };
export type DigestEvent = { id: string; nome: string; dataInicio: string; startTime: string | null; timezone: string; endereco: string; userId: string | null; start: Date };
export type DigestReport = { users: number; pushed: number; emailed: number; skippedFew: number; emailFailed: number; partial: boolean };

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

function localDay(now: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: DIGEST_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * The weekend to announce, in Brasília time: Friday 00:00 up to the end of Sunday (end is Monday 00:00, exclusive).
 * Monday to Thursday point to the next Friday; Friday to Sunday keep the current weekend.
 */
export function weekendWindow(now: Date): WeekendWindow {
  const today = localDay(now);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const offset = weekday === 6 ? -1 : weekday === 0 ? -2 : 5 - weekday;
  const friday = addDays(today, offset);
  const sunday = addDays(friday, 2);
  const start = eventInstant(friday, "00:00", DIGEST_TIMEZONE);
  const end = eventInstant(addDays(friday, 3), "00:00", DIGEST_TIMEZONE);
  if (!start || !end) throw new Error("DIGEST_WINDOW");
  return { friday, sunday, start, end };
}

/** "Arena Campinas, SP" also counts as "Campinas, SP", the same way the home and the city lists read addresses. */
export function inCity(endereco: string, city: string): boolean {
  return resolveCity(eventCity(endereco), new Set([city])) === city;
}

type CandidateRow = Omit<DigestEvent, "start">;

/** Published events starting inside the window (each one in its own timezone) and not already started. */
export function weekendEvents(rows: CandidateRow[], window: WeekendWindow, now: Date): DigestEvent[] {
  const from = Math.max(window.start.getTime(), now.getTime());
  return rows.flatMap((row) => {
    const start = eventInstant(row.dataInicio, row.startTime, row.timezone || DIGEST_TIMEZONE, "00:00");
    return start && start.getTime() >= from && start.getTime() < window.end.getTime() ? [{ ...row, start }] : [];
  });
}

export type RankSignals = { followed: ReadonlySet<string>; saved: ReadonlySet<string>; going: ReadonlySet<string> };

/**
 * Order: organizers the person follows, then events they saved, then the rest by date. Paid highlights play no part.
 * Events they already confirmed (or checked in) are left out.
 */
export function rankWeekendEvents(events: DigestEvent[], signals: RankSignals, limit = DIGEST_MAX_EVENTS): DigestEvent[] {
  const tier = (event: DigestEvent) => (event.userId && signals.followed.has(event.userId) ? 0 : signals.saved.has(event.id) ? 1 : 2);
  return events
    .filter((event) => !signals.going.has(event.id))
    .sort((a, b) => tier(a) - tier(b) || a.start.getTime() - b.start.getTime() || a.id.localeCompare(b.id))
    .slice(0, limit);
}

async function loadWeekendEvents(window: WeekendWindow, now: Date): Promise<DigestEvent[]> {
  // One day of slack on each side: the exact cut is made per event, in its own timezone.
  const rows = await prisma.events.findMany({
    where: { status: "PUBLISHED", dataInicio: { gte: addDays(window.friday, -1), lte: addDays(window.sunday, 1) } },
    orderBy: [{ dataInicio: "asc" }, { id: "asc" }],
    take: CANDIDATE_LIMIT,
    select: { id: true, nome: true, dataInicio: true, startTime: true, timezone: true, endereco: true, userId: true },
  });
  return weekendEvents(rows, window, now);
}

const emptySignals = (): RankSignals => ({ followed: new Set(), saved: new Set(), going: new Set() });
type MutableSignals = { followed: Set<string>; saved: Set<string>; going: Set<string> };

/**
 * Follows, saves and registrations of many people at once: 3 queries per batch instead of 3 per person.
 * Only the weekend's events in the batch's cities (and their promoters) are looked up, so the rows stay few.
 */
async function signalsForUsers(userIds: string[], events: DigestEvent[]): Promise<Map<string, RankSignals>> {
  const result = new Map<string, MutableSignals>(userIds.map((id) => [id, { followed: new Set(), saved: new Set(), going: new Set() }]));
  const ids = events.map((event) => event.id);
  const promoters = Array.from(new Set(events.map((event) => event.userId).filter((id): id is string => Boolean(id))));
  if (!userIds.length || !ids.length) return result;
  const [follows, favorites, registrations] = await Promise.all([
    promoters.length ? prisma.follow.findMany({ where: { userId: { in: userIds }, promoterId: { in: promoters } }, select: { userId: true, promoterId: true } }) : Promise.resolve([]),
    prisma.favorite.findMany({ where: { userId: { in: userIds }, eventId: { in: ids } }, select: { userId: true, eventId: true } }),
    prisma.eventRegistration.findMany({ where: { userId: { in: userIds }, eventId: { in: ids }, status: { in: ["CONFIRMED", "CHECKED_IN"] } }, select: { userId: true, eventId: true } }),
  ]);
  for (const row of follows) result.get(row.userId)?.followed.add(row.promoterId);
  for (const row of favorites) result.get(row.userId)?.saved.add(row.eventId);
  for (const row of registrations) result.get(row.userId)?.going.add(row.eventId);
  return result;
}

/**
 * Up to 5 weekend events in the city for this person, ranked. Fewer than 2 means "send nothing this week".
 * The cron passes `signals` already loaded for the whole batch; alone, it loads them for this one person.
 */
export async function pickWeekendEvents(city: string, userId: string, options: { now?: Date; events?: DigestEvent[]; signals?: RankSignals } = {}): Promise<DigestEvent[]> {
  const now = options.now ?? new Date();
  const all = options.events ?? (await loadWeekendEvents(weekendWindow(now), now));
  const local = all.filter((event) => inCity(event.endereco, city));
  const signals = options.signals ?? (await signalsForUsers([userId], local)).get(userId) ?? emptySignals();
  return rankWeekendEvents(local, signals);
}

export const cityLabel = (city: string) => city.split(",")[0]?.trim() || city;

/**
 * Where the digest points: the city page when the city has one (3+ upcoming events, same lookup as
 * cityPageForAddress). The digest also goes out with 2 events, when the city page answers 404, so any other city
 * opens the home filtered by the city and the weekend.
 */
export function digestHref(city: string, cityPages: ReadonlyArray<Pick<CityIndexItem, "name" | "slug">> = []): string {
  const resolved = resolveCity(city, new Set(cityPages.map((page) => page.name)));
  const slug = resolved ? citySlug(resolved) : null;
  const page = slug ? cityPages.find((item) => item.slug === slug) : undefined;
  if (page) return `/cidades/${page.slug}?ref=digest`;
  return `/?q=${encodeURIComponent(cityLabel(city))}&periodo=fim-de-semana&ref=digest`;
}

export function digestMessage(events: Array<{ nome: string }>): string {
  const [first, second] = events.map((event) => event.nome.replace(/\s+/g, " ").trim());
  const rest = events.length - 2;
  if (!second) return first ?? "";
  return rest > 0 ? `${first}, ${second} e mais ${rest}` : `${first} e ${second}`;
}

function whenLabel(event: DigestEvent): string {
  const options: Intl.DateTimeFormatOptions = { timeZone: event.timezone || DIGEST_TIMEZONE, weekday: "long", day: "2-digit", month: "2-digit", ...(event.startTime ? { hour: "2-digit", minute: "2-digit" } : {}) };
  try { return new Intl.DateTimeFormat("pt-BR", options).format(event.start); }
  catch { return new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: DIGEST_TIMEZONE }).format(event.start); }
}

function isSuspended(user: { suspendedAt: Date | null; suspendedUntil: Date | null }, now: Date): boolean {
  return Boolean(user.suspendedAt) && (!user.suspendedUntil || user.suspendedUntil.getTime() > now.getTime());
}

/**
 * Cron entry point. Walks the preferences in batches of 200 (by userId) inside a time budget; whoever was sent in the
 * last 6 days is skipped, and `lastSentAt` is claimed in the same transaction that creates the notification, so two
 * overlapping runs never send twice. The e-mail goes after the commit; when it fails, the claim is undone so the person
 * is eligible again on the next weekly cron run (not a resend of the same weekend), while the push stays deduplicated
 * by groupKey (no second notice).
 * The report carries only counters.
 */
export async function processWeekendDigest(options: { now?: Date; budgetMs?: number } = {}): Promise<DigestReport> {
  const now = options.now ?? new Date();
  const startedAt = Date.now();
  const budget = options.budgetMs ?? digestTimeBudget();
  const window = weekendWindow(now);
  const cutoff = new Date(now.getTime() - DIGEST_COOLDOWN_DAYS * DAY_MS);
  const due = { OR: [{ lastSentAt: null }, { lastSentAt: { lt: cutoff } }] };
  const report: DigestReport = { users: 0, pushed: 0, emailed: 0, skippedFew: 0, emailFailed: 0, partial: false };
  const events = await loadWeekendEvents(window, now);
  // Cities with a public page, read once per run (cached for an hour); when the lookup fails, every link opens the home.
  const cityPages = await listCityIndex().catch((): CityIndexItem[] => []);
  const mailReady = isMailConfigured();
  let origin: string | null = null;
  try { origin = publicSiteUrl().origin; } catch { origin = null; }

  let cursor: string | undefined;
  for (;;) {
    if (Date.now() - startedAt > budget) { report.partial = true; break; }
    const batch = await prisma.digestPreference.findMany({
      where: { ...due, ...(cursor ? { userId: { gt: cursor } } : {}) },
      orderBy: { userId: "asc" },
      take: DIGEST_BATCH_SIZE,
      select: { userId: true, city: true, viaPush: true, viaEmail: true, lastSentAt: true, user: { select: { email: true, emailVerified: true, suspendedAt: true, suspendedUntil: true } } },
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].userId;
    const batchCities = Array.from(new Set(batch.map((preference) => preference.city)));
    const batchEvents = events.filter((event) => batchCities.some((city) => inCity(event.endereco, city)));
    const signals = await signalsForUsers(batch.map((preference) => preference.userId), batchEvents);
    for (const preference of batch) {
      if (Date.now() - startedAt > budget) { report.partial = true; break; }
      report.users += 1;
      if (isSuspended(preference.user, now)) continue;
      const email = preference.viaEmail && preference.user.emailVerified === true && preference.user.email && mailReady && origin ? preference.user.email : null;
      if (!preference.viaPush && !email) continue;
      const picked = await pickWeekendEvents(preference.city, preference.userId, { now, events: batchEvents, signals: signals.get(preference.userId) ?? emptySignals() });
      if (picked.length < DIGEST_MIN_EVENTS) { report.skippedFew += 1; continue; }
      const title = `Seu fim de semana em ${cityLabel(preference.city)}`;
      const href = digestHref(preference.city, cityPages);
      const groupKey = `weekend-digest:${preference.userId}:${window.friday}`;
      const outcome = await prisma.$transaction(async (tx) => {
        const claim = await tx.digestPreference.updateMany({ where: { userId: preference.userId, ...due }, data: { lastSentAt: now } });
        if (!claim.count) return { claimed: false, pushed: false };
        if (!preference.viaPush) return { claimed: true, pushed: false };
        // A re-run in the same week after a failed e-mail finds this week's notice already there: no second notice, no second push.
        const existing = await tx.notification.findFirst({ where: { userId: preference.userId, groupKey }, select: { id: true } });
        if (existing) return { claimed: true, pushed: false };
        await createNotificationOnce(tx, {
          ...notificationCopy({ userId: preference.userId, type: "EVENT_REMINDER" as const, href, title, message: digestMessage(picked) }),
          groupKey,
        });
        await tx.communitySignal.create({ data: { room: `user:${preference.userId}` } });
        return { claimed: true, pushed: true };
      });
      if (!outcome.claimed) continue;
      if (outcome.pushed) report.pushed += 1;
      if (!email || !origin) continue;
      const token = signDigestToken(preference.userId);
      if (!token) continue;
      try {
        const unsubscribe = `${origin}/api/digest/unsubscribe?token=${encodeURIComponent(token)}`;
        const message = renderWeekendDigestEmail({
          city: preference.city,
          events: picked.map((event) => ({ name: event.nome, when: whenLabel(event), place: event.endereco, url: `${origin}/eventos/${encodeURIComponent(event.id)}?ref=digest` })),
          moreUrl: `${origin}${href}`,
          unsubscribeUrl: `${origin}/resumo/cancelar?token=${encodeURIComponent(token)}`,
        });
        await sendMail({ to: email, subject: message.subject, text: message.text, html: message.html, headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
        report.emailed += 1;
      } catch {
        report.emailFailed += 1;
        // Undo the claim so the person is eligible again on the next weekly cron run (a new weekend, not a resend of
        // this one). Only this run's own claim is undone (lastSentAt still equals `now`); a manual re-run in the same
        // week stays deduplicated on the push side by groupKey above.
        await prisma.digestPreference
          .updateMany({ where: { userId: preference.userId, lastSentAt: now }, data: { lastSentAt: preference.lastSentAt } })
          .catch(() => undefined);
      }
    }
    if (report.partial || batch.length < DIGEST_BATCH_SIZE) break;
  }
  if (report.emailFailed || report.partial) console.warn("weekend-digest-partial", { emailFailed: report.emailFailed, partial: report.partial });
  return report;
}
