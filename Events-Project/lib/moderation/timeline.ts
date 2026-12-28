import type { EventHistoryAction, EventStatus, Prisma } from "@prisma/client";
import type { TriageApplied, TriageRecordItem, TriageSkipReason, TriageStepId, TriageStepStatus, TriageStepView, TriageTimeline, TriageTimelineEntry } from "../../types/triage";

/**
 * Step-by-step history of an event's review, for its organizer and for admins only.
 * Organizers get what they can fix; for "review" steps they only learn that a person checks it,
 * so the page never teaches how to get around the safety rules, and admins stay anonymous.
 */
export interface TimelineViewer { id: string; role: string }
interface ModerationRow { id: string; verdict: string; reasons: Prisma.JsonValue; aiUsed: boolean; steps: Prisma.JsonValue | null; createdAt: Date }
interface HistoryRow { id: string; action: EventHistoryAction; actorId: string; actorName: string | null; note: string | null; createdAt: Date }
const eventSelect = { id: true, nome: true, status: true, userId: true } as const;
const moderationSelect = { id: true, verdict: true, reasons: true, aiUsed: true, steps: true, createdAt: true } as const;
const historySelect = { id: true, action: true, actorId: true, actorName: true, note: true, createdAt: true } as const;
export interface TimelineDb {
  events: { findUnique(args: { where: { id: string }; select: typeof eventSelect }): PromiseLike<{ id: string; nome: string; status: EventStatus; userId: string | null } | null> };
  eventModeration: { findMany(args: { where: { eventId: string }; orderBy: { createdAt: "desc" }; take: number; select: typeof moderationSelect }): PromiseLike<ModerationRow[]> };
  eventHistory: { findMany(args: { where: { eventId: string }; orderBy: { createdAt: "desc" }; take: number; select: typeof historySelect }): PromiseLike<HistoryRow[]> };
}

const TRIAGE_ACTOR_ID = "system:triage";
const REPORTS_ACTOR_ID = "system:reports";
const TEAM = "Equipe EventMap";
const TEAM_CHECK = "A equipe vai conferir este ponto antes de publicar.";

const STEP_TEXT: Record<TriageStepId, { label: string; description: string }> = {
  data: { label: "Dados do evento", description: "Data, endereço no mapa e descrição." },
  source: { label: "Fonte oficial", description: "Compara data, local e preço com a página de origem." },
  cover: { label: "Imagem de capa", description: "Leitura, tamanho e uso em outros eventos." },
  safety: { label: "Segurança", description: "Preço, forma de pagamento e conteúdo." },
  trust: { label: "Histórico do organizador", description: "Eventos aprovados anteriormente." },
  ai: { label: "Avaliação da IA", description: "Compara a capa com o nome, a categoria e a descrição." },
};
const SKIPPED: Record<TriageSkipReason, string> = {
  off: "A avaliação por IA não estava ativa.",
  "not-needed": "Não foi preciso: outro ponto já levou o evento para a equipe.",
  "not-imported": "Não se aplica: o evento foi cadastrado pelo organizador.",
  expired: "Não foi preciso: a data do evento já passou.",
  "no-answer": "A IA não respondeu a tempo.",
};
const ACTIONS: Partial<Record<EventHistoryAction, string>> = {
  CREATED: "Evento criado", SUBMITTED: "Enviado para análise", UPDATED: "Evento atualizado", VALIDATED: "Aprovado e publicado",
  CHANGES_REQUESTED: "Correção solicitada", CANCELLED: "Evento cancelado", DUPLICATED: "Criado como cópia de outro evento",
};
const OUTCOMES: Record<TriageApplied, { title: string; summary: string }> = {
  published: { title: "Triagem automática: aprovado", summary: "O evento foi publicado automaticamente." },
  changes: { title: "Triagem automática: precisa de ajustes", summary: "O evento voltou para o organizador corrigir." },
  admin: { title: "Triagem automática: enviado para a equipe", summary: "Uma pessoa da equipe decide se publica." },
};

export const REVIEW_SUMMARY: Record<string, string> = {
  approved: "Aprovado em todas as etapas.", check: "Há pontos a conferir.", risk: "Há sinais de risco.", expired: "A data do evento já passou.",
};
const STATUSES: TriageStepStatus[] = ["pass", "fix", "review", "skipped"];
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map(item => item.slice(0, 500)) : [];
const isApplied = (value: unknown): value is TriageApplied => value === "published" || value === "changes" || value === "admin";

function storedItems(steps: unknown): TriageRecordItem[] {
  if (!isRecord(steps) || !Array.isArray(steps.items)) return [];
  return steps.items.flatMap((item: unknown): TriageRecordItem[] => {
    if (!isRecord(item) || typeof item.id !== "string" || !has(STEP_TEXT, item.id) || !STATUSES.includes(item.status as TriageStepStatus)) return [];
    const reason = typeof item.reason === "string" && has(SKIPPED, item.reason) ? item.reason as TriageSkipReason : undefined;
    return [{ id: item.id as TriageStepId, status: item.status as TriageStepStatus, messages: strings(item.messages), reason }];
  });
}

function stepView(item: TriageRecordItem, admin: boolean): TriageStepView {
  let messages = item.messages;
  if (item.status === "skipped") messages = item.reason ? [SKIPPED[item.reason]] : [];
  // Being new is not a detection rule, so the organizer may read that one.
  else if (item.status === "review" && !admin && item.id !== "trust") messages = [TEAM_CHECK];
  return { id: item.id, ...STEP_TEXT[item.id], status: item.status, messages };
}

function triageEntry(row: ModerationRow, admin: boolean, publishedByTriage: boolean): TriageTimelineEntry {
  const items = storedItems(row.steps);
  const applied: TriageApplied = isRecord(row.steps) && isApplied(row.steps.applied) ? row.steps.applied
    : row.verdict === "YELLOW" ? "changes" : row.verdict === "GREEN" && publishedByTriage ? "published" : "admin";
  const review = isRecord(row.steps) && isRecord(row.steps.review) ? row.steps.review : null;
  if (review) {
    const result = typeof review.result === "string" && has(REVIEW_SUMMARY, review.result) ? REVIEW_SUMMARY[review.result] + " " : "";
    return {
      kind: "triage", id: row.id, at: row.createdAt.toISOString(), title: "Validação por IA", by: admin && typeof review.by === "string" && review.by ? review.by : TEAM, outcome: "admin",
      summary: (admin ? result : "") + OUTCOMES.admin.summary, detailed: items.length > 0, aiUsed: row.aiUsed, steps: items.map(item => stepView(item, admin)),
    };
  }
  // Runs recorded before the steps existed: show the stored reasons when the viewer may read them.
  const reasons = !items.length && (admin || applied === "changes") ? strings(row.reasons) : [];
  return {
    kind: "triage", id: row.id, at: row.createdAt.toISOString(), title: OUTCOMES[applied].title, by: "Triagem automática", outcome: applied,
    summary: [OUTCOMES[applied].summary, ...reasons].join(" "), detailed: items.length > 0, aiUsed: row.aiUsed, steps: items.map(item => stepView(item, admin)),
  };
}

function actionEntry(row: HistoryRow, ownerId: string | null, admin: boolean): TriageTimelineEntry | null {
  const title = ACTIONS[row.action];
  if (!title) return null;
  const byOwner = ownerId !== null && row.actorId === ownerId;
  const by = row.actorId === REPORTS_ACTOR_ID ? "Denúncias da comunidade" : row.actorId === TRIAGE_ACTOR_ID ? "Triagem automática"
    : byOwner ? (admin ? row.actorName || "Organizador" : "Você") : admin ? row.actorName || TEAM : TEAM;
  return { kind: "action", id: row.id, at: row.createdAt.toISOString(), title, by, note: row.note };
}

function currentState(status: EventStatus, triageFailed: boolean): TriageTimeline["current"] {
  switch (status) {
    case "PENDING": return { status, label: "Com a equipe", detail: triageFailed ? "A triagem automática não terminou. A equipe vai revisar o evento." : "A equipe vai revisar o evento e decidir se publica.", waitingFor: "team" };
    case "CHANGES_REQUESTED": return { status, label: "Precisa de ajustes", detail: "Depois de corrigido e enviado de novo, o evento passa por uma nova triagem.", waitingFor: "organizer" };
    case "PUBLISHED": return { status, label: "Publicado", detail: "O evento está no ar.", waitingFor: "none" };
    case "CANCELLED": return { status, label: "Cancelado", detail: "O evento foi cancelado.", waitingFor: "none" };
    case "ENDED": return { status, label: "Encerrado", detail: "O evento já terminou.", waitingFor: "none" };
    default: return { status: "DRAFT", label: "Rascunho", detail: "A triagem começa quando o evento for enviado.", waitingFor: "organizer" };
  }
}

export async function eventTriageTimeline(db: TimelineDb, eventId: unknown, viewer: TimelineViewer | null): Promise<TriageTimeline | null> {
  if (!viewer?.id || typeof eventId !== "string" || !eventId || eventId.length > 100) return null;
  const event = await db.events.findUnique({ where: { id: eventId }, select: eventSelect });
  const admin = viewer.role === "ADMIN";
  if (!event || (!admin && event.userId !== viewer.id)) return null;
  const [moderations, history] = await Promise.all([
    db.eventModeration.findMany({ where: { eventId }, orderBy: { createdAt: "desc" }, take: 20, select: moderationSelect }),
    db.eventHistory.findMany({ where: { eventId }, orderBy: { createdAt: "desc" }, take: 50, select: historySelect }),
  ]);
  const sameInstant = (a: { createdAt: Date }, b: { createdAt: Date }) => a.createdAt.getTime() === b.createdAt.getTime();
  const triageActions = history.filter(row => row.actorId === TRIAGE_ACTOR_ID);
  const entries = [
    // The triage's own history rows repeat a moderation row of the same instant.
    ...history.filter(row => row.actorId !== TRIAGE_ACTOR_ID || !moderations.some(item => sameInstant(item, row))).map(row => actionEntry(row, event.userId, admin)),
    ...moderations.map(row => triageEntry(row, admin, triageActions.some(action => action.action === "VALIDATED" && sameInstant(action, row)))),
  ].filter((entry): entry is TriageTimelineEntry => entry !== null)
    .sort((a, b) => a.at.localeCompare(b.at) || (a.kind === b.kind ? 0 : a.kind === "action" ? -1 : 1));

  const lastSent = history.filter(row => row.action === "SUBMITTED" || row.action === "CREATED").reduce((latest, row) => Math.max(latest, row.createdAt.getTime()), 0);
  const handledLater = moderations.some(row => row.createdAt.getTime() >= lastSent) || history.some(row => row.actorId === REPORTS_ACTOR_ID && row.createdAt.getTime() >= lastSent);
  return { event: { id: event.id, name: event.nome }, viewer: admin ? "admin" : "organizer", entries, current: currentState(event.status, lastSent > 0 && !handledLater) };
}
