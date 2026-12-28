/**
 * Function calling on the Gemini API, beside `geminiText` (one text in, one text out).
 * One call here is one model step: the caller runs the tools and calls again with the replies.
 * Same key, models, fallback and usage counters as lib/gemini/client.ts. Gemini only: this never goes to Groq.
 */
import { DEFAULT_GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_MODEL, FIRST_SHARE, MIN_FALLBACK_MS, modelName, report, type AiAttempt, type GeminiDeps, type GeminiFetch } from "./client";

export interface ToolDeclaration {
  name: string; description: string;
  /** OpenAPI subset with uppercase types, as in `GeminiRequest.schema`. Left out when the tool has no parameters. */
  parameters?: Record<string, unknown>;
}
export interface ToolCall { id?: string; name: string; args: unknown }
export interface ToolReply { id?: string; name: string; text: string }
type ModelContent = { role: "model"; parts: Array<Record<string, unknown>> };
/** A step that already happened in this turn: what the model asked and what the tools answered, in the same order. */
export interface ToolStep { model: string; content: ModelContent; replies: ToolReply[] }
export interface GeminiToolsRequest {
  system: string;
  /** Oldest first. The last one is the user's request. */
  messages: Array<{ role: "user" | "model"; text: string }>;
  tools: ToolDeclaration[];
  steps: ToolStep[];
  /** False makes the model answer with text only. */
  allowTools: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}
export interface GeminiToolsAnswer { model: string; content: ModelContent; calls: ToolCall[]; text: string }

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * The model's own content goes back untouched: Gemini 3 refuses a function call without the thought signature it came with.
 * A signature belongs to one model, so the fallback model receives the earlier steps as plain text instead.
 */
function contentsFor(model: string, request: GeminiToolsRequest): Array<Record<string, unknown>> {
  return [
    ...request.messages.map(({ role, text }) => ({ role, parts: [{ text }] })),
    ...request.steps.flatMap<Record<string, unknown>>(step => step.model === model
      ? [step.content, { role: "user", parts: step.replies.map(({ id, name, text }) => ({ functionResponse: { ...(id ? { id } : {}), name, response: { result: text } } })) }]
      : [{ role: "user", parts: step.replies.map(({ name, text }) => ({ text: `Resultado da ferramenta ${name}:\n${text}` })) }]),
  ];
}

function readAnswer(model: string, data: unknown, allowTools: boolean): GeminiToolsAnswer | null {
  const candidates = isRecord(data) && Array.isArray(data.candidates) ? data.candidates as unknown[] : [];
  const content = isRecord(candidates[0]) ? candidates[0].content : null;
  const parts = isRecord(content) && Array.isArray(content.parts) ? content.parts.filter(isRecord) : [];
  const calls: ToolCall[] = [];
  let text = "";
  for (const part of parts) {
    const call = part.functionCall;
    if (isRecord(call) && typeof call.name === "string") calls.push({ ...(typeof call.id === "string" ? { id: call.id } : {}), name: call.name, args: call.args ?? {} });
    else if (typeof part.text === "string" && part.thought !== true) text += part.text;
  }
  // A call when only text was allowed is not an answer.
  if (calls.length ? !allowTools : !text.trim()) return null;
  return { model, content: { role: "model", parts }, calls, text };
}

/** Null on any failure, like `geminiText`. Logs only status codes, never content or the key. */
export async function geminiTools(request: GeminiToolsRequest, deps: GeminiDeps = {}, logTag = "gemini-tools"): Promise<GeminiToolsAnswer | null> {
  const attempts: AiAttempt[] = [];
  const answer = await run(request, deps, logTag, attempts);
  await report(logTag, attempts);
  deps.onAttempts?.(attempts);
  return answer;
}

async function run(request: GeminiToolsRequest, deps: GeminiDeps, logTag: string, attempts: AiAttempt[]): Promise<GeminiToolsAnswer | null> {
  const env = deps.env ?? process.env;
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const fast = modelName(env.GEMINI_MODEL, DEFAULT_GEMINI_MODEL);
  const last = request.steps[request.steps.length - 1]?.model;
  // The model that answered the previous step goes first: it keeps its own context and is known to be up.
  const models = Array.from(new Set([...(last ? [last] : []), fast, modelName(env.GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL)]));
  const doFetch = deps.fetch ?? (fetch as unknown as GeminiFetch);
  const budget = Math.max(1, deps.timeoutMs ?? 12000);
  const deadline = Date.now() + budget;

  for (let index = 0; index < models.length; index++) {
    const model = models[index];
    const remaining = deadline - Date.now();
    if (index > 0 && remaining < MIN_FALLBACK_MS) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1, index === models.length - 1 ? remaining : Math.round(budget * FIRST_SHARE)));
    const note = (outcome: string) => {
      attempts.push({ provider: model === fast ? "gemini-fast" : "gemini", outcome });
      if (outcome !== "ok") console.warn(logTag, `status=${outcome} model=${index}`);
    };
    try {
      const response = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: request.system }] },
          contents: contentsFor(model, request),
          tools: [{ functionDeclarations: request.tools }],
          toolConfig: { functionCallingConfig: { mode: request.allowTools ? "AUTO" : "NONE" } },
          generationConfig: { temperature: request.temperature ?? 0, ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}) },
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        note(String(response.status ?? "unknown"));
        // The request itself was rejected: the other model would reject it too.
        if (response.status !== undefined && response.status !== 429 && response.status < 500) break;
        continue;
      }
      const answer = readAnswer(model, await response.json(), request.allowTools);
      note(answer ? "ok" : "empty");
      if (answer) return answer;
    } catch {
      note(controller.signal.aborted ? "timeout" : "failed");
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}
