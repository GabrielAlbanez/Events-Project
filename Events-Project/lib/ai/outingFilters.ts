import { findSearchDay, saoPauloDay } from "./searchDay";

/**
 * "Achar meu rolê": what the visitor asked (day, time, price), read in code, and the checks every event must pass.
 * The subject (type of event) and the city are read by the AI search (searchWithAi) and checked with its own rules;
 * the types below only name the subject in the words shown. Pure: no database, network or AI. Days and times are
 * São Paulo's (the server runs in UTC), so they are computed again on every request from the given clock.
 */

export type OutingKind = "universitario" | "show" | "festa" | "infantil" | "gastronomia";

export interface OutingDates {
  /** YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
  /** "18:00" when a weekend starts on Friday evening, else "". */
  fromClock: string;
  kind: "day" | "weekend" | "week" | "month" | "range";
  /** "No próximo fim de semana": the weekend after the current one. */
  next: boolean;
  /** Words that ask for this same range again ("neste fim de semana"), "" when they cannot be written back. */
  text: string;
}

export interface OutingFilters {
  /** Types of the table below: every one must match. */
  kinds: OutingKind[];
  /** Type outside the table (read by the AI): folded words, at least one must appear. */
  terms: string[];
  /** Label of the subject ("Teatro"), "" without one. Alone (no kinds or terms) it is only shown, never checked. */
  typeLabel: string;
  dates: OutingDates | null;
  /** HH:MM compared with the start time; "" = no bound. */
  timeFrom: string;
  timeTo: string;
  /** Maximum price of each event, in cents; 0 = not asked. */
  maxCents: number;
  free: boolean;
}

export interface OutingRead {
  filters: OutingFilters;
  /** Words the code could not read: only then the AI is asked to complete the filters. */
  unread: boolean;
}

/** Filters suggested by the AI, already cleaned of contacts. The code's own reading always wins. */
export interface OutingAiFilters { tipo: string; termos: string[]; dataDe: string; dataAte: string; horaDe: string; horaAte: string; precoMax: number; soGratis: boolean }

export interface OutingEvent {
  id: string; nome: string; descricao: string; category: string; dataInicio: string; dataFim: string;
  startTime: string | null; endTime: string | null; isFree: boolean; priceCents: number;
}

export const NO_FILTERS: OutingFilters = { kinds: [], terms: [], typeLabel: "", dates: null, timeFrom: "", timeTo: "", maxCents: 0, free: false };

// ---------- Text ----------

const strip = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Lowercase, no accents or punctuation, single spaces. */
export const foldText = (value: string) => strip(value).replace(/[^a-z0-9]+/g, " ").trim();
/** Folded and padded with one space on each side, so every word is " word ". */
const padded = (value: string) => ` ${foldText(value)} `;
const everywhere = (pattern: RegExp) => new RegExp(pattern.source, "g");

interface KindRule {
  /** "Universitário", for the "Entendi" line. */
  label: string;
  /** "evento universitário", for "Não achei …". */
  noun: string;
  /** Words that ask for it again in a new search. */
  text: string;
  /** Words of the request that ask for this type. */
  asks: RegExp;
  /** Words that must appear in the name, description or category of the event, at the start of a word. */
  words: RegExp;
  /** Words that only count in the name or category: in a description they often just name the venue. */
  titleWords?: RegExp;
  /** Folded category that also counts. */
  category?: string;
}

const KINDS: Record<OutingKind, KindRule> = {
  universitario: {
    label: "Universitário", noun: "evento universitário", text: "universitário",
    asks: / (?:universitari\w*|universidades?|facul\w*|calouradas?|atleticas?|intercursos?|tchau semestre)(?= )/,
    // "Atlética" as a whole word: "Atlético" (a football club) is not a university event.
    words: / (?:universitari[oa]s?|calouradas?|atleticas?|intercursos?|tchau semestre)(?= )/,
    // "Teatro da Universidade" in the description of a show is a venue, not a university event.
    titleWords: / (?:universidades?|facul\w*)(?= )/,
  },
  show: {
    label: "Show", noun: "show", text: "show",
    // Genres ("samba", "funk") are read as words of their own, below: "baile funk" is a party, not a show.
    asks: / (?:shows?|ao vivo|bandas?|djs?|musica\w*|musicais|musical|concertos?)(?= )/,
    words: / (?:shows?|ao vivo|bandas?|sambas?|pagodes?|sertanej[oa]s?|rock|djs?)(?= )/,
    category: "musica",
  },
  festa: {
    label: "Festa", noun: "festa", text: "festa",
    asks: / (?:festas?|baladas?|bailes?|open bar|noitadas?)(?= )/,
    // University party names are parties: "festa universitária" finds a "Calourada" that never says "festa".
    words: / (?:festas?|baladas?|bailes?|open bar|calouradas?|intercursos?|tchau semestre)(?= )/,
  },
  infantil: {
    label: "Infantil", noun: "evento infantil", text: "infantil",
    asks: / (?:infant\w*|criancas?|kids?|familia\w*|filhos?|filhas?)(?= )/,
    words: / (?:infantil|infantis|criancas?|kids|familias?)(?= )/,
  },
  gastronomia: {
    label: "Gastronomia", noun: "evento de gastronomia", text: "gastronomia",
    asks: / (?:(?:feiras? )?gastronom\w*|comidas?|food\w*|degustac\w*|culinari\w*)(?= )/,
    words: / (?:feiras? gastronomicas?|food\w*|degustac\w*)(?= )/,
    category: "gastronomia",
  },
};
const KIND_ORDER: OutingKind[] = ["festa", "universitario", "show", "infantil", "gastronomia"];

/** Music genres: each one must appear in the event ("show de samba" never returns a rock show). */
const GENRES: Array<{ asks: RegExp; term: string; label: string }> = [
  { asks: / sambas?(?= )/, term: "samba", label: "samba" },
  { asks: / pagodes?(?= )/, term: "pagode", label: "pagode" },
  { asks: / sertanej[oa]s?(?= )/, term: "sertanej", label: "sertanejo" },
  { asks: / rock(?= )/, term: "rock", label: "rock" },
  { asks: / funk(?= )/, term: "funk", label: "funk" },
  { asks: / forro(?= )/, term: "forro", label: "forró" },
  { asks: / mpb(?= )/, term: "mpb", label: "MPB" },
  { asks: / jazz(?= )/, term: "jazz", label: "jazz" },
  { asks: / rap(?= )/, term: "rap", label: "rap" },
  { asks: / reggae(?= )/, term: "reggae", label: "reggae" },
  { asks: / eletronic[oa]s?(?= )/, term: "eletronic", label: "eletrônica" },
];

/** Words that carry no filter. Anything else the code did not read goes to the AI. */
const STOP = new Set((
  "a o as os um uma uns umas de do da dos das no na nos nas num numa em e ou com sem pra pro pras pros para por pelo pela " +
  "que qual quais tem ter ha me mim eu nos voce voces meu minha meus minhas algo alguma algum algumas alguns coisa coisas tipo " +
  "legal legais bom boa bons boas top massa daora dahora interessante interessantes diferente diferentes quero queria gostaria " +
  "procuro procurando busco buscando achar ache acha encontrar ver ir sair fazer curtir rolar rola role roles rolezinho rolezin " +
  "evento eventos programa programacao opcao opcoes lugar lugares agora aqui ai la perto proximo proxima proximos proximas " +
  "este esta esse essa neste nesta nesse nessa isso isto mais muito muita bem so apenas qualquer amigos amigo amiga amigas " +
  "galera turma namorada namorado casal esposa marido sozinho sozinha barato barata baratos baratas dia dias data hora horario " +
  "valor preco entrada ingresso ingressos acontecendo rolando max maximo"
).split(" "));

// ---------- Days ----------

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const utcNoon = (day: string) => new Date(day + "T12:00:00Z");
const addDays = (day: string, count: number) => new Date(utcNoon(day).getTime() + count * 86400000).toISOString().slice(0, 10);
/** 0 = Sunday … 6 = Saturday. */
const weekdayOf = (day: string) => utcNoon(day).getUTCDay();
const isRealDay = (day: string) => ISO.test(day) && !Number.isNaN(utcNoon(day).getTime()) && utcNoon(day).toISOString().slice(0, 10) === day;
const saoPauloClock = (now: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
const format = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", ...options }).format(utcNoon(day)).replace(/\./g, "").trim();
/** "sáb 12". */
const shortDay = (day: string) => `${format(day, { weekday: "short" })} ${Number(day.slice(8, 10))}`;
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const article = (weekday: number) => (weekday === 0 || weekday === 6 ? "no" : "na");

/** Words that ask for one day again: "hoje", "amanhã", "no sábado" (within a week) or "dia 20/12". */
function dayText(day: string, today: string): string {
  if (day === today) return "hoje";
  if (day === addDays(today, 1)) return "amanhã";
  const ahead = Math.round((utcNoon(day).getTime() - utcNoon(today).getTime()) / 86400000);
  if (ahead > 1 && ahead < 7) return `${article(weekdayOf(day))} ${WEEKDAYS[weekdayOf(day)]}`;
  return `dia ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`;
}
const oneDay = (day: string, today: string): OutingDates => ({ from: day, to: day, fromClock: "", kind: "day", next: false, text: dayText(day, today) });

/** Friday from 18:00, Saturday and Sunday. "Próximo" on Friday to Sunday means the following week. */
function weekend(today: string, next: boolean): OutingDates {
  const weekday = weekdayOf(today);
  const text = next ? "no próximo fim de semana" : "neste fim de semana";
  if (!next || (weekday >= 1 && weekday <= 4)) {
    if (weekday === 6) return { from: today, to: addDays(today, 1), fromClock: "", kind: "weekend", next, text };
    if (weekday === 0) return { from: today, to: today, fromClock: "", kind: "weekend", next, text };
    const friday = addDays(today, 5 - weekday);
    return { from: friday, to: addDays(friday, 2), fromClock: "18:00", kind: "weekend", next, text };
  }
  const friday = addDays(today, (5 - weekday + 7) % 7 || 7);
  return { from: friday, to: addDays(friday, 2), fromClock: "18:00", kind: "weekend", next, text };
}

// ---------- Reading the request ----------

const HOUR = String.raw`(\d{1,2})(?:\s*(?:h|:)\s*(\d{2}))?(?!\d)\s*(?:hs|hrs?|horas?|h)?\b`;
const AFTER = new RegExp(String.raw`\b(?:depois\s+d(?:as|a|o)|a\s+partir\s+d(?:as|a|o)|apos(?:\s+(?:as|a|o))?)\s+` + HOUR);
const BEFORE = new RegExp(String.raw`\b(?:antes\s+d(?:as|a|o)|ate\s+(?:as|a))\s+` + HOUR);
/** "até 22h" or "até 22:30" without "as": only with the hour mark, since "até 50" is a price. */
const BEFORE_BARE = /\bate\s+(\d{1,2})(?:\s*(?:h|:)\s*(\d{2})(?!\d)|\s*(?:hs|hrs?|horas?|h)\b)/;
/** "às 23h", "23h30", "22:00": an asked start time, read after the "depois das"/"antes das" ranges and the prices. */
const AT = /(?:\bas\s+)?\b(\d{1,2})(?:\s*h\s*(\d{2})?|:(\d{2}))(?![\d/])(?:hs|rs)?/;
const PRICES = [
  // "até 50", "até R$ 49,90", "até R$ 1.000", "no máximo 30 reais"; never "até 22h", "até 12/12" or "até 12 de dezembro".
  /\b(?:ate|no maximo|maximo|max|menos de|abaixo de)\s+(?:(?:r\$|rs)\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,4})(?:,(\d{1,2})|(?<!\.\d{3})\.(\d{1,2}))?(?![\d:/]|\s*(?:hs|hrs?|horas?|h)\b|h\d|\s+de\s+(?:jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez))(?:\s*(?:reais|real|conto|contos|pila|pilas)\b)?/,
  /(?:r\$|\brs)\s*(\d{1,3}(?:\.\d{3})+|\d{1,4})(?:,(\d{1,2})|(?<!\.\d{3})\.(\d{1,2}))?(?!\d)/,
  /\b(\d{1,3}(?:\.\d{3})+|\d{1,4})(?:,(\d{1,2})|(?<!\.\d{3})\.(\d{1,2}))?\s*(?:reais|real|conto|contos|pila|pilas)\b/,
];
const NOON = /\bmeio[\s-]dia\b/g;
const MIDNIGHT = /(?:\b(?:depois|antes)\s+d[ao]\s+|\ba\s+partir\s+d[ao]\s+|\bate\s+(?:a\s+)?)?\bmeia[\s-]noite\b/g;
const PERIODS: Record<string, [string, string]> = { manha: ["05:00", "11:59"], tarde: ["12:00", "17:59"], noite: ["18:00", ""] };

const clockOf = (hour: string, minute = "0") => {
  const h = Number(hour), m = Number(minute);
  return h <= 23 && m <= 59 ? `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` : "";
};
const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const fromMinutes = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

/** Reads, in code, every filter it can. Never calls the AI. */
export function readOutingRequest(request: string, now: Date): OutingRead {
  const today = saoPauloDay(now);
  // "meio-dia" is 12h; "meia-noite" ("depois da meia-noite", "até meia-noite") sets no useful bound and is dropped.
  let low = strip(request).replace(NOON, "12h").replace(MIDNIGHT, " ");
  const cut = (match: RegExpExecArray) => { low = low.slice(0, match.index) + " ".repeat(match[0].length) + low.slice(match.index + match[0].length); };

  let after = "", before = "";
  const afterMatch = AFTER.exec(low);
  if (afterMatch) { after = clockOf(afterMatch[1], afterMatch[2]); if (after) cut(afterMatch); }
  const beforeMatch = BEFORE.exec(low) ?? BEFORE_BARE.exec(low);
  if (beforeMatch) {
    const limit = clockOf(beforeMatch[1], beforeMatch[2]);
    if (limit && limit !== "00:00") { before = fromMinutes(toMinutes(limit) - 1); cut(beforeMatch); }
  }
  let maxCents = 0;
  for (const pattern of PRICES) {
    const match = pattern.exec(low);
    if (!match) continue;
    // "1.000" is a thousand: the dot only separates thousands; decimals come after "," (or "." with 1-2 digits).
    const decimals = match[2] ?? match[3];
    const cents = Number(match[1].replace(/\./g, "")) * 100 + (decimals ? Number(decimals.padEnd(2, "0")) : 0);
    if (cents > 0) { maxCents = cents; cut(match); break; }
  }
  const atMatch = !after && !before ? AT.exec(low) : null;
  if (atMatch) { after = clockOf(atMatch[1], atMatch[2] ?? atMatch[3]); if (after) cut(atMatch); }

  let text = padded(low);
  const take = (pattern: RegExp) => { const found = pattern.test(text); if (found) text = text.replace(everywhere(pattern), " "); return found; };
  // Greetings are not times of day.
  take(/ (?:boa noite|boa tarde|bom dia|mais tarde)(?= )/);
  const free = take(/ (?:gratis|gratuit[oa]s?|de graca|free|sem pagar|entrada (?:franca|livre|gratuita)|0800)(?= )/);

  const periods = new Set<string>();
  let dates: OutingDates | null = null;
  if (take(/ (?:esta|essa|nesta|nessa) noite(?= )/)) { dates = oneDay(today, today); periods.add("noite"); }
  const nextWeekend = / (?:proximo (?:fim|final) de semana|(?:fim|final) de semana que vem)(?= )/.test(text);
  if (take(/ (?:fim|final) de semana(?: que vem)?(?= )| (?:fds|finde|findi)(?= )/)) dates = weekend(today, nextWeekend);
  if (take(/ sabado (?:e|ou) domingo(?= )/)) {
    const weekday = weekdayOf(today);
    const saturday = weekday === 0 ? today : addDays(today, 6 - weekday);
    dates = { from: saturday, to: weekday === 0 ? today : addDays(saturday, 1), fromClock: "", kind: "weekend", next: false, text: "sábado e domingo" };
  }
  if (take(/ (?:esta|essa|nesta|nessa) semana(?= )/)) dates = { from: today, to: addDays(today, (7 - weekdayOf(today)) % 7), fromClock: "", kind: "week", next: false, text: "nesta semana" };
  if (take(/ (?:este|esse|neste|nesse) mes(?= )/)) {
    const last = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0, 12)).toISOString().slice(0, 10);
    dates = { from: today, to: last, fromClock: "", kind: "month", next: false, text: "neste mês" };
  }
  if (take(/ (?:hoje|hj)(?= )/)) dates = oneDay(today, today);
  // A weekday followed by a filler word ("sábado, me chame…") is the day; any other word may be a name and is left to the AI.
  const asked = findSearchDay(text, now, request, { followedBy: STOP });
  text = asked.text;
  // An asked day is the most precise reading.
  if (asked.dia) dates = oneDay(asked.dia, today);

  for (const name of Object.keys(PERIODS)) if (take(new RegExp(` (?:(?:a|de|pela|na|nesta|nessa|esta|essa) )?${name}(?= )`))) periods.add(name);
  if (take(/ (?:noturn[oa]s?)(?= )/)) periods.add("noite");
  let timeFrom = "", timeTo = "";
  if (periods.size) {
    const ranges = [...periods].map(name => PERIODS[name]);
    timeFrom = ranges.map(range => range[0]).sort()[0];
    timeTo = ranges.some(range => !range[1]) ? "" : ranges.map(range => range[1]).sort().reverse()[0];
  }
  if (after && after > timeFrom) timeFrom = after;
  if (before && (!timeTo || before < timeTo)) timeTo = before;

  const kinds: OutingKind[] = [];
  for (const kind of KIND_ORDER) if (take(KINDS[kind].asks)) kinds.push(kind);
  const genres = GENRES.filter(genre => take(genre.asks));
  const terms = genres.map(genre => genre.term);
  const typeLabel = genres.length ? capitalize(joined(genres.map(genre => genre.label))) : "";

  const unread = text.split(" ").some(word => word.length > 1 && !STOP.has(word));
  return { filters: { ...NO_FILTERS, kinds, terms, typeLabel, dates, timeFrom, timeTo, maxCents, free }, unread };
}

/**
 * The request without the hours read above ("depois das 22h", "até as 23h", "às 21h", "meio-dia"), so the AI search
 * only gets the words it reads: an hour alone would cost an AI call for nothing. The rest of the text is kept as typed.
 */
export function withoutClockWords(request: string): string {
  const source = request.normalize("NFC");
  let low = strip(source);
  // Letters that change length without accents (rare): the search reads the whole request.
  if (low.length !== source.length) return request.trim();
  const cuts: Array<[number, number]> = [];
  const blank = (from: number, to: number) => { cuts.push([from, to]); low = low.slice(0, from) + " ".repeat(to - from) + low.slice(to); };
  const cut = (match: RegExpExecArray | null) => { if (match) blank(match.index, match.index + match[0].length); return Boolean(match); };
  // Same reading as readOutingRequest: "meia-noite" sets no bound and goes with its preposition; "meio-dia" is 12h.
  for (const match of [...low.matchAll(MIDNIGHT)]) blank(match.index ?? 0, (match.index ?? 0) + match[0].length);
  const noons = [...low.matchAll(NOON)].map(match => [match.index ?? 0, (match.index ?? 0) + match[0].length] as [number, number]);
  // Padded to the same length, so every position still points at the typed text.
  low = low.replace(NOON, match => "12h".padEnd(match.length, " "));
  const after = cut(AFTER.exec(low));
  const before = cut(BEFORE.exec(low) ?? BEFORE_BARE.exec(low));
  if (!after && !before) {
    // Prices stay for the search, but "até 50" is never read as an hour.
    let rest = low;
    for (const pattern of PRICES) { const match = pattern.exec(rest); if (match) { rest = rest.slice(0, match.index) + " ".repeat(match[0].length) + rest.slice(match.index + match[0].length); break; } }
    const at = AT.exec(rest);
    if (at) blank(at.index, at.index + at[0].length);
  }
  // A cut "12h" takes the whole "meio-dia" with it.
  for (const [from, to] of noons) if (cuts.some(([start, end]) => start <= from && end > from)) cuts.push([from, to]);
  let kept = "";
  for (let index = 0; index < source.length; index++) kept += cuts.some(([from, to]) => index >= from && index < to) ? " " : source[index];
  return kept.replace(/\s+/g, " ").trim();
}

/** Days of a period read by the AI search ("hoje", "fim-de-semana", "mes" or one asked day), in São Paulo. */
export function datesFromSearch(periodo: string, dia: string | undefined, now: Date): OutingDates | null {
  const today = saoPauloDay(now);
  if (dia && isRealDay(dia) && dia >= today) return oneDay(dia, today);
  if (periodo === "hoje") return oneDay(today, today);
  if (periodo === "fim-de-semana") return weekend(today, false);
  if (periodo === "mes") {
    const last = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0, 12)).toISOString().slice(0, 10);
    return { from: today, to: last, fromClock: "", kind: "month", next: false, text: "neste mês" };
  }
  return null;
}

/** Fills only what the code did not read; the code always wins. Invalid AI values are ignored. */
export function mergeOutingFilters(code: OutingFilters, ai: OutingAiFilters, now: Date): OutingFilters {
  const today = saoPauloDay(now);
  const merged: OutingFilters = { ...code };
  if (!code.kinds.length && !code.terms.length && ai.tipo) {
    const kinds = KIND_ORDER.filter(kind => KINDS[kind].asks.test(padded(ai.tipo)));
    if (kinds.length) merged.kinds = kinds;
    else {
      const terms = [ai.tipo, ...ai.termos].map(foldText).filter(term => term.length >= 3 && !STOP.has(term));
      merged.terms = [...new Set(terms)].slice(0, 6);
      merged.typeLabel = merged.terms.length ? ai.tipo.charAt(0).toLocaleUpperCase("pt-BR") + ai.tipo.slice(1) : "";
    }
  }
  if (!code.dates && isRealDay(ai.dataDe) && ai.dataDe >= today) {
    const to = isRealDay(ai.dataAte) && ai.dataAte >= ai.dataDe ? ai.dataAte : ai.dataDe;
    merged.dates = to === ai.dataDe ? oneDay(ai.dataDe, today) : { from: ai.dataDe, to, fromClock: "", kind: "range", next: false, text: "" };
  }
  if (!code.timeFrom && !code.timeTo) {
    if (CLOCK.test(ai.horaDe) && ai.horaDe !== "00:00") merged.timeFrom = ai.horaDe;
    if (CLOCK.test(ai.horaAte) && ai.horaAte !== "23:59" && ai.horaAte >= merged.timeFrom) merged.timeTo = ai.horaAte;
  }
  if (!code.free && !code.maxCents) {
    if (ai.soGratis) merged.free = true;
    else if (Number.isFinite(ai.precoMax) && ai.precoMax > 0 && ai.precoMax < 100000) merged.maxCents = Math.round(ai.precoMax * 100);
  }
  return merged;
}

export const hasType = (filters: OutingFilters) => filters.kinds.length > 0 || filters.terms.length > 0;

// ---------- Checking an event ----------

/** Calendar day in São Paulo: plain dates stay as they are, timestamps (stored in UTC) move to the local day. */
export function eventDay(value: string): string {
  if (ISO.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : saoPauloDay(date);
}

interface Span {
  start: string;
  /** Last day it counts on: a night that ends by 06:00 counts only on the day it starts. */
  last: string;
  /** Real last day, past midnight included. */
  endDay: string;
  /** "YYYY-MM-DD HH:MM" when it is over in São Paulo. */
  over: string;
  startTime: string;
  endTime: string;
}

function spanOf(event: OutingEvent): Span | null {
  const start = eventDay(event.dataInicio);
  if (!start) return null;
  const stored = eventDay(event.dataFim);
  let endDay = stored && stored >= start ? stored : start;
  const startTime = event.startTime && CLOCK.test(event.startTime) ? event.startTime : "";
  let endTime = event.endTime && CLOCK.test(event.endTime) ? event.endTime : "";
  // "18:00 às 01:00" stored on one day ends on the next day.
  if (endTime && startTime && endDay === start && endTime < startTime) endDay = addDays(start, 1);
  // Without an end time: a night (from 18:00) runs until 06:00 of the next day, anything earlier until 23:59 of its last day.
  if (!endTime && startTime) {
    if (startTime >= "18:00") { endTime = "06:00"; endDay = addDays(endDay, 1); } else endTime = "23:59";
  }
  // Without any time, it lasts until the end of its last day.
  const over = endTime ? `${endDay} ${endTime}` : `${endDay} 24:00`;
  const last = endDay > start && endTime && endTime <= "06:00" ? addDays(endDay, -1) : endDay;
  return { start, last, endDay, over, startTime, endTime };
}

function inDates(span: Span, dates: OutingDates): boolean {
  if (span.last < dates.from || span.start > dates.to) return false;
  if (!dates.fromClock || span.last > dates.from) return true;
  // Only the Friday of a weekend: it has to be on from 18:00. Without a start time it is shown (better than hidden).
  if (!span.startTime) return true;
  if (span.start === dates.from && span.startTime >= dates.fromClock) return true;
  return Boolean(span.endTime) && (span.endTime >= dates.fromClock || span.endDay > span.last);
}

function haystack(event: OutingEvent): string {
  return padded(`${event.nome} ${event.category} ${event.descricao.slice(0, 4000)}`);
}

function matches(event: OutingEvent, span: Span, filters: OutingFilters): boolean {
  if (hasType(filters)) {
    const text = haystack(event);
    const title = padded(`${event.nome} ${event.category}`);
    const category = padded(event.category);
    if (!filters.kinds.every(kind => {
      const rule = KINDS[kind];
      return rule.words.test(text) || Boolean(rule.titleWords?.test(title)) || Boolean(rule.category && category.includes(` ${rule.category} `));
    })) return false;
    // At the start of a word, with plural or gender endings: "sertanej" finds "sertaneja", "rap" never finds "rapaz".
    if (filters.terms.length && !filters.terms.some(term => new RegExp(` ${term}(?:s|es|a|as|o|os)?(?= )`).test(text))) return false;
  }
  if (filters.dates && !inDates(span, filters.dates)) return false;
  if (filters.timeFrom || filters.timeTo) {
    if (!span.startTime) return false;
    if (filters.timeFrom && span.startTime < filters.timeFrom) return false;
    if (filters.timeTo && span.startTime > filters.timeTo) return false;
  }
  // An event without a stored price never promises to be free or to fit a value.
  if (filters.free && !event.isFree) return false;
  if (filters.maxCents && !event.isFree && !(event.priceCents > 0 && event.priceCents <= filters.maxCents)) return false;
  return true;
}

/** Already over in São Paulo (or without a readable date). */
export function isOutingOver(event: OutingEvent, now: Date): boolean {
  const span = spanOf(event);
  return !span || `${saoPauloDay(now)} ${saoPauloClock(now)}` >= span.over;
}

/**
 * Before 06:00 in São Paulo, "hoje" still includes the night that started yesterday: the period starts yesterday,
 * and pickOutings drops what is already over. Only for picking: the "Entendi" line keeps saying "hoje".
 */
export function withLateNight(filters: OutingFilters, now: Date): OutingFilters {
  const dates = filters.dates;
  const today = saoPauloDay(now);
  if (!dates || dates.kind !== "day" || dates.from !== today || dates.fromClock || filters.timeFrom || filters.timeTo) return filters;
  if (saoPauloClock(now) >= "06:00") return filters;
  return { ...filters, dates: { ...dates, from: addDays(today, -1) } };
}

/** Events that pass every asked filter and are not over, soonest first (day, then start time), at most `max`. */
export function pickOutings<T extends OutingEvent>(events: readonly T[], filters: OutingFilters, now: Date, max = 3): T[] {
  const moment = `${saoPauloDay(now)} ${saoPauloClock(now)}`;
  return events
    .map((event, order) => ({ event, order, span: spanOf(event) }))
    .filter((item): item is { event: T; order: number; span: Span } => Boolean(item.span) && moment < (item.span as Span).over && matches(item.event, item.span as Span, filters))
    .sort((a, b) => a.span.start.localeCompare(b.span.start) || (a.span.startTime || "99:99").localeCompare(b.span.startTime || "99:99") || a.order - b.order)
    .slice(0, max)
    .map(item => item.event);
}

// ---------- Words shown to the visitor ----------

const hourText = (clock: string) => `${Number(clock.slice(0, 2))}h${clock.slice(3, 5) === "00" ? "" : clock.slice(3, 5)}`;
const reais = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2).replace(".", ",") : String(cents / 100));
const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase("pt-BR") + value.slice(1);
const lowerLabel = (label: string) => (label === "MPB" ? label : label.toLocaleLowerCase("pt-BR"));
const universityParty = (kinds: OutingKind[]) => kinds.length === 2 && kinds.includes("festa") && kinds.includes("universitario");
const joined = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}` : items[0] ?? "");

/** Words of the kinds ("Festa universitária", "Show"), "" without one. */
function kindsLabel(filters: OutingFilters): string {
  if (universityParty(filters.kinds)) return "Festa universitária";
  return filters.kinds.length ? capitalize(joined(filters.kinds.map((kind, index) => (index ? KINDS[kind].label.toLocaleLowerCase("pt-BR") : KINDS[kind].label)))) : "";
}
/** "Show de samba", "Festa universitária", "Teatro": the subject in the visitor's words, "" without one. */
export function typeLabel(filters: OutingFilters): string {
  const kinds = kindsLabel(filters);
  if (kinds && filters.typeLabel) return `${kinds} de ${lowerLabel(filters.typeLabel)}`;
  return kinds || filters.typeLabel;
}

function timeLabel(filters: OutingFilters): string {
  const { timeFrom: from, timeTo: to } = filters;
  for (const [name, range] of Object.entries(PERIODS)) if (from === range[0] && to === range[1]) return name === "manha" ? "de manhã" : name === "tarde" ? "à tarde" : "à noite";
  if (from && to) return `das ${hourText(from)} às ${hourText(fromMinutes(toMinutes(to) + 1))}`;
  if (from) return `depois das ${hourText(from)}`;
  return to ? `antes das ${hourText(fromMinutes(toMinutes(to) + 1))}` : "";
}

function priceLabel(filters: OutingFilters): string {
  if (filters.free) return "grátis";
  return filters.maxCents ? `até R$ ${reais(filters.maxCents)}` : "";
}

function datesLabel(dates: OutingDates | null, today: string): string {
  if (!dates) return "";
  if (dates.kind === "day") return dates.from === today ? "hoje" : dates.from === addDays(today, 1) ? "amanhã" : shortDay(dates.from);
  if (dates.kind === "weekend") {
    const days: string[] = [];
    for (let day = dates.from; day <= dates.to; day = addDays(day, 1)) days.push(shortDay(day) + (day === dates.from && dates.fromClock ? " à noite" : ""));
    return joined(days);
  }
  return dates.from === dates.to ? shortDay(dates.from) : `${shortDay(dates.from)} a ${shortDay(dates.to)}`;
}

/** "Universitário · Campinas, SP · sáb 12 e dom 13 · até R$ 40", built from the filters actually applied. */
export function describeOuting(filters: OutingFilters, now: Date, city = ""): string {
  // "Campinas, SP" → "Campinas".
  const parts = [typeLabel(filters), city.split(",")[0].trim(), datesLabel(filters.dates, saoPauloDay(now)), timeLabel(filters), priceLabel(filters)].filter(Boolean);
  return parts.length ? parts.join(" · ") : "busca ampla, próximos eventos";
}

function periodPhrase(dates: OutingDates | null, today: string): string {
  if (!dates) return "nos próximos dias";
  if (dates.kind === "weekend") return dates.next ? "no próximo fim de semana" : "neste fim de semana";
  if (dates.kind === "week") return "nesta semana";
  if (dates.kind === "month") return "neste mês";
  if (dates.kind === "day") {
    if (dates.from === today) return "hoje";
    if (dates.from === addDays(today, 1)) return "amanhã";
    const weekday = weekdayOf(dates.from);
    return `${article(weekday)} ${WEEKDAYS[weekday]}, ${Number(dates.from.slice(8, 10))} ${format(dates.from, { month: "short" })}`;
  }
  return `de ${shortDay(dates.from)} a ${shortDay(dates.to)}`;
}

/** "Não achei festa universitária até R$ 30 em Campinas neste fim de semana." */
export function emptyOutingMessage(filters: OutingFilters, now: Date, city = ""): string {
  const kinds = universityParty(filters.kinds) ? "festa universitária" : joined(filters.kinds.map(kind => KINDS[kind].noun));
  const label = filters.terms.length || !filters.kinds.length ? lowerLabel(filters.typeLabel) : "";
  const subject = kinds && label ? `${kinds} de ${label}` : kinds || label || "eventos";
  // "Campinas, SP" → "em Campinas".
  const place = city ? `em ${city.split(",")[0].trim()}` : "";
  return `Não achei ${[subject, priceLabel(filters), timeLabel(filters), place, periodPhrase(filters.dates, saoPauloDay(now))].filter(Boolean).join(" ")}.`;
}

/**
 * A request that the code reads back into the same filters ("Festa universitária no sábado depois das 22h até R$ 40"),
 * used by the "não achei" buttons. "" when the period cannot be written back.
 */
export function outingRequestText(filters: OutingFilters): string {
  if (filters.dates && !filters.dates.text) return "";
  const kinds = universityParty(filters.kinds) ? "festa universitária" : filters.kinds.map(kind => KINDS[kind].text).join(" e ");
  const label = lowerLabel(filters.typeLabel);
  const type = kinds && label ? `${kinds} de ${label}` : kinds || label;
  const { timeFrom: from, timeTo: to } = filters;
  const period = Object.entries(PERIODS).find(([, range]) => from === range[0] && to === range[1])?.[0];
  const time = period ? (period === "manha" ? "de manhã" : period === "tarde" ? "à tarde" : "à noite")
    : [from ? `depois das ${hourText(from)}` : "", to ? `antes das ${hourText(fromMinutes(toMinutes(to) + 1))}` : ""].filter(Boolean).join(" ");
  // Without a period it says "nos próximos dias": a request is never just "Show" (too short to send).
  return capitalize([type || "eventos", filters.dates ? filters.dates.text : "nos próximos dias", time, priceLabel(filters)].filter(Boolean).join(" "));
}

/** "Ver próximas datas": without day and time, keeps type and price. */
export const withoutDates = (filters: OutingFilters): OutingFilters => ({ ...filters, dates: null, timeFrom: "", timeTo: "" });
/** "Ver tudo neste período": without the type, keeps the rest. */
export const withoutType = (filters: OutingFilters): OutingFilters => ({ ...filters, kinds: [], terms: [], typeLabel: "" });
