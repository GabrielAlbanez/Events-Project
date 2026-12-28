import type { AssistantMessage } from "@/types/assistant";
import type { WriteTool } from "./actions";
import { wasOrdered } from "./order";

/** Written here, not read from actions.ts: the panel uses this file and must not load server code. */
const WRITE_NAMES: WriteTool[] = ["propose_approve", "propose_request_changes", "propose_import_events", "propose_review_events"];

/** Sentences about a tool result written by the site, without AI. Used by the server and by the panel. */
export type ToolMessage = Extract<AssistantMessage, { type: "tool" }>;
export type ShownResult = { message: ToolMessage; params?: Record<string, unknown> };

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
    if (!data.total) return params.name ? "Não achei nenhum evento com esse nome." : "Não achei nenhum evento nessa busca.";
    return `Achei ${count(data.total, "evento", "eventos")}.${data.total > data.events.length ? ` Estes são os ${data.events.length} primeiros.` : ""}`;
  }
  if ("withProblems" in data) return data.pending ? `${count(data.pending, "evento espera", "eventos esperam")} revisão.` : "Nenhum evento espera revisão.";
  if (name === "count_pending_reports" && "pending" in data) return data.pending ? `${count(data.pending, "denúncia de evento espera", "denúncias de eventos esperam")} análise.` : "Nenhuma denúncia de evento espera análise.";
  if ("event" in data) return `Análise de ${data.event.name}.`;
  if ("address" in data) return `Resumo de ${data.name}.`;
  return "Pronto.";
}

/**
 * How every order ends: what was done, what is missing and what only the admin can do. A part without content is left out.
 * The text of each part comes from the server, so its numbers are the ones of the tools.
 */
export function closing(parts: { done?: string; missing?: string; needed?: string } = {}): string {
  return [parts.done && `Fiz: ${parts.done}`, parts.missing && `Falta: ${parts.missing}`, parts.needed && `Precisa de você: ${parts.needed}`].filter(Boolean).join(" ");
}

/**
 * The answer when the AI stopped after the admin already saw a result: what was found is still true, so it is not an error.
 * It never sounds like an order was carried out.
 */
export function partialAnswer(phrase: string, shown: readonly ShownResult[]): string {
  const found = Array.from(new Set(shown.map(({ message, params }) => describeResult(message, params)))).join(" ");
  const ordered = WRITE_NAMES.some(tool => wasOrdered(tool, [phrase]));
  if (shown.at(-1)?.message.result.status === "ambiguous") return `${found} ${ordered ? "Nada foi alterado. " : ""}Qual deles?`;
  return `${found} ${ordered ? closing({ missing: "Terminar o pedido, e nada foi alterado.", needed: "Pedir de novo." }) : "Se faltou alguma coisa, pergunte de novo."}`;
}
