// Offline checks for "Fim de semana em {Cidade}" (/cidades/[slug]/fim-de-semana): the weekend window in São Paulo
// time whatever the server zone is (spec tests 1-12, fixed `now`), same set as the home filter, grouping and order,
// 404, empty state with noindex, same N everywhere, share link, consent-only counters and the share image.
// Services run against in-memory doubles; nothing touches a database or the network.
// The window cases run twice: in this process and again with TZ=UTC (the Vercel server zone).
const assert = require("node:assert/strict"), fs = require("node:fs"), ts = require("typescript"), { spawnSync } = require("node:child_process");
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
const texts = node => {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  if (Array.isArray(node)) return node.map(texts).join("");
  return texts(node.props?.children);
};
const CHILD = process.env.VERIFY_FDS_CHILD === "1";

const time = load("lib/eventTime.ts");
const insights = load("lib/organizerInsights.ts", { "@/lib/eventTime": time });
const discovery = load("lib/discoveryPeriod.ts");
const weekend = load("lib/weekendPage.ts", { "@/lib/discoveryPeriod": discovery, "@/lib/organizerInsights": insights });
const { saoPauloWallClock, weekendWindow, selectWeekendEvents, groupWeekendDays, weekendCopy, eventsLabel } = weekend;

const row = (id, nome, day, extra = {}) => ({
  id, nome, endereco: "Rua A, 10, Campinas, SP", dataInicio: day, dataFim: extra.dataFim ?? day, startTime: "20:00", endTime: "23:00",
  timezone: "America/Sao_Paulo", status: "PUBLISHED", updatedAt: new Date("2026-12-01T10:00:00Z"),
  user: { id: "promoter-1", name: "Casa", role: "PROMOTER" }, userId: "promoter-1", ...extra,
});
const ids = list => list.map(event => event.id);
// Fixed instants (UTC) for the spec's São Paulo times (UTC-3, no daylight saving since 2019).
const WED = new Date("2026-12-16T15:00:00Z");          // Wed 16/12 12:00
const SAT = new Date("2026-12-19T18:00:00Z");          // Sat 19/12 15:00
const SUN_NIGHT = new Date("2026-12-21T02:00:00Z");    // Sun 20/12 23:00 (Monday 02:00 in UTC)
const MON = new Date("2026-12-21T03:01:00Z");          // Mon 21/12 00:01
const labelAt = now => weekendWindow(saoPauloWallClock(now)).label;

(async () => {
  // 1-4. Which weekend: Mon-Fri → next; Sat/Sun → current; Monday 00:00 → next. Sunday 23h proves the zone helper.
  assert.equal(labelAt(WED), "19 e 20/12", "1. Wednesday");
  assert.equal(labelAt(SAT), "19 e 20/12", "2. Saturday afternoon");
  assert.equal(labelAt(SUN_NIGHT), "19 e 20/12", "3. Sunday 23h in Brasília is still this weekend");
  assert.equal(labelAt(MON), "26 e 27/12", "4. Monday 00:01 moves to the next weekend");
  assert.equal(labelAt(new Date("2026-12-21T02:59:00Z")), "19 e 20/12", "Sunday 23:59 still this weekend");
  const wall = saoPauloWallClock(SUN_NIGHT);
  assert.deepEqual([wall.getFullYear(), wall.getMonth(), wall.getDate(), wall.getDay(), wall.getHours()], [2026, 11, 20, 0, 23], "local fields are the São Paulo clock");
  if (process.env.TZ === "UTC") {
    // Without the helper the UTC server would already show the next weekend on Sunday night (the bug it prevents).
    assert.equal(weekendWindow(SUN_NIGHT).label, "26 e 27/12");
  }

  // 5. Ended event (the source keeps only what is not over): out. 6. Friday 18h to Saturday 01h: in, under "Sábado".
  const saturdayEvents = [
    row("ended", "Feira da manhã", "2026-12-19", { startTime: "10:00", endTime: "12:00" }),
    row("later", "Show da noite", "2026-12-19", { startTime: "20:00" }),
  ];
  assert.deepEqual(ids(selectWeekendEvents(saturdayEvents, SAT)), ["later"], "5. ended event left out");
  const friday = row("friday", "Festa de sexta", "2026-12-18", { startTime: "18:00", dataFim: "2026-12-19", endTime: "01:00" });
  const fridayOnly = row("friday-only", "Happy hour de sexta", "2026-12-18", { startTime: "18:00", endTime: "23:00" });
  const sunday = row("sun", "Samba de domingo", "2026-12-20", { startTime: "16:00" });
  const monday = row("mon", "Show de segunda", "2026-12-21");
  const picked = selectWeekendEvents([sunday, monday, fridayOnly, friday], WED);
  assert.deepEqual(ids(picked), ["friday", "sun"], "6. Friday night into Saturday is in; Friday only and Monday are out");
  const days = groupWeekendDays(picked, weekendWindow(saoPauloWallClock(WED)));
  assert.deepEqual(days.map(day => [day.title, ids(day.events)]), [["Sábado, 19/12", ["friday"]], ["Domingo, 20/12", ["sun"]]]);
  assert.deepEqual(groupWeekendDays([sunday], weekendWindow(saoPauloWallClock(WED))).map(day => day.id), ["domingo"], "empty section is left out");
  // Order: start ascending, then title A-Z.
  const order = selectWeekendEvents([
    row("b", "Bloco", "2026-12-19", { startTime: "21:00" }), row("a", "Arraial", "2026-12-19", { startTime: "21:00" }), row("c", "Cedo", "2026-12-19", { startTime: "09:00" }),
  ], WED);
  assert.deepEqual(ids(order), ["c", "a", "b"]);
  // 8 (rule side). Cancelled or draft: out even if the source still had it.
  assert.deepEqual(selectWeekendEvents([row("x", "Cancelado", "2026-12-19", { status: "CANCELLED" }), row("y", "Rascunho", "2026-12-19", { status: "DRAFT" })], WED), []);

  // 9. Same set as the home filter: the city's (upcoming) events filtered by matchesPeriod with the São Paulo clock.
  const pool = [friday, fridayOnly, sunday, monday, ...saturdayEvents,
    row("next-sat", "Próximo sábado", "2026-12-26"), row("next-sun", "Próximo domingo", "2026-12-27", { startTime: "10:00" }),
    row("multi", "Festival de 3 dias", "2026-12-17", { dataFim: "2026-12-20" }), row("late-sun", "Fim de domingo", "2026-12-20", { startTime: "22:30", endTime: "23:59" })];
  for (const now of [WED, SAT, SUN_NIGHT, MON]) {
    const upcoming = pool.filter(event => insights.isUpcomingEvent(event, now));
    const home = upcoming.filter(event => discovery.matchesPeriod(event, "fim-de-semana", saoPauloWallClock(now)));
    assert.deepEqual(ids(selectWeekendEvents(upcoming, now)).sort(), ids(home).sort(), "9. same set as the home at " + now.toISOString());
  }
  assert.deepEqual(ids(selectWeekendEvents(pool, MON)).sort(), ["next-sat", "next-sun"]);

  // 10. Month and year change.
  assert.equal(labelAt(new Date("2026-10-28T15:00:00Z")), "31/10 e 01/11", "10. month change");
  assert.equal(labelAt(new Date("2026-12-30T15:00:00Z")), "02/01 e 03/01", "10. year change");
  // The Saturday matchesPeriod uses is the one in the title (00:00 Saturday in, Friday-only and Monday out).
  for (const now of [WED, SAT, SUN_NIGHT, MON, new Date("2026-10-28T15:00:00Z"), new Date("2026-12-30T15:00:00Z")]) {
    const clock = saoPauloWallClock(now), { saturday, sunday: sun } = weekendWindow(clock);
    const key = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const shift = (date, days) => { const copy = new Date(date); copy.setDate(copy.getDate() + days); return copy; };
    assert.equal(discovery.matchesPeriod({ dataInicio: key(saturday) }, "fim-de-semana", clock), true);
    assert.equal(discovery.matchesPeriod({ dataInicio: key(sun) }, "fim-de-semana", clock), true);
    assert.equal(discovery.matchesPeriod({ dataInicio: key(shift(saturday, -1)) }, "fim-de-semana", clock), false);
    assert.equal(discovery.matchesPeriod({ dataInicio: key(shift(sun, 1)) }, "fim-de-semana", clock), false);
  }

  // 11. Singular and plural, same N in every text.
  assert.equal(eventsLabel(1), "1 evento"); assert.equal(eventsLabel(2), "2 eventos");
  const copy = weekendCopy("Campinas", "19 e 20/12", 2);
  assert.equal(copy.heading, "Fim de semana em Campinas · 19 e 20/12");
  assert.equal(copy.metaTitle, "Fim de semana em Campinas · 19 e 20/12 | EventMap");
  assert.equal(copy.shareText, "Fim de semana em Campinas (19 e 20/12): 2 eventos no EventMap");
  assert.equal(copy.imageLine, "19 e 20/12 · 2 eventos");
  assert.match(copy.description, /^2 eventos em Campinas no fim de semana de 19 e 20\/12/);
  assert.equal(weekendCopy("Campinas", "19 e 20/12", 1).subtitle, "1 evento");
  const none = weekendCopy("Campinas", "19 e 20/12", 0);
  assert.ok(![none.description, none.imageLine, none.empty, none.heading].some(text => /\b0 eventos?\b/.test(text)), "no zero in the texts shown when empty");

  if (CHILD) { console.log("child ok"); return; }

  // 7 + 8 through the real city source: other city and unpublished rows never reach the weekend page.
  // Far-future dates so the city page's "upcoming" rule (real clock) keeps them; 16/12/2099 is also a Wednesday.
  const FAR_WED = new Date("2099-12-16T15:00:00Z");
  const fixtures = [
    row("camp-sat", "Festa de sábado", "2099-12-19", { startTime: "22:00" }),
    row("camp-sun", "Samba de domingo", "2099-12-20", { startTime: "16:00" }),
    row("camp-tue", "Show de terça", "2099-12-22"),
    row("camp-draft", "Rascunho", "2099-12-19", { status: "DRAFT" }),
    row("camp-cancel", "Cancelado", "2099-12-20", { status: "CANCELLED" }),
    row("sp-sat", "Show em São Paulo", "2099-12-19", { endereco: "Av. Paulista, 1000, São Paulo, SP" }),
    row("sp-2", "SP 2", "2099-12-21", { endereco: "Rua X, 1, São Paulo, SP" }), row("sp-3", "SP 3", "2099-12-22", { endereco: "Rua Y, 2, São Paulo, SP" }),
  ];
  const prisma = { events: { async findMany(query) {
    if (query.where && query.where.id) return fixtures.filter(event => query.where.id.in.includes(event.id) && event.status === query.where.status);
    return fixtures.filter(event => event.status === query.where.status);
  } } };
  const eventCity = load("lib/eventCity.ts"), slugs = load("lib/citySlug.ts");
  const eventQueries = { publicEventSelect: { id: true }, toPublicEvent: event => ({ ...event, validate: true }) };
  const cityServices = load("lib/services/cityPages.ts", {
    react: {}, "next/cache": { unstable_cache: fn => fn }, "@/lib/prisma": { __esModule: true, default: prisma },
    "@/lib/eventCity": eventCity, "@/lib/citySlug": slugs, "@/lib/eventQueries": eventQueries, "@/lib/organizerInsights": insights,
  });
  const service = load("lib/services/weekendPage.ts", { "@/lib/citySlug": slugs, "@/lib/services/cityPages": cityServices, "@/lib/weekendPage": weekend });
  const campinas = await service.getWeekendPage("campinas-sp", FAR_WED);
  assert.equal(campinas.name, "Campinas, SP"); assert.equal(campinas.short, "Campinas");
  assert.deepEqual(ids(campinas.events), ["camp-sat", "camp-sun"], "7 + 8. other city, draft and cancelled are out");
  assert.equal(campinas.count, 2);
  assert.deepEqual(campinas.byDay.map(day => day.title), ["Sábado, 19/12", "Domingo, 20/12"]);
  assert.equal(await service.getWeekendPage("sorocaba-sp", FAR_WED), null, "no city page → null (404)");

  // Page: 404 for cities without a page, same N everywhere, share link, counters, footer links; 12. empty → noindex.
  const NOT_FOUND = new Error("NEXT_NOT_FOUND");
  const content = load("lib/cityPageContent.ts", { "@/lib/citySlug": slugs });
  const shareText = load("lib/shareText.ts", { "@/lib/eventCity": eventCity });
  const pageFor = (data, base = () => new URL("https://example.invalid")) => load("app/cidades/[slug]/fim-de-semana/page.tsx", {
    "next/link": { __esModule: true, default: "a" }, "next/navigation": { notFound: () => { throw NOT_FOUND; } },
    "@/lib/services/weekendPage": { getWeekendPage: async slug => (slug === "campinas-sp" ? data : null) },
    "@/lib/weekendPage": weekend, "@/lib/cityPageContent": content, "@/lib/shareText": shareText, "@/lib/publicUrl": { publicSiteUrl: base },
    "@/components/MyComponents/TableEventsClient": { EventCards: "EventCards" }, "@/components/animations/FadeInView": { FadeInView: "div" },
    "@/components/MyComponents/share/ShareLinkButton": { ShareLinkButton: "ShareLinkButton" },
    "@/components/MyComponents/share/MarketingViewTracker": { MarketingViewTracker: "MarketingViewTracker" },
    "react/jsx-runtime": jsxRuntime,
  });
  const full = pageFor(campinas);
  await assert.rejects(full.default({ params: Promise.resolve({ slug: "sorocaba-sp" }) }), NOT_FOUND, "city without a page answers 404");
  const tree = await full.default({ params: Promise.resolve({ slug: "campinas-sp" }) });
  const visible = texts(tree);
  assert.equal(texts(findAll(tree, node => node.type === "h1")[0]).replace(/ /g, " ").replace(/\s+/g, " ").trim(), "Fim de semana em Campinas · 19 e 20/12");
  assert.match(texts(findAll(tree, node => node.type === "h1")[0]), /Campinas ·/, "the dot never starts a line");
  assert.match(visible, /2 eventos/);
  assert.deepEqual(findAll(tree, node => node.type === "h2").map(texts), ["Sábado, 19/12 · 1 evento", "Domingo, 20/12 · 1 evento"]);
  assert.deepEqual(findAll(tree, node => node.type === "EventCards").map(node => ids(node.props.events)), [["camp-sat"], ["camp-sun"]], "same event card as the city page");
  const share = findAll(tree, node => node.type === "ShareLinkButton");
  assert.equal(share.length, 1);
  assert.equal(share[0].props.url, "https://example.invalid/cidades/campinas-sp/fim-de-semana?ref=share");
  assert.equal(share[0].props.text, "Fim de semana em Campinas (19 e 20/12): 2 eventos no EventMap");
  assert.equal(share[0].props.metricKey, "weekend_share");
  assert.equal(findAll(tree, node => node.type === "MarketingViewTracker")[0].props.metricKey, "weekend_view");
  const hrefs = findAll(tree, node => node.type === "a").map(node => node.props.href);
  assert.ok(hrefs.includes("/cidades/campinas-sp"), "link to all events of the city");
  assert.ok(hrefs.includes("/?q=Campinas&periodo=fim-de-semana#home-discovery"), "link to the home with the filter");
  assert.match(visible, /Ver todos os eventos de Campinas/); assert.match(visible, /Abrir na busca com filtros/);
  const meta = await full.generateMetadata({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.deepEqual(meta.title, { absolute: "Fim de semana em Campinas · 19 e 20/12 | EventMap" });
  assert.match(meta.description, /^2 eventos em Campinas/);
  assert.equal(meta.alternates.canonical, "https://example.invalid/cidades/campinas-sp/fim-de-semana");
  assert.equal(meta.twitter.card, "summary_large_image");
  assert.equal(meta.openGraph.url, "https://example.invalid/cidades/campinas-sp/fim-de-semana");
  assert.equal(meta.robots, undefined);
  assert.deepEqual((await full.generateMetadata({ params: Promise.resolve({ slug: "x-sp" }) })).robots, { index: false, follow: false });

  const emptyData = { ...campinas, count: 0, events: [], byDay: [] };
  const empty = pageFor(emptyData);
  const emptyTree = await empty.default({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.match(texts(emptyTree), /Nenhum evento publicado para este fim de semana em Campinas/);
  assert.equal(findAll(emptyTree, node => node.type === "ShareLinkButton").length, 0, "no share button when empty");
  assert.equal(findAll(emptyTree, node => node.type === "MarketingViewTracker").length, 0, "views only count with events");
  assert.equal(findAll(emptyTree, node => node.type === "EventCards").length, 0);
  assert.ok(findAll(emptyTree, node => node.type === "a" && node.props.href === "/cidades/campinas-sp").length >= 1);
  const emptyMeta = await empty.generateMetadata({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.equal(emptyMeta.robots.index, false, "12. noindex when empty");
  assert.ok(!/\b0 eventos?\b/.test(emptyMeta.description));
  const source = read("app/cidades/[slug]/fim-de-semana/page.tsx");
  assert.match(source, /export const revalidate = 3600/);
  assert.match(source, /getWeekendPage\(slug, new Date\(\)\)/, "the weekend is computed per request, never frozen");

  // Share image: 404, fallback (title + brand, never a 500), real 1200x630 render within 300 KB with accents.
  const ogCalls = [];
  const route = lookup => load("app/cidades/[slug]/fim-de-semana/opengraph-image.tsx", {
    "next/navigation": { notFound: () => { throw NOT_FOUND; } },
    "@/lib/og/listingOgImage": { listingOgImageResponse: async (data, fallback) => { ogCalls.push({ data, fallback }); return { data, fallback }; } },
    "@/lib/services/weekendPage": { getWeekendPage: lookup }, "@/lib/citySlug": slugs,
    "@/lib/cityOgContent": load("lib/cityOgContent.ts", { "@/lib/shareText": shareText }), "@/lib/weekendPage": weekend, "@/lib/shareText": shareText,
  });
  const og = route(async slug => (slug === "campinas-sp" ? campinas : null));
  assert.equal(og.size.width, 1200); assert.equal(og.size.height, 630); assert.equal(og.contentType, "image/png"); assert.equal(og.revalidate, 3600);
  const ogData = (await og.default({ params: { slug: "campinas-sp" } })).data;
  assert.equal(ogData.title, "Fim de semana em Campinas");
  assert.equal(ogData.subtitle, "19 e 20/12 · 2 eventos");
  assert.deepEqual(ogData.items.map(item => item.when), ["sáb, 19 dez · 22h", "dom, 20 dez · 16h"]);
  await assert.rejects(og.default({ params: { slug: "sorocaba-sp" } }), NOT_FOUND);
  await assert.rejects(og.default({ params: { slug: "../etc" } }), NOT_FOUND);
  const down = await route(async () => { throw new Error("db down"); }).default({ params: { slug: "sao-jose-dos-campos-sp" } });
  assert.equal(down.data, null); assert.equal(down.fallback, "Fim de semana em Sao Jose dos Campos");
  const listingOg = load("lib/og/listingOgImage.tsx", { "next/og": require("next/og"), "react/jsx-runtime": require("react/jsx-runtime") });
  const longName = "Festival de Música Ação & Emoção São João — Clube Semanal de Cultura Artística de Jundiaí";
  for (const data of [{ title: "Fim de semana em São José dos Campos", subtitle: "19 e 20/12 · 60 eventos", items: [1, 2, 3].map(n => ({ name: `${longName} ${n}`, when: "sáb, 19 dez · 22h" })) }, null]) {
    const image = await listingOg.listingOgImageResponse(data, "Fim de semana em Campinas");
    const png = Buffer.from(await image.arrayBuffer());
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.ok(png.length <= 300 * 1024, `share image ${png.length} bytes is within 300 KB`);
  }

  // City page: only the chip's target changes; no new strip.
  assert.equal(content.cityWeekendPath("campinas-sp"), "/cidades/campinas-sp/fim-de-semana");
  const cityPage = read("app/cidades/[slug]/page.tsx");
  assert.match(cityPage, /\{ label: "Este fim de semana", href: cityWeekendPath\(page\.slug\), icon: Sparkles \}/);
  assert.equal((cityPage.match(/<CityPromoStrip/g) || []).length, 1, "only the Réveillon strip");

  // Counters: string keys in the existing table (no schema change), appended at the end, consent before any request.
  const marketing = load("lib/growth/marketing.ts");
  assert.deepEqual(marketing.MARKETING_METRIC_KEYS.slice(11, 13), ["weekend_view", "weekend_share"], "appended after the Réveillon keys; later keys go after them");
  assert.equal(marketing.MARKETING_THROTTLE_MS.weekend_view, 3_600_000);
  assert.equal(marketing.MARKETING_THROTTLE_MS.weekend_share, 60_000);
  assert.match(read("prisma/schema.prisma"), /model MarketingMetric \{\s*day\s+String\s*key\s+String/, "key is a plain string column");
  let consent = false; const calls = [];
  global.fetch = async (...args) => { calls.push(args); return { ok: true }; };
  const track = load("lib/growth/trackMarketing.ts", { "@/lib/metricConsent": { hasMetricConsent: () => consent } });
  track.trackMarketing("weekend_view");
  assert.equal(calls.length, 0, "no request without consent");
  consent = true; track.trackMarketing("weekend_share");
  assert.equal(calls.length, 1); assert.equal(JSON.parse(calls[0][1].body).key, "weekend_share");
  delete global.fetch;
  assert.match(read("lib/services/growthFunnel.ts"), /row\.key === "weekend_view"\) campaigns\.weekendViews/);
  assert.match(read("components/MyComponents/admin/GrowthPanel.tsx"), /Página do fim de semana/);

  // Not touched: the home's rule and the weekly e-mail. No invented urgency.
  assert.ok(!/weekendPage|fim-de-semana\/page/.test(read("lib/services/weekendDigest.ts")));
  for (const file of ["lib/weekendPage.ts", "lib/services/weekendPage.ts", "app/cidades/[slug]/fim-de-semana/page.tsx", "app/cidades/[slug]/fim-de-semana/opengraph-image.tsx"]) {
    assert.ok(!/últimos|últimas|esgot|corre[!,. ]|só hoje|contagem regressiva|countdown/i.test(read(file)), file + " has no urgency text");
  }

  // Same window cases with the server in UTC (Vercel).
  const utc = spawnSync(process.execPath, [__filename], { env: { ...process.env, TZ: "UTC", VERIFY_FDS_CHILD: "1" }, encoding: "utf8" });
  assert.equal(utc.status, 0, "window cases also pass with TZ=UTC:\n" + utc.stdout + utc.stderr);
  console.log("PASS verify-fim-de-semana: 12 spec cases (also with TZ=UTC), same set as the home, 404, empty noindex, share, counters, image.");
})().catch(error => { console.error(error); process.exitCode = 1; });
