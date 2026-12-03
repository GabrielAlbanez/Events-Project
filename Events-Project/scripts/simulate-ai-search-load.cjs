// Simulação de carga da busca com IA da home: N pessoas ao mesmo tempo, cada uma fazendo algumas perguntas.
// Usa o código real (lib/ai/service.ts e lib/ai/quota.ts) com banco em memória e uma IA falsa que só conta as chamadas.
// Compara o fluxo anterior (toda pergunta válida ia para a IA) com o fluxo em etapas.
// Uso: node scripts/simulate-ai-search-load.cjs [pessoas=200] [perguntas=3]
const load = require("./ai-events-test-loader.cjs")();
const service = load("lib/ai/service.ts");
const { consumeAiQuota, AI_LIMITS } = load("lib/ai/quota.ts");
const { guardSearch } = load("lib/ai/searchGuard.ts");

const PEOPLE = Number(process.argv[2]) || 200;
const QUESTIONS = Number(process.argv[3]) || 3;
const AI_LATENCY_MS = 700;
const NOW = new Date("2026-12-05T15:00:00Z"); // sábado à tarde
const ENV = { GEMINI_API_KEY: "simulacao-sem-chave-real" };
const CATS = ["Outros", "Cultura", "Tecnologia", "Música", "Gastronomia", "Esportes"];
const CITIES = ["Campinas, SP", "Valinhos, SP", "Paulínia, SP", "Sumaré, SP", "Hortolândia, SP"];

// Sorteio com semente fixa: a mesma execução sempre gera as mesmas perguntas.
let seed = 20261203;
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // mulberry32
const pick = list => list[Math.floor(random() * list.length)];

// Mistura de perguntas (premissa, ajustável): o que um visitante típico digita na caixa da home.
const CHIPS = ["Festas universitárias neste fim de semana", "Eventos gratuitos em Campinas", "Eventos de tecnologia"];
const TOPICS = ["samba", "balada", "festa universitária", "show", "teatro", "stand up", "rock", "sertanejo", "pagode", "eletrônica", "feira", "cinema", "corrida", "palestra", "workshop", "tecnologia", "comida", "exposição", "festa", "infantil", "jazz", "funk", "happy hour", ""];
const PERIODS = ["hoje", "sábado", "fim de semana", "este mês", "hoje à noite", "domingo", ""];
const PLACES = ["em Campinas", "em Valinhos", "em Paulínia", "perto de mim", "", ""];
const PRICES = ["grátis", "até 50 reais", "de graça", "", "", ""];
const STARTS = ["", "eventos de", "quero", "o que tem de", "tem", "quais", "procuro"];
const COMMON_HARD = [
  "lugar pra levar minha namorada sábado", "algo tranquilo pra fazer com a família domingo", "rolê barato pra universitário",
  "show de banda cover anos 80", "evento pet friendly", "programa romântico à noite", "eventos amanhã", "sexta à noite tem o que",
  "coisas para fazer sozinho hoje", "festa à fantasia", "evento com open bar", "aula de dança de salão", "encontro de carros antigos",
  "brechó e vinil", "torneio de videogame", "sarau de poesia", "degustação de café especial", "luau na praia", "trilha ecológica",
  "noite de jogos de tabuleiro", "show acústico barato", "evento LGBT", "karaokê com amigos", "piquenique no parque", "mostra de cinema francês",
];
const NAMES = ["Watari", "Budu", "Alma Grey", "Vila Destro", "Icamp", "Taquaral", "Cambuí", "Barão Geraldo", "Unicamp", "Puc"];
const ODD = ["qual a capital da França", "asdfgh", "kkkkkk", "oi", "me conta uma piada", "como consertar minha geladeira", "resolva 2x + 3 = 7"];

function question() {
  const roll = random();
  if (roll < 0.30) return pick(CHIPS);
  if (roll < 0.70) return [pick(STARTS), pick(TOPICS), pick(PERIODS), pick(PLACES), pick(PRICES)].filter(Boolean).join(" ").trim() || "eventos hoje";
  if (roll < 0.85) return pick(COMMON_HARD);
  if (roll < 0.97) return `${pick(COMMON_HARD)} ${pick(NAMES)} ${Math.floor(random() * 1000)}`; // único: nunca repete
  return pick(ODD);
}

function memoryDb() {
  const counts = new Map(), owner = new Map(), cache = new Map(), usage = new Map();
  return {
    usage,
    verificationToken: {
      count: async ({ where }) => counts.get(where.identifier) ?? 0,
      create: async ({ data }) => { counts.set(data.identifier, (counts.get(data.identifier) ?? 0) + 1); owner.set(data.token, data.identifier); },
      deleteMany: async ({ where }) => { for (const token of where.token?.in ?? []) { const id = owner.get(token); if (id) { counts.set(id, counts.get(id) - 1); owner.delete(token); } } return {}; },
    },
    aiSearchCache: {
      findUnique: async ({ where }) => cache.get(where.key) ?? null,
      upsert: async ({ where, create, update }) => { cache.set(where.key, { ...(cache.get(where.key) ?? create), ...update }); },
      update: async () => ({}),
      deleteMany: async () => ({}),
    },
    aiUsage: {
      upsert: async ({ where }) => { const key = where.day_feature_provider_outcome.feature; usage.set(key, (usage.get(key) ?? 0) + 1); },
      findMany: async () => [],
    },
  };
}

function fakeAi(counter) {
  return async q => {
    counter.calls++;
    await new Promise(resolve => setTimeout(resolve, AI_LATENCY_MS));
    if (ODD.some(odd => q.toLowerCase().includes(odd.toLowerCase().slice(0, 8)))) return "off-topic";
    return { q: q.split(" ")[0], termos: [], periodo: "todos", categoria: "", cidade: "", gratis: false, preco: "", nearMe: false, understood: q.slice(0, 40) };
  };
}

/** Fluxo anterior: guarda → cota → IA, para toda pergunta válida. */
async function oldSearch(db, key, q, ai) {
  const guard = guardSearch(q);
  if (!guard.ok) return "guard";
  if (!await consumeAiQuota(db, "search", key, NOW)) return "limit";
  await ai(guard.q);
  return "ai";
}

async function run(label, questionsByPerson, ask) {
  const started = Date.now();
  const times = [];
  const outcomes = {};
  await Promise.all(questionsByPerson.map(async (list, person) => {
    await new Promise(resolve => setTimeout(resolve, random() * 200));
    for (const q of list) {
      const t = Date.now();
      const outcome = await ask("user:" + person, q);
      times.push(Date.now() - t);
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      await new Promise(resolve => setTimeout(resolve, random() * 300)); // tempo lendo o resultado
    }
  }));
  times.sort((a, b) => a - b);
  return { label, outcomes, ms: Date.now() - started, p50: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)] };
}

/** Quantas pessoas (cada uma com QUESTIONS perguntas) passam até a cota diária da busca acabar. */
async function capacity(makeAsk) {
  const db = memoryDb();
  const counter = { calls: 0 };
  const ask = makeAsk(db, counter);
  let person = 0;
  while (person < 50000) {
    for (let i = 0; i < QUESTIONS; i++) {
      const outcome = await ask("cap:" + person, question());
      if (outcome === "limit" || outcome === "limited") return { people: person, calls: counter.calls };
    }
    person++;
  }
  return { people: person, calls: counter.calls, unlimited: true };
}

(async () => {
  const questions = Array.from({ length: PEOPLE }, () => Array.from({ length: QUESTIONS }, question));
  const total = PEOPLE * QUESTIONS;
  const globalCap = AI_LIMITS.search.global;

  // 1) Fluxo anterior.
  const oldDb = memoryDb(), oldCounter = { calls: 0 };
  const oldAi = fakeAi(oldCounter);
  const before = await run("antes", questions, (key, q) => oldSearch(oldDb, key, q, oldAi));

  // 2) Fluxo em etapas (código real).
  const newDb = memoryDb(), newCounter = { calls: 0 };
  const deps = { db: newDb, env: ENV, now: () => NOW, ai: { searchIntent: fakeAi(newCounter) } };
  const after = await run("depois", questions, async (key, q) => {
    const calls = newCounter.calls;
    const fallbacks = (newDb.usage.get("search-fallback") ?? 0) + (newDb.usage.get("search-limited") ?? 0);
    const result = await service.searchWithAi(key, q, CATS, deps, CITIES);
    if ((newDb.usage.get("search-fallback") ?? 0) + (newDb.usage.get("search-limited") ?? 0) > fallbacks) return "fallback";
    if (newCounter.calls > calls) return "ai";
    return result.ok ? "sem-ia" : "recusada";
  });

  // 3) Quanto dura a cota diária (400 chamadas de IA para a busca) em cada fluxo.
  const capBefore = await capacity((db, counter) => { const ai = async () => { counter.calls++; return null; }; return (key, q) => oldSearch(db, key, q, ai); });
  const capAfter = await capacity((db, counter) => {
    const d = { db, env: ENV, now: () => NOW, ai: { searchIntent: async q => { counter.calls++; return { q: q.split(" ")[0], termos: [], periodo: "todos", categoria: "", cidade: "", gratis: false, preco: "", nearMe: false, understood: "x" }; } } };
    return async (key, q) => {
      const limited = db.usage.get("search-limited") ?? 0;
      await service.searchWithAi(key, q, CATS, d, CITIES);
      return (db.usage.get("search-limited") ?? 0) > limited ? "limited" : "ok";
    };
  });

  const u = newDb.usage;
  console.log(`\n${PEOPLE} pessoas ao mesmo tempo × ${QUESTIONS} perguntas = ${total} perguntas (cota diária da busca: ${globalCap} chamadas de IA)\n`);
  console.log("ANTES  (toda pergunta válida ia para a IA)");
  console.log(`  chamadas de IA: ${oldCounter.calls}   barradas pela cota ("limite atingido"): ${before.outcomes.limit ?? 0}   barradas pela guarda: ${before.outcomes.guard ?? 0}`);
  console.log(`  tempo de resposta: mediana ${before.p50} ms, 95% até ${before.p95} ms`);
  console.log("\nDEPOIS (etapas antes da IA)");
  console.log(`  chamadas de IA: ${newCounter.calls}`);
  console.log(`  entendidas sem IA: ${u.get("search-local") ?? 0}   reaproveitadas: ${u.get("search-cache") ?? 0}   barradas antes da IA: ${u.get("search-blocked") ?? 0}   aproximadas (sem cota): ${(u.get("search-limited") ?? 0) + (u.get("search-fallback") ?? 0)}`);
  console.log(`  tempo de resposta: mediana ${after.p50} ms, 95% até ${after.p95} ms`);
  console.log(`  economia: ${Math.round((1 - newCounter.calls / Math.max(1, oldCounter.calls)) * 100)}% menos chamadas de IA`);
  console.log("\nQUANTO DURA A COTA DIÁRIA (pessoas com 3 perguntas cada, até a IA da busca parar)");
  console.log(`  antes:  ${capBefore.people} pessoas`);
  console.log(`  depois: ${capAfter.unlimited ? "mais de " : ""}${capAfter.people} pessoas` + " (depois disso a busca continua, só que aproximada)\n");
})();
