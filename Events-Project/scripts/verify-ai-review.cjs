// "Validar com IA" do admin: etapas, resultado, gravação, publicação em lote e vencidos.
// Offline: banco, fonte oficial, imagem e IA falsos.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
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
const updatedAt = new Date("2026-11-30T10:00:00Z");
const good = {
  id: "e1", userId: "adm", status: "PENDING", updatedAt, bannerHash: null, banner: "https://images.sympla.com.br/x.png", nome: "Cloud Masterclass",
  descricao: "Imersão em arquitetura e estratégia na nuvem, com prática guiada e espaço para perguntas.", category: "Tecnologia",
  dataInicio: "2026-12-13", dataFim: "2026-12-13", startTime: "19:00", endereco: "Rua A, 10, Campinas, SP", lat: -22.9, lng: -47, isFree: true, priceCents: 0,
  ticketsEnabled: false, linkParaCompra: "https://www.sympla.com.br/evento/x/1", aiImport: { sourceUrl: "https://www.sympla.com.br/evento/x/1" },
};
const aiOk = { matches: true, serious: false, category: "ok", reason: "A capa combina com o evento." };
const page = over => ({ event: { nome: good.nome, dataInicio: good.dataInicio, startTime: "19:00", endereco: "Rua A, 10 - Campinas SP", isFree: true, priceCents: 0, ...over } });

const reviewModule = load("lib/moderation/aiReview.ts", { "@/lib/prisma": { __esModule: true, default: {} } });
async function review(over = {}, { ai = aiOk, source = page(), image = png(1200, 630), sameDay = [], env = { GEMINI_API_KEY: "test-not-real" }, quota = true, attempts = [], concurrent = false } = {}) {
  const event = { ...good, ...over };
  const calls = { ai: 0, inspect: 0, stored: 0, remote: 0, writes: 0 };
  const saved = [];
  const db = {
    events: {
      findUnique: async () => ({ ...event }), findMany: async () => sameDay,
      findFirst: async ({ where }) => concurrent ? null : where.updatedAt && where.updatedAt.getTime() === updatedAt.getTime() ? { id: event.id } : null,
      updateMany: async () => { calls.writes++; return { count: 1 }; }, update: async () => { calls.writes++; },
    },
    user: { findUnique: async ({ select }) => select.name ? { name: "Gabriel" } : { role: "ADMIN", organizerTrustResetAt: null } },
    eventModeration: { create: async ({ data }) => { saved.push(data); } },
    $transaction: async fn => fn(db),
  };
  const messages = [];
  await reviewModule.runAiReview("e1", "adm", message => messages.push(message), {
    db, now: () => now, env,
    readStored: async () => { calls.stored++; return image; },
    readRemote: async () => { calls.remote++; return image; },
    inspect: async (...args) => { calls.inspect++; assert.equal(args[0], good.aiImport.sourceUrl); if (source instanceof Error) throw source; return source; },
    review: async (_input, onAttempts) => { calls.ai++; onAttempts(attempts); return ai; },
    consume: async () => quota,
  });
  const steps = Object.fromEntries(messages.filter(m => m.type === "step").map(m => [m.item.id, m.item]));
  return { messages, steps, final: messages[messages.length - 1], saved, calls };
}

const sections = [];
const section = (name, fn) => sections.push([name, fn]);

section("approved", async () => {
  const { messages, final, saved, calls } = await review();
  assert.deepEqual(messages.map(m => m.type === "step" ? m.item.id : m.type), ["data", "source", "safety", "ai", "done"], "uma mensagem por etapa, na ordem");
  assert.equal(final.result, "approved");
  assert.equal(saved.length, 1);
  assert.deepEqual([saved[0].verdict, saved[0].aiUsed, saved[0].steps.applied, saved[0].steps.review], ["GREEN", true, "admin", { result: "approved", by: "Gabriel" }]);
  assert.equal(calls.writes, 0, "validar nunca altera o evento");
  assert.equal(calls.remote, 1); assert.equal(calls.stored, 0);
});

section("expired spends nothing", async () => {
  const { final, calls, saved } = await review({ dataInicio: "2026-11-25", dataFim: "2026-11-25" });
  assert.equal(final.result, "expired");
  assert.deepEqual([calls.ai, calls.inspect, calls.remote], [0, 0, 0]);
  assert.equal(saved[0].verdict, "YELLOW");
  assert.equal((await review({ dataInicio: "2026-11-25", dataFim: "2026-12-05" })).final.result, "check", "em andamento não é vencido; a data diverge da fonte");
});

section("source", async () => {
  for (const [over, text] of [[{ dataInicio: "2026-12-14" }, /14\/12\/2026/], [{ startTime: "20:00" }, /20:00/], [{ endereco: "Outra rua, 1" }, /Outra rua/], [{ isFree: false, priceCents: 5000 }, /pago/], [{ nome: "Outro" }, /Outro/]]) {
    const { final, steps } = await review({}, { source: page(over) });
    assert.equal(final.result, "check"); assert.equal(steps.source.status, "fix"); assert.match(steps.source.messages.join(" "), text);
  }
  const paid = await review({ isFree: false, priceCents: 3000 }, { source: page({ isFree: false, priceCents: 0 }) });
  assert.equal(paid.final.result, "approved", "preço preenchido pelo admin vale quando a fonte não publica preço");
  const unread = await review({}, { source: new Error("Não foi possível verificar a fonte oficial. Tente outra página de evento.") });
  assert.equal(unread.final.result, "check"); assert.match(unread.steps.source.messages[0], /abrir a página/);
  const gone = await review({}, { source: new Error("A fonte não confirma um evento público presencial vigente.") });
  assert.equal(gone.final.result, "check"); assert.match(gone.steps.source.messages[0], /não confirma mais/);
  const own = await review({ aiImport: null, banner: "/uploads/x.png" });
  assert.equal(own.final.result, "approved"); assert.deepEqual([own.steps.source.status, own.calls.inspect, own.calls.stored, own.calls.remote], ["skipped", 0, 1, 0]);
  const external = await review({ aiImport: null });
  assert.deepEqual([external.final.result, external.calls.remote], ["check", 0], "sem importação, capa externa não é baixada");
});

section("risk stays above everything", async () => {
  const scam = await review({ descricao: good.descricao + " Pagamento só por Pix direto na minha chave." });
  assert.equal(scam.final.result, "risk"); assert.equal(scam.calls.ai, 0, "não gasta IA"); assert.equal(scam.saved[0].verdict, "RED");
  assert.equal((await review({}, { sameDay: [{ nome: "CLOUD  masterclass!" }] })).final.result, "risk", "duplicado");
  assert.equal((await review({}, { ai: { ...aiOk, serious: true, category: "adult" } })).final.result, "risk");
});

section("never approves without a full answer", async () => {
  assert.equal((await review({}, { ai: null })).final.result, "check");
  assert.equal((await review({}, { image: null })).final.result, "check");
  assert.equal((await review({}, { image: png(300, 200) })).final.result, "check");
  assert.equal((await review({}, { image: Buffer.from("<svg/>") })).final.result, "check");
  for (const category of ["mismatch", "low_quality", "other"]) assert.equal((await review({}, { ai: { ...aiOk, category } })).final.result, "check");
  assert.equal((await review({ isFree: false, priceCents: 0 }, { source: page({ isFree: false }) })).final.result, "approved", "pago sem preço, mas com link oficial: o site mostra “Consulte os ingressos”");
  const noLink = await review({ isFree: false, priceCents: 0, linkParaCompra: "" }, { source: page({ isFree: false }) });
  assert.equal(noLink.final.result, "check", "pago sem preço e sem link de ingressos");
  assert.match(noLink.steps.data.messages.join(" "), /sem preço/);
  assert.equal((await review({ isFree: false, priceCents: 0, linkParaCompra: "javascript:alert(1)" }, { source: page({ isFree: false }) })).final.result, "check", "link inválido não conta");
  assert.equal((await review({ lat: null })).final.result, "check");
});

section("stops and races record nothing", async () => {
  for (const options of [{ env: {} }, { quota: false }, { ai: null, attempts: [{ provider: "gemini", outcome: "429" }] }]) {
    const { final, saved } = await review({}, options);
    assert.deepEqual([final.type, final.stop, saved.length], ["error", true, 0]);
  }
  const changed = await review({}, { concurrent: true });
  assert.deepEqual([changed.final.type, changed.final.stop, changed.saved.length], ["error", false, 0]);
  const decided = await review({ status: "PUBLISHED" });
  assert.deepEqual([decided.final.type, decided.calls.ai, decided.saved.length], ["error", 0, 0]);
});

section("bulk publish", async () => {
  const row = (id, result, createdAt, over = {}) => ({ id, updatedAt, dataInicio: "2026-12-13", dataFim: "2026-12-13", moderations: result ? [{ steps: result === "triage" ? { v: 1 } : { review: { result } }, createdAt }] : [], ...over });
  const later = new Date(updatedAt.getTime() + 1000), earlier = new Date(updatedAt.getTime() - 1000);
  const rows = [row("ok", "approved", later), row("edited", "approved", earlier), row("check", "check", later), row("triage", "triage", later), row("none"), row("past", "approved", later, { dataInicio: "2026-11-01", dataFim: "2026-11-01" })];
  let where;
  const ids = await reviewModule.publishableIds({ events: { findMany: async args => { where = args.where; return rows; } } }, rows.map(r => r.id), now);
  assert.deepEqual(ids, ["ok"]); assert.equal(where.status, "PENDING");
});

section("archive expired", async () => {
  const base = { nome: "x", dataInicio: "2026-11-25", dataFim: "2026-11-25", updatedAt, userId: "u", aiImport: null, user: { role: "PROMOTER" } };
  const rows = [{ ...base, id: "imported", aiImport: { id: "c" } }, { ...base, id: "promoter" }, { ...base, id: "future", dataFim: "2026-12-20" }, { ...base, id: "raced" }];
  const updates = {}, history = [], notices = [];
  const db = {
    user: { findUnique: async () => ({ name: "Gabriel" }) },
    events: { findMany: async () => rows, updateMany: async ({ where, data }) => { if (where.id === "raced") return { count: 0 }; assert.equal(where.status, "PENDING"); updates[where.id] = data.status; return { count: 1 }; } },
    eventHistory: { create: async ({ data }) => { history.push(data.eventId); } },
    notification: { createMany: async ({ data }) => { notices.push(...data); return { count: data.length }; } },
    favorite: { findMany: async () => [] }, follow: { findMany: async () => [] },
    $transaction: async fn => fn(db),
  };
  assert.deepEqual(await reviewModule.archiveExpired(db, rows.map(r => r.id), "adm", now), ["imported", "promoter"]);
  assert.deepEqual(updates, { imported: "DRAFT", promoter: "CHANGES_REQUESTED" }, "nunca ENDED, que é público");
  assert.deepEqual(history, ["imported", "promoter"]);
  assert.deepEqual(notices.map(n => n.userId), ["u"]);
});

section("cover download", async () => {
  const { allowedImageUrl, imageMime } = load("lib/moderation/remoteImage.ts");
  const source = "https://casa.example.com/evento/1";
  assert.ok(allowedImageUrl("https://images.sympla.com.br/a.png", source));
  assert.ok(allowedImageUrl("https://casa.example.com/a.png", source));
  for (const bad of ["http://images.sympla.com.br/a.png", "https://evil.example.org/a.png", "https://169.254.169.254/x", "https://localhost/x", "https://images.sympla.com.br:8443/a.png", "https://u:p@images.sympla.com.br/a.png", "file:///etc/passwd"]) assert.throws(() => allowedImageUrl(bad, source), bad);
  assert.equal(imageMime(png(1, 1)), "image/png"); assert.equal(imageMime(Buffer.from("<svg>")), null);
  const file = read("lib/moderation/remoteImage.ts");
  for (const text of ["isPublicSourceAddress(item.address)", "chosen.address", "MAX_BYTES", "MAX_REDIRECTS"]) assert.ok(file.includes(text), text);
});

section("queue helpers", async () => {
  const queue = load("lib/adminReviewQueue.ts");
  const make = (id, result, over = {}) => ({ id, nome: id, status: "PENDING", validate: false, triage: result ? { aiReview: { result, stale: false } } : null, ...over });
  const list = [make("a", "approved"), make("n"), make("r", "risk"), make("s", "approved", { triage: { aiReview: { result: "approved", stale: true } } }), make("p", "approved", { status: "PUBLISHED" })];
  assert.deepEqual(queue.countAiReviews(list), { approved: 1, check: 0, risk: 1, expired: 0 });
  assert.deepEqual(queue.aiReviewTargets(list).map(e => e.id), ["n", "s"], "só o que falta validar");
  assert.deepEqual(queue.aiReviewTargets([list[0], list[2]]).map(e => e.id), ["a", "r"], "tudo validado: refaz");
  assert.deepEqual(queue.sortQueue(list.slice(0, 3), "risk").map(e => e.id), ["r", "a", "n"]);
});

section("timeline", async () => {
  const timeline = load("lib/moderation/timeline.ts");
  const { saved } = await review({}, { ai: { ...aiOk, serious: true, category: "scam", reason: "segredo" } });
  const db = { events: { findUnique: async () => ({ id: "e1", nome: "x", status: "PENDING", userId: "org" }) }, eventModeration: { findMany: async () => [{ id: "m", ...saved[0] }] }, eventHistory: { findMany: async () => [] } };
  const admin = (await timeline.eventTriageTimeline(db, "e1", { id: "adm", role: "ADMIN" })).entries[0];
  assert.deepEqual([admin.title, admin.by, admin.steps.length], ["Validação por IA", "Gabriel", 4]);
  const owner = (await timeline.eventTriageTimeline(db, "e1", { id: "org", role: "PROMOTER" })).entries[0];
  assert.equal(owner.by, "Equipe EventMap"); assert.ok(!JSON.stringify(owner).includes("segredo") && !JSON.stringify(owner).includes("risco"), "organizador não vê a detecção");
});

section("route wiring", async () => {
  const route = read("app/api/admin/events/ai-review/route.ts");
  assert.ok(route.indexOf("checkOrigin(request)") < route.indexOf("getAuthenticatedAdminId(request)") && route.indexOf("getAuthenticatedAdminId(request)") < route.indexOf("schema.parse"));
  assert.ok(route.indexOf("publishableIds(prisma") < route.indexOf("validateEvents(allowed"), "só publica o que o servidor confirma");
  assert.ok(!/ENDED|deleteMany|events\.delete/.test(read("lib/moderation/aiReview.ts").replace(/\/\*[\s\S]*?\*\//g, "")), "a IA nunca exclui nem encerra");
  const workspace = read("components/MyComponents/admin/AdminReviewWorkspace.tsx");
  assert.ok(workspace.includes("onConfirm={confirmAiBulk}") && workspace.includes("<AiBulkDialog"), "publicar em lote passa pela confirmação");
  assert.equal(workspace.split("postAiBulk(").length, 3, "um único ponto de envio");
  assert.match(read("app/globals.css"), /prefers-reduced-motion: reduce\) \{ \.em-ai-scan/);
});

(async () => {
  for (const [name, fn] of sections) { try { await fn(); } catch (error) { console.error("FAIL:", name); throw error; } }
  console.log(`PASS: validação com IA do admin (${sections.length} seções)`);
})().catch(error => { console.error(error); process.exit(1); });
