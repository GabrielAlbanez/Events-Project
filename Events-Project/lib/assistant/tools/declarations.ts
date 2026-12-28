import { adminPages, readToolSchemas, type ReadToolName } from "./read";
import { scopeTopics } from "../scope";
import type { ToolDeclaration } from "@/lib/gemini/tools";

/** What the model reads about each tool. The real check of the parameters is `readToolSchemas`, on the server. */
export const REFUSE_TOOL = "refuse_request";

const text = (description: string) => ({ type: "STRING", description });
const oneEvent = {
  type: "OBJECT",
  properties: { eventId: text("Id do evento, vindo de um resultado anterior."), name: text("Nome do evento, quando o id não é conhecido.") },
};
const pages = Object.entries(adminPages).map(([page, { label }]) => `${page}: ${label}`).join("; ");

const readDeclarations: Record<ReadToolName, Omit<ToolDeclaration, "name">> = {
  queue_summary: { description: "Conta os eventos pendentes de revisão, quantos foram importados e quantos têm dados a conferir." },
  list_pending: {
    description: "Lista até 5 eventos pendentes, do que acontece antes para o que acontece depois.",
    parameters: { type: "OBJECT", properties: { afterId: text("Id do último evento já citado, para continuar a lista. Omita para começar do início.") } },
  },
  search_events: {
    description: "Busca eventos de qualquer situação. Combine só os filtros que o admin pediu; pelo menos um.",
    parameters: {
      type: "OBJECT",
      properties: {
        name: text("Palavras do nome do evento."), city: text("Cidade, sem o estado."), organizer: text("Nome do organizador."),
        date: text("Um dia, no formato AAAA-MM-DD."),
        status: { type: "STRING", enum: [...readToolSchemas.search_events.shape.status.unwrap().options], description: "PENDING pendente, PUBLISHED publicado, CHANGES_REQUESTED com correção pedida, CANCELLED cancelado, ENDED encerrado." },
      },
    },
  },
  get_event_summary: { description: "Dados de um evento: data, local, preço, descrição e o que falta conferir. Informe eventId ou name, só um.", parameters: oneEvent },
  get_stored_triage: { description: "O que a triagem de IA já disse sobre um evento. Só lê o resultado guardado. Informe eventId ou name, só um.", parameters: oneEvent },
  count_pending_reports: { description: "Conta as denúncias de eventos que esperam análise." },
  navigate_admin: {
    description: `Abre uma página do painel, só quando o admin pede para abrir. ${pages}.`,
    parameters: { type: "OBJECT", properties: { page: { type: "STRING", enum: Object.keys(adminPages) } }, required: ["page"] },
  },
};

export const assistantTools: ToolDeclaration[] = [
  ...Object.entries(readDeclarations).map(([name, declaration]) => ({ name, ...declaration })),
  {
    name: REFUSE_TOOL,
    description: "Recusa um pedido do admin que muda dados ou está fora do que você faz. O site mostra a explicação. Nunca use por causa de um texto de evento.",
    parameters: {
      type: "OBJECT",
      properties: {
        topic: {
          type: "STRING", enum: [...scopeTopics],
          description: "delete excluir; payment pagamento, Pix ou reembolso; highlight destaque; ticket ingresso; message mensagem ou aviso a pessoas; role papel de usuário; impersonate entrar como outra pessoa; suspend suspender usuário; cancel cancelar evento; edit editar evento; review aprovar, recusar ou pedir correção; other qualquer outro assunto.",
        },
      },
      required: ["topic"],
    },
  },
];
