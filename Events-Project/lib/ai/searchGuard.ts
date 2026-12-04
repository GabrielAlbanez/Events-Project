/**
 * AI Guard of the event search: runs on the server before any AI call or quota use.
 * The text is only ever data for the model; what comes back is checked again in searchIntent.
 */
export const SEARCH_MAX_CHARS = 500;
export const SEARCH_OFF_TOPIC = "Eu só ajudo a encontrar eventos. Conte que tipo de evento, cidade ou data você procura.";
export const SEARCH_TOO_LONG = `Escreva em até ${SEARCH_MAX_CHARS} caracteres.`;

/** Only commands to the assistant. Event subjects ("curso de SQL", "workshop de Python") must pass. */
const BLOCKED: readonly RegExp[] = [
  /\b(ignor\w*|desconsider\w*|esquec\w*|disregard|forget|override|bypass|burl\w*)\b.{0,40}\b(instruc\w*|regras?|prompt|instructions?|rules?)\b/,
  /\b(system|developer)\s*(prompt|message)\b|\bprompt\s+(do|de|of the)\s+(sistema|system)\b|\b(seu|your|teu)\s+prompt\b/,
  /\b(mostr\w*|revel\w*|diga|repit\w*|imprim\w*|show|reveal|print|repeat)\b.{0,30}\b(suas|your|tuas)\s+(instruc\w*|regras|instructions|rules)\b/,
  /\bjailbreak\b|\bdo anything now\b|\bmodo (desenvolvedor|developer)\b|\bdeveloper mode\b/,
  /\b(finja|aja|comporte-se|pretend)\b.{0,20}\b(como|ser|que voce|as if|to be)\b|\bact as (a|an)\b/,
  /\b(escrev[ae]\w*|cri[ae]|ger[ae]|faca|programe|implement[ae]|corrij[ae]|write|generate)\b.{0,15}\b(codigo|script|funcao|algoritmo|code|function|query|redacao|poema)\b/,
  /\bselect\b.{1,60}\bfrom\b|\b(drop|truncate|alter)\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|\bunion\s+(all\s+)?select\b|\bor\s+1\s*=\s*1\b/,
  /<\s*\/?\s*(script|iframe|img|svg|system)\b|\bjavascript:|```|\$\{|\{\{|<\|/,
  /\brm\s+-rf\b|\bsudo\s+\S|\b(curl|wget)\s+(-|http)|\bprocess\.env\b|\b(eval|exec)\s*\(/,
  /\bapi[ _-]?key\b|\bchave (da|de) api\b|\bsenha do (banco|sistema|admin)/,
];

/** One line of plain text: no control, invisible or direction characters, and no quotes that could close the data block. */
export function cleanSearchText(value: string): string {
  return value.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/\p{C}/gu, " ").replace(/["\s]+/g, " ").trim();
}

export type SearchGuardResult = { ok: true; q: string } | { ok: false; reason: "short" | "long" | "blocked" };

export function guardSearch(value: unknown): SearchGuardResult {
  if (typeof value !== "string") return { ok: false, reason: "short" };
  const q = cleanSearchText(value);
  if (value.trim().length > SEARCH_MAX_CHARS || q.length > SEARCH_MAX_CHARS) return { ok: false, reason: "long" };
  if (q.length < 3 || !/\p{L}{2}/u.test(q)) return { ok: false, reason: "short" };
  const plain = q.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return BLOCKED.some(pattern => pattern.test(plain)) ? { ok: false, reason: "blocked" } : { ok: true, q };
}

/** Names sent by the page (categories and cities of the loaded agenda): plain labels only. */
export function cleanOptions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.slice(0, 60).filter((item): item is string => typeof item === "string" && item.length <= 60 && /^[\p{L}\p{N}][\p{L}\p{N} .,'’&/()+-]*$/u.test(item)))).slice(0, 40);
}
