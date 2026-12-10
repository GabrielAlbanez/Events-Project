import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { geminiEnabled, textAiEnabled } from "../gemini/client";
import { imageDimensions, eventRuleFindings } from "../moderation/rules";
import { consumeAiQuota, type AiFeature } from "./quota";
import { SEARCH_OFF_TOPIC, SEARCH_TOO_LONG, cleanOptions, guardSearch } from "./searchGuard";
import { describeIntent, searchCacheText, understandSearch } from "./searchLocal";
import { countSearchOrigin, type SearchOrigin } from "./usage";
import * as features from "./features";
import type { AiResult, EventDraftSuggestion, EventSummary, EventTips, PromoCopy, SearchIntent } from "../../types/ai";

/**
 * Auth, quota and data access around the Gemini helpers. Callers (actions/routes) pass the
 * authenticated user; nothing here trusts client-provided ids or roles.
 */
export type AiActor = { id: string; role: string } | null;
export interface AiServiceDeps {
  db: PrismaClient;
  now?: () => Date;
  env?: Record<string, string | undefined>;
  readImage?: (url: string) => Promise<Buffer | null>;
  siteOrigin?: () => string;
  ai?: Partial<typeof features>;
}

export const AI_OFF = "A ajuda com IA não está disponível agora. Preencha manualmente.";
export const AI_BUSY = "A IA não respondeu agora. Tente de novo em instantes.";
export const AI_LIMIT = "Você usou a ajuda da IA muitas vezes seguidas. Tente de novo mais tarde.";
const NOT_ALLOWED = "Entre com uma conta de organizador para usar a ajuda da IA.";
// Server actions accept up to 4.45 MB (next.config.js), so the image stays under 4 MB.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const canCreateEvents = (actor: AiActor): actor is { id: string; role: string } => Boolean(actor && (actor.role === "PROMOTER" || actor.role === "ADMIN"));

function fn<K extends keyof typeof features>(deps: AiServiceDeps, name: K): typeof features[K] {
  return (deps.ai?.[name] ?? features[name]) as typeof features[K];
}
async function quota(deps: AiServiceDeps, feature: AiFeature, key: string): Promise<boolean> {
  return consumeAiQuota(deps.db as unknown as Pick<Prisma.TransactionClient, "verificationToken">, feature, key, deps.now?.() ?? new Date());
}
function enabled(deps: AiServiceDeps): boolean {
  return geminiEnabled(deps.env ?? process.env);
}
/** Features that can also run on the Groq backup. */
function textEnabled(deps: AiServiceDeps): boolean {
  return textAiEnabled(deps.env ?? process.env);
}

/** Accepts only real JPEG/PNG/WebP images up to 4 MB (checked by header bytes, not by the client's MIME). */
export async function imageFromFile(file: unknown): Promise<{ bytes: Buffer; mime: string } | null | "invalid"> {
  if (!file || typeof file !== "object" || typeof (file as Blob).arrayBuffer !== "function" || (file as Blob).size === 0) return null;
  const blob = file as Blob;
  if (blob.size > MAX_IMAGE_BYTES) return "invalid";
  const bytes = Buffer.from(await blob.arrayBuffer());
  const mime = bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : bytes.readUInt32BE(0) === 0x89504e47 ? "image/png" : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" ? "image/webp" : "";
  if (!IMAGE_MIME.has(mime) || !imageDimensions(bytes)) return "invalid";
  return { bytes, mime };
}

// ---------- 1 ----------
export async function draftEventWithAi(actor: AiActor, form: FormData, deps: AiServiceDeps): Promise<AiResult<EventDraftSuggestion>> {
  if (!canCreateEvents(actor)) return { ok: false, error: NOT_ALLOWED };
  if (!enabled(deps)) return { ok: false, error: AI_OFF };
  const text = typeof form.get("text") === "string" ? String(form.get("text")).slice(0, 4000) : "";
  const image = await imageFromFile(form.get("image"));
  if (image === "invalid") return { ok: false, error: "Use uma imagem JPG, PNG ou WebP de até 4 MB." };
  if (text.trim().length < 15 && !image) return { ok: false, error: "Cole um texto sobre o evento (pelo menos uma frase) ou envie o cartaz." };
  if (!await quota(deps, "draft", actor.id)) return { ok: false, error: AI_LIMIT };
  const draft = await fn(deps, "draftEvent")({ text, image }, deps.now?.() ?? new Date(), { env: deps.env });
  return draft ? { ok: true, data: draft } : { ok: false, error: AI_BUSY };
}

// ---------- 2 ----------
function dateLabel(event: { dataInicio: string; dataFim: string; startTime: string | null }): string {
  const format = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(value + "T12:00:00Z"));
  try {
    const base = event.dataFim && event.dataFim !== event.dataInicio ? `${format(event.dataInicio)} a ${format(event.dataFim)}` : format(event.dataInicio);
    return event.startTime ? `${base}, às ${event.startTime}` : base;
  } catch { return event.dataInicio; }
}
function priceLabel(event: { isFree: boolean; priceCents: number }): string {
  if (event.isFree) return "Gratuito";
  return event.priceCents <= 0 ? "Consulte os ingressos" : "A partir de R$ " + (event.priceCents / 100).toFixed(2).replace(".", ",");
}

export async function promoCopyWithAi(actor: AiActor, eventId: string, deps: AiServiceDeps): Promise<AiResult<PromoCopy>> {
  if (!actor || typeof eventId !== "string" || eventId.length > 100) return { ok: false, error: NOT_ALLOWED };
  if (!textEnabled(deps)) return { ok: false, error: AI_OFF };
  const event = await deps.db.events.findUnique({ where: { id: eventId }, select: { id: true, userId: true, status: true, nome: true, descricao: true, category: true, dataInicio: true, dataFim: true, startTime: true, endereco: true, isFree: true, priceCents: true } });
  if (!event || (event.userId !== actor.id && actor.role !== "ADMIN")) return { ok: false, error: "Só quem organiza o evento pode gerar a divulgação." };
  if (event.status !== "PUBLISHED") return { ok: false, error: "A divulgação fica disponível depois que o evento for publicado." };
  if (!await quota(deps, "promo", actor.id)) return { ok: false, error: AI_LIMIT };
  const origin = deps.siteOrigin?.() ?? "https://events-project-lake.vercel.app";
  const url = new URL("/eventos/" + encodeURIComponent(event.id), origin).href;
  const copy = await fn(deps, "promoCopy")({ name: event.nome, description: event.descricao, category: event.category, dateLabel: dateLabel(event), place: event.endereco, priceLabel: priceLabel(event), url }, { env: deps.env });
  return copy ? { ok: true, data: copy } : { ok: false, error: AI_BUSY };
}

// ---------- 3 ----------
const TIP_RULES = new Set(["past-date", "no-location", "short-description", "small-image", "stretched-image", "off-platform-payment", "adult-content", "high-price"]);

export async function eventTipsWithAi(actor: AiActor, form: FormData, deps: AiServiceDeps): Promise<AiResult<EventTips>> {
  if (!canCreateEvents(actor)) return { ok: false, error: NOT_ALLOWED };
  const field = (name: string, max: number) => typeof form.get(name) === "string" ? String(form.get(name)).slice(0, max) : "";
  const nome = field("nome", 160), descricao = field("descricao", 10000), category = field("category", 80);
  const lat = Number(form.get("lat")), lng = Number(form.get("lng"));
  let image = await imageFromFile(form.get("banner"));
  if (image === "invalid") image = null;
  const existingBanner = field("bannerUrl", 300);
  if (!image && existingBanner.startsWith("/uploads/") && deps.readImage) {
    const bytes = await deps.readImage(existingBanner).catch(() => null);
    if (bytes) image = { bytes, mime: existingBanner.endsWith(".png") ? "image/png" : existingBanner.endsWith(".webp") ? "image/webp" : "image/jpeg" };
  }
  const priceCents = Math.round(Number(field("price", 20).replace(",", ".")) * 100);
  const findings = eventRuleFindings({
    nome, descricao, category, dataInicio: field("dataInicio", 10), dataFim: field("dataFim", 10), endereco: field("endereco", 500),
    lat: Number.isFinite(lat) && form.get("lat") !== "" && form.get("lat") !== null ? lat : null,
    lng: Number.isFinite(lng) && form.get("lng") !== "" && form.get("lng") !== null ? lng : null,
    isFree: form.get("isFree") === "true", priceCents: Number.isFinite(priceCents) ? priceCents : 0, ticketsEnabled: form.get("ticketsEnabled") === "true", linkParaCompra: field("LinkParaCompraIngresso", 500),
  }, { now: deps.now?.() ?? new Date(), image: image ? imageDimensions(image.bytes) : null, duplicateImage: false });
  const ruleTips = findings.filter(finding => TIP_RULES.has(finding.code)).map(finding => finding.message);
  if (!enabled(deps) || descricao.trim().length < 10) return { ok: true, data: { tips: ruleTips, imageMatches: null, aiUsed: false } };
  if (!await quota(deps, "tips", actor.id)) return { ok: true, data: { tips: ruleTips, imageMatches: null, aiUsed: false } };
  const ai = await fn(deps, "eventTips")({ name: nome, description: descricao, category, image }, { env: deps.env });
  if (!ai) return { ok: true, data: { tips: ruleTips, imageMatches: null, aiUsed: false } };
  const imageTip = ai.imageMatches === false ? ["A imagem de capa parece não combinar com o evento. Use o cartaz ou uma foto do local ou das atrações."] : [];
  return { ok: true, data: { tips: [...ruleTips, ...imageTip, ...ai.tips].slice(0, 7), imageMatches: ai.imageMatches, aiUsed: true } };
}

// ---------- 4 ----------
/** Bump when the search prompt, SearchIntent or the key changes, so cached answers are asked again (s2: key keeps every alphabet). */
const SEARCH_CACHE_VERSION = "s2";
const SEARCH_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
type CachedSearch = SearchIntent | "off-topic";
type SearchCacheDb = {
  aiSearchCache?: {
    findUnique(args: { where: { key: string } }): PromiseLike<{ intent: unknown; expiresAt: Date } | null>;
    upsert(args: { where: { key: string }; create: { key: string; intent: Prisma.InputJsonValue; expiresAt: Date }; update: { intent: Prisma.InputJsonValue; expiresAt: Date } | { hits: { increment: number } } }): PromiseLike<unknown>;
    update(args: { where: { key: string }; data: { hits: { increment: number } } }): PromiseLike<unknown>;
    deleteMany(args: { where: { expiresAt: { lt: Date } } }): PromiseLike<unknown>;
  };
};
/** AI answers being computed on this server: the same request at the same moment waits for one answer. */
const searchesInFlight = new Map<string, Promise<CachedSearch | "limited" | null>>();

/** The same words with the same agenda options give the same filters (periods are relative: "fim-de-semana", not dates). */
export function searchCacheKey(query: string, categories: string[], cities: string[]): string {
  return createHash("sha256").update(JSON.stringify([SEARCH_CACHE_VERSION, searchCacheText(query), [...categories].sort(), [...cities].sort()])).digest("hex");
}
function storedSearch(value: unknown, categories: string[], cities: string[]): CachedSearch | null {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : null;
  if (!data) return null;
  const text = (item: unknown, max: number) => typeof item === "string" && item.length <= max ? item : null;
  const q = text(data.q, 60), preco = text(data.preco, 6);
  const periodo = (["todos", "hoje", "fim-de-semana", "mes"] as const).find(item => item === data.periodo);
  const categoria = text(data.categoria, 60), cidade = text(data.cidade, 60);
  if (q === null || preco === null || !/^\d{0,6}$/.test(preco) || !periodo || categoria === null || cidade === null || typeof data.gratis !== "boolean" || typeof data.nearMe !== "boolean" || !Array.isArray(data.termos)) return null;
  if ((categoria && !categories.includes(categoria)) || (cidade && !cities.includes(cidade))) return null;
  // Same checks as a fresh AI answer; the sentence is rewritten from the filters, never read from storage.
  // A stored "dia" is ignored: searchWithAi reads the day from the text again on every request.
  const keyword = features.searchKeyword(q, 60);
  const termos = keyword ? data.termos.map(item => features.searchKeyword(item, 30)).filter(item => item.length >= 2).slice(0, 6) : [];
  const intent = { q: keyword, termos, periodo, categoria, cidade, gratis: data.gratis, preco: data.gratis ? "" : preco, nearMe: data.nearMe };
  return { ...intent, understood: describeIntent(intent) };
}
async function readSearchCache(deps: AiServiceDeps, key: string, categories: string[], cities: string[]): Promise<CachedSearch | null> {
  const cache = (deps.db as unknown as SearchCacheDb).aiSearchCache;
  if (!cache) return null;
  try {
    const row = await cache.findUnique({ where: { key } });
    if (!row || row.expiresAt <= (deps.now?.() ?? new Date())) return null;
    const value = storedSearch(row.intent, categories, cities);
    if (value) void Promise.resolve(cache.update({ where: { key }, data: { hits: { increment: 1 } } })).catch(() => undefined);
    return value;
  } catch { return null; }
}
/** Requests that may carry a phone, document number or handle are never stored. */
const PERSONAL = /\d[\d\s.()-]{6,}\d|@/;
async function writeSearchCache(deps: AiServiceDeps, key: string, value: SearchIntent): Promise<void> {
  const cache = (deps.db as unknown as SearchCacheDb).aiSearchCache;
  if (!cache) return;
  const now = deps.now?.() ?? new Date();
  // Listed field by field: the asked day ("dia") is relative to the day of the request and is never stored.
  const { q, termos, periodo, categoria, cidade, gratis, preco, nearMe, understood } = value;
  const intent = { q, termos, periodo, categoria, cidade, gratis, preco, nearMe, understood } as Prisma.InputJsonValue;
  const expiresAt = new Date(now.getTime() + SEARCH_CACHE_TTL_MS);
  try {
    await cache.upsert({ where: { key }, create: { key, intent, expiresAt }, update: { intent, expiresAt } });
    if (Math.random() < 0.05) await cache.deleteMany({ where: { expiresAt: { lt: now } } });
  } catch { /* the answer is still returned; it will be asked again next time */ }
}

/**
 * Natural-language search → home filters. Steps, cheapest first; only the last one spends AI quota:
 * guard (abuse, size) → local reading (off-topic, or fully understood) → cached AI answer → AI.
 * Without AI (off, over quota or failing) the local reading is returned, so the search never stops working.
 */
export async function searchWithAi(clientKey: string, query: unknown, categories: unknown, deps: AiServiceDeps, cities: unknown = []): Promise<AiResult<SearchIntent>> {
  const guard = guardSearch(query);
  if (!guard.ok) return { ok: false, error: guard.reason === "blocked" ? SEARCH_OFF_TOPIC : guard.reason === "long" ? SEARCH_TOO_LONG : "Escreva o que você procura, por exemplo: show de samba sábado perto de mim." };
  const allowed = cleanOptions(categories), places = cleanOptions(cities);
  const now = deps.now?.() ?? new Date();
  const count = (origin: SearchOrigin) => countSearchOrigin(deps.db, origin, now);
  const local = understandSearch(guard.q, allowed, places, now);
  if (local.kind === "off-topic") { await count("blocked"); return { ok: false, error: SEARCH_OFF_TOPIC }; }
  if (local.kind === "intent") { await count("local"); return { ok: true, data: local.intent }; }
  // Without the AI the reading that keeps the asked date (a weekday followed by a city, else "este mês").
  const fallback = async (): Promise<AiResult<SearchIntent>> => { await count("fallback"); return { ok: true, data: local.fallback }; };
  // The asked day is relative to today: always the one just read from the text, never the model's or the cache's.
  const dia = local.intent.dia ?? "";
  const onDay = (value: SearchIntent): SearchIntent => {
    const intent = { q: value.q, termos: value.termos, periodo: dia ? "todos" as const : value.periodo, dia, categoria: value.categoria, cidade: value.cidade, gratis: value.gratis, preco: value.preco, nearMe: value.nearMe };
    return { ...intent, understood: describeIntent(intent) };
  };
  const answer = async (value: CachedSearch, origin: SearchOrigin): Promise<AiResult<SearchIntent>> => {
    if (origin !== "ai") await count(origin);
    return value === "off-topic" ? { ok: false, error: SEARCH_OFF_TOPIC } : { ok: true, data: onDay(value) };
  };

  const key = searchCacheKey(guard.q, allowed, places);
  const cached = await readSearchCache(deps, key, allowed, places);
  if (cached) return answer(cached, "cache");
  const running = searchesInFlight.get(key);
  if (running) { const value = await running.catch(() => null); return value && value !== "limited" ? answer(value, "cache") : fallback(); }
  if (!textEnabled(deps)) return fallback();
  // Registered before any await, so requests arriving meanwhile wait for this answer instead of asking again.
  const ask = (async (): Promise<CachedSearch | "limited" | null> => {
    if (!await quota(deps, "search", clientKey)) return "limited";
    const value = await fn(deps, "searchIntent")(guard.q, allowed, now, { env: deps.env }, places);
    // Only real searches are stored: an "off-topic" verdict could be provoked on purpose to refuse a popular search for everyone.
    if (value && value !== "off-topic" && !PERSONAL.test(guard.q)) await writeSearchCache(deps, key, value);
    return value;
  })();
  searchesInFlight.set(key, ask);
  try {
    const value = await ask;
    if (value === "limited") { console.warn("ai-search", "status=limited"); await count("limited"); return { ok: true, data: local.fallback }; }
    return value ? answer(value, "ai") : fallback();
  } catch {
    return fallback();
  } finally {
    searchesInFlight.delete(key);
  }
}

// ---------- 5 ----------
type SummaryEvent = { id: string; status: string; nome: string; descricao: string; category: string; endereco: string; isFree: boolean; ageRating: string | null; accessibilityInfo: string | null; participationInfo: string | null; aiSummary: unknown; aiSummaryHash: string | null };
/** Bump to regenerate stored summaries after a prompt change (v2: correct accents). */
const SUMMARY_VERSION = "v2";
export function summaryHash(event: Omit<SummaryEvent, "id" | "status" | "aiSummary" | "aiSummaryHash">): string {
  return createHash("sha256").update(JSON.stringify([SUMMARY_VERSION, event.nome, event.descricao, event.category, event.endereco, event.isFree, event.ageRating, event.accessibilityInfo, event.participationInfo])).digest("hex");
}
function storedSummary(value: unknown): EventSummary | null {
  const data = value && typeof value === "object" ? value as Record<string, unknown> : null;
  return data && typeof data.what === "string" && typeof data.forWho === "string" && typeof data.bring === "string" ? { what: features.restoreAccents(data.what), forWho: features.restoreAccents(data.forWho), bring: features.restoreAccents(data.bring) } : null;
}

/** Public, cached per content: Gemini runs at most once per version of the event text. */
export async function eventSummaryWithAi(eventId: string, deps: AiServiceDeps): Promise<EventSummary | null> {
  if (typeof eventId !== "string" || eventId.length > 100) return null;
  const event = await deps.db.events.findUnique({ where: { id: eventId }, select: { id: true, status: true, nome: true, descricao: true, category: true, endereco: true, isFree: true, ageRating: true, accessibilityInfo: true, participationInfo: true, aiSummary: true, aiSummaryHash: true } }) as SummaryEvent | null;
  if (!event || event.status !== "PUBLISHED") return null;
  const hash = summaryHash(event);
  const cached = storedSummary(event.aiSummary);
  if (cached && event.aiSummaryHash === hash) return cached;
  if (event.descricao.trim().length < 60 || !textEnabled(deps)) return cached;
  if (!await quota(deps, "summary", "global")) return cached;
  const summary = await fn(deps, "eventSummary")({ name: event.nome, description: event.descricao, category: event.category, place: event.endereco, isFree: event.isFree, ageRating: event.ageRating ?? "", accessibility: event.accessibilityInfo ?? "", participation: event.participationInfo ?? "" }, { env: deps.env });
  if (!summary) return cached;
  // Only stores when the text did not change meanwhile.
  await deps.db.events.updateMany({ where: { id: event.id, nome: event.nome, descricao: event.descricao }, data: { aiSummary: summary as unknown as Prisma.InputJsonValue, aiSummaryHash: hash } }).catch(() => undefined);
  return summary;
}
