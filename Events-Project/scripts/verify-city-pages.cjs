// Offline checks for the "Eventos em {Cidade}" pages: slug, city grouping, 404 below the minimum,
// only upcoming published events, metadata with the real count, JSON-LD, sitemap and internal links.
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

const FUTURE = "2099-03-0", PAST = "2000-01-01";
const promoter = { id: "promoter-1", name: "Casa de Shows", role: "PROMOTER" };
const basic = { id: "basic-1", name: "Pessoa Comum", role: "BASIC" };
// The admin account holds imported events ("Curadoria EventMap"): never listed as an organizer.
const admin = { id: "admin-1", name: "Adminn", role: "ADMIN" };
const row = (id, endereco, day, extra = {}) => ({
  id, nome: `Evento ${id}`, endereco, dataInicio: day, dataFim: day, startTime: "20:00", endTime: "23:00", timezone: "America/Sao_Paulo",
  status: "PUBLISHED", updatedAt: new Date("2026-12-01T10:00:00Z"), user: promoter, userId: promoter.id, ...extra,
});
const fixtures = [
  // Campinas: 3 upcoming published (one through a venue-prefixed address), plus one past and one pending that must not count.
  row("camp-3", "Rua A, 10 - Centro, Campinas - SP, 13000-000, Brasil", FUTURE + "3"),
  row("camp-1", "Rua B, 20, Campinas, SP", FUTURE + "1", { user: basic, userId: basic.id, updatedAt: new Date("2026-12-05T08:00:00Z") }),
  row("camp-2", "Av. C, Arena Campinas - SP", FUTURE + "2", { user: admin, userId: admin.id }),
  row("camp-past", "Rua D, 1, Campinas, SP", PAST),
  row("camp-pending", "Rua E, 2, Campinas, SP", FUTURE + "4", { status: "PENDING" }),
  // São José dos Campos: accents vary between addresses, one page per slug.
  row("sjc-1", "Rua F, 1, São José dos Campos, SP", FUTURE + "1"),
  row("sjc-2", "Rua G, 2 - Centro, São José dos Campos - SP, 12200-000, Brasil", FUTURE + "2"),
  row("sjc-3", "Rua H, 3, Sao Jose dos Campos, SP", FUTURE + "3"),
  // Sorocaba: only 2 upcoming events, so no page.
  row("soro-1", "Rua I, 1, Sorocaba, SP", FUTURE + "1"),
  row("soro-2", "Rua J, 2, Sorocaba, SP", FUTURE + "2"),
];
const queries = [];
const prisma = { events: { async findMany(query) {
  queries.push(query);
  if (query.where && query.where.id) {
    // Page query: rows by id, published only (as the database would filter).
    return fixtures.filter(event => query.where.id.in.includes(event.id) && event.status === query.where.status);
  }
  if (query.select && query.select.endereco) {
    // Index query: one query for every city. Returns everything so the in-memory checks are exercised too.
    assert.equal(query.where.status, "PUBLISHED");
    assert.match(query.where.dataFim.gte, /^\d{4}-\d{2}-\d{2}$/);
    return fixtures;
  }
  // Sitemap query.
  return fixtures.filter(event => event.status === "PUBLISHED").map(event => ({ id: event.id, userId: event.userId, user: { role: event.user.role } }));
} } };

(async () => {
  const time = load("lib/eventTime.ts");
  const insights = load("lib/organizerInsights.ts", { "@/lib/eventTime": time });
  const eventCity = load("lib/eventCity.ts");
  const slugs = load("lib/citySlug.ts");
  const content = load("lib/cityPageContent.ts", { "@/lib/citySlug": slugs });
  const eventQueries = { publicEventSelect: { id: true }, toPublicEvent: event => ({ ...event, validate: true }) };
  const services = load("lib/services/cityPages.ts", {
    react: {}, "next/cache": { unstable_cache: fn => fn }, "@/lib/prisma": { __esModule: true, default: prisma },
    "@/lib/eventCity": eventCity, "@/lib/citySlug": slugs, "@/lib/eventQueries": eventQueries, "@/lib/organizerInsights": insights,
  });

  // Slug
  assert.equal(slugs.citySlug("São José dos Campos, SP"), "sao-jose-dos-campos-sp");
  assert.equal(slugs.citySlug("Campinas, SP"), "campinas-sp");
  assert.equal(slugs.citySlug("Santa Bárbara d'Oeste, SP"), "santa-barbara-d-oeste-sp");
  assert.equal(slugs.cityFromSlug("campinas-sp", ["Sorocaba, SP", "Campinas, SP"]), "Campinas, SP");
  assert.equal(slugs.cityFromSlug("campinas-rj", ["Campinas, SP"]), null, "the UF is part of the slug");
  for (const bad of ["../etc", "Campinas-SP", "campinas", "campinas-sp-", ""]) assert.equal(slugs.isCitySlug(bad), false, bad);

  // Index: only cities with 3+ upcoming published events, most events first.
  const index = await services.listCityIndex();
  assert.deepEqual(index.map(city => [city.slug, city.count]), [["campinas-sp", 3], ["sao-jose-dos-campos-sp", 3]]);
  assert.equal(index[0].name, "Campinas, SP");
  assert.equal(index[1].name, "São José dos Campos, SP", "the most frequent spelling names the page");
  assert.equal(index[0].lastModified, "2026-12-05T08:00:00.000Z", "lastModified is the latest updatedAt of the city");
  assert.ok(!index.some(city => city.slug === "sorocaba-sp"), "a city with 2 events has no page");
  assert.equal(services.CITY_PAGE_MIN_EVENTS, 3);
  const indexQueries = queries.filter(query => query.select && query.select.endereco).length;
  assert.equal(indexQueries, 1, "one query for every city, never one per city");

  // City page: upcoming published events of the city only, by date; organizers only PROMOTER (the admin's import counts as an event, not as an organizer).
  const page = await services.getCityPage("campinas-sp");
  assert.ok(page);
  assert.deepEqual(page.events.map(event => event.id), ["camp-1", "camp-2", "camp-3"]);
  assert.equal(page.count, 3);
  assert.deepEqual(page.organizers, [{ id: promoter.id, name: promoter.name }]);
  for (const slug of ["sorocaba-sp", "nao-existe-sp", "../campinas-sp"]) assert.equal(await services.getCityPage(slug), null, slug);
  // The index may be up to an hour old: an event unpublished since then drops and the city goes under the minimum.
  fixtures.find(event => event.id === "sjc-3").status = "CANCELLED";
  assert.equal(await services.getCityPage("sao-jose-dos-campos-sp"), null, "rows are re-checked when the page is read");
  fixtures.find(event => event.id === "sjc-3").status = "PUBLISHED";

  // Links from the event page and the footer.
  assert.equal((await services.cityPageForAddress("Rua Z, 9, Campinas, SP")).slug, "campinas-sp");
  assert.equal(await services.cityPageForAddress("Rua Z, 9, Sorocaba, SP"), null);
  assert.equal(await services.cityPageForAddress(null), null);
  const footerBefore = queries.length;
  const top = await services.listTopCities(8);
  assert.deepEqual(top.map(city => Object.keys(city).sort()), [["name", "slug"], ["name", "slug"]], "footer gets only names and slugs");
  const afterFirst = queries.length;
  assert.ok(afterFirst > footerBefore, "first (cold) footer read loads the list once");
  for (let i = 0; i < 5; i += 1) assert.equal((await services.listTopCities(8)).length, 2);
  assert.equal(queries.length, afterFirst, "warm footer: no database read per render");
  assert.equal((await services.listTopCities(1)).length, 1);

  // Text, chips and JSON-LD
  assert.equal(content.cityTitle("Campinas, SP"), "Eventos em Campinas, SP | EventMap");
  assert.equal(content.cityDescription({ name: "Campinas, SP", count: 3 }), "3 eventos futuros em Campinas, SP: shows, festas, cursos e mais. Veja datas, locais e ingressos.");
  assert.equal(content.homeFilterHref("Campinas, SP", { periodo: "hoje" }), "/?q=Campinas&periodo=hoje#home-discovery");
  assert.equal(content.homeFilterHref("São José dos Campos, SP", { periodo: "fim-de-semana" }), "/?q=S%C3%A3o+Jos%C3%A9+dos+Campos&periodo=fim-de-semana#home-discovery");
  assert.equal(content.homeFilterHref("Campinas, SP", { gratis: true }), "/?q=Campinas&gratis=1#home-discovery");
  const home = read("components/MyComponents/home/HomeDiscoveryClient.tsx");
  for (const param of ["q", "periodo", "gratis"]) assert.ok(home.includes(`query.get("${param}")`), `the home reads ${param}`);
  const list = content.cityItemList({ name: "Campinas, SP", events: page.events }, new URL("https://example.invalid"));
  assert.equal(list["@type"], "ItemList");
  assert.deepEqual(list.itemListElement.map(item => [item.position, item.url]), [[1, "https://example.invalid/eventos/camp-1"], [2, "https://example.invalid/eventos/camp-2"], [3, "https://example.invalid/eventos/camp-3"]]);
  assert.ok(!content.jsonLd({ name: "</script><script>alert(1)</script>" }).includes("<"), "JSON-LD escapes <");

  // Page module: 404 below the minimum, metadata with the real count, no Google Maps.
  const NOT_FOUND = new Error("NEXT_NOT_FOUND");
  const reveillon = load("lib/reveillon.ts", { "@/lib/eventTime": time, "@/lib/organizerInsights": insights });
  const reveillonService = load("lib/services/reveillonPage.ts", { "@/lib/prisma": { __esModule: true, default: prisma }, "@/lib/eventQueries": eventQueries, "@/lib/services/cityPages": services, "@/lib/reveillon": reveillon });
  const pageDeps = {
    "next/link": { __esModule: true, default: "a" }, "next/navigation": { notFound: () => { throw NOT_FOUND; } },
    "lucide-react": { CalendarDays: "svg", Gift: "svg", Sparkles: "svg", UserRound: "svg" },
    "@/lib/services/cityPages": services, "@/lib/citySlug": slugs, "@/lib/cityPageContent": content,
    "@/components/MyComponents/TableEventsClient": { EventCards: "div" }, "@/components/animations/FadeInView": { FadeInView: "div" },
    "@/lib/publicUrl": { publicSiteUrl: () => new URL("https://example.invalid") }, "react/jsx-runtime": { jsx: () => null, jsxs: () => null },
    "@/components/MyComponents/city/CityPromoStrip": { CityPromoStrip: "a" }, "@/lib/services/reveillonPage": reveillonService, "@/lib/reveillon": reveillon,
  };
  const cityPage = load("app/cidades/[slug]/page.tsx", pageDeps);
  await assert.rejects(cityPage.default({ params: Promise.resolve({ slug: "sorocaba-sp" }) }), NOT_FOUND, "2 events answer 404");
  await assert.rejects(cityPage.default({ params: Promise.resolve({ slug: "nao-existe-sp" }) }), NOT_FOUND);
  await cityPage.default({ params: Promise.resolve({ slug: "campinas-sp" }) });
  const metadata = await cityPage.generateMetadata({ params: Promise.resolve({ slug: "campinas-sp" }) });
  assert.deepEqual(metadata.title, { absolute: "Eventos em Campinas, SP | EventMap" });
  assert.match(metadata.description, /^3 eventos futuros em Campinas, SP:/);
  assert.equal(metadata.alternates.canonical, "https://example.invalid/cidades/campinas-sp");
  const missing = await cityPage.generateMetadata({ params: Promise.resolve({ slug: "sorocaba-sp" }) });
  assert.deepEqual(missing.robots, { index: false, follow: false });
  const source = read("app/cidades/[slug]/page.tsx");
  assert.ok(!/GoogleMap|@\/components\/MyComponents\/Map|maps\.googleapis/.test(source), "no Google Maps on city pages");
  assert.match(source, /export const revalidate = 3600/);
  assert.match(read("app/cidades/page.tsx"), /Eventos por cidade/);
  assert.ok(!/prioritizeFeatured|withFeatured|listFeaturedEventIds|listPublicCatalog/.test(read("lib/services/cityPages.ts")), "paid highlights never change the city order");

  // Sitemap lists the index and every city page with lastModified.
  const sitemap = load("app/sitemap.ts", { "@/lib/prisma": { __esModule: true, default: prisma }, "@/lib/publicUrl": { publicSiteUrl: () => new URL("https://example.invalid") }, "@/lib/services/cityPages": services, "@/lib/cityPageContent": content, "@/lib/services/reveillonPage": reveillonService, "@/lib/reveillon": reveillon });
  const entries = await sitemap.default();
  const urls = entries.map(entry => entry.url);
  assert.ok(urls.includes("https://example.invalid/cidades"));
  for (const city of index) {
    const entry = entries.find(item => item.url === `https://example.invalid/cidades/${city.slug}`);
    assert.ok(entry, city.slug); assert.equal(entry.lastModified, city.lastModified);
  }
  assert.ok(!urls.includes("https://example.invalid/cidades/sorocaba-sp"));
  // Organizer pages: promoters only; the admin account (imports) and basic accounts get no public organizer link.
  assert.ok(urls.includes(`https://example.invalid/promotores/${promoter.id}`));
  assert.ok(!urls.includes(`https://example.invalid/promotores/${admin.id}`), "admin is not listed as an organizer");
  assert.ok(!urls.includes(`https://example.invalid/promotores/${basic.id}`));

  // Internal links: event page near the address and footer (up to 8 cities + "Ver todas").
  const eventPage = read("app/eventos/[id]/page.tsx");
  assert.match(eventPage, /cityPageForAddress\(event\.endereco\)/);
  assert.match(eventPage, /Mais eventos em \{cityShortName\(cityPage\.name\)\} →/);
  const footer = read("components/MyComponents/SiteFooter.tsx");
  assert.match(footer, /FOOTER_CITY_LIMIT = 8/); assert.match(footer, /href="\/cidades"/); assert.match(footer, /Ver todas/);
  assert.match(read("app/layout.tsx"), /listTopCities\(FOOTER_CITY_LIMIT\)/);
  const cityService = read("lib/services/cityPages.ts");
  assert.match(cityService, /unstable_cache\([\s\S]*?\["city-pages-footer-v1"\],\s*\{ revalidate: CITY_INDEX_REVALIDATE_SECONDS \}/, "footer list in its own hour-long cache entry");
  assert.match(cityService, /timeoutMs = 400/, "a cold start holds the layout for at most 400 ms");

  console.log("PASS city pages: slug, 3-event minimum and 404, upcoming published only, real-count metadata, ItemList, sitemap and links.");
})().catch(error => { console.error(error); process.exitCode = 1; });
