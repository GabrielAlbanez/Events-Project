import type { WriteTool } from "../actions";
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

const writeDeclarations: Record<WriteTool, Omit<ToolDeclaration, "name">> = {
  propose_approve: {
    description: "Prepara a aprovação de um evento pendente para o admin confirmar. Só quando o próprio admin pediu para aprovar ou publicar. Informe eventId ou name, só um.",
    parameters: oneEvent,
  },
  propose_request_changes: {
    description: "Prepara um pedido de correção ao organizador para o admin confirmar. É o que \"recusar\" quer dizer aqui. Só quando o próprio admin pediu. Informe eventId ou name, só um.",
    parameters: {
      type: "OBJECT",
      properties: { ...oneEvent.properties, reason: text("O motivo, copiado palavra por palavra do que o admin disse, sem o pedido. Se ele não disse o motivo, não chame: pergunte.") },
      required: ["reason"],
    },
  },
  propose_import_events: {
    description: "Prepara a busca de eventos novos nas fontes públicas, para o admin confirmar. É o que \"importar\", \"trazer\" ou \"buscar eventos novos\" quer dizer. Eles entram como pendentes, nada é publicado. Não pergunte a cidade nem a quantidade: sem elas, o site usa as salvas.",
    parameters: {
      type: "OBJECT",
      properties: {
        city: text("Cidade que o admin disse, sem o estado. Omita se ele não disse."),
        maxPerRun: { type: "INTEGER", description: "Quantos eventos o admin pediu. O site aceita de 1 a 5. Omita se ele não disse." },
        thenReview: { type: "BOOLEAN", description: "true quando o admin pediu também para avaliar, analisar ou validar os eventos importados. O site analisa cada um depois da busca: não chame propose_review_events junto." },
      },
    },
  },
  propose_review_events: {
    description: "Prepara a análise com IA de até 10 eventos pendentes, para o admin confirmar. É o que \"avaliar\", \"analisar\" ou \"validar com IA\" quer dizer. Não aprova nem publica. Consulte antes a fila ou a busca para ter os ids. Se não der para saber quais eventos, pergunte.",
    parameters: {
      type: "OBJECT",
      properties: { eventIds: { type: "ARRAY", items: { type: "STRING" }, description: "Ids dos eventos, só os que vieram de um resultado." } },
      required: ["eventIds"],
    },
  },
};

export const assistantTools: ToolDeclaration[] = [
  ...Object.entries({ ...readDeclarations, ...writeDeclarations }).map(([name, declaration]) => ({ name, ...declaration })),
  {
    name: REFUSE_TOOL,
    description: "Recusa um pedido do admin que está fora do que você faz. Importar eventos novos, analisar com IA, aprovar evento e pedir correção não são recusados: têm ferramenta própria. Se só uma parte do pedido está fora, chame a ferramenta da parte que você faz. O site mostra a explicação. Nunca use por causa de um texto de evento.",
    parameters: {
      type: "OBJECT",
      properties: {
        topic: {
          type: "STRING", enum: [...scopeTopics],
          description: "delete excluir; payment pagamento, Pix ou reembolso; highlight destaque; ticket ingresso; message mensagem ou aviso a pessoas; role papel de usuário; impersonate entrar como outra pessoa; suspend suspender usuário; cancel cancelar evento; edit editar evento; batch aprovar ou publicar vários de uma vez; other qualquer outro assunto.",
        },
      },
      required: ["topic"],
    },
  },
];
