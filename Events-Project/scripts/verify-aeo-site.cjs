// Offline checks for the AI-readable site (spec 5): server-rendered agenda, home JSON-LD, canonicals,
// real sitemap dates and /llms.txt. No database, no HTTP server: real sources transpiled with mocked imports.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
function load(file, dependencies = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  new Function("require", "module", "exports", output)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name.startsWith("@/") || name.startsWith(".")) throw new Error("Unmocked project import in " + file + ": " + name);
    return require(name);
  }, module, module.exports);
  return module.exports;
}
const jsx = (type, props) => ({ type, props });
function findAll(node, predicate, found = []) {
  if (!node || typeof node !== "object") return found;
  if (Array.isArray(node)) { node.forEach(child => findAll(child, predicate, found)); return found; }
  if (predicate(node)) found.push(node);
  findAll(node.props?.children, predicate, found);
  return found;
}
const origin = new URL("https://eventmap.example");
const publicUrl = { publicSiteUrl: () => origin };
const brokenUrl = { publicSiteUrl: () => { throw new Error("misconfigured"); } };
const cityPageContent = load("lib/cityPageContent.ts", { "@/lib/citySlug": load("lib/citySlug.ts") });

(async () => {
  // 1. Agenda: server page with title, description and canonical; the client part keeps the live behavior.
  const agendaSource = read("app/(publicRoutes)/EventsCreated/page.tsx");
  assert.ok(!agendaSource.includes('"use client"'), "agenda page is a Server Component");
  assert.match(agendaSource, /export const dynamic = "force-dynamic"/, "agenda is never prerendered at build time");
  const agendaClient = read("app/(publicRoutes)/EventsCreated/AgendaClient.tsx");
  assert.ok(agendaClient.startsWith('"use client"'));
  assert.match(agendaClient, /useState<Evento\[\]>\(initialEvents \?\? \[\]\)/, "server events are shown on first paint");
  assert.match(agendaClient, /useState\(initialEvents === null\)/, "skeleton only without server events");
  // Server (UTC) and browser (BRT) must pick the same "today", or the sections in the HTML differ from the hydrated page.
  const agendaGroups = load("lib/agendaGroups.ts", { "@/lib/discoveryPeriod": load("lib/discoveryPeriod.ts") });
  assert.equal(agendaGroups.agendaToday(new Date("2026-12-08T02:30:00Z")), "2026-12-07", "23:30 in Brasília is still the 7th, whatever the server zone");
  assert.equal(agendaGroups.agendaToday(new Date("2026-12-08T03:00:00Z")), "2026-12-08", "midnight in Brasília starts the 8th");
  assert.equal(agendaGroups.agendaToday(new Date("2026-12-07T15:00:00Z")), "2026-12-07");
  const boundary = { id: "b", nome: "Show", dataInicio: "2026-12-07", dataFim: "2026-12-07" };
  assert.equal(agendaGroups.agendaSectionOf(boundary, agendaGroups.agendaToday(new Date("2026-12-08T02:30:00Z"))), "hoje", "event of the 7th stays in Hoje at 23:30 BRT");
  for (const file of ["app/(publicRoutes)/EventsCreated/AgendaClient.tsx", "components/MyComponents/TableEventsClient.tsx"]) {
    const source = read(file);
    assert.match(source, /const today = agendaToday\(\);/, file + " uses the Brasília day");
    assert.doesNotMatch(source, /localDayKey\(new Date\(\)\)/, file + " no longer uses the machine's zone for today");
  }
  const events = [{ id: "e1", nome: "Festival de Inverno", validate: true, status: "PUBLISHED" }];
  const agendaDeps = base => ({ "react/jsx-runtime": { jsx, jsxs: jsx }, "@/lib/initialEvents": { loadInitialEvents: async () => events }, "@/lib/publicUrl": base, "./AgendaClient": { __esModule: true, default: "AgendaClient" } });
  const agenda = load("app/(publicRoutes)/EventsCreated/page.tsx", agendaDeps(publicUrl));
  const agendaMeta = agenda.generateMetadata();
  assert.equal(agendaMeta.title, "Agenda de eventos", "root template turns it into 'Agenda de eventos | EventMap'");
  assert.ok(agendaMeta.description && !/\d/.test(agendaMeta.description), "short description without invented numbers");
  assert.equal(agendaMeta.alternates.canonical, "/EventsCreated");
  assert.equal(agendaMeta.metadataBase, origin);
  const agendaTree = await agenda.default();
  assert.equal(agendaTree.type, "AgendaClient");
  assert.deepEqual(agendaTree.props.initialEvents, events, "agenda HTML carries the published events");
  const agendaNoBase = load("app/(publicRoutes)/EventsCreated/page.tsx", agendaDeps(brokenUrl)).generateMetadata();
  assert.equal(agendaNoBase.alternates, undefined, "no canonical when the public URL is misconfigured (page still renders)");
  assert.equal(agendaNoBase.title, "Agenda de eventos");

  // 2. Home: canonical "/" and JSON-LD Organization + WebSite with the working ?q= search.
  const structured = load("lib/siteStructuredData.ts");
  const graph = structured.homeStructuredData(origin);
  assert.equal(graph["@context"], "https://schema.org");
  assert.deepEqual(graph["@graph"].map(node => node["@type"]), ["Organization", "WebSite"]);
  const [organization, website] = graph["@graph"];
  assert.equal(organization.url, "https://eventmap.example/");
  assert.equal(organization.logo, "https://eventmap.example/branding/app-icon-512.png");
  assert.ok(fs.existsSync(path.join(root, "public/branding/app-icon-512.png")), "logo file ships in public/");
  assert.deepEqual(website.publisher, { "@id": organization["@id"] });
  assert.equal(website.potentialAction.target.urlTemplate, "https://eventmap.example/?q={search_term_string}");
  assert.equal(website.potentialAction["query-input"], "required name=search_term_string");
  assert.match(read("components/MyComponents/home/HomeDiscoveryClient.tsx"), /get\("q"\)/, "the home really reads ?q= (SearchAction is not a fake)");
  for (const banned of ["aggregateRating", "review", "FAQPage", "numberOf", "ratingValue"]) assert.ok(!JSON.stringify(graph).includes(banned), "no invented " + banned);
  const homeDeps = base => ({ "@/lib/services/homeReveillon": { homeReveillonCount: async () => null }, "@/components/MyComponents/home/HomeReveillonStrip": { HomeReveillonStrip: "HomeReveillonStrip" }, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" }, "@/components/MyComponents/home/HomeDiscoveryClient": { __esModule: true, default: "HomeDiscoveryClient" }, "@/lib/initialEvents": { loadInitialEvents: async () => events }, "@/lib/publicUrl": base, "@/lib/cityPageContent": cityPageContent, "@/lib/siteStructuredData": structured });
  const home = load("app/page.tsx", homeDeps(publicUrl));
  assert.deepEqual(home.generateMetadata(), { metadataBase: origin, alternates: { canonical: "/" } });
  const homeTree = await home.default();
  const scripts = findAll(homeTree, node => node.type === "script");
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].props.type, "application/ld+json");
  const html = scripts[0].props.dangerouslySetInnerHTML.__html;
  assert.ok(!html.includes("<"), "JSON-LD is escaped for the script tag");
  assert.deepEqual(JSON.parse(html), graph, "valid JSON-LD, same graph");
  assert.deepEqual(findAll(homeTree, node => node.type === "HomeDiscoveryClient")[0].props.initialEvents, events);
  const homeNoBase = load("app/page.tsx", homeDeps(brokenUrl));
  assert.deepEqual(homeNoBase.generateMetadata(), {});
  assert.equal(findAll(await homeNoBase.default(), node => node.type === "script").length, 0, "no JSON-LD with a broken public URL, home still renders");

  // 3. Community page: canonical to itself, without a database read.
  const community = load("app/eventos/[id]/comunidade/page.tsx", { "react/jsx-runtime": { jsx, jsxs: jsx }, "next/navigation": { notFound: () => { throw new Error("notFound"); } }, "@/lib/prisma": { __esModule: true, default: { events: { findUnique: async () => { throw new Error("metadata must not read the database"); } } } }, "@/lib/publicUrl": publicUrl, "@/components/MyComponents/CommunityEventHub": { __esModule: true, default: "CommunityEventHub" } });
  const communityMeta = await community.generateMetadata({ params: Promise.resolve({ id: "abc 1" }) });
  assert.equal(communityMeta.alternates.canonical, "https://eventmap.example/eventos/abc%201/comunidade");
  assert.deepEqual(await community.generateMetadata({ params: Promise.resolve({ id: "x".repeat(101) }) }), {});

  // 4. Sitemap: real dates only; pages without one have no lastModified.
  const rows = [
    { id: "e1", userId: "org", updatedAt: new Date("2026-11-01T10:00:00Z"), user: { role: "PROMOTER" } },
    { id: "e2", userId: "org", updatedAt: new Date("2026-11-20T08:30:00Z"), user: { role: "PROMOTER" } },
    { id: "e3", userId: "basic", updatedAt: new Date("2026-10-05T00:00:00Z"), user: { role: "BASIC" } },
  ];
  const cities = [{ name: "Campinas", slug: "campinas-sp", count: 2, lastModified: "2026-11-20T08:30:00.000Z" }, { name: "Santos", slug: "santos-sp", count: 1, lastModified: "2026-10-05T00:00:00.000Z" }];
  const sitemap = load("app/sitemap.ts", { "@/lib/prisma": { __esModule: true, default: { events: { findMany: async query => { assert.equal(query.select.updatedAt, true); return rows; } } } }, "@/lib/publicUrl": publicUrl, "@/lib/services/cityPages": { listCityIndex: async () => cities }, "@/lib/cityPageContent": cityPageContent, "@/lib/services/reveillonPage": { countReveillonEvents: async () => 0 }, "@/lib/reveillon": { REVEILLON_CITIES: { "campinas-sp": { name: "Campinas" } }, reveillonPath: slug => "/reveillon/" + slug } });
  const entries = await sitemap.default();
  const byPath = Object.fromEntries(entries.map(entry => [new URL(entry.url).pathname, entry.lastModified]));
  assert.equal(byPath["/"], "2026-11-20T08:30:00.000Z", "home: newest catalog update");
  assert.equal(byPath["/EventsCreated"], "2026-11-20T08:30:00.000Z");
  assert.equal(byPath["/eventos/e1"], "2026-11-01T10:00:00.000Z", "event: its own updatedAt");
  assert.equal(byPath["/eventos/e3"], "2026-10-05T00:00:00.000Z");
  assert.equal(byPath["/promotores/org"], "2026-11-20T08:30:00.000Z", "organizer: newest of their events");
  assert.equal(byPath["/cidades"], "2026-11-20T08:30:00.000Z");
  assert.equal(byPath["/cidades/campinas-sp"], "2026-11-20T08:30:00.000Z");
  for (const undated of ["/conheca", "/eventos/e1/comunidade"]) {
    assert.ok(Object.hasOwn(byPath, undated), undated + " stays in the sitemap");
    assert.equal(byPath[undated], undefined, undated + " has no invented date");
  }
  assert.ok(new Set(entries.map(entry => entry.lastModified).filter(Boolean)).size > 1, "dates are not all the same");
  assert.ok(!entries.some(entry => /admin|api|Profile|chat|conexoes/.test(entry.url)), "private pages stay out");

  // 5. /llms.txt: plain text, factual, links to sections and cities.
  const llms = load("lib/llmsText.ts", { "@/lib/cityPageContent": cityPageContent });
  const text = llms.llmsText(origin, cities);
  assert.match(text, /^# EventMap\n\n> /, "llmstxt.org header and summary");
  for (const link of ["/EventsCreated", "/#home-discovery", "/cidades", "/conheca", "/para-organizadores", "/cidades/campinas-sp", "/cidades/santos-sp", "/sitemap.xml"]) assert.ok(text.includes("(https://eventmap.example" + link + ")"), "links " + link);
  for (const page of ["para-organizadores", "conheca", "cidades", "privacidade", "termos"]) assert.ok(["app/(publicRoutes)/" + page + "/page.tsx", "app/" + page + "/page.tsx"].some(file => fs.existsSync(path.join(root, file))), page + " page exists");
  assert.ok(!/\d/.test(text.replace(/\(https?:[^)]*\)/g, "").replace(/https?:\S+/g, "")), "no counts, ratings or other numbers outside links");
  assert.match(llms.llmsText(origin, []), /A lista de cidades está em https:\/\/eventmap\.example\/cidades/, "fallback without the city list");
  const routeSource = read("app/llms.txt/route.ts");
  assert.match(routeSource, /"Content-Type": "text\/plain; charset=utf-8"/);
  assert.match(routeSource, /export const dynamic = "force-dynamic"/);
  assert.match(routeSource, /listCityIndex\(\)\.catch\(/, "city list failure still answers");
  const route = load("app/llms.txt/route.ts", { "@/lib/publicUrl": publicUrl, "@/lib/services/cityPages": { listCityIndex: async () => { throw new Error("db down"); } }, "@/lib/llmsText": llms });
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.match(await response.text(), /^# EventMap/);

  // 6. Untouched: robots.txt.
  assert.match(read("app/robots.ts"), /sitemap/, "robots still points to the sitemap");

  console.log("PASS AEO site: agenda server-rendered with title/canonical, home JSON-LD, community canonical, real sitemap dates, /llms.txt.");
})().catch(error => { console.error(error); process.exitCode = 1; });
