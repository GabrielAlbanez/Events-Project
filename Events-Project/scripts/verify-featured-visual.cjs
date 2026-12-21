// Offline checks for the paid-highlight ("Destaque") visual system: the sponsored label stays on every featured
// surface, loops respect prefers-reduced-motion and pause off-screen, the map stays static, the event page fails
// safe, the home spotlight does not repeat events, and organizers get a "Normal x Com destaque" preview.
// Components render for real with framework stubs; no database, network or server.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const has = (source, pattern, message) => assert.match(source, pattern, message);
const lacks = (source, pattern, message) => assert.doesNotMatch(source, pattern, message);
const SPONSORED = 'aria-label="Evento em destaque patrocinado"';

// ---------- Loader: real components, framework boundaries stubbed ----------
let suggestions = [];
const motion = new Proxy({}, { get: (_target, tag) => React.forwardRef(function Motion(props, ref) {
  const { initial, animate, exit, variants, whileInView, viewport, whileHover, whileTap, transition, drag, dragConstraints, dragElastic, dragMomentum, onDragStart, onDragEnd, layout, children, ...dom } = props;
  return React.createElement(tag, { ...dom, ref }, children);
}) });
const stubs = {
  "next-auth/react": { useSession: () => ({ status: "unauthenticated", data: null }) },
  "framer-motion": { motion, m: motion, LazyMotion: ({ children }) => children, AnimatePresence: ({ children }) => children, useReducedMotion: () => true, useScroll: () => ({}), useSpring: (value) => value, useTransform: () => 0 },
  "next/link": { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { ...props, href }, children) },
  "next/image": { __esModule: true, default: ({ fill, priority, unoptimized, ...props }) => React.createElement("img", props) },
};
const cache = new Map();
function load(filename, extra = {}) {
  if (cache.has(filename)) return cache.get(filename).exports;
  if (filename.endsWith(".css")) return { __esModule: true, default: new Proxy({}, { get: (_target, name) => name }) };
  const loaded = { exports: {} };
  cache.set(filename, loaded);
  const localRequire = Module.createRequire(filename);
  const requireSource = (request) => {
    if (Object.hasOwn(extra, request)) return extra[request];
    if (stubs[request]) return stubs[request];
    if (request === "./useLoggedHomeData") return { useLoggedHomeData: () => ({ suggestions: suggestions.map((event) => ({ event, reason: "Próximo evento publicado" })), saved: [], agendaLoading: false, agendaError: false, recommendationsError: false }) };
    if (!request.startsWith(".") && !request.startsWith("@/")) return localRequire(request);
    const base = request.startsWith("@/") ? path.join(root, request.slice(2)) : path.resolve(path.dirname(filename), request);
    const resolved = [base, base + ".tsx", base + ".ts", path.join(base, "index.ts")].find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
    if (!resolved) throw new Error(`Cannot resolve ${request} from ${filename}`);
    return load(resolved);
  };
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", compiled)(requireSource, loaded, loaded.exports);
  return loaded.exports;
}
const component = (file) => load(path.join(root, file));
const event = (id, extra = {}) => ({ id, nome: `Evento ${id}`, banner: "", carrossel: [], descricao: "Evento fictício do teste", dataInicio: "2099-06-01", dataFim: "2099-06-01", startTime: "18:00", endTime: "20:00", timezone: "America/Sao_Paulo", status: "PUBLISHED", validate: true, category: "Música", endereco: "Local de teste", user: null, linkParaCompra: "", isFree: true, ...extra });

function checkBadge() {
  const source = read("components/MyComponents/FeaturedBadge.tsx");
  has(source, new RegExp(SPONSORED), "badge keeps the sponsored accessible name");
  has(source, /<span aria-hidden="true">Destaque<\/span>/, "visible \"Destaque\" text");
  has(source, /bg-cta/, "lime CTA token");
  const { FeaturedBadge } = component("components/MyComponents/FeaturedBadge.tsx");
  for (const tone of ["lime", "ink"]) {
    const html = renderToStaticMarkup(React.createElement(FeaturedBadge, { tone }));
    assert.ok(html.includes(SPONSORED) && html.includes('role="note"') && />Destaque</.test(html), `${tone} badge renders label and text`);
  }
  const { FeaturedTag } = component("components/MyComponents/home/discoveryVisuals.tsx");
  const tag = renderToStaticMarkup(React.createElement(FeaturedTag, { className: "absolute" }));
  assert.ok(tag.includes(SPONSORED) && tag.includes(">Destaque<"), "FeaturedTag is the shared badge");
}

function checkEverySurfaceLabelled() {
  const sites = {
    "components/MyComponents/home/LuxuryHomePresentation.tsx": [/event\.featured && <FeaturedBadge/],
    "components/MyComponents/home/HeroDiscovery.tsx": [/active\.featured && <FeaturedRing[^]*?active\.featured && <FeaturedBadge/],
    "components/MyComponents/home/HomeDiscoveryClient.tsx": [/event\.featured && <FeaturedTag className="absolute left-1\.5 top-1\.5" \/>/, /event\.featured && <FeaturedTag className="absolute left-3 top-3" \/>/],
    "components/MyComponents/TableEventsClient.tsx": [/event\.featured && <FeaturedBadge tone="ink"/, /event\.featured && <FeaturedBadge className="absolute left-1\.5/],
    "components/MyComponents/Map.tsx": [/tag === "featured" && <FeaturedBadge/, /cardEvent\.featured && <FeaturedBadge/],
    "app/eventos/[id]/page.tsx": [/featured && <FeaturedBadge/],
    "components/MyComponents/featured/FeaturedSpotlight.tsx": [/<FeaturedBadge tone="ink"/, /Evento em destaque patrocinado: /],
    "components/MyComponents/featured/FeaturedPreview.tsx": [/featured && <FeaturedBadge tone="ink" \/>/],
  };
  for (const [file, patterns] of Object.entries(sites)) {
    const source = read(file);
    for (const pattern of patterns) has(source, pattern, `${file}: featured surface keeps the sponsored badge`);
    // A ring or glow never appears without the label in the same file.
    if (/FeaturedRing|featuredSurface/.test(source)) has(source, /<Featured(Badge|Tag)\b/, `${file}: ring/glow always paired with the badge`);
  }
  // No hand-made featured pills left: any role="note" about a highlight must carry the sponsored name.
  const scan = (dir) => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? scan(path.join(dir, entry.name)) : /\.tsx$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  for (const file of [...scan("components"), ...scan("app")]) {
    const source = read(file);
    for (const match of source.matchAll(/<span role="note"[^>]*>/g)) {
      if (/destaque/i.test(match[0])) assert.ok(match[0].includes(SPONSORED), `${file}: highlight note keeps the sponsored label`);
    }
  }
  // Hero: only paid highlights are called "Destaque"; other slides are plain suggestions.
  lacks(read("components/MyComponents/home/HeroDiscovery.tsx"), />Em destaque<\/span>/, "hero no longer labels unpaid events as highlights");
}

function checkMotion() {
  const css = read("components/MyComponents/featured/featured.module.css");
  has(css, /@property --featured-angle/, "angle registered for the gradient rotation");
  // Every animation declaration lives inside the no-preference block.
  const start = css.indexOf("@media (prefers-reduced-motion: no-preference)");
  assert.ok(start > 0, "animations are opt-in by prefers-reduced-motion: no-preference");
  let depth = 0, end = -1;
  for (let index = css.indexOf("{", start); index < css.length; index++) {
    if (css[index] === "{") depth++;
    else if (css[index] === "}" && --depth === 0) { end = index; break; }
  }
  const outside = css.slice(0, start) + css.slice(end + 1);
  lacks(outside.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ""), /animation(-name)?\s*:/, "no animation outside the motion-allowed block");
  has(css, /@media \(prefers-reduced-motion: reduce\)/, "reduced motion handled explicitly");
  assert.equal((css.match(/infinite/g) || []).length, 1, "only the ring loops");
  has(css, /\.ring\[data-motion="on"\] \{[^}]*animation-play-state: paused;/, "ring paused by default");
  has(css, /\.ring\[data-motion="on"\]\[data-inview="true"\] \{\s*animation-play-state: running;/, "ring runs only on screen");
  has(css, /featured-sweep 1\.4s [^;]* 1 both/, "badge shine sweeps once, never loops");
  lacks(css, /\b(width|height|top|left|margin|padding)\s*:[^;]*;\s*\}\s*@keyframes|@keyframes[^}]*\b(width|height|top|left)\b/, "keyframes animate only transform/opacity/angle");
  const ring = read("components/MyComponents/featured/FeaturedRing.tsx");
  has(ring, /new IntersectionObserver/, "ring observes visibility");
  has(ring, /observer\.disconnect\(\)/, "observer cleaned up");
  has(ring, /aria-hidden="true"/, "ring is decorative");
  const spotlight = read("components/MyComponents/featured/FeaturedSpotlight.tsx");
  has(spotlight, /prefers-reduced-motion: reduce\)"\)\.matches/, "spotlight reads reduced motion");
  has(spotlight, /behavior: reduced\(\) \? "auto" : "smooth"/, "spotlight scroll is instant with reduced motion");
  has(spotlight, /resize\.disconnect\(\)/); has(spotlight, /removeEventListener\("scroll"/);
}

function checkMapStatic() {
  const map = read("components/MyComponents/Map.tsx");
  lacks(map, /FeaturedRing|featuredSurface|featuredZoom|featured\.module\.css|FeaturedSpotlight/, "no looping featured effect on the map");
  lacks(map, /<animate|animateTransform|animate-(pulse|ping|bounce)/, "no SVG/CSS animation on the map");
  assert.equal((map.match(/animate-spin/g) || []).length, 1, "only the existing loading spinner spins");
  for (const name of ["FEATURED_EVENT_MARKER_ICON =", "FEATURED_PIN_SEAL =", "FEATURED_PIN_HALO ="]) {
    const line = map.slice(map.indexOf(name)).split("\n")[0];
    assert.ok(line.length > name.length, name + " defined");
    lacks(line, /animate|Animation|keyframes/i, name + " is static");
  }
  has(map, /variant === "featured" \|\| selected \? \[46, 55\]/, "featured pin keeps its size (anchor math unchanged)");
  has(map, /const pinHeight = event\.id === selectedId \|\| event\.featured \? 55/, "pinHeight comment/math unchanged");
  has(map, /width="34" height="44" viewBox="0 0 28 36"/, "fallback featured pin keeps its size");
  has(map, /const ring = variant === "featured" \? "#C7F34A"/);
}

async function checkDetailFailSafe() {
  const page = read("app/eventos/[id]/page.tsx");
  has(page, /!preview && event\.status === "PUBLISHED" \? isEventFeatured\(event\.id\)\.catch\(\(\) => false\) : Promise\.resolve\(false\)/, "only public published pages ask, and errors mean not featured");
  lacks(page, /FeaturedRing|featuredSurface/, "the event page marks the highlight with the chip only: no ring around the page");
  const prismaFailing = { eventPromotion: { findMany: async () => { throw new Error("db down"); } } };
  const prismaOk = { eventPromotion: { findMany: async ({ where }) => where.eventId.in.includes("live") ? [{ eventId: "live" }] : [] } };
  const loadQueries = (prisma) => {
    const module = { exports: {} };
    const output = ts.transpileModule(read("lib/eventQueries.ts"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    const deps = { react: { cache: (fn) => fn }, "@prisma/client": { Prisma: {} }, "@/lib/prisma": { __esModule: true, default: prisma }, "@/lib/eventImageUrl": { normalizeEventImages: (value) => value }, "@/types": {}, "@/lib/promotions": { prioritizeFeatured: (items) => items } };
    new Function("require", "module", "exports", output)((name) => { if (Object.hasOwn(deps, name)) return deps[name]; throw new Error("unmocked " + name); }, module, module.exports);
    return module.exports;
  };
  assert.equal(await loadQueries(prismaFailing).isEventFeatured("live"), false, "database error -> not featured");
  assert.equal(await loadQueries(prismaOk).isEventFeatured("live"), true, "running highlight -> featured");
  assert.equal(await loadQueries(prismaOk).isEventFeatured("other"), false, "no highlight -> not featured");
}

function checkPreview() {
  const panel = read("components/MyComponents/promotions/PromoteEventPanel.tsx");
  has(panel, /<FeaturedComparison className="mt-4" event=\{preview \?\? \{ nome: overview\.event\.nome \}\} \/>/, "organizer sees normal vs destaque with their event");
  const route = read("app/(private)/myEvents/[id]/destaque/page.tsx");
  has(route, /try \{\s*const event = await getPublicEvent\(id\);/, "preview data loaded server-side");
  has(route, /catch \{\s*return null;/, "preview data is optional");
  const organizers = read("app/(publicRoutes)/para-organizadores/page.tsx");
  has(organizers, /<FeaturedComparison event=\{\{ nome: "Seu evento aqui"/, "sales page shows the comparison");
  has(organizers, /Exemplo ilustrativo/, "sample card is labelled as illustrative");
  lacks(organizers, /R\$\s?\d/, "no literal prices on the sales page");
  const { FeaturedComparison } = component("components/MyComponents/featured/FeaturedPreview.tsx");
  const html = renderToStaticMarkup(React.createElement(FeaturedComparison, { event: { nome: "Festival X", category: "Música", dataInicio: "2099-06-01", endereco: "Praça" } }));
  assert.ok(html.includes(">Normal<") && html.includes(">Com destaque<"), "both columns rendered");
  assert.equal(html.split(SPONSORED).length - 1, 1, "only the featured copy carries the badge");
  assert.equal((html.match(/data-motion="on"/g) || []).length, 1, "only the featured copy has the ring");
  lacks(html, /<a /, "preview cards are not links");
}

function checkSpotlight() {
  const { FeaturedSpotlight } = component("components/MyComponents/featured/FeaturedSpotlight.tsx");
  assert.equal(renderToStaticMarkup(React.createElement(FeaturedSpotlight, { events: [] })), "", "no spotlight without highlights");
  const html = renderToStaticMarkup(React.createElement(FeaturedSpotlight, { events: [event("a", { featured: true }), event("b", { featured: true })] }));
  assert.equal(html.split(SPONSORED).length - 1, 2, "every spotlight card has the sponsored badge");
  assert.ok(html.includes('aria-roledescription="carrossel"') && html.includes('aria-label="Próximo destaque"') && html.includes('aria-label="Destaque anterior"'), "carousel with labelled controls");
  assert.ok(html.includes('aria-live="polite"'), "position announced");
  assert.ok(html.includes("Todo destaque pago aparece com o selo"), "section explains the paid label");
  assert.ok(html.includes('href="/eventos/a"') && html.includes('href="/eventos/b"'));
  const source = read("components/MyComponents/featured/FeaturedSpotlight.tsx");
  has(source, /event\.key !== "ArrowLeft" && event\.key !== "ArrowRight"/, "arrow keys move between cards");

  // Home: hero, then spotlight, then gallery; each event appears once in the presentation.
  const { LuxuryHomePresentation } = component("components/MyComponents/home/LuxuryHomePresentation.tsx");
  suggestions = Array.from({ length: 6 }, (_, index) => event(`h${index}`, [1, 4, 5].includes(index) ? { featured: true } : {}));
  const page = renderToStaticMarkup(React.createElement(LuxuryHomePresentation, { events: suggestions, loading: false, loadError: false, scrollContainer: { current: null }, period: "todos", periodLinks: [], onPeriodChange() {}, onQuickSearch() {}, searchValue: "", categoryValue: "" }));
  const spot = page.slice(page.indexOf("data-featured-spotlight"), page.indexOf('id="luxury-events"'));
  const gallery = page.slice(page.indexOf('id="luxury-events"'));
  const ids = (chunk) => [...chunk.matchAll(/href="\/eventos\/([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(ids(spot), ["h4", "h5"], "spotlight = running highlights not already in the hero");
  assert.deepEqual(ids(gallery), ["h3"], "gallery skips events shown in the spotlight");
  suggestions = Array.from({ length: 8 }, (_, index) => event(`r${index}`, [4, 5].includes(index) ? { featured: true } : {}));
  const refilled = renderToStaticMarkup(React.createElement(LuxuryHomePresentation, { events: suggestions, loading: false, loadError: false, scrollContainer: { current: null }, period: "todos", periodLinks: [], onPeriodChange() {}, onQuickSearch() {}, searchValue: "", categoryValue: "" }));
  assert.deepEqual(ids(refilled.slice(refilled.indexOf("data-featured-spotlight"), refilled.indexOf('id="luxury-events"'))), ["r4", "r5"]);
  assert.deepEqual(ids(refilled.slice(refilled.indexOf('id="luxury-events"'))), ["r3", "r6", "r7"], "gallery refilled with other upcoming events, same size");
  suggestions = Array.from({ length: 3 }, (_, index) => event(`p${index}`));
  const plain = renderToStaticMarkup(React.createElement(LuxuryHomePresentation, { events: suggestions, loading: false, loadError: false, scrollContainer: { current: null }, period: "todos", periodLinks: [], onPeriodChange() {}, onQuickSearch() {}, searchValue: "", categoryValue: "" }));
  lacks(plain, /data-featured-spotlight/, "no spotlight without highlights");
  lacks(plain, new RegExp(SPONSORED), "no sponsored label on unpaid events");
}

// Hero carousel: info on a solid panel below the art, upright active card, story-style progress, up to 5 slides.
function checkHeroCarousel() {
  const source = read("components/MyComponents/home/HeroDiscovery.tsx");
  const css = read("components/MyComponents/home/HeroDiscovery.module.css");
  lacks(source, /styles\.tilt\b/, "no tilt wrapper around the card");
  lacks(css, /\.tilt\b/, "tilt rule removed");
  for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/\.(card|slide|media|panel|carousel|stack)\b/.test(selector) && !/\.backCard\b/.test(selector)) lacks(body, /rotate|skew|perspective/, `${selector.trim()}: active card stays upright`);
    if (/\.backCard\b/.test(selector)) for (const [, deg] of body.matchAll(/rotate\((-?[\d.]+)deg\)/g)) assert.ok(Math.abs(Number(deg)) <= 2, "stacked back cards lean at most 2deg");
  }
  has(css, /\.panel \{[^}]*background:rgb\(11 13 22\)/, "info panel is solid");
  lacks(css.match(/\.panel \{[^}]*\}/)[0], /position:absolute/, "info panel is in flow, below the artwork");
  has(source, /onAnimationEnd=\{animation => \{ if \(animation\.target === animation\.currentTarget && playing\) move\(1\); \}\}/, "autoplay advances when the active segment's timer ends");
  has(source, /data-mode=\{reduced \? "static" : playing \? "playing" : "paused"\}/, "reduced motion: no autoplay, paused keeps elapsed time");

  const { HeroCarousel } = component("components/MyComponents/home/HeroDiscovery.tsx");
  const slides = [event("a", { featured: true, isFree: false, priceCents: 4500 }), event("b"), event("c"), event("d")];
  const html = renderToStaticMarkup(React.createElement(HeroCarousel, { events: slides, reasons: { a: "Perto de um evento que você salvou" }, loading: false, loadError: false, onExplore() {} }));
  for (const [position, item] of slides.entries()) assert.ok(html.includes(`aria-label="Ir para o evento ${position + 1}: ${item.nome}"`), `segment ${position + 1} is a labelled button`);
  assert.equal((html.match(/aria-current="true"/g) || []).length, 1, "exactly one active segment");
  has(html, /<button[^>]*aria-label="Ir para o evento 1: Evento a"[^>]*aria-current="true"/, "first segment is current");
  has(html, /<div class="media"><img[^>]*\/><\/div><div class="panel">/, "artwork alone in the media box; text starts in the panel below");
  const panel = html.slice(html.indexOf('<div class="panel">'));
  has(panel, /<h2 class="title" title="Evento a">Evento a<\/h2>/, "title in the panel");
  has(panel, /class="priceChip"[^>]*>R\$\s?45<\/span>/, "price chip in the panel");
  has(panel, /Perto de um evento que você salvou/, "recommendation reason shown in the panel");
  assert.equal((html.match(/class="backCard"/g) || []).length, 2, "two decorative cards peek behind (and preload the next art)");
  has(html, /class="backCard" data-depth="1" aria-hidden="true"/, "back cards are decorative");
  has(html, /aria-label="Evento anterior"/); has(html, /aria-label="Próximo evento"/); has(html, /aria-live="polite"/);
  has(html, /role="region" aria-label="Eventos em destaque" aria-roledescription="carrossel"/);
  const free = renderToStaticMarkup(React.createElement(HeroCarousel, { events: [event("z")], loading: false, loadError: false, onExplore() {} }));
  has(free, /class="priceChip" data-free="true">Grátis</, "free events get a Grátis chip");
  lacks(free, /class="badgeSlot"|>Sugestão</, "unpaid slides carry no suggestion pill (the carousel already is the suggestion)");
  lacks(source, /featuredPill|<Star\b/, "suggestion pill removed from the hero");
  has(html, /class="badgeSlot"/, "paid highlight keeps its Destaque badge slot");
  has(css, /\.segmentFill\[data-mode="playing"\],\.segmentFill\[data-mode="paused"\] \{ animation:hero-timer 4\.5s linear forwards; \}/, "autoplay timer runs 4.5s per slide");
  has(source, /Autoplay \(4\.5s/, "autoplay comment matches the CSS timer");
  lacks(free, /Ir para o evento|class="backCard"/, "single slide: no progress or stack");

  // Up to 5 hero slides, while "Mais eventos" keeps at least 3 cards when the agenda has enough events.
  const { LuxuryHomePresentation } = component("components/MyComponents/home/LuxuryHomePresentation.tsx");
  const render = () => renderToStaticMarkup(React.createElement(LuxuryHomePresentation, { events: suggestions, loading: false, loadError: false, scrollContainer: { current: null }, period: "todos", periodLinks: [], onPeriodChange() {}, onQuickSearch() {}, searchValue: "", categoryValue: "" }));
  const heroLabels = (page) => [...page.slice(0, page.indexOf('id="luxury-events"')).matchAll(/aria-label="Ir para o evento \d+: Evento ([^"]+)"/g)].map((match) => match[1]);
  const galleryIds = (page) => [...page.slice(page.indexOf('id="luxury-events"')).matchAll(/href="\/eventos\/([^"]+)"/g)].map((match) => match[1]);
  suggestions = Array.from({ length: 12 }, (_, index) => event(`q${index}`, index === 2 ? { featured: true } : {}));
  const busy = render();
  assert.deepEqual(heroLabels(busy), ["q2", "q0", "q1", "q3", "q4"], "5 hero slides, paid highlight first");
  assert.deepEqual(galleryIds(busy), ["q5", "q6", "q7"], "gallery keeps 3 cards");
  suggestions = Array.from({ length: 4 }, (_, index) => event(`s${index}`));
  const few = render();
  assert.equal(heroLabels(few).length, 0, "4 events: a single hero slide (no progress)");
  assert.deepEqual(galleryIds(few), ["s1", "s2", "s3"], "4 events: gallery keeps 3 cards");
}

(async () => {
  checkBadge();
  checkEverySurfaceLabelled();
  checkMotion();
  checkMapStatic();
  await checkDetailFailSafe();
  checkPreview();
  checkSpotlight();
  checkHeroCarousel();
  console.log("verify-featured-visual: OK");
})().catch((error) => { console.error(error); process.exit(1); });
