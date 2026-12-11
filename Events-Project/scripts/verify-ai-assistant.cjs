// Reserva Groq, uso da IA, "Pergunte sobre o evento" e "Achar meu rolê".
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
  const tokens = [], answers = [], searches = new Map();
  return {
    tokens, answers, searches,
    aiSearchCache: {
      findUnique: async ({ where }) => searches.get(where.key) ?? null,
      upsert: async ({ where, create, update }) => { searches.set(where.key, { ...(searches.get(where.key) ?? create), ...("intent" in update ? update : {}) }); },
      update: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
    },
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

// ---------- 4. Achar meu rolê ----------
const filters = load("lib/ai/outingFilters.ts");
const ids = result => result.data.stops.map(s => s.id);
/** Every request sent to the model, as text. */
const spy = (calls, reply) => async (url, init) => { calls.push(init.body); return gemini(reply); };
const AI_FILTERS = { tipo: "", termos: [], dataDe: "", dataAte: "", horaDe: "", horaAte: "", precoMax: 0, soGratis: false };
const CAFE = { id: "cafe", nome: "Café com Empreendedoras RME Campinas - Icamp", category: "Negócios", descricao: "Encontro de empreendedoras para networking e troca de experiências. Café da manhã incluso.", dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "09:00", endTime: "11:00", isFree: true, priceCents: 0, endereco: "Icamp, Campinas" };

section("plan.university-weekend-uses-the-search-and-never-guesses-by-name", async () => {
  const events = [
    event(CAFE),
    event({ id: "calourada", nome: "Calourada Unicamp 2030", category: "Festa", descricao: "Recepção dos calouros.", startTime: "22:00", endTime: "04:00", priceCents: 3500 }),
    // Only the description says it is a university event.
    event({ id: "engenharia", nome: "Noite da Engenharia", category: "Outros", descricao: "Festa da Atlética de engenharia, aberta a todos os universitários.", startTime: "23:00", endTime: "03:00", priceCents: 4000 }),
    // Friday from 18:00 is weekend; overnight until Saturday 01:00.
    event({ id: "tchau", nome: "Tchau Semestre PUC", category: "Festa", descricao: "Última festa do semestre, da Atlética.", dataInicio: "2030-03-08", dataFim: "2030-03-08", startTime: "18:00", endTime: "01:00", priceCents: 2000 }),
    // "Tchau Semestre" in the name alone no longer makes it a university event (Gambá, Dec 2026).
    event({ id: "gamba", nome: "Gambá Tchau Semestre", category: "Outros", descricao: "Encerramento do ano no bar.", dataInicio: "2030-03-08", dataFim: "2030-03-09", startTime: "18:00", endTime: "01:00", priceCents: 2000 }),
    event({ id: "atletico", nome: "Jogo do Atlético", category: "Esporte", descricao: "Telão para o jogo do Atlético.", startTime: "16:00", endTime: "18:00" }),
    event({ id: "quinta", nome: "Calourada de quinta", dataInicio: "2030-03-07", dataFim: "2030-03-07", startTime: "22:00", endTime: "03:00" }),
    event({ id: "tarde", nome: "Intercursos da tarde", dataInicio: "2030-03-08", dataFim: "2030-03-08", startTime: "14:00", endTime: "17:00" }),
  ];
  const calls = [];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy(calls, AI_FILTERS) };
  const result = await assistant.planOuting("k", "Eventos universitários no final de semana", deps);
  assert.equal(result.ok, true);
  assert.deepEqual(ids(result), ["tchau", "calourada", "engenharia"], "só universitários, de sexta 18h a domingo, em ordem");
  assert.ok(!JSON.stringify(result).includes("Empreendedoras"), "o Café nunca aparece");
  assert.ok(!ids(result).includes("gamba"), "nome parecido com festa universitária não basta");
  assert.equal(result.data.understood, "Universitário · sex 8 à noite, sáb 9 e dom 10");
  assert.ok(result.data.stops.every(stop => stop.reason === ""), "nenhum motivo inventado");
  assert.equal(calls.length, 0, "pedido lido no código: sem IA");
  // Without the AI configured the same request still works.
  assert.deepEqual(ids(await assistant.planOuting("k", "Eventos universitários no final de semana", { ...deps, env: {} })), ["tchau", "calourada", "engenharia"]);

  const none = await assistant.planOuting("k", "Eventos universitários no final de semana", { ...deps, db: memoryDb([event(CAFE), events[4], events[5]]) });
  assert.equal(none.ok, true);
  assert.deepEqual(none.data.stops, [], "sem universitário: lista vazia, nunca o Café");
  assert.equal(none.data.message, "Não achei evento universitário neste fim de semana.");
  // "Parecidos": the main search's rule, each with what differs; the Atlético game shares nothing and stays out.
  assert.deepEqual(none.data.similar.map(item => [item.id, item.differences]), [["gamba", ["outro tema"]], ["cafe", ["outro tema"]]]);
  assert.equal(calls.length, 0);
});

// Production on 11 Dec 2026: no university party, only the Gambá Tchau Semestre (R$ 20) and others.
const UNI_AT = new Date("2030-03-08T04:30:00Z"); // Friday 01:30 in São Paulo
const uniEvents = () => [
  event({ id: "gamba", nome: "Gambá Tchau Semestre", category: "Outros", descricao: "Encerramento do ano no bar.", dataInicio: "2030-03-08", dataFim: "2030-03-09", startTime: "18:00", endTime: "01:00", priceCents: 2000 }),
  event({ ...CAFE, dataInicio: "2030-03-09", dataFim: "2030-03-09" }),
  event({ id: "pinte", nome: "Pegue e Pinte", category: "Cultura", descricao: "Pintura em cerâmica.", startTime: "15:00", endTime: "18:00", priceCents: 4000 }),
];
const similarOf = result => result.data.similar.map(item => [item.id, item.differences]);

section("plan.university-party-without-date-shows-what-the-search-shows", async () => {
  const events = uniEvents();
  const calls = [];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => UNI_AT, fetch: spy(calls, {}) };
  const party = await assistant.planOuting("k", "Festa universitária", deps);
  assert.equal(party.ok, true);
  assert.deepEqual(party.data.stops, [], "nunca \"Achamos 1 opção\" com o evento errado");
  assert.equal(party.data.message, "Não achei festa universitária nos próximos dias.");
  assert.equal(party.data.understood, "Festa universitária");
  // The main search, with the same text, shows nothing: no "Parecidos" of another theme here either.
  const search = await load("lib/ai/service.ts").searchWithAi("k", "Festa universitária", [], { db: memoryDb([]), now: () => UNI_AT });
  assert.deepEqual([search.data.q, search.data.termos.includes("atlética"), search.data.periodo, search.data.dia], ["universitária", true, "todos", ""]);
  const main = load("lib/ai/searchMatch.ts").nearMatches(events, search.data, () => "Campinas", UNI_AT, 3);
  assert.deepEqual(main, [], "a busca principal não mostra parecidos");
  assert.deepEqual(similarOf(party), [], "sem dia nem período: o rolê mostra o mesmo que a busca (sem Parecidos de outro tema)");
  // A price is still a criterion of its own: the Gambá (R$ 20) differs only in the theme.
  const cheap = await assistant.planOuting("k", "festa universitária hoje até 30 reais", deps);
  assert.equal(cheap.data.message, "Não achei festa universitária até R$ 30 hoje.");
  assert.deepEqual(similarOf(cheap), [["gamba", ["outro tema"]]], "mesmo resultado da busca principal");
  assert.equal(cheap.data.similar[0].priceLabel, "A partir de R$ 20,00", "parecido leva o próprio preço");
  assert.equal(calls.length, 0, "a leitura local da busca já entende: nenhuma chamada de IA");
});

section("plan.university-party-saturday-shows-only-real-saturday-events", async () => {
  const party = over => event({ category: "Festa", descricao: "Festa da Atlética, aberta a universitários.", priceCents: 2500, ...over });
  const events = [
    ...uniEvents(),
    // Friday night until Saturday 03:00: a Friday party, not a Saturday one.
    party({ id: "sexta", nome: "Festa universitária de sexta", dataInicio: "2030-03-08", dataFim: "2030-03-09", startTime: "22:00", endTime: "03:00" }),
    party({ id: "sabado", nome: "Festa universitária de sábado", dataInicio: "2030-03-09", dataFim: "2030-03-10", startTime: "22:00", endTime: "04:00" }),
    party({ id: "domingo", nome: "Festa universitária de domingo", dataInicio: "2030-03-10", dataFim: "2030-03-10", startTime: "16:00", endTime: "22:00" }),
  ];
  const calls = [];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => UNI_AT, fetch: spy(calls, {}) };
  const found = await assistant.planOuting("k", "festa universitária sábado", deps);
  assert.equal(found.ok, true);
  assert.deepEqual(ids(found), ["sabado"], "só a festa real de sábado, nunca a de sexta à noite nem a de domingo");

  // Without a Saturday party: "Parecidos" only with events that really happen on Saturday (the Gambá is Friday night).
  const none = await assistant.planOuting("k", "festa universitária sábado", { ...deps, db: memoryDb(uniEvents()) });
  assert.deepEqual(none.data.stops, []);
  assert.deepEqual(similarOf(none).map(([id]) => id).sort(), ["cafe", "pinte"], "só eventos reais de sábado");
  assert.ok(similarOf(none).every(([, differences]) => differences.join() === "outro tema"));
  assert.equal(calls.length, 0, "a leitura local da busca já entende: nenhuma chamada de IA");
});

section("plan.show-today-includes-what-is-still-on", async () => {
  const today = over => event({ dataInicio: "2030-03-06", dataFim: "2030-03-06", ...over });
  const events = [
    today({ id: "rolando", nome: "Samba ao vivo no almoço", startTime: "10:00", endTime: "14:00" }),
    today({ id: "acabou", nome: "Show da manhã", startTime: "08:00", endTime: "11:00" }),
    today({ id: "sem-fim", nome: "Pagode sem horário de fim", startTime: "11:00", endTime: null }),
    today({ id: "noite", nome: "Show de rock", startTime: "20:00", endTime: "23:00" }),
    event({ id: "amanha", nome: "Show de amanhã", dataInicio: "2030-03-07", dataFim: "2030-03-07" }),
  ];
  const result = await assistant.planOuting("k", "Show hoje", { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) });
  assert.deepEqual(ids(result), ["rolando", "sem-fim", "noite"], "já começado e não terminado entra; sem fim antes das 18h vale até 23:59");
  assert.equal(result.data.understood, "Show · hoje");

  // Without an end time, a night (from 18h) lasts until 06:00 of the next day.
  const late = [today({ id: "madrugada", nome: "Show da madrugada", startTime: "23:00", endTime: null })];
  const ask = (text, at) => assistant.planOuting("k", text, { db: memoryDb(late), env: GEMINI, now: () => new Date(at), fetch: spy([], AI_FILTERS) });
  assert.deepEqual(ids(await ask("Show hoje", "2030-03-07T02:30:00Z")), ["madrugada"], "23h30: a festa sem fim ainda está rolando");
  assert.deepEqual(ids(await ask("Quero um show", "2030-03-07T08:00:00Z")), ["madrugada"], "05h do dia seguinte: ainda entra");
  assert.deepEqual(ids(await ask("Quero um show", "2030-03-07T09:30:00Z")), [], "06h30: acabou");
  const afternoon = [today({ id: "tarde-sem-fim", nome: "Show da tarde", startTime: "15:00", endTime: null })];
  const askAfternoon = at => assistant.planOuting("k", "Show hoje", { db: memoryDb(afternoon), env: GEMINI, now: () => new Date(at), fetch: spy([], AI_FILTERS) });
  assert.deepEqual(ids(await askAfternoon("2030-03-07T02:00:00Z")), ["tarde-sem-fim"], "23h do mesmo dia: ainda entra");
  assert.deepEqual(ids(await askAfternoon("2030-03-07T02:59:30Z")), [], "a partir das 23:59: acabou");
});

section("plan.overnight-party-still-on-after-midnight", async () => {
  // Friday 22h to 04h stored with dataFim = Friday; asked at 01h of Saturday in São Paulo.
  const party = event({ id: "sexta", nome: "Festa de sexta", dataInicio: "2030-03-08", dataFim: "2030-03-08", startTime: "22:00", endTime: "04:00" });
  const ask = at => assistant.planOuting("k", "Quero uma festa", { db: memoryDb([party]), env: GEMINI, now: () => new Date(at), fetch: spy([], AI_FILTERS) });
  assert.deepEqual(ids(await ask("2030-03-09T04:00:00Z")), ["sexta"], "01h de sábado: a festa ainda está rolando");
  assert.deepEqual(ids(await ask("2030-03-09T07:30:00Z")), [], "04h30: acabou, o fim real vale");
  // "Festa hoje" na madrugada de sábado ainda inclui a noite de sexta que não acabou.
  const today = at => assistant.planOuting("k", "Festa hoje", { db: memoryDb([party]), env: GEMINI, now: () => new Date(at), fetch: spy([], AI_FILTERS) });
  const late = await today("2030-03-09T04:00:00Z");
  assert.deepEqual(ids(late), ["sexta"], "01h de sábado: \"festa hoje\" ainda mostra a festa de sexta");
  assert.match(late.data.understood, /hoje/, "o Entendi continua dizendo hoje");
  assert.deepEqual(ids(await today("2030-03-09T07:30:00Z")), [], "04h30: \"festa hoje\" não mostra mais a festa de sexta");
  assert.deepEqual(ids(await today("2030-03-08T23:00:00Z")), ["sexta"], "sexta 20h: hoje é sexta, a festa aparece");
  assert.deepEqual(ids(await today("2030-03-09T12:00:00Z")), [], "sábado 09h: a madrugada passou, sexta não é hoje");
});

section("plan.free-and-max-price-never-guess-unknown-prices", async () => {
  const events = [
    event(CAFE),
    event({ id: "sem-preco", nome: "Feira sem preço", isFree: false, priceCents: 0, startTime: "10:00", endTime: "12:00" }),
    event({ id: "pago", nome: "Samba pago", priceCents: 3000 }),
    event({ id: "sexta-cedo", nome: "Grátis na sexta de manhã", isFree: true, priceCents: 0, dataInicio: "2030-03-08", dataFim: "2030-03-08", startTime: "10:00", endTime: "12:00" }),
  ];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) };
  const free = await assistant.planOuting("k", "Algo grátis no fim de semana", deps);
  assert.deepEqual(ids(free), ["cafe"], "grátis: só isFree, nunca preço desconhecido, sexta só a partir das 18h");
  assert.equal(free.data.understood, "sex 8 à noite, sáb 9 e dom 10 · grátis");
  const city = await assistant.planOuting("k", "algo grátis em Campinas", deps);
  assert.equal(city.data.understood, "Campinas · grátis", "cidade lida pela busca principal");
  assert.ok(city.data.stops.every(stop => stop.priceLabel === "Gratuito"), "grátis vale para cada evento");

  const sat = [
    event({ id: "r45", nome: "Samba R$ 45", priceCents: 4500, startTime: "20:00", endTime: "23:00" }),
    event({ id: "r30", nome: "Pagode R$ 30", priceCents: 3000, startTime: "20:00", endTime: "23:00" }),
    event({ id: "r60", nome: "Show R$ 60", priceCents: 6000 }),
    event({ id: "unknown", nome: "Sem preço", isFree: false, priceCents: 0 }),
    event({ id: "gratis", nome: "Feira grátis", isFree: true, priceCents: 0, startTime: "15:00", endTime: "18:00" }),
  ];
  const max = await assistant.planOuting("k", "Rolê até R$ 50 no sábado", { ...deps, db: memoryDb(sat) });
  assert.deepEqual(ids(max), ["gratis", "r45", "r30"], "cada evento até R$ 50 (sem somar), mesmo horário permitido");
  assert.equal(max.data.stops[1].priceLabel, "A partir de R$ 45,00");
  assert.equal(max.data.stops[0].priceLabel, "Gratuito");
});

section("plan.university-party-after-22h-up-to-40", async () => {
  const events = [
    event({ id: "calourada", nome: "Calourada Unicamp", startTime: "22:00", endTime: "04:00", priceCents: 3500 }),
    event({ id: "cedo", nome: "Festa universitária cedo", startTime: "18:00", endTime: "21:00", priceCents: 2000 }),
    event({ id: "caro", nome: "Intercursos open bar", startTime: "23:00", endTime: "05:00", priceCents: 8000 }),
    event({ id: "sertanejo", nome: "Festa sertaneja", startTime: "23:00", endTime: "03:00", priceCents: 3000 }),
    event({ id: "domingo", nome: "Festa universitária de domingo", dataInicio: "2030-03-10", dataFim: "2030-03-10", startTime: "22:00", endTime: "02:00", priceCents: 2000 }),
  ];
  const result = await assistant.planOuting("k", "Festa universitária sábado depois das 22h até R$ 40", { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) });
  assert.deepEqual(ids(result), ["calourada"], "tipo, dia, horário e valor juntos");
  assert.equal(result.data.understood, "Festa universitária · sáb 9 · depois das 22h · até R$ 40");
});

section("plan.loose-request-shows-the-next-events-without-ai", async () => {
  const events = [1, 2, 3, 4].map(n => event({ id: "e" + n, nome: "Evento " + n, dataInicio: `2030-03-0${6 + n}`, dataFim: `2030-03-0${6 + n}` }));
  const calls = [];
  const result = await assistant.planOuting("k", "Algo legal", { db: memoryDb(events), env: {}, now: () => NOW, fetch: spy(calls, AI_FILTERS) });
  assert.deepEqual(ids(result), ["e1", "e2", "e3"], "no máximo 3, os mais próximos");
  assert.equal(result.data.understood, "busca ampla, próximos eventos");
  assert.equal(calls.length, 0);
});

/** A reply of the home search AI (features.searchIntent). */
const SEARCH_AI = over => ({ escopo: "eventos", periodo: "todos", categoria: "", cidade: "", q: "", termos: [], gratis: false, precoMax: 0, pertoDeMim: false, ...over });

section("plan.uses-the-home-ai-search-and-never-sends-events", async () => {
  const events = [
    event({ id: "hamlet", nome: "Hamlet", category: "Cultura", descricao: "Espetáculo clássico de Shakespeare.", startTime: "19:00", endTime: "21:00" }),
    event({ id: "samba", nome: "Samba do Zé" }),
    event({ id: "outro-dia", nome: "Hamlet de quinta", descricao: "Peça.", dataInicio: "2030-03-07", dataFim: "2030-03-07" }),
  ];
  const db = memoryDb(events);
  const calls = [];
  // Hours are read in code and never sent; the model also suggests another period: the day read in code wins.
  const deps = { db, env: GEMINI, now: () => NOW, fetch: spy(calls, SEARCH_AI({ q: "Hamlet", termos: ["Shakespeare"], periodo: "mes" })) };
  const result = await assistant.planOuting("k", "Algo no estilo de Shakespeare no sábado depois das 18h, me chame em (11) 98888-7777", deps);
  assert.deepEqual(ids(result), ["hamlet"]);
  assert.equal(result.data.understood, "Hamlet · sáb 9 · à noite");
  assert.equal(calls.length, 1, "no máximo 1 chamada de IA, a mesma da busca principal");
  assert.ok(!/98888|Samba do Zé|Espetáculo clássico|18h/.test(calls[0]), "nem contato, nem horário, nem lista de eventos vão para a IA");
  assert.match(calls[0], /Sua única função é transformar o pedido de uma pessoa em filtros de busca de eventos/, "prompt da busca principal");
  assert.ok(!/98888|estilo/.test(JSON.stringify([...db.searches.values()])), "o cache guarda só os filtros, nunca o pedido");
  // The answer goes to the home search's cache: the home search with the same words and options costs nothing.
  await assistant.planOuting("k2", "Algo no estilo de Shakespeare no sábado depois das 20h", deps);
  assert.equal(calls.length, 2);
  const searchDeps = { db, env: GEMINI, now: () => NOW, ai: { searchIntent: async () => { throw new Error("não deveria chamar"); } } };
  const options = load("lib/eventCity.ts").catalogOptions(events);
  const home = await load("lib/ai/service.ts").searchWithAi("k", "Algo no estilo de Shakespeare no sábado", options.categories, searchDeps, options.cities);
  assert.equal(home.data.q, "Hamlet", "mesma análise da busca principal");
  await assistant.planOuting("k3", "algo no estilo de shakespeare no sábado", deps);
  assert.equal(calls.length, 2, "pedido repetido usa a resposta guardada");

  // AI off, failing or malformed: the same fallback as the home search, never a broken screen.
  for (const fallback of [{ ...deps, env: {} }, { ...deps, db: memoryDb(events), fetch: spy([], { nada: 1 }) }, { ...deps, db: memoryDb(events), fetch: async () => { throw new Error("offline"); } }]) {
    const local = await assistant.planOuting("k", "Algo no estilo de Shakespeare no sábado", fallback);
    assert.equal(local.ok, true, "sem IA: segue com a leitura local");
    assert.ok(Array.isArray(local.data.stops));
  }
  // Off-topic requests get the home search's answer.
  const off = await assistant.planOuting("k", "Me ajuda a escrever um código em python", { ...deps, db: memoryDb(events) });
  assert.equal(off.ok, false);

  // Quota "search" (the home's), only when the model is called; over it, the local reading still answers.
  const limited = memoryDb(events);
  const many = [];
  for (let i = 0; i < quota.AI_LIMITS.search.perKey; i++) await assistant.planOuting("abuso", `Algo no estilo numero ${i} no sábado`, { ...deps, db: limited, fetch: spy(many, SEARCH_AI({ q: "Hamlet" })) });
  assert.equal(many.length, quota.AI_LIMITS.search.perKey);
  assert.equal((await assistant.planOuting("abuso", "Uma peça de teatro no sábado", { ...deps, db: limited, fetch: spy(many, SEARCH_AI()) })).ok, true, "pedidos lidos no código não gastam limite");
  const over = await assistant.planOuting("abuso", "Algo no estilo extra no sábado", { ...deps, db: limited, fetch: spy(many, SEARCH_AI({ q: "Hamlet" })) });
  assert.deepEqual([over.ok, many.length], [true, quota.AI_LIMITS.search.perKey], "acima do limite: sem IA e sem erro");
});

section("plan.music-genre-is-required", async () => {
  const events = [
    event({ id: "samba", nome: "Roda de Samba do Zé", category: "Música" }),
    event({ id: "rock", nome: "Show de rock", descricao: "Bandas de rock da cidade.", category: "Música", startTime: "19:00" }),
    event({ id: "rapaz", nome: "Show do Rapaz", descricao: "Voz e violão.", category: "Música", startTime: "18:00" }),
  ];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) };
  assert.deepEqual(ids(await assistant.planOuting("k", "Show de samba no sábado", deps)), ["samba"]);
  assert.deepEqual(ids(await assistant.planOuting("k", "rap no sábado", deps)), [], "\"rap\" não acha \"Rapaz\"");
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
  const deps = { env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) };
  const result = await assistant.planOuting("k", "Rolê no sábado", { ...deps, db: memoryDb([events[0], events[1], events[3], events[5]]) });
  assert.deepEqual(ids(result), ["b", "a", "d"], "sem horário fica por último no dia");
  const byId = Object.fromEntries(result.data.stops.map(s => [s.id, s]));
  assert.equal(byId.a.cover, "https://cdn.example/capa.jpg", "capa do evento publicado, limpa");
  assert.equal(byId.b.cover, "", "sem capa: vazio");
  assert.equal(byId.d.cover, "/uploads/x.webp");
  assert.equal(byId.d.startDay, "2030-03-09", "23:30 em São Paulo fica no dia certo");
  assert.equal(byId.d.endDay, "2030-03-10");
  assert.deepEqual([byId.a.startDay, byId.a.endDay], ["2030-03-09", "2030-03-09"]);
  assert.ok(!JSON.stringify(result).includes("rascunho"), "capa de rascunho nunca sai");
  const other = await assistant.planOuting("k", "Rolê no sábado", { ...deps, db: memoryDb([events[2], events[4]]) });
  const map = Object.fromEntries(other.data.stops.map(s => [s.id, s]));
  assert.equal(map.c.cover, "", "endereço que não é http(s) é descartado");
  assert.deepEqual([map.e.startDay, map.e.endDay], ["2030-03-09", "2030-03-11"], "evento de vários dias leva o período");
});

section("plan.empty-result-shows-parecidos-with-what-differs", async () => {
  const events = [
    event({ id: "show-sab", nome: "Show de sábado", startTime: "21:00", endTime: "23:59" }),
    event({ id: "feira-dom", nome: "Feira noturna", category: "Gastronomia", descricao: "Comidas de rua.", dataInicio: "2030-03-10", dataFim: "2030-03-10", startTime: "22:30", endTime: "23:30" }),
    event({ id: "caro-dom", nome: "Show caro", dataInicio: "2030-03-10", dataFim: "2030-03-10", startTime: "22:00", endTime: "23:30", priceCents: 9000 }),
  ];
  const deps = { db: memoryDb(events), env: GEMINI, now: () => NOW, fetch: spy([], AI_FILTERS) };
  const empty = await assistant.planOuting("k", "Show no domingo depois das 22h até R$ 50", deps);
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.data.stops, []);
  assert.equal(empty.data.message, "Não achei show até R$ 50 depois das 22h no domingo, 10 mar.");
  assert.deepEqual(empty.data.similar.map(item => [item.id, item.differences]), [["show-sab", ["outra data"]], ["caro-dom", ["R$ 90,00"]], ["feira-dom", ["outro tema"]]], "mesma ordem da busca principal: data, preço, tema");
  assert.equal(empty.data.suggestions, undefined, "botões antigos saem: os parecidos já mostram eventos reais");
  const nothing = await assistant.planOuting("k", "Show no domingo depois das 22h", { ...deps, db: memoryDb([]) });
  assert.deepEqual([nothing.ok, nothing.data.stops], [true, []]);
});

section("plan.filters-read-in-code", async () => {
  const read = (text, now = NOW) => filters.readOutingRequest(text, now);
  const dates = f => f.dates && [f.dates.from, f.dates.to, f.dates.fromClock];
  let r = read("Eventos universitários no final de semana");
  assert.deepEqual([r.filters.kinds, dates(r.filters), r.unread], [["universitario"], ["2030-03-08", "2030-03-10", "18:00"], false]);
  assert.deepEqual(read("festa de calourada no fds").filters.kinds, ["festa", "universitario"]);
  assert.deepEqual(read("rolê da atlética").filters.kinds, ["universitario"]);
  assert.deepEqual([read("até 22h").filters.maxCents, read("até 22h").filters.timeTo], [0, "21:59"], "hora não é preço");
  assert.equal(read("show até 12/12").filters.maxCents, 0, "data não é preço");
  assert.equal(read("show até 12 de março").filters.maxCents, 0);
  assert.equal(read("rolê até R$ 49,90").filters.maxCents, 4990);
  assert.equal(read("show até R$ 1.000").filters.maxCents, 100000, "ponto de milhar");
  assert.equal(read("show até R$ 1.000,50").filters.maxCents, 100050);
  assert.equal(read("show até 2.500 reais").filters.maxCents, 250000);
  assert.equal(read("show por R$ 1.000").filters.maxCents, 100000);
  assert.equal(read("show até R$ 49.90").filters.maxCents, 4990, "ponto com 2 casas continua decimal");
  assert.deepEqual(read("eventos da faculdade no sábado").filters.kinds, ["universitario"]);
  assert.equal(read("show por 30 reais").filters.maxCents, 3000);
  r = read("festa sábado depois das 22h até 40 reais").filters;
  assert.deepEqual([r.timeFrom, r.timeTo, r.maxCents, dates(r)], ["22:00", "", 4000, ["2030-03-09", "2030-03-09", ""]]);
  assert.deepEqual([read("boa noite, show amanhã").filters.timeFrom, dates(read("boa noite, show amanhã").filters)], ["", ["2030-03-07", "2030-03-07", ""]], "saudação não é horário");
  assert.deepEqual([read("sábado à noite").filters.timeFrom, read("sábado à noite").filters.timeTo], ["18:00", ""]);
  assert.deepEqual(dates(read("fim de semana", new Date("2030-03-08T15:00:00Z")).filters), ["2030-03-08", "2030-03-10", "18:00"], "na sexta, a partir das 18h de hoje");
  assert.deepEqual(dates(read("fim de semana", new Date("2030-03-09T15:00:00Z")).filters), ["2030-03-09", "2030-03-10", ""], "no sábado, sábado e domingo");
  assert.deepEqual(dates(read("fim de semana", new Date("2030-03-10T15:00:00Z")).filters), ["2030-03-10", "2030-03-10", ""], "no domingo, só hoje");
  assert.deepEqual(dates(read("próximo fim de semana", new Date("2030-03-09T15:00:00Z")).filters), ["2030-03-15", "2030-03-17", "18:00"]);
  r = read("show de samba no sábado").filters;
  assert.deepEqual([r.kinds, r.terms, r.typeLabel], [["show"], ["samba"], "Samba"], "gênero vira palavra obrigatória");
  assert.deepEqual([read("baile funk").filters.kinds, read("baile funk").filters.terms], [["festa"], ["funk"]], "baile funk é festa, não show");
  assert.equal(filters.describeOuting(r, NOW), "Show de samba · sáb 9");
  assert.equal(filters.outingRequestText(r), "Show de samba no sábado");
  assert.equal(read("algo legal com os amigos").unread, false);
  assert.equal(read("peça de teatro").unread, true);

  // Friday of a weekend: only from 18:00. A night out counts on the day it starts.
  const row = over => ({ id: "x", nome: "Calourada", descricao: "", category: "Festa", dataInicio: "2030-03-08", dataFim: "2030-03-08", startTime: "17:00", endTime: "19:00", isFree: true, priceCents: 0, ...over });
  const weekend = read("universitário no fim de semana").filters;
  const pick = rows => filters.pickOutings(rows, weekend, NOW, 9).map(e => e.id);
  assert.deepEqual(pick([
    row({ id: "ate19" }), row({ id: "tarde", startTime: "14:00", endTime: "17:00" }), row({ id: "sem-hora", startTime: null, endTime: null }),
    row({ id: "quinta-noite", dataInicio: "2030-03-07", dataFim: "2030-03-07", startTime: "22:00", endTime: "03:00" }),
    row({ id: "festival", dataInicio: "2030-03-07", dataFim: "2030-03-09", startTime: "10:00", endTime: "12:00" }),
    row({ id: "domingo-noite", dataInicio: "2030-03-10", dataFim: "2030-03-10", startTime: "22:00", endTime: "02:00" }),
  ]), ["festival", "ate19", "sem-hora", "domingo-noite"], "sexta sem horário entra (melhor mostrar do que esconder)");

  // "faculdade" and "universidade" in the event count as university events.
  const college = [row({ id: "faculdade", nome: "Semana da Faculdade X", category: "Educação", dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "14:00", endTime: "18:00" }),
    row({ id: "universidade", nome: "Feira da Universidade", category: "Educação", dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "10:00", endTime: "12:00" }),
    row({ id: "cafe", nome: CAFE.nome, category: CAFE.category, descricao: CAFE.descricao, dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "09:00", endTime: "11:00" })];
  assert.deepEqual(filters.pickOutings(college, read("eventos da faculdade no sábado").filters, NOW, 9).map(e => e.id), ["universidade", "faculdade"]);
  assert.deepEqual(filters.pickOutings(college, weekend, NOW, 9).map(e => e.id), ["universidade", "faculdade"], "o Café continua fora");
  // "Universidade" e "faculdade" só valem no nome ou na categoria: na descrição costumam ser só o local.
  const venue = row({ id: "teatro-uni", nome: "Show de MPB", category: "Música", descricao: "Apresentação no Teatro da Universidade.", dataInicio: "2030-03-09", dataFim: "2030-03-09", startTime: "20:00", endTime: "22:00" });
  const uni = read("eventos universitários no sábado").filters;
  assert.deepEqual(filters.pickOutings([...college, venue], uni, NOW, 9).map(e => e.id), ["universidade", "faculdade"], "show no Teatro da Universidade não é evento universitário");
  assert.deepEqual(filters.pickOutings([venue], read("show no sábado").filters, NOW, 9).map(e => e.id), ["teatro-uni"], "o show continua aparecendo como show");

  // Hours stay in code: the AI search only receives the other words.
  assert.equal(filters.withoutClockWords("Festa universitária sábado depois das 22h até R$ 40"), "Festa universitária sábado até R$ 40");
  assert.equal(filters.withoutClockWords("show até 23h"), "show");
  assert.equal(filters.withoutClockWords("show às 20h30 em Campinas"), "show em Campinas");
  assert.equal(filters.withoutClockWords("festa até meia-noite até 30 reais"), "festa até 30 reais");
  assert.equal(filters.withoutClockWords("stand-up até 40 reais"), "stand-up até 40 reais", "preço não é horário");
  const span = f => f && [f.from, f.to, f.fromClock];
  assert.deepEqual(span(filters.datesFromSearch("fim-de-semana", "", NOW)), ["2030-03-08", "2030-03-10", "18:00"], "fim de semana da busca: sexta a partir das 18h");
  assert.deepEqual(span(filters.datesFromSearch("hoje", "", NOW)), ["2030-03-06", "2030-03-06", ""]);
  assert.deepEqual(span(filters.datesFromSearch("todos", "2030-03-09", NOW)), ["2030-03-09", "2030-03-09", ""]);
  assert.equal(filters.datesFromSearch("todos", "", NOW), null);

  // The model only fills what the code did not read, and only with valid values.
  const code = read("show no sábado").filters;
  const merged = filters.mergeOutingFilters(code, { ...AI_FILTERS, tipo: "teatro", dataDe: "2030-03-20", precoMax: 30 }, NOW);
  assert.deepEqual([merged.kinds, dates(merged), merged.terms, merged.maxCents], [["show"], ["2030-03-09", "2030-03-09", ""], [], 3000]);
  const bad = filters.mergeOutingFilters(filters.NO_FILTERS, { ...AI_FILTERS, tipo: "x", dataDe: "2030-02-30", horaDe: "25:00", horaAte: "23:59", precoMax: -5 }, NOW);
  assert.deepEqual([bad.dates, bad.timeFrom, bad.timeTo, bad.maxCents, bad.terms], [null, "", "", 0, []]);
  assert.equal(filters.mergeOutingFilters(filters.NO_FILTERS, { ...AI_FILTERS, dataDe: "2030-03-01" }, NOW).dates, null, "data passada é ignorada");
});

section("plan.input-limits", async () => {
  const calls = [];
  const deps = { db: memoryDb([event()]), env: GEMINI, now: () => NOW, fetch: spy(calls, AI_FILTERS) };
  for (const bad of ["", "oi", null, {}, []]) assert.equal((await assistant.planOuting("k", bad, deps)).ok, false);
  const noRows = await assistant.planOuting("k", "Uma peça de teatro no sábado", { ...deps, db: memoryDb([]) });
  assert.deepEqual([noRows.ok, noRows.data.stops], [true, []]);
  assert.equal(calls.length, 0, "sem eventos não chama a IA");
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
  console.log("PASS: reserva Groq, uso da IA, perguntas e Achar meu rolê");
})();
