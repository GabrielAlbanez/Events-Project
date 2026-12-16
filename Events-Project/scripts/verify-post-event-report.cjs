// Offline checks for the post-event report (spec 6): 12-36h window, organizer-only, one report per event (groupKey),
// works without SMTP, same numbers as /resultados, report page access. No database, no network.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("typescript");

globalThis.fetch = async () => { throw new Error("real network is forbidden in offline tests"); };
const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
let db;
const cache = new Map();
/** Module stubs by import name, checked before the real module (used for the cron route). */
const stubs = new Map();
function load(file) {
  file = path.resolve(root, file);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = { exports: {} };
  cache.set(file, mod);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)((name) => {
    if (stubs.has(name)) return stubs.get(name);
    if (name === "@/lib/prisma") return { __esModule: true, get default() { return db; } };
    if (name === "nodemailer") return { __esModule: true, default: { createTransport: () => ({ sendMail: async () => { throw new Error("real SMTP is forbidden in offline tests"); } }) } };
    if (name.startsWith("@/")) return load(path.join(root, name.slice(2)) + ".ts");
    if (name.startsWith("./")) return load(path.join(path.dirname(file), name.slice(2)) + ".ts");
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}

const NOW = new Date("2099-03-10T11:00:00.000Z"); // cron time: 08:00 in São Paulo
const users = {
  promo: { id: "promo", name: "Casa", role: "PROMOTER", email: "casa@example.com", emailVerified: true, suspendedAt: null, suspendedUntil: null, accounts: [], _count: { followers: 3 } },
  google: { id: "google", name: "G", role: "PROMOTER", email: "g@example.com", emailVerified: null, suspendedAt: null, suspendedUntil: null, accounts: [{ id: "acc" }], _count: { followers: 0 } },
  unverified: { id: "unverified", name: "U", role: "PROMOTER", email: "u@example.com", emailVerified: false, suspendedAt: null, suspendedUntil: null, accounts: [], _count: { followers: 0 } },
  admin: { id: "admin", name: "Admin", role: "ADMIN", email: "admin@example.com", emailVerified: true, suspendedAt: null, suspendedUntil: null, accounts: [], _count: { followers: 0 } },
  staff: { id: "staff", role: "BASIC" }, stranger: { id: "stranger", role: "PROMOTER" },
};
const base = { status: "PUBLISHED", timezone: "America/Sao_Paulo", capacity: null, views: 0, ticketClicks: 0, ticketsEnabled: false, startTime: "18:00", endTime: null };
function freshDb(extra = []) {
  const events = [
    // Ended yesterday 19:00 in São Paulo = 13h before the cron.
    { ...base, id: "yesterday", nome: "Festa de Ontem", userId: "promo", dataInicio: "2099-03-09", dataFim: "2099-03-09", endTime: "19:00", views: 120, ticketClicks: 9, ticketsEnabled: true, capacity: 50 },
    // No end date: its start (yesterday 18:00) counts, 14h before.
    { ...base, id: "no-end", nome: "Sem Fim", userId: "google", dataInicio: "2099-03-09", dataFim: "", views: 1 },
    { ...base, id: "unverified-owner", nome: "Sem E-mail Verificado", userId: "unverified", dataInicio: "2099-03-09", dataFim: "2099-03-09", endTime: "17:00" },
    { ...base, id: "too-recent", nome: "Recente", userId: "promo", dataInicio: "2099-03-10", dataFim: "2099-03-10", startTime: "00:00", endTime: "00:30" },
    { ...base, id: "too-old", nome: "Antigo", userId: "promo", dataInicio: "2099-03-08", dataFim: "2099-03-08", endTime: "12:00" },
    { ...base, id: "admin-import", nome: "Importado", userId: "admin", dataInicio: "2099-03-09", dataFim: "2099-03-09", endTime: "19:00" },
    { ...base, id: "cancelled", nome: "Cancelado", userId: "promo", status: "CANCELLED", dataInicio: "2099-03-09", dataFim: "2099-03-09", endTime: "19:00" },
    ...extra,
  ];
  const metrics = [{ eventId: "yesterday", day: "2099-03-08", views: 70, ticketClicks: 5, shares: 4, shareVisits: 11 }, { eventId: "yesterday", day: "2099-03-09", views: 50, ticketClicks: 4, shares: 0, shareVisits: 0 }];
  const favorites = [{ eventId: "yesterday", userId: "a" }, { eventId: "yesterday", userId: "b" }];
  const registrations = [
    ...Array.from({ length: 18 }, (_, i) => ({ eventId: "yesterday", status: "CHECKED_IN", userId: `c${i}` })),
    ...Array.from({ length: 5 }, (_, i) => ({ eventId: "yesterday", status: "CONFIRMED", userId: `d${i}` })),
    { eventId: "yesterday", status: "WAITLISTED", userId: "w" }, { eventId: "yesterday", status: "CANCELLED", userId: "x" },
  ];
  const orders = [{ eventId: "yesterday", status: "PAID", quantity: 3 }, { eventId: "yesterday", status: "PAID", quantity: 1 }, { eventId: "yesterday", status: "REFUNDED", quantity: 2 }, { eventId: "yesterday", status: "PENDING", quantity: 5 }];
  const team = [{ eventId: "yesterday", userId: "staff" }];
  const notifications = [];
  const signals = [];
  const ownerOf = (eventId) => events.find((event) => event.id === eventId)?.userId;
  const related = (row, where = {}) => (where.eventId === undefined || row.eventId === where.eventId) && (where.event?.userId === undefined || ownerOf(row.eventId) === where.event.userId);
  const group = (rows, by, sum) => {
    const out = new Map();
    for (const row of rows) {
      const key = by.map((field) => row[field]).join("|");
      const entry = out.get(key) ?? { ...Object.fromEntries(by.map((field) => [field, row[field]])), _sum: Object.fromEntries((sum ?? []).map((field) => [field, 0])), _count: { _all: 0 } };
      for (const field of sum ?? []) entry._sum[field] += row[field];
      entry._count._all += 1;
      out.set(key, entry);
    }
    return [...out.values()];
  };
  const inRange = (value, range) => range && value >= range.gte && value <= range.lte;
  const windowMatch = (event, where) => where.status.in.includes(event.status) && users[event.userId]?.role === where.user.role
    && where.OR.some((clause) => (clause.dataFim && typeof clause.dataFim === "object" ? inRange(event.dataFim, clause.dataFim) : event.dataFim === clause.dataFim && inRange(event.dataInicio, clause.dataInicio)));
  const notification = {
    findMany: async ({ where }) => notifications.filter((row) => where.groupKey.in.includes(row.groupKey)).map((row) => ({ groupKey: row.groupKey })),
    findFirst: async ({ where }) => notifications.find((row) => row.groupKey === where.groupKey && (where.userId === undefined || row.userId === where.userId)) ?? null,
    create: async ({ data }) => { notifications.push({ ...data, id: `n${notifications.length}` }); return data; },
  };
  return {
    notifications, signals, notification,
    user: { findFirst: async ({ where }) => { const user = users[where.id]; return user && where.role.in.includes(user.role) ? user : null; } },
    follow: { count: async () => 0 },
    events: {
      findMany: async ({ where }) => {
        if (where.status) return events.filter((event) => windowMatch(event, where)).map((event) => ({ ...event, user: users[event.userId] }));
        return events.filter((event) => (where.id === undefined || event.id === where.id) && (where.userId === undefined || event.userId === where.userId));
      },
      findUnique: async ({ where }) => events.find((event) => event.id === where.id) ?? null,
    },
    eventMetric: { groupBy: async ({ by, where }) => (by[0] === "day" ? [] : group(metrics.filter((row) => related(row, where)), by, ["views", "ticketClicks", "shares", "shareVisits"])) },
    favorite: { groupBy: async ({ by, where }) => group(favorites.filter((row) => related(row, where)), by) },
    eventRegistration: { groupBy: async ({ by, where }) => group(registrations.filter((row) => related(row, where)), by) },
    communityFeedback: { groupBy: async () => [] },
    ticketOrder: { aggregate: async ({ where }) => ({ _sum: { quantity: orders.filter((row) => row.eventId === where.eventId && row.status === where.status).reduce((sum, row) => sum + row.quantity, 0) || null } }) },
    communityTeamMember: { findUnique: async ({ where }) => team.find((row) => row.eventId === where.eventId_userId.eventId && row.userId === where.eventId_userId.userId) ?? null },
    $transaction: async (fn) => fn({ notification, communitySignal: { create: async ({ data }) => { signals.push(data); return data; } } }),
  };
}

(async () => {
  const warn = console.warn;
  console.warn = () => {};
  const report = load("lib/services/postEventReport.ts");
  const promoters = load("lib/services/promoters.ts");
  const now = () => NOW;
  const event = (dataFim, endTime) => ({ dataInicio: dataFim, dataFim, startTime: "10:00", endTime, timezone: "America/Sao_Paulo", status: "PUBLISHED" });

  // Window: 12h to 36h after the end (+1h for the cron running anywhere inside its hour).
  const at = (hoursAgo) => new Date(Date.UTC(2099, 2, 9, 23, 0) + hoursAgo * 3_600_000); // end = 2099-03-09 20:00 in São Paulo
  const ended = event("2099-03-09", "20:00");
  assert.equal(report.isInReportWindow(ended, at(11.99)), false, "less than 12h after the end: too early");
  assert.equal(report.isInReportWindow(ended, at(12)), true, "12h after the end");
  assert.equal(report.isInReportWindow(ended, at(36)), true, "36h after the end");
  assert.equal(report.isInReportWindow(ended, at(37)), true, "cron jitter tolerance");
  assert.equal(report.isInReportWindow(ended, at(37.02)), false, "after the window: never reported late");
  assert.equal(report.isInReportWindow({ ...ended, dataFim: "", startTime: "20:00" }, at(13)), true, "no end date: the start counts");
  assert.equal(report.isInReportWindow({ ...ended, dataFim: "", dataInicio: "amanhã" }, at(13)), false, "invalid dates are ignored");
  assert.equal(report.postEventReportGroupKey("abc"), "post-event-report:abc");

  // End date without an end time (the form allows a blank one): read as midday, so the report goes out on D+1, not D+2.
  for (const blank of [null, "", "  "]) {
    const noEndTime = event("2099-03-09", blank);
    assert.equal(report.reportReferenceInstant(noEndTime).toISOString(), "2099-03-09T15:00:00.000Z", "blank end time = 12:00 in São Paulo");
    assert.equal(report.isInReportWindow(noEndTime, NOW), true, "D+1 morning cron (2099-03-10 11:00Z) includes it");
    assert.equal(report.isInReportWindow(noEndTime, new Date("2099-03-11T11:00:00.000Z")), false, "and the D+2 cron does not");
  }
  db = freshDb([{ ...base, id: "blank-end-time", nome: "Sem Horário de Término", userId: "promo", dataInicio: "2099-03-09", dataFim: "2099-03-09", startTime: "09:00", endTime: "" }]);
  const blankRun = await report.processPostEventReports({ now, mailConfigured: () => false });
  assert.ok(db.notifications.some((row) => row.groupKey === "post-event-report:blank-end-time"), "event with end date and blank end time is reported on the 2099-03-10 11:00Z cron");
  assert.equal(blankRun.notified, 4);

  // Without SMTP: notices only, no error.
  db = freshDb();
  let sends = 0;
  const first = await report.processPostEventReports({ now, mailConfigured: () => false, send: async () => { sends += 1; } });
  assert.deepEqual([first.due, first.notified, first.emailed, first.emailFailed], [3, 3, 0, 0], "3 organizer events in the window get a notice");
  assert.equal(sends, 0, "no e-mail without SMTP");
  const keys = db.notifications.map((row) => row.groupKey).sort();
  assert.deepEqual(keys, ["post-event-report:no-end", "post-event-report:unverified-owner", "post-event-report:yesterday"], "admin-held, cancelled, too recent and too old events are skipped");
  const notice = db.notifications.find((row) => row.groupKey === "post-event-report:yesterday");
  assert.equal(notice.userId, "promo", "the notice goes to the event owner");
  assert.equal(notice.title, "Como foi Festa de Ontem");
  assert.equal(notice.message, "120 visualizações* · 18 check-ins. *Só de quem aceitou o cookie de métricas.", "two real numbers, with the cookie caveat of the e-mail and the page");
  assert.ok(notice.message.length <= 160, "fits the notice body");
  assert.equal(notice.href, "/resultados/evento/yesterday");
  assert.equal(db.notifications.find((row) => row.groupKey === "post-event-report:no-end").message, "1 visualização* · 0 check-ins. *Só de quem aceitou o cookie de métricas.", "zero stays zero, singular wording");
  assert.equal(db.signals.length, 3, "live refresh signal per notice");

  const again = await report.processPostEventReports({ now, mailConfigured: () => false });
  assert.deepEqual([again.due, again.notified], [0, 0], "running the cron again sends nothing");
  assert.equal(db.notifications.length, 3);

  // With SMTP: e-mail only to verified addresses (Google counts as verified), totals only.
  db = freshDb();
  const mails = [];
  const withMail = await report.processPostEventReports({ now, mailConfigured: () => true, origin: () => "https://eventmap.example", send: async (message) => { mails.push(message); } });
  assert.deepEqual([withMail.notified, withMail.emailed], [3, 2], "notice for all, e-mail for the two verified owners");
  assert.deepEqual(mails.map((mail) => mail.to).sort(), ["casa@example.com", "g@example.com"]);
  const mail = mails.find((item) => item.to === "casa@example.com");
  assert.equal(mail.subject, "Como foi Festa de Ontem no EventMap");
  for (const line of ["Visualizações da página do evento*: 120", "Cliques no botão de ingresso*: 9", "Pessoas que salvaram o evento: 2", "Inscrições ativas: 23", "Na lista de espera: 1", "Check-ins: 18", "Compartilhamentos*: 4", "Visitas vindas dos compartilhamentos*: 11", "Ingressos vendidos pelo EventMap: 4"]) {
    assert.ok(mail.text.includes(line), `e-mail shows "${line}"`);
  }
  assert.ok(mail.text.includes("Publicar a próxima edição: https://eventmap.example/resultados/evento/yesterday#proxima-edicao"));
  assert.ok(mail.text.includes("Ver o relatório completo: https://eventmap.example/resultados/evento/yesterday"));
  assert.ok(mail.html.includes("Publicar a próxima edição") && mail.html.includes("cookie de métricas"));
  assert.ok(!/<img\b/i.test(mail.html), "no required external images");
  assert.ok(!/R\$|centavos|\bc\d+\b|w@|participante/i.test(mail.text), "no amounts and no participant data in the e-mail");
  assert.equal(mails.find((item) => item.to === "g@example.com").text.includes("Ingressos vendidos"), false, "no ticket line when the event never sold through EventMap");
  const resend = await report.processPostEventReports({ now, mailConfigured: () => true, origin: () => "https://eventmap.example", send: async (message) => { mails.push(message); } });
  assert.deepEqual([resend.notified, resend.emailed, mails.length], [0, 0, 2], "no second e-mail either");

  // A failing e-mail never blocks the notice and is not retried.
  db = freshDb();
  const failing = await report.processPostEventReports({ now, mailConfigured: () => true, origin: () => "https://eventmap.example", send: async () => { throw new Error("smtp down"); } });
  assert.deepEqual([failing.notified, failing.emailed, failing.emailFailed], [3, 0, 2]);
  assert.equal((await report.processPostEventReports({ now, mailConfigured: () => true, origin: () => "https://eventmap.example", send: async () => { throw new Error("must not resend"); } })).notified, 0);

  // Per-run limit.
  db = freshDb();
  assert.equal((await report.processPostEventReports({ now, mailConfigured: () => false, limit: 1 })).notified, 1, "limit per run");
  assert.equal((await report.processPostEventReports({ now, mailConfigured: () => false, limit: 1 })).notified, 1, "the rest goes on the next run");

  // Same numbers as /resultados (all period) for the same event.
  db = freshDb();
  const as = (user) => async () => user;
  const results = await promoters.getPromoterInsights({ period: "all" }, as({ id: "promo", role: "PROMOTER" }), NOW);
  assert.equal(results.ok, true);
  const fromResults = results.data.events.find((item) => item.id === "yesterday");
  const owner = await report.getEventReportForViewer("yesterday", as({ id: "promo", role: "PROMOTER" }));
  assert.equal(owner.ok, true);
  for (const field of ["views", "ticketClicks", "favorites", "registrations", "checkIns"]) assert.equal(owner.data.insight[field], fromResults[field], `${field} matches /resultados`);
  assert.deepEqual(owner.data.insight.breakdown, fromResults.breakdown);
  assert.deepEqual(owner.data.insight.shares, { shares: 4, shareVisits: 11 });
  assert.deepEqual(results.data.shares, { shares: 4, shareVisits: 11 }, "Results page share totals unchanged");
  assert.deepEqual(owner.data.tickets, { sold: 4 }, "only PAID quantity counts as sold");
  assert.deepEqual(owner.data.viewer, { role: "OWNER", canDuplicate: true, canSeePayments: true });

  // Report page access: owner, event team and admin; anyone else gets NOT_FOUND.
  const staff = await report.getEventReportForViewer("yesterday", as(users.staff));
  assert.equal(staff.ok, true); assert.deepEqual(staff.data.viewer, { role: "TEAM", canDuplicate: false, canSeePayments: false });
  const admin = await report.getEventReportForViewer("yesterday", as({ id: "admin", role: "ADMIN" }));
  assert.equal(admin.ok, true); assert.equal(admin.data.viewer.canDuplicate, false);
  assert.equal((await report.getEventReportForViewer("yesterday", as(users.stranger))).reason, "NOT_FOUND");
  assert.equal((await report.getEventReportForViewer("yesterday", as(null))).reason, "UNAUTHENTICATED");
  assert.equal((await report.getEventReportForViewer("../x", as(users.promo))).reason, "NOT_FOUND");
  assert.equal((await report.getEventReportForViewer("ghost", as(users.promo))).reason, "NOT_FOUND");
  assert.equal("userId" in owner.data.event, false, "the page never receives the owner id");

  // Wiring and boundaries.
  const cron = read("app/api/cron/event-reminders/route.ts");
  assert.match(cron, /processPostEventReports\(\)\.catch\(/, "called from the existing cron and a failure never breaks the reminders");
  // A failure in the reminders does not skip that day's reports (and vice versa).
  stubs.set("next/server", { NextResponse: { json: (body, init) => ({ body, status: init?.status ?? 200 }) } });
  stubs.set("@/lib/ticketSecurity", { verifyBearerSecret: () => true });
  stubs.set("@/lib/ai/searchAlerts", { processSearchAlerts: async () => ({ sent: 0 }) });
  let remindersFail = true;
  stubs.set("@/lib/services/eventReminders", { processDueEventReminders: async () => { if (remindersFail) throw new Error("reminders down"); return { sent: 2 }; } });
  // The real service, at the test's cron time (the route itself uses the clock).
  stubs.set("@/lib/services/postEventReport", { processPostEventReports: () => report.processPostEventReports({ now, mailConfigured: () => false }) });
  const route = load("app/api/cron/event-reminders/route.ts");
  const secret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "test-secret";
  const request = { headers: { get: () => "Bearer test-secret" } };
  db = freshDb();
  const failedDay = await route.GET(request);
  assert.equal(failedDay.status, 500, "the reminder failure is still reported");
  assert.equal(failedDay.body.postEventReports.notified, 3, "reports still run when the reminders fail");
  remindersFail = false;
  db = freshDb();
  const normalDay = await route.GET(request);
  assert.deepEqual([normalDay.status, normalDay.body.sent, normalDay.body.alerts.sent, normalDay.body.postEventReports.notified], [200, 2, 0, 3]);
  db = { events: { findMany: async () => { throw new Error("db down"); } } };
  const reportsDown = await route.GET(request);
  assert.deepEqual([reportsDown.status, reportsDown.body.sent, reportsDown.body.postEventReports], [200, 2, null], "a report failure never breaks the reminders");
  if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret;
  assert.equal(JSON.parse(read("vercel.json")).crons.length, 3, "no new cron");
  const page = read("app/(private)/resultados/evento/[id]/page.tsx");
  assert.match(page, /notFound\(\)/); assert.match(page, /authPathWithReturn\("\/login"/);
  assert.match(page, /\/myEvents\/pagamentos/); assert.match(page, /id="proxima-edicao"/);
  const actions = read("components/MyComponents/insights/PostEventReportActions.tsx");
  assert.match(actions, /duplicarEvento\(eventId\)/, "reuses the existing duplicate flow");
  assert.match(actions, /post_event_report_next_edition_click/); assert.match(actions, /post_event_report_view/);
  assert.match(actions, /\/resultados\?periodo=all/);
  const { MARKETING_METRIC_KEYS } = load("lib/growth/marketing.ts");
  assert.deepEqual(MARKETING_METRIC_KEYS.slice(7, 9), ["post_event_report_view", "post_event_report_next_edition_click"], "counters keep their position (throttle cookie names)");
  const service = read("lib/services/postEventReport.ts");
  assert.ok(!/feeCents|unitCents|discountCents|repasse/.test(service), "no payment amounts");
  assert.match(service, /role: "PROMOTER"/);

  console.warn = warn;
  console.log("post-event report checks passed");
})().catch((error) => { console.error(error); process.exit(1); });
