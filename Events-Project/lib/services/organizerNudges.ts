import prisma from "@/lib/prisma";

export type OrganizerNudges = {
  checklist: { createdEvent: boolean; publishedEvent: boolean; connectedPayments: boolean; promotedEvent: boolean };
  /** Upcoming events already drawing visits and without a highlight: offered with their real 7-day views. */
  promote: Array<{ eventId: string; name: string; views7d: number }>;
  /** Upcoming events with a waitlist and tickets turned off. */
  tickets: Array<{ eventId: string; name: string; waitlisted: number }>;
};

export const PROMOTE_NUDGE_MIN_VIEWS = 20;
const DAY_MS = 86_400_000;
const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

export async function getOrganizerNudges(userId: string, now = new Date()): Promise<OrganizerNudges> {
  const today = dayKey(now.getTime());
  const [events, account, promoted] = await Promise.all([
    prisma.events.findMany({
      where: { userId }, take: 300,
      select: { id: true, nome: true, status: true, dataInicio: true, ticketsEnabled: true,
        promotions: { where: { status: { in: ["PENDING_PAYMENT", "AWAITING_REVIEW", "ACTIVE"] } }, select: { status: true, endsAt: true } } },
    }),
    prisma.mercadoPagoAccount.findUnique({ where: { userId }, select: { id: true } }),
    prisma.eventPromotion.count({ where: { userId, status: "ACTIVE" } }),
  ]);
  const upcoming = events.filter((event) => event.status === "PUBLISHED" && event.dataInicio >= today);
  const ids = upcoming.map((event) => event.id);
  const [views, waitlists] = ids.length ? await Promise.all([
    prisma.eventMetric.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, day: { gte: dayKey(now.getTime() - 6 * DAY_MS) } }, _sum: { views: true } }),
    prisma.eventRegistration.groupBy({ by: ["eventId"], where: { eventId: { in: ids }, status: "WAITLISTED" }, _count: { _all: true } }),
  ]) : [[], []];
  const viewsBy = new Map(views.map((row) => [row.eventId, row._sum.views ?? 0]));
  const waitBy = new Map(waitlists.map((row) => [row.eventId, row._count._all]));
  // An open order or a highlight that has not ended yet already covers the event.
  const covered = (event: (typeof upcoming)[number]) => event.promotions.some((item) => item.status !== "ACTIVE" || !item.endsAt || item.endsAt > now);

  return {
    checklist: {
      createdEvent: events.length > 0,
      publishedEvent: events.some((event) => event.status === "PUBLISHED" || event.status === "ENDED"),
      connectedPayments: !!account,
      promotedEvent: promoted > 0,
    },
    promote: upcoming
      .filter((event) => !covered(event) && (viewsBy.get(event.id) ?? 0) >= PROMOTE_NUDGE_MIN_VIEWS)
      .map((event) => ({ eventId: event.id, name: event.nome, views7d: viewsBy.get(event.id) ?? 0 }))
      .sort((a, b) => b.views7d - a.views7d).slice(0, 3),
    tickets: upcoming
      .filter((event) => !event.ticketsEnabled && (waitBy.get(event.id) ?? 0) > 0)
      .map((event) => ({ eventId: event.id, name: event.nome, waitlisted: waitBy.get(event.id) ?? 0 }))
      .sort((a, b) => b.waitlisted - a.waitlisted).slice(0, 3),
  };
}
