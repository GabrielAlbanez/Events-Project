// Avisos de busca, tradução, dicas do organizador, regras de conteúdo, mudanças suspeitas e temas das avaliações.
// Offline: IA e banco são falsos. Confere permissões, privacidade, limites e validação.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const load = require("./ai-events-test-loader.cjs")();
const sections = [];
const section = (name, fn) => sections.push([name, fn]);
const NOW = new Date("2030-03-06T15:00:00Z");
const GEMINI = { GEMINI_API_KEY: "test-gemini-not-real" };
const BOTH = { ...GEMINI, GROQ_API_KEY: "test-groq-not-real" };
const read = file => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const tokens = () => { const rows = []; return { rows, count: async ({ where }) => rows.filter(row => row.identifier === where.identifier).length, create: async ({ data }) => rows.push(data), deleteMany: async () => ({ count: 0 }) }; };
const reply = (calls, value) => async (url, init) => { calls.push({ url, body: init.body }); return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }) }; };
const event = (id, over) => ({ id, nome: "Roda de samba", descricao: "Noite na praça", endereco: "Rua A - Centro, Campinas - SP", category: "Música", isFree: true, priceCents: 0, dataInicio: "2030-04-01", dataFim: "2030-04-01", startTime: "18:00", endTime: "22:00", timezone: "America/Sao_Paulo", userId: "owner", validatedAt: new Date("2030-03-06T12:00:00Z"), ...over });

// ---------- avisos ----------
const alerts = load("lib/ai/searchAlerts.ts");
const filters = over => ({ q: "samba", termos: [], categoria: "", cidade: "Campinas, SP", gratis: false, preco: "", ...over });
section("alerts.match", async () => {
  const ok = (e, f) => alerts.matchesAlert(e, f, NOW);
  assert.equal(ok(event("a"), filters()), true);
  assert.equal(ok(event("a", { endereco: "São Paulo" }), filters()), false);
  assert.equal(ok(event("a", { dataInicio: "2030-03-01", dataFim: "2030-03-01" }), filters()), false, "evento passado");
  assert.equal(ok(event("a", { isFree: false, priceCents: 3000 }), filters({ gratis: true })), false);
  assert.equal(ok(event("a", { isFree: false, priceCents: 3000 }), filters({ preco: "30" })), true);
  assert.equal(ok(event("a", { isFree: false, priceCents: 0 }), filters({ preco: "30" })), false, "preço desconhecido");
  assert.equal(ok(event("a", { nome: "Rock", descricao: "x" }), filters()), false);
  assert.equal(ok(event("a", { nome: "Pagode", descricao: "x" }), filters({ termos: ["pagode"] })), true);
});
section("alerts.create-limits", async () => {
  const rows = [];
  const db = { searchAlert: { findMany: async () => rows, create: async ({ data }) => { const row = { id: "i" + rows.length, ...data }; rows.push(row); return row; } } };
  assert.equal((await alerts.createAlert(db, "u", { ...filters(), extra: 1 })).ok, false, "campo desconhecido");
  assert.equal((await alerts.createAlert(db, "u", filters({ q: "<script>" }))).ok, false);
  assert.equal((await alerts.createAlert(db, "u", filters({ q: "", cidade: "" }))).ok, false, "sem tema nem cidade");
  assert.equal((await alerts.createAlert(db, "u", null)).ok, false);
  const first = await alerts.createAlert(db, "u", filters());
  assert.equal(first.label, "samba · Campinas, SP");
  assert.equal((await alerts.createAlert(db, "u", filters())).id, first.id, "não duplica");
  for (let i = 0; i < 4; i++) assert.equal((await alerts.createAlert(db, "u", filters({ q: "tema" + i }))).ok, true);
  assert.match((await alerts.createAlert(db, "u", filters({ q: "mais um" }))).error, /5 avisos/);
});
section("alerts.process-once-and-never-own", async () => {
  const before = new Date("2030-03-06T10:00:00Z");
  const list = [{ id: "a1", userId: "u1", label: "samba", filters: filters(), checkedAt: before }, { id: "a2", userId: "owner", label: "samba", filters: filters(), checkedAt: before }, { id: "a3", userId: "u3", label: "x", filters: { bad: true }, checkedAt: before }];
  const sent = [], updates = [];
  const db = {
    searchAlert: { findMany: async () => list, updateMany: async ({ where, data }) => updates.push([where.id, data.checkedAt]) },
    events: { findMany: async ({ where }) => { assert.equal(where.status, "PUBLISHED"); return [event("e1"), event("old", { validatedAt: new Date("2030-03-06T09:00:00Z") })]; } },
    notification: { findFirst: async ({ where }) => sent.find(row => row.userId === where.userId && row.groupKey === where.groupKey) ?? null, create: async ({ data }) => { sent.push(data); return data; } },
    communitySignal: { create: async () => ({}) },
  };
  await alerts.processSearchAlerts(db, NOW);
  await alerts.processSearchAlerts(db, NOW);
  assert.equal(sent.length, 1, "um aviso por pessoa e evento, nunca do próprio evento nem com filtro inválido");
  assert.equal(sent[0].userId, "u1");
  assert.equal(sent[0].href, "/eventos/e1");
  assert.ok(updates.every(([, date]) => date === NOW));
});
section("alerts.route-owner-only", async () => {
  const route = read("app/api/search-alerts/route.ts");
  assert.equal((route.match(/if \(!user\) return login\(\)/g) ?? []).length, 3);
  assert.match(route, /findMany\(\{ where: \{ userId: user\.id \}/);
  assert.match(route, /deleteMany\(\{ where: \{ id, userId: user\.id \} \}\)/);
  assert.equal((route.match(/checkOrigin\(request\)/g) ?? []).length, 2);
});

// ---------- tradução ----------
const translation = load("lib/ai/translation.ts");
const translationDb = (row, stored = []) => ({ stored, verificationToken: tokens(), events: { findUnique: async () => row }, eventTranslation: { findUnique: async ({ where }) => stored.find(t => t.lang === where.eventId_lang.lang) ?? null, upsert: async ({ create }) => { stored.length = 0; stored.push(create); return create; } } });
section("translation.published-cached-and-complete", async () => {
  const row = { id: "e", status: "PUBLISHED", nome: "Samba", descricao: "Uma noite de samba na praça com convidados." };
  const good = { titulo: "Samba", descricao: "A night of samba in the square with guests. https://falso.com" };
  const calls = [], db = translationDb(row);
  const first = await translation.translateEvent("e", "en", { db, env: GEMINI, now: () => NOW, fetch: reply(calls, good) });
  assert.ok(!/falso/.test(first.description));
  await translation.translateEvent("e", "en", { db, env: GEMINI, now: () => NOW, fetch: reply(calls, good) });
  assert.equal(calls.length, 1, "segunda leitura vem do banco");
  row.descricao += " Mudou.";
  await translation.translateEvent("e", "en", { db, env: GEMINI, now: () => NOW, fetch: reply(calls, good) });
  assert.equal(calls.length, 2, "texto novo traduz de novo");
  for (const status of ["DRAFT", "PENDING", "CANCELLED"]) assert.equal(await translation.translateEvent("e", "en", { db: translationDb({ ...row, status }), env: GEMINI, fetch: reply(calls, good) }), null);
  assert.equal(await translation.translateEvent("e", "es", { db: translationDb(row), env: GEMINI, now: () => NOW, fetch: reply([], { titulo: "x y", descricao: "no" }) }), null, "resposta cortada");
  assert.equal(await translation.translateEvent("e", "en", { db: translationDb(row), env: {}, fetch: reply(calls, good) }), null);
  assert.equal(translation.isTranslationLang("pt"), false);
  assert.equal(calls.length, 2);
});

// ---------- dicas ----------
const tips = load("lib/ai/organizerTips.ts");
const stat = over => ({ id: "e1", nome: "Samba", status: "PUBLISHED", category: "Música", dataInicio: "2030-04-01", priceLabel: "gratuito", descriptionLength: 80, views: 200, ticketClicks: 2, favorites: 1, registrations: 1, checkIns: 0, waitlisted: 0, capacity: null, ...over });
section("tips.gemini-only-and-real-events", async () => {
  const calls = [];
  const answer = { dicas: [{ evento: 1, problema: "Muita gente vê, poucos se inscrevem.", acao: "Conte quem vai tocar na descrição." }, { evento: 9, problema: "Evento que não existe", acao: "Ignore este aqui." }, { evento: 1, problema: "", acao: "" }] };
  const result = await tips.organizerTips("u", [stat(), stat({ id: "d", nome: "Rascunho secreto", status: "DRAFT" })], { db: { verificationToken: tokens() }, env: BOTH, now: () => NOW, fetch: reply(calls, answer) });
  assert.equal(result.ok, true);
  assert.deepEqual(result.data.map(tip => tip.eventId), ["e1"]);
  assert.ok(calls.every(call => !call.url.includes("groq")), "totais não vão à Groq");
  assert.ok(!/Rascunho secreto/.test(JSON.stringify(calls)));
  const down = [];
  await tips.organizerTips("u", [stat()], { db: { verificationToken: tokens() }, env: BOTH, now: () => NOW, fetch: async url => { down.push(url); return { ok: false, status: 503, json: async () => ({}) }; } });
  assert.ok(down.length > 0 && down.every(url => !url.includes("groq")));
  assert.match((await tips.organizerTips("u", [stat({ views: 1, favorites: 0, registrations: 0 })], { db: { verificationToken: tokens() }, env: GEMINI, now: () => NOW })).error, /suficientes/);
  assert.equal((await tips.organizerTips("u", [stat()], { db: { verificationToken: tokens() }, env: {}, now: () => NOW })).ok, false);
  const db = { verificationToken: tokens() };
  for (let i = 0; i < 6; i++) await tips.organizerTips("u", [stat()], { db, env: GEMINI, now: () => NOW, fetch: reply([], answer) });
  assert.match((await tips.organizerTips("u", [stat()], { db, env: GEMINI, now: () => NOW, fetch: reply([], answer) })).error, /muitas vezes/);
  const route = read("app/api/ai/organizer-tips/route.ts");
  assert.match(route, /user\.role !== "PROMOTER" && user\.role !== "ADMIN"/);
  assert.doesNotMatch(route, /promoterId/, "só os próprios eventos");
});

// ---------- regras de conteúdo ----------
const { textFlags } = load("lib/moderation/textFlags.ts");
section("flags.rules", async () => {
  for (const text of ["Vou matar a saudade de vocês!", "Que show puta bom", "Alguém vai no bar da Maria?", "Aceita pix na entrada?", "Tenho 17 anos, posso entrar?", "Meu som é lixo kkk", "O DJ é bala", "vendo meu ingresso", "Essa fila é um absurdo", "https://eventmap.com/eventos/1", "Vou bater uma foto", "KKKKKKKKKKKKKKKK"]) assert.deepEqual([...textFlags(text)], [], text);
  const expected = [["vou te matar", "ameaça"], ["V0u te b4ter", "ameaça"], ["sei onde você mora", "ameaça"], ["filho da puta", "ofensa grave"], ["você é um idiota", "ofensa grave"], ["manda nudes", "assédio sexual"], ["quero nude, tem 15 anos?", "menor de idade em contexto sexual"], ["vendo maconha", "venda de drogas ou armas"], ["Ganhe 500 por dia sem sair de casa", "possível golpe"], ["manda pix 11988887777", "possível golpe"], ["entra aqui https://bit.ly/x", "link encurtado"], ["f​dp", "ofensa grave"]];
  for (const [text, reason] of expected) assert.ok(textFlags(text).includes(reason), text + " → " + textFlags(text));
});
const { flagContent } = load("lib/moderation/contentFlags.ts");
section("flags.best-effort-and-once", async () => {
  const rows = new Map(), notices = [];
  const db = { contentFlag: { findUnique: async ({ where }) => rows.get(where.kind_sourceId.sourceId) ?? null, upsert: async ({ create }) => rows.set(create.sourceId, create) }, user: { findMany: async () => [{ id: "adm" }] }, notification: { findFirst: async () => notices[0] ?? null, create: async ({ data }) => notices.push(data) } };
  const source = { kind: "CHAT", sourceId: "1", userId: "u", eventId: "e", text: "vou te matar" };
  assert.equal(await flagContent(db, { ...source, text: "oi" }), false);
  assert.equal(rows.size, 0);
  assert.equal(await flagContent(db, source), true);
  assert.equal(await flagContent(db, source), false, "mesmo texto não reabre");
  await flagContent(db, { ...source, sourceId: "2" });
  assert.equal(notices.length, 1, "um aviso não lido basta");
  assert.ok(!/matar/.test(JSON.stringify(notices)), "a notificação não repete o texto");
  assert.equal(await flagContent({ contentFlag: { findUnique: async () => { throw new Error("tabela ausente"); } } }, source), false, "falha não quebra o chat");
  for (const file of ["lib/moderation/textFlags.ts", "lib/moderation/contentFlags.ts", "lib/feedbackThemes.ts", "lib/ai/searchAlerts.ts", "lib/moderation/changeAlerts.ts"]) assert.doesNotMatch(read(file), /geminiText|fetch\(/, file + " não envia nada para fora");
  assert.match(read("app/api/admin/content-flags/route.ts"), /if \(!adminId\) return NextResponse\.json\(\{ message: "Acesso restrito ao administrador\." \}, \{ status: 403/);
  assert.match(read("app/(adminRoutes)/admin/sinalizacoes/page.tsx"), /if \(!await getAuthenticatedAdminId\(\)\) redirect\("\/"\);\n  const flags/);
  const chat = read("app/api/event-chat/[eventId]/route.ts");
  assert.ok(chat.indexOf("await sendChatMessage") < chat.indexOf("await flagContent"), "só depois de salvar");
  assert.ok(!fs.readdirSync("app/api/party-connections", { recursive: true }).some(file => String(file).endsWith(".ts") && /flagContent/.test(read("app/api/party-connections/" + String(file).replace(/\\/g, "/")))), "conversas privadas não são lidas");
});

// ---------- mudanças suspeitas ----------
const { suspiciousChanges } = load("lib/moderation/changeAlerts.ts");
section("changes.suspicious", async () => {
  const base = { descricao: "Show na praça. Ingressos em https://sympla.com.br/x", linkParaCompra: "https://www.sympla.com.br/x", isFree: false, priceCents: 2000, endereco: "Rua A", dataInicio: "2030-03-10" };
  const run = (over, interested = 5, now = NOW) => [...suspiciousChanges(base, { ...base, ...over }, { now, interested })];
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ descricao: base.descricao + " Vai ser lindo.", priceCents: 2500, linkParaCompra: "https://sympla.com.br/y" }), []);
  assert.match(run({ linkParaCompra: "https://golpe.example/x" })[0], /link de ingressos/);
  assert.match(run({ priceCents: 3000 })[0], /50%/);
  assert.match(suspiciousChanges({ ...base, isFree: true }, base, { now: NOW, interested: 0 })[0], /gratuito/);
  assert.match(run({ endereco: "Rua B" })[0], /local mudou/);
  assert.deepEqual(run({ endereco: "Rua B" }, 0), []);
  assert.deepEqual(run({ endereco: "Rua B" }, 5, new Date("2030-01-01T00:00:00Z")), []);
  assert.match(run({ descricao: base.descricao + " Pague no pix." })[0], /Pix/);
  assert.match(run({ descricao: base.descricao + " https://outro.com" })[0], /link externo/);
  const service = read("lib/services/events.ts");
  assert.match(service, /if \(wasPublished && existing\)\n {12}await alertSuspiciousChanges\(existing, evento\);/);
});

// ---------- avaliações ----------
const { feedbackThemes } = load("lib/feedbackThemes.ts");
section("feedback.themes", async () => {
  const row = (rating, comment) => ({ rating, comment });
  assert.equal(feedbackThemes([row(5, "som ótimo"), row(5, "som bom")]), null, "poucos comentários");
  const themes = feedbackThemes([row(5, "Som ótimo"), row(4, "a música foi linda"), row(1, "Fila enorme"), row(2, "muita fila"), row(3, "fila ok"), row(5, "adorei o banheiro")]);
  assert.deepEqual(themes.map(theme => ({ ...theme })), [{ label: "Filas e entrada", praised: 0, criticized: 2 }, { label: "Som e música", praised: 2, criticized: 0 }]);
});

section("migration.additive-only", async () => {
  const sql = read("prisma/migrations/20261202120000_ai_alerts_translations_flags/migration.sql");
  assert.doesNotMatch(sql, /\bDROP\b|\bDELETE FROM\b|\bUPDATE "|ALTER COLUMN|TRUNCATE/);
  assert.equal((sql.match(/CREATE TABLE/g) ?? []).length, 3);
  assert.ok((sql.match(/ALTER TABLE "(\w+)"/g) ?? []).every(line => /search_alerts|event_translations|content_flags/.test(line)));
});

(async () => {
  let failed = 0;
  for (const [name, fn] of sections) {
    try { await fn(); console.log("PASS " + name); }
    catch (error) { failed++; console.log("FAIL " + name + ": " + (error && error.stack || error)); }
  }
  if (failed) process.exit(1);
})();
