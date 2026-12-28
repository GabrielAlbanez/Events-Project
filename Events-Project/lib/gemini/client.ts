/**
 * Minimal client for Google's Gemini API (free tier), turned on by GEMINI_API_KEY.
 * Returns the model's text, or null on any failure (no key, quota, timeout, malformed answer),
 * so every caller has a non-AI fallback. Logs only status codes, never content or the key.
 *
 * Tries a fast model first and, when it is overloaded, rate-limited or too slow, one fallback
 * model within the same time budget. Bad requests (4xx other than 429) are not retried on Gemini,
 * except 404 (model retired or closed to this key) in Google Search requests.
 * Requests marked `publicText` (text only) may then go to Groq, when GROQ_API_KEY is set;
 * with `prefer: "groq"` Groq goes first and Gemini is the backup.
 */
import { groqRequest, groqText } from "./groq";

export type GeminiFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;
export interface GeminiDeps {
  env?: Record<string, string | undefined>; fetch?: GeminiFetch; timeoutMs?: number;
  /** Receives the outcome of each attempt, so a caller can tell a quota problem from an outage. */
  onAttempts?: (attempts: AiAttempt[]) => void;
}
export interface GeminiRequest {
  system: string;
  parts: Array<Record<string, unknown>>;
  /** JSON schema for structured output. Not combinable with googleSearch. */
  schema?: Record<string, unknown>;
  googleSearch?: boolean;
  temperature?: number;
  /** Opt-in to the Groq backup. Only for published event text and visitor questions, never drafts, triage or images. */
  publicText?: boolean;
  /** Groq first, Gemini as the backup. Only has effect with `publicText`. */
  prefer?: "groq";
  maxOutputTokens?: number;
}

export type AiProvider = "gemini-fast" | "gemini" | "groq";
/** `outcome` is "ok", "timeout", "failed", "empty" or an HTTP status. Never content. */
export interface AiAttempt { provider: AiProvider; outcome: string }
export type AiUsageSink = (tag: string, attempts: AiAttempt[]) => Promise<void>;

let usageSink: AiUsageSink | null = null;
/** Registered by lib/ai/registerUsage.ts in the app; stays null in offline tests. */
export function setAiUsageSink(sink: AiUsageSink | null): void { usageSink = sink; }

/** Fast, no "thinking" by default: answers in a few seconds on the free tier. */
export const DEFAULT_GEMINI_MODEL = "gemini-flash-lite-latest";
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-flash-latest";
/** Share of the budget the first model gets, so a hung call still leaves time for the fallback. */
export const FIRST_SHARE = 0.55;
/** With the Groq backup the budget is split in three. */
const SHARES_WITH_GROQ = [0.4, 0.3];
export const MIN_FALLBACK_MS = 2500;
const SINK_TIMEOUT_MS = 800;

type Env = Record<string, string | undefined>;
export function geminiEnabled(env: Env = process.env): boolean {
  return Boolean(env.GEMINI_API_KEY?.trim());
}
/** Off by default: without billing Google answers 429 to searches (and 404 to the 2.5 models on new keys). */
export function geminiSearchEnabled(env: Env = process.env): boolean {
  return geminiEnabled(env) && env.GEMINI_SEARCH_ENABLED?.trim() === "true";
}
export function groqEnabled(env: Env = process.env): boolean {
  return Boolean(env.GROQ_API_KEY?.trim());
}
/** For features whose requests are all `publicText`. */
export function textAiEnabled(env: Env = process.env): boolean {
  return geminiEnabled(env) || groqEnabled(env);
}

export const modelName = (value: string | undefined, fallback: string) => (value?.trim() || fallback).replace(/[^\w.-]/g, "");

export async function report(tag: string, attempts: AiAttempt[]): Promise<void> {
  if (!usageSink || !attempts.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([usageSink(tag, attempts), new Promise<void>(resolve => { timer = setTimeout(resolve, SINK_TIMEOUT_MS); })]);
  } catch { console.warn("ai-usage", "status=error"); }
  finally { clearTimeout(timer); }
}

export async function geminiText(request: GeminiRequest, deps: GeminiDeps = {}, logTag = "gemini"): Promise<string | null> {
  const attempts: AiAttempt[] = [];
  const text = await run(request, deps, logTag, attempts);
  await report(logTag, attempts);
  deps.onAttempts?.(attempts);
  return text;
}

async function run(request: GeminiRequest, deps: GeminiDeps, logTag: string, attempts: AiAttempt[]): Promise<string | null> {
  const env = deps.env ?? process.env;
  const key = env.GEMINI_API_KEY?.trim();
  const textOnly = request.parts.every(part => typeof part.text === "string" && Object.keys(part).length === 1);
  const groqKey = request.publicText && textOnly && !request.googleSearch ? env.GROQ_API_KEY?.trim() : undefined;
  if (!key && !groqKey) return null;
  const fast = modelName(env.GEMINI_MODEL, DEFAULT_GEMINI_MODEL);
  const models = !key ? [] : Array.from(new Set(request.googleSearch && env.GEMINI_SEARCH_MODEL?.trim()
    ? [modelName(env.GEMINI_SEARCH_MODEL, fast), fast]
    : [fast, modelName(env.GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL)]));
  const doFetch = deps.fetch ?? (fetch as unknown as GeminiFetch);
  const budget = Math.max(1, deps.timeoutMs ?? 12000);
  const deadline = Date.now() + budget;

  /** Text on success, "stop" when the provider rejected the request itself, null when worth trying another. */
  const attempt = async (provider: AiProvider, label: string, ms: number, call: { url: string; headers: Record<string, string>; body: string }, read: (data: unknown) => string): Promise<{ text: string } | "stop" | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, ms));
    const note = (outcome: string) => { attempts.push({ provider, outcome }); if (outcome !== "ok") console.warn(logTag, `status=${outcome} model=${label}`); };
    try {
      const response = await doFetch(call.url, { method: "POST", headers: call.headers, body: call.body, signal: controller.signal });
      if (!response.ok) {
        note(String(response.status ?? "unknown"));
        return response.status === undefined || response.status === 429 || response.status >= 500 || (request.googleSearch && response.status === 404) ? null : "stop";
      }
      const text = read(await response.json());
      if (text.trim()) { note("ok"); return { text }; }
      note("empty");
    } catch {
      note(controller.signal.aborted ? "timeout" : "failed");
    } finally {
      clearTimeout(timer);
    }
    return null;
  };

  const geminiBody = JSON.stringify({
    system_instruction: { parts: [{ text: request.system }] },
    contents: [{ role: "user", parts: request.parts }],
    ...(request.googleSearch ? { tools: [{ google_search: {} }] } : {}),
    generationConfig: {
      temperature: request.temperature ?? 0,
      ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}),
      ...(request.schema && !request.googleSearch ? { responseMimeType: "application/json", responseSchema: request.schema } : {}),
    },
  });
  const askGroq = (ms: number) => attempt("groq", "groq", ms, groqRequest({
    system: request.system, text: request.parts.map(part => String(part.text)).join("\n"), schema: request.schema, temperature: request.temperature, model: env.GROQ_MODEL, maxOutputTokens: request.maxOutputTokens,
  }, groqKey!), groqText);
  const groqFirst = Boolean(groqKey) && request.prefer === "groq";
  const groqLast = Boolean(groqKey) && !groqFirst;
  if (groqFirst) {
    const result = await askGroq(models.length ? Math.round(budget * FIRST_SHARE) : budget);
    if (result && result !== "stop") return result.text;
  }
  for (let index = 0; index < models.length; index++) {
    const last = index === models.length - 1;
    const remaining = deadline - Date.now();
    if (index > 0 && remaining < MIN_FALLBACK_MS) break;
    const share = groqLast ? SHARES_WITH_GROQ[index] : FIRST_SHARE;
    const ms = last && !groqLast ? remaining : Math.min(remaining, Math.round(budget * share));
    const result = await attempt(index === 0 ? "gemini-fast" : "gemini", String(index), ms, {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${models[index]}:generateContent`,
      headers: { "Content-Type": "application/json", "x-goog-api-key": key! },
      body: geminiBody,
    }, data => ((data as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> } | null)?.candidates?.[0]?.content?.parts ?? []).map(part => typeof part?.text === "string" ? part.text : "").join(""));
    if (result === "stop") break;
    if (result) return result.text;
  }

  const remaining = deadline - Date.now();
  if (!groqLast || (models.length && remaining < Math.min(MIN_FALLBACK_MS, budget * 0.2))) return null;
  const result = await askGroq(remaining);
  return result && result !== "stop" ? result.text : null;
}
