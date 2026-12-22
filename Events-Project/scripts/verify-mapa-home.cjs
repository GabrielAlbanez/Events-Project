// Offline checks for the home "No mapa esta semana" block: the 7-day window (local clock), valid coordinates, order,
// limit of 20, one pin per spot, labels, and the privacy wiring (no Google before the tap). No database, network or
// Next.js runtime.
const assert = require("node:assert/strict"), fs = require("node:fs"), ts = require("typescript");
function load(file, dependencies = {}) {
  const m = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unexpected dependency of ${file}: ${name}`);
  }, m, m.exports);
  return m.exports;
}
const read = file => fs.readFileSync(file, "utf8");

const period = load("lib/discoveryPeriod.ts");
const week = load("lib/homeWeekMap.ts", { "@/lib/discoveryPeriod": period });
const { matchesNextDays, isMappableCoord } = period;
const local = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min); // visitor's own clock

// 1. Window: from the start of today to the end of the 7th day, local clock (same rule as matchesPeriod).
const now = local(2026, 12, 21, 23, 30); // Monday night
assert.equal(matchesNextDays({ dataInicio: "2026-12-21" }, 7, now), true, "today counts until midnight");
assert.equal(matchesNextDays({ dataInicio: "2026-12-20" }, 7, now), false, "yesterday is out");
assert.equal(matchesNextDays({ dataInicio: "2026-12-20", dataFim: "2026-12-21" }, 7, now), true, "a party that crosses midnight into today is in");
assert.equal(matchesNextDays({ dataInicio: "2026-12-27" }, 7, now), true, "day 7 (today + 6) is in");
assert.equal(matchesNextDays({ dataInicio: "2026-12-28" }, 7, now), false, "day 8 is out");
assert.equal(matchesNextDays({ dataInicio: "2026-12-27T23:00:00" }, 7, now), true, "late on day 7 is still in");
assert.equal(matchesNextDays({ dataInicio: "2026-12-01", dataFim: "2026-12-31" }, 7, now), true, "a running festival is in");
assert.equal(matchesNextDays({ dataInicio: "2026-12-01", dataFim: "2026-12-20" }, 7, now), false, "ended yesterday");
assert.equal(matchesNextDays({ dataInicio: "" }, 7, now), false, "no date, no window");
assert.equal(matchesNextDays({ dataInicio: "data-ruim" }, 7, now), false);
assert.equal(matchesNextDays({ dataInicio: "2026-12-22" }, 0, now), false, "0 days is empty");
assert.equal(matchesNextDays({ dataInicio: "2026-12-22" }, Number.NaN, now), false);
assert.equal(matchesNextDays({ dataInicio: "2026-12-21" }, 7, local(2026, 12, 21, 0, 0)), true, "00:00 is already today");
assert.equal(matchesNextDays({ dataInicio: "2027-01-01" }, 7, local(2026, 12, 28)), true, "crosses the year");
assert.equal(matchesNextDays({ dataInicio: "2027-01-04" }, 7, local(2026, 12, 28)), false);

// 2. Coordinates: finite, in range, never 0,0.
assert.equal(isMappableCoord(-22.9, -47.06), true);
for (const [lat, lng] of [[null, -47], [-22.9, undefined], [Number.NaN, -47], [-22.9, Infinity], [0, 0], [91, 10], [-91, 10], [10, 181], [10, -181], ["-22.9", "-47"]]) {
  assert.equal(isMappableCoord(lat, lng), false, `${lat},${lng}`);
}
assert.equal(isMappableCoord(0, 10), true, "only the exact 0,0 point is treated as missing");

// 3. Which events, in which order, at most 20.
const cityOf = address => (address || "").split(",").pop().trim() || null;
const ev = (id, dataInicio, extra = {}) => ({ id, nome: `Evento ${id}`, endereco: "Rua A, Campinas", dataInicio, lat: -22.9, lng: -47.06, ...extra });
const today = local(2026, 12, 21, 10);
const base = [
  ev("b", "2026-12-23", { startTime: "21:00" }),
  ev("a", "2026-12-23", { startTime: "19:00" }),
  ev("c", "2026-12-22"),
  ev("old", "2026-12-19"),
  ev("far", "2027-01-10"),
  ev("nolat", "2026-12-22", { lat: null }),
  ev("zero", "2026-12-22", { lat: 0, lng: 0 }),
  ev("nan", "2026-12-22", { lng: Number.NaN }),
  ev("sp", "2026-12-24", { endereco: "Av. Paulista, São Paulo", lat: -23.56, lng: -46.65 }),
];
const ids = list => list.map(event => event.id);
assert.deepEqual(ids(week.weekMapEvents(base, { now: today, city: "", cityOf, origin: null })), ["c", "a", "b", "sp"], "by start date and time; invalid points, past and far events out");
assert.deepEqual(ids(week.weekMapEvents(base, { now: today, city: "Campinas", cityOf, origin: null })), ["c", "a", "b"], "chosen city only");
assert.deepEqual(ids(week.weekMapEvents(base, { now: today, city: "Recife", cityOf, origin: null })), [], "a city without events: empty (block hidden)");
assert.deepEqual(ids(week.weekMapEvents(base, { now: today, city: "", cityOf, origin: { lat: -23.55, lng: -46.64 } })), ["sp", "c", "a", "b"], "with the visitor's location: nearest first, ties by date");
assert.deepEqual(ids(week.weekMapEvents([ev("x", "2026-12-22", { lat: null })], { now: today, city: "", cityOf, origin: null })), [], "only events without coordinates: empty");
const many = Array.from({ length: 30 }, (_, index) => ev(`e${String(index).padStart(2, "0")}`, `2026-12-${String(21 + (index % 7)).padStart(2, "0")}`, { lat: -22.9 + index / 100 }));
const limited = week.weekMapEvents(many, { now: today, city: "", cityOf, origin: null });
assert.equal(limited.length, 20, "never more than 20 pins' worth of events");
assert.equal(week.WEEK_MAP_LIMIT, 20);
assert.equal(week.WEEK_MAP_DAYS, 7);
assert.ok(limited.every((event, index) => index === 0 || limited[index - 1].dataInicio <= event.dataInicio), "the 20 kept are the earliest");
assert.equal(base.length, 9, "the input list is not changed");

// 4. One pin per spot (4 decimals, about 11 m), in the order of the first event.
const places = week.groupWeekMapPlaces([
  ev("1", "2026-12-22", { lat: -22.90001, lng: -47.06002, endereco: "Teatro X, Campinas" }),
  ev("2", "2026-12-22", { lat: -22.91, lng: -47.07 }),
  ev("3", "2026-12-23", { lat: -22.90004, lng: -47.06004, endereco: "Teatro X, Campinas" }),
  ev("4", "2026-12-23", { lat: null }),
]);
assert.equal(places.length, 2, "same spot = one pin; no point = no pin");
assert.deepEqual(places[0].events.map(event => event.id), ["1", "3"]);
assert.equal(places[0].key, "-22.9000,-47.0600");
assert.equal(places[0].address, "Teatro X, Campinas");
assert.deepEqual(places[1].events.map(event => event.id), ["2"]);
assert.notEqual(week.groupWeekMapPlaces([ev("p", "2026-12-22", { lat: -22.9, lng: -47.06 }), ev("q", "2026-12-22", { lat: -22.9002, lng: -47.06 })]).length, 1, "22 m apart: two pins");

// 5. Labels: real numbers only.
assert.equal(week.weekMapCountLabel(1), "1 evento nos próximos 7 dias");
assert.equal(week.weekMapCountLabel(3), "3 eventos nos próximos 7 dias");
assert.equal(week.weekMapCountLabel(0), null, "never \"0 eventos\"");
assert.equal(week.weekMapDateLabel({ dataInicio: "2026-12-25", startTime: "22:00" }), "sex, 25 de dezembro · 22:00");
assert.equal(week.weekMapDateLabel({ dataInicio: "2026-12-25T00:00:00.000Z" }), "sex, 25 de dezembro", "calendar day of the event, no time");
assert.equal(week.weekMapDateLabel({ dataInicio: "" }), "Data a confirmar");
assert.equal(week.weekMapPriceLabel({ isFree: true }), "Grátis");
assert.equal(week.weekMapPriceLabel({ priceCents: 5000 }).replace(/\s/g, " "), "R$ 50,00");
assert.equal(week.weekMapPriceLabel({}), null, "unknown price: nothing");
assert.equal(week.weekMapPriceLabel({ priceCents: 0 }), null, "0 without isFree is not \"Grátis\"");
assert.equal(week.weekMapRouteUrl("Rua A, 10 & B"), "https://www.google.com/maps/dir/?api=1&destination=Rua%20A%2C%2010%20%26%20B");

// 6. Wiring: no Google before the tap (unless the maps are already on in this tab), the main map is not turned on.
const loader = read("components/MyComponents/GoogleMapsLoader.tsx");
assert.match(loader, /requestHomeMap: \(\) => undefined/, "safe default outside the provider");
assert.match(loader, /const homeMapRequested = home && homeMapAsked;/, "home only");
assert.match(loader, /const mainActive = needed && Boolean\(apiKey\) && \(enabled \|\| eventPage\);/, "old rule for the main map unchanged");
assert.match(loader, /\.\.\.\(mainActive \? status : unavailable\)/, "the main map does not see the block's load");
const blockOnly = read("components/MyComponents/home/HomeWeekMap.tsx");
const canvasOnly = read("components/MyComponents/home/HomeWeekMapCanvas.tsx");
// The map code is fetched with the SDK, never in the home's first load.
assert.doesNotMatch(blockOnly, /@react-google-maps\/api|mapLook/, "block without the map library or styles");
assert.match(blockOnly, /import\("@\/components\/MyComponents\/home\/HomeWeekMapCanvas"\)/, "map code loaded on demand");
assert.doesNotMatch(blockOnly, /^import (?!type )[^;]*HomeWeekMapCanvas/m, "only a type import of the map file");
assert.match(blockOnly, /const showMap = wanted && homeMap\.isLoaded && canvas !== null && !failed;/);
const block = blockOnly + "\n" + canvasOnly;
assert.match(block, /const wanted = tapped \|\| \(near && enabled\);/, "the SDK only after the tap, or near the screen with the maps already on");
assert.match(block, /rootMargin: "200px 0px"/);
assert.match(block, /\{ root(, rootMargin: "200px 0px")? \}/, "observers use the home scroller as root");
assert.match(block, /gestureHandling: "cooperative"/, "one finger scrolls the page");
assert.doesNotMatch(block, /<InfoWindow|import \{[^}]*InfoWindow/, "card inside the block, no Google window");
assert.match(block, /const MARKER_OPTIONS: google\.maps\.MarkerOptions = \{ optimized: true \};/, "pins are drawn on the map canvas");
assert.equal((block.match(/<Marker /g) || []).length, (block.match(/options=\{MARKER_OPTIONS\}/g) || []).length, "every pin is optimized (no image over the page holding the scroll)");
assert.doesNotMatch(block, /\bany\b|process\.env|localStorage|sessionStorage|getCurrentPosition/, "no any, no key, no storage, no location asked by the block");
assert.doesNotMatch(read("components/MyComponents/event-detail/EventLocationMap.tsx"), /requestHomeMap/, "event page map untouched");
const home = read("components/MyComponents/home/HomeDiscoveryClient.tsx");
assert.match(home, /<\/section>\r?\n\s*<HomeWeekMap events=\{events\} city=\{city\} cityOf=\{cityOf\} origin=\{userPlace \? discovery\.origin : null\} onLocate=\{locateMe\} scrollRoot=\{homeScrollContainer\} \/>\r?\n\s*<\/div>/, "right after #home-discovery, inside the scroller");

// 7. Counters: 7 new keys appended, consent-only, in the growth panel.
const marketing = load("lib/growth/marketing.ts");
const homeKeys = ["home_map_view", "home_map_open", "home_map_pin_click", "home_map_event_click", "home_map_route_click", "home_map_copy_click", "home_map_full_click"];
assert.deepEqual(marketing.MARKETING_METRIC_KEYS.slice(18, 25), homeKeys);
assert.equal(marketing.MARKETING_METRIC_KEYS.at(-1), "home_map_full_click");
assert.equal(marketing.MARKETING_THROTTLE_MS.home_map_view, 3_600_000);
for (const key of homeKeys.slice(1)) assert.equal(marketing.MARKETING_THROTTLE_MS[key], 60_000, key);
for (const key of homeKeys) assert.match(block, new RegExp(`trackMarketing\\("${key}"\\)`), key);

console.log("verify-mapa-home: ok");
