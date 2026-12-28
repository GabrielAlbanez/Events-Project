import type { AssistantErrorCode, EventTool, PlanTool, WriteTool } from "@/lib/assistant/actions";
import type { Ambiguous, EventBrief, ReadToolName, ReadToolResult } from "@/lib/assistant/tools/read";

/** An action waiting for the admin. The server wrote every word: show the strings as they are, and read `text` aloud. */
type ProposalBase = {
  /** Send it to POST /api/admin/assistant/confirm. Works once, for this admin, until `expiresAt` (ISO). */
  actionId: string;
  effect: string;
  text: string;
  expiresAt: string;
};
export type AssistantEventProposal = ProposalBase & {
  tool: EventTool;
  event: EventBrief;
  /** The admin's own words, exactly as the organizer will receive them. */
  reason?: string;
};
/** Work with steps: searching for new events, reviewing with AI, or both. One confirmation covers all of them. */
export type AssistantPlanProposal = ProposalBase & {
  tool: PlanTool;
  plan: { title: string; steps: string[]; notes: string[] };
};
export type AssistantProposal = AssistantEventProposal | AssistantPlanProposal;

/** Where a confirmed plan is. The server writes every line and counts everything: the screen only shows it. */
export type PlanProgress = {
  /** True while there is a step left that the browser has to ask for with `step: "next"`. */
  running: boolean;
  lines: Array<{ state: "done" | "doing" | "waiting" | "failed"; text: string }>;
  /** Only when the plan stopped or ended. */
  summary?: { done?: string; missing?: string; needed?: string; href?: string };
  /** What the admin can still do. `next` goes on with this plan; `again` answers with a new proposal to confirm. */
  offer?: { label: string; step: "next" | "again" };
};

/** Body and answers of POST /api/admin/assistant/confirm. */
export type AssistantConfirmRequest =
  | { actionId: string; via: "voice" | "button" }
  /** Plans only. `next` runs one step, `cancel` gives up the plan or what is left of it, `again` prepares what is missing. */
  | { actionId: string; step: "next" | "cancel" | "again" }
  /** The admin's plan that a closed page left in the middle, if there is one. */
  | { step: "last" };
export type AssistantConfirmation =
  | { status: "executed"; tool: EventTool; eventId: string; message: string }
  | { status: "plan"; actionId: string; tool: PlanTool; progress: PlanProgress }
  | { status: "proposal"; proposal: AssistantPlanProposal }
  | { status: "cancelled" }
  | { status: "none" };
/** 404 unknown or from another admin, 409 used or event changed, 410 expired: the action is gone and needs a new request. */
export type AssistantConfirmError = { message: string; code?: AssistantErrorCode };

/** Body of POST /api/admin/assistant: a sentence for the assistant, or a shortcut button that runs one tool without AI. */
export type AssistantRequest =
  | {
    message: string;
    /** Last lines of this conversation, oldest first. The server keeps no conversation. */
    history?: Array<{ role: "admin" | "mira"; text: string }>;
    /** Events of the last answer, in order, so that "o primeiro" and "o próximo" work. */
    events?: Array<{ id: string; name: string }>;
    /** Path of the admin page. Only a hint; the server ignores what is not in its list. */
    page?: string;
    /** The event open in the review queue, when that page shows one. */
    selectedEventId?: string;
    /** `actionId` of the last plan of this conversation: the server reads its events and numbers. */
    plan?: string;
  }
  | { tool: ReadToolName; params?: Record<string, unknown> };

/**
 * One line of the response stream (NDJSON). A sentence ends with exactly one "answer", "proposal", "refused" or "error";
 * a shortcut sends its "tool" line or an "error". Event data and answers come from users and from the AI:
 * show every string as text, never as HTML.
 */
export type AssistantMessage =
  | { [Name in ReadToolName]: { type: "tool"; name: Name; result: ReadToolResult<Name> } }[ReadToolName]
  /** More than one event fits what the admin asked for. An "answer" with the question follows. */
  | { type: "tool"; name: WriteTool; result: Ambiguous }
  | { type: "answer"; text: string }
  /** Nothing changed yet: the admin has to confirm. */
  | { type: "proposal"; proposal: AssistantProposal }
  /** Out of scope. Fixed text from the server. */
  | { type: "refused"; text: string }
  | { type: "error"; message: string };
