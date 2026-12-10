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

export type SearchDifference = "tema" | "cidade" | "preco" | "data";
export interface NearMatch { event: Evento; differences: SearchDifference[] }
const COST: Record<SearchDifference, number> = { data: 1, preco: 1.2, cidade: 1.6, tema: 3 };

/**
 * Real upcoming events closest to a search with no exact result, best first.
 * Each carries what differs from the request. Events that share nothing with it are left out.
 */
export function nearMatches(events: readonly Evento[], intent: SearchIntent, cityOf: (address: string | null | undefined) => string | null | undefined, now = new Date(), limit = 3): NearMatch[] {
  const wantsTopic = Boolean(intent.q || intent.categoria);
  const max = Number(intent.preco) || 0;
  const asked = [wantsTopic, Boolean(intent.cidade), intent.gratis || max > 0, intent.periodo !== "todos" || Boolean(intent.dia)].filter(Boolean).length;
  return events.flatMap((event): Array<NearMatch & { cost: number; time: number }> => {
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
    if (intent.dia ? !matchesDay(event, intent.dia) : !matchesPeriod(event, intent.periodo, now)) differences.push("data");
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
