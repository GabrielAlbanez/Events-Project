import type { AssistantErrorCode, WriteTool } from "@/lib/assistant/actions";
import type { Ambiguous, EventBrief, ReadToolName, ReadToolResult } from "@/lib/assistant/tools/read";

/** An action waiting for the admin. The server wrote every word: show `text` and `reason` as they are, and read `text` aloud. */
export type AssistantProposal = {
  /** Send it to POST /api/admin/assistant/confirm. Works once, for this admin, until `expiresAt` (ISO). */
  actionId: string;
  tool: WriteTool;
  event: EventBrief;
  /** The admin's own words, exactly as the organizer will receive them. */
  reason?: string;
  effect: string;
  text: string;
  expiresAt: string;
};

/** Body and answers of POST /api/admin/assistant/confirm. */
export type AssistantConfirmRequest = { actionId: string; via: "voice" | "button" };
export type AssistantConfirmation = { status: "executed"; tool: WriteTool; eventId: string; message: string };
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
  }
  | { tool: ReadToolName; params?: Record<string, unknown> };

/**
 * One line of the response stream (NDJSON). A sentence ends with exactly one "answer", "proposal", "refused" or "error";
 * a shortcut sends its "tool" line or an "error". Event data and answers come from users and from the AI:
 * show every string as text, never as HTML.
 */
export type AssistantMessage =
  | { [Name in ReadToolName]: { type: "tool"; name: Name; result: ReadToolResult<Name> } }[ReadToolName]
  /** More than one event fits what the admin asked to approve or refuse. An "answer" with the question follows. */
  | { type: "tool"; name: WriteTool; result: Ambiguous }
  | { type: "answer"; text: string }
  /** Nothing changed yet: the admin has to confirm. */
  | { type: "proposal"; proposal: AssistantProposal }
  /** Out of scope. Fixed text from the server. */
  | { type: "refused"; text: string }
  | { type: "error"; message: string };
