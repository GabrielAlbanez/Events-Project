// Offline checks for the home discovery links: the "Réveillon em Campinas" strip at the top of the home (December
// only, São Paulo time, never with 0 parties, cached, never holds the home, click counted with consent) and the
// "Eventos por cidade" link to /cidades. No database, network or Next.js runtime.
const assert = require("node:assert/strict"), fs = require("node:fs"), ts = require("typescript");
function load(file, dependencies = {}) {
  const m = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function("require", "module", "exports", source)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unexpected dependency of ${file}: ${name}`);
  }, m, m.exports);
  return m.exports;
}
const read = file => fs.readFileSync(file, "utf8");
const jsxRuntime = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: "Fragment" };
const texts = node => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node)) return node.map(texts).join("");
  return texts(node.props?.children);
};

const time = load("lib/eventTime.ts");
const insights = load("lib/organizerInsights.ts", { "@/lib/eventTime": time });
const reveillon = load("lib/reveillon.ts", { "@/lib/eventTime": time, "@/lib/organizerInsights": insights });
const sp = (local) => new Date(`${local}-03:00`); // São Paulo has no DST: UTC-3 all year.

(async () => {
  // 1. Window rule (São Paulo time): December only, gone right after 31/12 23:59:59.
  const { reveillonHomeStripCount: stripCount } = reveillon;
  assert.equal(stripCount(5, sp("2026-12-16T12:00:00")), 5, "16/12 with 5 parties shows");
  assert.equal(stripCount(5, sp("2026-12-01T00:00:00")), 5, "01/12 00:00 shows");
  assert.equal(stripCount(5, sp("2026-12-31T23:59:59")), 5, "31/12 23:59:59 still shows");
  assert.equal(stripCount(5, sp("2027-01-01T00:00:00")), null, "01/01 00:00 is gone");
  assert.equal(stripCount(5, sp("2027-01-02T12:00:00")), null, "02/01 is gone");
  assert.equal(stripCount(5, sp("2026-11-30T23:59:59")), null, "November does not show");
  assert.equal(stripCount(5, new Date("2027-01-01T02:30:00Z")), 5, "UTC is already 01/01, São Paulo is still 31/12 23:30");
  assert.equal(stripCount(0, sp("2026-12-16T12:00:00")), null, "0 parties: no strip");
  assert.equal(stripCount(Number.NaN, sp("2026-12-16T12:00:00")), null);

  // 2. Home count: same query as the page (getReveillonEvents for campinas-sp), cached for an hour, never throws.
  const homeService = (getReveillonEvents, cacheCalls = []) => load("lib/services/homeReveillon.ts", {
    "next/cache": { unstable_cache: (fn, key, options) => { cacheCalls.push({ key, options }); return fn; } },
    "@/lib/services/reveillonPage": { getReveillonEvents }, "@/lib/reveillon": reveillon,
  });
  const DEC = sp("2026-12-16T12:00:00");
  const asked = [], cacheCalls = [];
  const ok = homeService(async (slug) => { asked.push(slug); return [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }]; }, cacheCalls);
  assert.equal(await ok.homeReveillonCount(DEC), 5);
  assert.deepEqual(asked, ["campinas-sp"], "reuses the Réveillon page query for Campinas");
  assert.equal(cacheCalls[0].options.revalidate, 3600, "cached like the Réveillon page (3600 s)");
  assert.equal(await ok.homeReveillonCount(DEC), 5);
  assert.equal(asked.length, 1, "second home render reads the memory copy, not the database");
  assert.equal(await ok.homeReveillonCount(sp("2027-01-01T00:00:00")), null, "the cached count does not keep the strip after 31/12");

  const outside = [];
  const notDecember = homeService(async () => { outside.push(1); return [{ id: "a" }]; });
  assert.equal(await notDecember.homeReveillonCount(sp("2026-11-15T12:00:00")), null);
  assert.equal(outside.length, 0, "outside the window nothing is read");

  const empty = homeService(async () => []);
  assert.equal(await empty.homeReveillonCount(DEC), null, "0 parties: no strip");

  let failures = 0;
  const failing = homeService(async () => { failures += 1; throw new Error("db down"); });
  assert.equal(await failing.homeReveillonCount(DEC), null, "database error: no strip, home still renders");
  assert.equal(await failing.homeReveillonCount(DEC), null);
  assert.equal(failures, 2, "a failure is not cached as 0; the next render tries again");

  const slow = homeService(() => new Promise(resolve => setTimeout(() => resolve([{ id: "late" }]), 300)));
  const started = Date.now();
  assert.equal(await slow.homeReveillonCount(DEC, 50), null, "cold and slow: the home does not wait");
  assert.ok(Date.now() - started < 250, "returned at the timeout");
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.equal(await slow.homeReveillonCount(DEC, 50), 1, "the refresh finished in the background and serves the next render");

  // 3. Strip: reuses CityPromoStrip, links to /reveillon/campinas-sp, counts the click as reveillon_home_click.
  const promo = load("components/MyComponents/city/CityPromoStrip.tsx", { "next/link": { __esModule: true, default: "a" }, "lucide-react": { ArrowRight: "svg" }, "react/jsx-runtime": jsxRuntime });
  const click = function MarketingClickArea() { return null; };
  const { HomeReveillonStrip } = load("components/MyComponents/home/HomeReveillonStrip.tsx", {
    "@/components/MyComponents/city/CityPromoStrip": promo, "@/components/MyComponents/share/MarketingClickArea": { MarketingClickArea: click },
    "@/lib/reveillon": reveillon, "react/jsx-runtime": jsxRuntime,
  });
  assert.equal(HomeReveillonStrip({ count: null }), null);
  assert.equal(HomeReveillonStrip({ count: 0 }), null);
  const tree = HomeReveillonStrip({ count: 5 });
  assert.equal(tree.type, click);
  assert.equal(tree.props.metricKey, "reveillon_home_click");
  const inner = tree.props.children;
  assert.equal(inner.type, promo.CityPromoStrip, "the city page's strip component, not a copy");
  assert.equal(inner.props.href, "/reveillon/campinas-sp");
  const rendered = promo.CityPromoStrip(inner.props);
  assert.equal(rendered.props.href, "/reveillon/campinas-sp");
  assert.equal(inner.props.tag, "31 dez");
  assert.match(texts(rendered), /^31 dezRéveillon em Campinas5 festas confirmadas$/);
  assert.match(texts(promo.CityPromoStrip({ ...inner.props, count: 1 })), /1 festa confirmada$/);
  // Clean look: no sparkles, glow or gradient; neutral border, card surface and pill radius like the chips; 44px tall; lime only in the date tag.
  const promoSource = read("components/MyComponents/city/CityPromoStrip.tsx");
  assert.doesNotMatch(promoSource, /Sparkles|gradient|shadow|glow|primary\//);
  assert.match(promoSource, /min-h-11 [^"]*rounded-full border border-border bg-card /);
  assert.match(promoSource, /bg-cta [^"]*text-cta-foreground/);

  // 4. Click counter: only with consent (trackMarketing), new key appended at the end, no database change.
  let tracked = [];
  const { MarketingClickArea } = load("components/MyComponents/share/MarketingClickArea.tsx", {
    "@/lib/growth/trackMarketing": { trackMarketing: key => tracked.push(key) }, "react/jsx-runtime": jsxRuntime,
  });
  const area = MarketingClickArea({ metricKey: "reveillon_home_click", children: "x" });
  area.props.onClick();
  assert.deepEqual(tracked, ["reveillon_home_click"]);
  assert.match(read("lib/growth/trackMarketing.ts"), /if \(!hasMetricConsent\(\)\) return;/, "no consent, no request");
  const marketing = load("lib/growth/marketing.ts");
  assert.equal(marketing.MARKETING_METRIC_KEYS.at(-1), "reveillon_home_click", "appended at the end (cookie names use the position)");
  assert.equal(marketing.MARKETING_METRIC_KEYS.indexOf("weekend_share"), 12, "older keys keep their position");
  assert.equal(marketing.MARKETING_THROTTLE_MS.reveillon_home_click, 60_000);
  assert.match(read("prisma/schema.prisma"), /model MarketingMetric \{\s+day\s+String\s+key\s+String/, "key is free text: no migration");
  assert.match(read("lib/services/growthFunnel.ts"), /row\.key === "reveillon_home_click"\) campaigns\.reveillonHomeClicks \+= row\.count/);

  // 5. Home wiring: count in parallel with the catalog, strip only when there is a number, above the hero.
  const home = read("app/page.tsx");
  assert.match(home, /Promise\.all\(\[loadInitialEvents\(\), homeReveillonCount\(\)\]\)/);
  assert.match(home, /promo=\{reveillonCount !== null \? <HomeReveillonStrip count=\{reveillonCount\} \/> : undefined\}/);
  const lux = read("components/MyComponents/home/LuxuryHomePresentation.tsx");
  assert.match(lux, /\{promo && <div className=\{styles\.promoBar\}>\{promo\}<\/div>\}\s*<section ref=\{heroRef\}/, "strip sits right above the hero, nothing rendered without it");
  assert.match(read("components/MyComponents/home/HomeDiscoveryClient.tsx"), /<LuxuryHomePresentation promo=\{promo\}/);

  // 6. "Eventos por cidade" → /cidades (the index exists), at the end of the home, not in the top menu.
  assert.ok(fs.existsSync("app/cidades/page.tsx"), "/cidades index page exists");
  assert.match(lux, /<nav aria-label="Eventos por cidade" className=\{styles\.cityLinks\}><Link href="\/cidades" className=\{styles\.sectionLink\}>Eventos por cidade <ArrowRight/);
  const lastSection = lux.slice(lux.lastIndexOf("styles.mapIntro"));
  assert.ok(lastSection.includes('href="/cidades"'), "link lives in the last block of the home presentation");
  for (const file of ["lib/services/homeReveillon.ts", "components/MyComponents/home/HomeReveillonStrip.tsx", "components/MyComponents/share/MarketingClickArea.tsx"]) {
    assert.doesNotMatch(read(file), /\bany\b|process\.env/, `${file}: no any, no secrets`);
  }

  console.log("PASS verify-descoberta: December window in São Paulo time, 0 parties, cache and timeout, strip reuse, consent-only click, /cidades link.");
})().catch(error => { console.error(error); process.exit(1); });
