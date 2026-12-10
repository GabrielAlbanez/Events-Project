// Regression: asking a question in the event community notifies the organizer and the team,
// never the person who asked. Runs the real mutateEvent and the real realtime notification worker
// (server/notificationWorker.mts) with an in-memory database. No production access.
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
    if (name.startsWith(".")) { const target = path.resolve(path.dirname(filename), name); return load(target.endsWith(".js") ? target.slice(0, -3) + ".ts" : target + ".ts"); }
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, module, module.exports);
  return module.exports;
}

const organizer = randomUUID(), helper = randomUUID(), participant = randomUUID(), eventId = randomUUID();
let state;
function reset() { state = { entries: [], notices: [], signals: [] }; }
const matches = (row, where) => Object.entries(where).every(([key, value]) => {
  if (value && typeof value === "object" && !(value instanceof Date)) {
    if ("in" in value) return value.in.includes(row[key]);
    return (!("gte" in value) || row[key] >= value.gte) && (!("lte" in value) || row[key] <= value.lte);
  }
  return row[key] === value;
});
const pick = (row, select) => select ? Object.fromEntries(Object.keys(select).map(key => [key, row[key]])) : row;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
db = {
  $transaction: async work => work(db),
  user: { findUnique: async ({ where }) => ({ id: where.id, role: "BASIC" }) },
  events: { findUnique: async () => ({ id: eventId, nome: "Festa de teste", userId: organizer, status: "PUBLISHED" }), findMany: async () => [] },
  communityTeamMember: {
    findUnique: async ({ where }) => where.eventId_userId.userId === helper ? { eventId, userId: helper } : null,
    findMany: async ({ where }) => { assert.equal(where.eventId, eventId); return [{ userId: helper }]; },
  },
  communityEntry: {
    count: async () => state.entries.length,
    create: async ({ data }) => { const row = { id: randomUUID(), createdAt: new Date(), ...data }; state.entries.push(row); return row; },
  },
  communitySignal: {
    create: async ({ data }) => { state.signals.push(data.room); return data; },
    createMany: async ({ data }) => { state.signals.push(...data.map(row => row.room)); return { count: data.length }; },
  },
  favorite: { findMany: async () => [] },
  eventRegistration: { findMany: async () => [] },
  notification: {
    findFirst: async ({ where }) => state.notices.find(row => matches(row, where)) ?? null,
    findMany: async ({ where, select }) => state.notices.filter(row => matches(row, where)).map(row => pick(row, select)),
    create: async ({ data }) => { const row = { id: randomUUID(), readAt: null, createdAt: new Date(), pushedAt: null, ...data }; state.notices.push(row); return row; },
    createMany: async ({ data }) => { for (const item of data) state.notices.push({ id: randomUUID(), readAt: null, createdAt: new Date(), pushedAt: null, ...item }); return { count: data.length }; },
    update: async ({ where, data }) => { const row = state.notices.find(item => item.id === where.id); assert.ok(row); Object.assign(row, data); return row; },
    updateMany: async ({ where, data }) => { const rows = state.notices.filter(row => matches(row, where)); rows.forEach(row => Object.assign(row, data)); return { count: rows.length }; },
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

  for (const notice of state.notices) notice.pushedAt = new Date();
  await pause(5);
  await ask(participant, "e é gratuito?");
  assert.equal(state.notices.length, 2, "a second unread question updates the same notice instead of flooding the bell");
  assert.ok(state.notices.every(notice => notice.message === "e é gratuito?" && notice.pushedAt === null), "the notice shows the latest question and is pushed again");
  assert.ok(state.notices.every(notice => notice.title === "2 perguntas novas: Festa de teste"), "the grouped notice shows how many questions arrived");
  await pause(5);
  await ask(participant, "tem chapelaria?");
  assert.ok(state.notices.every(notice => notice.title === "3 perguntas novas: Festa de teste"), "the count keeps growing while the notice stays unread");
  state.notices.find(notice => notice.userId === organizer).readAt = new Date();
  await ask(participant, "pode levar pet?");
  const organizerNotices = state.notices.filter(notice => notice.userId === organizer);
  assert.equal(organizerNotices.length, 2, "after reading, a new question creates a fresh notice");
  assert.equal(organizerNotices.find(notice => !notice.readAt).title, "Nova pergunta: Festa de teste", "a fresh notice starts the count again");
  assert.equal(state.notices.find(notice => notice.userId === helper).title, "4 perguntas novas: Festa de teste", "each recipient keeps their own count");
  console.log("PASS question notification: unread notices are grouped per event, show the count, and a read notice does not hide new questions");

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

  reset();
  const bigTeam = Array.from({ length: 50 }, () => randomUUID());
  const teamLookup = db.communityTeamMember.findMany;
  const queries = { count: 0 };
  db.communityTeamMember.findMany = async () => bigTeam.map(userId => ({ userId }));
  const counted = ["findFirst", "findMany", "create", "createMany", "update", "updateMany"];
  const originals = Object.fromEntries(counted.map(name => [name, db.notification[name]]));
  for (const name of counted) db.notification[name] = async (...args) => { queries.count++; return originals[name](...args); };
  try {
    await ask(participant, "primeira da equipe grande");
    await pause(5);
    await ask(participant, "segunda da equipe grande");
  } finally {
    Object.assign(db.notification, originals);
    db.communityTeamMember.findMany = teamLookup;
  }
  assert.equal(state.notices.length, 51, "organizer and 50 team members get one notice each");
  assert.ok(state.notices.every(notice => notice.title === "2 perguntas novas: Festa de teste"));
  // Same unread count for everyone here, so one updateMany: queries grow with the distinct unread counts (at most the team size), not with each person.
  assert.ok(queries.count <= 6, `a team of 50 with one shared unread count takes a few batched queries (got ${queries.count})`);
  console.log("PASS question notification: a team of 50 is notified in batched queries (one update per distinct unread count)");

  await workerCoversBackToBackQuestions(ask);
}

// The realtime worker re-scans a 60 s window every 5 s. A grouped notice keeps its id and only gets a
// newer createdAt, so the second question inside that window must still refresh the bell.
async function workerCoversBackToBackQuestions(ask) {
  for (const key of ["WEB_PUSH_PUBLIC_KEY", "WEB_PUSH_PRIVATE_KEY", "WEB_PUSH_SUBJECT"]) delete process.env[key];
  const { startNotificationWorker, notificationDeliveryKey } = load("server/notificationWorker.mts");
  const at = new Date();
  assert.notEqual(notificationDeliveryKey({ id: "a", createdAt: at }), notificationDeliveryKey({ id: "a", createdAt: new Date(at.getTime() + 1) }), "a rewritten notice gets a new delivery key");
  reset();
  const emitted = [];
  const timers = [];
  const realSetInterval = global.setInterval;
  global.setInterval = (fn, ms) => { timers.push({ fn, ms }); return realSetInterval(() => {}, 1 << 30); };
  let stop;
  try { stop = startNotificationWorker(db, (userId, event) => emitted.push(`${event}:${userId}`), () => {}); }
  finally { global.setInterval = realSetInterval; }
  const poll = timers.find(timer => timer.ms === 5000).fn;
  const tick = async () => { emitted.length = 0; poll(); await pause(5); return emitted.slice().sort(); };
  const expected = [`notification-updated:${helper}`, `notification-updated:${organizer}`].sort();
  try {
    await pause(5);
    await ask(participant, "primeira pergunta");
    assert.deepEqual(await tick(), expected, "the first question refreshes the organizer and team bell");
    assert.deepEqual(await tick(), [], "an unchanged notice is not announced twice");
    await pause(5);
    await ask(participant, "segunda pergunta logo depois");
    assert.deepEqual(await tick(), expected, "a second question within a minute refreshes the bell again");
    assert.deepEqual(await tick(), [], "the rewritten notice is announced once");
  } finally { stop(); }
  console.log("PASS question notification: the worker announces two back-to-back questions within the 60 s window");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
