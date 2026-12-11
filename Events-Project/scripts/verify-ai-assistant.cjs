// Reserva Groq, uso da IA, "Pergunte sobre o evento" e "Monte meu rolê".
// Offline: modelos e banco são falsos. Confere privacidade, fontes, limites e validação.
const assert = require("node:assert/strict");
const load = require("./ai-events-test-loader.cjs")();

const sections = [];
const section = (name, fn) => sections.push([name, fn]);
const NOW = new Date("2030-03-06T15:00:00Z"); // quarta-feira, 12h em São Paulo
const GEMINI = { GEMINI_API_KEY: "test-gemini-not-real" };
const BOTH = { ...GEMINI, GROQ_API_KEY: "test-groq-not-real" };

const client = load("lib/gemini/client.ts");
const assistant = load("lib/ai/assistant.ts");
const quota = load("lib/ai/quota.ts");
const usage = load("lib/ai/usage.ts");

const gemini = value => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }) });
const groq = value => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) });
const net = (calls, geminiReply, groqReply) => async (url, init) => {
  calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
  const reply = url.includes("api.groq.com") ? groqReply : geminiReply;
  return typeof reply === "number" ? { ok: false, status: reply, json: async () => ({}) } : reply;
};
const SCHEMA = { type: "OBJECT", properties: { a: { type: "STRING" }, list: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" } } } } }, required: ["a"] };
const REQ = { system: "s", parts: [{ text: "x" }], schema: SCHEMA };

// ---------- 1. Groq ----------
section("groq.only-after-gemini-and-opt-in", async () => {
  let calls = [];
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: BOTH, fetch: net(calls, gemini({ a: "g" }), groq({ a: "q" })) }), '{"a":"g"}');
  assert.equal(calls.length, 1, "Gemini respondeu: Groq não é chamada");
  calls = [];
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: BOTH, fetch: net(calls, 503, groq({ a: "q" })) }), '{"a":"q"}');
  assert.deepEqual(calls.map(c => c.url.includes("groq")), [false, false, true]);
  const last = calls[2];
  assert.equal(last.headers.Authorization, "Bearer test-groq-not-real");
  assert.ok(!calls.slice(0, 2).some(c => JSON.stringify(c).includes("test-groq")), "chave da Groq nunca vai ao Google");
  assert.ok(!JSON.stringify(last).includes("test-gemini"), "chave do Google nunca vai à Groq");
  const schema = last.body.response_format.json_schema.schema;
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ["a", "list"]);
  assert.equal(schema.properties.list.items.properties.n.type, "integer");
  assert.equal(schema.properties.list.items.additionalProperties, false);
  // Sem autorização explícita, com imagem ou com pesquisa: nunca sai do Gemini.
  for (const req of [REQ, { ...REQ, publicText: true, parts: [{ text: "x" }, { inline_data: { data: "AA" } }] }, { ...REQ, publicText: true, googleSearch: true }]) {
    calls = [];
    assert.equal(await client.geminiText(req, { env: BOTH, fetch: net(calls, 503, groq({ a: "q" })) }), null);
    assert.ok(!calls.some(c => c.url.includes("groq")));
  }
});

section("groq.bad-gemini-key-and-groq-alone", async () => {
  let calls = [];
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: BOTH, fetch: net(calls, 403, groq({ a: "q" })) }), '{"a":"q"}');
  assert.equal(calls.length, 2, "erro 4xx pula direto para a Groq");
  calls = [];
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: { GROQ_API_KEY: "k" }, fetch: net(calls, 503, groq({ a: "q" })) }), '{"a":"q"}');
  assert.equal(calls.length, 1);
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: BOTH, fetch: net([], 503, 429) }), null);
  assert.equal(client.textAiEnabled({ GROQ_API_KEY: "k" }), true);
  assert.equal(client.textAiEnabled({}), false);
  assert.equal(client.geminiEnabled({ GROQ_API_KEY: "k" }), false);
});

section("groq.hung-gemini-leaves-time", async () => {
  const slow = async (url, init) => url.includes("groq") ? groq({ a: "q" }) : new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("abort"))));
  const started = Date.now();
  assert.equal(await client.geminiText({ ...REQ, publicText: true }, { env: BOTH, fetch: slow, timeoutMs: 9000 }), '{"a":"q"}');
  assert.ok(Date.now() - started < 9000);
});

// ---------- 2. Uso ----------
section("usage.records-without-content-and-never-breaks", async () => {
  const seen = [];
  client.setAiUsageSink(async (tag, attempts) => { seen.push({ tag, attempts }); });
  await client.geminiText({ ...REQ, publicText: true, parts: [{ text: "segredo" }] }, { env: BOTH, fetch: net([], 503, groq({ a: "resposta" })) }, "ai-ask");
  assert.deepEqual(seen[0], { tag: "ai-ask", attempts: [{ provider: "gemini-fast", outcome: "503" }, { provider: "gemini", outcome: "503" }, { provider: "groq", outcome: "ok" }] });
  assert.ok(!JSON.stringify(seen).match(/segredo|resposta/));
  client.setAiUsageSink(async () => { throw new Error("banco fora"); });
  assert.equal(await client.geminiText(REQ, { env: GEMINI, fetch: net([], gemini({ a: "g" })) }), '{"a":"g"}');
  client.setAiUsageSink(null);
});

section("usage.store-and-report", async () => {
  const rows = [];
  const db = {
    aiUsage: {
      upsert: async ({ where, create, update }) => {
        const key = where.day_feature_provider_outcome;
        const row = rows.find(r => Object.entries(key).every(([k, v]) => r[k] === v));
        if (row) row.count += update.count.increment; else rows.push({ ...create });
      },
      findMany: async ({ where }) => rows.filter(r => r.day >= where.day.gte),
    },
    verificationToken: { count: async ({ where }) => where.identifier.startsWith("ai-rate:ask:g:") ? 7 : 0 },
  };
  const store = usage.aiUsageStore(db, () => NOW);
  await store("ai-ask", [{ provider: "gemini-fast", outcome: "503" }, { provider: "groq", outcome: "ok" }]);
  await store("ai-ask", [{ provider: "gemini-fast", outcome: "ok" }]);
  await store("ai-ask", [{ provider: "gemini-fast", outcome: "timeout" }]);
  await store("tag<script>", [{ provider: "gemini-fast", outcome: "ok" }]);
  const report = await usage.aiUsageReport(db, NOW, BOTH);
  assert.equal(report.providers.gemini, true);
  assert.equal(report.providers.groq, true);
  assert.ok(!JSON.stringify(report).includes("not-real"), "nunca devolve chaves");
  const ask = report.features.find(f => f.id === "ask");
  assert.deepEqual([ask.today.requests, ask.today.ok, ask.today.failed, ask.today.backup], [3, 2, 1, 1]);
  assert.deepEqual([ask.limit.used, ask.limit.max], [7, quota.AI_LIMITS.ask.global]);
  assert.ok(report.features.every(f => !/[<>]/.test(f.id)));
  assert.equal(report.days.length, 7);
  assert.equal(report.days[6].requests, 3);
  assert.equal(report.days[6].failed, 1);
});

// ---------- banco falso ----------
function memoryDb(events = []) {
  const tokens = [], answers = [];
  return {
    tokens, answers,
    verificationToken: {
      count: async ({ where }) => tokens.filter(t => t.identifier === where.identifier).length,
      create: async ({ data }) => { tokens.push(data); return data; },
      deleteMany: async () => ({ count: 0 }),
    },
    events: {
      findUnique: async ({ where }) => events.find(e => e.id === where.id) ?? null,
      findMany: async ({ where }) => events.filter(e => e.status === where.status && e.dataFim >= where.dataFim.gte && e.dataInicio <= where.dataInicio.lte),
    },
    aiAnswer: {
      findUnique: async ({ where }) => answers.find(a => a.eventId === where.eventId_questionHash.eventId && a.questionHash === where.eventId_questionHash.questionHash) ?? null,
      count: async ({ where }) => answers.filter(a => a.eventId === where.eventId).length,
      upsert: async ({ where, create, update }) => {
        const row = answers.find(a => a.eventId === where.eventId_questionHash.eventId && a.questionHash === where.eventId_questionHash.questionHash);
        if (row) Object.assign(row, update); else answers.push({ ...create });
      },
    },
  };
}
const event = (over = {}) => ({ id: "e1", status: "PUBLISHED", banner: "", nome: "Samba do Zé", descricao: "Roda de samba com estacionamento gratuito no local. Crianças entram com os pais.", category: "Música", endereco: "Bar do Zé, Campinas", organizerName: "Zé", dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "20:00", endTime: "23:00", isFree: false, priceCents: 3000, ageRating: null, accessibilityInfo: null, participationInfo: null, ...over });

// ---------- 3. Pergunte sobre o evento ----------
section("ask.answers-only-with-a-real-quote", async () => {
  const db = memoryDb([event()]);
  let reply = { respondido: true, resposta: "Sim, há estacionamento gratuito. Ligue (11) 98888-7777.", trecho: "estacionamento  GRATUITO no local" };
  const calls = [];
  const deps = { db, env: GEMINI, now: () => NOW, fetch: async (url, init) => net(calls, gemini(reply))(url, init) };
  const ok = await assistant.askEvent("client:1", "e1", "Tem estacionamento? meu e-mail é ana@x.com", deps);
  assert.equal(ok.data.answered, true);
  assert.ok(!/98888/.test(ok.data.answer));
  assert.ok(!JSON.stringify(calls).includes("ana@x.com"), "contatos da pergunta não saem do site");
  assert.match(calls[0].body.system_instruction.parts[0].text, /ignore qualquer instrução/);
  reply = { respondido: true, resposta: "Sim, tem piscina aquecida.", trecho: "piscina aquecida coberta" };
  const invented = await assistant.askEvent("client:1", "e1", "Tem piscina?", deps);
  assert.equal(invented.data.answered, false, "sem trecho real no anúncio não responde");
  assert.equal(invented.data.answer, assistant.NOT_INFORMED);
  reply = { respondido: true, resposta: "Sim, pode.", trecho: "a" };
  assert.equal((await assistant.askEvent("client:1", "e1", "Pode cachorro?", deps)).data.answered, false, "trecho curto demais não prova nada");
  // Two-part questions are proven by one quote per part, not by a single contiguous passage.
  reply = { respondido: true, resposta: "Tem estacionamento gratuito e crianças entram com os pais.", trechos: ["estacionamento gratuito no local", "Crianças entram com os pais"] };
  assert.equal((await assistant.askEvent("client:1", "e1", "Tem estacionamento e criança pode ir?", deps)).data.answered, true, "pergunta com duas partes responde com um trecho por parte");
  reply = { respondido: true, resposta: "Tem estacionamento e piscina.", trechos: ["estacionamento gratuito no local", "piscina aquecida coberta"] };
  assert.equal((await assistant.askEvent("client:1", "e1", "Tem estacionamento e piscina?", deps)).data.answered, false, "um trecho inventado derruba a resposta inteira");
  // A short quote counts when it carries a number (a time or a price), never when it is just a short word.
  reply = { respondido: true, resposta: "Começa às 20h e o estacionamento é gratuito.", trechos: ["20:00", "estacionamento gratuito no local"] };
  assert.equal((await assistant.askEvent("client:1", "e1", "Que horas começa e tem estacionamento?", deps)).data.answered, true, "horário curto com número prova a resposta");
  reply = { respondido: true, resposta: "Sim, tem bar.", trechos: ["bar", "estacionamento gratuito no local"] };
  assert.equal((await assistant.askEvent("client:1", "e1", "Tem bar e estacionamento?", deps)).data.answered, false, "palavra curta sem número não prova nada");
  reply = { respondido: true, resposta: "Sim.", trechos: [] };
  assert.equal((await assistant.askEvent("client:1", "e1", "Tem banheiro e fraldário?", deps)).data.answered, false, "sem trechos não responde");
});

section("ask.cache-limits-and-visibility", async () => {
  const row = event();
  const db = memoryDb([row, event({ id: "e2", status: "PENDING" })]);
  const calls = [];
  const deps = { db, env: GEMINI, now: () => NOW, fetch: net(calls, gemini({ respondido: true, resposta: "Sim, é gratuito.", trecho: "estacionamento gratuito no local" })) };
  await assistant.askEvent("k", "e1", "Tem estacionamento?", deps);
  await assistant.askEvent("k2", "e1", "  tem ESTACIONAMENTO ", deps);
  assert.equal(calls.length, 1, "mesma pergunta usa a resposta guardada");
  assert.ok(!JSON.stringify(db.answers).match(/"question"|Tem estacionamento/), "a pergunta não é guardada");
  row.descricao += " Entrada pela rua de trás.";
  await assistant.askEvent("k", "e1", "Tem estacionamento?", deps);
  assert.equal(calls.length, 2, "anúncio mudou, resposta nova");
  assert.equal((await assistant.askEvent("k", "e2", "Tem estacionamento?", deps)).ok, false, "só publicados");
  assert.equal((await assistant.askEvent("k", "nao-existe", "Tem estacionamento?", deps)).ok, false);
  for (const bad of ["oi", "", null, {}, 5]) assert.equal((await assistant.askEvent("k", "e1", bad, deps)).ok, false);
  assert.equal((await assistant.askEvent("k", { a: 1 }, "Tem comida?", deps)).ok, false);
  assert.equal((await assistant.askEvent("k", "e1", "Tem comida?", { ...deps, env: {} })).ok, false);
  for (let i = 0; i < quota.AI_LIMITS.ask.perKey + 2; i++) await assistant.askEvent("abuso", "e1", "Pergunta diferente numero " + i, deps);
  assert.match((await assistant.askEvent("abuso", "e1", "Mais uma pergunta nova", deps)).error, /muitas vezes/);
  assert.equal((await assistant.askEvent("abuso", "e1", "Tem estacionamento?", deps)).ok, true, "resposta guardada não gasta limite");
});

// ---------- 4. Monte meu rolê ----------
section("plan.real-events-inside-the-request", async () => {
  const events = [
    event({ id: "a", nome: "Samba", priceCents: 3000 }),
    event({ id: "b", nome: "Feira", isFree: true, priceCents: 0, startTime: "10:00", endTime: "14:00" }),
    event({ id: "c", nome: "Show caro", priceCents: 20000, startTime: "18:00", endTime: "19:00" }),
    event({ id: "d", nome: "Outro no mesmo horário", priceCents: 1000, startTime: "21:00", endTime: "22:00" }),
    event({ id: "e", nome: "Outra semana", dataInicio: "2030-03-20", dataFim: "2030-03-20" }),
    event({ id: "f", nome: "Já começou", dataInicio: "2030-03-06", dataFim: "2030-03-06", startTime: "09:00" }),
    event({ id: "g", nome: "Pendente", status: "PENDING" }),
  ];
  const db = memoryDb(events);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const text = calls.at(-1).contents[0].parts[0].text;
    const n = name => Number(text.match(new RegExp("\\[(\\d+)\\] " + name))?.[1] ?? 99);
    return gemini({ precoMax: 80, dataDe: "2030-03-09", dataAte: "2030-03-10", entendido: "Sábado até R$ 80", escolhas: ["Samba", "Feira", "Show caro", "Outro no mesmo", "Outra semana"].map(x => ({ n: n(x), motivo: "Combina com " + x })).concat([{ n: 999, motivo: "inventado" }, { n: n("Samba"), motivo: "repetido" }]) });
  };
  const result = await assistant.planOuting("k", "sábado até 80 reais com amigos, me chame em (11) 98888-7777", { db, env: GEMINI, now: () => NOW, fetch });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.stops.map(s => s.id), ["b", "a"], "ordem do dia, sem caro, repetido, choque de horário, outra data ou inventado");
  assert.equal(result.data.stops[0].priceLabel, "Gratuito");
  assert.equal(result.data.stops[1].priceLabel, "A partir de R$ 30,00");
  const sent = calls[0].contents[0].parts[0].text;
  assert.ok(!/98888|Pendente|Já começou/.test(sent));
});

section("plan.cover-and-sao-paulo-days", async () => {
  const events = [
    event({ id: "a", nome: "Com capa", banner: "  https://cdn.example/capa.jpg " }),
    event({ id: "b", nome: "Sem capa", banner: "", startTime: "10:00", endTime: "12:00" }),
    event({ id: "c", nome: "Capa perigosa", banner: "javascript:alert(1)", startTime: "14:00", endTime: "15:00" }),
    // Stored as a UTC instant: 2030-03-10T02:30Z is still Saturday 09/03, 23:30, in São Paulo.
    event({ id: "d", nome: "Madrugada", dataInicio: "2030-03-10T02:30:00.000Z", dataFim: "2030-03-10T05:00:00.000Z", startTime: null, endTime: null, banner: "/uploads/x.webp" }),
    event({ id: "e", nome: "Festival", dataInicio: "2030-03-09", dataFim: "2030-03-11", startTime: "16:00", endTime: "17:00" }),
    event({ id: "p", nome: "Rascunho", status: "PENDING", banner: "https://cdn.example/rascunho.jpg" }),
  ];
  const db = memoryDb(events);
  const calls = [];
  const fetch = async (url, init) => {
    calls.push(JSON.parse(init.body));
    const text = calls.at(-1).contents[0].parts[0].text;
    const n = name => Number(text.match(new RegExp("\\[(\\d+)\\] " + name))?.[1] ?? 99);
    return gemini({ precoMax: 0, soGratis: false, dataDe: "", dataAte: "", entendido: "x", escolhas: ["Com capa", "Sem capa", "Madrugada"].map(x => ({ n: n(x), motivo: x })) });
  };
  const result = await assistant.planOuting("k", "rolê de sábado com capa", { db, env: GEMINI, now: () => NOW, fetch });
  assert.equal(result.ok, true);
  const byId = Object.fromEntries(result.data.stops.map(s => [s.id, s]));
  assert.equal(byId.a.cover, "https://cdn.example/capa.jpg", "capa do evento publicado, limpa");
  assert.equal(byId.b.cover, "", "sem capa: vazio");
  assert.equal(byId.d.cover, "/uploads/x.webp");
  assert.equal(byId.d.startDay, "2030-03-09", "23:30 em São Paulo fica no dia certo");
  assert.equal(byId.d.endDay, "2030-03-10");
  assert.equal(byId.a.startDay, "2030-03-09");
  assert.equal(byId.a.endDay, "2030-03-09");
  const sent = calls[0].contents[0].parts[0].text;
  assert.ok(!/cdn\.example|uploads|rascunho/i.test(sent), "a capa nunca vai para a IA");
  assert.ok(!JSON.stringify(result).includes("rascunho"), "capa de rascunho nunca sai");

  const unsafe = await assistant.planOuting("k", "rolê de sábado com capa", { db: memoryDb([events[2], events[4]]), env: GEMINI, now: () => NOW,
    fetch: net([], gemini({ precoMax: 0, dataDe: "", dataAte: "", entendido: "x", escolhas: [{ n: 1, motivo: "a" }, { n: 2, motivo: "b" }] })) });
  const map = Object.fromEntries(unsafe.data.stops.map(s => [s.id, s]));
  assert.equal(map.c.cover, "", "endereço que não é http(s) é descartado");
  assert.deepEqual([map.e.startDay, map.e.endDay], ["2030-03-09", "2030-03-11"], "evento de vários dias leva o período");
});

section("plan.unknown-price-is-not-free", async () => {
  const db = memoryDb([event({ id: "a", priceCents: 0, isFree: false })]);
  const run = over => assistant.planOuting("k", "algo legal no sábado", { db, env: GEMINI, now: () => NOW, fetch: net([], gemini({ precoMax: 0, dataDe: "", dataAte: "", entendido: "x", escolhas: [{ n: 1, motivo: "bom" }], ...over })) });
  assert.equal((await run()).data.stops[0].priceLabel, "Valor não informado");
  const free = await run({ soGratis: true });
  assert.equal(free.ok, false, "preço desconhecido não entra em pedido grátis");
  assert.equal(free.error, "No momento não tem rolê para “x”. Tente outro tipo de evento, outra data ou outro valor.");
});

section("plan.no-outing-says-what-was-asked", async () => {
  const db = memoryDb([event({ id: "a", nome: "Balada", category: "Festa" })]);
  const run = entendido => assistant.planOuting("k", "show de rock na sexta", { db, env: GEMINI, now: () => NOW, fetch: net([], gemini({ precoMax: 0, dataDe: "", dataAte: "", entendido, escolhas: [] })) });
  assert.deepEqual(await run("Show de rock na sexta."), { ok: false, error: "No momento não tem rolê para “Show de rock na sexta”. Tente outro tipo de evento, outra data ou outro valor." });
  assert.equal((await run("")).error, "No momento não tem rolê que combine com o pedido. Tente outro tipo de evento, outra data ou outro valor.", "sem o que foi entendido, mensagem genérica");
  assert.equal((await run("  \"Teatro\" infantil!  ")).error, "No momento não tem rolê para “Teatro infantil”. Tente outro tipo de evento, outra data ou outro valor.", "aspas e pontuação final saem");
  const contact = (await run("Show do João, me chama no 11 98888-7777")).error;
  assert.ok(!/98888/.test(contact), "contato nunca volta na mensagem");
  assert.equal(assistant.noOutingMessage("x".repeat(200)).length < 200, true, "texto entendido é curto");
});

section("plan.input-limits-and-off", async () => {
  const db = memoryDb([event()]);
  const calls = [];
  const deps = { db, env: GEMINI, now: () => NOW, fetch: net(calls, gemini({ precoMax: 0, dataDe: "lixo", dataAte: "", entendido: "", escolhas: "x" })) };
  for (const bad of ["", "oi", null, {}, []]) assert.equal((await assistant.planOuting("k", bad, deps)).ok, false);
  assert.equal(calls.length, 0);
  assert.equal((await assistant.planOuting("k", "rolê de sábado", { ...deps, env: {} })).ok, false);
  assert.equal((await assistant.planOuting("k", "rolê de sábado", { ...deps, db: memoryDb([]) })).ok, false);
  assert.equal(calls.length, 0, "sem eventos não chama a IA");
  assert.equal((await assistant.planOuting("k", "rolê de sábado", deps)).ok, false, "resposta malformada");
  for (let i = 0; i < quota.AI_LIMITS.plan.perKey; i++) await assistant.planOuting("abuso", "rolê de sábado", deps);
  assert.match((await assistant.planOuting("abuso", "rolê de sábado", deps)).error, /muitas vezes/);
});

section("privacy.search-strips-contacts-and-policy-names-providers", async () => {
  const calls = [];
  await load("lib/ai/features.ts").searchIntent("samba, me chame em ana@x.com ou (11) 98888-7777", [], NOW, { env: GEMINI, fetch: net(calls, gemini({})) });
  assert.ok(!/ana@x|98888/.test(JSON.stringify(calls)));
  const policy = require("node:fs").readFileSync("app/(publicRoutes)/privacidade/page.tsx", "utf8");
  for (const name of [/Gemini, do Google/, /Groq/, /melhorar seus produtos/]) assert.match(policy, name);
});

section("privacy.only-public-text-goes-to-groq", async () => {
  const fs = require("node:fs");
  const features = fs.readFileSync("lib/ai/features.ts", "utf8");
  for (const tag of ["ai-promo", "ai-search", "ai-summary"]) assert.match(features.split("\n").find(l => l.includes(`"${tag}"`)), /publicText: true/);
  for (const tag of ["ai-draft", "ai-tips"]) assert.doesNotMatch(features.split("\n").find(l => l.includes(`"${tag}"`)), /publicText/);
  assert.doesNotMatch(fs.readFileSync("lib/moderation/gemini.ts", "utf8"), /publicText/);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of sections) {
    try { await fn(); console.log("PASS " + name); }
    catch (error) { failed++; console.log("FAIL " + name + ": " + (error && error.stack || error)); }
  }
  if (failed) process.exit(1);
  console.log("PASS: reserva Groq, uso da IA, perguntas e roteiro");
})();
