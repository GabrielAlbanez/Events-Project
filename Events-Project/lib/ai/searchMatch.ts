import { eventInstant } from "../eventTime";
import { matchesDay, matchesPeriod } from "../discoveryPeriod";
import type { Evento } from "../../types";
import type { SearchIntent } from "../../types/ai";

/** Pure and client-safe: text matching by meaning and the nearest real events when nothing matches everything. */
const plain = (value: string) => ` ${value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Gender and plural endings are dropped from longer words, so "universitárias" also finds "universitário". */
function stem(value: string): string {
  return plain(value).trim().split(" ").map(word => word.length > 5 ? word.replace(/(as|os|es|a|o|s)$/, "") : word).join(" ");
}

/** True when the keyword or one of its related words starts a word of the text. */
export function matchesMeaning(text: string, q: string, terms: readonly string[]): boolean {
  const haystack = plain(text);
  return [q, ...terms].some(term => {
    const wanted = stem(term);
    // Short words ("dj") only match whole, so they do not find "Djavan".
    if (wanted.length < 4) return wanted.length >= 2 && haystack.includes(` ${wanted} `);
    return haystack.includes(" " + wanted) || haystack.includes(" " + plain(term).trim());
  });
}

export const eventText = (event: Pick<Evento, "nome" | "descricao" | "endereco">) => `${event.nome} ${event.descricao} ${event.endereco}`;

/** Whole words only. The keyword in any gender and number ("universitária" finds "universitários"); a related word only in number. */
function hasWord(haystack: string, term: string, anyGender: boolean): boolean {
  const word = plain(term).trim();
  if (word.length < 2) return false;
  const single = anyGender && !word.includes(" ");
  const base = single ? stem(word) : word;
  return (single ? ["", "a", "o", "s", "as", "os", "es"] : ["", "s", "es"]).some(ending => haystack.includes(` ${base}${ending} `));
}

/**
 * Subject test of "Achar meu rolê" with the filters of the main search (searchWithAi): the category it picked and the
 * keyword or its related words, as whole words, so "rap" never finds "Rapaz" and "atlética" never finds "Atlético".
 */
export function matchesSearchTopic(event: Pick<Evento, "nome" | "descricao" | "endereco" | "category">, intent: Pick<SearchIntent, "q" | "termos" | "categoria">): boolean {
  if (intent.categoria && event.category !== intent.categoria) return false;
  if (!intent.q) return true;
  const haystack = plain(eventText(event));
  return hasWord(haystack, intent.q, true) || intent.termos.some(term => hasWord(haystack, term, false));
}

export type SearchDifference = "tema" | "cidade" | "preco" | "data";
/** Fields read to compare an event with a search. */
export type NearEvent = Pick<Evento, "id" | "nome" | "descricao" | "endereco" | "category" | "status" | "isFree" | "priceCents" | "dataInicio" | "dataFim" | "startTime" | "endTime" | "timezone">;
export interface NearMatch<T extends NearEvent = Evento> { event: T; differences: SearchDifference[] }
const COST: Record<SearchDifference, number> = { data: 1, preco: 1.2, cidade: 1.6, tema: 3 };

/**
 * Real upcoming events closest to a search with no exact result, best first.
 * Each carries what differs from the request. Events that share nothing with it are left out.
 * `inDates` replaces the period of the intent with the caller's own and counts as an asked criterion: pass it only when
 * the visitor named a day or time ("Achar meu rolê" checks its São Paulo days and times there), never as a default.
 */
export function nearMatches<T extends NearEvent = Evento>(events: readonly T[], intent: SearchIntent, cityOf: (address: string | null | undefined) => string | null | undefined, now = new Date(), limit = 3, inDates?: (event: T) => boolean): NearMatch<T>[] {
  const wantsTopic = Boolean(intent.q || intent.categoria);
  const max = Number(intent.preco) || 0;
  const asked = [wantsTopic, Boolean(intent.cidade), intent.gratis || max > 0, Boolean(inDates) || intent.periodo !== "todos" || Boolean(intent.dia)].filter(Boolean).length;
  return events.flatMap((event): Array<NearMatch<T> & { cost: number; time: number }> => {
    const end = eventInstant(event.dataFim, event.endTime, event.timezone ?? undefined, "23:59");
    const start = eventInstant(event.dataInicio, event.startTime, event.timezone ?? undefined);
    if (event.status !== "PUBLISHED" || !start || !end || end < now) return [];
    const differences: SearchDifference[] = [];
    const topic = (Boolean(intent.q) && matchesMeaning(eventText(event), intent.q, intent.termos)) || (Boolean(intent.categoria) && event.category === intent.categoria);
    if (wantsTopic && !topic) differences.push("tema");
    if (intent.cidade && cityOf(event.endereco) !== intent.cidade) differences.push("cidade");
    const overPrice = intent.gratis ? !event.isFree : max > 0 && !event.isFree && (event.priceCents == null || event.priceCents <= 0 || event.priceCents > max * 100);
    if (overPrice) differences.push("preco");
    // An asked day wins over the period (which is "todos" then): outside that day reads "outra data".
    if (inDates ? !inDates(event) : intent.dia ? !matchesDay(event, intent.dia) : !matchesPeriod(event, intent.periodo, now)) differences.push("data");
    // Another subject is only worth showing when everything else fits.
    if (differences.length >= asked || (differences.includes("tema") && differences.length > 1)) return [];
    return [{ event, differences, cost: differences.reduce((total, item) => total + COST[item], 0), time: start.getTime() }];
  }).sort((a, b) => a.cost - b.cost || a.time - b.time || a.event.id.localeCompare(b.event.id)).slice(0, limit).map(({ event, differences }) => ({ event, differences }));
}

export function differenceLabel(item: SearchDifference, event: Pick<Evento, "isFree" | "priceCents">): string {
  if (item === "data") return "outra data";
  if (item === "cidade") return "outra cidade";
  if (item === "tema") return "outro tema";
  return event.priceCents ? `R$ ${(event.priceCents / 100).toFixed(2).replace(".", ",")}` : "pago";
}
