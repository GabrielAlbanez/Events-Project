import type { Evento } from "@/types";
import type { EventStatus } from "@/types/features";
import type { AiReviewResult } from "@/types/triage";
import { parseEventDate } from "./discoveryPeriod";
import { hasTicketLink } from "./moderation/rules";

/** Pure queue rules for the admin review workspace. No React, no I/O. */
export type QueueTab = "pending" | "published" | "changes" | "cancelled" | "ended" | "all";
/**
 * GET /api/admin/events returns rows by `updatedAt` desc without exposing the timestamp,
 * so "oldest" is the reverse of the server order (longest without an update), not a measured wait.
 */
export type QueueSort = "oldest" | "recent" | "eventDate" | "name" | "risk";
export type QueueFilter = { tab: QueueTab; importedOnly: boolean; query: string };
export type ReviewProblem = { id: string; label: string };

export const queueTabs: ReadonlyArray<{ id: QueueTab; label: string; status?: EventStatus }> = [
  { id: "pending", label: "Pendentes", status: "PENDING" },
  { id: "published", label: "Publicados", status: "PUBLISHED" },
  { id: "changes", label: "Correção solicitada", status: "CHANGES_REQUESTED" },
  { id: "cancelled", label: "Cancelados", status: "CANCELLED" },
  { id: "ended", label: "Encerrados", status: "ENDED" },
  { id: "all", label: "Todos" },
];

/** Key order is the order of the sort menu. */
export const queueSortLabels: Record<QueueSort, string> = {
  eventDate: "Começa antes",
  oldest: "Atualizados há mais tempo",
  recent: "Atualizados recentemente",
  name: "Nome (A-Z)",
  risk: "Risco da IA primeiro",
};

export function effectiveStatus(event: Pick<Evento, "status" | "validate">): EventStatus {
  return event.status ?? (event.validate ? "PUBLISHED" : "PENDING");
}

export function isPending(event: Pick<Evento, "status" | "validate">) {
  return effectiveStatus(event) === "PENDING";
}

export function matchesTab(event: Pick<Evento, "status" | "validate">, tab: QueueTab) {
  const definition = queueTabs.find(item => item.id === tab);
  return !definition?.status || effectiveStatus(event) === definition.status;
}

export function countByTab(events: Evento[], importedOnly = false): Record<QueueTab, number> {
  const counts: Record<QueueTab, number> = { pending: 0, published: 0, changes: 0, cancelled: 0, ended: 0, all: 0 };
  for (const event of events) {
    if (importedOnly && !event.aiImport) continue;
    counts.all++;
    const tab = queueTabs.find(item => item.status === effectiveStatus(event));
    if (tab) counts[tab.id]++;
  }
  return counts;
}

export function defaultTab(events: Evento[]): QueueTab {
  return events.some(isPending) ? "pending" : "all";
}

/** The pending queue starts with the events that happen first: those are the decisions that expire. */
export function defaultSort(tab: QueueTab): QueueSort {
  return tab === "pending" ? "eventDate" : "recent";
}

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

export function matchesQuery(event: Evento, query: string) {
  const term = normalize(query.trim());
  if (!term) return true;
  return [event.nome, event.descricao, event.organizerName, event.user?.name, event.endereco, event.category, event.dataInicio, event.dataFim]
    .some(value => typeof value === "string" && normalize(value).includes(term));
}

export function filterQueue(events: Evento[], { tab, importedOnly, query }: QueueFilter) {
  return events.filter(event => matchesTab(event, tab) && (!importedOnly || Boolean(event.aiImport)) && matchesQuery(event, query));
}

/** Result of "Validar com IA" while it still describes a pending event; null when missing or outdated. */
export function currentAiReview(event: Evento): AiReviewResult | null {
  const review = event.triage?.aiReview;
  return review && !review.stale && isPending(event) ? review.result : null;
}

export function countAiReviews(events: Evento[]): Record<AiReviewResult, number> {
  const counts: Record<AiReviewResult, number> = { approved: 0, check: 0, risk: 0, expired: 0 };
  for (const event of events) { const result = currentAiReview(event); if (result) counts[result]++; }
  return counts;
}

/** What the AI run covers: events still without a current result, or everything when all have one. */
export function aiReviewTargets(events: Evento[]): Evento[] {
  const pending = events.filter(isPending);
  const missing = pending.filter(event => !currentAiReview(event));
  return missing.length ? missing : pending;
}

const riskOrder: AiReviewResult[] = ["risk", "check", "approved", "expired"];
function riskRank(event: Evento) {
  const result = currentAiReview(event);
  return result ? riskOrder.indexOf(result) : riskOrder.length;
}

/** Last moment of the event (end of its last day), or null without a valid date. */
function eventEnd(event: Pick<Evento, "dataInicio" | "dataFim">) {
  const start = parseEventDate(event.dataInicio ?? "");
  if (!start) return null;
  const end = parseEventDate(event.dataFim ?? "");
  const last = new Date(Math.max(start.getTime(), end?.getTime() ?? 0));
  last.setHours(23, 59, 59, 999);
  return last;
}

/**
 * Expects `events` in server order; never mutates it.
 * "eventDate" (Começa antes): upcoming and ongoing events by start date, then events whose date already passed, then events without a date.
 */
export function sortQueue(events: Evento[], sort: QueueSort, now: Date = new Date()) {
  const rows = events.map((event, index) => ({ event, index }));
  const time = (event: Evento) => parseEventDate(event.dataInicio ?? "")?.getTime() ?? Number.POSITIVE_INFINITY;
  const group = (event: Evento) => { const end = eventEnd(event); return !end ? 2 : end.getTime() < now.getTime() ? 1 : 0; };
  rows.sort((a, b) => {
    if (sort === "oldest") return b.index - a.index;
    if (sort === "eventDate") {
      const difference = group(a.event) - group(b.event) || time(a.event) - time(b.event);
      if (difference) return difference;
    }
    if (sort === "risk") {
      const difference = riskRank(a.event) - riskRank(b.event);
      if (difference) return difference;
      return b.index - a.index;
    }
    if (sort === "name") {
      const difference = (a.event.nome ?? "").localeCompare(b.event.nome ?? "", "pt-BR", { sensitivity: "base" });
      if (difference) return difference;
    }
    return a.index - b.index;
  });
  return rows.map(row => row.event);
}

/** Next pending event after `currentId`, wrapping around; null when no other event is pending. */
export function nextPendingId(ordered: Evento[], currentId: string, excluded: ReadonlySet<string> = new Set()) {
  const start = ordered.findIndex(event => event.id === currentId);
  for (let step = 1; step <= ordered.length; step++) {
    const candidate = ordered[(Math.max(start, 0) + step) % ordered.length];
    if (candidate.id !== currentId && !excluded.has(candidate.id) && isPending(candidate)) return candidate.id;
  }
  return null;
}

const blank = (value: string | null | undefined) => !value || !value.trim();

/** Data gaps visible in the loaded event. They inform the reviewer and never block a decision. */
export function reviewProblems(event: Evento, now: Date = new Date()): ReviewProblem[] {
  const problems: ReviewProblem[] = [];
  if (blank(event.banner)) problems.push({ id: "banner", label: "Sem imagem de capa" });
  if (blank(event.descricao) || event.descricao.trim().length < 20) problems.push({ id: "description", label: "Descrição ausente ou muito curta" });
  if (blank(event.endereco)) problems.push({ id: "address", label: "Sem endereço" });
  if (event.lat == null || event.lng == null) problems.push({ id: "coordinates", label: "Sem posição no mapa" });
  const start = blank(event.dataInicio) ? null : parseEventDate(event.dataInicio);
  const end = blank(event.dataFim) ? null : parseEventDate(event.dataFim);
  if (!start) problems.push({ id: "date", label: "Data de início ausente ou inválida" });
  if (start && end && end.getTime() < start.getTime()) problems.push({ id: "date-order", label: "Término antes do início" });
  if (isPending(event) && (end ?? start)) {
    const last = new Date((end ?? start) as Date);
    last.setHours(23, 59, 59, 999);
    if (last.getTime() < now.getTime()) problems.push({ id: "past", label: "A data do evento já passou" });
  }
  if (event.isFree === false && !event.priceCents && !hasTicketLink(event.linkParaCompra)) problems.push({ id: "price", label: "Evento pago sem preço nem link de ingressos" });
  return problems;
}

export function queueSummary(events: Evento[], now: Date = new Date()) {
  const pending = events.filter(isPending);
  return {
    pending: pending.length,
    imported: pending.filter(event => event.aiImport).length,
    withProblems: pending.filter(event => reviewProblems(event, now).length > 0).length,
  };
}

/** Overview chips from loaded data and confirmed decisions; a zero never renders. */
export function overviewStats(summary: { imported: number; withProblems: number }, decided: number) {
  return [
    { id: "imported", value: summary.imported, label: summary.imported === 1 ? "importado" : "importados" },
    { id: "problems", value: summary.withProblems, label: "com dados a conferir" },
    { id: "decided", value: decided, label: decided === 1 ? "decidido nesta sessão" : "decididos nesta sessão" },
  ].filter(stat => stat.value > 0);
}

/** Share of this session's queue already decided, from 0 to 1. */
export function queueProgress(decided: number, pending: number) {
  const total = Math.max(decided, 0) + Math.max(pending, 0);
  return total ? Math.max(decided, 0) / total : 0;
}

const dayFormat = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" });

export function formatSchedule(event: Pick<Evento, "dataInicio" | "dataFim" | "startTime">) {
  const start = event.dataInicio ? parseEventDate(event.dataInicio) : null;
  if (!start) return "Data não informada";
  const end = event.dataFim ? parseEventDate(event.dataFim) : null;
  const first = dayFormat.format(start).replace(/\s+de\s+/g, " ").replace(".", "");
  const range = end && end.toDateString() !== start.toDateString() ? ` – ${dayFormat.format(end).replace(/\s+de\s+/g, " ").replace(".", "")}` : "";
  return `${first}${range}${event.startTime ? ` · ${event.startTime}` : ""}`;
}

const DAY = 86_400_000;
/** Events starting within this many days get the urgency treatment in the queue. */
export const SOON_DAYS = 3;
const shortDay = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });

export type RelativeStart = { label: string; tone: "soon" | "live" | "past" | "later"; days: number };

/** "hoje", "amanhã", "em 8 dias", "12 jan"; null without a valid start date. */
export function relativeStart(event: Pick<Evento, "dataInicio" | "dataFim">, now: Date = new Date()): RelativeStart | null {
  const start = parseEventDate(event.dataInicio ?? "");
  if (!start) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() - today.getTime()) / DAY);
  if (days < 0) {
    const end = eventEnd(event);
    return end && end.getTime() >= now.getTime() ? { label: "acontecendo", tone: "live", days } : { label: "data já passou", tone: "past", days };
  }
  const label = days === 0 ? "hoje" : days === 1 ? "amanhã" : days <= 30 ? `em ${days} dias` : shortDay.format(start).replace(/\s+de\s+/g, " ").replace(".", "");
  return { label, tone: days <= SOON_DAYS ? "soon" : "later", days };
}

/** City name from a Brazilian address ("…, Campinas, SP, 13088-658" or "… Campinas - SP"); null when it cannot be told. */
export function cityOf(address: string | null | undefined): string | null {
  const parts = (address ?? "").split(",").map(part => part.trim()).filter(Boolean);
  for (let index = parts.length - 1; index >= 0; index--) {
    const joined = /^([^\d]+?)\s*[-/]\s*([A-Z]{2})$/.exec(parts[index]);
    if (joined) return joined[1].split(" - ").pop()?.trim() || null;
    if (/^[A-Z]{2}$/.test(parts[index]) && index > 0 && !/\d/.test(parts[index - 1])) return parts[index - 1].split(" - ").pop()?.trim() || null;
  }
  return null;
}

/** Compact price for the queue: "Grátis", "R$ 25,00", or null when unknown. */
export function shortPrice(event: Pick<Evento, "isFree" | "priceCents">) {
  if (event.isFree) return "Grátis";
  return event.priceCents && event.priceCents > 0 ? formatPrice(event) : null;
}

export function formatPrice(event: Pick<Evento, "isFree" | "priceCents">) {
  if (event.isFree) return "Gratuito";
  if (event.priceCents && event.priceCents > 0) return (event.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return "Preço não informado";
}

export function organizerOf(event: Pick<Evento, "organizerName" | "user">) {
  return event.organizerName?.trim() || event.user?.name?.trim() || "Organizador não informado";
}

/** Only http(s) or same-origin paths may become links; anything else returns null. */
export function safeHref(value: string | null | undefined) {
  const url = value?.trim();
  if (!url) return null;
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\")) return url;
  try {
    const protocol = new URL(url).protocol;
    return protocol === "https:" || protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}
