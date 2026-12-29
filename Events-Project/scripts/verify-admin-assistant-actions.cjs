// Admin assistant: propose, confirm once, expire, cancel and log (lib/assistant/actions.ts).
// Offline by default (in-memory database). With --database, the same checks run on a disposable local
// PostgreSQL that already has the migrations (ASSISTANT_TEST_DATABASE_URL): npm run test:admin-assistant:db
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
function load(file) {
  const mod = { exports: {} };
  const source = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)((name) => {
    if (name === "@/lib/prisma") return { __esModule: true, default: null };
    if (name === "./plan") return load("lib/assistant/plan.ts");
    return name.startsWith("@/") ? load(`${name.slice(2)}.ts`) : require(name);
  }, mod, mod.exports);
  return mod.exports;
}
const actions = load("lib/assistant/actions.ts");

/** Only the calls that actions.ts makes. JSON goes through a copy with reversed keys, as JSONB does not keep their order. */
function memoryDatabase() {
  const rows = new Map(), events = new Map();
  const jsonb = (value) => JSON.parse(JSON.stringify(value), (_, item) => item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).reverse()) : item);
  const matches = (row, where) => Object.entries(where).every(([key, want]) => {
    if (want === undefined) return true;
    if (want === null || typeof want !== "object") return row[key] === want;
    if ("in" in want) return want.in.includes(row[key]);
    return row[key] !== null && ("gt" in want ? row[key] > want.gt : row[key] <= want.lte);
  });
  // PostgreSQL refuses NUL and half of a surrogate pair in text and in JSONB.
  const storable = (work) => async (args) => {
    JSON.stringify(args, (_, item) => { if (typeof item === "string" && /[\0\p{Cs}]/u.test(item)) throw new Error("PostgreSQL: unsupported Unicode in text"); return item; });
    return work(args);
  };
  const guarded = (model) => Object.fromEntries(Object.entries(model).map(([name, work]) => [name, storable(work)]));
  const db = {
    adminAssistantAction: guarded({
      create: async ({ data }) => {
        const row = { id: randomUUID(), result: null, snapshot: null, expiresAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        for (const key of ["params", "snapshot"]) row[key] = row[key] && jsonb(row[key]);
        rows.set(row.id, row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        const found = [...rows.values()].filter((row) => matches(row, where));
        for (const row of found) Object.assign(row, data);
        return { count: found.length };
      },
      update: async ({ where, data }) => Object.assign(rows.get(where.id), data),
      findFirst: async ({ where }) => [...rows.values()].find((row) => matches(row, where)) ?? null,
      findUniqueOrThrow: async ({ where }) => ({ ...rows.get(where.id) }),
      findMany: async ({ where }) => [...rows.values()].filter((row) => matches(row, where)),
    }),
    events: guarded({
      create: async ({ data }) => { events.set(data.id, { updatedAt: new Date(), ...data }); },
      update: async ({ where, data }) => { const event = events.get(where.id); Object.assign(event, { updatedAt: new Date(event.updatedAt.getTime() + 1) }, data); },
      delete: async ({ where }) => { events.delete(where.id); },
      findUnique: async ({ where }) => (events.has(where.id) ? { ...events.get(where.id) } : null),
    }),
    $transaction: (work) => work(db),
  };
  return db;
}

function realDatabase(address) {
  const url = new URL(address);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.pathname !== "/eventmap_assistant_test") {
    throw new Error("Refused: this test only runs on the local disposable database eventmap_assistant_test.");
  }
  const { PrismaClient } = require("@prisma/client");
  return new PrismaClient({ datasourceUrl: address });
}

function verifyMigration() {
  const sql = read("prisma/migrations/20261227120000_admin_assistant_action/migration.sql").replace(/^--.*$/gm, "");
  const statements = sql.split(";").map((item) => item.trim()).filter(Boolean);
  assert.equal(statements.length, 3);
  for (const statement of statements) assert.match(statement, /^CREATE (TABLE|INDEX) "AdminAssistantAction/);
  assert.doesNotMatch(sql, /\b(ALTER|DROP|TYPE|REFERENCES|UPDATE|DELETE|INSERT)\b/);
  console.log("PASS: the migration only creates the new table and its indexes");
}

async function verifyActions(db) {
  const admin = `admin-${randomUUID()}`, other = `admin-${randomUUID()}`;
  const row = (id) => db.adminAssistantAction.findFirst({ where: { id } });
  const rowsOf = (adminId) => db.adminAssistantAction.findMany({ where: { adminId } });
  const refused = (status, code) => (error) => { assert.equal(error.status, status); assert.equal(error.code, code); return true; };
  const newEvent = async () => {
    const id = randomUUID();
    await db.events.create({ data: { id, nome: "Festival X", banner: "/x.jpg", descricao: "Evento de teste", dataInicio: "2099-01-12", dataFim: "2099-01-12", linkParaCompra: "", endereco: "Campinas", status: "PENDING" } });
    return id;
  };
  const propose = (eventId, now) => actions.proposeAction(db, { adminId: admin, tool: "propose_approve", phrase: "Aprova o Festival X", params: { eventId } }, now);

  // Proposal: pending row, two minutes, snapshot, and the event stays as it was.
  const eventId = await newEvent();
  const start = new Date();
  const proposal = await propose(eventId, start);
  let saved = await row(proposal.id);
  assert.equal(saved.status, "PENDING_CONFIRMATION");
  assert.equal(saved.adminId, admin);
  assert.equal(saved.tool, "propose_approve");
  assert.equal(saved.phrase, "Aprova o Festival X");
  assert.equal(saved.expiresAt.getTime() - start.getTime(), 120_000);
  assert.deepEqual({ ...saved.params }, { eventId });
  assert.equal(saved.snapshot.status, "PENDING");
  assert.equal(saved.snapshot.updatedAt, (await db.events.findUnique({ where: { id: eventId } })).updatedAt.toISOString());
  assert.equal((await db.events.findUnique({ where: { id: eventId } })).status, "PENDING");

  // Closed list of tools and checked params; every refusal is logged.
  const invalid = [
    ["delete_event", { eventId }], ["constructor", { eventId }], ["propose_approve", {}], ["propose_approve", { eventId, all: true }],
    ["propose_approve", null], ["propose_request_changes", { eventId, reason: "não" }], ["propose_request_changes", { eventId, reason: "a".repeat(2001) }],
  ];
  const strict = `admin-${randomUUID()}`;
  for (const [tool, params] of invalid) await assert.rejects(actions.proposeAction(db, { adminId: strict, tool, phrase: "x", params }), refused(400, "invalid"));
  await assert.rejects(actions.proposeAction(db, { adminId: strict, tool: "propose_approve", phrase: "x", params: { eventId: randomUUID() } }), refused(404, "not_found"));
  // Only an event under review can be approved or sent back, and that is refused at the proposal.
  for (const status of ["DRAFT", "PUBLISHED", "CHANGES_REQUESTED", "CANCELLED"]) {
    const id = await newEvent();
    await db.events.update({ where: { id }, data: { status } });
    for (const params of [{ eventId: id }, { eventId: id, reason: "falta o endereço" }]) {
      await assert.rejects(actions.proposeAction(db, { adminId: strict, tool: params.reason ? "propose_request_changes" : "propose_approve", phrase: "x", params }), refused(409, "not_pending"));
    }
  }
  const failed = await rowsOf(strict);
  assert.equal(failed.length, invalid.length + 1 + 8);
  assert.ok(failed.every((item) => item.status === "FAILED" && item.expiresAt === null && item.result));
  console.log("PASS: proposal stores a pending action with checked params and never changes the event");

  // CA 2: unknown id, another admin, expired.
  await assert.rejects(actions.confirmAction(db, { actionId: randomUUID(), adminId: admin }), refused(404, "not_found"));
  await assert.rejects(actions.confirmAction(db, { actionId: proposal.id, adminId: other }), refused(404, "not_found"));
  await assert.rejects(actions.cancelAction(db, { actionId: proposal.id, adminId: other }), refused(404, "not_found"));
  assert.equal((await row(proposal.id)).status, "PENDING_CONFIRMATION", "another admin cannot use up the action");
  const denied = await rowsOf(other);
  assert.deepEqual(denied.map((item) => [item.tool, item.status]).sort(), [["cancel_action", "DENIED"], ["confirm_action", "DENIED"]]);
  const deadline = new Date(start.getTime() + actions.ACTION_TTL_MS);
  await assert.rejects(actions.confirmAction(db, { actionId: proposal.id, adminId: admin }, deadline), refused(410, "expired"));
  assert.equal((await row(proposal.id)).status, "EXPIRED");
  await assert.rejects(actions.confirmAction(db, { actionId: proposal.id, adminId: admin }), refused(410, "expired"));
  console.log("PASS: confirmation refuses unknown, foreign and expired actions");

  // CA 3: single use, also with calls at the same time.
  const reason = "falta o endereço";
  const once = await actions.proposeAction(db, { adminId: admin, tool: "propose_request_changes", phrase: "Recusa", params: { reason, eventId } });
  const calls = await Promise.allSettled(Array.from({ length: 20 }, () => actions.confirmAction(db, { actionId: once.id, adminId: admin })));
  const winners = calls.filter((call) => call.status === "fulfilled");
  assert.equal(winners.length, 1);
  for (const call of calls) if (call.status === "rejected") refused(409, "already_used")(call.reason);
  assert.deepEqual({ ...winners[0].value.params }, { eventId, reason });
  assert.equal(winners[0].value.tool, "propose_request_changes");
  assert.equal((await row(once.id)).status, "CONFIRMED");
  await actions.finishAction(db, { actionId: once.id, adminId: admin, status: "EXECUTED", result: "Correção enviada." });
  await assert.rejects(actions.finishAction(db, { actionId: once.id, adminId: admin, status: "FAILED", result: "x" }), refused(409, "already_used"));
  await assert.rejects(actions.confirmAction(db, { actionId: once.id, adminId: admin }), refused(409, "already_used"));
  saved = await row(once.id);
  assert.deepEqual([saved.status, saved.result], ["EXECUTED", "Correção enviada."]);
  console.log("PASS: an action is confirmed once, even with 20 calls at the same time");

  // The event changed (edited, new status, deleted) or the stored params were altered.
  const changes = [
    (id) => db.events.update({ where: { id }, data: { nome: "Outro nome" } }),
    (id) => db.events.update({ where: { id }, data: { status: "PUBLISHED" } }),
    (id) => db.events.delete({ where: { id } }),
  ];
  for (const change of changes) {
    const id = await newEvent();
    const stale = await propose(id);
    await change(id);
    await assert.rejects(actions.confirmAction(db, { actionId: stale.id, adminId: admin }), refused(409, "event_changed"));
    assert.equal((await row(stale.id)).status, "FAILED");
  }
  const tampered = await propose(eventId);
  await db.adminAssistantAction.updateMany({ where: { id: tampered.id }, data: { params: { eventId: await newEvent() } } });
  await assert.rejects(actions.confirmAction(db, { actionId: tampered.id, adminId: admin }), refused(400, "invalid"));
  assert.equal((await row(tampered.id)).status, "FAILED");
  console.log("PASS: confirmation refuses an event that changed and altered params");

  // Cancel and expire.
  const cancelled = await propose(eventId);
  await actions.cancelAction(db, { actionId: cancelled.id, adminId: admin });
  assert.equal((await row(cancelled.id)).status, "CANCELLED");
  await assert.rejects(actions.confirmAction(db, { actionId: cancelled.id, adminId: admin }), refused(409, "already_used"));
  const old = await propose(eventId, new Date(Date.now() - 180_000)), fresh = await propose(eventId);
  assert.equal(await actions.expireActions(db, new Date(), { adminId: admin }), 1);
  assert.equal((await row(old.id)).status, "EXPIRED");
  assert.equal((await row(fresh.id)).status, "PENDING_CONFIRMATION");
  await assert.rejects(actions.finishAction(db, { actionId: fresh.id, adminId: admin, status: "EXECUTED", result: "x" }), refused(409, "already_used"));
  console.log("PASS: cancel and expire close the action; an unconfirmed one cannot be marked as executed");

  // Cancelling an overdue action closes it as EXPIRED without an error; the other refusals stay.
  const overdue = await propose(eventId, new Date(Date.now() - 180_000));
  await assert.rejects(actions.cancelAction(db, { actionId: overdue.id, adminId: other }), refused(404, "not_found"));
  assert.equal((await row(overdue.id)).status, "PENDING_CONFIRMATION", "another admin cannot close it");
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal(await actions.cancelAction(db, { actionId: overdue.id, adminId: admin }), undefined);
    assert.equal((await row(overdue.id)).status, "EXPIRED");
  }
  await assert.rejects(actions.cancelAction(db, { actionId: cancelled.id, adminId: admin }), refused(409, "already_used"));
  await assert.rejects(actions.cancelAction(db, { actionId: once.id, adminId: admin }), refused(409, "already_used"));
  console.log("PASS: cancelling an expired action closes it as EXPIRED in silence");

  // Text that PostgreSQL cannot store is refused with a log row, never an unhandled database error (CA 5).
  const hostile = `admin-${randomUUID()}`;
  const badText = ["\0", "\ud800"];
  for (const bad of badText) {
    for (const [tool, params] of [
      ["propose_approve", { eventId: `${eventId}${bad}` }], ["propose_request_changes", { eventId: `${bad}${eventId}`, reason }], ["propose_request_changes", { eventId, reason: `falta${bad} o endereço` }],
    ]) await assert.rejects(actions.proposeAction(db, { adminId: hostile, tool, phrase: `Aprova${bad}`, params }), refused(400, "invalid"));
  }
  assert.deepEqual((await rowsOf(hostile)).map((item) => [item.status, item.phrase]), Array(6).fill(["FAILED", "Aprova"]));
  const badIds = [...badText.map((bad) => `${fresh.id}${bad}`), "", "1", "' OR 1=1", `${fresh.id}0`, "x".repeat(5000), null, undefined, { not: "" }];
  const probe = `admin-${randomUUID()}`;
  for (const actionId of badIds) {
    await assert.rejects(actions.confirmAction(db, { actionId, adminId: probe }), refused(404, "not_found"));
    await assert.rejects(actions.cancelAction(db, { actionId, adminId: probe }), refused(404, "not_found"));
    await assert.rejects(actions.finishAction(db, { actionId, adminId: probe, status: "EXECUTED", result: "x" }), refused(404, "not_found"));
  }
  const probes = await rowsOf(probe);
  assert.equal(probes.length, badIds.length * 3, "one log row for each refusal");
  assert.ok(probes.every((item) => item.status === "DENIED" && item.params.raw.length <= 2000));
  assert.equal((await row(fresh.id)).status, "PENDING_CONFIRMATION");
  console.log("PASS: NUL, broken Unicode and ids that are not a UUID are refused and logged");

  // The process stopped between the claim and finishAction: the row closes as UNKNOWN and nothing runs again.
  const crash = async (minutesAgo) => {
    const at = new Date(Date.now() - minutesAgo * 60_000);
    const { id } = await propose(eventId, at);
    await actions.confirmAction(db, { actionId: id, adminId: admin }, at);
    return id;
  };
  const operations = {
    propose: () => propose(eventId),
    confirm: () => actions.confirmAction(db, { actionId: randomUUID(), adminId: other }).catch(() => {}),
    cancel: () => actions.cancelAction(db, { actionId: randomUUID(), adminId: other }).catch(() => {}),
  };
  for (const [name, operation] of Object.entries(operations)) {
    const running = await crash(5), stuck = await crash(30);
    assert.equal((await row(stuck)).status, "CONFIRMED");
    await operation();
    saved = await row(stuck);
    assert.equal(saved.status, "UNKNOWN", `${name} closes what was left behind, also from another admin`);
    assert.match(saved.result, /Resultado desconhecido/);
    assert.equal((await row(running)).status, "CONFIRMED", "one that may still be running is not touched");
    await assert.rejects(actions.confirmAction(db, { actionId: stuck, adminId: admin }), refused(409, "already_used"));
    await assert.rejects(actions.cancelAction(db, { actionId: stuck, adminId: admin }), refused(409, "already_used"));
    assert.equal((await row(stuck)).status, "UNKNOWN", "never confirmed again");
    // A slow service that ends after the sweep still records the real result, once.
    await actions.finishAction(db, { actionId: stuck, adminId: admin, status: "EXECUTED", result: "Publicado." });
    assert.deepEqual([(await row(stuck)).status, (await row(stuck)).result], ["EXECUTED", "Publicado."]);
    await assert.rejects(actions.finishAction(db, { actionId: stuck, adminId: admin, status: "FAILED", result: "x" }), refused(409, "already_used"));
  }
  assert.equal(await actions.settleStuckActions(db), 0, "finished rows are never reopened");
  console.log("PASS: an action left as CONFIRMED closes as UNKNOWN and is never run again");

  // Housekeeping never blocks the admin.
  const quiet = console.error;
  console.error = () => {};
  try {
    const flaky = { ...db, events: db.events, $transaction: db.$transaction.bind(db), adminAssistantAction: new Proxy(db.adminAssistantAction, {
      get: (model, name) => name !== "updateMany" ? model[name] : (args) => args.where.status === "CONFIRMED" && args.data.status === "UNKNOWN" ? Promise.reject(new Error("sweep")) : model.updateMany(args),
    }) };
    await actions.proposeAction(flaky, { adminId: admin, tool: "propose_approve", phrase: "x", params: { eventId } });
  } finally { console.error = quiet; }
  console.log("PASS: a failed sweep does not stop the operation");

  // CA 5: the log accepts every final status, with bounded text.
  const logger = `admin-${randomUUID()}`;
  const phrase = `a\0${"🎉".repeat(400)}`;
  for (const status of ["EXECUTED", "CANCELLED", "EXPIRED", "FAILED", "DENIED", "REFUSED_SCOPE", "UNKNOWN"]) {
    const id = await actions.logAction(db, { adminId: logger, tool: "search_events", phrase, params: { q: "x".repeat(5000) }, status, result: "ok" });
    saved = await row(id);
    assert.equal(saved.status, status);
    assert.equal(Array.from(saved.phrase).length, actions.PHRASE_MAX);
    assert.ok(!saved.phrase.includes("\0") && saved.phrase.endsWith("🎉"));
    assert.ok(saved.params.raw.length <= 2000);
    assert.equal(saved.paramsHash, actions.hashParams(saved.tool, saved.params));
    assert.ok(saved.createdAt instanceof Date);
  }
  console.log("PASS: the log keeps who, phrase, tool, params, status and time for every outcome");
}

(async () => {
  verifyMigration();
  const address = process.env.ASSISTANT_TEST_DATABASE_URL;
  if (process.argv.includes("--database") && !address) throw new Error("Set ASSISTANT_TEST_DATABASE_URL.");
  const db = process.argv.includes("--database") ? realDatabase(address) : memoryDatabase();
  try { await verifyActions(db); } finally { await db.$disconnect?.(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
