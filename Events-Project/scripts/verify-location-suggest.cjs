// Home "Local ou cidade" autocomplete: agenda suggestions (pure), Google address → agenda city, city-aware search,
// metric keys and the guard that keeps Google off while the map is disabled.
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
const read = (file) => fs.readFileSync(path.resolve(file), "utf8");

// Address shapes taken from the published agenda (two formats coexist).
const events = [
  { endereco: "R. Luiz Otávio, 1313 - Bl A - Taquaral, Campinas - SP, 13087-018" },
  { endereco: "Rua Doutor Emílio Ribas, 486, Campinas, SP, 13025-141" },
  { endereco: "Rua Doutor Emílio Ribas, 486, Campinas, SP, 13025-141" },
  { endereco: "Avenida José de Sousa Campos, 425, Campinas, SP, 13025-320" },
  { endereco: "Estrada da Rhodia, Km 16, Campinas, SP, 13085-000" },
  { endereco: "Rua das Flores, 10 - Centro, São Paulo - SP, 01000-000, Brasil" },
  { endereco: "Av. Paulista, 1000 - Bela Vista, São Paulo - SP, 01310-100" },
  { endereco: "Arena Campo Grande, Campo Grande, MS" },
  { endereco: "" },
  { endereco: null },
];

{
  const { locationSuggestions, agendaCityFor, cityFromQuery, normalizeLocation, AGENDA_SUGGESTION_LIMIT } = load("lib/locationSuggestions.ts");
  assert.equal(normalizeLocation("  São Paulo, SP "), "sao paulo sp");

  // "camp": Campinas first with its real count, then other matches by count; accents/case ignored.
  const camp = locationSuggestions(events, "camp");
  assert.deepEqual(camp[0], { kind: "city", label: "Campinas, SP", detail: null, query: "Campinas, SP", count: 5 });
  assert.ok(camp.some((s) => s.kind === "city" && s.label === "Campo Grande, MS" && s.count === 1));
  assert.ok(camp.some((s) => s.kind === "place" && s.label === "Avenida José de Sousa Campos" && s.detail === "Campinas, SP"));
  assert.ok(camp.length <= AGENDA_SUGGESTION_LIMIT);
  for (let index = 1; index < camp.length; index++) assert.ok(camp[index - 1].count >= camp[index].count, "sorted by event count");
  assert.deepEqual(locationSuggestions(events, "CAMPINAS").map((s) => s.label)[0], "Campinas, SP");

  // Accent-insensitive, word-start match; neighborhoods from "número - Bairro" and "- Bl A -" codes skipped.
  assert.deepEqual(locationSuggestions(events, "sao").map((s) => [s.kind, s.label, s.count]), [["city", "São Paulo, SP", 2]]);
  assert.deepEqual(locationSuggestions(events, "taqua").map((s) => [s.kind, s.label, s.detail, s.count]), [["place", "Taquaral", "Campinas, SP", 1]]);
  assert.ok(!locationSuggestions(events, "bl").some((s) => /^bl/i.test(s.label)), "apartment block codes are not places");
  assert.deepEqual(locationSuggestions(events, "emilio").map((s) => [s.label, s.count]), [["Rua Doutor Emílio Ribas", 2]]);
  assert.equal(locationSuggestions(events, "pinas").length, 0, "matches only at word start");
  // An address with no street ("Campinas, SP") does not repeat the city as a place.
  assert.deepEqual(locationSuggestions([...events, { endereco: "Campinas, SP" }], "campinas").map((s) => [s.kind, s.label, s.count]), [["city", "Campinas, SP", 6]]);

  // Too short or nothing in the agenda → no list.
  assert.deepEqual(locationSuggestions(events, "c"), []);
  assert.deepEqual(locationSuggestions(events, "  "), []);
  assert.deepEqual(locationSuggestions(events, "xyzw"), []);
  assert.deepEqual(locationSuggestions([], "camp"), []);
  assert.equal(locationSuggestions(events, "ca", 2).length, 2, "limit respected");

  // Google formatted addresses resolve to the agenda city; unknown cities give null (the origin path is used instead).
  const cities = ["Campinas, SP", "São Paulo, SP"];
  assert.equal(agendaCityFor("Campinas - SP, Brasil", cities), "Campinas, SP");
  assert.equal(agendaCityFor("Taquaral, Campinas - SP, Brasil", cities), "Campinas, SP");
  assert.equal(agendaCityFor("Campinas, SP, Brasil", cities), "Campinas, SP");
  assert.equal(agendaCityFor("Sao Paulo - SP, Brasil", cities), "São Paulo, SP");
  assert.equal(agendaCityFor("Curitiba - PR, Brasil", cities), null);
  assert.equal(agendaCityFor("Brasil", cities), null);
  assert.equal(cityFromQuery("campinas, sp", cities), "Campinas, SP");
  assert.equal(cityFromQuery("Campinas", cities), null);
  assert.equal(cityFromQuery("", cities), null);
}

// The city picked ("Campinas, SP") must find events whose addresses read "Campinas - SP" or "Campinas, SP".
{
  const home = read("components/MyComponents/home/HomeDiscoveryClient.tsx");
  assert.match(home, /const queryCity = cityFromQuery\(search, cities\);/);
  assert.match(home, /\(queryCity !== null && cityOf\(event\.endereco\) === queryCity\) \|\| eventText\(event\)/);
  assert.match(home, /if \(origin\) \{[\s\S]*?setDiscovery\(current => \(\{ \.\.\.current, category: selectedCategory, origin: \{ lat: origin\.lat, lng: origin\.lng \}/, "Google pick uses the existing origin path");
  assert.ok(!/searchParams\.set\([^)]*origin/.test(home), "coordinates never go to the URL");
  assert.match(home, /origin: \{ lat: origin\.lat, lng: origin\.lng \}, radius: ""/, "a Google pick drops the radius of an earlier origin");
  assert.match(home, /if \(placeCity && cities\.includes\(placeCity\)\) \{ heroCity\.current = placeCity; pickCity\(placeCity\); \}/, "neighborhood pick stays in its city");
  assert.match(home, /else if \(heroCity\.current\) \{ if \(heroCity\.current === city\) setCity\(""\); heroCity\.current = ""; \}/, "next hero search drops only that city");
  const hero = read("components/MyComponents/home/HeroDiscovery.tsx");
  assert.match(hero, /suggestion\.kind === "place" && suggestion\.detail \? \{ city: suggestion\.detail \}/);
  const { catalogOptions, resolveCity, eventCity } = load("lib/eventCity.ts");
  const { cityFromQuery } = load("lib/locationSuggestions.ts");
  const { cities } = catalogOptions(events);
  const known = new Set(events.map((event) => eventCity(event.endereco)).filter(Boolean));
  const picked = cityFromQuery("Campinas, SP", cities);
  assert.equal(events.filter((event) => resolveCity(eventCity(event.endereco), known) === picked).length, 5);
}

// Metrics: new keys appended (throttle cookie names follow the index), each throttled, no free text stored.
{
  const { MARKETING_METRIC_KEYS, MARKETING_THROTTLE_MS, isMarketingMetricKey } = load("lib/growth/marketing.ts");
  assert.deepEqual(MARKETING_METRIC_KEYS.slice(0, 4), ["organizer_page_view", "organizer_cta_click", "calculator_used", "pitch_view"]);
  for (const key of ["location_suggest_pick_local", "location_suggest_pick_google", "location_search_free_text"]) {
    assert.ok(isMarketingMetricKey(key), key);
    assert.ok(MARKETING_THROTTLE_MS[key] > 0, `${key} throttled`);
  }
}

// Google stays off while the map is disabled, and PlaceSearchCombobox keeps its flow through the shared helpers.
{
  const suggest = read("components/MyComponents/home/LocationSuggest.tsx");
  assert.match(suggest, /useGoogleMaps\(\)/);
  assert.match(suggest, /isLoaded/);
  assert.ok(!/importLibrary|maps\.googleapis|<script/.test(suggest), "no direct Google loading in the hero");
  assert.match(suggest, /fetchPlaceOptions\(/);
  assert.match(suggest, /resolvePlaceOption\(/);
  assert.match(suggest, /role="combobox"/);
  assert.match(suggest, /role="listbox"/);
  assert.match(suggest, /aria-activedescendant/);
  assert.match(suggest, /autoCorrect="off"/);
  assert.match(suggest, /spellCheck=\{false\}/);
  assert.match(suggest, /visualViewport/);
  assert.match(suggest, /Outros lugares \(Google\)/);
  const places = read("components/MyComponents/PlaceAutocomplete.tsx");
  assert.match(places, /const next = await fetchPlaceOptions\(query, tokenRef, \(\) => mountedRef\.current && request === requestRef\.current\);/);
  assert.match(places, /const place = await resolvePlaceOption\(option\);[\s\S]*?tokenRef\.current = null;[\s\S]*?onPlaceSelect\(place\);/);
  assert.match(places, /includedRegionCodes: \["br"\], language: "pt-BR", region: "br"/);
}

console.log("verify-location-suggest: ok");
