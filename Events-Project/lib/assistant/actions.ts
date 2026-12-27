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
export const PHRASE_MAX = 300;
const RESULT_MAX = 500;
const LOGGED_PARAMS_MAX = 2000;

export type AssistantFinalStatus = "EXECUTED" | "CANCELLED" | "EXPIRED" | "FAILED" | "DENIED" | "REFUSED_SCOPE";
export type AssistantStatus = "PENDING_CONFIRMATION" | "CONFIRMED" | AssistantFinalStatus;

const eventId = z.string().trim().min(1).max(64);
/** Tools that change data. Only these can be proposed, and only with these params. */
const WRITE_TOOLS = {
  propose_approve: z.strictObject({ eventId }),
  // Same limits as solicitarCorrecao: the reason goes to the organizer as it is.
  propose_request_changes: z.strictObject({ eventId, reason: z.string().trim().min(5).max(2000) }),
};
export type WriteTool = keyof typeof WRITE_TOOLS;
export type WriteParams = { [T in WriteTool]: z.infer<(typeof WRITE_TOOLS)[T]> };

const snapshotSchema = z.object({ eventId: z.string(), nome: z.string(), status: z.string(), updatedAt: z.string() });
export type EventSnapshot = z.infer<typeof snapshotSchema>;

export type ConfirmedAction = { [T in WriteTool]: { id: string; tool: T; params: WriteParams[T]; snapshot: EventSnapshot } }[WriteTool];

export type AssistantErrorCode = "invalid" | "not_found" | "already_used" | "expired" | "event_changed";
const ERRORS: Record<AssistantErrorCode, [status: number, message: string]> = {
  invalid: [400, "Não entendi os dados dessa ação. Tente de novo."],
  not_found: [404, "Ação não encontrada."],
  already_used: [409, "Essa ação já foi usada ou cancelada."],
  expired: [410, "O prazo para confirmar acabou. Peça de novo."],
  event_changed: [409, "O evento mudou desde o pedido. Peça de novo para conferir os dados atuais."],
};
export class AssistantActionError extends CommunityError {
  constructor(public readonly code: AssistantErrorCode) { super(...ERRORS[code]); }
}

/** Cuts by character, never in the middle of an emoji, and drops NUL, which PostgreSQL rejects. */
const clip = (value: string, max: number): string => Array.from(value.replaceAll("\0", "")).slice(0, max).join("");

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
  if (!Object.hasOwn(WRITE_TOOLS, tool)) return null;
  const parsed = WRITE_TOOLS[tool as WriteTool].safeParse(params);
  return parsed.success ? { tool: tool as WriteTool, params: parsed.data } : null;
}

const readSnapshot = async (db: Pick<Db, "events">, id: string): Promise<EventSnapshot | null> => {
  const event = await db.events.findUnique({ where: { id }, select: { id: true, nome: true, status: true, updatedAt: true } });
  return event && { eventId: event.id, nome: event.nome, status: event.status, updatedAt: event.updatedAt.toISOString() };
};

/** Stores the action for the admin to confirm. A proposal that is not valid also leaves a FAILED row. */
export async function proposeAction(
  db: Db, input: { adminId: string; tool: string; phrase: string; params: unknown }, now = new Date(),
): Promise<{ id: string; tool: WriteTool; params: WriteParams[WriteTool]; snapshot: EventSnapshot; expiresAt: Date }> {
  const parsed = parseWrite(input.tool, input.params);
  const snapshot = parsed && await readSnapshot(db, parsed.params.eventId);
  if (!parsed || !snapshot) {
    const error = new AssistantActionError(parsed ? "not_found" : "invalid");
    await logAction(db, { ...input, status: "FAILED", result: parsed ? "Evento não encontrado." : error.message });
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

/** The only way out of PENDING_CONFIRMATION before the deadline. Atomic: of several calls at once, one gets true. */
async function claim(db: Pick<Db, "adminAssistantAction">, { actionId, adminId }: Target, status: "CONFIRMED" | "CANCELLED", now: Date): Promise<boolean> {
  const { count } = await db.adminAssistantAction.updateMany({
    where: { id: actionId, adminId, status: "PENDING_CONFIRMATION", expiresAt: { gt: now } },
    data: { status },
  });
  return count === 1;
}

/** Why a claim failed. Another admin's action answers the same as one that does not exist, and leaves a DENIED row. */
async function claimError(db: Db, { actionId, adminId }: Target, attempt: string, now: Date): Promise<AssistantActionError> {
  await expireActions(db, now, { id: actionId, adminId });
  const row = await db.adminAssistantAction.findFirst({ where: { id: actionId, adminId }, select: { status: true } });
  if (row) return new AssistantActionError(row.status === "EXPIRED" ? "expired" : "already_used");
  await logAction(db, { adminId, tool: attempt, phrase: "", params: { actionId }, status: "DENIED", result: "Ação inexistente ou de outro admin." });
  return new AssistantActionError("not_found");
}

/**
 * Uses the action once and returns what to run. Throws when it is missing, used, expired, or when the event changed.
 * The claim and the event check share a transaction, so a row never stays CONFIRMED for an event that changed.
 */
export async function confirmAction(db: Db, input: Target, now = new Date()): Promise<ConfirmedAction> {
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

export async function cancelAction(db: Db, input: Target, now = new Date()): Promise<void> {
  if (!await claim(db, input, "CANCELLED", now)) throw await claimError(db, input, "cancel_action", now);
}

/** Closes a confirmed action with what really happened when the service ran. */
export async function finishAction(db: Db, input: Target & { status: "EXECUTED" | "FAILED"; result: string }): Promise<void> {
  const { count } = await db.adminAssistantAction.updateMany({
    where: { id: input.actionId, adminId: input.adminId, status: "CONFIRMED" },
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
