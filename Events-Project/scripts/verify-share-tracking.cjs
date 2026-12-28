// Measured sharing: share message, ?ref=share link, engagement route (share action, share visits, consent) and organizer sums.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, overrides = {}) {
  const cache = new Map();
  const run = (rel) => {
    const full = path.resolve(rel.endsWith(".ts") ? rel : rel + ".ts");
    if (cache.has(full)) return cache.get(full).exports;
    const mod = { exports: {} };
    cache.set(full, mod);
    const out = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    new Function("require", "module", "exports", out)((dep) => {
      if (dep in overrides) return overrides[dep];
      if (dep.startsWith("@/")) return run(dep.slice(2));
      return require(dep);
    }, mod, mod.exports);
    return mod.exports;
  };
  return run(file);
}

(async () => {
  // Share text.
  {
    const { buildShareText, shareUrl, shareDateLabel, isShareRef, SHARE_NAME_MAX } = load("lib/shareText.ts");
    const full = buildShareText({ nome: "Festa Junina", dataInicio: "2026-12-12", startTime: "20:00", endereco: "Rua X, 10 - Centro, Campinas - SP, 13000-000, Brasil", isFree: false, priceLabel: "R$ 40,00" });
    assert.equal(full, "🎉 Festa Junina\n📅 sáb, 12 dez · 20h\n📍 Campinas, SP\n🎟️ R$ 40,00");
    assert.equal(buildShareText({ nome: "Show", dataInicio: "2026-12-12", endereco: "Campinas, SP", isFree: true }), "🎉 Show\n📅 sáb, 12 dez\n📍 Campinas, SP\n🎟️ Grátis");
    const noCity = buildShareText({ nome: "Show", dataInicio: "2026-12-12", startTime: "19:30", endereco: "Endereço sem cidade", isFree: false, priceLabel: "R$ 10,00" });
    assert.ok(!noCity.includes("📍"), "no city line when eventCity() is null");
    assert.ok(noCity.includes("19h30"));
    const noPrice = buildShareText({ nome: "Show", dataInicio: "2026-12-12", endereco: "Campinas, SP", isFree: false, priceLabel: null });
    assert.ok(!noPrice.includes("🎟️"), "unknown price is never invented");
    const long = buildShareText({ nome: "A".repeat(120), dataInicio: "2026-12-12" });
    assert.equal(long.split("\n")[0].length, "🎉 ".length + SHARE_NAME_MAX, "name limited to 80 characters");
    assert.equal(shareDateLabel("data inválida"), null);
    assert.equal(shareUrl("https://eventmap.test", "abc 1"), "https://eventmap.test/eventos/abc%201?ref=share");
    assert.ok(isShareRef("share") && !isShareRef("user-123") && !isShareRef(undefined));
  }

  // Engagement route.
  {
    const writes = { events: [], upserts: [] };
    const prisma = {
      events: { findFirst: async () => ({ id: "ev1" }), update: async (args) => { writes.events.push(args); } },
      eventMetric: { upsert: (args) => { writes.upserts.push(args); return Promise.resolve(); } },
      $transaction: async (operations) => Promise.all(operations),
    };
    const reset = () => { writes.events.length = 0; writes.upserts.length = 0; };
    const { POST } = load("app/api/event-engagement/[id]/route.ts", {
      "next/server": { NextResponse: { json: (body, options = {}) => { const result = { body, status: options.status ?? 200, cookieWrites: [] }; result.cookies = { set: (...args) => result.cookieWrites.push(args) }; return result; } } },
      "@/lib/publicUrl": { isAllowedRequestOrigin: () => true },
      "@/lib/prisma": { __esModule: true, default: prisma },
      "@/lib/metricConsent": { METRIC_CONSENT_COOKIE: "eventmap_metrics" },
    });
    const request = (body, { consent = "yes", stamp } = {}) => ({ json: async () => body, cookies: { get: (name) => name === "eventmap_metrics" ? (consent ? { value: consent } : undefined) : name === "eventmap_metric_ev1" && stamp ? { value: stamp } : undefined } });
    const post = (body, options) => POST(request(body, options), { params: Promise.resolve({ id: "ev1" }) });

    for (const consent of [null, "no"]) {
      for (const body of [{ action: "share" }, { action: "view", ref: "share" }]) {
        const result = await post(body, { consent });
        assert.equal(result.body.measured, false);
      }
    }
    assert.equal(writes.upserts.length + writes.events.length, 0, "nothing is written without metrics consent");

    assert.equal((await post({ action: "like" })).status, 400, "unknown action is rejected");

    const share = await post({ action: "share" });
    assert.equal(share.status, 200);
    assert.equal(writes.events.length, 0, "Events has no share counter");
    assert.deepEqual(writes.upserts[0].update, { shares: { increment: 1 } });
    assert.equal(writes.upserts[0].create.shares, 1);
    assert.match(share.cookieWrites[0][1], /^0:0:\d+:0$/, "cookie stores view:ticket:share:shareVisit");
    reset();

    const recent = `0:0:${Date.now() - 10_000}`;
    await post({ action: "share" }, { stamp: recent });
    assert.equal(writes.upserts.length, 0, "a second share within 60 s is not counted");

    await post({ action: "view", ref: "share" });
    assert.deepEqual(writes.upserts[0].update, { views: { increment: 1 }, shareVisits: { increment: 1 } });
    assert.equal(writes.upserts[0].create.shareVisits, 1);
    reset();

    const unknownRef = await post({ action: "view", ref: "user-42" });
    assert.equal(unknownRef.status, 200, "unknown ref is ignored, not a 400");
    assert.deepEqual(writes.upserts[0].update, { views: { increment: 1 } });
    reset();

    // An event link from the weekend digest (?ref=digest) is a known origin, counted as a normal view, never as a share visit.
    const digestRef = await post({ action: "view", ref: "digest" });
    assert.equal(digestRef.status, 200);
    assert.deepEqual(writes.upserts[0].update, { views: { increment: 1 } }, "digest arrival: one view, no shareVisits");
    assert.equal(writes.upserts[0].create.shareVisits, 0);
    reset();
    await post({ action: "view", ref: "digest" }, { stamp: `${Date.now() - 60_000}:0` });
    assert.equal(writes.upserts.length, 0, "digest arrival stays under the 1 h view rule (no bypass like share visits)");
    reset();

    // A normal view in the last hour no longer hides an arrival from a share: its own window, its own cookie slot.
    const viewedBefore = Date.now() - 60_000;
    const afterView = await post({ action: "view", ref: "share" }, { stamp: `${viewedBefore}:0` });
    assert.equal(writes.upserts.length, 1, "share visit counted even after a recent normal view (old view:ticket cookie still read)");
    assert.deepEqual(writes.upserts[0].update, { shareVisits: { increment: 1 } }, "the view itself stays under the 1 h rule");
    assert.equal(writes.upserts[0].create.views, 0); assert.equal(writes.upserts[0].create.shareVisits, 1);
    assert.equal(writes.events.length, 0, "Events.views untouched when the view is not counted");
    const [keptView, , , shareVisitStamp] = afterView.cookieWrites[0][1].split(":").map(Number);
    assert.equal(keptView, viewedBefore, "the view stamp is kept"); assert.ok(shareVisitStamp > viewedBefore);
    reset();
    await post({ action: "view", ref: "share" }, { stamp: `${viewedBefore}:0:0:${Date.now() - 60_000}` });
    assert.equal(writes.upserts.length, 0, "a second share visit within 1 h is not counted");
    await post({ action: "view" }, { stamp: `0:0:0:${Date.now() - 60_000}` });
    assert.deepEqual(writes.upserts[0].update, { views: { increment: 1 } }, "a recent share visit does not block a normal view");
    reset();
    const threePart = await post({ action: "view", ref: "share" }, { stamp: `0:0:${Date.now() - 10_000}` });
    assert.deepEqual(writes.upserts[0].update, { views: { increment: 1 }, shareVisits: { increment: 1 } }, "view:ticket:share cookie (no shareVisit slot) still reads");
    assert.match(threePart.cookieWrites[0][1], /^\d+:0:\d+:\d+$/);
    reset();
    const oldFormat = await post({ action: "share" }, { stamp: `${Date.now() - 60_000}:0` });
    assert.equal(writes.upserts.length, 1, "old view:ticket cookie has no share stamp yet");
    assert.match(oldFormat.cookieWrites[0][1], /^\d+:0:\d+:0$/);
  }

  // Organizer sums.
  {
    const { sumShareCounts, hasShareActivity } = load("lib/organizerInsights.ts", { "@/lib/eventTime": { eventInstant: () => null } });
    assert.deepEqual(sumShareCounts([{ shares: 2, shareVisits: 5 }, { shares: 1, shareVisits: 0 }]), { shares: 3, shareVisits: 5 });
    assert.equal(hasShareActivity({ shares: 0, shareVisits: 0 }), false, "card hidden at zero");
    assert.equal(hasShareActivity({ shares: 0, shareVisits: 1 }), true);
  }

  // Wiring.
  {
    const actions = fs.readFileSync("components/MyComponents/EventPublicActions.tsx", "utf8");
    assert.match(actions, /hidden sm:inline-flex/, "WhatsApp button only on desktop");
    assert.match(actions, /wa\.me\/\?text=/);
    // Full-color logo on every WhatsApp button, with the white contour where the button itself is colored.
    assert.match(actions, /<WhatsAppLogo className="h-4 w-4" \/>WhatsApp/);
    assert.match(fs.readFileSync("components/MyComponents/promo/EventPromoKit.tsx", "utf8"), /<WhatsAppLogo outlined className="size-4" \/>Enviar no WhatsApp/);
    const logo = fs.readFileSync("components/MyComponents/WhatsAppLogo.tsx", "utf8");
    assert.match(logo, /GREEN = "#25D366"/);
    assert.match(logo, /<svg viewBox="0 0 24 24" aria-hidden="true"/, "decorative: the text is beside it");
    assert.match(logo, /d=\{PHONE\} fill="#fff"/);
    assert.match(actions, /Mensagem e link copiados/);
    assert.match(actions, /history\.replaceState/);
    // StrictMode (dev) runs the effect twice: the share origin is read once into a ref before the URL is cleaned, and
    // the view is recorded at most once per event per mount.
    const effect = actions.slice(actions.indexOf("visitOrigin.current?.eventId !== eventId"), actions.indexOf("window.addEventListener(METRIC_CONSENT_EVENT, recordView)"));
    assert.ok(effect.length > 0, "view effect found");
    assert.ok(effect.indexOf("visitOrigin.current = {") < effect.indexOf("history.replaceState"), "origin captured before the URL is cleaned");
    assert.match(effect, /visitOrigin\.current = \{ eventId, ref: onEventPage && isVisitRef\(ref\) \? ref : null \};/, "only known origins (share, digest) are reported");
    assert.match(effect, /const visitRef = visitOrigin\.current\.ref;/, "later runs reuse the captured origin");
    assert.match(effect, /if \(viewRecorded\.current === eventId \|\| !hasMetricConsent\(\)\) return;\s*viewRecorded\.current = eventId;/, "idempotent view");
    assert.match(actions, /const visitOrigin = useRef<\{ eventId: string; ref: VisitRef \| null \} \| null>\(null\);/);
    const page = fs.readFileSync("app/eventos/[id]/page.tsx", "utf8");
    assert.match(page, /shareText=\{shareText\}/);
    assert.ok(!/ref=share/.test(page.match(/generateMetadata[\s\S]*?\n}/)[0]), "canonical stays without ?ref");
    const results = fs.readFileSync("app/(private)/resultados/page.tsx", "utf8");
    assert.match(results, /hasShareActivity\(data\.shares\)/);
    const migration = fs.readdirSync("prisma/migrations").find((name) => name.endsWith("_share_tracking"));
    const sql = fs.readFileSync(path.join("prisma/migrations", migration, "migration.sql"), "utf8");
    assert.ok(!/DROP|UPDATE|DELETE|ALTER COLUMN/i.test(sql.replace(/^--.*$/gm, "")), "migration is additive only");
  }

  console.log("PASS share tracking: share text, ?ref=share link, share/visit counters with consent and separate anti-repeat windows, StrictMode-safe view, organizer card.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
