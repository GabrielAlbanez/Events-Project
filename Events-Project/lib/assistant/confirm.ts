import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { validateEvents } from "@/app/(actions)/validateEvents/action";
import { CommunityError } from "@/lib/community/common";
import type { AuthenticatedUser } from "@/lib/services/authContext";
import { solicitarCorrecao } from "@/lib/services/events";
import type { AssistantConfirmation } from "@/types/assistant";
import { AssistantActionError, confirmAction, finishAction, isPlan, type ConfirmedEvent } from "./actions";
import { withExpectedVersion, type VersionGuard } from "./expectedVersion";
import { runPlanStep, startPlan, type PlanServices } from "./runPlan";

/**
 * Runs an action that the admin confirmed, once, through the same services as the buttons of the panel.
 * No AI here. The caller authenticates the admin first.
 */
const actionId = z.string().max(64);
export const confirmRequestSchema = z.union([
  z.strictObject({ actionId, via: z.enum(["voice", "button"]) }),
  z.strictObject({ actionId, step: z.enum(["next", "cancel", "again"]) }),
  z.strictObject({ step: z.literal("last") }),
]);
type ConfirmRequest = z.infer<typeof confirmRequestSchema>;
type Via = Extract<ConfirmRequest, { via: unknown }>["via"];

const VIA: Record<Via, string> = { voice: "Confirmado por voz.", button: "Confirmado no botão." };
const NOT_DONE = "Não consegui concluir e o evento não mudou. Peça de novo.";
const NOT_SURE = "Não consegui conferir o resultado. Veja o evento no painel antes de pedir de novo.";
const DONE: Record<ConfirmedEvent["tool"], string> = {
  propose_approve: "Pronto, o evento foi aprovado e publicado.",
  propose_request_changes: "Pronto, o pedido de correção foi enviado ao organizador.",
};

/** True when the service says that it changed the event. */
async function runService(admin: AuthenticatedUser, action: ConfirmedEvent): Promise<boolean> {
  const { eventId } = action.params;
  if (action.tool === "propose_approve") {
    const result = await validateEvents([eventId], admin.id);
    return result.validatedEventIds?.includes(eventId) ?? false;
  }
  return (await solicitarCorrecao(eventId, action.params.reason, async () => admin)).success;
}

/** The service failed after its UPDATE matched: only the database knows whether it was saved. */
async function wasSaved(db: PrismaClient, { tool, params, snapshot }: ConfirmedEvent): Promise<boolean> {
  const event = await db.events.findUnique({ where: { id: params.eventId }, select: { status: true, updatedAt: true } });
  return event?.status === (tool === "propose_approve" ? "PUBLISHED" : "CHANGES_REQUESTED") && event.updatedAt.toISOString() !== snapshot.updatedAt;
}

export async function runConfirmation(db: PrismaClient, admin: AuthenticatedUser, input: ConfirmRequest, planServices?: PlanServices): Promise<AssistantConfirmation> {
  if ("step" in input) return runPlanStep(db, admin.id, input, planServices);
  const { actionId, via } = input;
  const target = { actionId, adminId: admin.id };
  const action = await confirmAction(db, target);
  if (isPlan(action)) return startPlan(db, admin.id, { ...action, plan: { ...action.plan, via } }, planServices);
  const guard: VersionGuard = { eventId: action.params.eventId, updatedAt: new Date(action.snapshot.updatedAt), outcome: "none" };

  // When the result is not sure, the row stays CONFIRMED and later closes as UNKNOWN. It never runs again.
  let done = false, failure = "";
  try { done = await withExpectedVersion(db, guard, () => runService(admin, action)); }
  catch (error) {
    failure = " Uma etapa depois da gravação falhou.";
    console.error("Assistant: confirmed service failed", error instanceof Error ? error.name : "unknown");
  }
  if (!done && guard.outcome === "written") {
    try { done = await wasSaved(db, action); }
    catch { throw new CommunityError(503, NOT_SURE); }
  }

  if (done && guard.outcome !== "written") {
    // The service says that it worked, but not through the checked UPDATE: the admin may not have seen what was changed.
    console.error("Assistant: event written without the version check.");
    throw new CommunityError(503, NOT_SURE);
  }

  if (done) {
    // The event already changed: a failure to log must not tell the admin that it did not.
    try { await finishAction(db, { ...target, status: "EXECUTED", result: `${DONE[action.tool]} ${VIA[via]}${failure}` }); }
    catch { console.error("Assistant: executed action was not closed."); }
    return { status: "executed", tool: action.tool, eventId: action.params.eventId, message: DONE[action.tool] };
  }
  const error = guard.outcome === "changed" ? new AssistantActionError("event_changed") : new CommunityError(503, NOT_DONE);
  await finishAction(db, { ...target, status: "FAILED", result: `${error.message} ${VIA[via]}` });
  throw error;
}
