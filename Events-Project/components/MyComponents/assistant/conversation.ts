import { closing, type ToolMessage } from "@/lib/assistant/describe";
import type { AssistantConfirmation, AssistantEventProposal, AssistantMessage, AssistantPlanProposal, AssistantProposal, AssistantRequest, PlanProgress } from "@/types/assistant";
import type { EventBrief, ReadToolName } from "@/lib/assistant/tools/read";

/** Rules of the conversation with Mira, without React: what goes to the server, what comes back, and what each line means. */

/** What Mira is doing; "working" is a confirmed plan that runs. Voice adds "listening" and "speaking"; the mark in the header already receives this value. */
export type AssistantState = "idle" | "listening" | "thinking" | "working" | "speaking" | "confirming" | "error";

export const MESSAGE_MAX = 500;
export const SEARCH_MAX = 120;
/** Limits of the server for the lines and events sent back with a sentence. */
const HISTORY_LINES = 12;
/** The route refuses 16,000 bytes: long answers leave less room for the old lines. */
const REQUEST_BYTES = 15_000;
const HISTORY_TEXT = 1200;
const KNOWN_EVENTS = 8;
const EVENT_NAME = 160;

export const texts = {
  down: "Não consegui responder agora. Tente de novo ou use os atalhos.",
  offline: "O servidor não respondeu. Confira a internet e tente de novo.",
  cut: "A resposta não chegou inteira. Tente de novo.",
  notSure: "Não consegui conferir o resultado. Veja o evento no painel antes de pedir de novo.",
  planLost: "Perdi o contato com o servidor. Os eventos já criados ou analisados continuam na fila.",
  planGivenUp: "Parei aqui. O que já foi feito continua na fila.",
  cancelled: "Cancelado. Nada foi alterado.",
  expired: "Passaram os 2 minutos para confirmar e nada foi alterado. Se ainda quiser, peça de novo.",
  replaced: "Você fez outro pedido depois deste. Nada foi alterado aqui.",
} as const;

export type { ToolMessage };
/** What the admin asked: a sentence for the AI, or a button that runs one read tool without AI. */
export type Ask = { kind: "talk"; text: string } | { kind: "tool"; label: string; tool: ReadToolName; params?: Record<string, unknown> };
export type ProposalStatus = "pending" | "confirming" | "done" | "cancelled" | "expired" | "failed" | "replaced";

export type Item = { id: number } & (
  /** `failed`: got no answer, so it does not go back to the server as history. */
  | { kind: "admin"; text: string; failed?: boolean }
  | { kind: "mira"; text: string }
  | { kind: "error"; text: string; retry?: Ask }
  | { kind: "tool"; message: ToolMessage }
  /** `deadline` is in the clock of this device. `note` says how it ended. */
  | { kind: "proposal"; proposal: AssistantProposal; deadline: number; status: ProposalStatus; note?: string }
  /** A plan after its confirmation. `busy`: a request about it is on its way. */
  | { kind: "plan"; actionId: string; progress: PlanProgress; busy: boolean }
);
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type NewItem = WithoutId<Item>;

export const isEventProposal = (proposal: AssistantProposal): proposal is AssistantEventProposal => "event" in proposal;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The stream comes from our own server; this only drops a line that is broken or of a type that this page does not know. */
function isMessage(value: unknown): value is AssistantMessage {
  if (!isRecord(value)) return false;
  if (value.type === "answer" || value.type === "refused") return typeof value.text === "string";
  if (value.type === "error") return typeof value.message === "string";
  if (value.type === "tool") return typeof value.name === "string" && isRecord(value.result) && typeof value.result.status === "string";
  return value.type === "proposal" && isRecord(value.proposal) && (isRecord(value.proposal.event) || isRecord(value.proposal.plan))
    && [value.proposal.actionId, value.proposal.text, value.proposal.expiresAt].every(item => typeof item === "string");
}

/** The answer of the confirm route comes from our own server too: only what the screen reads is checked. */
export function readConfirmation(value: unknown): AssistantConfirmation | null {
  if (!isRecord(value)) return null;
  const known = value.status === "executed" ? typeof value.message === "string"
    : value.status === "plan" ? typeof value.actionId === "string" && isRecord(value.progress) && Array.isArray(value.progress.lines)
      : value.status === "proposal" ? isMessage({ type: "proposal", proposal: value.proposal }) : value.status === "cancelled" || value.status === "none";
  return known ? value as AssistantConfirmation : null;
}

function parseLine(line: string): AssistantMessage | null {
  try {
    const value: unknown = JSON.parse(line);
    return isMessage(value) ? value : null;
  } catch { return null; }
}

/** Calls `onMessage` for each JSON line as soon as it arrives. */
export async function readMessages(body: ReadableStream<Uint8Array>, onMessage: (message: AssistantMessage) => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? decoder.decode() : decoder.decode(value, { stream: true });
    const lines = rest.split("\n");
    rest = done ? "" : lines.pop() ?? "";
    for (const line of lines) {
      const message = line.trim() ? parseLine(line) : null;
      if (message) onMessage(message);
    }
    if (done) return;
  }
}

/** Two minutes on the server are two minutes here, even when the clock of this device is wrong. */
export function deadlineOf(expiresAt: string, serverDate: string | null, now: number): number {
  const server = serverDate ? Date.parse(serverDate) : NaN;
  // The header has no fraction of a second: count the whole second, so the card never outlives the action.
  return Date.parse(expiresAt) - (Number.isNaN(server) ? 0 : server + 1000 - now);
}

/** Events in a result, in the order of the screen. Null when the result has none. */
export function eventsOf({ result }: ToolMessage): EventBrief[] | null {
  if (result.status === "ambiguous") return result.candidates;
  if (result.status !== "ok") return null;
  if ("events" in result.data) return result.data.events;
  if ("event" in result.data) return [result.data.event];
  return "id" in result.data ? [result.data] : null;
}

/** What "o segundo" and "o próximo" point to: the last list. Looking at one event of that list does not replace it. */
export function knownEvents(items: readonly Item[]): Array<{ id: string; name: string }> {
  let known: EventBrief[] = [];
  for (const item of items) {
    // A plan with events is the newest thing in sight: the server has its list.
    if (item.kind === "plan" && (item.progress.running || item.progress.offer?.step === "next" || item.progress.summary?.href)) known = [];
    const events = item.kind === "tool" ? eventsOf(item.message) : item.kind === "proposal" && isEventProposal(item.proposal) ? [item.proposal.event] : null;
    if (!events?.length || (events.length === 1 && known.some(event => event.id === events[0].id))) continue;
    known = events;
  }
  return known.slice(0, KNOWN_EVENTS).map(({ id, name }) => ({ id, name: name.slice(0, EVENT_NAME) }));
}

/** While the first step runs, the server has not answered yet: the steps of the card, with the first one in progress. */
export function firstProgress({ tool, plan }: AssistantPlanProposal): PlanProgress {
  if (tool === "propose_review_events") return { running: true, lines: [{ state: "doing", text: `Análise: 0 de ${plan.steps.length}` }] };
  return { running: true, lines: plan.steps.map((text, index) => ({ state: index ? "waiting" : "doing", text })) };
}

/** The admin asked to go on: the first step that waits is the one in progress. */
export function resumedProgress({ lines }: PlanProgress): PlanProgress {
  const next = lines.findIndex(line => line.state === "waiting");
  return { running: true, lines: lines.map((line, index) => index === next ? { ...line, state: "doing" } : line) };
}

/** The contact was lost in the middle: the server knows what was done, and `offer` asks it to go on. */
export function lostProgress(progress: PlanProgress, message: string, canGoOn: boolean): PlanProgress {
  return {
    running: false,
    lines: progress.lines.map(line => line.state === "doing" ? { ...line, state: "waiting" } : line),
    summary: { missing: message },
    ...(canGoOn ? { offer: { label: "Continuar", step: "next" } } : {}),
  };
}

/** How a plan ended, in the words of the server, as one line of the conversation. */
export const summaryText = ({ summary }: PlanProgress): string => closing(summary);

type Line = { role: "admin" | "mira"; text: string };
/** The last lines of the conversation, as the admin read them. */
export function historyOf(items: readonly Item[]): Line[] {
  const lines = items.flatMap((item): Line[] => {
    if (item.kind === "admin") return item.failed ? [] : [{ role: "admin", text: item.text }];
    if (item.kind === "mira") return [{ role: "mira", text: item.text }];
    if (item.kind === "proposal") return [item.proposal.text, item.note ?? ""].map(text => ({ role: "mira", text }));
    if (item.kind === "plan") return [{ role: "mira", text: summaryText(item.progress) }];
    return [];
  });
  return lines.map(line => ({ ...line, text: line.text.trim().slice(0, HISTORY_TEXT) })).filter(line => line.text).slice(-HISTORY_LINES);
}

type PlanItem = Extract<Item, { kind: "plan" }>;
export const lastPlan = (items: readonly Item[]): PlanItem | undefined => items.filter((item): item is PlanItem => item.kind === "plan").at(-1);

/** What the page shows while the admin talks. The queue already marks the open event in its own HTML. */
export type Screen = { page?: string; selectedEventId?: string };
const QUEUE = "/EventsCreated";
export function readScreen(): Screen {
  if (typeof document === "undefined") return {};
  const page = window.location.pathname, selected = page === QUEUE ? document.querySelector("[data-review-hero]")?.getAttribute("data-review-hero") : null;
  return { page, ...(selected ? { selectedEventId: selected } : {}) };
}

export function requestOf(ask: Ask, items: readonly Item[], screen: Screen = {}): AssistantRequest {
  if (ask.kind === "tool") return { tool: ask.tool, params: ask.params ?? {} };
  const plan = lastPlan(items)?.actionId, history = historyOf(items);
  const request = { message: ask.text, history, events: knownEvents(items), ...screen, ...(plan ? { plan } : {}) };
  const size = () => new TextEncoder().encode(JSON.stringify(request)).length;
  while (history.length && size() > REQUEST_BYTES) history.shift();
  return request;
}

export function stateOf(items: readonly Item[], thinking: boolean): AssistantState {
  if (thinking) return "thinking";
  if (items.some(item => item.kind === "proposal" && (item.status === "pending" || item.status === "confirming"))) return "confirming";
  if (items.some(item => item.kind === "plan" && item.progress.running)) return "working";
  return items.at(-1)?.kind === "error" ? "error" : "idle";
}
