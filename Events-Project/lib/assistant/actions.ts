import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { CommunityError } from "@/lib/community/common";

/**
 * Pending actions and log of the admin assistant.
 * The AI only proposes: nothing here changes an event. The caller runs the existing service after `confirmAction`
 * returns and then closes the row with `finishAction`. Callers must pass an `adminId` that the server authenticated.
 */
type Db = Pick<PrismaClient, "adminAssistantAction" | "events" | "$transaction">;

export const ACTION_TTL_MS = 2 * 60_000;
/** Far above the time limit of any route: after this, a CONFIRMED action is no longer running. */
export const STUCK_AFTER_MS = 10 * 60_000;
export const PHRASE_MAX = 300;
const RESULT_MAX = 500;
const LOGGED_PARAMS_MAX = 2000;

export type AssistantFinalStatus = "EXECUTED" | "CANCELLED" | "EXPIRED" | "FAILED" | "DENIED" | "REFUSED_SCOPE"
  /** Confirmed, but the process stopped before it recorded the outcome. The change may or may not have happened. */
  | "UNKNOWN";
export type AssistantStatus = "PENDING_CONFIRMATION" | "CONFIRMED" | AssistantFinalStatus;

/** NUL and half of a surrogate pair: PostgreSQL rejects both, in text and in JSONB. */
const UNSTORABLE = /[\0\p{Cs}]/u;
const text = z.string().refine((value) => !UNSTORABLE.test(value));
const eventId = text.trim().min(1).max(64);
const actionIdSchema = z.uuid();
/** Tools that change data. Only these can be proposed, and only with these params. */
export const WRITE_TOOLS = {
  propose_approve: z.strictObject({ eventId }),
  // Same limits as solicitarCorrecao: the reason goes to the organizer as it is.
  propose_request_changes: z.strictObject({ eventId, reason: text.trim().min(5).max(2000) }),
};
export type WriteTool = keyof typeof WRITE_TOOLS;
export const isWriteTool = (name: string): name is WriteTool => Object.hasOwn(WRITE_TOOLS, name);
export type WriteParams = { [T in WriteTool]: z.infer<(typeof WRITE_TOOLS)[T]> };

const snapshotSchema = z.object({ eventId: z.string(), nome: z.string(), status: z.string(), updatedAt: z.string() });
export type EventSnapshot = z.infer<typeof snapshotSchema>;

export type ConfirmedAction = { [T in WriteTool]: { id: string; tool: T; params: WriteParams[T]; snapshot: EventSnapshot } }[WriteTool];

export type AssistantErrorCode = "invalid" | "not_found" | "not_pending" | "already_used" | "expired" | "event_changed";
const ERRORS: Record<AssistantErrorCode, [status: number, message: string]> = {
  invalid: [400, "Não entendi os dados dessa ação. Tente de novo."],
  not_found: [404, "Ação não encontrada."],
  not_pending: [409, "Esse evento não está em análise. Só dá para aprovar ou pedir correção de evento pendente."],
  already_used: [409, "Essa ação já foi usada ou cancelada."],
  expired: [410, "O prazo para confirmar acabou. Peça de novo."],
  event_changed: [409, "O evento mudou desde o pedido. Peça de novo para conferir os dados atuais."],
};
export class AssistantActionError extends CommunityError {
  constructor(public readonly code: AssistantErrorCode) { super(...ERRORS[code]); }
}

/** Cuts by character, never in the middle of an emoji, and drops what PostgreSQL rejects. */
const clip = (value: string, max: number): string => Array.from(value).filter((char) => !UNSTORABLE.test(char)).slice(0, max).join("");

/** Sorted keys: JSONB does not keep the key order, so the hash cannot depend on it. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, canonical(item)]));
}
export function hashParams(tool: string, params: unknown): string {
  return createHash("sha256").update(JSON.stringify([tool, canonical(params)])).digest("hex");
}

/** Params that did not pass a schema go to the log as bounded text, never as free-form JSON. */
function loggable(params: unknown): Prisma.InputJsonObject {
  let raw: string;
  try { raw = JSON.stringify(params) ?? ""; } catch { raw = ""; }
  return { raw: clip(raw, LOGGED_PARAMS_MAX) };
}

type LogInput = { adminId: string; tool: string; phrase: string; params?: unknown; status: AssistantFinalStatus; result?: string };

/** Log row of a command that ends without a confirmation: a read, an error, a denied access or an out-of-scope request. */
export async function logAction(db: Db, input: LogInput): Promise<string> {
  const params = loggable(input.params ?? {});
  const tool = clip(input.tool, 64);
  const row = await db.adminAssistantAction.create({
    data: {
      adminId: input.adminId, tool, phrase: clip(input.phrase, PHRASE_MAX), params, paramsHash: hashParams(tool, params),
      status: input.status, result: input.result === undefined ? null : clip(input.result, RESULT_MAX),
    },
    select: { id: true },
  });
  return row.id;
}

function parseWrite(tool: string, params: unknown): { tool: WriteTool; params: WriteParams[WriteTool] } | null {
  if (!isWriteTool(tool)) return null;
  const parsed = WRITE_TOOLS[tool].safeParse(params);
  return parsed.success ? { tool, params: parsed.data } : null;
}

const readSnapshot = async (db: Pick<Db, "events">, id: string): Promise<EventSnapshot | null> => {
  const event = await db.events.findUnique({ where: { id }, select: { id: true, nome: true, status: true, updatedAt: true } });
  return event && { eventId: event.id, nome: event.nome, status: event.status, updatedAt: event.updatedAt.toISOString() };
};

/** Stores the action for the admin to confirm. A proposal that is not valid also leaves a FAILED row. */
export async function proposeAction(
  db: Db, input: { adminId: string; tool: string; phrase: string; params: unknown }, now = new Date(),
): Promise<{ id: string; tool: WriteTool; params: WriteParams[WriteTool]; snapshot: EventSnapshot; expiresAt: Date }> {
  await sweep(db, now);
  const parsed = parseWrite(input.tool, input.params);
  const snapshot = parsed && await readSnapshot(db, parsed.params.eventId);
  // Both actions only exist for an event under review, so anything else is refused now and not at the confirmation.
  if (!parsed || snapshot?.status !== "PENDING") {
    const error = new AssistantActionError(!parsed ? "invalid" : snapshot ? "not_pending" : "not_found");
    await logAction(db, { ...input, status: "FAILED", result: error.code === "not_found" ? "Evento não encontrado." : error.message });
    throw error;
  }
  const expiresAt = new Date(now.getTime() + ACTION_TTL_MS);
  const { id } = await db.adminAssistantAction.create({
    data: {
      adminId: input.adminId, tool: parsed.tool, phrase: clip(input.phrase, PHRASE_MAX), params: parsed.params,
      paramsHash: hashParams(parsed.tool, parsed.params), status: "PENDING_CONFIRMATION", snapshot, expiresAt,
    },
    select: { id: true },
  });
  return { id, ...parsed, snapshot, expiresAt };
}

type Target = { actionId: string; adminId: string };

/** The same answer for an id that is malformed, unknown or from another admin, and always with a DENIED row. */
async function deny(db: Db, { actionId, adminId }: Target, attempt: string): Promise<AssistantActionError> {
  await logAction(db, { adminId, tool: attempt, phrase: "", params: { actionId }, status: "DENIED", result: "Ação inexistente ou de outro admin." });
  return new AssistantActionError("not_found");
}
/** The id comes from the browser: only a UUID reaches a query. */
async function requireActionId(db: Db, input: Target, attempt: string): Promise<void> {
  if (!actionIdSchema.safeParse(input.actionId).success) throw await deny(db, input, attempt);
}

/** The only way out of PENDING_CONFIRMATION before the deadline. Atomic: of several calls at once, one gets true. */
async function claim(db: Pick<Db, "adminAssistantAction">, { actionId, adminId }: Target, status: "CONFIRMED" | "CANCELLED", now: Date): Promise<boolean> {
  const { count } = await db.adminAssistantAction.updateMany({
    where: { id: actionId, adminId, status: "PENDING_CONFIRMATION", expiresAt: { gt: now } },
    data: { status },
  });
  return count === 1;
}

/** Why a claim failed. */
async function claimError(db: Db, input: Target, attempt: string, now: Date): Promise<AssistantActionError> {
  const { actionId, adminId } = input;
  await expireActions(db, now, { id: actionId, adminId });
  const row = await db.adminAssistantAction.findFirst({ where: { id: actionId, adminId }, select: { status: true } });
  if (row) return new AssistantActionError(row.status === "EXPIRED" ? "expired" : "already_used");
  return deny(db, input, attempt);
}

/**
 * Uses the action once and returns what to run. Throws when it is missing, used, expired, or when the event changed.
 * The claim and the event check share a transaction, so a row never stays CONFIRMED for an event that changed.
 */
export async function confirmAction(db: Db, input: Target, now = new Date()): Promise<ConfirmedAction> {
  await requireActionId(db, input, "confirm_action");
  await sweep(db, now);
  const outcome = await db.$transaction(async (tx) => {
    if (!await claim(tx, input, "CONFIRMED", now)) return "unclaimed" as const;
    const row = await tx.adminAssistantAction.findUniqueOrThrow({ where: { id: input.actionId } });
    const parsed = parseWrite(row.tool, row.params);
    const before = snapshotSchema.safeParse(row.snapshot);
    const fail = async (code: "invalid" | "event_changed") => {
      await tx.adminAssistantAction.update({ where: { id: row.id }, data: { status: "FAILED", result: ERRORS[code][1] } });
      return code;
    };
    if (!parsed || !before.success || hashParams(row.tool, row.params) !== row.paramsHash) return fail("invalid");
    const current = await readSnapshot(tx, before.data.eventId);
    if (current?.updatedAt !== before.data.updatedAt || current.status !== before.data.status) return fail("event_changed");
    return { id: row.id, ...parsed, snapshot: before.data } as ConfirmedAction;
  });
  if (outcome === "unclaimed") throw await claimError(db, input, "confirm_action", now);
  if (typeof outcome === "string") throw new AssistantActionError(outcome);
  return outcome;
}

/** An overdue action ends as EXPIRED without an error: the admin wanted it gone, and it is. */
export async function cancelAction(db: Db, input: Target, now = new Date()): Promise<void> {
  await requireActionId(db, input, "cancel_action");
  await sweep(db, now);
  if (await claim(db, input, "CANCELLED", now)) return;
  const error = await claimError(db, input, "cancel_action", now);
  if (error.code !== "expired") throw error;
}

/** Closes a confirmed action with what really happened when the service ran, also when the sweep came first. */
export async function finishAction(db: Db, input: Target & { status: "EXECUTED" | "FAILED"; result: string }): Promise<void> {
  await requireActionId(db, input, "finish_action");
  const { count } = await db.adminAssistantAction.updateMany({
    where: { id: input.actionId, adminId: input.adminId, status: { in: ["CONFIRMED", "UNKNOWN"] } },
    data: { status: input.status, result: clip(input.result, RESULT_MAX) },
  });
  if (count !== 1) throw new AssistantActionError("already_used");
}

/** Marks overdue proposals as EXPIRED. `confirmAction` refuses them even when this never ran. */
export async function expireActions(db: Pick<Db, "adminAssistantAction">, now = new Date(), only: { id?: string; adminId?: string } = {}): Promise<number> {
  const { count } = await db.adminAssistantAction.updateMany({
    where: { ...only, status: "PENDING_CONFIRMATION", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
  });
  return count;
}

/**
 * Closes actions left as CONFIRMED because the process stopped before `finishAction`. It only labels the row and never
 * runs the action again. A claim always happens before `expiresAt`, so counting from it is never too early.
 */
export async function settleStuckActions(db: Pick<Db, "adminAssistantAction">, now = new Date()): Promise<number> {
  const { count } = await db.adminAssistantAction.updateMany({
    where: { status: "CONFIRMED", expiresAt: { lte: new Date(now.getTime() - STUCK_AFTER_MS) } },
    data: { status: "UNKNOWN", result: "Resultado desconhecido: a execução foi interrompida. Confira o evento." },
  });
  return count;
}

/** Runs with each operation instead of a cron. Housekeeping never stops what the admin asked for. */
async function sweep(db: Db, now: Date): Promise<void> {
  try { await settleStuckActions(db, now); } catch { console.error("Assistant: stuck actions were not settled."); }
}
