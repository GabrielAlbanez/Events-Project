import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { createNotificationOnce } from "../notifications/create";
import { notificationCopy } from "../notifications/catalog";
import { eventInstant } from "../eventTime";
import { eventText, matchesMeaning } from "./searchMatch";

/** "Avise-me quando aparecer". No AI here: the filters were already understood by the search. */
export const MAX_ALERTS = 5;
const word = z.string().trim().max(60).regex(/^[\p{L}\p{N}][\p{L}\p{N} .,'’&/()+-]*$/u);
const optional = z.union([z.literal(""), word]);
export const alertFilterSchema = z.object({
  q: optional, termos: z.array(word).max(6), categoria: optional, cidade: optional,
  gratis: z.boolean(), preco: z.string().regex(/^(\d{1,6})?$/),
}).strict().refine(value => Boolean(value.q || value.categoria || value.cidade), "Diga o tema ou a cidade.");
export type AlertFilters = z.infer<typeof alertFilterSchema>;

export function alertLabel(filters: AlertFilters): string {
  return [filters.q, filters.categoria, filters.cidade, filters.gratis ? "grátis" : filters.preco ? `até R$ ${filters.preco}` : ""].filter(Boolean).join(" · ").slice(0, 160);
}

export interface AlertEvent {
  id: string; nome: string; descricao: string; endereco: string; category: string; isFree: boolean; priceCents: number;
  dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null; timezone: string; userId: string | null; validatedAt: Date | null;
}
const plain = (value: string) => ` ${value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

export function matchesAlert(event: AlertEvent, filters: AlertFilters, now: Date): boolean {
  const end = eventInstant(event.dataFim, event.endTime, event.timezone, "23:59");
  if (!end || end < now) return false;
  if (filters.q && !matchesMeaning(eventText(event), filters.q, filters.termos)) return false;
  if (filters.categoria && event.category !== filters.categoria) return false;
  // "Campinas, SP": the city part must be in the address.
  if (filters.cidade && !plain(event.endereco).includes(plain(filters.cidade.split(",")[0]))) return false;
  if (filters.gratis) return event.isFree;
  const max = Number(filters.preco) * 100;
  return !max || event.isFree || (event.priceCents > 0 && event.priceCents <= max);
}

export async function createAlert(db: PrismaClient, userId: string, input: unknown): Promise<{ ok: true; id: string; label: string } | { ok: false; error: string }> {
  const parsed = alertFilterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Não foi possível criar o aviso com esta busca. Inclua um tema ou uma cidade." };
  const label = alertLabel(parsed.data);
  const mine = await db.searchAlert.findMany({ where: { userId }, select: { id: true, label: true } });
  const same = mine.find(alert => alert.label === label);
  if (same) return { ok: true, id: same.id, label };
  if (mine.length >= MAX_ALERTS) return { ok: false, error: `Você já tem ${MAX_ALERTS} avisos. Apague um em Notificações para criar outro.` };
  const alert = await db.searchAlert.create({ data: { userId, label, filters: parsed.data as unknown as Prisma.InputJsonValue } });
  return { ok: true, id: alert.id, label };
}

const BATCH = 200;
/** Notifies people about events published since their alert was last checked. Safe to run twice: one notice per alert and event. */
export async function processSearchAlerts(db: PrismaClient, now = new Date()): Promise<{ checked: number; sent: number }> {
  const alerts = await db.searchAlert.findMany({ where: { checkedAt: { lt: now } }, orderBy: { checkedAt: "asc" }, take: BATCH });
  if (!alerts.length) return { checked: 0, sent: 0 };
  const events = await db.events.findMany({
    where: { status: "PUBLISHED", validatedAt: { gt: alerts[0].checkedAt, lte: now } }, take: 500, orderBy: { validatedAt: "asc" },
    select: { id: true, nome: true, descricao: true, endereco: true, category: true, isFree: true, priceCents: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, timezone: true, userId: true, validatedAt: true },
  });
  // When the batch is full, only what was really read counts as checked.
  const until = events.length === 500 ? events[499].validatedAt ?? now : now;
  let sent = 0;
  for (const alert of alerts) {
    const filters = alertFilterSchema.safeParse(alert.filters);
    const found = filters.success ? events.filter(event => event.userId !== alert.userId && event.validatedAt !== null && event.validatedAt > alert.checkedAt && matchesAlert(event, filters.data, now)).slice(0, 5) : [];
    for (const event of found) {
      await createNotificationOnce(db as unknown as Pick<Prisma.TransactionClient, "notification">, {
        ...notificationCopy({ userId: alert.userId, type: "EVENT_CHANGE" as const, href: `/eventos/${encodeURIComponent(event.id)}`, title: "Apareceu o que você procurava", message: `${event.nome} combina com o seu aviso “${alert.label}”.` }),
        groupKey: `search-alert:${alert.id}:${event.id}`.slice(0, 160),
      });
      sent++;
    }
    if (found.length) await db.communitySignal.create({ data: { room: `user:${alert.userId}` } });
    await db.searchAlert.updateMany({ where: { id: alert.id, checkedAt: alert.checkedAt }, data: { checkedAt: until } });
  }
  return { checked: alerts.length, sent };
}

const INTERVAL_MS = 60_000;
const BUDGET_MS = 1_500;
let lastRun = 0;
/** Throttled and time-boxed. Publishing or reading notifications never fails because of alerts. */
export async function runSearchAlerts(db: PrismaClient, force = false): Promise<void> {
  if (!force && Date.now() - lastRun < INTERVAL_MS) return;
  lastRun = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = processSearchAlerts(db).then(() => undefined, () => console.warn("search-alerts", "status=error"));
  try { await Promise.race([work, new Promise<void>(resolve => { timer = setTimeout(resolve, BUDGET_MS); })]); }
  finally { clearTimeout(timer); }
}
