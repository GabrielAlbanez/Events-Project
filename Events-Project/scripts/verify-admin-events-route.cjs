// GET /api/admin/events: a resposta é um contrato da fila de revisão. O JSON e a consulta abaixo foram gravados
// com a rota de antes da extração para lib/services/adminEvents.ts e precisam sair idênticos, byte a byte.
// Offline: banco e sessão falsos.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
function load(file, deps, cache = new Map()) {
  const base = path.isAbsolute(file) ? file : path.join(root, file);
  const full = [base, `${base}.ts`, `${base}.tsx`].find(item => fs.existsSync(item) && fs.statSync(item).isFile());
  if (!full) throw new Error(`Cannot resolve ${file}`);
  if (cache.has(full)) return cache.get(full).exports;
  const loaded = { exports: {} };
  cache.set(full, loaded);
  const output = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const localRequire = name => {
    if (name in deps) return deps[name];
    if (name.startsWith("@/")) return load(name.slice(2), deps, cache);
    if (name.startsWith(".")) return load(path.resolve(path.dirname(full), name), deps, cache);
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

const at = value => new Date(value);
const base = {
  id: "ev-1", nome: "Festival \"Açaí\" de Verão", banner: "https://img.example/a.png", carrossel: ["https://img.example/b.png"], descricao: "Linha 1\nLinha 2 <b>ok</b>",
  organizerName: "Coletivo Ação", dataInicio: "2027-01-10", dataFim: "2027-01-11", linkParaCompra: "", endereco: "Rua A, 10, Campinas, SP", userId: "u1", validate: false,
  status: "PENDING", category: "Música", priceCents: 2500, isFree: false, lat: -22.9, lng: -47.06, startTime: "19:00", endTime: null, timezone: "America/Sao_Paulo",
  capacity: 100, ageRating: "18", accessibilityInfo: null, participationInfo: null, validatedAt: null, recurrenceSeriesId: null,
  aiImport: { sourceUrl: "https://fonte.example/1", sourceVerifiedAt: at("2026-12-01T10:00:00.000Z") }, user: { id: "u1", name: "Ana", image: null },
  reviewNote: null, updatedAt: at("2026-12-20T10:00:00.000Z"), moderations: [],
};
const moderation = over => ({ verdict: "RED", trust: "NEW", reasons: ["Conferir o local."], aiUsed: true, steps: null, createdAt: at("2026-12-20T11:00:00.000Z"), ...over });
const review = result => ({ v: 1, applied: "admin", items: [], review: { result, by: "adm" } });
const rows = [
  { ...base, moderations: [moderation({ steps: review("check") })] },
  // Editado depois da validação por IA.
  { ...base, id: "ev-2", moderations: [moderation({ steps: review("approved"), createdAt: at("2026-12-20T09:00:00.000Z") })] },
  // Triagem antiga: motivos que não são texto saem da lista, e não há validação por IA.
  { ...base, id: "ev-3", validate: null, status: "PUBLISHED", validatedAt: at("2026-12-19T08:30:00.000Z"), aiImport: null, moderations: [moderation({ verdict: "GREEN", trust: "TRUSTED", aiUsed: false, reasons: ["ok", 7, null, { a: 1 }] })] },
  { ...base, id: "ev-4", moderations: [moderation({ verdict: "YELLOW", reasons: "texto solto", steps: review("inventado") })] },
  // Sem triagem, sem conta de organizador e com nota de revisão.
  { ...base, id: "ev-5", status: "CHANGES_REQUESTED", user: null, userId: null, lat: null, lng: null, reviewNote: "Corrija a data." },
];

const query = {
  where: { status: { not: "DRAFT" } },
  select: {
    id: true, nome: true, banner: true, carrossel: true, descricao: true, organizerName: true, dataInicio: true, dataFim: true, linkParaCompra: true, endereco: true,
    userId: true, validate: true, status: true, category: true, priceCents: true, isFree: true, lat: true, lng: true, startTime: true, endTime: true, timezone: true,
    capacity: true, ageRating: true, accessibilityInfo: true, participationInfo: true, validatedAt: true, recurrenceSeriesId: true,
    aiImport: { select: { sourceUrl: true, sourceVerifiedAt: true } }, user: { select: { id: true, name: true, image: true } },
    reviewNote: true, updatedAt: true,
    moderations: { orderBy: { createdAt: "desc" }, take: 1, select: { verdict: true, trust: true, reasons: true, aiUsed: true, steps: true, createdAt: true } },
  },
  orderBy: { updatedAt: "desc" },
};
const goldenFile = path.join(__dirname, "fixtures", "admin-events-route.golden.json");

function setup({ admin = "adm", findMany } = {}) {
  const calls = [];
  const prisma = { events: { findMany: async args => { calls.push(args); return findMany ? findMany() : rows; } } };
  const { GET } = load("app/api/admin/events/route.ts", {
    "@/lib/prisma": { __esModule: true, default: prisma },
    "@/lib/adminAuth": { getAuthenticatedAdminId: async () => admin },
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
  });
  return { GET, calls };
}

(async () => {
  const ok = setup();
  const response = await ok.GET({});
  const body = await response.text();
  if (process.argv.includes("--record")) { fs.writeFileSync(goldenFile, body); console.log("golden gravado"); return; }
  assert.equal(response.status, 200);
  assert.equal(body, fs.readFileSync(goldenFile, "utf8"), "o JSON da rota mudou");
  assert.deepEqual(ok.calls, [query], "a consulta ao banco mudou");
  assert.equal(body.includes("updatedAt"), false, "a data interna de edição continua fora da resposta");

  const empty = await setup({ findMany: () => [] }).GET({});
  assert.equal(await empty.text(), "[]");

  const denied = setup({ admin: null });
  const refused = await denied.GET({});
  assert.equal(refused.status, 403);
  assert.equal(await refused.text(), "{\"message\":\"Acesso negado.\"}");
  assert.equal(denied.calls.length, 0, "sem admin, nada é lido");

  const broken = await setup({ findMany: () => { throw new Error("db"); } }).GET({});
  assert.equal(broken.status, 503);
  assert.equal(await broken.text(), "{\"message\":\"Não foi possível carregar eventos.\"}");
  console.log("GET /api/admin/events: JSON, consulta e erros iguais aos gravados.");
})().catch(error => { console.error(error); process.exit(1); });
