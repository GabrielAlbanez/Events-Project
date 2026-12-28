import type { ReadToolName, ReadToolResult } from "@/lib/assistant/tools/read";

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
 * One line of the response stream (NDJSON). A sentence ends with exactly one "answer", "refused" or "error";
 * a shortcut sends its "tool" line or an "error". Event data and answers come from users and from the AI:
 * show every string as text, never as HTML.
 */
export type AssistantMessage =
  | { [Name in ReadToolName]: { type: "tool"; name: Name; result: ReadToolResult<Name> } }[ReadToolName]
  | { type: "answer"; text: string }
  /** Out of scope. Fixed text from the server. */
  | { type: "refused"; text: string }
  | { type: "error"; message: string };
