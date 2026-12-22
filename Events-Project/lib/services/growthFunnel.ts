import prisma from "@/lib/prisma";
import { ADMIN_PROMOTION_PACKAGE_ID } from "@/lib/promotions";
import type { GrowthRange } from "@/lib/growth/marketing";

export type GrowthFunnel = {
  days: GrowthRange;
  from: string;
  to: string;
  visits: { organizerPage: number; ctaClicks: number; calculator: number; pitch: number };
  organizers: { active: number; firstEvent: number };
  events: { created: number };
  revenue: { paidOrders: number; ticketsSold: number; grossCents: number; feeCents: number; promotionsSold: number; promotionCents: number };
  daily: Array<{ day: string; organizerPage: number; ctaClicks: number }>;
  /** Public campaign pages (with consent): Réveillon page views, taps on its Compartilhar and on the home strip. */
  campaigns: { reveillonViews: number; reveillonShares: number; reveillonHomeClicks: number; weekendViews: number; weekendShares: number; drawerOpens: number; drawerBuyClicks: number; drawerPageClicks: number; drawerRouteClicks: number; homeMapViews: number; homeMapOpens: number; homeMapPinClicks: number; homeMapEventClicks: number; homeMapRouteClicks: number; homeMapCopyClicks: number; homeMapFullClicks: number };
  /** Weekend digest: current opt-ins and people sent a digest in the last 7 days (independent of the range). */
  digest: { subscribers: number; sentThisWeek: number };
};

const DAY_MS = 86_400_000;
const dayKey = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Sales funnel for the admin: sales-page visits, organizers creating events, ticket and highlight revenue. */
export async function getGrowthFunnel(days: GrowthRange, now = new Date()): Promise<GrowthFunnel> {
  const toDay = dayKey(now.getTime());
  const fromDay = dayKey(now.getTime() - (days - 1) * DAY_MS);
  const from = new Date(`${fromDay}T00:00:00.000Z`);
  const [metrics, created, orders, promotions, subscribers, sentThisWeek] = await Promise.all([
    prisma.marketingMetric.findMany({ where: { day: { gte: fromDay, lte: toDay } }, select: { day: true, key: true, count: true } }),
    prisma.eventHistory.findMany({ where: { action: "CREATED", createdAt: { gte: from } }, select: { promoterId: true } }),
    prisma.ticketOrder.findMany({ where: { status: "PAID", paidAt: { gte: from } }, select: { unitCents: true, quantity: true, discountCents: true, feeCents: true } }),
    prisma.eventPromotion.findMany({ where: { status: "ACTIVE", reviewedAt: { gte: from }, packageId: { not: ADMIN_PROMOTION_PACKAGE_ID } }, select: { amountCents: true } }),
    prisma.digestPreference.count(),
    prisma.digestPreference.count({ where: { lastSentAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } } }),
  ]);
  const promoters = [...new Set(created.map((row) => row.promoterId).filter((id): id is string => !!id))];
  const earlier = promoters.length
    ? await prisma.eventHistory.findMany({ where: { action: "CREATED", promoterId: { in: promoters }, createdAt: { lt: from } }, distinct: ["promoterId"], select: { promoterId: true } })
    : [];

  const visits = { organizerPage: 0, ctaClicks: 0, calculator: 0, pitch: 0 };
  const campaigns = { reveillonViews: 0, reveillonShares: 0, reveillonHomeClicks: 0, weekendViews: 0, weekendShares: 0, drawerOpens: 0, drawerBuyClicks: 0, drawerPageClicks: 0, drawerRouteClicks: 0, homeMapViews: 0, homeMapOpens: 0, homeMapPinClicks: 0, homeMapEventClicks: 0, homeMapRouteClicks: 0, homeMapCopyClicks: 0, homeMapFullClicks: 0 };
  const byDay = new Map<string, { organizerPage: number; ctaClicks: number }>();
  for (let time = from.getTime(); dayKey(time) <= toDay; time += DAY_MS) byDay.set(dayKey(time), { organizerPage: 0, ctaClicks: 0 });
  for (const row of metrics) {
    const slot = byDay.get(row.day);
    if (row.key === "organizer_page_view") { visits.organizerPage += row.count; if (slot) slot.organizerPage += row.count; }
    else if (row.key === "organizer_cta_click") { visits.ctaClicks += row.count; if (slot) slot.ctaClicks += row.count; }
    else if (row.key === "calculator_used") visits.calculator += row.count;
    else if (row.key === "pitch_view") visits.pitch += row.count;
    else if (row.key === "reveillon_view") campaigns.reveillonViews += row.count;
    else if (row.key === "reveillon_share") campaigns.reveillonShares += row.count;
    else if (row.key === "reveillon_home_click") campaigns.reveillonHomeClicks += row.count;
    else if (row.key === "weekend_view") campaigns.weekendViews += row.count;
    else if (row.key === "weekend_share") campaigns.weekendShares += row.count;
    else if (row.key === "drawer_open") campaigns.drawerOpens += row.count;
    else if (row.key === "drawer_buy_click") campaigns.drawerBuyClicks += row.count;
    else if (row.key === "drawer_page_click") campaigns.drawerPageClicks += row.count;
    else if (row.key === "drawer_route_click") campaigns.drawerRouteClicks += row.count;
    else if (row.key === "home_map_view") campaigns.homeMapViews += row.count;
    else if (row.key === "home_map_open") campaigns.homeMapOpens += row.count;
    else if (row.key === "home_map_pin_click") campaigns.homeMapPinClicks += row.count;
    else if (row.key === "home_map_event_click") campaigns.homeMapEventClicks += row.count;
    else if (row.key === "home_map_route_click") campaigns.homeMapRouteClicks += row.count;
    else if (row.key === "home_map_copy_click") campaigns.homeMapCopyClicks += row.count;
    else if (row.key === "home_map_full_click") campaigns.homeMapFullClicks += row.count;
  }

  return {
    days, from: fromDay, to: toDay, visits,
    organizers: { active: promoters.length, firstEvent: promoters.length - earlier.length },
    events: { created: created.length },
    revenue: {
      paidOrders: orders.length,
      ticketsSold: orders.reduce((sum, order) => sum + order.quantity, 0),
      grossCents: orders.reduce((sum, order) => sum + order.unitCents * order.quantity - order.discountCents, 0),
      feeCents: orders.reduce((sum, order) => sum + order.feeCents, 0),
      promotionsSold: promotions.length,
      promotionCents: promotions.reduce((sum, item) => sum + item.amountCents, 0),
    },
    daily: [...byDay].map(([day, value]) => ({ day, ...value })),
    campaigns,
    digest: { subscribers, sentThisWeek },
  };
}
