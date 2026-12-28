import type { AssistantMessage, AssistantProposal, AssistantRequest } from "@/types/assistant";
import type { EventBrief, ReadToolName } from "@/lib/assistant/tools/read";

/** Rules of the conversation with Mira, without React: what goes to the server, what comes back, and what each line means. */

/** What Mira is doing. Voice adds "listening" and "speaking"; the mark in the header already receives this value. */
export type AssistantState = "idle" | "listening" | "thinking" | "speaking" | "confirming" | "error";

export const MESSAGE_MAX = 500;
export const SEARCH_MAX = 120;
/** Limits of the server for the lines and events sent back with a sentence. */
const HISTORY_LINES = 8;
const HISTORY_TEXT = 1200;
const KNOWN_EVENTS = 8;
const EVENT_NAME = 160;

export const texts = {
  down: "Não consegui responder agora. Tente de novo ou use os atalhos.",
  offline: "O servidor não respondeu. Confira a internet e tente de novo.",
  cut: "A resposta não chegou inteira. Tente de novo.",
  notSure: "Não consegui conferir o resultado. Veja o evento no painel antes de pedir de novo.",
  cancelled: "Cancelado. Nada foi alterado.",
  expired: "Passaram os 2 minutos para confirmar e nada foi alterado. Se ainda quiser, peça de novo.",
  replaced: "Você fez outro pedido depois deste. Nada foi alterado aqui.",
} as const;

export type ToolMessage = Extract<AssistantMessage, { type: "tool" }>;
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
);
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type NewItem = WithoutId<Item>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The stream comes from our own server; this only drops a line that is broken or of a type that this page does not know. */
function isMessage(value: unknown): value is AssistantMessage {
  if (!isRecord(value)) return false;
  if (value.type === "answer" || value.type === "refused") return typeof value.text === "string";
  if (value.type === "error") return typeof value.message === "string";
  if (value.type === "tool") return typeof value.name === "string" && isRecord(value.result) && typeof value.result.status === "string";
  return value.type === "proposal" && isRecord(value.proposal) && isRecord(value.proposal.event)
    && [value.proposal.actionId, value.proposal.text, value.proposal.expiresAt].every(item => typeof item === "string");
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
    const events = item.kind === "tool" ? eventsOf(item.message) : item.kind === "proposal" ? [item.proposal.event] : null;
    if (!events?.length || (events.length === 1 && known.some(event => event.id === events[0].id))) continue;
    known = events;
  }
  return known.slice(0, KNOWN_EVENTS).map(({ id, name }) => ({ id, name: name.slice(0, EVENT_NAME) }));
}

type Line = { role: "admin" | "mira"; text: string };
/** The last lines of the conversation, as the admin read them. */
export function historyOf(items: readonly Item[]): Line[] {
  const lines = items.flatMap((item): Line[] => {
    if (item.kind === "admin") return item.failed ? [] : [{ role: "admin", text: item.text }];
    if (item.kind === "mira") return [{ role: "mira", text: item.text }];
    if (item.kind === "proposal") return [item.proposal.text, item.note ?? ""].map(text => ({ role: "mira", text }));
    return [];
  });
  return lines.map(line => ({ ...line, text: line.text.trim().slice(0, HISTORY_TEXT) })).filter(line => line.text).slice(-HISTORY_LINES);
}

export function requestOf(ask: Ask, items: readonly Item[]): AssistantRequest {
  return ask.kind === "tool" ? { tool: ask.tool, params: ask.params ?? {} }
    : { message: ask.text, history: historyOf(items), events: knownEvents(items) };
}

const count = (total: number, one: string, many: string) => total === 1 ? `1 ${one}` : `${total.toLocaleString("pt-BR")} ${many}`;

/** A button has no AI to write the answer, so the result itself becomes one short sentence. */
export function describeResult({ name, result }: ToolMessage, params: Record<string, unknown> = {}): string {
  if (result.status === "ambiguous") return `Achei ${count(result.total, "evento parecido", "eventos parecidos")}.`;
  if (result.status !== "ok") return result.message;
  const { data } = result;
  if ("remaining" in data) {
    const left = data.remaining ? ` Depois ${data.remaining === 1 ? "falta" : "faltam"} mais ${data.remaining}.` : "";
    if (params.afterId) return data.events.length ? `${data.events.length === 1 ? "Este é o próximo" : `Estes são os próximos ${data.events.length}`} da fila.${left}` : "Não há mais eventos na fila depois desse.";
    if (!data.total) return "Nenhum evento espera revisão.";
    return `${count(data.total, "evento espera", "eventos esperam")} revisão.${data.remaining ? ` Estes são os ${data.events.length} primeiros.` : ""}`;
  }
  if ("events" in data) {
    if (!data.total) return "Não achei nenhum evento com esse nome.";
    return `Achei ${count(data.total, "evento", "eventos")}.${data.total > data.events.length ? ` Estes são os ${data.events.length} primeiros.` : ""}`;
  }
  if (name === "count_pending_reports" && "pending" in data) return data.pending ? `${count(data.pending, "denúncia de evento espera", "denúncias de eventos esperam")} análise.` : "Nenhuma denúncia de evento espera análise.";
  if ("event" in data) return `Análise de ${data.event.name}.`;
  if ("address" in data) return `Resumo de ${data.name}.`;
  return "Pronto.";
}

export function stateOf(items: readonly Item[], thinking: boolean): AssistantState {
  if (thinking) return "thinking";
  if (items.some(item => item.kind === "proposal" && (item.status === "pending" || item.status === "confirming"))) return "confirming";
  return items.at(-1)?.kind === "error" ? "error" : "idle";
}
