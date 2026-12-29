import type { PrismaClient } from "@prisma/client";
import { AiEventsError, aiEventsAction, type ImportReport } from "@/lib/aiEvents/service";
import { runAiReview } from "@/lib/moderation/aiReview";
import { readEventImage } from "@/lib/storage/eventImages";
import type { AssistantConfirmation, AssistantPlanProposal } from "@/types/assistant";
import type { AiReviewMessage } from "@/types/triage";
import {
  AssistantActionError, cancelAction, isOpen, logAction, proposePlan, readOpenPlan, readPlan, savePlan,
  type PlanRow, type PlanTool, type WriteParams,
} from "./actions";
import { cityOf } from "./context";
import { closing } from "./describe";
import { wasOrdered, type GoesOn } from "./order";
import { endedProgress, importCard, leftovers, pausedProgress, planWorked, reviewCard, reviewLabel, reviewedOf, runningProgress, type PlanSearch, type PlanState } from "./plan";

/**
 * Runs a confirmed plan, one step per request, with the same services as the import page and the "Validar com IA"
 * button. The search and each review have their own time limit, so the browser asks for one step at a time and nothing
 * runs without a request. No step approves, publishes or refuses an event.
 */
export interface PlanServices {
  search: (db: PrismaClient, adminId: string, input: { city: string; maxPerRun: number }) => Promise<ImportReport>;
  review: (db: PrismaClient, adminId: string, eventId: string, emit: (message: AiReviewMessage) => void) => Promise<void>;
  now: () => Date;
}
const services: PlanServices = {
  search: async (db, adminId, input) => await aiEventsAction(db, adminId, { action: "run", ...input }) as ImportReport,
  review: (db, adminId, eventId, emit) => runAiReview(eventId, adminId, emit, { db, readStored: readEventImage }),
  now: () => new Date(),
};

/** Longer than the route can run: an older "running" event was interrupted. */
const STEP_LIMIT_MS = 65_000;
/** After a day, a plan left in the middle is not worth a question. */
const REMEMBER_MS = 24 * 60 * 60_000;
export const REVIEW_LOG = "review_event";
const SEARCH_FAILED = "Não consegui concluir a busca agora. Veja a fila antes de tentar de novo.";
const SEARCH_CUT = "A busca foi interrompida antes do fim. Veja a fila antes de tentar de novo.";
const SOURCES_DOWN = "As fontes de eventos não responderam agora. Tente de novo em alguns minutos.";
const NOTHING_LEFT = "Não falta nada desse pedido: os eventos já saíram da fila de revisão.";

const answer = (row: PlanRow, progress: ReturnType<typeof endedProgress>): AssistantConfirmation => ({ status: "plan", actionId: row.id, tool: row.tool, progress });

/** Writes the last state and tells how it went. Another request that already closed the plan wins. */
async function end(db: PrismaClient, adminId: string, row: PlanRow, plan: PlanState, now: Date): Promise<AssistantConfirmation> {
  const saved = await savePlan(db, adminId, row, plan, planWorked(plan) ? "EXECUTED" : "FAILED", now);
  if (!saved) throw new AssistantActionError("already_used");
  return answer(saved, endedProgress(saved.plan, cityOf(saved)));
}

/** Writes the state between two steps: the browser asks for the next one. */
async function waitNext(db: PrismaClient, adminId: string, row: PlanRow, plan: PlanState, now: Date): Promise<AssistantConfirmation> {
  const saved = await savePlan(db, adminId, row, plan, "CONFIRMED", now);
  if (!saved) throw new AssistantActionError("already_used");
  return answer(saved, runningProgress(saved.plan));
}

function readReport(report: ImportReport): { search: PlanSearch; created: Array<{ id: string; name: string }> } {
  const { items, sourceErrors, stats } = report;
  if (sourceErrors.length && !items.length && !stats?.found) return { search: { error: SOURCES_DOWN }, created: [] };
  const created = items.flatMap(item => item.outcome === "created" && item.eventId ? [{ id: item.eventId, name: item.name ?? "Evento sem nome" }] : []);
  const existing = items.filter(item => item.outcome === "already_imported" || item.outcome === "previously_rejected").length;
  return {
    created,
    search: { created: created.length, existing: existing + (stats?.known ?? 0), leftOut: items.length - created.length - existing, partial: report.partial, sourceDown: sourceErrors.length > 0 },
  };
}

/** Step 1, in the request that confirmed the plan. A review plan has nothing to search: the browser asks for each event. */
export async function startPlan(db: PrismaClient, adminId: string, row: PlanRow, deps: PlanServices = services): Promise<AssistantConfirmation> {
  if (row.tool === "propose_review_events") return waitNext(db, adminId, row, row.plan, deps.now());
  let found: ReturnType<typeof readReport>;
  try { found = readReport(await deps.search(db, adminId, { city: row.params.city, maxPerRun: row.params.maxPerRun })); }
  catch (error) {
    if (!(error instanceof AiEventsError)) console.error("Assistant: search failed", error instanceof Error ? error.name : "unknown");
    found = { search: { error: error instanceof AiEventsError ? error.message : SEARCH_FAILED }, created: [] };
  }
  const plan: PlanState = { ...row.plan, search: found.search, events: found.created.map(event => ({ ...event, state: "waiting" })) };
  return !plan.review || !plan.events.length ? end(db, adminId, row, plan, deps.now()) : waitNext(db, adminId, row, plan, deps.now());
}

type Reviewed = { event: Pick<PlanState["events"][number], "state" | "result">; note: string; stopped?: string };

async function review(db: PrismaClient, adminId: string, eventId: string, deps: PlanServices): Promise<Reviewed> {
  let last: AiReviewMessage | undefined, silent = false;
  try {
    await deps.review(db, adminId, eventId, message => {
      last = message;
      // The AI was asked and did not answer. "skipped" is different: this event did not need it.
      if (message.type === "step" && message.item.id === "ai") silent = message.item.status !== "skipped";
    });
  } catch (error) { console.error("Assistant: review failed", error instanceof Error ? error.name : "unknown"); }
  if (last?.type === "done" && (last.aiUsed || !silent)) return { event: { state: "done", result: last.result }, note: `Analisado: ${reviewLabel(last.result)}.` };
  if (last?.type === "error" && last.stop) return { event: { state: "waiting" }, note: last.message, stopped: last.message };
  const event = await db.events.findUnique({ where: { id: eventId }, select: { status: true } }).catch(() => undefined);
  if (event === null || (event && event.status !== "PENDING")) return { event: { state: "gone" }, note: "O evento já não está em análise." };
  return { event: { state: "failed" }, note: last?.type === "error" ? last.message : "A IA não respondeu." };
}

const replace = (plan: PlanState, id: string, change: Partial<PlanState["events"][number]>): PlanState => ({ ...plan, events: plan.events.map(event => event.id === id ? { ...event, ...change } : event) });
const isLate = (plan: PlanState, now: Date) => now.getTime() - Date.parse(plan.at) > STEP_LIMIT_MS;

/** Step 2: one event per request, always the next one of the row. The browser cannot choose which. A plan that already ended only tells how. */
async function nextStep(db: PrismaClient, adminId: string, row: PlanRow, deps: PlanServices): Promise<AssistantConfirmation> {
  if (row.status === "EXECUTED" || row.status === "FAILED") return answer(row, endedProgress(row.plan, cityOf(row)));
  if (!isOpen(row)) throw new AssistantActionError("already_used");
  let plan = row.plan;
  const running = plan.events.find(event => event.state === "running");
  if (running || (row.tool === "propose_import_events" && !plan.search)) {
    if (!isLate(plan, deps.now())) throw new AssistantActionError("running");
    if (!running) return end(db, adminId, row, { ...plan, search: { error: SEARCH_CUT } }, deps.now());
    plan = replace(plan, running.id, { state: "failed" });
  }
  const event = plan.events.find(item => item.state === "waiting");
  if (!event) return end(db, adminId, row, plan, deps.now());

  const claimed = await savePlan(db, adminId, row, replace(plan, event.id, { state: "running" }), "CONFIRMED", deps.now());
  if (!claimed) throw new AssistantActionError("running");
  const outcome = await review(db, adminId, event.id, deps);
  try {
    await logAction(db, { adminId, tool: REVIEW_LOG, phrase: row.phrase, params: { eventId: event.id, planId: row.id }, status: outcome.event.state === "done" ? "EXECUTED" : "FAILED", result: outcome.note });
  } catch { console.error("Assistant: review was not logged."); }

  const after: PlanState = { ...replace(claimed.plan, event.id, outcome.event), ...(outcome.stopped ? { stopped: outcome.stopped } : {}) };
  if (outcome.stopped || !after.events.some(item => item.state === "waiting")) return end(db, adminId, claimed, after, deps.now());
  return waitNext(db, adminId, claimed, after, deps.now());
}

/** Before the confirmation it is a cancelled proposal. After it, the admin gave up what was left. */
async function giveUp(db: PrismaClient, adminId: string, actionId: string, deps: PlanServices): Promise<AssistantConfirmation> {
  const row = await readPlan(db, { actionId, adminId });
  if (!isOpen(row)) { await cancelAction(db, { actionId, adminId }, deps.now()); return { status: "cancelled" }; }
  await end(db, adminId, row, { ...row.plan, stopped: "Interrompido pelo administrador." }, deps.now());
  return { status: "cancelled" };
}

export async function preparePlan<T extends PlanTool>(db: PrismaClient, input: { adminId: string; tool: T; phrase: string; params: WriteParams[T]; notes?: string[] }, now?: Date): Promise<AssistantPlanProposal> {
  const { notes = [], ...proposal } = input;
  const { id, plan, expiresAt } = await proposePlan(db, proposal, now);
  const card = "city" in input.params ? importCard(input.params) : reviewCard(plan.events.map(event => event.name));
  const { title, steps, effect, text } = card;
  return { actionId: id, tool: input.tool, plan: { title, steps, notes }, effect, text: [...notes, text].join(" "), expiresAt: expiresAt.toISOString() };
}

/** Only what is missing, as a new proposal. It does not use the AI, and the admin confirms it like any other. */
async function prepareAgain(db: PrismaClient, adminId: string, row: PlanRow, now: Date, phrase = row.phrase): Promise<Extract<AssistantConfirmation, { status: "proposal" }>> {
  if (isOpen(row)) throw new AssistantActionError("running");
  const { search } = row.plan, base = { adminId, phrase };
  const left = leftovers(row.plan);
  if (row.tool === "propose_import_events" && !left.length && search && ("error" in search || search.partial)) {
    return { status: "proposal", proposal: await preparePlan(db, { ...base, tool: row.tool, params: row.params }, now) };
  }
  const pending = left.length ? await db.events.findMany({ where: { id: { in: left.map(event => event.id) }, status: "PENDING" }, select: { id: true } }) : [];
  const eventIds = left.map(event => event.id).filter(id => pending.some(event => event.id === id));
  if (!eventIds.length) throw new AssistantActionError("not_pending", NOTHING_LEFT);
  return { status: "proposal", proposal: await preparePlan(db, { ...base, tool: "propose_review_events", params: { eventIds } }, now) };
}

/**
 * "Continue" or "analise os que faltam" after a plan: the row says what is left, so nobody guesses and the AI is not asked.
 * What it prepares is a new card to confirm. Null when the plan has no answer and the model should read the sentence.
 */
export async function continuePlan(db: PrismaClient, adminId: string, row: PlanRow, how: GoesOn, phrase: string, now: Date): Promise<AssistantPlanProposal | string | null> {
  if (row.status !== "EXECUTED" && row.status !== "FAILED") {
    if (!isOpen(row)) return null;
    const missing = !row.plan.search && row.tool === "propose_import_events" ? "Terminar a busca." : `Terminar a análise (${reviewedOf(row.plan)}).`;
    return `Esse pedido ainda não terminou. ${closing({ missing, needed: "Tocar em Continuar no cartão dele, se ele parou." })}`;
  }
  const { review, events } = row.plan;
  try {
    // A search alone left the new events without a review, and that is what "os que faltam" are.
    if (!review && events.length && wasOrdered("propose_review_events", [phrase])) return (await prepareAgain(db, adminId, { ...row, plan: { ...row.plan, review: true } }, now, phrase)).proposal;
    return (await prepareAgain(db, adminId, row, now, phrase)).proposal;
  } catch (error) {
    if (!(error instanceof AssistantActionError) || error.code !== "not_pending") throw error;
    if (how === "others") return null;
    if (leftovers(row.plan).length) return NOTHING_LEFT;
    const { done, needed } = endedProgress(row.plan, cityOf(row)).summary ?? {};
    return `Não falta mais nada para eu fazer nesse pedido. ${closing({ done, needed })}`;
  }
}

/** A closed page only loses the steps that did not start. This finds that plan, so the admin can decide about the rest. */
async function lastPlan(db: PrismaClient, adminId: string, deps: PlanServices): Promise<AssistantConfirmation> {
  const now = deps.now(), row = await readOpenPlan(db, adminId, new Date(now.getTime() - REMEMBER_MS));
  if (!row) return { status: "none" };
  const late = isLate(row.plan, now);
  if (row.tool === "propose_import_events" && !row.plan.search) return late ? end(db, adminId, row, { ...row.plan, search: { error: SEARCH_CUT } }, now) : { status: "none" };
  return answer(row, pausedProgress(row.plan, !late));
}

export type PlanRequest = { step: "last" } | { actionId: string; step: "next" | "cancel" | "again" };

export async function runPlanStep(db: PrismaClient, adminId: string, input: PlanRequest, deps: PlanServices = services): Promise<AssistantConfirmation> {
  if (input.step === "last") return lastPlan(db, adminId, deps);
  if (input.step === "cancel") return giveUp(db, adminId, input.actionId, deps);
  const row = await readPlan(db, { actionId: input.actionId, adminId });
  return input.step === "next" ? nextStep(db, adminId, row, deps) : prepareAgain(db, adminId, row, deps.now());
}
