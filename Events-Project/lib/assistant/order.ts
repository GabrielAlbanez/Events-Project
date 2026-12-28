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

/** What tells an event from another with the same name: city, day, weekday and time in `details`. */
export interface Twin { id: string; details: string; organizer: string }

const plain = (value: string) => fold(value).replace(/(\d)h(?![a-z])/g, "$1 ").replace(/[^a-z0-9]+/g, " ").replace(/\b0+(?=\d)/g, "").trim();
const ORDER_WORDS = new RegExp(`\\b(?:${Object.values(VERBS).join("|")})\\b`, "g");
const JOINERS = new Set(["das", "dos", "com", "para", "por", "que", "nao", "uma"]);
const POSITIONS: Record<string, number> = { primeir: 0, segund: 1, terceir: 2, quart: 3, quint: 4, ultim: -1 };
/** "o primeiro", "o segundo da fila", but not "o primeiro lote". "Segunda", "quarta" and "quinta" are days of the week. */
const POSITION = /\b(?:o|a|do|da|ao) (?:(primeir|terceir|ultim)[oa]|(segund|quart|quint)o)(?=\s*(?:$|[^\w\s]|\b(?:evento|d[aeo]s?|deles|delas|porque|pois|por|que)\b))/;

/**
 * True when the admin's own words point at `id` among events with the same name: a detail that fits it better than the
 * others ("o de Santos", "o do dia 12") or its place in a list. The newest line that says something decides.
 */
export function wasChosen(id: string, name: string, twins: Twin[], lists: string[][], lines: string[]): boolean {
  const nameWords = new Set(plain(name).split(" "));
  const facts = twins.map(twin => {
    const organizer = plain(twin.organizer);
    return {
      id: twin.id, words: new Set(plain(twin.details).split(" ").filter(word => !nameWords.has(word) && !JOINERS.has(word) && (/[1-9]/.test(word) || word.length > 2))),
      organizer: organizer.split(" ").some(word => word.length > 2 && !nameWords.has(word)) ? organizer : null,
    };
  });
  for (const line of lines) {
    const place = POSITION.exec(fold(line));
    if (place) {
      const at = POSITIONS[place[1] ?? place[2]];
      return lists.some(list => list.at(at) === id || list.filter(item => twins.some(twin => twin.id === item)).at(at) === id);
    }
    const said = plain(line).replace(ORDER_WORDS, " ").replace(/ +/g, " ").trim(), words = new Set(said.split(" "));
    const scores = facts.map(fact => ({ id: fact.id, score: Array.from(fact.words).filter(word => words.has(word)).length + (fact.organizer && ` ${said} `.includes(` ${fact.organizer} `) ? 1 : 0) }));
    const best = Math.max(...scores.map(item => item.score)), first = scores.filter(item => item.score === best);
    if (!first.some(item => item.id === id)) return false;
    if (first.length === 1) return true;
  }
  return false;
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
