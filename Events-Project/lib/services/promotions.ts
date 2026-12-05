import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { createNotification, createNotifications } from "@/lib/notifications/create";
import { notificationCopy } from "@/lib/notifications/catalog";
import type { ResolveAdminId, ResolveCurrentUser } from "@/lib/services/authContext";
import {
  ADMIN_PROMOTION_PACKAGE_ID, OPEN_PROMOTION_STATUSES, PROMOTION_PACKAGES, computeActivationWindow, eventPromotionBlock, isCourtesyPromotion, formatPromotionAmount, formatPromotionDate,
  getPromotionPackage, isPromotionActive, promotionComparisonRange, promotionEligibility, shortPromotionCode, summarizePromotionResult,
  type PromotionPackage, type PromotionResultSummary, type PromotionStatusValue,
} from "@/lib/promotions";
import {
  cancelPromotionSchema, createPromotionSchema, endCourtesyPromotionSchema, grantPromotionSchema, markPromotionPaidSchema, promotableEventIdSchema, promotableSearchSchema, reviewPromotionSchema,
} from "@/schemas/promotions";

type Clock = () => Date;
const systemClock: Clock = () => new Date();

export type PromotionResult<T = undefined> = { success: true; message: string; data: T } | { success: false; message: string };
export type PromotionView = {
  id: string; code: string; packageId: string; days: number; amountCents: number; status: PromotionStatusValue;
  payerNote: string | null; reviewNote: string | null; startsAt: string | null; endsAt: string | null; createdAt: string;
};
export type PromotionPaymentInfo = { key: string; name: string };
export type PromotionOverview = {
  event: { id: string; nome: string; status: string };
  /** Why a new order cannot be created now (null when it can). */
  blockedReason: string | null;
  payment: PromotionPaymentInfo | null;
  packages: PromotionPackage[];
  open: PromotionView | null;
  /** End of the running (or stacked) highlight chain; null when nothing is active. */
  activeUntil: string | null;
  history: PromotionView[];
  /** Performance of the latest highlight that already started (running or ended); null when none started. */
  result: PromotionHighlightResult | null;
  /** True when the metrics could not be read now (the rest of the overview still loads). */
  resultUnavailable: boolean;
};
export type PromotionHighlightResult = PromotionResultSummary & { promotionId: string; code: string; startsAt: string; endsAt: string };
/** One-page highlight report for the event owner or an admin. result is null when there is nothing to compare yet. */
export type PromotionReport = {
  event: { id: string; nome: string; dataInicio: string };
  promotion: PromotionView & { courtesy: boolean };
  result: PromotionHighlightResult | null;
  resultUnavailable: boolean;
};
export type PromotionQueueItem = PromotionView & {
  event: { id: string; nome: string; dataInicio: string };
  organizer: { id: string; name: string | null; email: string | null };
};
/** Organizer reminder: own unpaid orders only, without contact data. */
export type PromotionPendingItem = { id: string; code: string; days: number; amountCents: number; createdAt: string; event: { id: string; nome: string } };
export type PromotionReviewList = { queue: PromotionQueueItem[]; unpaid: PromotionQueueItem[]; active: PromotionActiveItem[] };
export type PromotionActiveItem = {
  id: string; code: string; days: number; startsAt: string | null; endsAt: string | null; event: { id: string; nome: string };
  packageId: string;
  /** Granted for free by an admin (can be ended early); paid highlights cannot. */
  courtesy: boolean;
};
/** Event an admin can highlight: published and not ended. No contact data. */
export type PromotableEventItem = {
  id: string; nome: string; dataInicio: string;
  organizer: { id: string; name: string | null } | null;
  /** End of the running or scheduled highlight chain; null when nothing is booked. */
  featuredUntil: string | null;
  featuredNow: boolean;
};
export type GrantedPromotion = { id: string; startsAt: string; endsAt: string; notified: boolean };

const viewSelect = {
  id: true, packageId: true, days: true, amountCents: true, status: true, payerNote: true, reviewNote: true,
  startsAt: true, endsAt: true, createdAt: true,
} satisfies Prisma.EventPromotionSelect;
type ViewRow = Prisma.EventPromotionGetPayload<{ select: typeof viewSelect }>;
const iso = (value: Date | null) => (value ? new Date(value).toISOString() : null);
function toView(row: ViewRow): PromotionView {
  return {
    id: row.id, code: shortPromotionCode(row.id), packageId: row.packageId, days: row.days, amountCents: row.amountCents,
    status: row.status, payerNote: row.payerNote, reviewNote: row.reviewNote, startsAt: iso(row.startsAt), endsAt: iso(row.endsAt),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

const denied = { success: false as const, message: "Acesso negado." };
const unavailable = "Pagamento indisponível no momento.";
const notReviewable = "Este pedido não está mais aberto para análise.";
const genericError = { success: false as const, message: "Não foi possível concluir agora. Tente novamente em alguns minutos." };
const ownerHref = (eventId: string) => `/myEvents/${encodeURIComponent(eventId)}/destaque`;

/** Server-only Pix details. Never exposed through NEXT_PUBLIC variables. */
export function promotionPaymentConfig(): PromotionPaymentInfo | null {
  const key = process.env.FEATURED_PIX_KEY?.trim();
  const name = process.env.FEATURED_PIX_NAME?.trim();
  return key && name ? { key, name } : null;
}

const eventSelect = { id: true, nome: true, userId: true, status: true, dataFim: true, endTime: true, timezone: true } satisfies Prisma.EventsSelect;

export async function getPromotionOverview(eventId: string, resolveCurrentUser: ResolveCurrentUser, now: Clock = systemClock): Promise<PromotionResult<PromotionOverview>> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  if (typeof eventId !== "string" || !eventId || eventId.length > 64) return { success: false, message: "Evento não encontrado." };
  try {
    const event = await prisma.events.findFirst({ where: { id: eventId, userId: user.id }, select: eventSelect });
    if (!event) return { success: false, message: "Evento não encontrado ou sem permissão para destacá-lo." };
    const rows = await prisma.eventPromotion.findMany({ where: { eventId: event.id }, orderBy: { createdAt: "desc" }, take: 20, select: viewSelect });
    const current = now();
    const open = rows.find((row) => OPEN_PROMOTION_STATUSES.includes(row.status)) ?? null;
    const runningOrScheduled = rows.filter((row) => row.status === "ACTIVE" && row.endsAt && row.endsAt.getTime() > current.getTime());
    const activeUntil = runningOrScheduled.some((row) => isPromotionActive(row, current))
      ? computeActivationWindow(0, current, runningOrScheduled).endsAt.toISOString()
      : null;
    const payment = promotionPaymentConfig();
    const { result, resultUnavailable } = await loadHighlightResult(event.id, rows, current);
    const blockedReason = promotionEligibility(event, user.id, current) ?? (open ? "Já existe um pedido em aberto para este evento." : payment ? null : unavailable);
    return {
      success: true, message: "",
      data: {
        event: { id: event.id, nome: event.nome, status: event.status }, blockedReason, payment,
        packages: [...PROMOTION_PACKAGES], open: open ? toView(open) : null, activeUntil, history: rows.slice(0, 8).map(toView),
        result, resultUnavailable,
      },
    };
  } catch {
    console.warn("promotion-overview-failed");
    return genericError;
  }
}

/** Latest ACTIVE highlight that already started (running or ended) and its metrics, read only for this event. */
async function loadHighlightResult(eventId: string, rows: ViewRow[], current: Date): Promise<{ result: PromotionHighlightResult | null; resultUnavailable: boolean }> {
  const latest = rows
    .filter((row) => row.status === "ACTIVE" && row.startsAt && row.endsAt && row.startsAt.getTime() <= current.getTime())
    .sort((a, b) => b.startsAt!.getTime() - a.startsAt!.getTime())[0];
  return latest ? loadPromotionResult(eventId, latest, current) : { result: null, resultUnavailable: false };
}

/** Funnel of one started highlight vs the same number of days right before it: metrics and sign-ups of this event only. */
async function loadPromotionResult(eventId: string, latest: ViewRow, current: Date): Promise<{ result: PromotionHighlightResult | null; resultUnavailable: boolean }> {
  const range = latest.startsAt && latest.endsAt ? promotionComparisonRange(latest, current) : null;
  if (!range) return { result: null, resultUnavailable: false };
  // EventMetric days are UTC keys, so sign-ups use the same UTC day bounds.
  const since = new Date(`${range.from}T00:00:00.000Z`);
  const until = new Date(`${range.to}T23:59:59.999Z`);
  try {
    const [metrics, signedUp, checkedIn] = await Promise.all([
      prisma.eventMetric.findMany({
        where: { eventId, day: { gte: range.from, lte: range.to } },
        select: { day: true, views: true, ticketClicks: true },
        take: 120,
      }),
      prisma.eventRegistration.findMany({
        where: { eventId, status: { in: ["CONFIRMED", "CHECKED_IN", "WAITLISTED"] }, createdAt: { gte: since, lte: until } },
        select: { status: true, createdAt: true },
        take: 5000,
      }),
      prisma.eventRegistration.findMany({
        where: { eventId, status: "CHECKED_IN", checkedInAt: { gte: since, lte: until } },
        select: { checkedInAt: true },
        take: 5000,
      }),
    ]);
    // Sign-ups count on their sign-up day and check-ins on their check-in day, so each list feeds only its own counter.
    const registrations = [
      ...signedUp.map((row) => ({ status: row.status === "WAITLISTED" ? "WAITLISTED" : "CONFIRMED", createdAt: row.createdAt, checkedInAt: null })),
      ...checkedIn.map((row) => ({ status: "CHECKED_IN", createdAt: null, checkedInAt: row.checkedInAt })),
    ];
    const summary = summarizePromotionResult(latest, metrics, current, registrations);
    if (!summary) return { result: null, resultUnavailable: false };
    return {
      result: { ...summary, promotionId: latest.id, code: shortPromotionCode(latest.id), startsAt: latest.startsAt!.toISOString(), endsAt: latest.endsAt!.toISOString() },
      resultUnavailable: false,
    };
  } catch {
    console.warn("promotion-result-failed");
    return { result: null, resultUnavailable: true };
  }
}

/**
 * One-page report of a highlight that already started (paid or courtesy): the event owner or an admin.
 * Only counts of this event; no contact data.
 */
export async function getPromotionReport(
  eventId: unknown, promotionId: unknown, resolveCurrentUser: ResolveCurrentUser, resolveAdminId: ResolveAdminId, now: Clock = systemClock,
): Promise<PromotionResult<PromotionReport>> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  const ids = promotableEventIdSchema.safeParse(eventId), promotion = promotableEventIdSchema.safeParse(promotionId);
  const notFound = { success: false as const, message: "Relatório não encontrado." };
  if (!ids.success || !promotion.success) return notFound;
  try {
    const row = await prisma.eventPromotion.findFirst({
      where: { id: promotion.data, eventId: ids.data, status: "ACTIVE" },
      select: { ...viewSelect, event: { select: { id: true, nome: true, userId: true, dataInicio: true } } },
    });
    if (!row || !row.event) return notFound;
    if (row.event.userId !== user.id && !(await resolveAdminId())) return notFound;
    const current = now();
    if (!row.startsAt || !row.endsAt || row.startsAt.getTime() > current.getTime()) {
      return { success: false, message: "Este destaque ainda não começou. O relatório aparece no primeiro dia." };
    }
    const { result, resultUnavailable } = await loadPromotionResult(row.event.id, row, current);
    return {
      success: true, message: "",
      data: {
        event: { id: row.event.id, nome: row.event.nome, dataInicio: row.event.dataInicio },
        promotion: { ...toView(row), courtesy: isCourtesyPromotion(row.packageId) },
        result, resultUnavailable,
      },
    };
  } catch {
    console.warn("promotion-report-failed");
    return genericError;
  }
}

export async function createPromotionOrder(rawInput: unknown, resolveCurrentUser: ResolveCurrentUser, now: Clock = systemClock): Promise<PromotionResult<PromotionView>> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  const parsed = createPromotionSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "Escolha um pacote válido." };
  const pack = getPromotionPackage(parsed.data.packageId);
  if (!pack) return { success: false, message: "Escolha um pacote válido." };
  if (!promotionPaymentConfig()) return { success: false, message: unavailable };
  try {
    return await prisma.$transaction(async (tx) => {
      const event = await tx.events.findFirst({ where: { id: parsed.data.eventId, userId: user.id }, select: eventSelect });
      const reason = promotionEligibility(event, user.id, now());
      if (reason || !event) return { success: false as const, message: reason ?? "Evento não encontrado." };
      const open = await tx.eventPromotion.findFirst({ where: { eventId: event.id, status: { in: OPEN_PROMOTION_STATUSES } }, select: { id: true } });
      if (open) return { success: false as const, message: "Já existe um pedido em aberto para este evento." };
      const created = await tx.eventPromotion.create({
        data: { eventId: event.id, userId: user.id, packageId: pack.id, days: pack.days, amountCents: pack.amountCents },
        select: viewSelect,
      });
      // Admins hear about the order at once: if the Pix arrives before "Já paguei", it can be confirmed from the unpaid list.
      const admins = await tx.user.findMany({ where: { role: "ADMIN", suspendedAt: null }, select: { id: true } });
      await createNotifications(tx, admins.map((admin) => notificationCopy({
        userId: admin.id, type: "ADMIN" as const, href: "/admin/destaques", groupKey: `promotion-new:${created.id}`,
        title: "Novo pedido de destaque",
        message: `${event.nome} · ${pack.days} dias · ${formatPromotionAmount(pack.amountCents)} · pedido ${shortPromotionCode(created.id)} · aguardando Pix`,
      })));
      return { success: true as const, message: "Pedido criado. Faça o Pix e avise quando pagar.", data: toView(created) };
    }, { isolationLevel: "Serializable" });
  } catch {
    console.warn("promotion-create-failed");
    return genericError;
  }
}

export async function markPromotionPaid(rawInput: unknown, resolveCurrentUser: ResolveCurrentUser, now: Clock = systemClock): Promise<PromotionResult> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  const parsed = markPromotionPaidSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "A observação pode ter até 200 caracteres." };
  try {
    return await prisma.$transaction(async (tx) => {
      const order = await tx.eventPromotion.findFirst({
        where: { id: parsed.data.promotionId, userId: user.id, status: "PENDING_PAYMENT" },
        select: { id: true, days: true, amountCents: true, event: { select: { nome: true } } },
      });
      if (!order) return { success: false as const, message: "Este pedido não está mais aguardando pagamento." };
      const changed = await tx.eventPromotion.updateMany({
        where: { id: order.id, status: "PENDING_PAYMENT" },
        data: { status: "AWAITING_REVIEW", payerNote: parsed.data.note || null, updatedAt: now() },
      });
      if (!changed.count) return { success: false as const, message: "Este pedido não está mais aguardando pagamento." };
      const admins = await tx.user.findMany({ where: { role: "ADMIN", suspendedAt: null }, select: { id: true } });
      await createNotifications(tx, admins.map((admin) => notificationCopy({
        userId: admin.id, type: "ADMIN" as const, href: "/admin/destaques", groupKey: `promotion-paid:${order.id}`,
        title: "Pagamento de destaque informado",
        message: `${order.event.nome} · ${order.days} dias · ${formatPromotionAmount(order.amountCents)} · pedido ${shortPromotionCode(order.id)}`,
      })));
      return { success: true as const, message: "Recebemos seu aviso. O destaque começa assim que confirmarmos o pagamento.", data: undefined };
    });
  } catch {
    console.warn("promotion-paid-failed");
    return genericError;
  }
}

export async function cancelPromotionOrder(rawInput: unknown, resolveCurrentUser: ResolveCurrentUser, now: Clock = systemClock): Promise<PromotionResult> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  const parsed = cancelPromotionSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "Pedido inválido." };
  try {
    const changed = await prisma.eventPromotion.updateMany({
      where: { id: parsed.data.promotionId, userId: user.id, status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED", updatedAt: now() },
    });
    return changed.count
      ? { success: true, message: "Pedido cancelado.", data: undefined }
      : { success: false, message: "Somente pedidos aguardando pagamento podem ser cancelados." };
  } catch {
    console.warn("promotion-cancel-failed");
    return genericError;
  }
}

/** Reminder for the signed-in organizer: only their own orders still waiting for "Já paguei". */
export async function listMyPendingPromotions(resolveCurrentUser: ResolveCurrentUser): Promise<PromotionResult<PromotionPendingItem[]>> {
  const user = await resolveCurrentUser();
  if (!user) return denied;
  try {
    const rows = await prisma.eventPromotion.findMany({
      where: { userId: user.id, status: "PENDING_PAYMENT" }, orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, days: true, amountCents: true, createdAt: true, event: { select: { id: true, nome: true } } },
    });
    return {
      success: true, message: "",
      data: rows.map((row) => ({
        id: row.id, code: shortPromotionCode(row.id), days: row.days, amountCents: row.amountCents,
        createdAt: new Date(row.createdAt).toISOString(), event: { id: row.event.id, nome: row.event.nome },
      })),
    };
  } catch {
    console.warn("promotion-pending-list-failed");
    return genericError;
  }
}

const queueSelect = {
  ...viewSelect, event: { select: { id: true, nome: true, dataInicio: true } }, user: { select: { id: true, name: true, email: true } },
} satisfies Prisma.EventPromotionSelect;
type QueueRow = Prisma.EventPromotionGetPayload<{ select: typeof queueSelect }>;
const toQueueItem = (row: QueueRow): PromotionQueueItem => ({ ...toView(row), event: row.event, organizer: row.user });

export async function listPromotionReview(resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult<PromotionReviewList>> {
  if (!await resolveAdminId()) return denied;
  try {
    const current = now();
    const [queue, unpaid, active] = await Promise.all([
      prisma.eventPromotion.findMany({ where: { status: "AWAITING_REVIEW" }, orderBy: { updatedAt: "asc" }, take: 100, select: queueSelect }),
      // Orders whose organizer may have paid but never clicked "Já paguei": the admin can still check the Pix by code and amount.
      prisma.eventPromotion.findMany({ where: { status: "PENDING_PAYMENT" }, orderBy: { createdAt: "desc" }, take: 100, select: queueSelect }),
      prisma.eventPromotion.findMany({
        where: { status: "ACTIVE", endsAt: { gt: current } }, orderBy: { endsAt: "asc" }, take: 100,
        select: { id: true, days: true, packageId: true, startsAt: true, endsAt: true, event: { select: { id: true, nome: true } } },
      }),
    ]);
    return {
      success: true, message: "",
      data: {
        queue: queue.map(toQueueItem),
        unpaid: unpaid.map(toQueueItem),
        active: active.map((row) => ({
          id: row.id, code: shortPromotionCode(row.id), days: row.days, startsAt: iso(row.startsAt), endsAt: iso(row.endsAt), event: row.event,
          packageId: row.packageId, courtesy: isCourtesyPromotion(row.packageId),
        })),
      },
    };
  } catch {
    console.warn("promotion-review-list-failed");
    return genericError;
  }
}

/** Admin decision. Confirming stacks after any running highlight of the same event. The row keeps reviewer, time and reason as its audit trail. */
export async function reviewPromotion(rawInput: unknown, resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult> {
  const adminId = await resolveAdminId();
  if (!adminId) return denied;
  const parsed = reviewPromotionSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "Informe o motivo da recusa (3 a 300 caracteres)." };
  const input = parsed.data;
  try {
    return await prisma.$transaction(async (tx) => {
      // Unpaid orders are reviewable too: the organizer may have paid and forgotten to click "Já paguei".
      const order = await tx.eventPromotion.findFirst({
        where: { id: input.promotionId, status: { in: OPEN_PROMOTION_STATUSES } },
        select: { id: true, eventId: true, userId: true, days: true, event: { select: eventSelect } },
      });
      if (!order) return { success: false as const, message: notReviewable };
      const current = now();
      if (input.decision === "confirm") {
        // The event may have been cancelled, unpublished or ended since the order was paid: keep it queued for rejection/refund.
        const reason = promotionEligibility(order.event, order.userId, current);
        if (reason) return { success: false as const, message: `Não é possível ativar: ${reason} Recuse o pedido e devolva o Pix.` };
        const running = await tx.eventPromotion.findMany({ where: { eventId: order.eventId, status: "ACTIVE", endsAt: { gt: current } }, select: { endsAt: true } });
        const window = computeActivationWindow(order.days, current, running);
        const changed = await tx.eventPromotion.updateMany({
          where: { id: order.id, status: { in: OPEN_PROMOTION_STATUSES } },
          data: { status: "ACTIVE", startsAt: window.startsAt, endsAt: window.endsAt, reviewedBy: adminId, reviewedAt: current, reviewNote: null, updatedAt: current },
        });
        if (!changed.count) return { success: false as const, message: notReviewable };
        const scheduled = window.startsAt.getTime() > current.getTime();
        await createNotification(tx, notificationCopy({
          userId: order.userId, type: "SYSTEM" as const, href: ownerHref(order.eventId), groupKey: `promotion-review:${order.id}`,
          title: scheduled ? "Seu destaque foi aprovado" : "Seu destaque está no ar",
          message: scheduled
            ? `${order.event.nome} fica em destaque de ${formatPromotionDate(window.startsAt)} até ${formatPromotionDate(window.endsAt)}.`
            : `${order.event.nome} fica em destaque até ${formatPromotionDate(window.endsAt)}.`,
        }));
        await tx.communitySignal.create({ data: { room: `user:${order.userId}` } });
        return { success: true as const, message: "Destaque confirmado.", data: undefined };
      }
      const changed = await tx.eventPromotion.updateMany({
        where: { id: order.id, status: { in: OPEN_PROMOTION_STATUSES } },
        data: { status: "REJECTED", reviewNote: input.reason, reviewedBy: adminId, reviewedAt: current, updatedAt: current },
      });
      if (!changed.count) return { success: false as const, message: notReviewable };
      await createNotification(tx, notificationCopy({
        userId: order.userId, type: "SYSTEM" as const, href: ownerHref(order.eventId), groupKey: `promotion-review:${order.id}`,
        title: "Pedido de destaque recusado", message: `${order.event.nome}: ${input.reason}`,
      }));
      await tx.communitySignal.create({ data: { room: `user:${order.userId}` } });
      return { success: true as const, message: "Pedido recusado.", data: undefined };
    }, { isolationLevel: "Serializable" });
  } catch {
    console.warn("promotion-review-failed");
    return genericError;
  }
}

const DISPLAY_TIMEZONE = "America/Sao_Paulo";
const todayKey = (current: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: DISPLAY_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(current);

/** Admin search for events that can get a courtesy highlight: published, not ended, matched by name. */
export async function searchPromotableEvents(rawQuery: unknown, resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult<PromotableEventItem[]>> {
  if (!await resolveAdminId()) return denied;
  const parsed = promotableSearchSchema.safeParse(typeof rawQuery === "string" ? rawQuery : "");
  if (!parsed.success) return { success: false, message: "Busca inválida." };
  const query = parsed.data;
  try {
    const current = now();
    const rows = await prisma.events.findMany({
      where: { status: "PUBLISHED", dataFim: { gte: todayKey(current) }, ...(query ? { nome: { contains: query, mode: "insensitive" as const } } : {}) },
      orderBy: { dataInicio: "asc" }, take: 40,
      select: { ...eventSelect, dataInicio: true },
    });
    const events = rows.filter((row) => !eventPromotionBlock(row, current)).slice(0, 20);
    return { success: true, message: "", data: await describePromotable(events, current) };
  } catch {
    console.warn("promotion-search-failed");
    return genericError;
  }
}

type PromotableRow = { id: string; nome: string; dataInicio: string; userId: string | null };

/** Adds the organizer name and the booked highlight chain to events an admin can highlight. */
async function describePromotable(events: PromotableRow[], current: Date): Promise<PromotableEventItem[]> {
  const ids = events.map((row) => row.id);
  if (!ids.length) return [];
  const ownerIds = [...new Set(events.map((row) => row.userId).filter((id): id is string => !!id))];
  const [owners, booked] = await Promise.all([
    ownerIds.length ? prisma.user.findMany({ where: { id: { in: ownerIds } }, select: { id: true, name: true } }) : Promise.resolve([]),
    prisma.eventPromotion.findMany({ where: { eventId: { in: ids }, status: "ACTIVE", endsAt: { gt: current } }, select: { eventId: true, status: true, startsAt: true, endsAt: true } }),
  ]);
  return events.map((row) => {
    const chain = booked.filter((item) => item.eventId === row.id);
    const owner = owners.find((item) => item.id === row.userId);
    return {
      id: row.id, nome: row.nome, dataInicio: row.dataInicio,
      organizer: owner ? { id: owner.id, name: owner.name } : null,
      featuredUntil: chain.length ? computeActivationWindow(0, current, chain).endsAt.toISOString() : null,
      featuredNow: chain.some((item) => isPromotionActive(item, current)),
    };
  });
}

/** Admin shortcut from the event page: one event by id, refused with the reason when it cannot be highlighted. */
export async function getPromotableEvent(eventId: unknown, resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult<PromotableEventItem>> {
  if (!await resolveAdminId()) return denied;
  const parsed = promotableEventIdSchema.safeParse(eventId);
  if (!parsed.success) return { success: false, message: "Evento não encontrado." };
  try {
    const current = now();
    const row = await prisma.events.findFirst({ where: { id: parsed.data }, select: { ...eventSelect, dataInicio: true } });
    const block = eventPromotionBlock(row, current);
    if (block || !row) return { success: false, message: block ?? "Evento não encontrado." };
    const [item] = await describePromotable([row], current);
    return { success: true, message: "", data: item };
  } catch {
    console.warn("promotion-event-lookup-failed");
    return genericError;
  }
}

/** Admin courtesy highlight: free, active at once (or right after the running chain), audited by reviewer and time, and the organizer is told. */
export async function grantPromotion(rawInput: unknown, resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult<GrantedPromotion>> {
  const adminId = await resolveAdminId();
  if (!adminId) return denied;
  const parsed = grantPromotionSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "Escolha um evento e de 1 a 30 dias." };
  const input = parsed.data;
  try {
    return await prisma.$transaction(async (tx) => {
      const current = now();
      const event = await tx.events.findFirst({ where: { id: input.eventId }, select: eventSelect });
      const block = eventPromotionBlock(event, current);
      if (block || !event) return { success: false as const, message: block ?? "Evento não encontrado." };
      const running = await tx.eventPromotion.findMany({ where: { eventId: event.id, status: "ACTIVE", endsAt: { gt: current } }, select: { endsAt: true } });
      const window = computeActivationWindow(input.days, current, running);
      const created = await tx.eventPromotion.create({
        data: {
          eventId: event.id, userId: event.userId ?? adminId, packageId: ADMIN_PROMOTION_PACKAGE_ID, days: input.days, amountCents: 0,
          status: "ACTIVE", startsAt: window.startsAt, endsAt: window.endsAt, reviewedBy: adminId, reviewedAt: current,
        },
        select: { id: true },
      });
      const scheduled = window.startsAt.getTime() > current.getTime();
      if (event.userId) {
        await createNotification(tx, notificationCopy({
          userId: event.userId, type: "SYSTEM" as const, href: ownerHref(event.id), groupKey: `promotion-grant:${created.id}`,
          title: scheduled ? "Seu evento vai ficar em destaque" : "Seu evento está em destaque",
          message: scheduled
            ? `${event.nome} fica em destaque de ${formatPromotionDate(window.startsAt)} até ${formatPromotionDate(window.endsAt)}, cortesia da equipe EventMap.`
            : `${event.nome} ganhou destaque da equipe EventMap até ${formatPromotionDate(window.endsAt)}.`,
        }));
        await tx.communitySignal.create({ data: { room: `user:${event.userId}` } });
      }
      return {
        success: true as const,
        message: scheduled
          ? `Destaque agendado de ${formatPromotionDate(window.startsAt)} até ${formatPromotionDate(window.endsAt)}.`
          : `${event.nome} está em destaque até ${formatPromotionDate(window.endsAt)}.`,
        data: { id: created.id, startsAt: window.startsAt.toISOString(), endsAt: window.endsAt.toISOString(), notified: Boolean(event.userId) },
      };
    }, { isolationLevel: "Serializable" });
  } catch {
    console.warn("promotion-grant-failed");
    return genericError;
  }
}

/** Ends a courtesy highlight now (or cancels it if it has not started). Paid highlights are never ended here. */
export async function endCourtesyPromotion(rawInput: unknown, resolveAdminId: ResolveAdminId, now: Clock = systemClock): Promise<PromotionResult> {
  if (!await resolveAdminId()) return denied;
  const parsed = endCourtesyPromotionSchema.safeParse(rawInput);
  if (!parsed.success) return { success: false, message: "Destaque inválido." };
  const notEndable = { success: false as const, message: "Esta cortesia já terminou ou não pode ser encerrada aqui." };
  try {
    return await prisma.$transaction(async (tx) => {
      const current = now();
      const row = await tx.eventPromotion.findFirst({
        where: { id: parsed.data.promotionId, status: "ACTIVE", packageId: ADMIN_PROMOTION_PACKAGE_ID, endsAt: { gt: current } },
        select: { id: true, startsAt: true },
      });
      if (!row) return notEndable;
      const notStarted = row.startsAt != null && row.startsAt.getTime() > current.getTime();
      const changed = await tx.eventPromotion.updateMany({
        where: { id: row.id, status: "ACTIVE", packageId: ADMIN_PROMOTION_PACKAGE_ID },
        data: notStarted ? { status: "CANCELLED", updatedAt: current } : { endsAt: current, updatedAt: current },
      });
      if (!changed.count) return notEndable;
      return { success: true as const, message: notStarted ? "Cortesia agendada cancelada." : "Destaque encerrado.", data: undefined };
    }, { isolationLevel: "Serializable" });
  } catch {
    console.warn("promotion-end-failed");
    return genericError;
  }
}
