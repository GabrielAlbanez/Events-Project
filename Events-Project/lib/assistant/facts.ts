import { IMPORT_MAX, REVIEW_MAX } from "./plan";

/**
 * The model writes the answer, so its numbers are checked here: each one must be in what the server gave it in this turn
 * or in what the admin said. It does not read number words, names or dates written in full: the prompt asks for those.
 */
const IDS = /"(?:id|eventId|actionId)":"[^"]*"/g;
/** "1.250" is one number, and "09" is the same as "9". */
const numbersIn = (text: string): number[] => (text.normalize("NFKC").replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1").match(/\d+/g) ?? []).map(Number);
/** "Analiso até 10 por vez": the limits that the prompt tells. */
const LIMITS = new RegExp(`\\baté (?:${IMPORT_MAX}|${REVIEW_MAX})(?!\\d)`, "gi");

/** Counting a list that the server gave is not inventing: "2 deles têm preço" fits a list of 5. */
export function hasUnknownNumber(answer: string, sources: readonly string[]): boolean {
  const known = new Set(sources.flatMap(source => numbersIn(source.replace(IDS, ""))));
  const listed = Math.max(0, ...sources.map(source => source.match(/"id":/g)?.length ?? 0));
  return numbersIn(answer.replace(LIMITS, " ")).some(value => !known.has(value) && !(value >= 1 && value <= listed));
}
