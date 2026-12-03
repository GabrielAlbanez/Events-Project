// Busca com IA da home: etapas antes da IA (leitura local, cache, uma resposta por pedido simultâneo, busca aproximada).
// Offline: IA e banco são falsos. Confere que só pedidos novos e difíceis gastam a cota da IA.
const assert = require("node:assert/strict");
const load = require("./ai-events-test-loader.cjs")();

const { understandSearch, searchCacheText } = load("lib/ai/searchLocal.ts");
const service = load("lib/ai/service.ts");
const NOW = new Date("2030-03-06T15:00:00Z");
const ENV = { GEMINI_API_KEY: "test-key-not-real" };
const CATS = ["Outros", "Cultura", "Tecnologia", "Música"];
const CITIES = ["Campinas, SP", "Valinhos, SP"];

/** Banco em memória com as tabelas usadas pela busca. */
function memoryDb() {
  const tokens = [], cache = new Map(), usage = new Map();
  const matches = (row, where = {}) => Object.entries(where).every(([k, v]) => v && typeof v === "object" && !(v instanceof Date)
    ? Object.entries(v).every(([op, x]) => op === "startsWith" ? String(row[k]).startsWith(x) : op === "lt" ? row[k] < x : true) : row[k] === v);
  return {
    cache, usage,
    verificationToken: {
      count: async ({ where }) => tokens.filter(t => matches(t, where)).length,
      create: async ({ data }) => { tokens.push(data); return data; },
      deleteMany: async ({ where }) => { for (let i = tokens.length - 1; i >= 0; i--) if (matches(tokens[i], where)) tokens.splice(i, 1); return {}; },
    },
    aiSearchCache: {
      findUnique: async ({ where }) => cache.get(where.key) ?? null,
      upsert: async ({ where, create, update }) => { cache.set(where.key, { hits: 0, ...(cache.get(where.key) ?? create), ...update }); },
      update: async ({ where }) => { const row = cache.get(where.key); if (row) row.hits++; },
      deleteMany: async ({ where }) => { for (const [key, row] of cache) if (row.expiresAt < where.expiresAt.lt) cache.delete(key); },
    },
    aiUsage: {
      upsert: async ({ where }) => { const key = where.day_feature_provider_outcome.feature; usage.set(key, (usage.get(key) ?? 0) + 1); },
      findMany: async () => [],
    },
  };
}
const intentFor = q => ({ q: "ia:" + q.slice(0, 20), termos: [], periodo: "todos", categoria: "", cidade: "", gratis: false, preco: "", nearMe: false, understood: "ia" });

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test("local.understands-common-requests", () => {
  const read = q => understandSearch(q, CATS, CITIES);
  const party = read("Festas universitárias neste fim de semana");
  assert.equal(party.kind, "intent");
  assert.equal(party.intent.q, "universitária");
  assert.equal(party.intent.periodo, "fim-de-semana");
  assert.ok(party.intent.termos.includes("atlética"));
  const free = read("Eventos gratuitos em Campinas");
  assert.deepEqual([free.kind, free.intent.cidade, free.intent.gratis, free.intent.q], ["intent", "Campinas, SP", true, ""]);
  assert.equal(read("Eventos de tecnologia").intent.categoria, "Tecnologia");
  const samba = read("Samba no sábado, até 50 reais");
  assert.deepEqual([samba.kind, samba.intent.q, samba.intent.periodo, samba.intent.preco], ["intent", "samba", "fim-de-semana", "50"]);
  const near = read("Algo grátis perto de mim");
  assert.deepEqual([near.kind, near.intent.gratis, near.intent.nearMe], ["intent", true, true]);
  assert.equal(read("balada hoje à noite em Valinhos").intent.periodo, "hoje");
  assert.equal(read("shows de graça").intent.categoria, "Música");
  assert.equal(read("Watari").intent.q, "Watari", "uma palavra desconhecida vira a palavra-chave, como foi escrita");
  assert.equal(read("Festas universitárias neste fim de semana").intent.understood, "universitária · fim de semana");
});

test("local.refuses-what-is-not-a-search", () => {
  for (const q of ["qual a capital da França", "asdfgh", "kkkkk", "hahaha", "oi", "boa noite", "resolva 2x + 3 = 7", "me conta uma piada", "receita de bolo"]) {
    assert.equal(understandSearch(q, CATS, CITIES).kind, "off-topic", q);
  }
  for (const q of ["festa boa noite em Campinas", "curso de SQL", "show do Djavan", "dj hoje"]) {
    assert.notEqual(understandSearch(q, CATS, CITIES).kind, "off-topic", q);
  }
});

test("local.leaves-hard-requests-to-the-ai", () => {
  for (const q of ["lugar pra levar minha namorada sábado", "eventos amanhã", "sexta à noite", "rolê barato pra universitário", "teatro infantil domingo", "curso de SQL"]) {
    assert.equal(understandSearch(q, CATS, CITIES).kind, "partial", q);
  }
  const tomorrow = understandSearch("eventos amanhã", CATS, CITIES);
  assert.equal(tomorrow.intent.q, "", "data não vira palavra-chave");
  assert.equal(tomorrow.intent.periodo, "mes", "um dia específico cai nos próximos dias");
  assert.equal(searchCacheText("Samba, SÁBADO!"), "samba sabado");
});

test("service.local-and-off-topic-spend-nothing", async () => {
  const db = memoryDb();
  let asked = 0;
  const deps = { db, env: ENV, now: () => NOW, ai: { searchIntent: async q => { asked++; return intentFor(q); } } };
  const ok = await service.searchWithAi("k", "Festas universitárias neste fim de semana", CATS, deps, CITIES);
  assert.equal(ok.data.q, "universitária");
  assert.match((await service.searchWithAi("k", "qual a capital da França", CATS, deps, CITIES)).error, /só ajudo/);
  assert.equal(asked, 0);
  assert.equal(db.usage.get("search-local"), 1);
  assert.equal(db.usage.get("search-blocked"), 1);
  assert.equal(await db.verificationToken.count({ where: {} }), 0, "nenhuma cota consumida");
});

test("service.cache-answers-repeated-requests", async () => {
  const db = memoryDb();
  let asked = 0;
  const deps = { db, env: ENV, now: () => NOW, ai: { searchIntent: async q => { asked++; return intentFor(q); } } };
  const first = await service.searchWithAi("a", "lugar pra levar minha namorada sábado", CATS, deps, CITIES);
  const second = await service.searchWithAi("b", "Lugar pra levar minha namorada, SÁBADO!", [...CATS].reverse(), deps, CITIES);
  assert.equal(asked, 1, "mesmo pedido (com outra escrita e ordem das categorias) não chama a IA de novo");
  assert.deepEqual(second.data, first.data);
  assert.equal(db.usage.get("search-cache"), 1);
  await service.searchWithAi("c", "lugar pra levar minha namorada sábado", ["Outros"], deps, CITIES);
  assert.equal(asked, 2, "outras categorias da agenda: outra resposta");
  // Pedido fora do tema, entendido pela IA, também fica guardado.
  deps.ai.searchIntent = async () => { asked++; return "off-topic"; };
  for (let i = 0; i < 3; i++) assert.match((await service.searchWithAi("d", "como consertar minha geladeira velha", CATS, deps, CITIES)).error, /só ajudo/);
  assert.equal(asked, 3);
});

test("service.simultaneous-requests-share-one-answer", async () => {
  const db = memoryDb();
  let asked = 0;
  const deps = { db, env: ENV, now: () => NOW, ai: { searchIntent: async q => { asked++; await new Promise(r => setTimeout(r, 30)); return intentFor(q); } } };
  const results = await Promise.all(Array.from({ length: 50 }, (_, i) => service.searchWithAi("u" + i, "rolê barato pra universitário", CATS, deps, CITIES)));
  assert.equal(asked, 1, "50 pessoas ao mesmo tempo: uma chamada");
  assert.ok(results.every(r => r.ok && r.data.q === results[0].data.q));
});

test("service.without-ai-the-search-still-works", async () => {
  const db = memoryDb();
  const down = { db, env: ENV, now: () => NOW, ai: { searchIntent: async () => null } };
  const r = await service.searchWithAi("k", "rolê barato pra universitário", CATS, down, CITIES);
  assert.equal(r.ok, true);
  assert.equal(r.data.q, "universitária");
  assert.equal(db.usage.get("search-fallback"), 1);
  assert.equal(db.cache.size, 0, "falha da IA não fica guardada");
  const off = await service.searchWithAi("k", "lugar pra levar minha namorada sábado", CATS, { db, env: {}, now: () => NOW }, CITIES);
  assert.equal(off.ok, true, "IA desligada: busca aproximada");
  assert.equal(off.data.periodo, "fim-de-semana");
  const broken = { db, env: ENV, now: () => NOW, ai: { searchIntent: async () => { throw new Error("rede"); } } };
  assert.equal((await service.searchWithAi("k", "samba com amigos antigos", CATS, broken, CITIES)).ok, true);
});

test("service.cache-entries-are-checked", async () => {
  const db = memoryDb();
  let asked = 0;
  const deps = { db, env: ENV, now: () => NOW, ai: { searchIntent: async q => { asked++; return intentFor(q); } } };
  const key = service.searchCacheKey("lugar pra levar minha namorada sábado", CATS, CITIES);
  db.cache.set(key, { intent: { q: 3 }, expiresAt: new Date(NOW.getTime() + 1000) });
  await service.searchWithAi("k", "lugar pra levar minha namorada sábado", CATS, deps, CITIES);
  assert.equal(asked, 1, "registro inválido é ignorado");
  db.cache.get(key).expiresAt = new Date(NOW.getTime() - 1);
  await service.searchWithAi("k", "lugar pra levar minha namorada sábado", CATS, deps, CITIES);
  assert.equal(asked, 2, "registro vencido é perguntado de novo");
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log("PASS", name); } catch (error) { failed++; console.log("FAIL", name + ":", error.message); }
  }
  if (failed) { console.log(`FAIL: ${failed} de ${tests.length}`); process.exit(1); }
  console.log(`PASS: busca com IA em etapas (${tests.length})`);
})();
