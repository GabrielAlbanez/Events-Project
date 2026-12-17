// Home intro: once-per-tab flag (inline head script), CSS entrance and stats count-up.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
function load(file) {
  const module = { exports: {} };
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function("module", "exports", "require", js)(module, module.exports, require);
  return module.exports;
}

const intro = load("lib/homeIntro.ts");

function run(pathname, storage) {
  const attributes = new Map();
  const timers = [];
  const documentElement = { setAttribute: (key, value) => attributes.set(key, value), removeAttribute: key => attributes.delete(key), getAttribute: key => attributes.get(key) ?? null };
  const window = { location: { pathname } };
  new Function("window", "document", "sessionStorage", "setTimeout", intro.homeIntroScript)(window, { documentElement }, storage, (fn, ms) => timers.push({ fn, ms }));
  return { attributes, timers };
}
function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data };
}

// 1) Once per tab, home only, storage failures tolerated.
assert.equal(intro.HOME_INTRO_ATTRIBUTE, "data-home-intro");
assert.equal(intro.HOME_INTRO_STORAGE_KEY, "eventmap:home-intro");
assert.equal(intro.HOME_INTRO_CLEAR_MS, 2000);
const storage = memoryStorage();
const first = run("/", storage);
assert.equal(first.attributes.get("data-home-intro"), "play", "first home view plays the intro");
assert.ok(storage.data.has("eventmap:home-intro"), "the tab remembers the intro played");
assert.equal(first.timers.length, 1);
assert.equal(first.timers[0].ms, 2000);
first.timers[0].fn();
assert.equal(first.attributes.has("data-home-intro"), false, "the mark is removed after the intro");
assert.equal(run("/", storage).attributes.has("data-home-intro"), false, "same tab: no replay (reload or back/forward)");
assert.equal(run("/salvos", memoryStorage()).attributes.has("data-home-intro"), false, "other pages never play it");
const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
assert.equal(run("/", broken).attributes.get("data-home-intro"), "play", "blocked storage still plays and does not throw");
assert.match(read("app/layout.tsx"), /dangerouslySetInnerHTML=\{\{ __html: homeIntroScript \}\}/, "layout injects the script in <head>");

// 2) CSS entrance: keyframes run only under the play mark, never without it, never with reduced motion.
const postcss = require("postcss");
const PLAY = ':global(html[data-home-intro="play"])';
const EASE = "cubic-bezier(.22,1,.36,1)";
const ALLOWED_KEYFRAME_PROPS = new Set(["transform", "opacity", "clip-path", "stroke-dashoffset"]);
const isReduced = rule => rule.parent && rule.parent.type === "atrule" && rule.parent.name === "media" && /prefers-reduced-motion:\s*reduce/.test(rule.parent.params);
function introCss(file) {
  const tree = postcss.parse(read(file));
  const keyframes = new Map();
  tree.walkAtRules("keyframes", at => {
    const props = new Set();
    at.walkDecls(decl => props.add(decl.prop));
    keyframes.set(at.params, props);
  });
  const animated = [], reduced = [], outside = [];
  tree.walkRules(rule => {
    if (rule.parent.type === "atrule" && rule.parent.name === "keyframes") return;
    rule.walkDecls(/^animation/, decl => {
      const entry = { selectors: rule.selectors.map(selector => selector.replace(/\s+/g, " ").trim()), value: decl.value, prop: decl.prop };
      // The Réveillon fireworks loop (pausable) is not part of the intro: allowed only while playing and without reduced motion.
      if (entry.selectors.every(selector => selector.startsWith('.seasonScene[data-playing="true"] ')) && rule.parent.params === "(prefers-reduced-motion:no-preference)") return;
      if (isReduced(rule)) reduced.push(entry);
      else if (entry.selectors.every(selector => selector.startsWith(PLAY + " "))) animated.push(entry);
      else outside.push(entry);
    });
  });
  for (const [name, props] of keyframes) for (const prop of props) assert.ok(ALLOWED_KEYFRAME_PROPS.has(prop), `${file}: @keyframes ${name} animates only transform/opacity/clip-path/stroke-dashoffset (found ${prop})`);
  assert.deepEqual(outside, [], `${file}: no animation outside the play selector, so pages render static without the mark`);
  assert.ok(animated.length > 0, `${file}: animates under ${PLAY}`);
  for (const { selectors, value } of animated) {
    const name = value.split(/\s+/).find(token => keyframes.has(token));
    assert.ok(name, `${selectors[0]}: uses a keyframe defined in ${file}`);
    assert.match(value, /\bboth\b/, `${selectors[0]}: fill-mode both lives inside the play selector`);
    assert.ok(value.includes(EASE), `${selectors[0]}: uses the shared ease ${EASE}`);
  }
  const reducedSelectors = new Set(reduced.filter(entry => entry.value === "none").flatMap(entry => entry.selectors));
  for (const { selectors } of animated) for (const selector of selectors) assert.ok(reducedSelectors.has(selector), `${file}: reduced motion turns off ${selector}`);
  return { keyframes, animated, tree };
}
const seconds = value => { const times = value.match(/(-?[\d.]+)(m?s)\b/g) || []; return times.map(time => time.endsWith("ms") ? parseFloat(time) / 1000 : parseFloat(time)); };
function stepRule(css, fragment) {
  const found = css.animated.find(entry => entry.selectors.some(selector => selector.includes(fragment)));
  assert.ok(found, `animation rule for ${fragment}`);
  const [duration, delay = 0] = seconds(found.value);
  return { ...found, duration, delay, name: found.value.split(/\s+/).find(token => css.keyframes.has(token)) };
}
const near = (actual, expected, label) => assert.ok(expected === 0 ? actual <= .1 : Math.abs(actual - expected) <= expected * .2 + 1e-9, `${label}: starts near ${expected}s (got ${actual}s)`);

const homeCss = introCss("components/MyComponents/home/LuxuryHome.module.css");
const title = [1, 2, 3].map(line => stepRule(homeCss, `[data-intro-step="title-${line}"]`));
near(title[0].delay, .1, "title line 1");
assert.ok(title[0].delay < title[1].delay && title[1].delay < title[2].delay, "title lines rise one after the other");
const underline = stepRule(homeCss, ".heroHighlight path");
near(underline.delay, .5, "underline");
assert.ok(homeCss.keyframes.get(underline.name).has("stroke-dashoffset"), "the underline draws with stroke-dashoffset");
near(stepRule(homeCss, '[data-intro-step="search"]').delay, .6, "search and chips");
const showcase = stepRule(homeCss, '[data-intro-step="showcase"]');
near(showcase.delay, .7, "showcase");
assert.ok(homeCss.keyframes.get(showcase.name).has("transform"), "the showcase rotates in");
let showcaseFrom = "";
homeCss.tree.walkAtRules("keyframes", at => { if (at.params === showcase.name) at.walkRules(rule => { if (rule.selector === "from" || rule.selector === "0%") rule.walkDecls("transform", decl => { showcaseFrom = decl.value; }); }); });
assert.match(showcaseFrom, /rotate\(-6deg\)/, "the showcase starts at about -6 degrees");
near(stepRule(homeCss, '[data-intro-step="stats"]').delay, 1, "stats");
for (const entry of homeCss.animated) { const [duration, delay = 0] = seconds(entry.value); assert.ok(delay + duration <= 1.6, `${entry.selectors[0]}: ends within the ~1.2 s sequence (${delay + duration}s)`); }
const greeting = stepRule(homeCss, ".greeting");
assert.deepEqual([...homeCss.keyframes.get(greeting.name)], ["opacity"], "the greeting only fades, its text arrives after mount");
let greetingMinHeight = false;
homeCss.tree.walkRules(".hero .greeting", rule => rule.walkDecls("min-height", () => { greetingMinHeight = true; }));
assert.ok(greetingMinHeight, "the greeting keeps its min-height");

const headerCss = introCss("components/MyComponents/SiteHeader.module.css");
const header = stepRule(headerCss, ".header");
assert.deepEqual(header.selectors, [`${PLAY} .header`], "the header animates only under the play mark");
near(header.delay, 0, "header");

const presentation = read("components/MyComponents/home/LuxuryHomePresentation.tsx");
const hero = presentation.slice(presentation.indexOf("<section ref={heroRef}"), presentation.indexOf("</section>"));
assert.ok(hero.length > 0, "hero section found");
assert.doesNotMatch(hero, /initial="rest"|animate="visible"|variants=\{/, "the first fold no longer waits for hydration to reveal");
for (const step of ["title-1", "title-2", "title-3", "underline", "search", "showcase", "stats"]) assert.equal(hero.split(`data-intro-step="${step}"`).length - 1, 1, `hero marks ${step} once`);
assert.match(hero, /className=\{styles\.greeting\}/, "the greeting keeps its class (and min-height)");
assert.match(hero, /<path[^>]*pathLength="1"[^>]*data-intro-step="underline"|<path[^>]*data-intro-step="underline"[^>]*pathLength="1"/, "the underline path is normalised for the dash animation");
assert.ok((presentation.match(/whileInView="visible"/g) || []).length >= 4, "sections below the hero keep whileInView");

// 3) Stats count-up: pure easing, final values on the server and whenever the intro is off.
assert.equal(typeof intro.countUpValue, "function", "countUpValue is exported");
assert.equal(intro.countUpValue(18, 0, 700), 0);
assert.equal(intro.countUpValue(18, 700, 700), 18);
assert.equal(intro.countUpValue(18, 5000, 700), 18);
const half = intro.countUpValue(3, 350, 700);
assert.ok(Number.isInteger(half) && half >= 1 && half <= 3, `countUpValue(3, 350, 700) is an integer in [1, 3] (got ${half})`);
assert.equal(intro.countUpValue(18, 100, 0), 18, "zero duration shows the target");

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const Module = require("node:module");
const passthrough = new Proxy({}, { get: (_target, tag) => function Motion({ initial, animate, exit, variants, transition, drag, dragConstraints, dragElastic, onDragStart, onDragEnd, children, ...props }) { return React.createElement(tag, props, children); } });
const componentStubs = {
  "framer-motion": { m: passthrough, motion: passthrough, LazyMotion: ({ children }) => children, AnimatePresence: ({ children }) => children },
  "next/link": { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { ...props, href }, children) },
  "next/image": { __esModule: true, default: ({ fill, priority, unoptimized, ...props }) => React.createElement("img", props) },
  "@/components/ui/select": { Select: ({ children }) => children, SelectContent: ({ children }) => children, SelectItem: ({ children }) => children, SelectTrigger: ({ children }) => children, SelectValue: () => null },
};
const componentCache = new Map();
function loadComponent(filename) {
  if (componentCache.has(filename)) return componentCache.get(filename).exports;
  if (filename.endsWith(".css")) return { __esModule: true, default: new Proxy({}, { get: (_target, name) => name }) };
  const loaded = { exports: {} };
  componentCache.set(filename, loaded);
  const localRequire = Module.createRequire(filename);
  const requireSource = request => {
    if (componentStubs[request]) return componentStubs[request];
    if (!request.startsWith(".") && !request.startsWith("@/")) return localRequire(request);
    const base = request.startsWith("@/") ? path.join(root, request.slice(2)) : path.resolve(path.dirname(filename), request);
    const resolved = [base, base + ".tsx", base + ".ts", path.join(base, "index.ts")].find(file => fs.existsSync(file) && fs.statSync(file).isFile());
    if (!resolved) throw new Error(`Cannot resolve ${request} from ${filename}`);
    return loadComponent(resolved);
  };
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", compiled)(requireSource, loaded, loaded.exports);
  return loaded.exports;
}
const { HeroStats } = loadComponent(path.join(root, "components/MyComponents/home/HeroDiscovery.tsx"));
const categories = ["Música", "Teatro", "Esporte"];
const statEvents = Array.from({ length: 18 }, (_, index) => ({ id: `intro-${index}`, nome: `Evento ${index}`, dataInicio: "2099-06-01", dataFim: "2099-06-01", startTime: "18:00", timezone: "America/Sao_Paulo", status: "PUBLISHED", category: categories[index % 3] }));
const renderStats = () => renderToStaticMarkup(React.createElement(HeroStats, { events: statEvents, loading: false, loadError: false }));
const statsOff = renderStats();
assert.match(statsOff, /<strong>18<\/strong>/, "intro off: the event figure shows its final value");
assert.match(statsOff, /<strong>3<\/strong>/, "intro off: the category figure shows its final value");
assert.doesNotMatch(statsOff, /<strong>0<\/strong>/, "no zero flash");
global.document = { documentElement: { getAttribute: name => (name === "data-home-intro" ? "play" : null) } };
try {
  assert.equal(intro.isHomeIntroPlaying(), true);
  const statsServer = renderStats();
  assert.match(statsServer, /<strong>18<\/strong>/, "server render shows final values even while the intro mark is present");
  assert.doesNotMatch(statsServer, /<strong[^>]*>(?:<span[^>]*>)?0</, "server render never starts the count at zero");
} finally { delete global.document; }
const discovery = read("components/MyComponents/home/HeroDiscovery.tsx");
assert.match(discovery, /isHomeIntroPlaying\(\)/, "count-up runs only while the intro plays");
assert.match(discovery, /prefers-reduced-motion: reduce/, "count-up respects reduced motion");
assert.match(discovery, /requestAnimationFrame\(/, "count-up uses requestAnimationFrame");
assert.match(discovery, /cancelAnimationFrame\(/, "count-up cancels its frame on unmount");
assert.match(discovery, /<span className="sr-only">\{formatFigure\(value\)\}<\/span><span aria-hidden="true">\{formatFigure\(countUpValue\(/, "assistive technology reads the final figure; the animated digits are hidden");

console.log("PASS home intro: once-per-tab flag, CSS-only first-fold entrance under the play mark (reduced motion off), and stats count-up with final values on the server.");
