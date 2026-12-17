// Offline checks for "Réveillon em {Cidade}" (/reveillon/campinas-sp): which parties count (R1-R3, fixed dates),
// same N everywhere, 404 for other slugs, honest empty state, sitemap, city strip, share link and consent-only counters.
// Services run against an in-memory Prisma double; nothing touches a database or the network.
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
function findAll(node, predicate, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) { node.forEach(child => findAll(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  findAll(node.props?.children, predicate, found);
  return found;
}
// Visible text in document order (nested elements inline, like the browser renders it).
const texts = node => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node)) return node.map(texts).join("");
  return texts(node.props?.children);
};

const time = load("lib/eventTime.ts");
const insights = load("lib/organizerInsights.ts", { "@/lib/eventTime": time });
const reveillon = load("lib/reveillon.ts", { "@/lib/eventTime": time, "@/lib/organizerInsights": insights });

const row = (id, nome, day, extra = {}) => ({
  id, nome, endereco: "Rua A, 10, Campinas, SP", dataInicio: day, dataFim: extra.dataFim ?? day, startTime: "22:00", endTime: "23:59",
  timezone: "America/Sao_Paulo", status: "PUBLISHED", updatedAt: new Date("2026-12-01T10:00:00Z"),
  user: { id: "promoter-1", name: "Casa", role: "PROMOTER" }, userId: "promoter-1", ...extra,
});
const ids = list => list.map(event => event.id);
const NOW = new Date("2026-12-16T15:00:00Z");

(async () => {
  const { selectReveillonEvents: select, reveillonYear, isReveillonTitle } = reveillon;

  // 1. "Réveillon" with accent, 31/12 at 23h → in.
  assert.deepEqual(ids(select([row("a", "Festa de Réveillon 2027", "2026-12-31", { startTime: "23:00" })], NOW)), ["a"]);
  // 2. "REVEILLON ZIN" without accent → in (also "Ano Novo", "Virada", "New Year").
  assert.deepEqual(ids(select([row("b", "REVEILLON ZIN 2027", "2026-12-31")], NOW)), ["b"]);
  for (const title of ["Festa de Ano Novo", "Virada no Lago", "NEW YEAR party", "wolf réveillon"]) assert.equal(isReveillonTitle(title), true, title);
  // 3. Ordinary show on 31/12 without a keyword → out; the description never counts.
  assert.deepEqual(select([row("c", "Show do Fulano", "2026-12-31", { descricao: "Réveillon com virada" })], NOW), []);
  assert.equal(isReveillonTitle("Viradão Cultural"), true, "word start is enough");
  assert.equal(isReveillonTitle("Desvirada"), false, "keyword inside another word does not count");
  // 4. "Virada Cultural" in May → out (keyword outside the window).
  assert.deepEqual(select([row("d", "Virada Cultural", "2027-05-20")], NOW), []);
  // Window edges in São Paulo time: 30/12 00:00 in, 29/12 23:59 out, 01/01 23:59 in, 02/01 00:00 out.
  assert.deepEqual(ids(select([
    row("edge-in-1", "Réveillon A", "2026-12-30", { startTime: "00:00" }),
    row("edge-out-1", "Réveillon B", "2026-12-29", { startTime: "23:59" }),
    row("edge-in-2", "Réveillon C", "2027-01-01", { startTime: "23:59" }),
    row("edge-out-2", "Réveillon D", "2027-01-02", { startTime: "00:00" }),
  ], NOW)), ["edge-in-1", "edge-in-2"]);
  // 6. Already over → out (now = 01/01 midday, still the same New Year by R1).
  const newYearDay = new Date("2027-01-01T15:00:00Z");
  assert.equal(reveillonYear(newYearDay), 2026);
  assert.deepEqual(ids(select([
    row("over", "Réveillon que acabou", "2026-12-30", { startTime: "22:00", dataFim: "2026-12-31", endTime: "04:00" }),
    row("running", "Réveillon que ainda rola", "2026-12-31", { startTime: "22:00", dataFim: "2027-01-01", endTime: "18:00" }),
  ], newYearDay)), ["running"], "an event already started but not over stays (city page rule)");
  // 7. Cancelled or draft → out.
  for (const status of ["CANCELLED", "PENDING", "DRAFT", "ENDED"]) assert.deepEqual(select([row("s", "Réveillon", "2026-12-31", { status })], NOW), [], status);
  // 8. Start date ascending, then title A-Z.
  assert.deepEqual(ids(select([
    row("late", "Réveillon Zeta", "2026-12-31", { startTime: "23:00" }),
    row("b-title", "Réveillon Beta", "2026-12-31", { startTime: "21:00" }),
    row("a-title", "Réveillon Alfa", "2026-12-31", { startTime: "21:00" }),
    row("early", "Virada Zen", "2026-12-30", { startTime: "20:00" }),
  ], NOW)), ["early", "a-title", "b-title", "late"]);
  // 9. now = 03/01: the next New Year is the one at the end of this year (R1), the past one is gone.
  const january = new Date("2027-01-03T12:00:00Z");
  assert.equal(reveillonYear(january), 2027);
  assert.equal(reveillonYear(new Date("2027-01-02T12:00:00Z")), 2026, "on 2 January it is still the one that just happened");
  assert.deepEqual(ids(select([row("old", "Réveillon 2027", "2026-12-31"), row("next", "Réveillon 2028", "2027-12-31")], january)), ["next"]);
  // At most 50.
  assert.equal(select(Array.from({ length: 60 }, (_, index) => row("many-" + index, "Réveillon " + index, "2026-12-31")), NOW).length, 50);

  // Copy: singular/plural and the year label are computed, never fixed.
  const one = reveillon.reveillonCopy("Campinas", 1, NOW), three = reveillon.reveillonCopy("Campinas", 3, NOW);
  assert.equal(three.subtitle, "3 festas para a virada de 2027");
  assert.equal(one.subtitle, "1 festa para a virada de 2027");
  assert.equal(three.metaTitle, "Réveillon 2027 em Campinas | EventMap");
  assert.equal(three.description, "3 festas de Réveillon em Campinas para a virada de 2027. Veja horários e locais no EventMap.");
  assert.equal(three.shareText, "Réveillon em Campinas: 3 festas no EventMap");
  assert.equal(three.imageLine, "3 festas · virada de 2027");
  assert.ok(!/\d/.test(reveillon.reveillonCopy("Campinas", 0, NOW).description.replace("2027", "")), "empty description has no count");
  assert.equal(reveillon.reveillonCopy("Campinas", 2, new Date("2027-12-20T12:00:00Z")).label, 2028);

  // 5 + pipeline: city rule from the city index (another city is out), database prefilter on the day range.
  const FAR = "2099";
  const fixtures = [
    row("camp-1", "Festa de Réveillon", `${FAR}-12-31`, { startTime: "22:00" }),
    row("camp-2", "WOLF RÉVEILLON", `${FAR}-12-31`, { startTime: "21:00" }),
    row("camp-3", "Show comum", `${FAR}-12-31`),
    row("camp-4", "Feira de Natal", `${FAR}-12-20`),
    row("camp-arena", "REVEILLON ZIN", `${FAR}-12-31`, { endereco: "Av. C, Arena Campinas - SP" }),
    row("sp-1", "Réveillon Paulista", `${FAR}-12-31`, { endereco: "Av. Paulista, 1000, São Paulo, SP" }),
    row("sp-2", "Evento SP 2", `${FAR}-12-10`, { endereco: "Rua X, 1, São Paulo, SP" }),
    row("sp-3", "Evento SP 3", `${FAR}-12-11`, { endereco: "Rua Y, 2, São Paulo, SP" }),
  ];
  const queries = [];
  const prisma = { events: { async findMany(query) {
    queries.push(query);
    if (query.where && query.where.id) {
      const range = query.where.dataInicio;
      return fixtures.filter(event => query.where.id.in.includes(event.id) && event.status === query.where.status
        && (!range || (event.dataInicio >= range.gte && event.dataInicio <= range.lte)));
    }
    return fixtures;
  } } };
  const eventCity = load("lib/eventCity.ts"), slugs = load("lib/citySlug.ts");
  const eventQueries = { publicEventSelect: { id: true }, toPublicEvent: event => ({ ...event, validate: true }) };
  const cityServices = load("lib/services/cityPages.ts", {
    react: {}, "next/cache": { unstable_cache: fn => fn }, "@/lib/prisma": { __esModule: true, default: prisma },
    "@/lib/eventCity": eventCity, "@/lib/citySlug": slugs, "@/lib/eventQueries": eventQueries, "@/lib/organizerInsights": insights,
  });
  const service = load("lib/services/reveillonPage.ts", {
    "@/lib/prisma": { __esModule: true, default: prisma }, "@/lib/eventQueries": eventQueries, "@/lib/services/cityPages": cityServices, "@/lib/reveillon": reveillon,
  });
  const farNow = new Date(`${FAR}-12-16T15:00:00Z`);
  assert.deepEqual(ids(await service.getReveillonEvents("campinas-sp", farNow)), ["camp-2", "camp-1", "camp-arena"], "venue-prefixed Campinas address counts, São Paulo does not");
  const reveillonQuery = queries.find(query => query.where && query.where.dataInicio);
  assert.deepEqual(reveillonQuery.where.dataInicio, { gte: `${FAR}-12-29`, lte: `${Number(FAR) + 1}-01-02￿` });
  assert.ok(!reveillonQuery.where.id.in.includes("sp-1"), "only the city's event ids are read");
  assert.deepEqual(await service.getReveillonEvents("sao-paulo-sp", farNow), [], "only cities with a Réveillon page");
  assert.equal(await service.getReveillonPage("sao-paulo-sp"), null);
  assert.equal(await service.countReveillonEvents("sao-paulo-sp"), 0);
  const failing = load("lib/services/reveillonPage.ts", {
    "@/lib/prisma": { __esModule: true, default: { events: { findMany: async () => { throw new Error("db down"); } } } },
    "@/lib/eventQueries": eventQueries, "@/lib/services/cityPages": { cityUpcomingEventIds: async () => ["x"], requestDedupe: fn => fn }, "@/lib/reveillon": reveillon,
  });
  assert.equal(await failing.countReveillonEvents("campinas-sp"), 0, "sitemap and city strip never throw");
  await assert.rejects(failing.getReveillonPage("campinas-sp"), /db down/, "the page itself does not hide a database error as 'no party'");

  // Page: 404 for other slugs, same N in subtitle / metadata / share text, honest empty state.
  const NOT_FOUND = new Error("NEXT_NOT_FOUND");
  const pageFor = data => load("app/reveillon/[slug]/page.tsx", {
    "next/link": { __esModule: true, default: "a" }, "next/navigation": { notFound: () => { throw NOT_FOUND; } },
    "@/lib/services/reveillonPage": { getReveillonPage: async slug => (slug === "campinas-sp" ? data : null) },
    "@/lib/reveillon": reveillon, "@/lib/cityPageContent": load("lib/cityPageContent.ts", { "@/lib/citySlug": slugs }),
    "@/lib/shareText": load("lib/shareText.ts", { "@/lib/eventCity": eventCity }),
    "@/lib/publicUrl": { publicSiteUrl: () => new URL("https://example.invalid") },
    "@/components/MyComponents/TableEventsClient": { EventCards: "EventCards" }, "@/components/animations/FadeInView": { FadeInView: "div" },
    "@/components/MyComponents/share/ShareLinkButton": { ShareLinkButton: "ShareLinkButton" },
    "@/components/MyComponents/share/MarketingViewTracker": { MarketingViewTracker: "MarketingViewTracker" },
    "react/jsx-runtime": jsxRuntime,
  });
  const events = [row("camp-2", "WOLF RÉVEILLON", "2026-12-31"), row("camp-1", "Festa de Réveillon", "2026-12-31"), row("camp-arena", "REVEILLON ZIN", "2026-12-31")];
  const full = pageFor({ slug: "campinas-sp", cityName: "Campinas", count: 3, events });
  await assert.rejects(full.default({ params: Promise.resolve({ slug: "sao-paulo-sp" }) }), NOT_FOUND, "other slugs answer 404");
  const tree = await full.default({ params: Promise.resolve({ slug: "campinas-sp" }) });
  const year = reveillon.reveillonYear(new Date()) + 1;
  assert.match(texts(tree), new RegExp(`3 festas para a virada de ${year}`));
  assert.match(texts(tree), /Réveillon em Campinas/);
  const share = findAll(tree, node => node.type === "ShareLinkButton");
  assert.equal(share.length, 1);
  assert.equal(share[0].props.url, "https://example.invalid/reveillon/campinas-sp?ref=share");
  assert.equal(share[0].props.text, "Réveillon em Campinas: 3 festas no EventMap");
  assert.equal(share[0].props.metricKey, "reveillon_share");
  assert.equal(findAll(tree, node => node.type === "MarketingViewTracker")[0].props.metricKey, "reveillon_view");
  assert.equal(findAll(tree, node => node.type === "EventCards")[0].props.events, events, "same event card as the city page");
  assert.ok(findAll(tree, node => node.type === "a" && node.props.href === "/cidades/campinas-sp").length >= 1, "link to the city");
  const meta = await full.generateMetadata({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.deepEqual(meta.title, { absolute: `Réveillon ${year} em Campinas | EventMap` });
  assert.match(meta.description, /^3 festas de Réveillon em Campinas/);
  assert.equal(meta.alternates.canonical, "https://example.invalid/reveillon/campinas-sp");
  assert.equal(meta.twitter.card, "summary_large_image");
  assert.equal(meta.robots, undefined);
  assert.deepEqual((await full.generateMetadata({ params: Promise.resolve({ slug: "x-sp" }) })).robots, { index: false, follow: false });

  const empty = pageFor({ slug: "campinas-sp", cityName: "Campinas", count: 0, events: [] });
  const emptyTree = await empty.default({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.match(texts(emptyTree), /Ainda não há festas de Réveillon publicadas em Campinas/);
  assert.equal(findAll(emptyTree, node => node.type === "ShareLinkButton").length, 0, "no share button without parties");
  assert.equal(findAll(emptyTree, node => node.type === "MarketingViewTracker").length, 0, "views only count with parties");
  assert.equal(findAll(emptyTree, node => node.type === "EventCards").length, 0);
  assert.ok(findAll(emptyTree, node => node.type === "a" && node.props.href === "/cidades/campinas-sp").length >= 1);
  const emptyMeta = await empty.generateMetadata({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.equal(emptyMeta.robots.index, false, "noindex when empty");
  assert.ok(!/\b0 festas\b/.test(emptyMeta.description));

  // Sitemap: listed only while N >= 1.
  const sitemapFor = count => load("app/sitemap.ts", {
    "@/lib/prisma": { __esModule: true, default: { events: { findMany: async () => [] } } }, "@/lib/publicUrl": { publicSiteUrl: () => new URL("https://example.invalid") },
    "@/lib/services/cityPages": { listCityIndex: async () => [] }, "@/lib/cityPageContent": { cityPath: slug => "/cidades/" + slug },
    "@/lib/services/reveillonPage": { countReveillonEvents: async () => count }, "@/lib/reveillon": reveillon,
  });
  const urlsFor = async count => (await sitemapFor(count).default()).map(entry => entry.url);
  assert.ok((await urlsFor(3)).includes("https://example.invalid/reveillon/campinas-sp"));
  assert.ok(!(await urlsFor(0)).includes("https://example.invalid/reveillon/campinas-sp"), "out of the sitemap with no party");

  // City strip: same count, only when N >= 1, nothing else of the city page changes.
  const strip = load("components/MyComponents/city/CityPromoStrip.tsx", { "next/link": { __esModule: true, default: "a" }, "lucide-react": { ArrowRight: "svg" }, "react/jsx-runtime": jsxRuntime });
  assert.equal(strip.CityPromoStrip({ href: "/reveillon/campinas-sp", label: "Réveillon em Campinas", count: 0 }), null);
  const stripTree = strip.CityPromoStrip({ href: "/reveillon/campinas-sp", label: "Réveillon em Campinas", count: 3, unit: { one: "festa", other: "festas" } });
  assert.equal(stripTree.props.href, "/reveillon/campinas-sp");
  assert.match(texts(stripTree), /^Réveillon em Campinas3 festas$/, "no date tag unless one is passed");
  assert.match(texts(strip.CityPromoStrip({ href: "/x", label: "Réveillon em Campinas", count: 1, unit: { one: "festa", other: "festas" } })), /1\s+festa\b/);
  const cityPage = read("app/cidades/[slug]/page.tsx");
  assert.match(cityPage, /countReveillonEvents\(page\.slug\)/);
  assert.match(cityPage, /reveillonCount > 0 && isReveillonCitySlug\(page\.slug\) && <CityPromoStrip/);
  assert.match(cityPage, /unit=\{\{ one: "festa", other: "festas" \}\} tag=\{REVEILLON_DATE_TAG\} \/>/, "same card look as the home, same wording");

  // Share button: Web Share on phones, copy + "Link copiado" otherwise, selectable field when copying fails.
  const shareSource = read("components/MyComponents/share/ShareLinkButton.tsx");
  assert.match(shareSource, /navigator\.share\(/);
  assert.match(shareSource, /\(pointer: coarse\)/);
  assert.match(shareSource, /navigator\.clipboard\.writeText/);
  assert.match(shareSource, /Link copiado/);
  assert.match(shareSource, /readOnly/);
  assert.match(shareSource, /trackMarketing\(metricKey\)/);
  const shareText = load("lib/shareText.ts", { "@/lib/eventCity": eventCity });
  assert.equal(shareText.sharePageUrl("https://eventmap.test", "/reveillon/campinas-sp"), "https://eventmap.test/reveillon/campinas-sp?ref=share");
  assert.equal(shareText.shareUrl("https://eventmap.test", "abc 1"), "https://eventmap.test/eventos/abc%201?ref=share", "event links unchanged");

  // Counters: string keys in the existing table (no schema change), appended at the end, consent before any request.
  const marketing = load("lib/growth/marketing.ts");
  assert.deepEqual(marketing.MARKETING_METRIC_KEYS.slice(9, 11), ["reveillon_view", "reveillon_share"], "positions never move (throttle cookie names)");
  assert.equal(marketing.MARKETING_THROTTLE_MS.reveillon_view, 3_600_000);
  assert.match(read("prisma/schema.prisma"), /model MarketingMetric \{\s*day\s+String\s*key\s+String/, "key is a plain string column");
  let consent = false; const calls = [];
  global.fetch = async (...args) => { calls.push(args); return { ok: true }; };
  const track = load("lib/growth/trackMarketing.ts", { "@/lib/metricConsent": { hasMetricConsent: () => consent } });
  track.trackMarketing("reveillon_view");
  assert.equal(calls.length, 0, "no request without consent");
  consent = true; track.trackMarketing("reveillon_share");
  assert.equal(calls.length, 1); assert.equal(JSON.parse(calls[0][1].body).key, "reveillon_share");
  delete global.fetch;
  assert.match(read("lib/services/growthFunnel.ts"), /row\.key === "reveillon_view"/);
  assert.match(read("components/MyComponents/admin/GrowthPanel.tsx"), /Página do Réveillon/);

  // Share image: shared 1200x630 template, fallback without a number, same hour.
  const og = read("app/reveillon/[slug]/opengraph-image.tsx");
  assert.match(og, /listingOgImageResponse/); assert.match(og, /export const revalidate = 3600/);
  assert.match(og, /`Réveillon em \$\{cityName\} · EventMap`/);
  assert.match(read("lib/og/listingOgImage.tsx"), /width: 1200, height: 630/);
  assert.match(read("app/reveillon/[slug]/page.tsx"), /export const revalidate = 3600/);
  // Real render (Satori, bundled Noto Sans): 1200x630 PNG within 300 KB even with long accented titles; fallback too.
  const listingOg = load("lib/og/listingOgImage.tsx", { "next/og": require("next/og"), "react/jsx-runtime": require("react/jsx-runtime") });
  const longName = "Réveillon Ação & Emoção São João — Clube Semanal de Cultura Artística de Campinas";
  for (const data of [{ title: "Réveillon em Campinas", subtitle: "50 festas · virada de 2027", items: [1, 2, 3, 4].map(n => ({ name: longName + " " + n, when: "qui, 31 dez · 23h" })) }, null]) {
    const response = await listingOg.listingOgImageResponse(data, "Réveillon em Campinas · EventMap");
    const png = Buffer.from(await response.arrayBuffer());
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.ok(png.length <= 300 * 1024, `share image ${png.length} bytes is within 300 KB`);
  }

  // No invented urgency in any new or changed file of this feature.
  for (const file of ["lib/reveillon.ts", "lib/services/reveillonPage.ts", "app/reveillon/[slug]/page.tsx", "app/reveillon/[slug]/opengraph-image.tsx", "lib/og/listingOgImage.tsx", "components/MyComponents/share/ShareLinkButton.tsx", "components/MyComponents/city/CityPromoStrip.tsx"]) {
    assert.ok(!/últimos|esgot|corre[!,. ]|só hoje|contagem regressiva|countdown/i.test(read(file)), file + " has no urgency text");
  }
  console.log("PASS verify-reveillon: 9 spec cases, window edges, city rule, same N, 404, empty state, sitemap, strip, share and consent.");
})().catch(error => { console.error(error); process.exitCode = 1; });
