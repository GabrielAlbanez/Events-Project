/**
 * Groq (free tier) request, used only for text requests marked `publicText`: a backup, or the first choice with `prefer: "groq"`.
 * Gemini-style schemas are converted to the strict JSON Schema Groq expects.
 */
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

type Schema = Record<string, unknown>;

export function toStrictSchema(schema: Schema): Schema {
  const out: Schema = { ...schema };
  if (typeof schema.type === "string") out.type = schema.type.toLowerCase();
  if (schema.properties && typeof schema.properties === "object") {
    const properties: Schema = {};
    for (const [key, value] of Object.entries(schema.properties as Record<string, Schema>)) properties[key] = toStrictSchema(value);
    out.properties = properties;
    out.required = Object.keys(properties);
    out.additionalProperties = false;
  }
  if (schema.items && typeof schema.items === "object") out.items = toStrictSchema(schema.items as Schema);
  return out;
}

export interface GroqInput { system: string; text: string; schema?: Schema; temperature?: number; model?: string; maxOutputTokens?: number }

export function groqRequest(input: GroqInput, key: string): { url: string; headers: Record<string, string>; body: string } {
  return {
    url: "https://api.groq.com/openai/v1/chat/completions",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model: (input.model?.trim() || DEFAULT_GROQ_MODEL).replace(/[^\w./-]/g, ""),
      messages: [{ role: "system", content: input.system }, { role: "user", content: input.text }],
      temperature: input.temperature ?? 0,
      reasoning_effort: "low",
      ...(input.maxOutputTokens ? { max_completion_tokens: input.maxOutputTokens } : {}),
      ...(input.schema ? { response_format: { type: "json_schema", json_schema: { name: "resposta", strict: true, schema: toStrictSchema(input.schema) } } } : {}),
    }),
  };
}

export function groqText(data: unknown): string {
  const content = (data as { choices?: Array<{ message?: { content?: unknown } }> } | null)?.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}
