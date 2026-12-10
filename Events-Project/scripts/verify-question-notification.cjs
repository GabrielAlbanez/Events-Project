// Regression: asking a question in the event community notifies the organizer and the team,
// never the person who asked. Runs the real mutateEvent with an in-memory database. No production access.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { randomUUID } = require("node:crypto");

let db;
const cache = new Map();
function load(filename) {
  filename = path.resolve(filename);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} }; cache.set(filename, module);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const localRequire = name => {
    if (name === "@/lib/prisma") return { __esModule: true, get default() { return db; } };
    if (name.startsWith("@/")) return load(name.slice(2) + ".ts");
    if (name.startsWith(".")) return load(path.resolve(path.dirname(filename), name) + ".ts");
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, module, module.exports);
  return module.exports;
}

const organizer = randomUUID(), helper = randomUUID(), participant = randomUUID(), eventId = randomUUID();
let state;
function reset() { state = { entries: [], notices: [], signals: [] }; }
const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value);
db = {
  $transaction: async work => work(db),
  user: { findUnique: async ({ where }) => ({ id: where.id, role: "BASIC" }) },
  events: { findUnique: async () => ({ id: eventId, nome: "Festa de teste", userId: organizer, status: "PUBLISHED" }) },
  communityTeamMember: {
    findUnique: async ({ where }) => where.eventId_userId.userId === helper ? { eventId, userId: helper } : null,
    findMany: async ({ where }) => { assert.equal(where.eventId, eventId); return [{ userId: helper }]; },
  },
  communityEntry: {
    count: async () => state.entries.length,
    create: async ({ data }) => { const row = { id: randomUUID(), createdAt: new Date(), ...data }; state.entries.push(row); return row; },
  },
  communitySignal: { create: async ({ data }) => { state.signals.push(data.room); return data; } },
  notification: {
    findFirst: async ({ where }) => state.notices.find(row => matches(row, where)) ?? null,
    create: async ({ data }) => { const row = { id: randomUUID(), readAt: null, createdAt: new Date(), pushedAt: null, ...data }; state.notices.push(row); return row; },
    update: async ({ where, data }) => { const row = state.notices.find(item => item.id === where.id); assert.ok(row); Object.assign(row, data); return row; },
  },
};

async function run() {
  const { communityActionSchema: schema } = load("schemas/community.ts");
  const { mutateEvent } = load("lib/community/events.ts");
  const ask = (userId, text) => mutateEvent(eventId, { id: userId, role: "BASIC" }, schema.parse({ action: "question.ask", text }));
  const recipients = () => state.notices.map(notice => notice.userId).sort();

  reset();
  await ask(participant, "boa tarde! tem algum estacionamento no local?");
  assert.equal(state.entries.length, 1, "the question is saved");
  assert.deepEqual(recipients(), [organizer, helper].sort(), "organizer and team are notified");
  for (const notice of state.notices) {
    assert.equal(notice.type, "COMMUNITY");
    assert.equal(notice.href, `/eventos/${eventId}/comunidade`);
    assert.equal(notice.title, "Nova pergunta: Festa de teste");
    assert.equal(notice.message, "boa tarde! tem algum estacionamento no local?");
    assert.equal(notice.groupKey, `question:${eventId}`);
  }
  assert.ok(state.signals.includes(`user:${organizer}`) && state.signals.includes(`user:${helper}`), "bell refresh signal goes to each recipient");
  assert.ok(!state.signals.includes(`user:${participant}`), "the asker gets no signal");
  console.log("PASS question notification: a participant question notifies the organizer and the team, not the asker");

  await ask(participant, "e é gratuito?");
  assert.equal(state.notices.length, 2, "a second unread question updates the same notice instead of flooding the bell");
  assert.ok(state.notices.every(notice => notice.message === "e é gratuito?" && notice.pushedAt === null), "the notice shows the latest question and is pushed again");
  state.notices.find(notice => notice.userId === organizer).readAt = new Date();
  await ask(participant, "pode levar pet?");
  assert.equal(state.notices.filter(notice => notice.userId === organizer).length, 2, "after reading, a new question creates a fresh notice");
  console.log("PASS question notification: unread notices are grouped per event and a read notice does not hide new questions");

  reset();
  await ask(organizer, "Teste do organizador");
  assert.deepEqual(recipients(), [helper], "the organizer is not notified about their own question");
  reset();
  await ask(helper, "Pergunta da equipe");
  assert.deepEqual(recipients(), [organizer], "a team member is not notified about their own question");
  console.log("PASS question notification: whoever asks (organizer or team) is never notified about their own question");

  reset();
  const long = "x".repeat(1000);
  await ask(participant, long);
  assert.ok(state.notices.every(notice => notice.message.length === 160 && notice.message.endsWith("…")), "long questions are truncated to the notification limit");
  console.log("PASS question notification: long questions fit the 160-character notification limit");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
