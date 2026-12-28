import type { WriteTool } from "./actions";

/**
 * What the admin really said. The model reads event text written by users, so it cannot be the only one to say
 * that there was an order: a proposal needs the verb, and a correction needs the reason, in the admin's own words.
 */
const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const VERBS: Record<WriteTool, string> = {
  propose_approve: "aprov(?:a|ar|e|em|o)|public(?:a|ar|o)|publique|valid(?:a|ar|e)|liber(?:a|ar|e)",
  propose_request_changes: "recus\\w*|rejeit\\w*|reprov\\w*|devolv\\w*|corr(?:ecao|ecoes|igir|ige|ija)|ajust(?:ar|e|es)|arrum(?:ar|e)",
};
/** "não aprova esse": up to two words between the "não" and the verb. */
const patterns = Object.fromEntries(Object.entries(VERBS).map(([tool, verbs]) => [tool, {
  denied: new RegExp(`\\bnao (?:\\w+ ){0,2}?(?:${verbs})\\b`, "g"), order: new RegExp(`\\b(?:${verbs})\\b`),
}])) as Record<WriteTool, { denied: RegExp; order: RegExp }>;

/** `lines`: this message and the admin's last ones, so that "o de Campinas" still answers "qual deles?". */
export function wasOrdered(tool: WriteTool, lines: string[]): boolean {
  const { denied, order } = patterns[tool];
  return lines.some(line => order.test(fold(line).replace(/[^a-z0-9]+/g, " ").replace(denied, " ")));
}

const wordsOf = (value: string) => Array.from(value.matchAll(/[\p{L}\p{N}]+/gu), match => ({ word: fold(match[0]), start: match.index, end: match.index + match[0].length }));
/** The order itself is not a reason. */
const ORDER_FIRST = /^(?:recus|rejeit|reprov|devolv)/;

/**
 * The reason goes to the organizer, so the AI must not write it. Finds the words that the model picked, in the same
 * sequence, in what the admin said, and returns the admin's own text; null when they are not there.
 */
export function literalReason(picked: string, lines: string[]): string | null {
  const wanted = wordsOf(picked.normalize("NFC")).map(item => item.word);
  if (!wanted.length || ORDER_FIRST.test(wanted[0])) return null;
  for (const line of lines) {
    const text = line.normalize("NFC"), words = wordsOf(text);
    const first = words.findIndex((_, index) => wanted.every((word, offset) => words[index + offset]?.word === word));
    if (first < 0) continue;
    let { start } = words[first], { end } = words[first + wanted.length - 1];
    // Keeps what is glued to the first and last words, as in "R$" or "50%", but not the pause after them.
    while (start > 0 && /[^\s\p{L}\p{N}:,;.]/u.test(text[start - 1])) start--;
    while (end < text.length && !/\s/.test(text[end])) end++;
    return text.slice(start, end).replace(/[\s,;:.]+$/, "");
  }
  return null;
}
