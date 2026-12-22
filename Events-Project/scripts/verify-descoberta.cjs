// Offline checks for the home discovery links: the Réveillon season on the home (15/12 to 01/01, São Paulo time, never
// with 0 parties, cached, never holds the home, click counted with consent: banner, title, carousel, chip, numbers) and
// the "Eventos por cidade" link to /cidades. No database, network or Next.js runtime.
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
  // 1. Season rule (São Paulo time): from 15/12 to 01/01, both included; the single "is it the season?" utility.
  const { isReveillonSeason: season, reveillonDaysLabel: days, reveillonPriceFrom: priceFrom, reveillonPriceLabel: priceLabel, reveillonHomeSeason: homeSeason, isReveillonSearch } = reveillon;
  assert.equal(season(sp("2026-12-14T23:59:59")), false, "14/12 is not the season yet");
  assert.equal(season(sp("2026-12-15T00:00:00")), true, "15/12 00:00 starts it");
  assert.equal(season(sp("2026-12-31T23:59:59")), true);
  assert.equal(season(sp("2027-01-01T00:00:00")), true, "01/01 still in");
  assert.equal(season(sp("2027-01-01T23:59:59")), true);
  assert.equal(season(sp("2027-01-02T00:00:00")), false, "02/01 the home is normal again");
  assert.equal(season(sp("2026-11-30T12:00:00")), false);
  assert.equal(season(new Date("2026-12-15T02:30:00Z")), false, "UTC is already 15/12, São Paulo is still 14/12 23:30");
  assert.equal(days(sp("2026-12-15T09:00:00")), "Faltam 16 dias para a virada");
  assert.equal(days(sp("2026-12-16T23:59:00")), "Faltam 15 dias para a virada");
  assert.equal(days(sp("2026-12-30T00:00:00")), "Falta 1 dia para a virada");
  assert.equal(days(sp("2026-12-31T20:00:00")), "É hoje a virada!");
  assert.equal(days(sp("2027-01-01T01:00:00")), "Feliz 2027!");
  assert.equal(days(new Date("2027-01-01T02:30:00Z")), "É hoje a virada!", "São Paulo is still 31/12 23:30");
  // Price part: lowest real price, "com opção gratuita" with a free party, hidden without price data.
  assert.deepEqual(priceFrom([{ priceCents: 12000 }, { priceCents: 8000 }, { priceCents: null }]), { kind: "paid", cents: 8000 });
  assert.match(priceLabel(priceFrom([{ priceCents: 12000 }, { priceCents: 8000 }])), /^a partir de R\$\s80$/);
  assert.match(priceLabel({ kind: "paid", cents: 7990 }), /^a partir de R\$\s79,90$/);
  assert.equal(priceLabel(priceFrom([{ priceCents: 9000 }, { isFree: true }])), "com opção gratuita");
  assert.equal(priceLabel(priceFrom([{ priceCents: null }, { priceCents: 0 }, {}])), null, "no price: the price part is hidden");
  const DEC = sp("2026-12-16T12:00:00");
  const summary = homeSeason({ ids: ["a", "b"], price: { kind: "paid", cents: 8000 } }, DEC);
  assert.deepEqual({ ...summary, priceLabel: summary.priceLabel.replace(/\s/g, " ") }, { ids: ["a", "b"], count: 2, cityName: "Campinas", daysLabel: "Faltam 15 dias para a virada", priceLabel: "a partir de R$ 80" });
  assert.equal(homeSeason({ ids: [], price: null }, DEC), null, "0 parties: regular home");
  assert.equal(homeSeason({ ids: ["a"], price: null }, sp("2027-01-02T00:00:00")), null, "after 01/01: regular home");
  assert.equal(homeSeason({ ids: ["a"], price: null }, DEC).priceLabel, null);
  assert.ok(isReveillonSearch("Réveillon") && isReveillonSearch(" reveillon ") && isReveillonSearch("RÉVEILLON"));
  assert.equal(isReveillonSearch("réveillon open bar"), false, "a longer text is a normal search");

  // 2. Home summary: same query as the page (getReveillonEvents for campinas-sp), cached for an hour, never throws.
  const homeService = (getReveillonEvents, cacheCalls = []) => load("lib/services/homeReveillon.ts", {
    "next/cache": { unstable_cache: (fn, key, options) => { cacheCalls.push({ key, options }); return fn; } },
    "@/lib/services/reveillonPage": { getReveillonEvents }, "@/lib/reveillon": reveillon,
  });
  const five = [{ id: "a", priceCents: 15000 }, { id: "b", priceCents: 8000 }, { id: "c" }, { id: "d", priceCents: 9000 }, { id: "e", isFree: false }];
  const asked = [], cacheCalls = [];
  const ok = homeService(async (slug) => { asked.push(slug); return five; }, cacheCalls);
  const first = await ok.homeReveillonSeason(DEC);
  assert.deepEqual(first.ids, ["a", "b", "c", "d", "e"], "same list and order as the Réveillon page");
  assert.equal(first.count, 5);
  assert.match(first.priceLabel, /^a partir de R\$\s80$/, "lowest price from the database");
  assert.deepEqual(asked, ["campinas-sp"], "reuses the Réveillon page query for Campinas");
  assert.equal(cacheCalls[0].options.revalidate, 3600, "cached like the Réveillon page (3600 s)");
  assert.equal((await ok.homeReveillonSeason(DEC)).count, 5);
  assert.equal(asked.length, 1, "second home render reads the memory copy, not the database");
  assert.equal((await ok.homeReveillonSeason(sp("2027-01-01T10:00:00"))).daysLabel, "Feliz 2027!", "01/01 is still the season");
  assert.equal(await ok.homeReveillonSeason(sp("2027-01-02T00:00:00")), null, "the cached list does not keep the season after 01/01");

  const outside = [];
  const notSeason = homeService(async () => { outside.push(1); return [{ id: "a" }]; });
  assert.equal(await notSeason.homeReveillonSeason(sp("2026-12-14T12:00:00")), null);
  assert.equal(outside.length, 0, "outside the season nothing is read");

  const empty = homeService(async () => []);
  assert.equal(await empty.homeReveillonSeason(DEC), null, "0 parties: regular home");

  let failures = 0;
  const failing = homeService(async () => { failures += 1; throw new Error("db down"); });
  assert.equal(await failing.homeReveillonSeason(DEC), null, "database error: regular home, still renders");
  assert.equal(await failing.homeReveillonSeason(DEC), null);
  assert.equal(failures, 2, "a failure is not cached as 0; the next render tries again");

  const slow = homeService(() => new Promise(resolve => setTimeout(() => resolve([{ id: "late" }]), 300)));
  const started = Date.now();
  assert.equal(await slow.homeReveillonSeason(DEC, 50), null, "cold and slow: the home does not wait");
  assert.ok(Date.now() - started < 250, "returned at the timeout");
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.equal((await slow.homeReveillonSeason(DEC, 50)).count, 1, "the refresh finished in the background and serves the next render");

  // 3. Banner: real number, days line, price only when known, button runs the filtered search, click counted.
  const click = function MarketingClickArea() { return null; };
  const classNames = new Proxy({}, { get: (_, key) => String(key) });
  let playing; // The banner's only state (pause/play), kept between renders.
  const useState = initial => { if (playing === undefined) playing = initial; return [playing, next => { playing = typeof next === "function" ? next(playing) : next; }]; };
  const { HomeReveillonBanner } = load("components/MyComponents/home/HomeReveillonBanner.tsx", {
    react: { useState }, "lucide-react": { ArrowRight: "svg", Pause: "pause-icon", Play: "play-icon" }, "@/components/MyComponents/share/MarketingClickArea": { MarketingClickArea: click },
    "@/lib/reveillon": reveillon, "./LuxuryHome.module.css": { __esModule: true, default: classNames }, "react/jsx-runtime": jsxRuntime,
  });
  let opened = 0;
  const banner = HomeReveillonBanner({ season: summary, onOpen: () => { opened += 1; } });
  assert.equal(texts(banner).replace(/\s/g, " "), "31 dezRéveillon em CampinasFaltam 15 dias para a virada2 festas confirmadas · a partir de R$ 80Ver festas de Réveillon ");
  const bannerArea = banner.props.children[1];
  assert.equal(bannerArea.type, click);
  assert.equal(bannerArea.props.metricKey, "reveillon_home_click");
  bannerArea.props.children.props.onClick();
  assert.equal(opened, 1, "the button opens the search");
  assert.equal(bannerArea.props.children.type, "button");
  assert.equal(texts(HomeReveillonBanner({ season: { ...summary, ids: ["a"], count: 1, priceLabel: null }, onOpen() {} })), "31 dezRéveillon em CampinasFaltam 15 dias para a virada1 festa confirmadaVer festas de Réveillon ", "no price: no price part");
  const bannerCss = read("components/MyComponents/home/LuxuryHome.module.css");
  assert.match(bannerCss, /\.seasonBanner \{ --night:226 58% 12%; --gold:42 78% 68%;/, "night tone (navy + gold) only on the banner");
  assert.match(bannerCss, /\.seasonAction \{[^}]*min-height:48px[^}]*background:hsl\(var\(--cta\)\)/, "lime action, 48px touch target");
  assert.match(bannerCss, /@media\(max-width:639px\),\(min-width:1024px\) and \(max-width:1279px\) \{\s+\.seasonBanner \{[^}]*align-items:stretch;[^}]*\}\s+\.seasonActionArea,\.seasonAction \{ width:100%; \}\s+\.seasonScene \{ inset:0 0 auto;[^}]*height:84px; \}/, "phones and 1024-1279: scene band on top, full-width button");
  assert.doesNotMatch(bannerCss, /promoBar/, "the old strip bar is gone");

  // 3b. Night scene ("O céu da virada"): one firework per confirmed party (up to 6), decorative, pausable, still with reduced motion.
  const nodes = (node, match) => !node || typeof node !== "object" ? [] : Array.isArray(node) ? node.flatMap(child => nodes(child, match)) : [...(match(node) ? [node] : []), ...nodes(node.props?.children, match)];
  const byClass = (tree, name) => nodes(tree, node => node.props?.className === name);
  const renderBanner = (count, onOpen = () => {}) => HomeReveillonBanner({ season: { ...summary, count }, onOpen });
  for (const [count, shown] of [[1, 1], [2, 2], [5, 5], [6, 6], [14, 6]]) {
    const fireworks = byClass(renderBanner(count), "seasonFirework");
    assert.equal(fireworks.length, shown, `${count} parties: ${shown} fireworks`);
    assert.deepEqual(fireworks.map(firework => firework.props.style["--i"]), [...Array(shown).keys()], "launched one after another");
  }
  const [scene] = byClass(renderBanner(5), "seasonScene");
  assert.equal(scene.props["aria-hidden"], "true", "the scene is decorative");
  assert.equal(texts(scene), "", "no text in the scene");
  assert.equal(nodes(scene, node => node.type === "button").length, 0, "nothing focusable inside aria-hidden");
  let sceneOpened = 0;
  const toggleOf = tree => byClass(tree, "seasonToggle")[0];
  const before = renderBanner(5, () => { sceneOpened += 1; });
  assert.equal(toggleOf(before).type, "button");
  assert.equal(toggleOf(before).props["aria-label"], "Pausar animação");
  assert.equal(scene.props["data-playing"], true);
  assert.equal(nodes(byClass(before, "seasonActionArea")[0], node => node.props?.className === "seasonToggle").length, 0, "the toggle is outside the click metric");
  toggleOf(before).props.onClick();
  const paused = renderBanner(5);
  assert.equal(toggleOf(paused).props["aria-label"], "Retomar animação");
  assert.equal(byClass(paused, "seasonScene")[0].props["data-playing"], false);
  assert.equal(byClass(paused, "seasonFirework").length, 5, "paused: every firework stays in the picture");
  toggleOf(paused).props.onClick();
  assert.equal(toggleOf(renderBanner(5)).props["aria-label"], "Pausar animação", "resumes");
  assert.equal(sceneOpened, 0, "pausing does not open the search");

  // Motion runs only while playing and without reduced motion; the styles outside it are the finished still picture.
  const bannerTree = require("postcss").parse(bannerCss), seasonKeyframes = new Map(), seasonMotion = [];
  bannerTree.walkAtRules("keyframes", at => { if (at.params.startsWith("season")) { const props = new Set(); at.walkDecls(decl => props.add(decl.prop)); seasonKeyframes.set(at.params, [...props].sort()); } });
  assert.deepEqual([...seasonKeyframes.keys()], ["seasonRise", "seasonBurst", "seasonSpark"]);
  for (const [name, props] of seasonKeyframes) assert.deepEqual(props, ["opacity", "transform"], `@keyframes ${name}: only transform and opacity`);
  bannerTree.walkRules(/\.season/, rule => rule.walkDecls(/^animation/, decl => seasonMotion.push({ selector: rule.selector, value: decl.value, media: rule.parent.params })));
  assert.equal(seasonMotion.length, 3);
  for (const { selector, value, media } of seasonMotion) {
    assert.equal(media, "(prefers-reduced-motion:no-preference)", `${selector}: still with reduced motion`);
    assert.ok(selector.startsWith('.seasonScene[data-playing="true"] '), `${selector}: still when paused`);
    assert.match(value, /^season\w+ 8s .*calc\(var\(--i\)\*\.8s \+ \.6s\) infinite both$/, "8 s cycle, one launch every .8 s");
  }
  assert.match(bannerCss, /\.seasonRocket \{[^}]*opacity:0;/, "still picture: rockets hidden");
  bannerTree.walkRules(/\.season(Rays|Dots|Firework)/, rule => { if (!/prefers/.test(rule.parent.params || "")) rule.walkDecls(/^(opacity|visibility|display)$/, () => assert.fail(`${rule.selector}: bursts stay visible in the still picture`)); });
  assert.match(bannerCss, /\.seasonScene \{[^}]*pointer-events:none;/);
  assert.match(bannerCss, /\.seasonToggle \{[^}]*width:44px; height:44px;/, "44px touch target");
  assert.match(bannerCss, /\.seasonToggle:focus-visible \.seasonToggleIcon \{ outline:2px solid hsl\(var\(--gold\)\)/, "visible focus ring");
  assert.match(bannerCss, /@media\(prefers-reduced-motion:reduce\) \{[^@]*\.seasonToggle \{ display:none; \}/, "nothing to pause with reduced motion");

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
  assert.equal(marketing.MARKETING_METRIC_KEYS.indexOf("reveillon_home_click"), 13, "keeps its position (cookie names use the position)");
  assert.equal(marketing.MARKETING_METRIC_KEYS.indexOf("weekend_share"), 12, "older keys keep their position");
  assert.equal(marketing.MARKETING_THROTTLE_MS.reveillon_home_click, 60_000);
  assert.match(read("prisma/schema.prisma"), /model MarketingMetric \{\s+day\s+String\s+key\s+String/, "key is free text: no migration");
  assert.match(read("lib/services/growthFunnel.ts"), /row\.key === "reveillon_home_click"\) campaigns\.reveillonHomeClicks \+= row\.count/);
  // Home "No mapa esta semana" counters: appended after drawer_route_click, older positions unchanged, shown in the panel.
  const homeMapKeys = [["home_map_view", "homeMapViews"], ["home_map_open", "homeMapOpens"], ["home_map_pin_click", "homeMapPinClicks"], ["home_map_event_click", "homeMapEventClicks"], ["home_map_route_click", "homeMapRouteClicks"], ["home_map_copy_click", "homeMapCopyClicks"], ["home_map_full_click", "homeMapFullClicks"]];
  assert.equal(marketing.MARKETING_METRIC_KEYS.indexOf("drawer_route_click"), 17, "older keys keep their position");
  assert.deepEqual(marketing.MARKETING_METRIC_KEYS.slice(18), homeMapKeys.map(([key]) => key), "new keys at the end");
  assert.equal(marketing.MARKETING_METRIC_KEYS.at(-1), "home_map_full_click");
  assert.equal(marketing.MARKETING_THROTTLE_MS.home_map_view, 3_600_000, "1 per hour");
  for (const [key, field] of homeMapKeys) {
    if (key !== "home_map_view") assert.equal(marketing.MARKETING_THROTTLE_MS[key], 60_000, `${key}: 1 per minute`);
    assert.match(read("lib/services/growthFunnel.ts"), new RegExp(`row\\.key === "${key}"\\) campaigns\\.${field} \\+= row\\.count`), key);
    assert.match(read("components/MyComponents/admin/GrowthPanel.tsx"), new RegExp(`data\\.campaigns\\.${field}`), field);
  }

  // 5. Home wiring: season in parallel with the catalog; banner under the title; title, carousel, chip, numbers and search.
  const home = read("app/page.tsx");
  assert.match(home, /Promise\.all\(\[loadInitialEvents\(\), homeReveillonSeason\(\)\]\)/);
  assert.match(home, /<HomeDiscoveryClient initialEvents=\{initialEvents\} reveillon=\{reveillon\} \/>/);
  const lux = read("components/MyComponents/home/LuxuryHomePresentation.tsx");
  assert.match(lux, /\{reveillon \? "Onde você vai" : "Descubra o que"\}/);
  assert.match(lux, /<span className=\{styles\.heroHighlight\}>\{reveillon \? "virar o ano" : "perto"\}<svg/, "same lime highlight as \"perto\"");
  assert.match(lux, /<\/h1>\s*\{reveillon && <HomeReveillonBanner season=\{reveillon\} onOpen=\{openReveillon\} \/>\}/, "banner right below the title");
  assert.match(lux, /const openReveillon = \(\) => onQuickSearch\(\{ location: REVEILLON_SEARCH, period: "todos", category: "" \}\);/);
  assert.match(lux, /onSeason=\{reveillon \? openReveillon : undefined\}/, "\"Réveillon\" chip in Explore por categoria");
  assert.match(lux, /const heroSuggestions = reveillonSlides\.length \? \[\.\.\.reveillonSlides, \.\.\.regularHero\.filter/, "parties open the carousel");
  assert.match(lux, /season=\{reveillon \? \{ count: reveillon\.count, priceLabel: reveillon\.priceLabel \} : undefined\}/);
  assert.match(lux, /greeting\.charAt\(0\)\.toLocaleLowerCase\("pt-BR"\) \+ greeting\.slice\(1\)/, "\"Ana, a noite…\"");
  const hero = read("components/MyComponents/home/HeroDiscovery.tsx");
  assert.match(hero, /\{onSeason && <li><button type="button" className=\{styles\.categoryChip\} onClick=\{onSeason\}><PartyPopper size=\{18\} aria-hidden="true" \/>Réveillon<\/button><\/li>\}/);
  assert.match(hero, /label: `\$\{season\.count === 1 \? "festa" : "festas"\} de Réveillon\$\{season\.priceLabel \? ` · \$\{season\.priceLabel\}` : ""\}`/, "numbers: N festas de Réveillon · a partir de R$ X");
  assert.match(hero, /activeSeason && <span className=\{styles\.seasonBadge\}><Moon size=\{14\} aria-hidden="true" \/>Réveillon<\/span>/, "carousel badge");
  assert.match(hero, /\{activeSeason && season \? <><Moon size=\{14\} aria-hidden="true" \/><span>\{season\.daysLabel\}<\/span><\/> : reason \?/, "days line replaces the reason");
  assert.match(read("components/MyComponents/home/HeroDiscovery.module.css"), /\.slide\[data-season="reveillon"\] \.panel \{ background:hsl\(var\(--night\)\);/, "night tone only on the season slides");
  const client = read("components/MyComponents/home/HomeDiscoveryClient.tsx");
  assert.match(client, /<LuxuryHomePresentation reveillon=\{reveillon\}/);
  assert.match(client, /\(seasonQuery && reveillonIds\.has\(event\.id\)\)/, "the Réveillon search lists every counted party");
  assert.match(client, /seasonExample=\{reveillon \? "Réveillon com open bar" : undefined\} seasonPlace=\{reveillon\?\.cityName\}/);
  const aiSrc = read("components/MyComponents/ai/EventMapAiSearch.tsx");
  const aiCss = read("components/MyComponents/ai/EventMapAiSearch.module.css");
  assert.match(aiSrc, /shownExample === 0 && <span className=\{styles\.examplePlace\}> em \{seasonPlace\}<\/span>/, "cidade só no exemplo da temporada");
  assert.match(aiCss, /@media\(max-width:479px\) \{ \.example \.examplePlace \{ display:none; \} \}/, "375px: exemplo sem reticências");
  assert.ok(!fs.existsSync("components/MyComponents/home/HomeReveillonStrip.tsx"), "the small strip was replaced by the banner");

  // 6. "Eventos por cidade" → /cidades (the index exists), at the end of the home, not in the top menu.
  assert.ok(fs.existsSync("app/cidades/page.tsx"), "/cidades index page exists");
  assert.match(lux, /<nav aria-label="Eventos por cidade" className=\{styles\.cityLinks\}><Link href="\/cidades" className=\{styles\.sectionLink\}>Eventos por cidade <ArrowRight/);
  const lastSection = lux.slice(lux.lastIndexOf("styles.mapIntro"));
  assert.ok(lastSection.includes('href="/cidades"'), "link lives in the last block of the home presentation");
  for (const file of ["lib/reveillon.ts", "lib/services/homeReveillon.ts", "components/MyComponents/home/HomeReveillonBanner.tsx", "components/MyComponents/share/MarketingClickArea.tsx"]) {
    assert.doesNotMatch(read(file), /\bany\b|process\.env/, `${file}: no any, no secrets`);
  }

  console.log("PASS verify-descoberta: Réveillon season 15/12-01/01 in São Paulo time, days line, real price, 0 parties, cache and timeout, banner, title, carousel, chip, numbers, consent-only click, one firework per party with pause and reduced motion, /cidades link.");
})().catch(error => { console.error(error); process.exit(1); });
