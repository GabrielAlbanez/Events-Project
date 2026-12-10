import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { geminiText, textAiEnabled, type GeminiFetch } from "../gemini/client";
import { normalizeEventImageUrl } from "../eventImageUrl";
import { consumeAiQuota, type AiFeature } from "./quota";
import { PT_BR, UNTRUSTED, noContacts, parseJson, restoreAccents, str, todayInSaoPaulo } from "./features";
import { AI_BUSY, AI_LIMIT } from "./service";
import { describeOuting, emptyOutingMessage, eventDay, hasType, mergeOutingFilters, outingRequestText, pickOutings, readOutingRequest, withLateNight, withoutDates, withoutType, type OutingFilters } from "./outingFilters";
import type { AiResult, EventAnswer, OutingPlan, OutingStop, OutingSuggestion } from "../../types/ai";

/**
 * Visitor features: questions about one published event and "Achar meu rolê".
 * The model never supplies facts: answers need a literal quote from the announcement,
 * and outings are filtered in code from database rows (the model only helps read the request).
 */
export interface AssistantDeps { db: PrismaClient; env?: Record<string, string | undefined>; now?: () => Date; fetch?: GeminiFetch }

export const VISITOR_AI_OFF = "A ajuda com IA não está disponível agora. Tente mais tarde.";
export const NOT_INFORMED = "O anúncio não informa isso. Confirme com a organização antes de ir.";
const NOT_FOUND = "Este evento não está disponível.";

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

// ---------- Achar meu rolê ----------
/** The model only turns words the code could not read into filters. It never sees the events. */
const filterSchema = {
  type: "OBJECT",
  properties: {
    tipo: { type: "STRING" }, termos: { type: "ARRAY", items: { type: "STRING" } }, dataDe: { type: "STRING" }, dataAte: { type: "STRING" },
    horaDe: { type: "STRING" }, horaAte: { type: "STRING" }, precoMax: { type: "NUMBER" }, soGratis: { type: "BOOLEAN" },
  },
  required: ["tipo", "termos", "dataDe", "dataAte", "horaDe", "horaAte", "precoMax", "soGratis"],
};
const MAX_STOPS = 3;
const MAX_SUGGESTIONS = 2;
const WINDOW_DAYS = 45;

type OutingRow = { id: string; nome: string; descricao: string; category: string; dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null; endereco: string; isFree: boolean; priceCents: number; banner: string | null };

/** Buttons for an empty result. Each one is a request the code reads back into filters that do find events. */
function emptySuggestions(filters: OutingFilters, rows: OutingRow[], now: Date): OutingSuggestion[] {
  const options: Array<{ label: string; filters: OutingFilters }> = [];
  if (filters.dates || filters.timeFrom || filters.timeTo) options.push({ label: "Ver próximas datas", filters: withoutDates(filters) });
  if (hasType(filters) && (!filters.dates || filters.dates.text)) options.push({ label: "Ver tudo neste período", filters: withoutType(filters) });
  const suggestions: OutingSuggestion[] = [];
  for (const option of options) {
    const text = outingRequestText(option.filters);
    if (!text) continue;
    // A type read by the model ("teatro") is not read back by the code: keep it as the model would read it again.
    const again = { ...readOutingRequest(text, now).filters, terms: option.filters.terms, typeLabel: option.filters.typeLabel };
    if (pickOutings(rows, withLateNight(again, now), now, 1).length) suggestions.push({ label: option.label, text });
  }
  return suggestions.slice(0, MAX_SUGGESTIONS);
}

export async function planOuting(clientKey: string, request: unknown, deps: AssistantDeps): Promise<AiResult<OutingPlan>> {
  const asked = visitorText(request, 300);
  if (normalized(asked).length < 5) return { ok: false, error: "Conte o que você quer, por exemplo: sábado, até R$ 80, com criança." };
  const now = nowOf(deps);
  const read = readOutingRequest(asked, now);
  const aiOn = textAiEnabled(deps.env ?? process.env);
  if (read.unread && !aiOn) return { ok: false, error: VISITOR_AI_OFF };
  const today = todayInSaoPaulo(now);
  const until = new Date(new Date(today + "T12:00:00Z").getTime() + WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  // A night that started yesterday (dataFim = yesterday) may still be on before 06:00: pickOutings checks the real end.
  const yesterday = new Date(new Date(today + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
  const rows: OutingRow[] = await deps.db.events.findMany({
    where: { status: "PUBLISHED", dataFim: { gte: yesterday }, dataInicio: { lte: until } },
    // banner is only read here, where status is PUBLISHED: a draft cover never reaches the visitor.
    select: { id: true, nome: true, descricao: true, category: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, endereco: true, isFree: true, priceCents: true, banner: true },
    orderBy: [{ dataInicio: "asc" }, { id: "asc" }], take: 400,
  });

  let filters = read.filters;
  if (read.unread && rows.length) {
    if (!await quota(deps, "plan", clientKey)) return { ok: false, error: AI_LIMIT };
    const weekday = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(now);
    const system = [
      "Você transforma o pedido de uma pessoa que procura eventos em filtros. Não escolha eventos.",
      UNTRUSTED,
      PT_BR,
      `Hoje é ${weekday}, ${today} (horário de São Paulo).`,
      "tipo: o tipo de evento pedido em 1 ou 2 palavras (por exemplo \"teatro\", \"stand-up\", \"feira\"), ou \"\" se não pedir um tipo. termos: até 5 palavras que costumam aparecer no nome ou na descrição de eventos desse tipo, ou [].",
      "dataDe e dataAte: período pedido em AAAA-MM-DD, ou \"\" se não disser. horaDe e horaAte: faixa de horário de início em HH:MM, ou \"\".",
      "precoMax: valor máximo em reais por evento se a pessoa disser, senão 0. soGratis: true só se pedir grátis.",
    ].join("\n");
    const data = parseJson(await geminiText({ system, parts: [{ text: `Pedido:\n"""\n${asked}\n"""` }], schema: filterSchema, publicText: true }, { env: deps.env, fetch: deps.fetch, timeoutMs: 15000 }, "ai-plan"));
    if (!data || typeof data.tipo !== "string") return { ok: false, error: AI_BUSY };
    const words = Array.isArray(data.termos) ? (data.termos as unknown[]).slice(0, 8).map(value => noContacts(str(value, 40))).filter(Boolean) : [];
    filters = mergeOutingFilters(read.filters, {
      tipo: noContacts(str(data.tipo, 40)), termos: words, dataDe: str(data.dataDe, 10), dataAte: str(data.dataAte, 10),
      horaDe: str(data.horaDe, 5), horaAte: str(data.horaAte, 5),
      precoMax: typeof data.precoMax === "number" ? data.precoMax : 0, soGratis: data.soGratis === true,
    }, now);
  }

  const understood = describeOuting(filters, now);
  const picked = pickOutings(rows, withLateNight(filters, now), now, MAX_STOPS);
  if (!picked.length) {
    console.warn("ai-plan", "status=empty");
    return { ok: true, data: { understood, stops: [], message: emptyOutingMessage(filters, now), suggestions: emptySuggestions(filters, rows, now) } };
  }
  const stops: OutingStop[] = picked.map(event => {
    const startDay = eventDay(event.dataInicio);
    return { id: event.id, name: event.nome, category: event.category, dateLabel: dateLabel(event), timeLabel: timeLabel(event), place: event.endereco, priceLabel: priceLabel(event), reason: "", startDay, endDay: eventDay(event.dataFim) || startDay, cover: normalizeEventImageUrl(event.banner) };
  });
  return { ok: true, data: { understood, stops } };
}
