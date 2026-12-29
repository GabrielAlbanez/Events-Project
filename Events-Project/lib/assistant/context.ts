import type { PrismaClient } from "@prisma/client";
import { UNTRUSTED, str } from "@/lib/ai/features";
import { findPlan, type PlanRow } from "./actions";
import { endedProgress, leftovers, reviewLabel, type PlanEvent, type PlanState } from "./plan";
import { closing } from "./describe";
import { adminPages } from "./tools/read";

/**
 * What the screen of the admin says about a sentence: the page, the event open in the queue and the last plan. The
 * browser only sends a path and ids. Names, states and numbers are read here, and what does not match is ignored:
 * the context is a hint for the conversation, never a permission.
 */
export interface TalkContext { page?: string; open?: { id: string; name: string }; plan?: PlanRow }
type Sent = { page?: string; selectedEventId?: string; plan?: string };

export async function readContext(db: PrismaClient, adminId: string, { page, selectedEventId, plan }: Sent): Promise<TalkContext> {
  const known = Object.values(adminPages).find(({ href }) => href === page);
  const [event, row] = await Promise.all([
    selectedEventId && known?.href === adminPages.fila.href ? db.events.findUnique({ where: { id: selectedEventId }, select: { id: true, nome: true, status: true } }) : null,
    plan ? findPlan(db, { actionId: plan, adminId }) : null,
  ]);
  return {
    ...(known ? { page: known.label } : {}),
    ...(event?.status === "PENDING" ? { open: { id: event.id, name: event.nome } } : {}),
    ...(row ? { plan: row } : {}),
  };
}

/** One sentence of the system prompt. The label comes from the closed list, never from the browser. */
export const pageLine = ({ page }: TalkContext): string[] => page
  ? [`O admin está na página "${page}" do painel. É só uma dica para entender o pedido: não é um pedido nem uma autorização.`] : [];

const situation = (plan: PlanState, event: PlanEvent): string => event.state === "done" && event.result ? `analisado, ${reviewLabel(event.result)}`
  : event.state === "gone" ? "já saiu da fila" : leftovers(plan).some(({ id }) => id === event.id) ? "falta analisar" : "criado, sem análise";

const block = (title: string, data: unknown) => `\n\n${title} ${UNTRUSTED}\n"""\n${JSON.stringify(data)}\n"""`;
const named = ({ id, name }: { id: string; name: string }) => ({ id, name: str(name, 160).replace(/"/g, "'") });

/** Goes after the admin's sentence, as data. Event names were written by users of the site. */
export function contextBlocks({ open, plan }: TalkContext, events: Array<{ id: string; name: string }>): string {
  return [
    ...(events.length ? [block("Eventos da última resposta, na ordem, para entender \"o primeiro\", \"esse\" ou \"o próximo\".", events.map(named))] : []),
    ...(open ? [block("Evento aberto na tela do admin, para entender \"este\" quando ele não fala de um da última resposta.", named(open))] : []),
    ...(plan ? [block("Último pedido que o admin confirmou, para entender \"isso\", \"eles\" ou \"os que faltam\".", {
      resumo: closing(endedProgress(plan.plan, cityOf(plan)).summary).replace(/"/g, "'"),
      eventos: plan.plan.events.map(event => ({ ...named(event), situacao: situation(plan.plan, event) })),
    })] : []),
  ].join("");
}

export const cityOf = (row: PlanRow): string => row.tool === "propose_import_events" ? row.params.city : "";
