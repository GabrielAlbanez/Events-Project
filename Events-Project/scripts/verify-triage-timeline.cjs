// Passo a passo da triagem: o que é gravado em cada etapa e o que cada pessoa pode ver.
// Offline: banco, imagem e IA falsos.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
function resolveFile(spec) {
  const base = path.join(root, spec.replace(/^@\//, ""));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  throw new Error(`Cannot resolve ${spec}`);
}
function load(file, deps = {}, cache = new Map()) {
  const full = path.isAbsolute(file) ? file : path.join(root, file);
  if (cache.has(full)) return cache.get(full).exports;
  const m = { exports: {} };
  cache.set(full, m);
  const output = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const localRequire = name => {
    if (name in deps) return deps[name];
    if (name.startsWith("@/")) return load(resolveFile(name), deps, cache);
    if (name.startsWith("./") || name.startsWith("../")) return load(resolveFile(path.relative(root, path.resolve(path.dirname(full), name))), deps, cache);
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, m, m.exports);
  return m.exports;
}
function png(width, height) {
  const b = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write("IHDR", 12, "ascii"); b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20);
  return b;
}
const now = new Date("2026-12-01T15:00:00Z");
const good = {
  id: "e1", userId: "org", status: "PENDING", bannerHash: "h1", banner: "/uploads/x.png", nome: "Cloud Masterclass",
  descricao: "Imersão em arquitetura e estratégia na nuvem, com prática guiada e espaço para perguntas.", category: "Tecnologia",
  dataInicio: "2026-12-13", dataFim: "2026-12-13", endereco: "Rua A, 10", lat: -22.9, lng: -47, isFree: true, priceCents: 0, ticketsEnabled: false, linkParaCompra: "",
};
const aiOk = { matches: true, serious: false, category: "ok", reason: "A capa combina com o evento." };
const AI = { GEMINI_API_KEY: "test-not-real" };

async function triage(over = {}, { validated = 2, env = AI, ai = aiOk, others = [], image = png(1200, 630), concurrent = false } = {}) {
  const event = { ...good, ...over };
  const db = {
    moderations: [], history: [], notices: [],
    events: {
      findUnique: async () => ({ ...event }),
      findFirst: async () => others[0] ?? null,
      updateMany: async ({ data }) => { if (concurrent) return { count: 0 }; Object.assign(event, data); return { count: 1 }; },
    },
    user: { findUnique: async () => ({ role: "PROMOTER", organizerTrustResetAt: null }), findMany: async () => [{ id: "admin-1" }] },
    eventHistory: { count: async () => validated, create: async ({ data }) => { db.history.push(data); } },
    eventReport: { count: async () => 0 },
    eventModeration: { create: async ({ data }) => { db.moderations.push(data); } },
    notification: { createMany: async ({ data }) => { db.notices.push(...data); return { count: data.length }; } },
    favorite: { findMany: async () => [] }, follow: { findMany: async () => [{ userId: "fan" }] }, eventRegistration: { findMany: async () => [] },
    $transaction: async fn => fn(db),
  };
  const t = load("lib/moderation/triage.ts", { "@/lib/prisma": { __esModule: true, default: db } });
  const outcome = await t.runEventTriage("e1", { now: () => now, env, readImage: async () => image, review: async () => ai });
  return { db, outcome, event, record: db.moderations[0] };
}
const step = (record, id) => record.steps.items.find(item => item.id === id);
const statuses = record => Object.fromEntries(record.steps.items.map(item => [item.id, item.status]));

const timeline = load("lib/moderation/timeline.ts");
function timelineDb({ event = { id: "e1", nome: "Cloud", status: "PUBLISHED", userId: "org" }, moderations = [], history = [] } = {}) {
  return {
    events: { findUnique: async ({ where }) => event && where.id === event.id ? event : null },
    eventModeration: { findMany: async () => moderations },
    eventHistory: { findMany: async () => history },
  };
}
const owner = { id: "org", role: "PROMOTER" }, admin = { id: "adm", role: "ADMIN" };
const at = minutes => new Date(now.getTime() + minutes * 60000);
const hist = (id, action, minutes, over = {}) => ({ id, action, actorId: "org", actorName: "Maria", note: null, createdAt: at(minutes), ...over });
const mod = (record, minutes, over = {}) => ({ id: "m" + minutes, verdict: record.verdict, trust: record.trust, reasons: record.reasons, aiUsed: record.aiUsed, steps: record.steps, createdAt: at(minutes), ...over });

const sections = [];
const section = (name, fn) => sections.push([name, fn]);

section("record.green", async () => {
  const { record, outcome, db } = await triage();
  assert.equal(outcome.applied, "published");
  assert.deepEqual(statuses(record), { data: "pass", cover: "pass", safety: "pass", trust: "pass", ai: "pass" });
  assert.equal(record.steps.applied, "published");
  assert.deepEqual(step(record, "ai").messages, ["A capa combina com o evento."]);
  assert.ok(db.notices.some(n => n.userId === "org" && n.href === "/eventos/e1/triagem"), "organizador abre o passo a passo");
  assert.ok(db.notices.some(n => n.userId === "admin-1" && n.href === "/eventos/e1/triagem"), "admin abre o passo a passo");
  assert.ok(db.notices.some(n => n.userId === "fan" && n.href === "/eventos/e1"), "seguidores continuam na página pública");
});

section("record.ai-states", async () => {
  const off = await triage({}, { env: {} });
  assert.equal(step(off.record, "ai").status, "skipped"); assert.equal(step(off.record, "ai").reason, "off");
  assert.equal(off.outcome.applied, "published", "confiável publica mesmo sem IA");
  const silent = await triage({}, { ai: null });
  assert.equal(step(silent.record, "ai").reason, "no-answer");
  const blocked = await triage({ descricao: good.descricao + " Pagamento só por Pix direto na minha chave." });
  assert.equal(step(blocked.record, "ai").reason, "not-needed"); assert.equal(step(blocked.record, "safety").status, "review");
  const mismatch = await triage({}, { ai: { matches: false, serious: false, category: "mismatch", reason: "A imagem mostra um carro." } });
  assert.equal(step(mismatch.record, "ai").status, "fix"); assert.equal(mismatch.outcome.applied, "changes");
  const serious = await triage({}, { ai: { matches: true, serious: true, category: "scam", reason: "golpe" } });
  assert.equal(step(serious.record, "ai").status, "review"); assert.equal(serious.record.steps.applied, "admin");
});

section("record.rules-and-trust", async () => {
  const fix = await triage({ descricao: "Festa top", lat: null }, { image: png(300, 200) });
  assert.equal(step(fix.record, "data").status, "fix"); assert.equal(step(fix.record, "data").messages.length, 2);
  assert.equal(step(fix.record, "cover").status, "fix"); assert.equal(step(fix.record, "safety").status, "pass");
  const copied = await triage({}, { others: [{ id: "e9" }] });
  assert.equal(step(copied.record, "cover").status, "review");
  const fresh = await triage({}, { validated: 0 });
  assert.equal(step(fresh.record, "trust").status, "review"); assert.equal(fresh.record.steps.applied, "admin");
  const kill = await triage({}, { env: { ...AI, MODERATION_AUTOPUBLISH: "off" } });
  assert.equal(kill.record.steps.applied, "admin"); assert.equal(kill.record.verdict, "GREEN");
  const changed = await triage({}, { concurrent: true });
  assert.equal(changed.outcome, null); assert.equal(changed.db.moderations.length, 0, "resultado não aplicado não vira etapa");
});

section("every-rule-belongs-to-a-step", async () => {
  const codes = [...fs.readFileSync(path.join(root, "lib/moderation/rules.ts"), "utf8").matchAll(/add\("([\w-]+)"/g)].map(m => m[1]);
  const { stepOfRule } = load("lib/moderation/steps.ts");
  assert.ok(codes.length >= 9);
  for (const code of codes) assert.ok(["data", "cover", "safety"].includes(stepOfRule(code)), code);
  assert.equal(stepOfRule("regra-nova"), "safety", "regra desconhecida nunca some");
});

section("access", async () => {
  const db = timelineDb();
  assert.equal(await timeline.eventTriageTimeline(db, "e1", null), null);
  assert.equal(await timeline.eventTriageTimeline(db, "e1", { id: "outro", role: "PROMOTER" }), null);
  assert.equal(await timeline.eventTriageTimeline(db, "nada", admin), null);
  assert.equal(await timeline.eventTriageTimeline(db, { x: 1 }, admin), null);
  assert.ok(await timeline.eventTriageTimeline(db, "e1", owner));
  assert.ok(await timeline.eventTriageTimeline(db, "e1", admin));
  const orphan = timelineDb({ event: { id: "e1", nome: "x", status: "PENDING", userId: null } });
  assert.equal(await timeline.eventTriageTimeline(orphan, "e1", { id: null, role: "PROMOTER" }), null);
});

section("timeline.order-and-published", async () => {
  const { record } = await triage();
  const db = timelineDb({
    history: [hist("h2", "VALIDATED", 1, { actorId: "system:triage", actorName: "Triagem automática", note: "Publicado pela triagem automática." }), hist("h1", "CREATED", 0)],
    moderations: [mod(record, 1)],
  });
  const view = await timeline.eventTriageTimeline(db, "e1", owner);
  assert.deepEqual(view.entries.map(e => e.kind), ["action", "triage"], "a publicação automática não aparece duas vezes");
  assert.equal(view.entries[0].title, "Evento criado"); assert.equal(view.entries[0].by, "Você");
  const t = view.entries[1];
  assert.equal(t.outcome, "published"); assert.equal(t.detailed, true);
  assert.deepEqual(t.steps.map(s => s.label), ["Dados do evento", "Imagem de capa", "Segurança", "Histórico do organizador", "Avaliação da IA"]);
  assert.equal(view.current.status, "PUBLISHED");
  assert.equal(view.current.waitingFor, "none");
});

section("timeline.admin-decision", async () => {
  const { record } = await triage({}, { validated: 0 });
  const history = [hist("h3", "VALIDATED", 9, { actorId: "adm", actorName: "Fulano Admin" }), hist("h1", "CREATED", 0)];
  const db = timelineDb({ history, moderations: [mod(record, 1)] });
  const forOwner = await timeline.eventTriageTimeline(db, "e1", owner);
  assert.equal(forOwner.entries[2].title, "Aprovado e publicado"); assert.equal(forOwner.entries[2].by, "Equipe EventMap");
  assert.ok(!JSON.stringify(forOwner).includes("Fulano"), "organizador não vê quem é o administrador");
  const forAdmin = await timeline.eventTriageTimeline(db, "e1", admin);
  assert.equal(forAdmin.entries[2].by, "Fulano Admin");
  const waiting = await timeline.eventTriageTimeline(timelineDb({ event: { id: "e1", nome: "x", status: "PENDING", userId: "org" }, history: [history[1]], moderations: [mod(record, 1)] }), "e1", owner);
  assert.equal(waiting.current.waitingFor, "team");
  const back = await timeline.eventTriageTimeline(timelineDb({ event: { id: "e1", nome: "x", status: "CHANGES_REQUESTED", userId: "org" } }), "e1", owner);
  assert.equal(back.current.waitingFor, "organizer");
});

section("privacy.organizer-does-not-see-detection-rules", async () => {
  const scam = await triage({ descricao: good.descricao + " Pagamento só por Pix direto na minha chave." });
  const copied = await triage({}, { others: [{ id: "e9" }] });
  const seriousAi = await triage({}, { ai: { matches: true, serious: true, category: "scam", reason: "Pede depósito antecipado." } });
  for (const { record } of [scam, copied, seriousAi]) {
    const db = timelineDb({ event: { id: "e1", nome: "x", status: "PENDING", userId: "org" }, moderations: [mod(record, 1)] });
    const own = JSON.stringify(await timeline.eventTriageTimeline(db, "e1", owner));
    assert.ok(!/golpe|Pix direto|outro organizador|depósito antecipado|"trust":"|e9/i.test(own), own);
    assert.match(own, /equipe vai conferir/);
    assert.match(JSON.stringify(await timeline.eventTriageTimeline(db, "e1", admin)), /golpe|outro organizador/);
  }
  const fix = await triage({ descricao: "Festa top" });
  const own = JSON.stringify(await timeline.eventTriageTimeline(timelineDb({ moderations: [mod(fix.record, 1)] }), "e1", owner));
  assert.match(own, /descrição está muito curta/, "o que dá para corrigir aparece inteiro");
});

section("routes", async () => {
  const policy = load("lib/authPolicy.ts");
  const url = "/eventos/e1/triagem";
  assert.equal(policy.isPublicPath(url), false);
  assert.deepEqual(["BASIC", "PROMOTER", "ADMIN"].map(role => policy.canAccessPath(role, url)), [false, true, true]);
  const { isNotificationHref } = load("lib/notifications/catalog.ts");
  assert.ok(isNotificationHref(url));
});

section("old-and-broken-records", async () => {
  const old = { id: "m1", verdict: "GREEN", trust: "TRUSTED", reasons: [], aiUsed: true, steps: null, createdAt: at(1) };
  const db = timelineDb({ moderations: [old], history: [hist("h", "VALIDATED", 1, { actorId: "system:triage" })] });
  const view = await timeline.eventTriageTimeline(db, "e1", owner);
  assert.equal(view.entries.length, 1);
  assert.equal(view.entries[0].detailed, false); assert.deepEqual(view.entries[0].steps, []); assert.equal(view.entries[0].outcome, "published");
  assert.equal(view.entries[0].aiUsed, true);
  for (const steps of ["x", 5, [], { items: "x" }, { items: [null, { id: "hack", status: "pass", messages: [] }, { id: "data", status: "??", messages: [{}] }] }]) {
    const broken = await timeline.eventTriageTimeline(timelineDb({ moderations: [{ ...old, steps }] }), "e1", admin);
    assert.ok(broken.entries[0].steps.every(s => ["pass", "fix", "review", "skipped"].includes(s.status) && s.messages.every(m => typeof m === "string")));
  }
  const oldRed = await timeline.eventTriageTimeline(timelineDb({ moderations: [{ ...old, verdict: "RED", reasons: ["O evento tem sinais de golpe."] }] }), "e1", owner);
  assert.ok(!/golpe/.test(JSON.stringify(oldRed)));
  const failed = await timeline.eventTriageTimeline(timelineDb({ event: { id: "e1", nome: "x", status: "PENDING", userId: "org" }, history: [hist("h", "SUBMITTED", 5)], moderations: [{ ...old, verdict: "YELLOW" }] }), "e1", owner);
  assert.equal(failed.current.waitingFor, "team");
  assert.match(failed.current.detail, /triagem automática não terminou/i);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of sections) {
    try { await fn(); console.log("PASS " + name); }
    catch (error) { failed++; console.log("FAIL " + name + ": " + (error && error.stack || error)); }
  }
  if (failed) process.exit(1);
  console.log("PASS: passo a passo da triagem");
})();
