import type { SearchIntent } from "../../types/ai";
import { searchDayLabel } from "../discoveryPeriod";
import { findSearchDay } from "./searchDay";

/**
 * First steps of the AI search, without any AI: pure and offline-testable.
 * - Requests that are clearly not an event search (homework, general questions, gibberish) are refused here.
 * - Requests made only of known words (period, price, city, category, a common topic, one keyword) are turned
 *   into filters here, the same filters the AI would return.
 * - Anything else goes to the AI; the partial reading below is the fallback when the AI is unavailable or over quota.
 */

export type LocalSearch =
  | { kind: "off-topic" }
  /** Fully understood: no AI needed. */
  | { kind: "intent"; intent: SearchIntent }
  /**
   * Words left that only the AI can read; `intent` is the best reading without it (its day is the one the AI path uses).
   * `fallback` is what the home applies when the AI does not answer: the same reading that never drops the date
   * (a weekday followed by a city, else "este mês").
   */
  | { kind: "partial"; intent: SearchIntent; fallback: SearchIntent; unknown: string[] };

const PERIOD_LABELS: Record<SearchIntent["periodo"], string> = { todos: "", hoje: "hoje", "fim-de-semana": "fim de semana", mes: "este mês" };

/** Written from the checked filters, never by the model, so it always says what is really applied. */
export function describeIntent(intent: Omit<SearchIntent, "understood">): string {
  return [intent.q, intent.categoria, intent.cidade, intent.dia ? searchDayLabel(intent.dia) : PERIOD_LABELS[intent.periodo], intent.gratis ? "grátis" : intent.preco ? `até R$ ${intent.preco}` : "", intent.nearMe ? "perto de você" : ""].filter(Boolean).join(" · ") || "todos os eventos";
}

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Lowercase words without accents, padded with spaces so patterns can match whole words (" fim de semana "). */
const plainWords = (value: string) => ` ${fold(value).replace(/r\$\s*/g, " rs ").replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Same text for the same request ("Samba, sábado!" = "samba sabado"): the key of the AI answer cache. */
export function searchCacheText(query: string): string {
  // Letters of any alphabet are kept: words the local reading ignores still reach the AI, so they must change the key.
  return fold(query.normalize("NFKC")).replace(/r\$\s*/g, " rs ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/** "Campinas" also matches the agenda's "Campinas, SP"; anything outside the list is dropped. */
export function matchCity(places: string[], value: string): string {
  const plain = (text: string) => fold(text).trim();
  const wanted = plain(value);
  if (!wanted) return "";
  return places.find(item => plain(item) === wanted) ?? places.find(item => plain(item.split(",")[0]) === plain(wanted.split(/,| - /)[0])) ?? "";
}

/** Clearly not an event search. Kept narrow: a real search must never be refused here. */
const OFF_TOPIC: readonly RegExp[] = [
  / (dever|licao|tarefa|trabalho) (de casa|escolar|da escola|da faculdade) /,
  / (resolva|calcule|traduza|traduz|resuma|explique|defina|redija) /,
  / quem (foi|era|descobriu|inventou|ganhou) /,
  / capital d[aoe]s? /,
  / (qual|quais) (e|eh|sao|foi) (a|o|as|os) (presidente|significado|formula|raiz|resultado|definicao) /,
  / (previsao do tempo|vai chover|cotacao|horoscopo|bitcoin) /,
  / (receita de|receitas de) /,
  / (piada|poema|poesia|redacao) /,
  / (chatgpt|openai|quem e voce|quem voce e|como voce funciona|seu nome) /,
];
const GREETING = /^ (oi|ola|opa|eai|e ai|bom dia|boa tarde|boa noite|tudo bem|obrigad[oa]|valeu|teste|testando)( tudo bem)? $/;

/** "asdfgh", "kkkkk" and "hahaha" are not words. */
function looksLikeWord(word: string): boolean {
  if (/^\d+$/.test(word)) return true;
  if (!/[aeiouy]/.test(word)) return word.length <= 3; // "sql", "dj", "mpb"; not "kkkk"
  if (/(.)\1\1/.test(word) || /[^aeiouy\d]{5,}/.test(word)) return false;
  return !/^(ha|he|hi|hu|ka|rs|ks)+h?$/.test(word);
}

type Period = SearchIntent["periodo"];
const PERIODS: ReadonlyArray<[RegExp, Period]> = [
  [/ (?:(?:neste|nesse|este|esse|no|proximo|pro|para o|pra o|o) )?(?:fim|final) de semana(?= )/g, "fim-de-semana"],
  [/ (?:no |neste |nesse |proximo )?(?:fds|sabado|sabados|domingo|domingos|sab)(?: (?:a|de) noite| (?:a|de) tarde| noite)?(?= )/g, "fim-de-semana"],
  [/ (?:hoje|hj)(?: (?:a|de) noite| (?:a|de) tarde| noite)?(?= )/g, "hoje"],
  [/ (?:esta|essa|nesta|nessa) noite(?= )/g, "hoje"],
  [/ (?:(?:neste|nesse|este|esse|no|do|deste|desse) )mes(?= )/g, "mes"],
  [/ (?:(?:essa|esta|nessa|nesta|na|da|durante a) )semana(?= )/g, "mes"],
  [/ (?:(?:nos|os|proximos|nas|as|proximas) )+(?:dias|semanas)(?= )/g, "mes"],
];
const FREE = / (?:de graca|gratis|gratuito|gratuitos|gratuita|gratuitas|gratuidade|free|sem custo|entrada franca|entrada livre|sem pagar|na faixa|0800)(?= )/g;
const NEAR = / (?:perto de mim|perto daqui|proximo de mim|proximo a mim|proximos de mim|por aqui|aqui perto|na minha regiao|da minha regiao|nas proximidades|ao redor|perto)(?= )/g;
const PRICE = / (?:ate|no maximo|maximo|max|menos de|abaixo de|por ate|custando ate) (?:rs )?(\d{1,5})(?: 00)?(?: (?:reais|real|rs|conto|contos|pila|pilas))?(?= )/g;
/**
 * Dates the filters cannot express alone ("feriado", "em janeiro", an invalid "31/02") and wishes ("barato"): the AI decides.
 * Days the code can read ("amanhã", "sexta", "dia 12", "12/12") are taken out of the text before this test (searchDay).
 */
const NEEDS_DATE = / (?:feriado|semana que vem|mes que vem|proxima semana|proximo mes|ano novo|reveillon|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|dia \d{1,2}|\d{1,2} \d{1,2})(?= )/;
const NEEDS_WISH = / (?:barato|baratos|barata|baratas|economico|romantico|romantica|tranquilo|tranquila|calmo|calma)(?= )/;
const DATE_WORD = / (?:amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)(?= )/;
/** Not a keyword: date words, wishes and bare numbers only make sense to the AI. */
const notKeyword = (word: string) => /^\d+$/.test(word) || NEEDS_DATE.test(` ${fold(word)} `) || DATE_WORD.test(` ${fold(word)} `) || NEEDS_WISH.test(` ${fold(word)} `) || fold(word) === "dia";

/** Words that pick one of the agenda's categories (only when the agenda has it). Keys are the folded category names. */
const CATEGORY_WORDS: Record<string, readonly string[]> = {
  musica: ["musica", "musicas", "musical", "musicais", "show", "shows", "ao vivo", "banda", "bandas"],
  esportes: ["esporte", "esportes", "esportivo", "esportivos", "esportiva", "esportivas"],
  gastronomia: ["gastronomia", "gastronomico", "gastronomica", "gastronomicos", "comida", "comidas", "culinaria", "food"],
  cultura: ["cultura", "cultural", "culturais"],
  educacao: ["educacao", "educativo", "educativos", "educacional"],
  tecnologia: ["tecnologia", "tecnologias", "tech", "inovacao"],
};

/** Common topics, written the way the AI answers them (keyword + close synonyms an ad would use). */
type Topic = { words: readonly string[]; q: string; termos: readonly string[]; generic?: boolean };
const TOPICS: readonly Topic[] = [
  { words: ["universitaria", "universitarias", "universitario", "universitarios", "facul", "faculdade", "atletica", "atleticas", "calourada", "calouros", "republica", "interclasse", "intermed"], q: "universitária", termos: ["universitário", "atlética", "calourada", "república", "faculdade"] },
  { words: ["balada", "baladas", "rave", "raves", "night", "noitada", "boate", "festa noturna"], q: "balada", termos: ["dj", "pista de dança", "festa noturna", "rave", "night"] },
  { words: ["samba", "sambas", "pagode", "pagodes", "roda de samba"], q: "samba", termos: ["pagode", "roda de samba"] },
  { words: ["sertanejo", "sertaneja", "sertanejos", "modao", "moda de viola"], q: "sertanejo", termos: ["sertaneja", "modão", "moda de viola"] },
  { words: ["funk", "baile funk", "bailao"], q: "funk", termos: ["baile funk", "baile"] },
  { words: ["rock", "rock and roll", "metal", "punk"], q: "rock", termos: ["banda", "metal", "punk"] },
  { words: ["jazz", "blues"], q: "jazz", termos: ["blues", "instrumental"] },
  { words: ["forro", "xote", "baiao"], q: "forró", termos: ["xote", "baião", "arrasta-pé"] },
  { words: ["eletronica", "eletronico", "eletronicas", "techno", "house", "psytrance", "trance"], q: "eletrônica", termos: ["dj", "techno", "house", "rave"] },
  { words: ["mpb", "voz e violao", "acustico", "acustica"], q: "mpb", termos: ["acústico", "voz e violão"] },
  { words: ["teatro", "peca", "pecas", "espetaculo", "espetaculos", "musical da broadway"], q: "teatro", termos: ["peça", "espetáculo", "encenação"] },
  { words: ["stand up", "standup", "stand", "comedia", "humor", "humorista"], q: "stand-up", termos: ["comédia", "humor", "humorista"] },
  { words: ["cinema", "filme", "filmes", "sessao de cinema", "cine"], q: "cinema", termos: ["filme", "sessão", "cine"] },
  { words: ["exposicao", "exposicoes", "museu", "museus", "galeria", "mostra de arte", "arte", "artes"], q: "exposição", termos: ["museu", "mostra", "galeria", "arte"] },
  { words: ["palestra", "palestras", "seminario", "seminarios", "congresso", "congressos", "conferencia", "simposio"], q: "palestra", termos: ["seminário", "congresso", "conferência", "talk"] },
  { words: ["curso", "cursos", "oficina", "oficinas", "workshop", "workshops", "aula", "aulas", "masterclass", "treinamento"], q: "curso", termos: ["oficina", "workshop", "aula", "masterclass"] },
  { words: ["corrida", "corridas", "maratona", "caminhada", "run"], q: "corrida", termos: ["maratona", "caminhada", "run"] },
  { words: ["bike", "pedal", "ciclismo", "bicicleta"], q: "bike", termos: ["pedal", "ciclismo", "bicicleta"] },
  { words: ["yoga", "ioga", "meditacao"], q: "yoga", termos: ["ioga", "meditação"] },
  { words: ["futebol", "jogo de futebol", "partida"], q: "futebol", termos: ["jogo", "partida"] },
  { words: ["infantil", "infantis", "crianca", "criancas", "kids", "familia", "familiar", "para criancas"], q: "infantil", termos: ["criança", "família", "kids"] },
  { words: ["natal", "natalino", "natalina", "papai noel"], q: "natal", termos: ["natalino", "papai noel"] },
  { words: ["feira", "feiras", "bazar", "bazares", "feirinha"], q: "feira", termos: ["bazar", "mercado", "feirinha"] },
  { words: ["cerveja", "cervejas", "chopp", "chope", "cervejaria", "beer"], q: "cerveja", termos: ["chopp", "cervejaria", "beer"] },
  { words: ["vinho", "vinhos", "degustacao", "enologia"], q: "vinho", termos: ["degustação", "vinícola"] },
  { words: ["podcast", "podcasts"], q: "podcast", termos: [] },
  { words: ["empreendedorismo", "empreender", "empreendedor", "empreendedores", "empreendedoras", "networking", "negocios"], q: "empreendedorismo", termos: ["empreendedor", "networking", "negócios"] },
  { words: ["happy hour"], q: "happy hour", termos: ["after work", "drinks"] },
  { words: ["festa", "festas", "festinha", "festinhas", "festival", "festivais", "role", "roles", "rolezinho"], q: "festa", termos: ["balada", "baile", "dj", "festival"], generic: true },
];

/** Words that carry no filter ("quero eventos legais em..."). */
const STOPWORDS = new Set(("o a os as um uma uns umas de do da dos das em no na nos nas ao aos pra pro pras pros para por com sem e ou que " +
  "qual quais onde quando como tem ter tera teria ha algum alguma alguns algumas algo coisa coisas tudo todo toda todos todas " +
  "eu me mim meu minha voce vc voces vcs a gente gente galera pessoal nos " +
  "quero queria quer gostaria procuro procurando busco buscando buscar procurar ver mostrar mostra mostre me mostra indica indique sugere sugira " +
  "achar encontrar encontre acha fazer faco ir vou vamos sair rolar rolando acontecendo acontece acontecer vai " +
  "evento eventos programacao programacoes opcao opcoes lugar lugares local locais atividade atividades agenda " +
  "bom boa bons boas legal legais top melhor melhores massa daora bacana interessante interessantes diferente diferentes " +
  "este esse esta essa neste nesse nesta nessa isso aqui ai la agora ja mais muito muita bem so tipo tipos " +
  "cidade regiao sp rj mg pr sc rs br brasil favor pf pfv please dica dicas sugestao sugestoes indicacao indicacoes " +
  "dia dias noite tarde manha semana proximo proxima proximos proximas hoje").split(/\s+/));

const singular = (word: string) => word.length > 4 ? word.replace(/(oes|aes)$/, "ao").replace(/s$/, "") : word;
/** Removes every whole-word occurrence of a padded phrase (" samba "); true when there was one. */
function cut(text: { value: string }, padded: string): boolean {
  if (!text.value.includes(padded)) return false;
  while (text.value.includes(padded)) text.value = text.value.split(padded).join(" ");
  return true;
}

/** The word as the person typed it (keeps "Watari" capitalized), found by its plain form. */
function originalWord(query: string, plain: string): string {
  return query.split(/[^\p{L}\p{N}'’-]+/u).find(word => fold(word).replace(/[^a-z0-9]/g, "") === plain) ?? plain;
}

/**
 * Reads a request without AI. `categories` and `cities` are the agenda's real ones (already cleaned).
 * `now` only places the asked day ("sexta" → next Friday in São Paulo); pure, so it also runs in the browser.
 */
export function understandSearch(query: string, categories: string[], cities: string[], now: Date = new Date()): LocalSearch {
  let text = plainWords(query);
  if (GREETING.test(text) || OFF_TOPIC.some(pattern => pattern.test(text))) return { kind: "off-topic" };

  const day = findSearchDay(text, now, query);
  text = day.text;
  const dia = day.dia;
  const asksDate = NEEDS_DATE.test(text);
  // A weekday the resolver left ("show sexta sertaneja") may be a name or a day: the AI decides.
  const needsAi = asksDate || NEEDS_WISH.test(text) || DATE_WORD.test(text);
  let periodo: Period = "todos";
  for (const [pattern, period] of PERIODS) {
    text = text.replace(pattern, () => { if (periodo === "todos") periodo = period; return " "; });
  }
  // A day and a period in the same request ("sexta, no fim de semana"): the day wins.
  if (dia) periodo = "todos";
  let gratis = false, nearMe = false, preco = "";
  text = text.replace(FREE, () => { gratis = true; return " "; });
  text = text.replace(PRICE, (_match, value: string) => { const reais = Number(value); if (reais > 0 && reais <= 100000) preco = String(reais); return " "; });
  text = text.replace(NEAR, () => { nearMe = true; return " "; });

  let cidade = "";
  for (const city of [...cities].sort((a, b) => b.length - a.length)) {
    const name = plainWords(city.split(",")[0]);
    const box = { value: text };
    if (name.trim().length >= 3 && cut(box, name) && !cidade) cidade = city;
    text = box.value;
  }

  let categoria = "";
  for (const category of categories) {
    const folded = plainWords(category).trim();
    const words = new Set([folded, singular(folded), ...(CATEGORY_WORDS[folded] ?? [])]);
    for (const word of [...words].sort((a, b) => b.length - a.length)) {
      const box = { value: text };
      if (word && cut(box, ` ${word} `) && !categoria) categoria = category;
      text = box.value;
    }
  }

  const topics: Topic[] = [];
  for (const topic of TOPICS) {
    for (const word of [...topic.words].sort((a, b) => b.length - a.length)) {
      const box = { value: text };
      if (cut(box, ` ${word} `) && !topics.includes(topic)) topics.push(topic);
      text = box.value;
    }
  }
  const specific = topics.filter(topic => !topic.generic);
  const topic = specific.length ? specific : topics;

  const leftover = text.trim().split(" ").filter(word => word && !STOPWORDS.has(word) && !(word.length < 2 && !/\d/.test(word)));
  const unknown = leftover.filter(looksLikeWord);
  const understoodSomething = periodo !== "todos" || Boolean(dia) || gratis || nearMe || Boolean(preco || cidade || categoria || topics.length);
  if (!unknown.length && !understoodSomething && leftover.length) return { kind: "off-topic" };

  const build = (q: string, termos: readonly string[], period: Period = periodo, askedDay = dia): SearchIntent => {
    const base = { q, termos: [...termos].slice(0, 6), periodo: period, dia: askedDay, categoria, cidade, gratis, preco: gratis ? "" : preco, nearMe };
    return { ...base, understood: describeIntent(base) };
  };
  if (!needsAi && topic.length <= 1 && unknown.length === 0) return { kind: "intent", intent: build(topic[0]?.q ?? "", topic[0]?.termos ?? []) };
  if (!needsAi && topic.length === 0 && unknown.length === 1) return { kind: "intent", intent: build(originalWord(query, unknown[0]), []) };
  // Best effort without the AI: the topic or the first unknown word as keyword, the other words as alternatives.
  const words = unknown.map(word => originalWord(query, word));
  const keywords = words.filter(word => !notKeyword(word));
  const q = topic[0]?.q ?? keywords[0] ?? "";
  const termos = q ? [...(topic[0]?.termos ?? []), ...topic.slice(1).map(item => item.q), ...keywords.filter(word => word !== q)] : [];
  // A date the code could not read ("feriado", "em janeiro") is within the coming days: the closest period the filters have.
  const uniqueTerms = Array.from(new Set(termos));
  const intent = build(q, uniqueTerms, asksDate && periodo === "todos" && !dia ? "mes" : periodo);
  // Without the AI a leftover weekday followed by a city ("festa sexta campinas") is the day; followed by any other
  // word ("show quinta sertaneja") it may be a name, so it keeps "este mês" like any other date it could not read.
  // The fallback never widens to "todos" when the text asked for a date.
  const leftDate = !dia && DATE_WORD.test(day.text);
  const cityWords = new Set(cities.map(city => plainWords(city.split(",")[0]).trim().split(" ")[0]).filter(Boolean));
  const looseDay = leftDate ? findSearchDay(day.text, now, query, { followedBy: cityWords }).dia : "";
  const fallback = looseDay ? build(q, uniqueTerms, "todos", looseDay)
    : build(q, uniqueTerms, (asksDate || leftDate) && periodo === "todos" && !dia ? "mes" : periodo);
  return { kind: "partial", intent, fallback, unknown: words };
}
