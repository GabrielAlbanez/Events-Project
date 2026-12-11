import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { geminiText, textAiEnabled, type GeminiFetch } from "../gemini/client";
import { normalizeEventImageUrl } from "../eventImageUrl";
import { consumeAiQuota, type AiFeature } from "./quota";
import { PT_BR, UNTRUSTED, noContacts, parseJson, restoreAccents, str, todayInSaoPaulo } from "./features";
import { AI_BUSY, AI_LIMIT } from "./service";
import type { AiResult, EventAnswer, OutingPlan, OutingStop } from "../../types/ai";

/**
 * Visitor features: questions about one published event and a suggested outing.
 * The model never supplies facts: answers need a literal quote from the announcement,
 * and outings are rebuilt and checked from database rows.
 */
export interface AssistantDeps { db: PrismaClient; env?: Record<string, string | undefined>; now?: () => Date; fetch?: GeminiFetch }

export const VISITOR_AI_OFF = "A ajuda com IA não está disponível agora. Tente mais tarde.";
export const NOT_INFORMED = "O anúncio não informa isso. Confirme com a organização antes de ir.";
const NOT_FOUND = "Este evento não está disponível.";
const NO_OUTING = "No momento não tem rolê que combine com o pedido. Tente outro tipo de evento, outra data ou outro valor.";
const NO_OUTING_TIP = "Tente outro tipo de evento, outra data ou outro valor.";
/** "No momento não tem rolê para “show de rock na sexta”." from what the model understood; the generic message without it. */
export function noOutingMessage(understood: string): string {
  const asked = understood.replace(/["“”]/g, "").replace(/[\s.!?…:;,]+$/, "").trim().slice(0, 90).trim();
  return asked ? `No momento não tem rolê para “${asked}”. ${NO_OUTING_TIP}` : NO_OUTING;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Lowercase, no accents or punctuation, single spaces. */
const normalized = (value: string) => plain(value).replace(/[^a-z0-9]+/g, " ").trim();
const nowOf = (deps: AssistantDeps) => deps.now?.() ?? new Date();
const quota = (deps: AssistantDeps, feature: AiFeature, key: string) => consumeAiQuota(deps.db as unknown as Pick<Prisma.TransactionClient, "verificationToken">, feature, key, nowOf(deps));
/** Delimiters the visitor could use to escape the data block are removed. */
const visitorText = (value: unknown, max: number) => noContacts(str(value, max)).replace(/"{2,}|[<>]/g, " ").trim();

interface Priced { isFree: boolean; priceCents: number }
/** Unlike a free event, a paid event without a stored price has an unknown price. */
function priceLabel(event: Priced): string {
  if (event.isFree) return "Gratuito";
  return event.priceCents > 0 ? "A partir de R$ " + (event.priceCents / 100).toFixed(2).replace(".", ",") : "Valor não informado";
}
interface Dated { dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null }
function dateLabel(event: Dated): string {
  const format = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(value.slice(0, 10) + "T12:00:00Z"));
  try { return event.dataFim && event.dataFim !== event.dataInicio ? `${format(event.dataInicio)} a ${format(event.dataFim)}` : format(event.dataInicio); }
  catch { return event.dataInicio; }
}
const timeLabel = (event: Dated) => event.startTime ? event.startTime + (event.endTime ? ` às ${event.endTime}` : "") : "";

// ---------- Pergunte sobre o evento ----------
const askSchema = {
  type: "OBJECT",
  // One literal quote per part of the question: "que horas começa e é grátis?" needs two separate passages.
  properties: { respondido: { type: "BOOLEAN" }, resposta: { type: "STRING" }, trechos: { type: "ARRAY", items: { type: "STRING" } } },
  required: ["respondido", "resposta", "trechos"],
};
const MAX_STORED_ANSWERS = 200;
const MIN_QUOTE = 6;
const MAX_QUOTES = 4;
/** Short quotes only prove something when they carry a number, like a time ("19 00") or a price. */
const MIN_NUMERIC_QUOTE = 4;
const provesEnough = (quote: string) => quote.length >= MIN_QUOTE || (quote.length >= MIN_NUMERIC_QUOTE && /\d/.test(quote));

export async function askEvent(clientKey: string, eventId: unknown, question: unknown, deps: AssistantDeps): Promise<AiResult<EventAnswer>> {
  if (typeof eventId !== "string" || !eventId || eventId.length > 100) return { ok: false, error: NOT_FOUND };
  const asked = visitorText(question, 200);
  if (normalized(asked).length < 5) return { ok: false, error: "Escreva sua pergunta, por exemplo: tem estacionamento?" };
  if (!textAiEnabled(deps.env ?? process.env)) return { ok: false, error: VISITOR_AI_OFF };
  const event = await deps.db.events.findUnique({ where: { id: eventId }, select: { id: true, status: true, nome: true, descricao: true, category: true, endereco: true, organizerName: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, isFree: true, priceCents: true, ageRating: true, accessibilityInfo: true, participationInfo: true } });
  if (!event || event.status !== "PUBLISHED") return { ok: false, error: NOT_FOUND };

  const source = [
    `Nome: ${event.nome.slice(0, 160)}`, `Categoria: ${event.category}`, `Data: ${dateLabel(event)} (${event.dataInicio} a ${event.dataFim})`,
    `Horário: ${timeLabel(event) || "não informado"}`, `Local: ${event.endereco.slice(0, 300)}`, `Valor: ${priceLabel(event)}`,
    `Organização: ${event.organizerName.slice(0, 160) || "não informada"}`, `Classificação etária: ${event.ageRating?.slice(0, 80) || "não informada"}`,
    `Acessibilidade: ${event.accessibilityInfo?.slice(0, 800) || "não informada"}`, `Como participar: ${event.participationInfo?.slice(0, 800) || "não informado"}`,
    `Descrição: ${event.descricao.slice(0, 5000)}`,
  ].join("\n");
  const contentHash = sha256("v3\n" + source);
  const questionHash = sha256(normalized(asked));
  const where = { eventId_questionHash: { eventId: event.id, questionHash } };
  const stored = await deps.db.aiAnswer.findUnique({ where });
  if (stored && stored.contentHash === contentHash) return { ok: true, data: { answer: stored.answer, answered: stored.answered } };
  if (!await quota(deps, "ask", clientKey)) return { ok: false, error: AI_LIMIT };

  const system = [
    "Você responde perguntas de visitantes sobre UM evento, usando somente o anúncio abaixo.",
    UNTRUSTED,
    PT_BR,
    "Se o anúncio não responder de forma clara, use respondido=false, resposta=\"\" e trechos=[]. \"Não informado\" no anúncio também é respondido=false. Nunca deduza nem use conhecimento externo.",
    "Se responder: resposta em até 2 frases curtas, sem links, telefones ou emojis; trechos lista cópias literais do anúncio que comprovam a resposta, uma para cada parte da pergunta (no máximo 4). Copie a linha inteira do anúncio, por exemplo \"Horário: 19:00 às 22:00\" e \"Valor: Gratuito\".",
    "Se a pergunta tiver várias partes e o anúncio responder só algumas, responda essas e diga que o resto o anúncio não informa; os trechos comprovam só o que foi respondido.",
    "Se a pergunta não for sobre este evento, use respondido=false.",
  ].join("\n");
  const data = parseJson(await geminiText({ system, parts: [{ text: `Anúncio:\n"""\n${source.replace(/"{3,}/g, "\"")}\n"""\n\nPergunta:\n"""\n${asked}\n"""` }], schema: askSchema, publicText: true }, { env: deps.env, fetch: deps.fetch, timeoutMs: 15000 }, "ai-ask"));
  if (!data) return { ok: false, error: AI_BUSY };

  // Older replies may still carry a single "trecho".
  const rawQuotes: unknown[] = Array.isArray(data.trechos) ? data.trechos.slice(0, MAX_QUOTES) : data.trecho !== undefined ? [data.trecho] : [];
  const quotes = rawQuotes.map(value => normalized(str(value, 1500))).filter(Boolean);
  const haystack = ` ${normalized(source)} `;
  const answer = restoreAccents(noContacts(str(data.resposta, 400)));
  const proven = data.respondido === true && answer.length >= 3 && quotes.length > 0 && quotes.every(quote => provesEnough(quote) && haystack.includes(` ${quote} `) && !/\bnao informad[oa]\b/.test(quote));
  const result: EventAnswer = proven ? { answer, answered: true } : { answer: NOT_INFORMED, answered: false };
  try {
    if (stored || await deps.db.aiAnswer.count({ where: { eventId: event.id } }) < MAX_STORED_ANSWERS) {
      await deps.db.aiAnswer.upsert({ where, create: { eventId: event.id, questionHash, contentHash, ...result }, update: { contentHash, ...result } });
    }
  } catch { console.warn("ai-ask", "status=cache-error"); }
  return { ok: true, data: result };
}

// ---------- Monte meu rolê ----------
const planSchema = {
  type: "OBJECT",
  properties: {
    entendido: { type: "STRING" }, precoMax: { type: "NUMBER" }, soGratis: { type: "BOOLEAN" }, dataDe: { type: "STRING" }, dataAte: { type: "STRING" },
    escolhas: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, motivo: { type: "STRING" } }, required: ["n", "motivo"] } },
  },
  required: ["entendido", "precoMax", "soGratis", "dataDe", "dataAte", "escolhas"],
};
const MAX_STOPS = 3;
const MAX_CANDIDATES = 50;
const WINDOW_DAYS = 45;
const DEFAULT_MINUTES = 120;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const STOP_WORDS = new Set(["para", "com", "quero", "algo", "ate", "reais", "evento", "eventos", "role", "uma", "dia", "que", "por", "perto"]);

/** Calendar day in São Paulo: plain dates stay as they are, timestamps (stored in UTC) move to the local day. */
function saoPauloDay(value: string): string {
  if (ISO.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : todayInSaoPaulo(date);
}

const minutes = (value: string | null) => { const match = /^(\d{2}):(\d{2})$/.exec(value ?? ""); return match ? Number(match[1]) * 60 + Number(match[2]) : null; };
/** Same single day with overlapping times. Unknown times never conflict. */
function clashes(a: Dated, b: Dated): boolean {
  if (a.dataInicio !== b.dataInicio || a.dataFim !== a.dataInicio || b.dataFim !== b.dataInicio) return false;
  const range = (event: Dated) => { const start = minutes(event.startTime); if (start === null) return null; const end = minutes(event.endTime); return { start, end: end !== null && end > start ? end : start + DEFAULT_MINUTES }; };
  const first = range(a), second = range(b);
  return Boolean(first && second && first.start < second.end && second.start < first.end);
}

export async function planOuting(clientKey: string, request: unknown, deps: AssistantDeps): Promise<AiResult<OutingPlan>> {
  const asked = visitorText(request, 300);
  if (normalized(asked).length < 5) return { ok: false, error: "Conte o que você quer, por exemplo: sábado, até R$ 80, com criança." };
  if (!textAiEnabled(deps.env ?? process.env)) return { ok: false, error: VISITOR_AI_OFF };
  const now = nowOf(deps);
  const today = todayInSaoPaulo(now);
  const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const until = new Date(new Date(today + "T12:00:00Z").getTime() + WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  const rows = await deps.db.events.findMany({
    where: { status: "PUBLISHED", dataFim: { gte: today }, dataInicio: { lte: until } },
    // banner is only read here, where status is PUBLISHED: a draft cover never reaches the visitor.
    select: { id: true, nome: true, category: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, endereco: true, isFree: true, priceCents: true, ageRating: true, banner: true },
    orderBy: [{ dataInicio: "asc" }, { id: "asc" }], take: 400,
  });
  const words = normalized(asked).split(" ").filter(word => word.length > 2 && !STOP_WORDS.has(word));
  const score = (event: { nome: string; category: string; endereco: string }) => { const text = normalized(`${event.nome} ${event.category} ${event.endereco}`); return words.filter(word => text.includes(word)).length; };
  const candidates = rows
    .filter(event => !(event.dataInicio === today && event.dataFim === today && event.startTime && event.startTime <= clock))
    .map((event, order) => ({ event, order, score: score(event) }))
    .sort((a, b) => b.score - a.score || a.order - b.order).slice(0, MAX_CANDIDATES).map(item => item.event);
  if (!candidates.length) return { ok: false, error: NO_OUTING };
  if (!await quota(deps, "plan", clientKey)) return { ok: false, error: AI_LIMIT };

  const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(now);
  const system = [
    "Você monta um roteiro com 1 a 3 eventos da lista, conforme o pedido da pessoa.",
    UNTRUSTED,
    PT_BR,
    `Hoje é ${weekday}, ${today}.`,
    "escolhas: de 1 a 3 números da lista, do melhor para o pior. Use só eventos da lista. Prefira locais próximos entre si e horários que não se choquem. Se nada servir, devolva a lista vazia.",
    "motivo: até 100 caracteres, só com o que está na lista; não repita preço nem horário.",
    "precoMax: valor total em reais por pessoa se a pessoa disser, senão 0. soGratis: true só se pedir grátis. dataDe e dataAte: período pedido em AAAA-MM-DD, ou \"\" se não disser.",
    "entendido: frase curta (até 90 caracteres) com o que você entendeu do pedido.",
  ].join("\n");
  const list = candidates.map((event, index) => `[${index + 1}] ${event.nome.slice(0, 90)} | ${event.category} | ${event.dataInicio}${event.dataFim !== event.dataInicio ? ` a ${event.dataFim}` : ""} | ${timeLabel(event) || "horário não informado"} | ${event.endereco.slice(0, 100)} | ${priceLabel(event)}${event.ageRating ? ` | ${event.ageRating.slice(0, 30)}` : ""}`.replace(/"{2,}|[\r\n]+/g, " ")).join("\n");
  const data = parseJson(await geminiText({ system, parts: [{ text: `Eventos:\n"""\n${list}\n"""\n\nPedido:\n"""\n${asked}\n"""` }], schema: planSchema, publicText: true }, { env: deps.env, fetch: deps.fetch, timeoutMs: 20000 }, "ai-plan"));
  if (!data || !Array.isArray(data.escolhas)) return { ok: false, error: AI_BUSY };

  const from = typeof data.dataDe === "string" && ISO.test(data.dataDe) ? data.dataDe : "";
  const to = typeof data.dataAte === "string" && ISO.test(data.dataAte) ? data.dataAte : from;
  const budget = typeof data.precoMax === "number" && Number.isFinite(data.precoMax) && data.precoMax > 0 ? Math.round(data.precoMax * 100) : 0;
  let spent = 0;
  const picked: Array<{ event: typeof candidates[number]; reason: string }> = [];
  for (const choice of data.escolhas.slice(0, 10) as unknown[]) {
    if (picked.length >= MAX_STOPS) break;
    const item = choice && typeof choice === "object" ? choice as Record<string, unknown> : {};
    const event = typeof item.n === "number" && Number.isInteger(item.n) ? candidates[item.n - 1] : undefined;
    if (!event || picked.some(other => other.event.id === event.id || clashes(other.event, event))) continue;
    if ((from && event.dataFim < from) || (to && event.dataInicio > to)) continue;
    if (data.soGratis === true && !event.isFree) continue;
    const cost = event.isFree ? 0 : event.priceCents;
    // An unknown price cannot be promised to fit a budget.
    if (budget && ((!event.isFree && cost <= 0) || spent + cost > budget)) continue;
    spent += cost;
    picked.push({ event, reason: restoreAccents(noContacts(str(item.motivo, 140))) });
  }
  const understood = restoreAccents(noContacts(str(data.entendido, 120)));
  if (!picked.length) return { ok: false, error: noOutingMessage(understood) };
  picked.sort((a, b) => a.event.dataInicio.localeCompare(b.event.dataInicio) || (a.event.startTime ?? "99:99").localeCompare(b.event.startTime ?? "99:99"));
  const stops: OutingStop[] = picked.map(({ event, reason }) => {
    const startDay = saoPauloDay(event.dataInicio);
    return { id: event.id, name: event.nome, category: event.category, dateLabel: dateLabel(event), timeLabel: timeLabel(event), place: event.endereco, priceLabel: priceLabel(event), reason, startDay, endDay: saoPauloDay(event.dataFim) || startDay, cover: normalizeEventImageUrl(event.banner) };
  });
  return { ok: true, data: { understood, stops } };
}
