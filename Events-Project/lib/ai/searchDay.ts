import { isSearchDay } from "../discoveryPeriod";

/**
 * The day a search asks for ("amanhã", "sexta", "dia 12", "12/12", "12 de dezembro"), read in code, never by the AI.
 * Pure and client-safe. Always relative to today in São Paulo (the server runs in UTC), so it is computed
 * again on every request and never stored.
 */

/** Today in São Paulo as YYYY-MM-DD. */
export function saoPauloDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const toDay = (date: Date) => date.toISOString().slice(0, 10);
const utc = (day: string) => { const [year, month, date] = day.split("-").map(Number); return new Date(Date.UTC(year, month - 1, date)); };
const addDays = (day: string, count: number) => { const date = utc(day); date.setUTCDate(date.getUTCDate() + count); return toDay(date); };
/** "" when the date does not exist (31/02). */
const dayOf = (year: number, month: number, date: number) => {
  const value = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
  return isSearchDay(value) ? value : "";
};

const MONTHS: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4, maio: 5, mai: 5, junho: 6, jun: 6,
  julho: 7, jul: 7, agosto: 8, ago: 8, setembro: 9, set: 9, outubro: 10, out: 10, novembro: 11, nov: 11, dezembro: 12, dez: 12,
};
const MONTH = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const WEEKDAY: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
/** "quinta edição", "segunda temporada": ordinal + noun, not a weekday. */
const ORDINAL_NOUN = new Set(("edicao edicoes temporada temporadas vez vezes parte partes etapa etapas rodada rodadas fase fases sessao sessoes " +
  "turma turmas aula aulas mostra geracao colocada colocacao divisao serie chamada versao onda dose opcao mao classe guerra semana quinzena " +
  "corrida prova faixa fileira pessoa colocacoes chance lei lista feiras").split(" "));
/**
 * Words that may follow a bare weekday ("sexta à noite", "sábado em Campinas", "domingo até 50 reais"). Any other word
 * ("Sexta Sertaneja", "quinta edição") may be part of a name, so the weekday is left for the AI.
 */
const AFTER_WEEKDAY = new Set(("em de do da dos das no na nos nas num numa com a as ao aos pra pro para por perto ate e ou que " +
  "noite tarde manha madrugada cedo depois antes agora la aqui").split(" "));

/** Month and day, next occurrence (today counts) unless the year is given. */
function monthDay(today: string, date: number, month: number, year?: string): string {
  if (year) return dayOf(year.length === 2 ? 2000 + Number(year) : Number(year), month, date);
  const current = Number(today.slice(0, 4));
  for (const candidate of [current, current + 1]) {
    const value = dayOf(candidate, month, date);
    if (value && value >= today) return value;
  }
  return "";
}
/** "dia 9": this month if still ahead (today counts), else the next month that has that day. */
function monthlyDay(today: string, date: number): string {
  let year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  for (let step = 0; step < 13; step++) {
    const value = dayOf(year, month, date);
    if (value && value >= today) return value;
    month++;
    if (month > 12) { month = 1; year++; }
  }
  return "";
}

type Rule = { pattern: RegExp; resolve: (match: RegExpExecArray, today: string, text: string, slashed: ReadonlySet<string>, followedBy: ReadonlySet<string>) => string | null };
/** In priority order: a longer reading wins over a shorter one at the same place. `null` = not a date, leave the words. */
const RULES: readonly Rule[] = [
  { pattern: / depois de amanha(?= )/g, resolve: (_match, today) => addDays(today, 2) },
  { pattern: / amanha(?= )/g, resolve: (_match, today) => addDays(today, 1) },
  { pattern: new RegExp(` (?:dia )?(\\d{1,2}) de (${MONTH})(?: de (\\d{4}))?(?= )`, "g"), resolve: (match, today) => monthDay(today, Number(match[1]), MONTHS[match[2]], match[3]) },
  // "12/12" and "12/12/2026" arrive as "12 12" and "12 12 2026": a date only when the query had the slash
  // ("festa 2 3 pessoas" and "R$ 10,05" are not dates).
  { pattern: / (?:dia )?(\d{1,2}) (\d{1,2})(?: (\d{4}|\d{2}))?(?= )(?! (?:reais|real|rs|conto|contos|pila|pilas) )/g, resolve: (match, today, text, slashed) => !slashed.has(`${Number(match[1])}/${Number(match[2])}`) || / rs$/.test(text.slice(0, match.index)) ? null : monthDay(today, Number(match[1]), Number(match[2]), match[3]) },
  // Not the "31" of an impossible "dia 31 de fevereiro" or "dia 31/02": those stay for the AI.
  { pattern: new RegExp(` dia (\\d{1,2})(?= )(?! (?:de (?:${MONTH})|\\d{1,2})(?= ))`, "g"), resolve: (match, today) => monthlyDay(today, Number(match[1])) },
  {
    pattern: / (?:(proxim[oa]|nest[ae]|ness[ae]|est[ae]|ess[ae]|na|no) )?(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?: (feira))?(?: (que vem))?(?= )/g,
    resolve: (match, today, text, _slashed, followedBy) => {
      const [, before, name, feira, next] = match;
      const after = text.slice(match.index + match[0].length);
      const following = after.trim().split(" ")[0] ?? "";
      if (!feira && WEEKDAY[name] >= 1 && WEEKDAY[name] <= 5 && ORDINAL_NOUN.has(following)) return null;
      if (!feira && !next && following && !AFTER_WEEKDAY.has(following) && ![...followedBy].some(phrase => after.startsWith(` ${phrase} `)) && !/^\d/.test(following)) return null;
      let ahead = (WEEKDAY[name] - utc(today).getUTCDay() + 7) % 7;
      if (ahead === 0 && (next || before === "proximo" || before === "proxima")) ahead = 7;
      return addDays(today, ahead);
    },
  },
];

export interface SearchDay {
  /** YYYY-MM-DD, "" when no valid day was asked. */
  dia: string;
  /** The text without the date words that were read (invalid dates stay). */
  text: string;
}

const NO_WORDS: ReadonlySet<string> = new Set();

export interface SearchDayOptions {
  /**
   * More phrases that may follow a bare weekday, whole and in the folded form (e.g. each agenda city, so
   * "festa sexta campinas" reads the day but "show sexta nova geracao" does not match "nova odessa"). Only for the fallback without AI: a weekday followed by any other word
   * ("show quinta sertaneja") may be a name, so it stays unread there too.
   */
  followedBy?: ReadonlySet<string>;
}

/**
 * Reads the first valid day of a text already folded by searchLocal (lowercase, no accents, words split by single
 * spaces, padded with a space on each side). Every valid date is removed from the text; the first one is the day.
 */
export function findSearchDay(text: string, now: Date, query = "", { followedBy = NO_WORDS }: SearchDayOptions = {}): SearchDay {
  const today = saoPauloDay(now);
  // "12/12" written with a slash in the original query (the folded text has lost it).
  const slashed = new Set(Array.from(query.matchAll(/(\d{1,2})\s*\/\s*(\d{1,2})/g), match => `${Number(match[1])}/${Number(match[2])}`));
  let rest = text;
  const found: Array<{ index: number; dia: string }> = [];
  for (const { pattern, resolve } of RULES) {
    rest = rest.replace(pattern, (...args: unknown[]) => {
      const groups = args.slice(0, -2) as string[];
      const index = args[args.length - 2] as number;
      const match = Object.assign([...groups], { index, input: rest }) as unknown as RegExpExecArray;
      const dia = resolve(match, today, rest, slashed, followedBy);
      if (!dia) return groups[0];
      found.push({ index, dia });
      // Same length, so the places of the dates found next still compare.
      return " ".repeat(groups[0].length);
    });
  }
  found.sort((a, b) => a.index - b.index);
  return { dia: found[0]?.dia ?? "", text: ` ${rest.trim().replace(/ +/g, " ")} ` };
}
