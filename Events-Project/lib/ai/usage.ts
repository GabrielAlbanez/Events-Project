import { geminiEnabled, groqEnabled, type AiAttempt, type AiUsageSink } from "../gemini/client";
import { AI_LIMITS, AI_QUOTA_PREFIX, windowStart, type AiFeature } from "./quota";
import type { AiUsageCount, AiUsageReport } from "../../types/ai";

/** Daily counters of AI calls (model AiUsage): feature, provider and status only. */
export interface AiUsageRow { day: string; feature: string; provider: string; outcome: string; count: number }
export interface AiUsageDb {
  aiUsage: {
    upsert(args: { where: { day_feature_provider_outcome: Omit<AiUsageRow, "count"> }; create: AiUsageRow; update: { count: { increment: number } } }): PromiseLike<unknown>;
    findMany(args: { where: { day: { gte: string } } }): PromiseLike<AiUsageRow[]>;
  };
}
interface ReportDb extends AiUsageDb {
  verificationToken: { count(args: { where: { identifier: string } }): PromiseLike<number> };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Log tag of each call → feature shown to the admin. */
const FEATURES: Array<{ id: string; tag: string; label: string; quota?: AiFeature }> = [
  { id: "ask", tag: "ai-ask", label: "Pergunte sobre o evento", quota: "ask" },
  // "Achar meu rolê" now asks through the search ("ai-search", quota "search"); this row keeps the older days.
  { id: "plan", tag: "ai-plan", label: "Achar meu rolê (até dez/2026; agora em Buscar com IA)", quota: "plan" },
  { id: "search", tag: "ai-search", label: "Buscar com IA", quota: "search" },
  { id: "search-local", tag: "", label: "Buscar com IA: entendida sem IA" },
  { id: "search-cache", tag: "", label: "Buscar com IA: resposta reaproveitada" },
  { id: "search-fallback", tag: "", label: "Buscar com IA: busca aproximada (IA fora do ar)" },
  { id: "search-limited", tag: "", label: "Buscar com IA: busca aproximada (limite da IA)" },
  { id: "search-blocked", tag: "", label: "Buscar com IA: barrada antes da IA" },
  { id: "summary", tag: "ai-summary", label: "Resumo rápido", quota: "summary" },
  { id: "draft", tag: "ai-draft", label: "Escrever com IA", quota: "draft" },
  { id: "promo", tag: "ai-promo", label: "Divulgação pronta", quota: "promo" },
  { id: "tips", tag: "ai-tips", label: "Dicas antes de enviar", quota: "tips" },
  { id: "translate", tag: "ai-translate", label: "Tradução de eventos", quota: "translate" },
  { id: "advice", tag: "ai-advice", label: "Dicas de resultados", quota: "advice" },
  { id: "triage", tag: "event-triage-ai", label: "Triagem de eventos" },
  { id: "review", tag: "event-review-ai", label: "Validar com IA (admin)", quota: "review" },
  { id: "assistant", tag: "assistant", label: "Mira (assistente do admin)", quota: "assistant" },
  { id: "import-search", tag: "ai-events-search", label: "Importar eventos: pesquisa" },
  { id: "import-text", tag: "ai-events-enrich", label: "Importar eventos: descrição" },
];

const isBackup = (provider: string) => provider === "groq";
/** Rows of searches answered without calling any AI provider. */
const NO_AI = "eventmap";

export type SearchOrigin = "local" | "cache" | "fallback" | "limited" | "blocked" | "ai";
/** Counts one search answered without spending AI (AI calls are already counted by the AI client). Never throws. */
export async function countSearchOrigin(db: unknown, origin: SearchOrigin, now: Date = new Date()): Promise<void> {
  const store = (db as Partial<AiUsageDb> | null)?.aiUsage;
  if (origin === "ai" || !store) return;
  const key = { day: dayOf(now.getTime()), feature: "search-" + origin, provider: NO_AI, outcome: "ok" };
  await Promise.resolve(store.upsert({ where: { day_feature_provider_outcome: key }, create: { ...key, count: 1 }, update: { count: { increment: 1 } } })).catch(() => undefined);
}

/**
 * One row per call, not per attempt: the provider that answered, or the last one tried.
 * Failed calls keep the last status.
 */
export function aiUsageStore(db: AiUsageDb, now: () => Date = () => new Date()): AiUsageSink {
  return async (tag: string, attempts: AiAttempt[]) => {
    const feature = tag ? FEATURES.find(item => item.tag === tag)?.id : undefined;
    const final = attempts[attempts.length - 1];
    if (!feature || !final) return;
    const key = { day: dayOf(now().getTime()), feature, provider: final.provider, outcome: final.outcome.slice(0, 20) };
    await db.aiUsage.upsert({ where: { day_feature_provider_outcome: key }, create: { ...key, count: 1 }, update: { count: { increment: 1 } } });
  };
}

function total(rows: AiUsageRow[]): AiUsageCount {
  const sum = (list: AiUsageRow[]) => list.reduce((value, row) => value + row.count, 0);
  const ok = rows.filter(row => row.outcome === "ok");
  return { requests: sum(rows), ok: sum(ok), failed: sum(rows) - sum(ok), backup: sum(ok.filter(row => isBackup(row.provider))) };
}

export async function aiUsageReport(db: ReportDb, now: Date = new Date(), env: Record<string, string | undefined> = process.env): Promise<AiUsageReport> {
  const days = Array.from({ length: 7 }, (_, index) => dayOf(now.getTime() - (6 - index) * DAY_MS));
  const rows = await db.aiUsage.findMany({ where: { day: { gte: days[0] } } });
  const features = await Promise.all(FEATURES.map(async item => {
    const mine = rows.filter(row => row.feature === item.id);
    const limits = item.quota ? AI_LIMITS[item.quota] : null;
    const used = limits ? await db.verificationToken.count({ where: { identifier: `${AI_QUOTA_PREFIX}${item.quota}:g:${windowStart(now, limits.globalWindowMs)}` } }) : 0;
    return { id: item.id, label: item.label, today: total(mine.filter(row => row.day === days[6])), week: total(mine), limit: limits ? { used, max: limits.global } : null };
  }));
  return {
    providers: { gemini: geminiEnabled(env), groq: groqEnabled(env) },
    features,
    // Daily totals are real AI calls only.
    days: days.map(day => ({ day, ...total(rows.filter(row => row.day === day && row.provider !== NO_AI)) })),
  };
}
