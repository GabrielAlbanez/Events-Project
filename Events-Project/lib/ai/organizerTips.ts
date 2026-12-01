import type { Prisma } from "@prisma/client";
import { geminiEnabled, geminiText, type GeminiFetch } from "../gemini/client";
import type { AiResult, OrganizerTip } from "../../types/ai";
import { PT_BR, UNTRUSTED, noContacts, parseJson, restoreAccents, str } from "./features";
import { consumeAiQuota } from "./quota";
import { AI_BUSY, AI_LIMIT } from "./service";

/** Totals of one event. No names, comments or data about people. */
export interface TipEvent {
  id: string; nome: string; status: string; category: string; dataInicio: string; priceLabel: string; descriptionLength: number;
  views: number; ticketClicks: number; favorites: number; registrations: number; checkIns: number; waitlisted: number; capacity: number | null;
}
export interface TipDeps { db: unknown; env?: Record<string, string | undefined>; now?: () => Date; fetch?: GeminiFetch }
export const TIPS_OFF = "As dicas com IA não estão disponíveis agora.";
export const TIPS_NO_DATA = "Ainda não há visitas ou inscrições suficientes neste período para sugerir algo.";
const MIN_ACTIVITY = 10;
const schema = { type: "OBJECT", properties: { dicas: { type: "ARRAY", items: { type: "OBJECT", properties: { evento: { type: "INTEGER" }, problema: { type: "STRING" }, acao: { type: "STRING" } }, required: ["evento", "problema", "acao"] } } }, required: ["dicas"] };

export async function organizerTips(userId: string, events: TipEvent[], deps: TipDeps): Promise<AiResult<OrganizerTip[]>> {
  const env = deps.env ?? process.env;
  if (!geminiEnabled(env)) return { ok: false, error: TIPS_OFF };
  const active = events.filter(event => event.status === "PUBLISHED" || event.status === "ENDED")
    .sort((a, b) => (b.views + b.registrations * 3) - (a.views + a.registrations * 3)).slice(0, 8);
  if (active.reduce((total, event) => total + event.views + event.registrations + event.favorites, 0) < MIN_ACTIVITY) return { ok: false, error: TIPS_NO_DATA };
  if (!await consumeAiQuota(deps.db as Pick<Prisma.TransactionClient, "verificationToken">, "advice", "user:" + userId, deps.now?.() ?? new Date())) return { ok: false, error: AI_LIMIT };
  const system = [
    "Você ajuda organizadores de eventos a atrair mais público, lendo os totais de cada evento.",
    UNTRUSTED,
    PT_BR,
    "Visitas e cliques contam só quem aceitou métricas; inscrições, favoritos e check-ins são completos. Cliques não são vendas.",
    "Dê de 1 a 4 dicas, só quando os números mostrarem algo. Cada dica: evento (número da lista), problema (até 120 caracteres, o que os números mostram, sem citar números) e acao (até 160 caracteres, começa com um verbo e pode ser feita no site: capa, título, descrição, preço, divulgação, lembrete, lista de espera).",
    "Para evento encerrado, a ação vale para a próxima edição. Não prometa resultado e não invente fatos.",
  ].join("\n");
  const text = "\"\"\"\n" + active.map((event, index) => `${index + 1}. ${event.nome.replace(/"+/g, "").slice(0, 120)} | ${event.category} | ${event.status === "ENDED" ? "encerrado" : "publicado"} | data ${event.dataInicio} | ${event.priceLabel} | descrição com ${event.descriptionLength} caracteres | visitas ${event.views} | cliques ${event.ticketClicks} | favoritos ${event.favorites} | inscrições ${event.registrations} | espera ${event.waitlisted} | check-ins ${event.checkIns} | vagas ${event.capacity ?? "sem limite"}`).join("\n") + "\n\"\"\"";
  // Organizer totals are not public: Gemini only, never the Groq backup.
  const data = parseJson(await geminiText({ system, parts: [{ text }], schema, temperature: 0.3, maxOutputTokens: 1500 }, { env, fetch: deps.fetch, timeoutMs: 18000 }, "ai-advice"));
  if (!data) return { ok: false, error: AI_BUSY };
  const tips = (Array.isArray(data.dicas) ? data.dicas : []).slice(0, 4).flatMap((item): OrganizerTip[] => {
    const value = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const event = typeof value.evento === "number" ? active[value.evento - 1] : undefined;
    const problem = restoreAccents(noContacts(str(value.problema, 160))), action = restoreAccents(noContacts(str(value.acao, 220)));
    return event && problem.length >= 8 && action.length >= 8 ? [{ eventId: event.id, eventName: event.nome, problem, action }] : [];
  });
  return tips.length ? { ok: true, data: tips } : { ok: false, error: "Os números deste período não mostram nada para mudar agora." };
}
