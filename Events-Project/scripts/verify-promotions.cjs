// Offline checks for paid event highlights (Pix manual + admin review).
// Pure helpers in lib/promotions.ts and the real service against in-memory persistence.
// No database, network or production writes.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("typescript");

let db;
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} };
  cache.set(file, mod);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const resolve = (name) => {
    if (name === "@/lib/prisma") return { __esModule: true, get default() { return db; } };
    if (name.startsWith("@/")) return load(name.slice(2) + ".ts");
    if (name.startsWith(".")) {
      const base = path.resolve(path.dirname(file), name.replace(/\.js$/, ""));
      return load(fs.existsSync(base + ".ts") ? base + ".ts" : base + ".tsx");
    }
    return require(name);
  };
  new Function("require", "module", "exports", source)(resolve, mod, mod.exports);
  return mod.exports;
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2099-03-10T15:00:00.000Z");
const clock = () => NOW;

function checkPackages(lib) {
  const three = lib.getPromotionPackage("3d");
  const seven = lib.getPromotionPackage("7d");
  assert.deepEqual([three.days, three.amountCents], [3, 2900], "3 dias = R$ 29,00");
  assert.deepEqual([seven.days, seven.amountCents], [7, 5900], "7 dias = R$ 59,00");
  assert.equal(lib.getPromotionPackage("30d"), null, "unknown package is rejected");
  assert.equal(lib.getPromotionPackage("__proto__"), null, "prototype keys are not packages");
  assert.equal(lib.PROMOTION_PACKAGES.length, 2);
  assert.equal(lib.formatPromotionAmount(2900).replace(/\s/g, " "), "R$ 29,00");
  assert.equal(lib.formatPromotionAmount(5900).replace(/\s/g, " "), "R$ 59,00");
  assert.equal(lib.MAX_FEATURED_ON_TOP, 3);
  assert.equal(lib.PROMOTION_NOTE_MAX, 200);
}

function checkActiveWindow(lib) {
  const active = { status: "ACTIVE", startsAt: new Date(NOW.getTime() - DAY), endsAt: new Date(NOW.getTime() + DAY) };
  assert.equal(lib.isPromotionActive(active, NOW), true);
  assert.equal(lib.isPromotionActive({ ...active, startsAt: NOW }, NOW), true, "starts inclusive");
  assert.equal(lib.isPromotionActive({ ...active, endsAt: NOW }, NOW), false, "ends exclusive");
  assert.equal(lib.isPromotionActive({ ...active, startsAt: new Date(NOW.getTime() + 1) }, NOW), false, "scheduled (stacked) is not active yet");
  assert.equal(lib.isPromotionActive({ ...active, status: "REJECTED" }, NOW), false);
  assert.equal(lib.isPromotionActive({ ...active, status: "AWAITING_REVIEW" }, NOW), false);
  assert.equal(lib.isPromotionActive({ status: "ACTIVE", startsAt: null, endsAt: null }, NOW), false);
  assert.equal(lib.isPromotionActive({ ...active, startsAt: active.startsAt.toISOString(), endsAt: active.endsAt.toISOString() }, NOW), true, "serialized dates");
}

const pickChange = (change) => ({ views: change.views, ticketClicks: change.ticketClicks });
function checkResultSummary(lib) {
  const window = { startsAt: new Date("2099-03-05T15:00:00.000Z"), endsAt: new Date("2099-03-12T15:00:00.000Z") };
  const metrics = [
    { day: "2099-02-26", views: 999, ticketClicks: 99 },
    { day: "2099-03-01", views: 10, ticketClicks: 0 },
    { day: "2099-03-04", views: 20, ticketClicks: 2 },
    { day: "2099-03-05", views: 30, ticketClicks: 3 },
    { day: "2099-03-10", views: 15, ticketClicks: 1 },
    { day: "2099-03-11", views: 999, ticketClicks: 99 },
  ];
  const running = lib.summarizePromotionResult(window, metrics, NOW);
  assert.equal(running.running, true, "still running at NOW");
  assert.equal(running.daysElapsed, 5);
  assert.equal(running.totalDays, 7);
  assert.equal(running.comparedDays, 6, "UTC day buckets 05..10 vs 27/02..04/03");
  assert.deepEqual([running.during.from, running.during.to, running.before.from, running.before.to], ["2099-03-05", "2099-03-10", "2099-02-27", "2099-03-04"]);
  assert.deepEqual([running.during.views, running.during.ticketClicks], [45, 4], "future days are ignored while running");
  assert.deepEqual([running.before.views, running.before.ticketClicks], [30, 2], "days older than the baseline are ignored");
  assert.deepEqual(pickChange(running.change), { views: 50, ticketClicks: 100 });
  assert.equal(running.hasData, true);

  const ended = lib.summarizePromotionResult({ startsAt: window.startsAt.toISOString(), endsAt: window.endsAt.toISOString() }, metrics, new Date("2099-04-01T00:00:00.000Z"));
  assert.equal(ended.running, false);
  assert.equal(ended.daysElapsed, 7);
  assert.equal(ended.during.to, "2099-03-12", "ended: the whole window counts");
  assert.equal(ended.during.views, 45 + 999);

  const noBaseline = lib.summarizePromotionResult(window, [{ day: "2099-03-06", views: 7, ticketClicks: 0 }], NOW);
  assert.deepEqual(pickChange(noBaseline.change), { views: null, ticketClicks: null }, "never divides by zero");
  assert.equal(noBaseline.hasData, true);
  const drop = lib.summarizePromotionResult(window, [{ day: "2099-03-03", views: 40, ticketClicks: 4 }, { day: "2099-03-06", views: 10, ticketClicks: 4 }], NOW);
  assert.deepEqual(pickChange(drop.change), { views: -75, ticketClicks: 0 });
  const empty = lib.summarizePromotionResult(window, [], NOW);
  assert.equal(empty.hasData, false);
  assert.deepEqual([empty.during.views, empty.before.views], [0, 0]);
  assert.deepEqual(empty.change, { views: null, ticketClicks: null, registrations: null, waitlist: null, checkIns: null });
  assert.deepEqual([empty.during.registrations, empty.during.waitlist, empty.during.checkIns], [0, 0, 0], "no sign-ups given: zero counts, no change");

  // Funnel: sign-ups (confirmed or checked in) and waitlist by sign-up day, check-ins by check-in day, in the same UTC buckets.
  const signups = [
    { status: "CONFIRMED", createdAt: new Date("2099-03-03T12:00:00.000Z"), checkedInAt: null },
    { status: "CONFIRMED", createdAt: "2099-03-04T23:30:00.000Z", checkedInAt: null },
    { status: "CONFIRMED", createdAt: new Date("2099-03-06T12:00:00.000Z"), checkedInAt: null },
    { status: "CHECKED_IN", createdAt: new Date("2099-03-07T12:00:00.000Z"), checkedInAt: new Date("2099-03-10T09:00:00.000Z") },
    { status: "WAITLISTED", createdAt: new Date("2099-03-08T12:00:00.000Z"), checkedInAt: null },
    { status: "CANCELLED", createdAt: new Date("2099-03-08T12:00:00.000Z"), checkedInAt: null },
    { status: "CONFIRMED", createdAt: new Date("2099-02-20T12:00:00.000Z"), checkedInAt: null },
    { status: "CONFIRMED", createdAt: new Date("2099-03-11T12:00:00.000Z"), checkedInAt: null },
    { status: "CONFIRMED", createdAt: "not-a-date", checkedInAt: null },
  ];
  const funnel = lib.summarizePromotionResult(window, metrics, NOW, signups);
  assert.deepEqual([funnel.during.registrations, funnel.during.waitlist, funnel.during.checkIns], [2, 1, 1], "cancelled, future and invalid dates are ignored");
  assert.deepEqual([funnel.before.registrations, funnel.before.waitlist, funnel.before.checkIns], [2, 0, 0], "days older than the baseline are ignored");
  assert.deepEqual(funnel.change, { views: 50, ticketClicks: 100, registrations: 0, waitlist: null, checkIns: null });
  assert.equal(funnel.during.views, 45, "metrics are unchanged by sign-ups");
  assert.equal(lib.summarizePromotionResult(window, [], NOW, [signups[2]]).hasData, true, "a sign-up alone is data");

  assert.equal(lib.summarizePromotionResult(window, metrics, new Date("2099-03-01T00:00:00.000Z")), null, "not started yet");
  assert.equal(lib.summarizePromotionResult({ startsAt: null, endsAt: null }, metrics, NOW), null);
  const range = lib.promotionComparisonRange(window, NOW);
  assert.deepEqual([range.from, range.to], ["2099-02-27", "2099-03-10"], "range used by the server-side query");
}

function checkStacking(lib) {
  const fresh = lib.computeActivationWindow(3, NOW, []);
  assert.equal(fresh.startsAt.getTime(), NOW.getTime(), "no active highlight: starts now");
  assert.equal(fresh.endsAt.getTime(), NOW.getTime() + 3 * DAY);
  const current = { endsAt: new Date(NOW.getTime() + 2 * DAY) };
  const later = { endsAt: new Date(NOW.getTime() + 5 * DAY) };
  const expired = { endsAt: new Date(NOW.getTime() - DAY) };
  const stacked = lib.computeActivationWindow(7, NOW, [expired, current]);
  assert.equal(stacked.startsAt.getTime(), current.endsAt.getTime(), "stacks after the current highlight");
  assert.equal(stacked.endsAt.getTime(), current.endsAt.getTime() + 7 * DAY);
  const chain = lib.computeActivationWindow(3, NOW, [current, later, { endsAt: null }]);
  assert.equal(chain.startsAt.getTime(), later.endsAt.getTime(), "stacks after the latest scheduled end");
  assert.equal(lib.computeActivationWindow(3, NOW, [expired]).startsAt.getTime(), NOW.getTime(), "expired highlight does not delay");
}

function checkOrdering(lib) {
  const events = Array.from({ length: 9 }, (_, index) => ({ id: "e" + index, featured: [1, 3, 5, 6, 8].includes(index) || undefined }));
  const snapshot = JSON.stringify(events);
  const ordered = lib.prioritizeFeatured(events);
  assert.deepEqual(ordered.slice(0, 3).map((event) => event.id), ["e1", "e3", "e5"], "first three featured, by original (date) order");
  assert.deepEqual(ordered.slice(3).map((event) => event.id), ["e0", "e2", "e4", "e6", "e7", "e8"], "the rest keeps its normal order");
  assert.equal(JSON.stringify(events), snapshot, "input is not mutated");
  const plain = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(lib.prioritizeFeatured(plain).map((event) => event.id), ["a", "b"]);
  assert.deepEqual(lib.prioritizeFeatured(events, 1).slice(0, 2).map((event) => event.id), ["e1", "e0"]);
}

function checkEligibility(lib) {
  const event = { userId: "owner", status: "PUBLISHED", dataFim: "2099-03-12", endTime: "22:00", timezone: "America/Sao_Paulo" };
  assert.equal(lib.promotionEligibility(event, "owner", NOW), null);
  assert.equal(lib.promotionEligibility({ ...event, dataFim: "2099-03-12T00:00:00.000Z" }, "owner", NOW), null, "legacy ISO end date");
  assert.match(lib.promotionEligibility(event, "other", NOW), /organizador/i);
  assert.match(lib.promotionEligibility(null, "owner", NOW), /não encontrado/i);
  assert.match(lib.promotionEligibility({ ...event, status: "PENDING" }, "owner", NOW), /publicado/i);
  assert.match(lib.promotionEligibility({ ...event, dataFim: "2099-03-01" }, "owner", NOW), /encerrado/i);
  assert.equal(lib.shortPromotionCode("3f2a9c1e-77aa-4d1b-9c55-0123456789ab"), "3F2A9C1E");
  assert.match(lib.formatPromotionDate(new Date("2099-03-15T02:00:00.000Z")), /^14\/03$/, "DD/MM in São Paulo time");
  assert.equal(lib.isStalePromotionOrder(new Date(NOW.getTime() - 49 * 60 * 60 * 1000).toISOString(), NOW), true, "older than 48h is stale");
  assert.equal(lib.isStalePromotionOrder(new Date(NOW.getTime() - 47 * 60 * 60 * 1000), NOW), false, "recent order is not stale");
  assert.equal(lib.isStalePromotionOrder("not-a-date", NOW), false, "invalid date is not stale");
}

// Minimal Prisma-like store for the shapes used by lib/services/promotions.ts.
function matches(row, where) {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("in" in value) return value.in.includes(row[key]);
      if ("not" in value) return row[key] !== value.not;
      if ("contains" in value) return String(row[key] ?? "").toLowerCase().includes(String(value.contains).toLowerCase());
      if (row[key] == null && ("gt" in value || "gte" in value || "lte" in value)) return false;
      if ("gt" in value && !(row[key] > value.gt)) return false;
      if ("gte" in value && !(row[key] >= value.gte)) return false;
      if ("lte" in value && !(row[key] <= value.lte)) return false;
      return true;
    }
    return row[key] === value;
  });
}
function table(rows, relations = {}) {
  const hydrate = (row) => {
    const copy = { ...row };
    for (const [name, resolveRelation] of Object.entries(relations)) copy[name] = resolveRelation(row);
    return copy;
  };
  let sequence = 0;
  return {
    rows,
    findFirst: async (q) => { const row = rows.find((item) => matches(item, q.where)); return row ? hydrate(row) : null; },
    findMany: async (q) => rows.filter((row) => matches(row, q?.where)).map(hydrate),
    create: async (q) => { const row = { id: `00000000-0000-4000-8000-00000000000${++sequence}`, createdAt: NOW, updatedAt: NOW, status: "PENDING_PAYMENT", payerNote: null, reviewNote: null, reviewedBy: null, reviewedAt: null, startsAt: null, endsAt: null, ...q.data }; rows.push(row); return hydrate(row); },
    createMany: async (q) => { for (const data of q.data) rows.push({ id: "n" + rows.length, ...data }); return { count: q.data.length }; },
    updateMany: async (q) => { const hit = rows.filter((row) => matches(row, q.where)); for (const row of hit) Object.assign(row, q.data); return { count: hit.length }; },
  };
}
function freshDb() {
  const events = [
    { id: "event-1", nome: "Festival de Inverno", userId: "owner", status: "PUBLISHED", dataInicio: "2099-03-11", dataFim: "2099-03-20", endTime: null, timezone: "America/Sao_Paulo" },
    { id: "event-draft", nome: "Rascunho", userId: "owner", status: "DRAFT", dataInicio: "2099-03-11", dataFim: "2099-03-20", endTime: null, timezone: "America/Sao_Paulo" },
  ];
  const users = [{ id: "owner", role: "PROMOTER", name: "Org", email: "org@example.test", suspendedAt: null }, { id: "admin", role: "ADMIN", name: "Admin", email: "admin@example.test", suspendedAt: null }];
  const notifications = [];
  const store = {
    events: table(events), user: table(users), notification: table(notifications), eventMetric: table([]), communitySignal: table([]), eventRegistration: table([]),
  };
  store.eventPromotion = table([], {
    event: (row) => events.find((event) => event.id === row.eventId) ?? null,
    user: (row) => users.find((user) => user.id === row.userId) ?? null,
  });
  store.$transaction = async (fn) => fn(store);
  return store;
}

async function checkService() {
  const service = load("lib/services/promotions.ts");
  const owner = async () => ({ id: "owner", role: "PROMOTER" });
  const stranger = async () => ({ id: "stranger", role: "BASIC" });
  const anonymous = async () => null;
  const admin = async () => "admin";
  const notAdmin = async () => null;

  db = freshDb();
  delete process.env.FEATURED_PIX_KEY; delete process.env.FEATURED_PIX_NAME;
  const unavailable = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  assert.equal(unavailable.success, false);
  assert.match(unavailable.message, /indisponível/i, "no Pix key: orders cannot be created");
  const overviewWithoutPix = await service.getPromotionOverview("event-1", owner, clock);
  assert.equal(overviewWithoutPix.success && overviewWithoutPix.data.payment, null, "overview exposes the unavailable state");

  process.env.FEATURED_PIX_KEY = "pix@example.test"; process.env.FEATURED_PIX_NAME = "EventMap Teste";
  assert.equal((await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, anonymous, clock)).success, false, "requires a session");
  assert.equal((await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, stranger, clock)).success, false, "only the owner");
  assert.equal((await service.createPromotionOrder({ eventId: "event-draft", packageId: "3d" }, owner, clock)).success, false, "only published events");
  assert.equal((await service.createPromotionOrder({ eventId: "event-1", packageId: "30d" }, owner, clock)).success, false, "unknown package");
  assert.equal((await service.createPromotionOrder({ eventId: "event-1", packageId: "3d", amountCents: 1 }, owner, clock)).success, false, "client cannot send a price");
  assert.equal((await service.getPromotionOverview("event-1", stranger, clock)).success, false, "overview is owner-only");
  assert.equal(db.eventPromotion.rows.length, 0);

  const created = await service.createPromotionOrder({ eventId: "event-1", packageId: "7d" }, owner, clock);
  assert.equal(created.success, true, created.message);
  const order = db.eventPromotion.rows[0];
  assert.deepEqual([order.days, order.amountCents, order.status, order.userId], [7, 5900, "PENDING_PAYMENT", "owner"], "price and days come from the server");
  const newOrderNotices = db.notification.rows.filter((row) => row.groupKey === `promotion-new:${order.id}`);
  assert.deepEqual(newOrderNotices.map((row) => [row.userId, row.type, row.href]), [["admin", "ADMIN", "/admin/destaques"]], "admins hear about a new order right away, so a Pix can be confirmed before \"Já paguei\"");
  assert.match(newOrderNotices[0].message, new RegExp(order.id.slice(0, 8).toUpperCase()), "the notice carries the order code to match the Pix");
  assert.equal(newOrderNotices[0].message.includes("@"), false, "no contact data in the notice");
  assert.equal((await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock)).success, false, "one open order per event");
  assert.equal(db.notification.rows.filter((row) => String(row.groupKey).startsWith("promotion-new:")).length, 1, "a refused order notifies nobody");

  assert.equal((await service.markPromotionPaid({ promotionId: order.id, note: "x".repeat(201) }, owner, clock)).success, false, "note up to 200 characters");
  assert.equal((await service.markPromotionPaid({ promotionId: order.id }, stranger, clock)).success, false, "only the requester confirms payment");
  // Unpaid orders are visible to admins (and only to admins), so a forgotten "Já paguei" never hides a real Pix.
  const unpaidList = await service.listPromotionReview(admin, clock);
  assert.equal(unpaidList.success, true);
  assert.equal(unpaidList.data.queue.length, 0, "unpaid orders are not in the payment queue");
  assert.equal(unpaidList.data.unpaid.length, 1, "unpaid orders are listed separately");
  const unpaidItem = unpaidList.data.unpaid[0];
  assert.deepEqual([unpaidItem.code, unpaidItem.event.nome, unpaidItem.organizer.id, unpaidItem.amountCents, unpaidItem.packageId, unpaidItem.status], [order.id.slice(0, 8).toUpperCase(), "Festival de Inverno", "owner", 5900, "7d", "PENDING_PAYMENT"]);
  assert.equal(typeof unpaidItem.createdAt, "string");

  // Organizer reminder: only the current account's own pending orders.
  assert.equal((await service.listMyPendingPromotions(anonymous, clock)).success, false, "reminder requires a session");
  const strangerPending = await service.listMyPendingPromotions(stranger, clock);
  assert.equal(strangerPending.success && strangerPending.data.length, 0, "other users never see someone else's order");
  const ownerPending = await service.listMyPendingPromotions(owner, clock);
  assert.equal(ownerPending.success, true);
  assert.deepEqual(ownerPending.data.map((item) => [item.id, item.event.id, item.event.nome, item.amountCents]), [[order.id, "event-1", "Festival de Inverno", 5900]]);
  assert.equal(JSON.stringify(ownerPending.data).includes("org@example.test"), false, "reminder does not leak contact data");
  const paid = await service.markPromotionPaid({ promotionId: order.id, note: "  Pago por Maria  " }, owner, clock);
  assert.equal(paid.success, true, paid.message);
  assert.deepEqual([order.status, order.payerNote], ["AWAITING_REVIEW", "Pago por Maria"]);
  assert.ok(db.notification.rows.some((notice) => notice.userId === "admin" && notice.href === "/admin/destaques"), "admins are told about the payment");
  assert.equal((await service.cancelPromotionOrder({ promotionId: order.id }, owner, clock)).success, false, "cannot cancel after reporting payment");

  assert.equal((await service.reviewPromotion({ promotionId: order.id, decision: "confirm" }, notAdmin, clock)).success, false, "admin only");
  assert.equal((await service.listPromotionReview(notAdmin, clock)).success, false, "queue is admin only");
  const queue = await service.listPromotionReview(admin, clock);
  assert.equal(queue.success && queue.data.queue.length, 1);
  assert.equal(queue.data.unpaid.length, 0, "reported payments leave the unpaid list");
  const confirmed = await service.reviewPromotion({ promotionId: order.id, decision: "confirm" }, admin, clock);
  assert.equal(confirmed.success, true, confirmed.message);
  assert.equal(order.status, "ACTIVE");
  assert.equal(order.startsAt.getTime(), NOW.getTime());
  assert.equal(order.endsAt.getTime(), NOW.getTime() + 7 * DAY);
  assert.equal(order.reviewedBy, "admin");
  const liveNotice = db.notification.rows.find((notice) => notice.userId === "owner" && notice.title === "Seu destaque está no ar");
  assert.ok(liveNotice, "organizer is notified that the highlight is live");
  assert.equal(liveNotice.href, "/myEvents/event-1/destaque");
  assert.equal(liveNotice.type, "SYSTEM");
  assert.match(liveNotice.message, new RegExp(load("lib/promotions.ts").formatPromotionDate(order.endsAt)), "notice includes the end date");
  assert.ok(db.communitySignal.rows.some((row) => row.room === "user:owner"), "organizer's notification bell refreshes in real time");
  assert.equal((await service.reviewPromotion({ promotionId: order.id, decision: "confirm" }, admin, clock)).success, false, "cannot confirm twice");

  // Stacking: a second paid order starts when the current highlight ends.
  const second = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  assert.equal(second.success, true, "new order allowed while a highlight is active");
  const secondRow = db.eventPromotion.rows[1];
  await service.markPromotionPaid({ promotionId: secondRow.id }, owner, clock);
  await service.reviewPromotion({ promotionId: secondRow.id, decision: "confirm" }, admin, clock);
  assert.equal(secondRow.startsAt.getTime(), order.endsAt.getTime(), "stacks after the active highlight");
  assert.equal(secondRow.endsAt.getTime(), order.endsAt.getTime() + 3 * DAY);

  // Rejection requires a reason and notifies the organizer; cancel works only while pending payment.
  const third = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const thirdRow = db.eventPromotion.rows[2];
  assert.equal(third.success, true);
  await service.markPromotionPaid({ promotionId: thirdRow.id }, owner, clock);
  assert.equal((await service.reviewPromotion({ promotionId: thirdRow.id, decision: "reject", reason: "" }, admin, clock)).success, false, "reason required");
  const rejected = await service.reviewPromotion({ promotionId: thirdRow.id, decision: "reject", reason: "Pix não localizado" }, admin, clock);
  assert.equal(rejected.success, true);
  assert.deepEqual([thirdRow.status, thirdRow.reviewNote], ["REJECTED", "Pix não localizado"]);
  const rejectNotice = db.notification.rows.find((notice) => notice.userId === "owner" && notice.title === "Pedido de destaque recusado");
  assert.ok(rejectNotice, "organizer is notified of the rejection");
  assert.match(rejectNotice.message, /Pix não localizado/, "notice carries the reason");
  assert.equal(rejectNotice.href, "/myEvents/event-1/destaque");
  const fourth = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const fourthRow = db.eventPromotion.rows[3];
  assert.equal(fourth.success, true);
  assert.equal((await service.cancelPromotionOrder({ promotionId: fourthRow.id }, stranger, clock)).success, false);
  assert.equal((await service.cancelPromotionOrder({ promotionId: fourthRow.id }, owner, clock)).success, true);
  assert.equal(fourthRow.status, "CANCELLED");

  // Confirming re-checks the event: a paid order for an event cancelled meanwhile cannot be activated.
  const fifth = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const fifthRow = db.eventPromotion.rows[4];
  assert.equal(fifth.success, true);
  await service.markPromotionPaid({ promotionId: fifthRow.id }, owner, clock);
  const eventRow = db.events.rows.find((event) => event.id === "event-1");
  eventRow.status = "CANCELLED";
  const blockedConfirm = await service.reviewPromotion({ promotionId: fifthRow.id, decision: "confirm" }, admin, clock);
  assert.equal(blockedConfirm.success, false, "cannot activate a highlight for an event that is no longer published");
  assert.match(blockedConfirm.message, /publicado|encerrado/i);
  assert.equal(fifthRow.status, "AWAITING_REVIEW", "order stays in the queue so the admin can reject and refund");
  assert.equal((await service.reviewPromotion({ promotionId: fifthRow.id, decision: "reject", reason: "Evento cancelado, Pix devolvido" }, admin, clock)).success, true, "rejecting still works");
  eventRow.status = "PUBLISHED";

  // Admin acts on an order whose organizer never clicked "Já paguei".
  const sixth = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const sixthRow = db.eventPromotion.rows[5];
  assert.equal(sixth.success, true);
  assert.equal((await service.reviewPromotion({ promotionId: sixthRow.id, decision: "reject", reason: "Pix não localizado" }, admin, clock)).success, true, "unpaid order can be rejected");
  assert.equal(sixthRow.status, "REJECTED");
  const seventh = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const seventhRow = db.eventPromotion.rows[6];
  assert.equal(seventh.success, true);
  eventRow.status = "CANCELLED";
  assert.equal((await service.reviewPromotion({ promotionId: seventhRow.id, decision: "confirm" }, admin, clock)).success, false, "eligibility is rechecked for unpaid orders too");
  assert.equal(seventhRow.status, "PENDING_PAYMENT");
  eventRow.status = "PUBLISHED";
  const seventhConfirm = await service.reviewPromotion({ promotionId: seventhRow.id, decision: "confirm" }, admin, clock);
  assert.equal(seventhConfirm.success, true, "unpaid order whose Pix arrived can be confirmed: " + seventhConfirm.message);
  assert.equal(seventhRow.status, "ACTIVE");
  assert.equal(seventhRow.startsAt.getTime(), secondRow.endsAt.getTime(), "stacks after the scheduled chain");
  assert.ok(db.notification.rows.some((notice) => notice.userId === "owner" && notice.groupKey === "promotion-review:" + seventhRow.id && /aprovado/i.test(notice.title)), "scheduled highlight says approved, not live");
  // Concurrency: the organizer cancels between the admin's read and write.
  const eighth = await service.createPromotionOrder({ eventId: "event-1", packageId: "3d" }, owner, clock);
  const eighthRow = db.eventPromotion.rows[7];
  assert.equal(eighth.success, true);
  const realUpdateMany = db.eventPromotion.updateMany;
  db.eventPromotion.updateMany = async (q) => { eighthRow.status = "CANCELLED"; db.eventPromotion.updateMany = realUpdateMany; return realUpdateMany(q); };
  const raced = await service.reviewPromotion({ promotionId: eighthRow.id, decision: "confirm" }, admin, clock);
  assert.equal(raced.success, false, "status changed meanwhile: decision fails cleanly");
  assert.equal(eighthRow.status, "CANCELLED");
  assert.equal(eighthRow.startsAt, null);
  assert.equal((await service.reviewPromotion({ promotionId: sixthRow.id, decision: "confirm" }, admin, clock)).success, false, "decided orders cannot be decided again");

  const overview = await service.getPromotionOverview("event-1", owner, clock);
  assert.equal(overview.success, true);
  assert.equal(overview.data.payment.key, "pix@example.test");
  assert.equal(overview.data.open, null);
  assert.equal(new Date(overview.data.activeUntil).getTime(), seventhRow.endsAt.getTime(), "active until the end of the stacked chain");
  assert.equal(overview.data.packages.length, 2);
  assert.equal(overview.data.resultUnavailable, false);
  assert.equal(overview.data.result.hasData, false, "no metrics yet: empty result, not an error");

  // Highlight result: only this event's metrics, highlight window vs the same number of days right before it.
  db.eventMetric.rows.push(
    { eventId: "event-1", day: "2099-03-09", views: 8, ticketClicks: 1 },
    { eventId: "event-1", day: "2099-03-10", views: 12, ticketClicks: 3 },
    { eventId: "event-1", day: "2099-03-01", views: 999, ticketClicks: 99 },
    { eventId: "event-other", day: "2099-03-10", views: 500, ticketClicks: 50 },
  );
  const withResult = await service.getPromotionOverview("event-1", owner, clock);
  const result = withResult.data.result;
  assert.equal(result.promotionId, order.id, "latest started highlight (the stacked one has not started)");
  assert.equal(result.running, true);
  assert.deepEqual([result.during.views, result.during.ticketClicks], [12, 3], "other events and older days are not counted");
  assert.deepEqual([result.before.views, result.before.ticketClicks], [8, 1]);
  assert.equal(result.change.views, 50);
  assert.equal(result.change.ticketClicks, 200);
  assert.equal(JSON.stringify(withResult.data).includes("500"), false, "other events' metrics never leave the server");

  // One-page report of a started highlight: owner or admin only, with the sign-up funnel of this event alone.
  db.eventRegistration.rows.push(
    { eventId: "event-1", status: "CONFIRMED", createdAt: new Date("2099-03-10T10:00:00.000Z"), checkedInAt: null },
    { eventId: "event-1", status: "WAITLISTED", createdAt: new Date("2099-03-09T10:00:00.000Z"), checkedInAt: null },
    { eventId: "event-other", status: "CONFIRMED", createdAt: new Date("2099-03-10T10:00:00.000Z"), checkedInAt: null },
  );
  const report = await service.getPromotionReport("event-1", order.id, owner, notAdmin, clock);
  assert.equal(report.success, true, report.message);
  assert.deepEqual([report.data.event.id, report.data.event.nome], ["event-1", "Festival de Inverno"]);
  assert.deepEqual([report.data.promotion.id, report.data.promotion.code, report.data.promotion.courtesy], [order.id, withResult.data.result.code, false]);
  assert.equal(report.data.resultUnavailable, false);
  const reportResult = report.data.result;
  assert.deepEqual([reportResult.during.views, reportResult.during.registrations, reportResult.during.waitlist], [12, 1, 0], "other events' sign-ups are not counted");
  assert.deepEqual([reportResult.before.views, reportResult.before.registrations, reportResult.before.waitlist], [8, 0, 1]);
  assert.deepEqual([reportResult.change.registrations, reportResult.change.waitlist], [null, -100]);
  assert.equal(JSON.stringify(report.data).includes("@"), false, "no contact data in the report");
  assert.equal((await service.getPromotionOverview("event-1", owner, clock)).data.result.during.registrations, 1, "the highlight card gets the funnel too");
  assert.equal((await service.getPromotionReport("event-1", order.id, stranger, admin, clock)).success, true, "admins can open any report");
  assert.equal((await service.getPromotionReport("event-1", order.id, stranger, notAdmin, clock)).success, false, "strangers cannot");
  assert.equal((await service.getPromotionReport("event-1", order.id, anonymous, notAdmin, clock)).success, false, "requires a session");
  assert.equal((await service.getPromotionReport("event-draft", order.id, owner, notAdmin, clock)).success, false, "highlight of another event");
  assert.equal((await service.getPromotionReport("event-1", "nope", owner, notAdmin, clock)).success, false);
  const notStarted = await service.getPromotionReport("event-1", seventhRow.id, owner, notAdmin, clock);
  assert.equal(notStarted.success, false); assert.match(notStarted.message, /ainda não começou/);
  assert.equal((await service.getPromotionReport("event-1", eighthRow.id, owner, notAdmin, clock)).success, false, "cancelled orders have no report");

  // Catalog annotation only flags events with a highlight running now.
  const { listFeaturedEventIds } = load("lib/eventQueries.ts");
  const ids = await listFeaturedEventIds(["event-1", "event-draft"], clock);
  assert.deepEqual([...ids], ["event-1"]);
  const later = await listFeaturedEventIds(["event-1"], () => new Date(seventhRow.endsAt.getTime() + 1));
  assert.equal(later.size, 0, "expired highlight is not featured (no cron needed)");
}

function checkWiring() {
  const queries = fs.readFileSync("lib/eventQueries.ts", "utf8");
  assert.match(queries, /listFeaturedEventIds/, "catalog reads active highlights");
  assert.match(queries, /prioritizeFeatured/, "catalog orders featured first");
  const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
  assert.match(schema, /model EventPromotion[\s\S]*@@map\("event_promotions"\)/);
  const actions = fs.readFileSync("app/(actions)/promotions/action.ts", "utf8");
  assert.match(actions, /^"use server";/);
  assert.match(actions, /getAuthenticatedAdminId/);
  assert.match(actions, /listMyPendingPromotions\(resolveAccountHolder\)/, "reminder uses the real account holder (no impersonation)");
}

function checkUiWiring() {
  const panel = fs.readFileSync("components/MyComponents/promotions/PromoteEventPanel.tsx", "utf8");
  assert.doesNotMatch(panel, /NEXT_PUBLIC_FEATURED|process\.env/, "Pix key never reaches client code directly");
  assert.match(panel, /Resultado do destaque/, "organizers see the highlight result");
  assert.match(panel, /Sem base de comparação/, "zero baseline shows text, not Infinity");
  assert.match(panel, /aria-label="Etapas do pagamento"/, "pending payment shows the step indicator");
  assert.match(panel, /aria-current=\{[^}]*"step"/, "current step is announced");
  const adminUi = fs.readFileSync("components/MyComponents/promotions/AdminPromotions.tsx", "utf8");
  assert.match(adminUi, /Aguardando o organizador marcar o pagamento/, "admin sees unpaid orders");
  assert.match(adminUi, /Pedido antigo/, "stale unpaid orders are flagged");
  const myEvents = fs.readFileSync("app/(private)/myEvents/page.tsx", "utf8");
  assert.match(myEvents, /<PendingPromotionReminder /, "my events shows the reminder");
  const reminder = fs.readFileSync("components/MyComponents/promotions/PendingPromotionReminder.tsx", "utf8");
  assert.match(reminder, /listMyPendingPromotions\(\)/, "reminder loads the current user's orders");
  assert.match(reminder, /Já paguei/, "reminder tells the organizer what to click");
  assert.match(reminder, /\/destaque`/, "reminder links to the event's highlight page");
  const badge = fs.readFileSync("components/MyComponents/FeaturedBadge.tsx", "utf8");
  assert.match(badge, /aria-label="Evento em destaque patrocinado"/);
  assert.match(badge, /bg-cta/, "badge uses the CTA lime token");
  assert.match(fs.readFileSync("components/MyComponents/TableEventsClient.tsx", "utf8"), /event\.featured && <FeaturedBadge/, "agenda cards show the badge");
  const home = fs.readFileSync("components/MyComponents/home/LuxuryHomePresentation.tsx", "utf8");
  assert.match(home, /event\.featured && <FeaturedBadge/, "home cards show the badge");
  assert.match(home, /prioritizeFeatured\(/, "home gallery puts highlights first");
  const map = fs.readFileSync("components/MyComponents/Map.tsx", "utf8");
  assert.match(map, /event\.featured \? "featured"/, "featured events get the featured map pin variant");
  assert.match(map, /variant === "featured" \? FEATURED_EVENT_MARKER_ICON/, "featured variant falls back to the featured pin without a date");
  assert.match(map, /const ring = variant === "featured" \? "#C7F34A"/, "featured date pin keeps the CTA lime ring");
  assert.match(map, /event\.featured \? 900/, "featured pins draw above regular pins");
  const pinLine = map.slice(map.indexOf("FEATURED_EVENT_MARKER_ICON =")).split("\n")[0];
  assert.doesNotMatch(pinLine, /animate|Animation/, "no continuous pin animation");
}

// Admin courtesy highlight: any published, upcoming event; free; stacks; tells the organizer; only courtesy can be ended early.
async function checkAdminGrant() {
  const service = load("lib/services/promotions.ts");
  const lib = load("lib/promotions.ts");
  const admin = async () => "admin";
  const notAdmin = async () => null;
  db = freshDb();
  db.events.rows.push(
    { id: "event-orphan", nome: "Show sem dono", userId: null, status: "PUBLISHED", dataInicio: "2099-03-12", dataFim: "2099-03-12", endTime: null, timezone: "America/Sao_Paulo" },
    { id: "event-past", nome: "Já acabou", userId: "owner", status: "PUBLISHED", dataInicio: "2099-03-01", dataFim: "2099-03-02", endTime: null, timezone: "America/Sao_Paulo" },
  );
  assert.equal(lib.ADMIN_PROMOTION_PACKAGE_ID, "admin");
  assert.equal(lib.ADMIN_PROMOTION_MAX_DAYS, 30);
  assert.equal(lib.isCourtesyPromotion("admin"), true);
  assert.equal(lib.isCourtesyPromotion("7d"), false);

  assert.equal((await service.grantPromotion({ eventId: "event-1", days: 7 }, notAdmin, clock)).success, false, "admin only");
  for (const days of [0, 31, 2.5, "7"]) assert.equal((await service.grantPromotion({ eventId: "event-1", days }, admin, clock)).success, false, `days ${days} rejected`);
  assert.equal((await service.grantPromotion({ eventId: "event-1", days: 7, amountCents: 100 }, admin, clock)).success, false, "strict input");
  assert.equal((await service.grantPromotion({ eventId: "event-draft", days: 7 }, admin, clock)).success, false, "only published events");
  assert.equal((await service.grantPromotion({ eventId: "event-past", days: 7 }, admin, clock)).success, false, "not ended events");
  assert.equal((await service.grantPromotion({ eventId: "nope", days: 7 }, admin, clock)).success, false, "unknown event");
  assert.equal(db.eventPromotion.rows.length, 0);

  const granted = await service.grantPromotion({ eventId: "event-1", days: 5 }, admin, clock);
  assert.equal(granted.success, true, granted.message);
  const row = db.eventPromotion.rows[0];
  assert.deepEqual([row.status, row.packageId, row.amountCents, row.days, row.userId, row.reviewedBy], ["ACTIVE", "admin", 0, 5, "owner", "admin"], "free, active, owned by the organizer, audited");
  assert.equal(row.startsAt.getTime(), NOW.getTime(), "starts now");
  assert.equal(row.endsAt.getTime(), NOW.getTime() + 5 * DAY);
  const notice = db.notification.rows.find((item) => item.userId === "owner" && item.groupKey === "promotion-grant:" + row.id);
  assert.ok(notice, "organizer is notified");
  assert.match(notice.title, /destaque/i);
  assert.match(notice.message, /Festival de Inverno/);
  assert.equal(notice.href, "/myEvents/event-1/destaque");
  assert.ok(db.communitySignal.rows.some((signal) => signal.room === "user:owner"), "organizer bell refreshes live");
  const { listFeaturedEventIds } = load("lib/eventQueries.ts");
  assert.deepEqual([...await listFeaturedEventIds(["event-1"], clock)], ["event-1"], "featured right away");

  const stacked = await service.grantPromotion({ eventId: "event-1", days: 2 }, admin, clock);
  assert.equal(stacked.success, true);
  const stackedRow = db.eventPromotion.rows[1];
  assert.equal(stackedRow.startsAt.getTime(), row.endsAt.getTime(), "stacks after the running highlight");
  assert.ok(db.notification.rows.some((item) => item.groupKey === "promotion-grant:" + stackedRow.id && /vai ficar|a partir/i.test(item.title + item.message)), "scheduled grant says when it starts");

  const orphanNotices = db.notification.rows.length;
  const orphan = await service.grantPromotion({ eventId: "event-orphan", days: 3 }, admin, clock);
  assert.equal(orphan.success, true, "events without an organizer can be featured too");
  assert.equal(db.eventPromotion.rows[2].userId, "admin", "ownerless event: the admin is the requester");
  assert.equal(db.notification.rows.length, orphanNotices, "nobody to notify");

  // Search: published, not ended, by name; shows the current highlight end.
  assert.equal((await service.searchPromotableEvents("fest", notAdmin, clock)).success, false, "search is admin only");
  const found = await service.searchPromotableEvents("fest", admin, clock);
  assert.equal(found.success, true, found.message);
  assert.deepEqual(found.data.map((item) => item.id), ["event-1"]);
  assert.equal(found.data[0].organizer.name, "Org");
  assert.equal(found.data[0].organizer.email, undefined, "no contact data needed to grant");
  assert.equal(new Date(found.data[0].featuredUntil).getTime(), stackedRow.endsAt.getTime(), "shows until when it is featured");
  const all = await service.searchPromotableEvents("", admin, clock);
  assert.deepEqual(all.data.map((item) => item.id).sort(), ["event-1", "event-orphan"], "drafts and ended events are not offered");

  // Event page shortcut: one event by id, same rules as the search.
  assert.equal((await service.getPromotableEvent("event-1", notAdmin, clock)).success, false, "lookup is admin only");
  const one = await service.getPromotableEvent("event-1", admin, clock);
  assert.equal(one.success, true, one.message);
  assert.deepEqual([one.data.id, one.data.nome, one.data.organizer.name, one.data.featuredNow], ["event-1", "Festival de Inverno", "Org", true]);
  assert.equal(new Date(one.data.featuredUntil).getTime(), stackedRow.endsAt.getTime());
  const draftLookup = await service.getPromotableEvent("event-draft", admin, clock);
  assert.equal(draftLookup.success, false);
  assert.match(draftLookup.message, /publicados/, "explains why it cannot be featured");
  assert.equal((await service.getPromotableEvent("event-past", admin, clock)).success, false, "ended events are refused");
  assert.equal((await service.getPromotableEvent("bad id!", admin, clock)).success, false, "invalid id");
  assert.equal((await service.getPromotableEvent("event-orphan", admin, clock)).data.organizer, null, "no organizer");

  // Review list marks courtesy; ending early only for courtesy.
  const review = await service.listPromotionReview(admin, clock);
  assert.equal(review.data.active.find((item) => item.id === row.id).courtesy, true);
  assert.equal((await service.endCourtesyPromotion({ promotionId: row.id }, notAdmin, clock)).success, false, "admin only");
  const ended = await service.endCourtesyPromotion({ promotionId: row.id }, admin, clock);
  assert.equal(ended.success, true, ended.message);
  assert.equal(row.endsAt.getTime(), NOW.getTime(), "running courtesy ends now");
  assert.equal(lib.isPromotionActive(row, NOW), false);
  const cancelled = await service.endCourtesyPromotion({ promotionId: stackedRow.id }, admin, clock);
  assert.equal(cancelled.success, true);
  assert.equal(stackedRow.status, "CANCELLED", "scheduled courtesy is cancelled");
  assert.equal((await service.endCourtesyPromotion({ promotionId: row.id }, admin, clock)).success, false, "already ended");
  db.eventPromotion.rows.push({ id: "paid-1", eventId: "event-1", userId: "owner", packageId: "7d", days: 7, amountCents: 5900, status: "ACTIVE", startsAt: NOW, endsAt: new Date(NOW.getTime() + DAY) });
  assert.equal((await service.endCourtesyPromotion({ promotionId: "paid-1" }, admin, clock)).success, false, "paid highlights cannot be ended here");

  const funnel = fs.readFileSync("lib/services/growthFunnel.ts", "utf8");
  assert.match(funnel, /packageId: \{ not: ADMIN_PROMOTION_PACKAGE_ID \}/, "courtesy is not counted as sold");
  const actions = fs.readFileSync("app/(actions)/promotions/action.ts", "utf8");
  for (const name of ["grantPromotion", "endCourtesyPromotion", "searchPromotableEvents", "getPromotableEvent"]) assert.match(actions, new RegExp(`${name}\\([^)]*resolveAdmin\\)`), `${name} is admin only`);
}

(async () => {
  const lib = load("lib/promotions.ts");
  checkPackages(lib);
  checkActiveWindow(lib);
  checkResultSummary(lib);
  checkStacking(lib);
  checkOrdering(lib);
  checkEligibility(lib);
  await checkService();
  await checkAdminGrant();
  checkWiring();
  checkUiWiring();
  console.log("PASS promotions: server-side packages, active window, stacking, top-3 ordering, owner/admin guards and notifications.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
