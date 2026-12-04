import { PUBLIC_STAT_MIN } from "@/lib/growth/marketing";
import { PROMOTION_PACKAGES } from "@/lib/promotions";
import { ticketFeeCents, ticketNetCents } from "@/lib/tickets";
import type { PublicStats } from "@/lib/services/publicStats";

/*
 * Pure data and math for the sales pages (/para-organizadores and /apresentacao). Client-safe.
 * Rule: every number shown to visitors is either a real total (getPublicStats) or comes from
 * the same pricing constants the checkout uses. Simulations are always labeled as such.
 */

/** Lime primary CTA of the sales pages (kept here, outside client modules, so server pages can use it). */
export const salesPrimaryCta = "em-btn em-btn-primary min-h-12 px-6 text-[15px] shadow-[0_10px_30px_-12px_hsl(var(--cta)/0.7)]";

export type SalesStepId = "publica" | "mapa" | "inscricoes" | "pix" | "portaria" | "relatorio";
export type SalesStep = { id: SalesStepId; kicker: string; title: string; text: string };

/** The organizer's journey, in the order the product delivers it today. */
export const SALES_STEPS: readonly SalesStep[] = [
  { id: "publica", kicker: "Publicar", title: "Publique em poucos minutos", text: "Nome, data, local, capa e pronto. A triagem automática confere o evento e publica na hora quando está tudo certo, ou diz exatamente o que ajustar." },
  { id: "mapa", kicker: "Aparecer", title: "Apareça no mapa da cidade", text: "Seu evento vira um pin no mapa, entra na agenda e na busca por região e categoria de quem procura o que fazer por perto." },
  { id: "inscricoes", kicker: "Inscrever", title: "Receba inscrições com lotação", text: "Defina a capacidade. Quando lota, a lista de espera assume e promove pessoas automaticamente quando surge uma vaga." },
  { id: "pix", kicker: "Vender", title: "Venda ingressos por Pix", text: "Opcional: conecte sua conta do Mercado Pago e o valor de cada ingresso cai direto nela, com confirmação automática do Pix." },
  { id: "portaria", kicker: "Receber", title: "QR na porta, fila andando", text: "Cada participante tem um QR pessoal. Você e sua equipe fazem o check-in pelo celular, sem lista impressa." },
  { id: "relatorio", kicker: "Medir", title: "Saiba quem realmente veio", text: "Visualizações, inscrições, lista de espera e comparecimento por evento, para decidir a próxima edição com dados." },
] as const;

export type PublicStatKey = "publishedEvents" | "eventsHosted" | "registrations" | "checkIns" | "organizers";
export type PublicStatItem = { key: PublicStatKey; value: number; label: string };

const STAT_LABELS: Record<PublicStatKey, string> = {
  publishedEvents: "eventos no mapa agora",
  eventsHosted: "eventos já divulgados",
  registrations: "inscrições confirmadas",
  checkIns: "check-ins feitos na porta",
  organizers: "organizadores",
};
const STAT_ORDER: readonly PublicStatKey[] = ["publishedEvents", "eventsHosted", "registrations", "checkIns", "organizers"];

/**
 * Real totals that are worth showing: null stats (database unreachable) show nothing,
 * and any single counter below PUBLIC_STAT_MIN is hidden.
 */
export function visiblePublicStats(stats: PublicStats | null | undefined): PublicStatItem[] {
  if (!stats) return [];
  return STAT_ORDER
    .map((key) => ({ key, value: stats[key], label: STAT_LABELS[key] }))
    .filter((item) => Number.isFinite(item.value) && item.value >= PUBLIC_STAT_MIN);
}

export const formatCount = (value: number) => new Intl.NumberFormat("pt-BR").format(value);
export const formatBRL = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export type CalculatorResult = { grossCents: number; feeCents: number; netCents: number; paybackTickets: number | null };

/** Highlight package used in the "pays for itself" line: the longest one. */
export const PAYBACK_PACKAGE = PROMOTION_PACKAGES[PROMOTION_PACKAGES.length - 1];

/**
 * Revenue for `quantity` tickets at `priceCents`, one ticket per order: the same fee helper the checkout uses
 * (10%, rounded half up, taken from the organizer's amount). Mercado Pago's own Pix fee is not included.
 */
export function calculateRevenue(priceCents: number, quantity: number): CalculatorResult {
  const price = Math.max(0, Math.round(priceCents));
  const count = Math.max(0, Math.floor(quantity));
  const feeCents = ticketFeeCents(price) * count;
  const netPerTicket = ticketNetCents(price);
  return {
    grossCents: price * count,
    feeCents,
    netCents: netPerTicket * count,
    paybackTickets: netPerTicket > 0 ? Math.ceil(PAYBACK_PACKAGE.amountCents / netPerTicket) : null,
  };
}
