import prisma from "@/lib/prisma";
import { eventCity, resolveCity } from "@/lib/eventCity";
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
const TIME_BUDGET_MS = 45_000;
const CANDIDATE_LIMIT = 3_000;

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

async function signalsFor(userId: string, events: DigestEvent[]): Promise<RankSignals> {
  const ids = events.map((event) => event.id);
  const promoters = Array.from(new Set(events.map((event) => event.userId).filter((id): id is string => Boolean(id))));
  if (!ids.length) return { followed: new Set(), saved: new Set(), going: new Set() };
  const [follows, favorites, registrations] = await Promise.all([
    promoters.length ? prisma.follow.findMany({ where: { userId, promoterId: { in: promoters } }, select: { promoterId: true } }) : Promise.resolve([]),
    prisma.favorite.findMany({ where: { userId, eventId: { in: ids } }, select: { eventId: true } }),
    prisma.eventRegistration.findMany({ where: { userId, eventId: { in: ids }, status: { in: ["CONFIRMED", "CHECKED_IN"] } }, select: { eventId: true } }),
  ]);
  return {
    followed: new Set(follows.map((row) => row.promoterId)),
    saved: new Set(favorites.map((row) => row.eventId)),
    going: new Set(registrations.map((row) => row.eventId)),
  };
}

/** Up to 5 weekend events in the city for this person, ranked. Fewer than 2 means "send nothing this week". */
export async function pickWeekendEvents(city: string, userId: string, options: { now?: Date; events?: DigestEvent[] } = {}): Promise<DigestEvent[]> {
  const now = options.now ?? new Date();
  const all = options.events ?? (await loadWeekendEvents(weekendWindow(now), now));
  const local = all.filter((event) => inCity(event.endereco, city));
  return rankWeekendEvents(local, await signalsFor(userId, local));
}

export const cityLabel = (city: string) => city.split(",")[0]?.trim() || city;

/** Where the digest points. City pages are not live yet, so it opens the home filtered by the city and the weekend. */
export function digestHref(city: string): string {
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
 * overlapping runs never send twice. The e-mail goes after the commit: at most once, never blocking the push.
 * The report carries only counters.
 */
export async function processWeekendDigest(options: { now?: Date; budgetMs?: number } = {}): Promise<DigestReport> {
  const now = options.now ?? new Date();
  const startedAt = Date.now();
  const budget = options.budgetMs ?? TIME_BUDGET_MS;
  const window = weekendWindow(now);
  const cutoff = new Date(now.getTime() - DIGEST_COOLDOWN_DAYS * DAY_MS);
  const due = { OR: [{ lastSentAt: null }, { lastSentAt: { lt: cutoff } }] };
  const report: DigestReport = { users: 0, pushed: 0, emailed: 0, skippedFew: 0, emailFailed: 0, partial: false };
  const events = await loadWeekendEvents(window, now);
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
      select: { userId: true, city: true, viaPush: true, viaEmail: true, user: { select: { email: true, emailVerified: true, suspendedAt: true, suspendedUntil: true } } },
    });
    if (!batch.length) break;
    cursor = batch[batch.length - 1].userId;
    for (const preference of batch) {
      if (Date.now() - startedAt > budget) { report.partial = true; break; }
      report.users += 1;
      if (isSuspended(preference.user, now)) continue;
      const email = preference.viaEmail && preference.user.emailVerified === true && preference.user.email && mailReady && origin ? preference.user.email : null;
      if (!preference.viaPush && !email) continue;
      const picked = await pickWeekendEvents(preference.city, preference.userId, { now, events });
      if (picked.length < DIGEST_MIN_EVENTS) { report.skippedFew += 1; continue; }
      const title = `Seu fim de semana em ${cityLabel(preference.city)}`;
      const href = digestHref(preference.city);
      const claimed = await prisma.$transaction(async (tx) => {
        const claim = await tx.digestPreference.updateMany({ where: { userId: preference.userId, ...due }, data: { lastSentAt: now } });
        if (!claim.count) return false;
        if (preference.viaPush) {
          await createNotificationOnce(tx, {
            ...notificationCopy({ userId: preference.userId, type: "EVENT_REMINDER" as const, href, title, message: digestMessage(picked) }),
            groupKey: `weekend-digest:${preference.userId}:${window.friday}`,
          });
          await tx.communitySignal.create({ data: { room: `user:${preference.userId}` } });
        }
        return true;
      });
      if (!claimed) continue;
      if (preference.viaPush) report.pushed += 1;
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
      }
    }
    if (report.partial || batch.length < DIGEST_BATCH_SIZE) break;
  }
  if (report.emailFailed || report.partial) console.warn("weekend-digest-partial", { emailFailed: report.emailFailed, partial: report.partial });
  return report;
}
