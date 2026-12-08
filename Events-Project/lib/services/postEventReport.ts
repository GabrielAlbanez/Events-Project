import prisma from "@/lib/prisma";
import { collectEventInsights, type EventInsight } from "@/lib/services/promoters";
import type { ResolveCurrentUser } from "@/lib/services/authContext";
import { eventEnd, eventStart } from "@/lib/organizerInsights";
import { notificationCopy } from "@/lib/notifications/catalog";
import { validateNotification } from "@/lib/notifications/create";
import { isMailConfigured, sendMail, type MailMessage } from "@/lib/mail/transport";
import { renderPostEventReportEmail } from "@/lib/mail/templates";
import { publicSiteUrl } from "@/lib/publicUrl";

/**
 * Post-event report: the day after an organizer's event, one in-app notice (and an e-mail when SMTP is configured)
 * with the real totals of that event and a shortcut to publish the next edition.
 *
 * Window: the event ended (or started, without an end) 12 to 36 hours ago. The daily cron on Vercel Hobby may run
 * anywhere inside its hour, so one extra hour of tolerance keeps every event inside at least one run; the groupKey
 * below makes a second hit a no-op.
 */
export const POST_EVENT_REPORT_MIN_HOURS = 12;
export const POST_EVENT_REPORT_MAX_HOURS = 36;
const CRON_TOLERANCE_HOURS = 1;
export const POST_EVENT_REPORT_LIMIT = 50;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const CANDIDATE_SCAN = 500;
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Same wording as the Results page for numbers that depend on the metrics cookie (marked with *). */
export const CONSENT_NOTE = "Conta apenas visitantes que aceitaram o cookie de métricas; não fazemos estimativas.";

export function postEventReportGroupKey(eventId: string): string {
  return `post-event-report:${eventId}`;
}

export function postEventReportPath(eventId: string): string {
  return `/resultados/evento/${encodeURIComponent(eventId)}`;
}

type ReportTimes = { dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null; timezone: string | null; status: string };

/** Assumed end time when the organizer left it blank (the form allows it): midday, so the report still goes out the next morning. */
const BLANK_END_TIME = "12:00";

/**
 * End of the event; its start when it has no end date. A blank end time is read as midday, not as 23:59
 * (eventEnd's default), or a daytime event would wait until D+2 for its report.
 */
export function reportReferenceInstant(event: ReportTimes): Date | null {
  const endTime = event.endTime?.trim() ? event.endTime : BLANK_END_TIME;
  return eventEnd({ ...event, endTime }) ?? eventStart(event);
}

export function isInReportWindow(event: ReportTimes, now: Date): boolean {
  const reference = reportReferenceInstant(event);
  if (!reference) return false;
  const elapsed = now.getTime() - reference.getTime();
  return elapsed >= POST_EVENT_REPORT_MIN_HOURS * HOUR_MS && elapsed <= (POST_EVENT_REPORT_MAX_HOURS + CRON_TOLERANCE_HOURS) * HOUR_MS;
}

const integer = (value: number) => value.toLocaleString("pt-BR");
const plural = (value: number, one: string, many: string) => `${integer(value)} ${value === 1 ? one : many}`;

export type ReportTickets = { sold: number } | null;
export type ReportMetric = { key: string; label: string; value: number; consentBased: boolean };

/** Every number of the report with the exact label of what it measures. Zero stays zero; nothing is estimated. */
export function reportMetrics(insight: EventInsight, tickets: ReportTickets): ReportMetric[] {
  const metrics: ReportMetric[] = [
    { key: "views", label: "Visualizações da página do evento", value: insight.views, consentBased: true },
    { key: "ticketClicks", label: "Cliques no botão de ingresso", value: insight.ticketClicks, consentBased: true },
    { key: "favorites", label: "Pessoas que salvaram o evento", value: insight.favorites, consentBased: false },
    { key: "registrations", label: "Inscrições ativas", value: insight.registrations, consentBased: false },
    { key: "waitlisted", label: "Na lista de espera", value: insight.breakdown.waitlisted, consentBased: false },
    { key: "checkIns", label: "Check-ins", value: insight.checkIns, consentBased: false },
    { key: "shares", label: "Compartilhamentos", value: insight.shares.shares, consentBased: true },
    { key: "shareVisits", label: "Visitas vindas dos compartilhamentos", value: insight.shares.shareVisits, consentBased: true },
  ];
  if (tickets) metrics.push({ key: "ticketsSold", label: "Ingressos vendidos pelo EventMap", value: tickets.sold, consentBased: false });
  return metrics;
}

/** Short form of CONSENT_NOTE for the notice, which has no room for the full sentence (160 characters). */
export const HEADLINE_CONSENT_NOTE = "*Só de quem aceitou o cookie de métricas.";

/** Notification body: two real numbers, e.g. "120 visualizações* · 18 check-ins. *Só de quem aceitou o cookie de métricas." */
export function reportHeadline(insight: EventInsight): string {
  return `${plural(insight.views, "visualização", "visualizações")}* · ${plural(insight.checkIns, "check-in", "check-ins")}. ${HEADLINE_CONSENT_NOTE}`;
}

/** Paid ticket quantity, read-only. Shown only when the event sold (or sells) tickets through EventMap. No amounts. */
async function soldTickets(eventId: string, ticketsEnabled: boolean): Promise<ReportTickets> {
  const paid = await prisma.ticketOrder.aggregate({ where: { eventId, status: "PAID" }, _sum: { quantity: true } });
  const sold = paid._sum.quantity ?? 0;
  return ticketsEnabled || sold > 0 ? { sold } : null;
}

async function eventNumbers(eventId: string, ticketsEnabled: boolean): Promise<{ insight: EventInsight; tickets: ReportTickets } | null> {
  // Whole period, exactly like /resultados?periodo=all for the same event.
  const [collected, tickets] = await Promise.all([collectEventInsights({ eventId }, null), soldTickets(eventId, ticketsEnabled)]);
  const insight = collected.events.find((event) => event.id === eventId);
  return insight ? { insight, tickets } : null;
}

export type PostEventReportRun = { checked: number; due: number; notified: number; emailed: number; emailFailed: number; skipped: number };
export type PostEventReportDeps = {
  now?: () => Date;
  mailConfigured?: () => boolean;
  send?: (message: MailMessage) => Promise<void>;
  origin?: () => string | null;
  limit?: number;
};

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const isSuspended = (user: { suspendedAt: Date | null; suspendedUntil: Date | null }, now: Date) =>
  Boolean(user.suspendedAt) && (!user.suspendedUntil || user.suspendedUntil.getTime() > now.getTime());

function defaultOrigin(): string | null {
  try { return publicSiteUrl().origin; } catch { return null; }
}

/**
 * Cron entry point (called from /api/cron/event-reminders). Only published events owned by an organizer account
 * (role PROMOTER): imported events still held by an admin are skipped. One report per event, ever: the notice uses
 * groupKey "post-event-report:<eventId>" and an existing one means it was already sent. The e-mail goes after the
 * notice is committed and is never retried, so a failure cannot send it twice. The result carries only counters.
 */
export async function processPostEventReports(deps: PostEventReportDeps = {}): Promise<PostEventReportRun> {
  const now = (deps.now ?? (() => new Date()))();
  const limit = Math.max(1, Math.min(deps.limit ?? POST_EVENT_REPORT_LIMIT, POST_EVENT_REPORT_LIMIT));
  // Dates are stored as YYYY-MM-DD in the event's timezone: a 3-day margin covers the window in any timezone.
  const from = isoDay(now.getTime() - 3 * DAY_MS);
  const to = isoDay(now.getTime() + DAY_MS);
  const candidates = await prisma.events.findMany({
    where: {
      status: { in: ["PUBLISHED", "ENDED"] },
      user: { role: "PROMOTER" },
      OR: [{ dataFim: { gte: from, lte: to } }, { dataFim: "", dataInicio: { gte: from, lte: to } }],
    },
    orderBy: [{ dataFim: "asc" }, { id: "asc" }],
    take: CANDIDATE_SCAN,
    select: {
      id: true, nome: true, status: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, timezone: true, userId: true, ticketsEnabled: true,
      user: { select: { email: true, emailVerified: true, suspendedAt: true, suspendedUntil: true, accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } } },
    },
  });
  const run: PostEventReportRun = { checked: candidates.length, due: 0, notified: 0, emailed: 0, emailFailed: 0, skipped: 0 };
  const inWindow = candidates.filter((event) => event.userId && event.user && isInReportWindow(event, now));
  if (!inWindow.length) return run;
  const sent = await prisma.notification.findMany({ where: { groupKey: { in: inWindow.map((event) => postEventReportGroupKey(event.id)) } }, select: { groupKey: true } });
  const done = new Set(sent.map((row) => row.groupKey));
  const due = inWindow.filter((event) => !done.has(postEventReportGroupKey(event.id))).slice(0, limit);
  run.due = due.length;
  if (!due.length) return run;

  const mailReady = (deps.mailConfigured ?? isMailConfigured)();
  const origin = mailReady ? (deps.origin ?? defaultOrigin)() : null;
  const send = deps.send ?? sendMail;

  for (const event of due) {
    const owner = event.user;
    const ownerId = event.userId;
    if (!owner || !ownerId || isSuspended(owner, now)) { run.skipped += 1; continue; }
    try {
      const numbers = await eventNumbers(event.id, event.ticketsEnabled);
      if (!numbers) { run.skipped += 1; continue; }
      const groupKey = postEventReportGroupKey(event.id);
      const href = postEventReportPath(event.id);
      const created = await prisma.$transaction(async (tx) => {
        const existing = await tx.notification.findFirst({ where: { groupKey }, select: { id: true } });
        if (existing) return false;
        await tx.notification.create({ data: validateNotification({
          ...notificationCopy({ userId: ownerId, type: "EVENT_CHANGE" as const, href, title: `Como foi ${event.nome}`, message: reportHeadline(numbers.insight) }),
          groupKey,
        }) });
        await tx.communitySignal.create({ data: { room: `user:${ownerId}` } });
        return true;
      });
      if (!created) { run.skipped += 1; continue; }
      run.notified += 1;

      // Google verifies the address it hands over, so Google accounts count as verified (their emailVerified stays null).
      const verified = owner.emailVerified === true || owner.accounts.length > 0;
      if (!origin || !owner.email || !verified) continue;
      try {
        const reportUrl = `${origin}${href}`;
        const message = renderPostEventReportEmail({
          eventName: event.nome,
          metrics: reportMetrics(numbers.insight, numbers.tickets).map((metric) => ({ label: metric.consentBased ? `${metric.label}*` : metric.label, value: integer(metric.value) })),
          notes: [`* ${CONSENT_NOTE}`],
          reportUrl,
          nextEditionUrl: `${reportUrl}#proxima-edicao`,
        });
        await send({ to: owner.email, subject: message.subject, text: message.text, html: message.html });
        run.emailed += 1;
      } catch {
        run.emailFailed += 1;
      }
    } catch {
      run.skipped += 1;
    }
  }
  if (run.emailFailed || run.skipped) console.warn("post-event-report-partial", { emailFailed: run.emailFailed, skipped: run.skipped });
  return run;
}

export type EventReportViewer = { role: "OWNER" | "TEAM" | "ADMIN"; canDuplicate: boolean; canSeePayments: boolean };
export type EventReportData = {
  event: { id: string; nome: string; status: string; dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null; timezone: string };
  insight: EventInsight;
  metrics: ReportMetric[];
  tickets: ReportTickets;
  viewer: EventReportViewer;
};
export type EventReportResult = { ok: true; data: EventReportData } | { ok: false; reason: "UNAUTHENTICATED" | "NOT_FOUND" };

/** Report page: only the owner, the event team (CommunityTeamMember) and admins. Anyone else gets NOT_FOUND. */
export async function getEventReportForViewer(eventId: string, resolveCurrentUser: ResolveCurrentUser): Promise<EventReportResult> {
  if (!EVENT_ID.test(eventId)) return { ok: false, reason: "NOT_FOUND" };
  const user = await resolveCurrentUser();
  if (!user) return { ok: false, reason: "UNAUTHENTICATED" };
  const event = await prisma.events.findUnique({
    where: { id: eventId },
    select: { id: true, nome: true, status: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, timezone: true, userId: true, ticketsEnabled: true },
  });
  if (!event) return { ok: false, reason: "NOT_FOUND" };
  const isOwner = event.userId === user.id;
  let role: EventReportViewer["role"] | null = user.role === "ADMIN" ? "ADMIN" : isOwner ? "OWNER" : null;
  if (!role) {
    const member = await prisma.communityTeamMember.findUnique({ where: { eventId_userId: { eventId, userId: user.id } }, select: { userId: true } });
    if (member) role = "TEAM";
  }
  if (!role) return { ok: false, reason: "NOT_FOUND" };
  const numbers = await eventNumbers(event.id, event.ticketsEnabled);
  if (!numbers) return { ok: false, reason: "NOT_FOUND" };
  return {
    ok: true,
    data: {
      event: { id: event.id, nome: event.nome, status: event.status, dataInicio: event.dataInicio, dataFim: event.dataFim, startTime: event.startTime, endTime: event.endTime, timezone: event.timezone },
      insight: numbers.insight,
      metrics: reportMetrics(numbers.insight, numbers.tickets),
      tickets: numbers.tickets,
      // Duplicating and the payments page belong to the owner's account.
      viewer: { role, canDuplicate: isOwner, canSeePayments: isOwner },
    },
  };
}
