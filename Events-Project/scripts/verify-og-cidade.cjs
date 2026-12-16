// Offline checks for the share preview of /cidades/[slug] (spec-og-cidade): count line, next 3 events, accents,
// empty city, failed lookup, 404 for unknown slugs, large Twitter card and a real 1200x630 render within 300 KB.
// No database or network: the city service is a double.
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

const eventCity = load("lib/eventCity.ts"), slugs = load("lib/citySlug.ts");
const shareText = load("lib/shareText.ts", { "@/lib/eventCity": eventCity });
const content = load("lib/cityOgContent.ts", { "@/lib/shareText": shareText });
const cityContent = load("lib/cityPageContent.ts", { "@/lib/citySlug": slugs });
const ev = (nome, dataInicio, startTime = "22:00") => ({ nome, dataInicio, startTime });
const many = count => Array.from({ length: count }, (_, index) => ev(`Evento ${index + 1}`, `2026-12-${String(17 + (index % 10)).padStart(2, "0")}`, "20:00"));

(async () => {
  const { cityOgProps, futureEventsLabel, cityNameFromSlug } = content;

  // 1. 16 events: city name, "16 eventos futuros", the first 3 in date order (page data is already earliest first).
  const sixteen = { name: "Campinas, SP", count: 16, events: [ev("Festa A", "2026-12-19", "22:00"), ev("Show B", "2026-12-20", "18:30"), ev("Feira C", "2026-12-21"), ...many(13)] };
  const one = cityOgProps(sixteen, "campinas-sp");
  assert.equal(one.data.title, "Campinas, SP");
  assert.equal(one.data.subtitle, "16 eventos futuros");
  assert.deepEqual(one.data.items.map(item => item.name), ["Festa A", "Show B", "Feira C"]);
  assert.deepEqual(one.data.items.map(item => item.when), ["sáb, 19 dez · 22h", "dom, 20 dez · 18h30", "seg, 21 dez · 22h"], "day and time of each event");
  // 2. 3 events: 3 items.
  assert.equal(cityOgProps({ name: "Campinas, SP", count: 3, events: many(3) }, "campinas-sp").data.items.length, 3);
  // 3. Singular.
  assert.equal(futureEventsLabel(1), "1 evento futuro");
  assert.equal(cityOgProps({ name: "Campinas, SP", count: 1, events: many(1) }, "campinas-sp").data.subtitle, "1 evento futuro");
  // 4. Accented names reach the template unchanged.
  for (const [name, slug] of [["São Paulo, SP", "sao-paulo-sp"], ["Jundiaí, SP", "jundiai-sp"]]) {
    const props = cityOgProps({ name, count: 4, events: many(4) }, slug);
    assert.equal(props.data.title, name);
    assert.equal(props.fallback, `Eventos em ${name}`);
  }
  // 5. City without events: invitation, no zero.
  const empty = cityOgProps({ name: "Campinas, SP", count: 0, events: [] }, "campinas-sp");
  assert.equal(empty.data.subtitle, "Veja a agenda no EventMap");
  assert.deepEqual(empty.data.items, []);
  assert.ok(!/\b0\b/.test(JSON.stringify(empty.data)), "no zero on the image");
  // 6. Lookup failed: fallback card with the city name from the slug and the brand, no number, no list.
  const failed = cityOgProps(null, "sao-jose-dos-campos-sp");
  assert.equal(failed.data, null);
  assert.equal(failed.fallback, "Eventos em Sao Jose dos Campos, SP");
  assert.ok(!/\d/.test(failed.fallback));
  assert.equal(cityNameFromSlug("campinas-sp"), "Campinas, SP");
  // 8. Same N as the page description.
  assert.match(cityContent.cityDescription(sixteen), /^16 eventos futuros em Campinas, SP/);
  assert.ok(cityContent.cityDescription(sixteen).startsWith(one.data.subtitle));

  // Image route: 404 for unknown slugs and cities without a page, fallback (never a 500) when the lookup fails.
  const NOT_FOUND = new Error("NEXT_NOT_FOUND");
  const calls = [];
  const route = lookup => load("app/cidades/[slug]/opengraph-image.tsx", {
    "next/navigation": { notFound: () => { throw NOT_FOUND; } },
    "@/lib/og/listingOgImage": { listingOgImageResponse: async (data, fallback) => { calls.push({ data, fallback }); return { data, fallback }; } },
    "@/lib/services/cityPages": { getCityPage: lookup }, "@/lib/citySlug": slugs, "@/lib/cityOgContent": content,
  });
  const ok = route(async slug => (slug === "campinas-sp" ? sixteen : null));
  assert.equal(ok.size.width, 1200); assert.equal(ok.size.height, 630); assert.equal(ok.contentType, "image/png"); assert.equal(ok.revalidate, 3600);
  const response = await ok.default({ params: { slug: "campinas-sp" } });
  assert.equal(response.data.subtitle, "16 eventos futuros");
  await assert.rejects(ok.default({ params: { slug: "slug-que-nao-existe" } }), NOT_FOUND, "unknown city answers 404");
  await assert.rejects(ok.default({ params: { slug: "../etc" } }), NOT_FOUND, "invalid slug answers 404");
  const down = route(async () => { throw new Error("db down"); });
  const fallback = await down.default({ params: { slug: "campinas-sp" } });
  assert.equal(fallback.data, null); assert.equal(fallback.fallback, "Eventos em Campinas, SP");

  // City page metadata: large card; the page body is not touched by this feature.
  const page = read("app/cidades/[slug]/page.tsx");
  assert.match(page, /twitter: \{ card: "summary_large_image", title, description \}/);
  assert.ok(!/card: "summary"[^_]/.test(page));
  assert.ok(!/opengraph-image|cityOgContent/.test(read("app/cidades/page.tsx")), "the city index does not change");

  // 7 + real render (Satori, bundled Noto Sans): long accented titles are cut with an ellipsis, PNG 1200x630 within 300 KB.
  const listingOg = load("lib/og/listingOgImage.tsx", { "next/og": require("next/og"), "react/jsx-runtime": require("react/jsx-runtime") });
  const longName = "Festival de Música Ação & Emoção São João — Clube Semanal de Cultura Artística de Jundiaí";
  const long = cityOgProps({ name: "São José dos Campos, SP", count: 60, events: [1, 2, 3, 4].map(n => ev(`${longName} ${n}`, "2026-12-19")) }, "sao-jose-dos-campos-sp");
  for (const props of [long, empty, failed]) {
    const image = await listingOg.listingOgImageResponse(props.data, props.fallback);
    const png = Buffer.from(await image.arrayBuffer());
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.equal(png.subarray(1, 4).toString(), "PNG");
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
    assert.ok(png.length <= 300 * 1024, `share image ${png.length} bytes is within 300 KB`);
  }
  assert.match(read("lib/og/listingOgImage.tsx"), /truncate\(item\.name, 46\)/, "long event names are cut with an ellipsis");

  for (const file of ["lib/cityOgContent.ts", "app/cidades/[slug]/opengraph-image.tsx"]) {
    assert.ok(!/últimos|últimas|esgot|corre[!,. ]|só hoje|contagem regressiva|countdown/i.test(read(file)), file + " has no urgency text");
  }
  console.log("PASS verify-og-cidade: 8 spec cases, 404, fallback without 500, large card, real 1200x630 render within 300 KB.");
})().catch(error => { console.error(error); process.exitCode = 1; });
