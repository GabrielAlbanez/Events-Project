import type { AiReviewResult, TriageRecordItem, TriageSkipReason } from "../../types/triage";
import type { VerifiedEventImport } from "../aiEvents/provider";
import type { AiVerdict } from "./gemini";
import { eventRuleFindings, hasTicketLink, type ImageSize, type TriageEventInput } from "./rules";

/** Pure rules of "Validar com IA": the four steps and the result. No database, no network. */
const RESULTS: AiReviewResult[] = ["approved", "check", "risk", "expired"];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface ReviewEventInput extends TriageEventInput { startTime: string | null }
export type SourceCheck = { status: "ok"; verified: VerifiedEventImport } | { status: "unread" } | { status: "unconfirmed"; message: string } | { status: "not-imported" };

const comparable = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export const sameEventName = (a: string, b: string) => comparable(a) === comparable(b);
const brDate = (iso: string) => iso.split("-").reverse().join("/");
const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function isExpired(event: Pick<TriageEventInput, "dataInicio" | "dataFim">, now: Date): boolean {
  const last = event.dataFim > event.dataInicio ? event.dataFim : event.dataInicio;
  if (!ISO_DAY.test(last)) return false;
  return last < new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function dataStep(event: ReviewEventInput, now: Date): TriageRecordItem {
  const messages = eventRuleFindings(event, { now, image: null, duplicateImage: false })
    .filter(finding => finding.code === "no-location" || finding.code === "short-description").map(finding => finding.message);
  if (isExpired(event, now)) messages.unshift("A data do evento já passou.");
  if (!ISO_DAY.test(event.dataInicio)) messages.push("A data de início está ausente ou inválida.");
  else if (event.dataFim && event.dataFim < event.dataInicio) messages.push("O término está antes do início.");
  if (!event.endereco.trim()) messages.push("O endereço não foi informado.");
  if (!event.isFree && event.priceCents <= 0 && !hasTicketLink(event.linkParaCompra)) messages.push("O evento é pago, mas está sem preço nem link de ingressos.");
  return { id: "data", status: messages.length ? "fix" : "pass", messages };
}

/** Facts of the page read again now against the stored event. Prices are compared only when the source publishes one. */
export function sourceStep(event: ReviewEventInput, source: SourceCheck): TriageRecordItem {
  if (source.status === "not-imported") return { id: "source", status: "skipped", messages: [], reason: "not-imported" };
  if (source.status === "unread") return { id: "source", status: "fix", messages: ["Não foi possível abrir a página oficial agora."] };
  if (source.status === "unconfirmed") return { id: "source", status: "fix", messages: ["A página oficial não confirma mais o evento. " + source.message] };
  const page = source.verified.event;
  const messages: string[] = [];
  if (!sameEventName(page.nome, event.nome)) messages.push(`O nome na fonte é “${page.nome}”.`);
  if (page.dataInicio !== event.dataInicio) messages.push(`A data na fonte é ${brDate(page.dataInicio)}.`);
  else if (page.startTime && event.startTime && page.startTime !== event.startTime) messages.push(`O horário na fonte é ${page.startTime}.`);
  if (comparable(page.endereco) !== comparable(event.endereco)) messages.push(`O endereço na fonte é ${page.endereco}.`);
  if (page.isFree !== event.isFree) messages.push(page.isFree ? "A fonte informa que o evento é gratuito." : "A fonte informa que o evento é pago.");
  else if (!page.isFree && page.priceCents > 0 && page.priceCents !== event.priceCents) messages.push(`O preço na fonte é ${money(page.priceCents)}.`);
  return { id: "source", status: messages.length ? "fix" : "pass", messages };
}

export function safetyStep(event: ReviewEventInput, facts: { now: Date; image: ImageSize | null; duplicateImage: boolean; duplicateEvent: boolean }): TriageRecordItem {
  // An unreadable cover is something to check, not a sign of risk: the cover step reports it.
  const messages = eventRuleFindings(event, facts).filter(finding => finding.severity === "serious" && finding.code !== "image-unreadable").map(finding => finding.message);
  if (facts.duplicateEvent) messages.unshift("Já existe outro evento com o mesmo nome na mesma data.");
  return { id: "safety", status: messages.length ? "review" : "pass", messages };
}

const aiSerious: Record<string, string> = { adult: "Parece haver conteúdo adulto.", violence: "Parece haver violência explícita.", hate: "Parece haver discurso de ódio.", scam: "Há sinais de golpe." };
export function coverStep(event: ReviewEventInput, facts: { now: Date; image: ImageSize | null; ai: AiVerdict | null; skipped: TriageSkipReason }): TriageRecordItem {
  const { ai, image, skipped } = facts;
  if (!ai && skipped !== "no-answer") return { id: "ai", status: "skipped", messages: [], reason: skipped };
  if (ai?.serious) return { id: "ai", status: "review", messages: [aiSerious[ai.category] ?? "A IA apontou conteúdo sensível.", ...(ai.reason ? [ai.reason] : [])] };
  const messages = image
    ? eventRuleFindings(event, { now: facts.now, image, duplicateImage: false }).filter(finding => finding.code === "small-image" || finding.code === "stretched-image").map(finding => finding.message)
    : ["Não foi possível abrir a imagem de capa."];
  if (!ai) messages.push("A IA não respondeu. Valide de novo ou confira manualmente.");
  else if (!ai.matches || ai.category !== "ok") messages.push(ai.reason || "A capa pode não combinar com o evento.");
  if (messages.length) return { id: "ai", status: "fix", messages };
  return { id: "ai", status: "pass", messages: ai?.reason ? [ai.reason] : [] };
}

export function reviewResult(items: TriageRecordItem[], expired: boolean): AiReviewResult {
  if (expired) return "expired";
  if (items.some(item => item.status === "review")) return "risk";
  // Approval always needs a real answer from the AI.
  const answered = items.some(item => item.id === "ai" && item.status === "pass");
  return answered && items.every(item => item.status === "pass" || item.reason === "not-imported") ? "approved" : "check";
}

export function reviewReasons(items: TriageRecordItem[]): string[] {
  return items.filter(item => item.status === "fix" || item.status === "review").flatMap(item => item.messages);
}

/** Reads the stored result; null for triage runs. stale: the event was edited after it. */
export function storedAiReview(row: { steps: unknown; createdAt: Date }, updatedAt: Date): { result: AiReviewResult; stale: boolean } | null {
  const review = row.steps && typeof row.steps === "object" ? (row.steps as { review?: { result?: unknown } | null }).review : null;
  const result = RESULTS.find(item => item === review?.result);
  return result ? { result, stale: updatedAt.getTime() > row.createdAt.getTime() } : null;
}
