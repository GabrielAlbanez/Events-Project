import type { EventTool, WriteTool } from "./actions";

/**
 * What the admin really said. The model reads event text written by users, so it cannot be the only one to say
 * that there was an order: a proposal needs the verb, and a correction needs the reason, in the admin's own words.
 */
const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const EVENT_VERBS: Record<EventTool, string> = {
  propose_approve: "aprov(?:a|ar|e|em|o)|public(?:a|ar|o)|publique|valid(?:a|ar|e)|liber(?:a|ar|e)",
  propose_request_changes: "recus\\w*|rejeit\\w*|reprov\\w*|devolv\\w*|corr(?:ecao|ecoes|igir|ige|ija)|ajust(?:ar|e|es)|arrum(?:ar|e)",
};
/** "Busque eventos em Campinas" is a search in the site. Only new events, or the sources, mean an import. */
const NEW_EVENTS = "(?:novos eventos|eventos novos|mais eventos|eventos (?:\\w+ ){0,3}?fontes)";
const FIND = "traz(?:er)?|traga|pux(?:a|ar|e)|busc(?:a|ar)|busque|procur(?:a|ar|e)|ach(?:a|ar|e)|encontr(?:a|ar|e)|peg(?:a|ar)|pegue|descobr(?:e|ir)|descubra";
const VERBS: Record<WriteTool, string> = {
  ...EVENT_VERBS,
  propose_import_events: `import(?:a|ar|e|em)|(?:${FIND}) (?:\\w+ ){0,3}?${NEW_EVENTS}`,
  propose_review_events: `avali(?:a|ar|e|em)|analis(?:a|ar|em)|analise|revis(?:a|ar|e)|valid(?:a|ar|e) (?:\\w+ ){0,4}?com (?:a )?ia|pass(?:a|ar|e) (?:\\w+ ){0,4}?na ia|triar`,
};
/** "não aprova esse": up to two words between the "não" and the verb. "Importe sem avaliar" also says no. */
const patterns = Object.fromEntries(Object.entries(VERBS).map(([tool, verbs]) => [tool, {
  denied: new RegExp(`\\b${tool in EVENT_VERBS ? "nao" : "(?:nao|sem)"} (?:\\w+ ){0,2}?(?:${verbs})\\b`, "g"), order: new RegExp(`\\b(?:${verbs})\\b`),
}])) as Record<WriteTool, { denied: RegExp; order: RegExp }>;

/** "Faça a análise" is an order. "A análise" and "em análise" alone are not: they ask for a result that already exists. */
const spoken = (line: string) => fold(line).replace(/[^a-z0-9]+/g, " ").trim()
  .replace(/\b(?:faz|faca|fazer|roda|rode|rodar) (?:\w+ ){0,2}?(?:analise|avaliacao|triagem|revisao)\b/g, "analisar")
  .replace(/\b(?:a|as|da|na|em|de|uma|cada|essa|esta|sua|ultima|nova|pela) analise\b/g, " ");

/** `lines`: this message and the admin's last ones, so that "o de Campinas" still answers "qual deles?". */
export function wasOrdered(tool: WriteTool, lines: string[]): boolean {
  const { denied, order } = patterns[tool];
  return lines.some(line => order.test(spoken(line).replace(denied, " ")));
}

/** Beside an import, "valide" is the AI review of the new events. */
export const wantsReview = (lines: string[]): boolean => wasOrdered("propose_review_events", lines) || lines.some(line => /\bvalid(?:a|ar|e)\b/.test(spoken(line)));
export const refusesReview = (line: string): boolean => new RegExp(patterns.propose_review_events.denied.source).test(spoken(line));
/** "Importe e publique tudo". */
const PUBLISH = "aprov(?:a|ar|e|em)|public(?:a|ar)|publique|liber(?:a|ar|e)";
export const wantsPublishing = (line: string): boolean => new RegExp(`\\b(?:${PUBLISH})\\b`).test(spoken(line).replace(new RegExp(`\\bnao (?:\\w+ ){0,2}?(?:${PUBLISH})\\b`, "g"), " "));
/** "Importe 30 eventos": the number that the admin said, also when it is over the limit. */
export const saidCount = (line: string): number | null => { const found = /\b(\d{1,4}) (?:\w+ ){0,2}?eventos?\b/.exec(spoken(line)); return found ? Number(found[1]) : null; };
/** "Os que faltam", "o resto", "os outros": what is left of a request, never which events. */
const LEFT = /\b(?:(?:os?|as|no|do) )?(?:que (?:ainda )?(?:falta|faltam|faltou|faltaram|sobrou|sobraram)|que (?:ficou|ficaram) (?:sem (?:analise|avaliacao|analisar|avaliar)|de fora|faltando)|faltantes?|restantes?|resto|outros|outras|demais)\b/g;
const EMPTY_TARGET = /^(?:mira|ja|agora|entao|tambem|por|favor|pra|para|mim|com|ia|na|a|o|os|as|e|eles|elas|esses?|essas?|estes?|estas?|isso|tudo|todos|todas|eventos?|voce|pode|poderia|quero|que|sim|ok|los?|las?|uma)$/;
/** "Avalie" and "já avalie": an order to review that does not say what. */
export const saysWhat = (line: string): boolean => spoken(line).replace(LEFT, " ").replace(new RegExp(`\\b(?:${VERBS.propose_review_events})\\b`, "g"), " ").split(" ").some(word => word && !EMPTY_TARGET.test(word));

/** "Avalie este": the only one in sight. */
export const pointsAt = (line: string): boolean => /\b(?:esse|este|essa|esta|isso|isto|desse|deste)\b/.test(spoken(line)) && !saysWhat(line);

const GO_ON = /\b(?:continu(?:a|ar|e)|prossig(?:a|ue)|prosseguir|prossegue|siga|segue|seguir|retom(?:a|ar|e)|termin(?:a|ar|e)|complet(?:a|ar|e)|tent(?:a|ar|e) (?:de novo|novamente|outra vez))\b/g;
const GO_ON_FILLER = /^(?:com|pedido|plano|dai|mesmo|em|frente|favor)$/;
/**
 * A sentence that only makes sense with an earlier request: "continue" (bare), "analise os que faltam" (left) or "e os
 * outros?" (others). Null when it names anything else, so the model reads it.
 */
export type GoesOn = "bare" | "left" | "others";
export function goesOn(line: string): GoesOn | null {
  const said = spoken(line), rest = said.replace(LEFT, " "), other = rest.replace(GO_ON, " ");
  const reviewing = patterns.propose_review_events.order.test(other);
  if (other.replace(new RegExp(`\\b(?:${VERBS.propose_review_events})\\b`, "g"), " ").split(" ").some(word => word && !EMPTY_TARGET.test(word) && !GO_ON_FILLER.test(word))) return null;
  if (rest !== said) return reviewing || other !== rest ? "left" : "others";
  return other !== rest ? "bare" : null;
}
/** "Sim", "pode", "quero": only an answer to a question that the server itself asked. */
export const saidYes = (line: string): boolean => /^(?:(?:sim|quero|pode|ok|claro|isso|por favor|continua|continue|continuar|pode ser|com certeza) ?)+$/.test(spoken(line));

/** What tells an event from another with the same name: city, day, weekday and time in `details`. */
export interface Twin { id: string; details: string; organizer: string }

const plain = (value: string) => fold(value).replace(/(\d)h(?![a-z])/g, "$1 ").replace(/[^a-z0-9]+/g, " ").replace(/\b0+(?=\d)/g, "").trim();
const ORDER_WORDS = new RegExp(`\\b(?:${Object.values(EVENT_VERBS).join("|")})\\b`, "g");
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
