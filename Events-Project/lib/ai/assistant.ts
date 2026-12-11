import { createHash } from "node:crypto";
import type { EventStatus, Prisma, PrismaClient } from "@prisma/client";
import { geminiText, textAiEnabled, type GeminiFetch } from "../gemini/client";
import { normalizeEventImageUrl } from "../eventImageUrl";
import { consumeAiQuota, type AiFeature } from "./quota";
import { PT_BR, UNTRUSTED, noContacts, parseJson, restoreAccents, str, todayInSaoPaulo } from "./features";
import { AI_BUSY, AI_LIMIT, searchWithAi, type AiServiceDeps } from "./service";
import * as features from "./features";
import { catalogOptions, eventCity, resolveCity } from "../eventCity";
import { differenceLabel, matchesSearchTopic, nearMatches } from "./searchMatch";
import { NO_FILTERS, datesFromSearch, describeOuting, emptyOutingMessage, eventDay, pickOutings, readOutingRequest, typeLabel, withLateNight, withoutClockWords, type OutingFilters } from "./outingFilters";
import type { AiResult, EventAnswer, OutingPlan, OutingSimilar, OutingStop, SearchIntent } from "../../types/ai";

/**
 * Visitor features: questions about one published event and "Achar meu rolê".
 * The model never supplies facts: answers need a literal quote from the announcement,
 * and outings are filtered in code from database rows (the AI search only helps read the request).
 */
export interface AssistantDeps {
  db: PrismaClient; env?: Record<string, string | undefined>; now?: () => Date; fetch?: GeminiFetch;
  /** Categories and cities the AI search may pick: the route passes the same lists as the search box (loadSearchOptions). */
  searchOptions?: () => Promise<{ categories: string[]; cities: string[] }>;
}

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
const MAX_STOPS = 3;
const WINDOW_DAYS = 45;
/** Nothing read: no subject, no city. */
/** "rolê", "rolês", "rolezinho" as whole words. */
const OUTING_WORD = /(^|[^\p{L}\p{N}])(?:rol[eê]s?|rolezinhos?)(?=$|[^\p{L}\p{N}])/giu;
const NO_SEARCH: SearchIntent = { q: "", termos: [], periodo: "todos", categoria: "", cidade: "", gratis: false, preco: "", nearMe: false, understood: "" };

type OutingRow = { id: string; status: EventStatus; nome: string; descricao: string; category: string; dataInicio: string; dataFim: string; startTime: string | null; endTime: string | null; timezone: string; endereco: string; isFree: boolean; priceCents: number; banner: string | null };

function outingStop(event: OutingRow): OutingStop {
  const startDay = eventDay(event.dataInicio);
  return { id: event.id, name: event.nome, category: event.category, dateLabel: dateLabel(event), timeLabel: timeLabel(event), place: event.endereco, priceLabel: priceLabel(event), reason: "", startDay, endDay: eventDay(event.dataFim) || startDay, cover: normalizeEventImageUrl(event.banner) };
}

/**
 * Subject and city come from the AI search of the home (searchWithAi: local reading, its cache, or one AI call, with the
 * same fallback), checked with the same rules (matchesSearchTopic, city of the address). Days, times and prices are read
 * here in São Paulo time (Friday from 18:00, a night that started is shown until it ends, before 06:00 "hoje" starts
 * yesterday) and each event's price is checked. Without a result, "Parecidos" uses the search's nearMatches.
 */
export async function planOuting(clientKey: string, request: unknown, deps: AssistantDeps): Promise<AiResult<OutingPlan>> {
  const asked = visitorText(request, 300);
  if (normalized(asked).length < 5) return { ok: false, error: "Conte o que você quer, por exemplo: sábado, até R$ 80, com criança." };
  const now = nowOf(deps);
  const read = readOutingRequest(asked, now).filters;
  const today = todayInSaoPaulo(now);
  const until = new Date(new Date(today + "T12:00:00Z").getTime() + WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  // A night that started yesterday (dataFim = yesterday) may still be on before 06:00: pickOutings checks the real end.
  const yesterday = new Date(new Date(today + "T12:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
  const rows: OutingRow[] = await deps.db.events.findMany({
    where: { status: "PUBLISHED", dataFim: { gte: yesterday }, dataInicio: { lte: until } },
    // banner is only read here, where status is PUBLISHED: a draft cover never reaches the visitor.
    select: { id: true, status: true, nome: true, descricao: true, category: true, dataInicio: true, dataFim: true, startTime: true, endTime: true, timezone: true, endereco: true, isFree: true, priceCents: true, banner: true },
    orderBy: [{ dataInicio: "asc" }, { id: "asc" }], take: 400,
  });

  // Hours are read above; only the other words go to the search, so "depois das 22h" never costs an AI call.
  // Here "rolê" is the outing itself, not a party (the home search reads it as "festa").
  const searchText = withoutClockWords(asked).replace(OUTING_WORD, "$1 ").replace(/\s+/g, " ").replace(/ ([,.;!?])/g, "$1").trim();
  let intent = NO_SEARCH;
  if (rows.length && searchText.length >= 3 && /\p{L}{2}/u.test(searchText)) {
    const options = deps.searchOptions ? await deps.searchOptions() : catalogOptions(rows);
    const searchDeps: AiServiceDeps = {
      db: deps.db, env: deps.env, now: deps.now,
      ...(deps.fetch ? { ai: { searchIntent: (...args: Parameters<typeof features.searchIntent>) => features.searchIntent(args[0], args[1], args[2], { ...args[3], fetch: deps.fetch }, args[4]) } } : {}),
    };
    const searched = await searchWithAi(clientKey, searchText, options.categories, searchDeps, options.cities);
    if (!searched.ok) return { ok: false, error: searched.error };
    intent = searched.data;
  }

  // The request's own days, hours and price win (they keep cents and "próximo fim de semana"); else the search's.
  const searchCents = intent.gratis ? 0 : Math.round(Number(intent.preco) * 100) || 0;
  const free = read.free || (!read.maxCents && intent.gratis);
  const filters: OutingFilters = {
    ...NO_FILTERS,
    // Only named here: the subject is checked by matchesSearchTopic below, never by the type words of the request.
    typeLabel: intent.q || intent.categoria ? typeLabel(read) || capitalize(intent.q || intent.categoria) : "",
    dates: read.dates ?? datesFromSearch(intent.periodo, intent.dia, now),
    timeFrom: read.timeFrom, timeTo: read.timeTo,
    maxCents: free ? 0 : read.maxCents || searchCents, free,
  };
  const known = new Set(rows.map(row => eventCity(row.endereco)).filter((name): name is string => Boolean(name)));
  const cityOf = (address: string | null | undefined) => resolveCity(eventCity(address), known);
  const fits = rows.filter(row => matchesSearchTopic(row, intent) && (!intent.cidade || cityOf(row.endereco) === intent.cidade));
  const window = withLateNight(filters, now);
  const understood = describeOuting(filters, now, intent.cidade);
  const picked = pickOutings(fits, window, now, MAX_STOPS);
  if (picked.length) return { ok: true, data: { understood, stops: picked.map(outingStop) } };

  // "Parecidos": the search's own rule. The asked days and hours are a criterion only when the visitor named them, as in
  // the search; without them the date never counts, so "festa universitária" shows what the search shows (no other theme).
  const askedWhen = Boolean(read.dates || read.timeFrom || read.timeTo || intent.periodo !== "todos" || intent.dia);
  const period: OutingFilters = { ...NO_FILTERS, dates: window.dates, timeFrom: window.timeFrom, timeTo: window.timeTo };
  const asSearch: SearchIntent = { ...intent, gratis: free, preco: free || !filters.maxCents ? "" : String(filters.maxCents / 100) };
  const inPeriod = askedWhen ? (row: OutingRow) => pickOutings([row], period, now, 1).length > 0 : undefined;
  // An event that only the search's looser word test accepts ("atlética" → "Atlético") differs in nothing: left out.
  const similar: OutingSimilar[] = nearMatches(rows, asSearch, cityOf, now, MAX_STOPS + 2, inPeriod)
    .filter(item => item.differences.length > 0).slice(0, MAX_STOPS)
    .map(({ event, differences }) => ({ ...outingStop(event), differences: differences.map(item => differenceLabel(item, event)) }));
  console.warn("ai-plan", "status=empty");
  // The message names the subject with the request's own nouns when it has them ("evento universitário").
  const named = filters.typeLabel && typeLabel(read) ? { ...filters, kinds: read.kinds, terms: read.terms, typeLabel: read.typeLabel } : filters;
  return { ok: true, data: { understood, stops: [], message: emptyOutingMessage(named, now, intent.cidade), similar } };
}

const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
