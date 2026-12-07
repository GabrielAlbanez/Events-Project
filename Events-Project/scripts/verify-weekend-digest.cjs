// Weekend digest (opt-in): Friday–Sunday window in Brasília time, ranking, minimum of 2 events, idempotent cron,
// signed one-click unsubscribe, cron auth, settings validation and an additive migration. Offline: in-memory database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

process.env.NEXTAUTH_SECRET = "digest-test-secret-0123456789-abcdefghijklmnop";
process.env.NEXTAUTH_URL = "https://eventmap.test";

// City pages index seen by the digest (lib/services/cityPages is mocked: unstable_cache needs the Next runtime).
let cityIndex = [];
let cityIndexFails = false;
const cityPagesMock = { listCityIndex: async () => { if (cityIndexFails) throw new Error("index down"); return cityIndex; } };

function loader(mocks) {
  const cache = new Map();
  const run = (rel) => {
    const base = path.resolve(rel);
    const full = [base, base + ".ts", base + ".tsx"].find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
    if (!full) throw new Error("missing " + rel);
    if (cache.has(full)) return cache.get(full).exports;
    const mod = { exports: {} };
    cache.set(full, mod);
    const out = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    new Function("require", "module", "exports", out)((dep) => {
      if (dep in mocks) return mocks[dep];
      if (dep === "@/lib/services/cityPages") return cityPagesMock;
      if (dep.startsWith("@/")) return run(dep.slice(2));
      if (dep.startsWith(".")) return run(path.relative(process.cwd(), path.resolve(path.dirname(full), dep)));
      return require(dep);
    }, mod, mod.exports);
    return mod.exports;
  };
  return run;
}

/** Minimal in-memory Prisma double covering the queries the digest uses. */
function database(seed) {
  const db = { ...seed, notifications: [], signals: [], signalQueries: 0 };
  const inList = (value, filter) => !filter || (filter.in ? filter.in.includes(value) : value === filter);
  const due = (row, where) => !where.OR || where.OR.some((clause) => (clause.lastSentAt === null ? row.lastSentAt === null : row.lastSentAt !== null && row.lastSentAt < clause.lastSentAt.lt));
  const prisma = {
    events: { findMany: async ({ where }) => db.events.filter((e) => e.status === where.status && e.dataInicio >= where.dataInicio.gte && e.dataInicio <= where.dataInicio.lte).map(({ status, ...row }) => row) },
    follow: { findMany: async ({ where }) => { db.signalQueries += 1; return db.follows.filter((f) => inList(f.userId, where.userId) && inList(f.promoterId, where.promoterId)); } },
    favorite: { findMany: async ({ where }) => { db.signalQueries += 1; return db.favorites.filter((f) => inList(f.userId, where.userId) && inList(f.eventId, where.eventId)); } },
    eventRegistration: { findMany: async ({ where }) => { db.signalQueries += 1; return db.registrations.filter((r) => inList(r.userId, where.userId) && inList(r.eventId, where.eventId) && inList(r.status, where.status)); } },
    user: { findUnique: async ({ where }) => db.users.find((u) => u.id === where.id) ?? null },
    digestPreference: {
      findMany: async ({ where, take }) => db.prefs
        .filter((p) => due(p, where) && (!where.userId?.gt || p.userId > where.userId.gt))
        .sort((a, b) => a.userId.localeCompare(b.userId)).slice(0, take)
        .map((p) => ({ ...p, user: db.users.find((u) => u.id === p.userId) })),
      updateMany: async ({ where, data }) => {
        const sameSent = (p) => !(where.lastSentAt instanceof Date) || (p.lastSentAt instanceof Date && p.lastSentAt.getTime() === where.lastSentAt.getTime());
        const rows = db.prefs.filter((p) => p.userId === where.userId && due(p, where) && sameSent(p));
        rows.forEach((p) => Object.assign(p, data)); return { count: rows.length };
      },
      deleteMany: async ({ where }) => { const before = db.prefs.length; db.prefs = db.prefs.filter((p) => p.userId !== where.userId); return { count: before - db.prefs.length }; },
      findUnique: async ({ where }) => db.prefs.find((p) => p.userId === where.userId) ?? null,
      count: async (args) => db.prefs.filter((p) => !args?.where?.userId || p.userId === args.where.userId).length,
      upsert: async ({ where, create, update }) => { const row = db.prefs.find((p) => p.userId === where.userId); if (row) Object.assign(row, update); else db.prefs.push({ lastSentAt: null, ...create }); return db.prefs.find((p) => p.userId === where.userId); },
    },
    notification: {
      findFirst: async ({ where }) => db.notifications.find((n) => n.userId === where.userId && n.groupKey === where.groupKey) ?? null,
      create: async ({ data }) => { const row = { id: "n" + db.notifications.length, ...data }; db.notifications.push(row); return row; },
    },
    communitySignal: { create: async ({ data }) => { db.signals.push(data); return data; } },
    $transaction: async (fn) => fn(prisma),
  };
  db.prisma = prisma;
  return db;
}

const ev = (id, dataInicio, startTime, endereco, extra = {}) => ({ id, nome: "Evento " + id, dataInicio, startTime, timezone: "America/Sao_Paulo", endereco, userId: "org-x", status: "PUBLISHED", ...extra });
const CAMPINAS = "Rua A, 10 - Centro, Campinas - SP, 13000-000, Brasil";
const SANTOS = "Av. B, 5 - Gonzaga, Santos - SP, 11000-000, Brasil";
const THURSDAY_18H = new Date("2026-12-10T21:00:00Z");

(async () => {
  const sent = [];
  let mailConfigured = true;
  const mail = { isMailConfigured: () => mailConfigured, sendMail: async (message) => { sent.push(message); } };
  const passCache = { unstable_cache: (fn) => fn };

  // 1. Window: Friday 00:00 to the end of Sunday in Brasília; each event is read in its own timezone.
  {
    const db = database({ events: [], follows: [], favorites: [], registrations: [], users: [], prefs: [] });
    const run = loader({ "@/lib/prisma": { __esModule: true, default: db.prisma }, "@/lib/mail/transport": mail });
    const { weekendWindow, weekendEvents } = run("lib/services/weekendDigest.ts");
    const w = weekendWindow(THURSDAY_18H);
    assert.equal(w.friday, "2026-12-11"); assert.equal(w.sunday, "2026-12-13");
    assert.equal(w.start.toISOString(), "2026-12-11T03:00:00.000Z", "Friday 00:00 in São Paulo (UTC-3)");
    assert.equal(w.end.toISOString(), "2026-12-14T03:00:00.000Z", "Monday 00:00 in São Paulo, exclusive");
    assert.equal(weekendWindow(new Date("2026-12-12T15:00:00Z")).friday, "2026-12-11", "Saturday keeps the current weekend");
    assert.equal(weekendWindow(new Date("2026-12-14T02:30:00Z")).friday, "2026-12-11", "Sunday 23:30 in São Paulo is still the same weekend (already Monday in UTC)");
    assert.equal(weekendWindow(new Date("2026-12-14T15:00:00Z")).friday, "2026-12-18", "Monday points to the next Friday");
    const rows = [
      ev("thu-late", "2026-12-10", "23:59", CAMPINAS),
      ev("fri-early", "2026-12-11", "00:30", CAMPINAS),
      ev("sun-late", "2026-12-13", "23:30", CAMPINAS),
      ev("manaus-sun-late", "2026-12-13", "23:30", CAMPINAS, { timezone: "America/Manaus" }),
      ev("mon", "2026-12-14", "10:00", CAMPINAS),
    ].map(({ status, ...row }) => row);
    assert.deepEqual(weekendEvents(rows, w, THURSDAY_18H).map((e) => e.id), ["fri-early", "sun-late"], "Sunday 23:30 in Manaus is Monday 00:30 in Brasília: out");
    assert.deepEqual(weekendEvents(rows, w, new Date("2026-12-12T12:00:00Z")).map((e) => e.id), ["sun-late"], "events that already started are left out");
  }

  // 2. Ranking, city filter, confirmed events left out, and the whole cron run.
  const seed = () => ({
    events: [
      ev("a-date1", "2026-12-11", "19:00", CAMPINAS),
      ev("b-saved", "2026-12-13", "18:00", CAMPINAS),
      ev("c-followed", "2026-12-13", "20:00", CAMPINAS, { userId: "org-followed" }),
      ev("d-going", "2026-12-12", "10:00", CAMPINAS),
      ev("e-date2", "2026-12-12", "11:00", CAMPINAS),
      ev("f-date3", "2026-12-12", "15:00", "Arena Campinas, SP"),
      ev("g-date4", "2026-12-12", "16:00", CAMPINAS),
      ev("h-draft", "2026-12-12", "12:00", CAMPINAS, { status: "DRAFT" }),
      ev("santos-1", "2026-12-12", "12:00", SANTOS),
      ev("featured-next-week", "2026-12-19", "12:00", CAMPINAS),
    ],
    follows: [{ userId: "u1", promoterId: "org-followed" }],
    favorites: [{ userId: "u1", eventId: "b-saved" }],
    registrations: [{ userId: "u1", eventId: "d-going", status: "CONFIRMED" }],
    users: [
      { id: "u1", email: "u1@example.com", emailVerified: true, suspendedAt: null, suspendedUntil: null },
      { id: "u2", email: "u2@example.com", emailVerified: false, suspendedAt: null, suspendedUntil: null },
      { id: "u3", email: "u3@example.com", emailVerified: true, suspendedAt: null, suspendedUntil: null },
      { id: "u4", email: null, emailVerified: null, suspendedAt: null, suspendedUntil: null },
    ],
    prefs: [
      { userId: "u1", city: "Campinas, SP", viaPush: true, viaEmail: true, lastSentAt: null },
      { userId: "u2", city: "Campinas, SP", viaPush: false, viaEmail: true, lastSentAt: null },
      { userId: "u3", city: "Santos, SP", viaPush: true, viaEmail: true, lastSentAt: null },
    ],
  });
  {
    const db = database(seed());
    const run = loader({ "@/lib/prisma": { __esModule: true, default: db.prisma }, "@/lib/mail/transport": mail });
    const digest = run("lib/services/weekendDigest.ts");
    const picked = await digest.pickWeekendEvents("Campinas, SP", "u1", { now: THURSDAY_18H });
    assert.deepEqual(picked.map((e) => e.id), ["c-followed", "b-saved", "a-date1", "e-date2", "f-date3"], "followed organizer > saved > date; confirmed and drafts out; max 5; venue-prefixed city counts");
    assert.equal(digest.digestMessage(picked), "Evento c-followed, Evento b-saved e mais 3");
    assert.equal(digest.digestMessage(picked.slice(0, 2)), "Evento c-followed e Evento b-saved");

    sent.length = 0; db.signalQueries = 0;
    const first = await digest.processWeekendDigest({ now: THURSDAY_18H });
    assert.equal(db.signalQueries, 3, "follows, saves and registrations loaded once per batch (no N+1)");
    assert.deepEqual(first, { users: 3, pushed: 1, emailed: 1, skippedFew: 1, emailFailed: 0, partial: false }, "u1 push+email, u2 has no verified e-mail and no push, u3 (Santos) has 1 event");
    assert.equal(db.notifications.length, 1);
    const n = db.notifications[0];
    assert.equal(n.userId, "u1"); assert.equal(n.type, "EVENT_REMINDER");
    assert.equal(n.groupKey, "weekend-digest:u1:2026-12-11");
    assert.equal(n.title, "Seu fim de semana em Campinas");
    assert.equal(n.message, "Evento c-followed, Evento b-saved e mais 3");
    assert.equal(n.href, "/?q=Campinas&periodo=fim-de-semana&ref=digest", "city without a page (empty index): home filtered by city and weekend");
    assert.ok(sent[0].text.includes("https://eventmap.test/?q=Campinas&periodo=fim-de-semana&ref=digest"), "e-mail 'see more' follows the same link");
    assert.equal(db.prefs.find((p) => p.userId === "u1").lastSentAt.toISOString(), THURSDAY_18H.toISOString());
    assert.equal(db.prefs.find((p) => p.userId === "u3").lastSentAt, null, "fewer than 2 events: nothing sent, nothing marked");
    assert.equal(sent.length, 1); assert.equal(sent[0].to, "u1@example.com");
    assert.equal(sent[0].headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    assert.match(sent[0].headers["List-Unsubscribe"], /^<https:\/\/eventmap\.test\/api\/digest\/unsubscribe\?token=u1\.[\w-]+>$/);
    assert.ok(sent[0].text.includes("https://eventmap.test/eventos/c-followed?ref=digest"), "event links go to the event page, never to checkout");
    assert.ok(!/checkout|pagamento|pix/i.test(sent[0].html), "no payment links in the digest");
    assert.ok(sent[0].text.includes("Cancelar o resumo: https://eventmap.test/resumo/cancelar?token="), "unsubscribe link in the footer");

    // 3. Running the cron again in the same week sends nothing twice.
    const second = await digest.processWeekendDigest({ now: new Date(THURSDAY_18H.getTime() + 3_600_000) });
    assert.equal(second.pushed + second.emailed, 0, "second run: nothing sent");
    assert.equal(db.notifications.length, 1); assert.equal(sent.length, 1);
    // Next week it goes again.
    const nextWeek = await digest.processWeekendDigest({ now: new Date("2026-12-17T21:00:00Z") });
    assert.equal(nextWeek.skippedFew >= 1, true, "only next week's events count");

    // Mail not configured: push still goes, e-mail is skipped without breaking.
    const db2 = database(seed());
    mailConfigured = false; sent.length = 0;
    const run2 = loader({ "@/lib/prisma": { __esModule: true, default: db2.prisma }, "@/lib/mail/transport": mail });
    const r2 = await run2("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H });
    assert.equal(r2.pushed, 1); assert.equal(r2.emailed, 0); assert.equal(sent.length, 0);
    mailConfigured = true;

    // Digest link: the city page only when the city has one (3+ upcoming events); otherwise the filtered home.
    const page = { name: "Campinas, SP", slug: "campinas-sp", count: 4, lastModified: THURSDAY_18H };
    assert.equal(digest.digestHref("Campinas, SP", [page]), "/cidades/campinas-sp?ref=digest", "city with a page");
    assert.equal(digest.digestHref("Arena Campinas, SP", [page]), "/cidades/campinas-sp?ref=digest", "venue-prefixed city resolves like cityPageForAddress");
    assert.equal(digest.digestHref("Santos, SP", [page]), "/?q=Santos&periodo=fim-de-semana&ref=digest", "city without a page (< 3 upcoming events) keeps the home");
    assert.equal(digest.digestHref("Campinas, SP"), "/?q=Campinas&periodo=fim-de-semana&ref=digest", "no index: home");
    cityIndex = [page]; sent.length = 0;
    const dbPage = database(seed());
    const withPage = await loader({ "@/lib/prisma": { __esModule: true, default: dbPage.prisma }, "@/lib/mail/transport": mail })("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H });
    assert.equal(withPage.pushed, 1);
    assert.equal(dbPage.notifications[0].href, "/cidades/campinas-sp?ref=digest", "push opens the city page when it exists");
    assert.ok(sent[0].text.includes("https://eventmap.test/cidades/campinas-sp?ref=digest"), "e-mail 'see more' opens the city page too");
    cityIndexFails = true; sent.length = 0;
    const dbDown = database(seed());
    await loader({ "@/lib/prisma": { __esModule: true, default: dbDown.prisma }, "@/lib/mail/transport": mail })("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H });
    assert.equal(dbDown.notifications[0].href, "/?q=Campinas&periodo=fim-de-semana&ref=digest", "index lookup failure: home, never a broken link");
    cityIndex = []; cityIndexFails = false; sent.length = 0;
    // Event links carry ?ref=digest, a known visit origin: the engagement route accepts it as a normal view.
    const route = fs.readFileSync("app/api/event-engagement/[id]/route.ts", "utf8");
    assert.match(route, /const REFS:readonly string\[\]=\["share","digest"\];/, "digest is in the route's closed list of visit origins");
    assert.match(route, /const fromShare=action==="view"&&ref==="share";/, "only share visits feed shareVisits");
    const { isVisitRef } = loader({})("lib/shareText.ts");
    assert.ok(isVisitRef("digest") && isVisitRef("share") && !isVisitRef("user-42"), "client reports digest arrivals");

    // SMTP failure: the claim is undone so the person is eligible again on the next weekly cron run (in production a
    // new weekend, not a resend of this one). A manual re-run in the same week sends only the e-mail, never a second push.
    const db4 = database(seed());
    let failNext = true; sent.length = 0;
    const flakyMail = { isMailConfigured: () => true, sendMail: async (message) => { if (failNext) { failNext = false; throw new Error("smtp down"); } sent.push(message); } };
    const digest4 = loader({ "@/lib/prisma": { __esModule: true, default: db4.prisma }, "@/lib/mail/transport": flakyMail })("lib/services/weekendDigest.ts");
    const failed = await digest4.processWeekendDigest({ now: THURSDAY_18H });
    assert.deepEqual([failed.pushed, failed.emailed, failed.emailFailed], [1, 0, 1], "push went out, e-mail failed");
    assert.equal(db4.prefs.find((p) => p.userId === "u1").lastSentAt, null, "claim undone: lastSentAt back to its previous value");
    assert.equal(db4.notifications.length, 1); assert.equal(db4.signals.length, 1);
    const retryAt = new Date(THURSDAY_18H.getTime() + 3_600_000);
    const retry = await digest4.processWeekendDigest({ now: retryAt });
    assert.deepEqual([retry.pushed, retry.emailed, retry.emailFailed], [0, 1, 0], "retry sends only the e-mail");
    assert.equal(db4.notifications.length, 1, "no duplicate notice (groupKey)"); assert.equal(db4.signals.length, 1, "no second push signal");
    assert.equal(db4.prefs.find((p) => p.userId === "u1").lastSentAt.toISOString(), retryAt.toISOString());
    assert.equal(sent.length, 1); assert.equal(sent[0].to, "u1@example.com");
    // A previous week's lastSentAt is restored as it was, not cleared.
    const db5 = database(seed());
    const lastWeek = new Date("2026-12-03T21:00:00Z");
    db5.prefs.find((p) => p.userId === "u1").lastSentAt = lastWeek;
    failNext = true;
    await loader({ "@/lib/prisma": { __esModule: true, default: db5.prisma }, "@/lib/mail/transport": flakyMail })("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H });
    assert.equal(db5.prefs.find((p) => p.userId === "u1").lastSentAt.toISOString(), lastWeek.toISOString());

    // Time budget: 40 s by default, configurable within sane bounds; the route keeps the note about the plan limit.
    assert.equal(digest.digestTimeBudget({}), 40_000);
    assert.equal(digest.digestTimeBudget({ DIGEST_TIME_BUDGET_MS: "30000" }), 30_000);
    for (const bad of ["abc", "-5", "500", "999999", "4.5e4", ""]) assert.equal(digest.digestTimeBudget({ DIGEST_TIME_BUDGET_MS: bad }), 40_000, "invalid budget ignored: " + bad);
    const cronSource = fs.readFileSync("app/api/cron/weekend-digest/route.ts", "utf8");
    assert.match(cronSource, /maxDuration = 60/); assert.match(cronSource, /confirm the Vercel plan duration limit/);
    const partial = await loader({ "@/lib/prisma": { __esModule: true, default: database(seed()).prisma }, "@/lib/mail/transport": mail })("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H, budgetMs: -1 });
    assert.equal(partial.partial, true, "a run over budget stops cleanly and reports partial");

    // Nobody without a preference gets anything (opt-in only).
    const db3 = database({ ...seed(), prefs: [] });
    const run3 = loader({ "@/lib/prisma": { __esModule: true, default: db3.prisma }, "@/lib/mail/transport": mail });
    const r3 = await run3("lib/services/weekendDigest.ts").processWeekendDigest({ now: THURSDAY_18H });
    assert.deepEqual([r3.users, r3.pushed, r3.emailed, db3.notifications.length], [0, 0, 0, 0]);
  }

  // 4. Unsubscribe token and route: invalid tokens are refused, a valid one deletes the preference without login.
  {
    const db = database(seed());
    const run = loader({ "@/lib/prisma": { __esModule: true, default: db.prisma }, "@/lib/mail/transport": mail, "next/cache": passCache });
    const { signDigestToken, verifyDigestToken } = run("lib/digestToken.ts");
    const token = signDigestToken("u1");
    assert.equal(verifyDigestToken(token), "u1");
    for (const bad of [null, "", "u1", "u1.", token.slice(0, -2) + "xx", "u2" + token.slice(2), token + "a", 42]) assert.equal(verifyDigestToken(bad), null, "invalid token refused: " + String(bad));
    assert.equal(verifyDigestToken(token, { NEXTAUTH_SECRET: "another-secret-0123456789-abcdefghijklmnop" }), null, "signed with the server secret");
    assert.equal(signDigestToken("u1", {}), null, "no secret: no token (the e-mail is skipped)");

    const { NextRequest } = require("next/server");
    const route = run("app/api/digest/unsubscribe/route.ts");
    const post = (query, body) => route.POST(new NextRequest("https://eventmap.test/api/digest/unsubscribe" + query, { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded" } }));
    const bad = await post("?token=u1.forged", "List-Unsubscribe=One-Click");
    assert.equal(bad.status, 400); assert.ok(db.prefs.some((p) => p.userId === "u1"), "invalid token changes nothing");
    const badForm = await post("", "token=u1.forged");
    assert.equal(badForm.status, 303); assert.match(badForm.headers.get("location"), /status=invalido/);
    const get = await route.GET(new NextRequest("https://eventmap.test/api/digest/unsubscribe?token=" + encodeURIComponent(token)));
    assert.equal(get.status, 303); assert.ok(db.prefs.some((p) => p.userId === "u1"), "GET (mail scanners) never unsubscribes");
    const ok = await post("?token=" + encodeURIComponent(token), "List-Unsubscribe=One-Click");
    assert.equal(ok.status, 200); assert.ok(!db.prefs.some((p) => p.userId === "u1"), "one-click POST deletes the preference");
    const again = await post("", "token=" + encodeURIComponent(token));
    assert.equal(again.status, 303); assert.match(again.headers.get("location"), /status=ok/, "idempotent");
  }

  // 5. Cron auth: 503 without CRON_SECRET, 401 with a wrong one, counters only with the right one.
  {
    const db = database(seed());
    const run = loader({ "@/lib/prisma": { __esModule: true, default: db.prisma }, "@/lib/mail/transport": mail });
    const { NextRequest } = require("next/server");
    const cron = run("app/api/cron/weekend-digest/route.ts");
    const call = (auth) => cron.GET(new NextRequest("https://eventmap.test/api/cron/weekend-digest", { headers: auth ? { authorization: auth } : {} }));
    delete process.env.CRON_SECRET;
    assert.equal((await call("Bearer anything-long-enough-1234")).status, 503);
    process.env.CRON_SECRET = "cron-secret-0123456789abcdef";
    assert.equal((await call("Bearer wrong-secret-0123456789abcdef")).status, 401);
    assert.equal((await call(null)).status, 401);
    const okResponse = await call("Bearer cron-secret-0123456789abcdef");
    assert.equal(okResponse.status, 200);
    assert.deepEqual(Object.keys(await okResponse.json()).sort(), ["emailFailed", "emailed", "partial", "pushed", "skippedFew", "users"], "counters only, no personal data");
  }

  // 6. Settings: off by default, city validated against the catalog, turning off deletes the row.
  {
    const db = database({ ...seed(), prefs: [] });
    db.prisma.events.findMany = async () => [{ endereco: CAMPINAS, category: "Show" }, { endereco: SANTOS, category: "Show" }];
    const run = loader({ "@/lib/prisma": { __esModule: true, default: db.prisma }, "@/lib/mail/transport": mail, "next/cache": passCache });
    const settings = run("lib/services/digestSettings.ts");
    const as = (id) => async () => (id ? { id, role: "BASIC" } : null);
    const state = await settings.getDigestSettings(as("u2"));
    assert.equal(state.preference, null, "off by default"); assert.deepEqual(state.cities, ["Campinas, SP", "Santos, SP"]); assert.equal(state.emailVerified, false);
    assert.equal((await settings.saveDigestSettings({ enabled: true, city: "Cidade Inventada, XX", viaPush: true, viaEmail: false }, as("u2"))).success, false, "city outside the catalog refused");
    assert.equal((await settings.saveDigestSettings({ enabled: true, city: "Campinas, SP", viaPush: false, viaEmail: false }, as("u2"))).success, false, "at least one channel");
    assert.equal((await settings.saveDigestSettings({ enabled: true, city: "Campinas, SP", viaPush: false, viaEmail: true }, as("u2"))).success, false, "e-mail needs a verified address");
    assert.equal((await settings.saveDigestSettings({ enabled: true, city: "Campinas, SP", viaPush: true, viaEmail: false }, as(null))).success, false, "needs a session");
    mailConfigured = false;
    const noSmtp = await settings.saveDigestSettings({ enabled: true, city: "Campinas, SP", viaPush: true, viaEmail: true }, as("u1"));
    assert.equal(noSmtp.success, false, "e-mail channel refused without SMTP"); assert.match(noSmtp.message, /indisponível/);
    assert.equal(db.prefs.length, 0, "nothing saved");
    mailConfigured = true;
    const saved = await settings.saveDigestSettings({ enabled: true, city: "Campinas, SP", viaPush: true, viaEmail: false }, as("u2"));
    assert.equal(saved.success, true); assert.ok(db.prefs[0].consentAt instanceof Date, "consent time recorded");
    assert.equal(await settings.hasDigestPreference(as("u2")), true);
    assert.equal((await settings.saveDigestSettings({ enabled: false }, as("u2"))).success, true);
    assert.equal(db.prefs.length, 0, "turning off deletes the row");
  }

  // 7. Schema, migration, cron schedule and untouched reminders.
  {
    const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
    assert.match(schema, /model DigestPreference \{[\s\S]*?user\s+User\s+@relation\(fields: \[userId\], references: \[id\], onDelete: Cascade\)/, "account deletion cascades to the preference");
    assert.match(schema, /digestPreference\s+DigestPreference\?/);
    const migration = fs.readFileSync("prisma/migrations/20261207210000_weekend_digest/migration.sql", "utf8");
    assert.ok(!/\b(DROP|ALTER\s+COLUMN|DELETE|UPDATE|TRUNCATE)\b/i.test(migration.replace(/ON (DELETE|UPDATE) CASCADE/g, "")), "additive migration");
    const vercel = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
    assert.ok(vercel.crons.some((c) => c.path === "/api/cron/weekend-digest" && c.schedule === "0 21 * * 4"), "Thursday 21:00 UTC");
    assert.ok(vercel.crons.some((c) => c.path === "/api/cron/event-reminders"), "existing reminder cron kept");
  }

  console.log("PASS weekend digest: SP weekend window per event timezone, followed > saved > date, < 2 events sends nothing, cron idempotent, batched signals, city page link only when the city has one (else filtered home), digest ref accepted as a view, SMTP failure gives the person back to the next weekly run without a second push, 40 s configurable budget, signed one-click unsubscribe, 503/401 cron auth, validated opt-in settings, additive migration.");
})().catch((error) => { console.error(error); process.exit(1); });
