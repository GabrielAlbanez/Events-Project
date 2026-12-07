// Sales pages backend: real public totals, the admin funnel, organizer nudges and organizer testimonials.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, prisma) {
  const cache = new Map();
  const run = (rel) => {
    const full = path.resolve(rel.endsWith(".ts") ? rel : rel + ".ts");
    if (cache.has(full)) return cache.get(full).exports;
    const mod = { exports: {} };
    cache.set(full, mod);
    const out = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    new Function("require", "module", "exports", out)((dep) => {
      if (dep === "@/lib/prisma") return { __esModule: true, default: prisma };
      if (dep.startsWith("@/")) return run(dep.slice(2));
      return require(dep);
    }, mod, mod.exports);
    return mod.exports;
  };
  return run(file);
}

(async () => {
  // Public totals: real counts, cached per instance, null only when nothing is cached.
  {
    let calls = 0, fail = false;
    const count = (value) => async () => { calls++; if (fail) throw new Error("db down"); return value; };
    const prisma = { events: { count: async ({ where }) => { calls++; if (fail) throw new Error("db"); return where.status === "PUBLISHED" ? 42 : 90; } }, eventRegistration: { count: async ({ where }) => { calls++; if (fail) throw new Error("db"); return where.status === "CHECKED_IN" ? 300 : 1200; } }, user: { count: count(17) } };
    const { getPublicStats, resetPublicStatsCache } = load("lib/services/publicStats.ts", prisma);
    const first = await getPublicStats(1_000);
    assert.deepEqual({ ...first, generatedAt: undefined }, { publishedEvents: 42, eventsHosted: 90, registrations: 1200, checkIns: 300, organizers: 17, generatedAt: undefined });
    const before = calls; await getPublicStats(1_000 + 60_000); assert.equal(calls, before, "cached for 10 minutes");
    fail = true; assert.equal((await getPublicStats(1_000 + 11 * 60_000)).publishedEvents, 42, "a failed refresh keeps the cached totals");
    resetPublicStatsCache(); assert.equal(await getPublicStats(5_000), null, "no cache and no database: null, never invented numbers");
  }

  // Admin funnel.
  {
    const prisma = {
      marketingMetric: { findMany: async () => [
        { day: "2026-12-01", key: "organizer_page_view", count: 10 }, { day: "2026-12-03", key: "organizer_page_view", count: 5 },
        { day: "2026-12-03", key: "organizer_cta_click", count: 3 }, { day: "2026-12-02", key: "calculator_used", count: 2 }, { day: "2026-12-02", key: "pitch_view", count: 4 }] },
      eventHistory: { findMany: async ({ where }) => where.createdAt.lt ? [{ promoterId: "old" }] : [{ promoterId: "old" }, { promoterId: "new" }, { promoterId: "new" }, { promoterId: null }] },
      ticketOrder: { findMany: async () => [{ unitCents: 4000, quantity: 2, discountCents: 500, feeCents: 750 }, { unitCents: 1000, quantity: 1, discountCents: 0, feeCents: 100 }] },
      eventPromotion: { findMany: async () => [{ amountCents: 2900 }, { amountCents: 5900 }] },
      digestPreference: { count: async (args) => (args?.where?.lastSentAt?.gte ? (assert.equal(args.where.lastSentAt.gte.toISOString(), "2026-11-26T15:00:00.000Z"), 3) : 7) },
    };
    const { getGrowthFunnel } = load("lib/services/growthFunnel.ts", prisma);
    const f = await getGrowthFunnel(7, new Date("2026-12-03T15:00:00Z"));
    assert.equal(f.from, "2026-11-27"); assert.equal(f.to, "2026-12-03"); assert.equal(f.daily.length, 7, "every day of the range, zero-filled");
    assert.deepEqual(f.visits, { organizerPage: 15, ctaClicks: 3, calculator: 2, pitch: 4 });
    assert.deepEqual(f.daily.at(-1), { day: "2026-12-03", organizerPage: 5, ctaClicks: 3 });
    assert.deepEqual(f.organizers, { active: 2, firstEvent: 1 }); assert.equal(f.events.created, 4);
    assert.deepEqual(f.revenue, { paidOrders: 2, ticketsSold: 3, grossCents: 8500, feeCents: 850, promotionsSold: 2, promotionCents: 8800 });
    assert.deepEqual(f.digest, { subscribers: 7, sentThisWeek: 3 }, "weekend digest: opt-ins and sends in the last 7 days");
  }

  // Organizer nudges: only real signals, never for past or already highlighted events.
  {
    const now = new Date("2026-12-03T12:00:00Z");
    const events = [
      { id: "hot", nome: "Hot", status: "PUBLISHED", dataInicio: "2026-12-10", ticketsEnabled: false, promotions: [] },
      { id: "cold", nome: "Cold", status: "PUBLISHED", dataInicio: "2026-12-10", ticketsEnabled: true, promotions: [] },
      { id: "boosted", nome: "Boosted", status: "PUBLISHED", dataInicio: "2026-12-10", ticketsEnabled: true, promotions: [{ status: "ACTIVE", endsAt: new Date("2026-12-05") }] },
      { id: "pending", nome: "Pending", status: "PUBLISHED", dataInicio: "2026-12-10", ticketsEnabled: true, promotions: [{ status: "PENDING_PAYMENT", endsAt: null }] },
      { id: "expired", nome: "Expired", status: "PUBLISHED", dataInicio: "2026-12-10", ticketsEnabled: true, promotions: [{ status: "ACTIVE", endsAt: new Date("2026-12-01") }] },
      { id: "past", nome: "Past", status: "PUBLISHED", dataInicio: "2026-11-01", ticketsEnabled: false, promotions: [] },
      { id: "draft", nome: "Draft", status: "DRAFT", dataInicio: "2026-12-20", ticketsEnabled: false, promotions: [] },
    ];
    let metricWhere;
    const prisma = {
      events: { findMany: async () => events }, mercadoPagoAccount: { findUnique: async () => null }, eventPromotion: { count: async () => 1 },
      eventMetric: { groupBy: async ({ where }) => { metricWhere = where; return [{ eventId: "hot", _sum: { views: 80 } }, { eventId: "cold", _sum: { views: 5 } }, { eventId: "boosted", _sum: { views: 500 } }, { eventId: "pending", _sum: { views: 90 } }, { eventId: "expired", _sum: { views: 30 } }]; } },
      eventRegistration: { groupBy: async () => [{ eventId: "hot", _count: { _all: 12 } }, { eventId: "cold", _count: { _all: 4 } }] },
    };
    const { getOrganizerNudges } = load("lib/services/organizerNudges.ts", prisma);
    const n = await getOrganizerNudges("u1", now);
    assert.ok(!metricWhere.eventId.in.includes("past") && !metricWhere.eventId.in.includes("draft"), "only upcoming published events");
    assert.equal(metricWhere.day.gte, "2026-11-27", "last 7 days of views");
    assert.deepEqual(n.promote.map((x) => x.eventId), ["hot", "expired"], "real views, no open or running highlight");
    assert.equal(n.promote[0].views7d, 80);
    assert.deepEqual(n.tickets, [{ eventId: "hot", name: "Hot", waitlisted: 12 }], "waitlist with tickets off");
    assert.deepEqual(n.checklist, { createdEvent: true, publishedEvent: true, connectedPayments: false, promotedEvent: true });
    const empty = load("lib/services/organizerNudges.ts", { ...prisma, events: { findMany: async () => [] }, eventPromotion: { count: async () => 0 } });
    assert.deepEqual(await empty.getOrganizerNudges("u2", now), { checklist: { createdEvent: false, publishedEvent: false, connectedPayments: false, promotedEvent: false }, promote: [], tickets: [] });
  }

  // Testimonials: eligible organizers only, consent required, every edit back to review, public list approved only.
  {
    let eligible = 0, saved, listWhere, listFail = false, review;
    const prisma = {
      events: { count: async () => eligible },
      organizerTestimonial: {
        findUnique: async () => null,
        upsert: async (args) => { saved = args; return { quote: args.update.quote, eventName: args.update.eventName, status: "PENDING", updatedAt: new Date("2026-12-03") }; },
        deleteMany: async () => ({ count: 1 }),
        findMany: async ({ where }) => { if (listFail) throw new Error("db"); listWhere = where; return [{ id: "t1", quote: "Lotou em dois dias", eventName: null, status: "APPROVED", updatedAt: new Date(), userId: "u", user: { name: "  ", image: null } }]; },
        updateMany: async (args) => { review = args; return { count: 1 }; },
      },
    };
    const svc = load("lib/services/testimonials.ts", prisma);
    const good = { quote: "Publiquei\u0000 e lotou em dois dias, com fila andando no QR.", consent: true };
    await assert.rejects(svc.saveMyTestimonial("u", good), (e) => e.status === 403, "needs a published event");
    eligible = 1;
    await assert.rejects(svc.saveMyTestimonial("u", { ...good, consent: false }), /Autorize/);
    await assert.rejects(svc.saveMyTestimonial("u", { ...good, quote: "curto" }), /pelo menos 20/);
    await assert.rejects(svc.saveMyTestimonial("u", { ...good, quote: "x".repeat(281) }), /no máximo 280/);
    await assert.rejects(svc.saveMyTestimonial("u", { ...good, extra: 1 }));
    await svc.saveMyTestimonial("u", good);
    assert.equal(saved.update.quote, "Publiquei e lotou em dois dias, com fila andando no QR.", "control characters removed");
    assert.equal(saved.update.status, "PENDING"); assert.equal(saved.update.reviewedBy, null); assert.ok(saved.update.consentAt instanceof Date);
    assert.equal(saved.update.eventName, null);
    const list = await svc.listApprovedTestimonials();
    assert.equal(listWhere.status, "APPROVED"); assert.deepEqual(listWhere.user, { suspendedAt: null });
    assert.equal(list[0].name, "Organizador no EventMap"); assert.equal("userId" in list[0], false, "no account ids on the public page");
    listFail = true; assert.deepEqual(await svc.listApprovedTestimonials(), [], "failure hides the section");
    await svc.reviewTestimonial("admin", { id: "t1", status: "PENDING" }); assert.equal(review.data.reviewedBy, null);
    await svc.reviewTestimonial("admin", { id: "t1", status: "APPROVED" }); assert.equal(review.data.reviewedBy, "admin");
  }

  // Marketing counter: consent, origin, throttle cookie cleared by the privacy route.
  const route = fs.readFileSync("app/api/marketing-metric/route.ts", "utf8");
  assert.ok(route.includes("isAllowedRequestOrigin(request)") && route.includes("METRIC_CONSENT_COOKIE"), "origin and consent checked");
  assert.ok(/^eventmap_metric_[a-zA-Z0-9]+$/.test("eventmap_metric_mk3") && route.includes("eventmap_metric_mk${"), "throttle cookies match the privacy cleanup prefix");
  assert.ok(fs.readFileSync("app/api/organizer/testimonial/route.ts", "utf8").includes("allowImpersonation: false"), "an impersonating admin cannot speak for an organizer");
  for (const file of ["app/api/admin/growth/route.ts", "app/api/admin/testimonials/route.ts"]) assert.ok(fs.readFileSync(file, "utf8").includes("getAuthenticatedAdminId"), file + " is admin only");

  // The migration only adds.
  const sql = fs.readFileSync("prisma/migrations/20261203220000_sales_growth/migration.sql", "utf8");
  assert.ok(!/\bDROP\b|ALTER TABLE "(?!organizer_testimonials")/i.test(sql), "additive migration");

  console.log("PASS sales growth: real public totals with cache, funnel sums, nudges from real signals, reviewed testimonials with consent, consented counters, additive migration.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
