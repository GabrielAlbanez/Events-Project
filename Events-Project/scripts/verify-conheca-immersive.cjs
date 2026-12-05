// Offline checks for the immersive /conheca refresh: dark hero with the lime highlight, color rhythm between dark and
// light bands, approved testimonials loaded with cache + fallback (hidden when empty), stats thresholds, the compact
// "Por dentro" replacing ShowcaseDepth, the final photo marquee with reduced motion, anchors and a single h1.
// No database, network or server: static reads plus small renders of server components with stubbed imports.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = path.resolve(__dirname, "..");
// Windows checkouts may use CRLF; the section parsers below expect LF.
const read = (file) => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const plain = (value) => value.replace(/\s+/g, " ");
const match = (source, pattern, message) => assert.ok(pattern.test(source), message ? `${message} (${pattern})` : `missing ${pattern}`);
const noMatch = (source, pattern, message) => assert.ok(!pattern.test(source), message ? `${message} (${pattern})` : `unexpected ${pattern}`);

const DIR = "components/MyComponents/landing";
const PAGE = "app/conheca/page.tsx";
const page = read(PAGE);
const css = read(`${DIR}/Landing.module.css`);
const hero = read(`${DIR}/LandingHero.tsx`);
const chapter = read(`${DIR}/LandingChapter.tsx`);
const closing = read(`${DIR}/LandingClosing.tsx`);
const voices = read(`${DIR}/LandingVoices.tsx`);
const live = read(`${DIR}/LiveAgenda.tsx`);
const block = (selector) => {
  const found = css.match(new RegExp(`\\n\\${selector} \\{[\\s\\S]*?\\n\\}`));
  assert.ok(found, `${selector} block in Landing.module.css`);
  return found[0];
};

/** Transpiles a landing module to CommonJS and evaluates it with the given stubbed imports. */
function load(file, stubs = {}) {
  const output = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  const localRequire = (name) => {
    if (name in stubs) return stubs[name];
    if (name === "react") return React;
    throw new Error(`${file}: unexpected import ${name}`);
  };
  new Function("module", "exports", "require", "React", output)(mod, mod.exports, localRequire, React);
  return mod.exports;
}

const classNames = new Proxy({}, { get: (_, key) => (key === "__esModule" ? false : String(key)) });
const passthrough = (tag) => ({ children, ...props }) => React.createElement(tag, filterProps(props), children);
function filterProps(props) {
  const out = {};
  for (const [key, value] of Object.entries(props)) if (typeof value !== "function" && typeof value !== "object") out[key] = value;
  if (props.className) out.className = props.className;
  if (props.style) out.style = props.style;
  return out;
}
const icon = () => React.createElement("svg", { "aria-hidden": "true" });
const lucide = new Proxy({}, { get: () => icon });
const common = {
  "next/link": { __esModule: true, default: passthrough("a") },
  "lucide-react": lucide,
  "@/components/ui/highlight": { Highlight: ({ children }) => React.createElement("span", { className: "em-highlight" }, children) },
  "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  "./Landing.module.css": { __esModule: true, default: classNames },
  "./LandingEventImage": { LandingEventImage: ({ src, sizes }) => React.createElement("img", { src: src || "", alt: "", sizes }) },
};

const checks = [];
const check = (name, fn) => checks.push({ name, fn });

check("dark hero: deliberate dark band with the lime highlighted word and the home's hand-drawn underline", () => {
  match(hero, /<section ref=\{sectionRef\} className=\{cn\(styles\.hero, styles\.darkBand\)\}/, "hero is a dark band in both themes");
  match(hero, /import \{ Highlight \} from "@\/components\/ui\/highlight";/, "reuses the shared highlight (lime underline SVG)");
  match(plain(hero), /<h1 id="conheca-titulo" className=\{styles\.h1\}> A sua cidade em um <span className="whitespace-nowrap"><Highlight>mapa<\/Highlight>\.<\/span> <\/h1>/, "punchy white + lime headline");
  noMatch(hero, /h1Soft/, "no greyed half of the headline");
  match(block(".darkBand"), /--em-highlight-ink: hsl\(var\(--cta\)\);/, "highlight ink is lime on dark bands");
  const globals = read("app/globals.css");
  match(globals, /\.em-highlight > svg path \{[^}]*stroke: hsl\(var\(--cta\)\);/, "underline stroke is lime");
  match(block(".hero"), /hsl\(var\(--primary\) \/ 0\.\d+\)/, "electric blue glow");
  match(hero, /<Link href="\/" className=\{cn\(styles\.btn, styles\.btnPrimary\)\}>\s*Explorar eventos/, "lime primary CTA kept");
  match(hero, /<Link href="\/para-organizadores" className=\{cn\(styles\.btn, styles\.btnGlass\)\}>\s*Sou organizador/, "glass organizer CTA kept");
});

check("hero mosaic uses real catalog photos; floating glass cards are decorative and motion-safe", () => {
  match(hero, /const mosaic = pool\.length > 0 \? Array\.from\(\{ length: MOSAIC_TILES \}/);
  match(hero, /<div className=\{styles\.layer\} style=\{depthStyle\(0\.2\)\} aria-hidden="true">\s*<div className=\{cn\(styles\.layerScroll, styles\.mosaicPlane\)\}>/, "mosaic is decorative and joins the existing depth layers");
  match(hero, /<LandingEventImage src=\{event\.image\} category=\{event\.category\} sizes="\(max-width: 960px\) 30vw, 180px" \/>/, "real banners with sizes");
  for (const label of ["Presença confirmada", "Pix aprovado"]) match(hero, new RegExp(`<strong>${label}</strong>`), `${label} glass card`);
  match(hero, /<DemoQr seed=\{\d+\} className=\{styles\.glassQrCode\} \/>/, "mini QR card");
  const chips = hero.match(/styles\.chip(Presence|Pix|Qr)\)\} style=\{depthStyle\([\d.]+\)\} aria-hidden="true"/g) || [];
  assert.equal(chips.length, 3, "the three glass cards are aria-hidden");
  match(css, /@media \(prefers-reduced-motion: no-preference\) and \(min-width: 960px\) \{\s*\.float \{\s*animation: heroFloat/, "float only with motion allowed, on desktop");
  match(css, /@keyframes heroFloat \{\s*from \{\s*transform: translate3d\(0, 0, 0\);\s*\}\s*to \{\s*transform: translate3d\(0, -10px, 0\);/, "float animates transform only");
  match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.float \{\s*animation: none;/, "float off with reduced motion");
  match(css, /@supports \(\(-webkit-backdrop-filter: blur\(1px\)\) or \(backdrop-filter: blur\(1px\)\)\)/, "glass blur only where supported (solid fallback)");
});

check("color rhythm: dark and light bands alternate, from tokens, readable in both themes", () => {
  const toneOf = (id) => {
    const start = page.indexOf(`id="${id}"`);
    const end = page.indexOf(">\n", start);
    const found = page.slice(start, end).match(/tone="(\w+)"/);
    return found ? found[1] : "default";
  };
  assert.deepEqual(["descobrir", "participar", "por-dentro", "organizar"].map(toneOf), ["default", "tint", "dark", "default"]);
  match(chapter, /tone === "dark" && cn\(styles\.chapterDark, styles\.darkBand\)/, "dark chapters get the dark tokens");
  match(chapter, /tone === "tint" && styles\.chapterTint/);
  match(voices, /className=\{cn\(styles\.section, styles\.voices, styles\.darkBand\)\}/, "testimonials are a dark band");
  match(closing, /<section className=\{cn\(styles\.final, styles\.darkBand\)\}/, "final CTA is a dark band");
  match(closing, /className=\{cn\(styles\.section, styles\.faq\)\}/, "FAQ is a light band with a blue tint");
  match(block(".chapterTint"), /hsl\(var\(--primary\) \/ 0\.\d+\)/, "tint uses the brand blue, not neutral gray");
  const band = block(".darkBand");
  for (const token of ["--background", "--foreground", "--card", "--muted-foreground", "--border", "--ring", "--on-stage", "--on-stage-muted"]) {
    match(band, new RegExp(`${token}: `), `dark band redefines ${token}`);
  }
  match(band, /color-scheme: dark;/);
  // AA: muted text lightness on the dark band stays high (≥ 70%) over a background ≤ 10%.
  const lightness = (token) => Number(band.match(new RegExp(`${token}: [\\d.]+ [\\d.]+% ([\\d.]+)%;`))[1]);
  assert.ok(lightness("--on-stage-muted") >= 70 && lightness("--muted-foreground") >= 70, "muted text is light enough on the dark band");
  assert.ok(lightness("--background") <= 10 && lightness("--stage") <= 10, "band background is dark");
  noMatch(chapter, /chapterMuted|chapterStage/, "old gray/stage tones are gone");
});

check("testimonials: fetched on the server with cache, timeout and silent fallback", () => {
  const flat = plain(page);
  match(page, /import \{ listApprovedTestimonials, type PublicTestimonial \} from "@\/lib\/services\/testimonials";/);
  match(flat, /const loadApprovedTestimonials = unstable_cache\( async \(\): Promise<PublicTestimonial\[\]> => listApprovedTestimonials\(TESTIMONIALS_LIMIT\), \["conheca-landing-testimonials-v1"\], \{ revalidate: CATALOG_REVALIDATE_SECONDS \}, \);/, "same cache window as the catalog");
  match(flat, /Promise\.race\(\[ loadApprovedTestimonials\(\), new Promise<PublicTestimonial\[\]>\(resolve => \{ timer = setTimeout\(\(\) => resolve\(\[\]\), CATALOG_TIMEOUT_MS\); \}\), \]\)/, "timeout falls back to an empty list");
  match(flat, /catch \{ \/\/ [^}]*return \[\]; \} finally \{ if \(timer\) clearTimeout\(timer\); \}/, "errors fall back to an empty list");
  match(page, /<LandingVoices items=\{voices\} \/>/);
  noMatch(page, /console\./, "no logs from the page");
  noMatch(voices, /^\s*["']use client["']/m, "server component");
  match(voices, /import type \{ PublicTestimonial \} from "@\/lib\/services\/testimonials";/, "type-only import (no database code in the bundle)");
});

check("testimonials: the section is not rendered when empty, and renders quotes when present", () => {
  const { LandingVoices } = load(`${DIR}/LandingVoices.tsx`, {
    ...common,
    "@/components/MyComponents/ProfileAvatar": { ProfileAvatar: ({ name }) => React.createElement("span", { "data-avatar": name }) },
    "@/lib/services/testimonials": {},
  });
  assert.equal(LandingVoices({ items: [] }), null, "no empty box when there are no approved testimonials");
  assert.equal(renderToStaticMarkup(React.createElement(LandingVoices, { items: [] })), "");
  const html = renderToStaticMarkup(React.createElement(LandingVoices, { items: [
    { id: "a", quote: "Publiquei e o público chegou pelo mapa.", eventName: "Feira", name: "Ana", image: null },
    { id: "b", quote: "Check-in rápido.", eventName: null, name: "Bruno", image: null },
  ] }));
  match(html, /<section id="depoimentos"[^>]*aria-labelledby="depoimentos-titulo"/);
  match(html, /<h2 id="depoimentos-titulo"/);
  assert.equal((html.match(/<blockquote/g) || []).length, 2, "one quote per testimonial");
  match(html, /Feira/);
  noMatch(html, /<h1/, "no extra h1");
});

check("numbers that sell: weak stats are hidden and fewer than two fall back to a qualitative line", () => {
  const { visibleFigures, FIGURE_RULES, MIN_VISIBLE_FIGURES } = load(`${DIR}/landingData.ts`);
  assert.equal(MIN_VISIBLE_FIGURES, 2);
  const rule = (key) => FIGURE_RULES.find(item => item.key === key);
  assert.ok(rule("today").min >= 3, "'acontecendo hoje' needs at least 3");
  assert.ok(FIGURE_RULES.every(item => item.min >= 2), "every other stat needs at least 2");
  const keys = (figures) => visibleFigures(figures).map(item => item.key);
  assert.deepEqual(keys({ today: 1, nextWeek: 2, categories: 4, free: 1 }), [], "a single strong stat is not enough");
  assert.deepEqual(keys({ today: 2, nextWeek: 9, categories: 5, free: 1 }), ["nextWeek", "categories"], "weak 'today' and 'free' hidden");
  assert.deepEqual(keys({ today: 3, nextWeek: 12, categories: 6, free: 4 }), ["today", "nextWeek", "categories", "free"]);
  assert.deepEqual(keys({ today: 0, nextWeek: 0, categories: 0, free: 0 }), []);
  assert.deepEqual(keys({ today: Number.NaN, nextWeek: 4, categories: 3, free: 0 }), ["nextWeek", "categories"], "non-numeric values never show");
  const shown = visibleFigures({ today: 5, nextWeek: 8, categories: 3, free: 3 });
  assert.ok(shown.every(item => typeof item.label === "string" && item.label.length > 0 && Number.isInteger(item.value)), "typed, labelled values");
  match(live, /const figures = visibleFigures\(catalog\.figures\);/);
  match(live, /\{figures\.length > 0 \? \(\s*<ul className=\{styles\.figures\}>/, "stats list only when strong");
  match(live, /<p className=\{styles\.liveQuality\}>[^<]{20,}<\/p>/, "qualitative line otherwise");
});

check("ShowcaseDepth removed; 'Por dentro' kept as one compact desktop + phone showcase", () => {
  assert.ok(!fs.existsSync(path.join(root, DIR, "ShowcaseDepth.tsx")), "ShowcaseDepth.tsx deleted");
  const importers = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (["node_modules", ".next", ".next-dev", ".git"].includes(entry.name)) continue;
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (/\.(tsx?|jsx?)$/.test(entry.name) && /ShowcaseDepth/.test(read(rel))) importers.push(rel);
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(dir);
  assert.deepEqual(importers, [], "nothing imports ShowcaseDepth");
  noMatch(read(`${DIR}/Playground.module.css`), /\.showcase/, "old gallery styles removed");
  const showcase = read(`${DIR}/InterfaceShowcase.tsx`);
  noMatch(showcase, /^\s*["']use client["']/m, "static, no client JS");
  assert.equal((showcase.match(/<Image\b/g) || []).length, 2, "one desktop and one phone capture");
  match(showcase, /\/landing\/descoberta-mapa\.jpg/);
  match(showcase, /\/landing\/evento-celular\.jpg/);
  match(page, /id="por-dentro"[\s\S]*?<InterfaceShowcase \/>/);
});

check("final CTA: dark block, big lime CTA, organizer path and a decorative photo marquee", () => {
  const { FinalCta } = load(`${DIR}/LandingClosing.tsx`, common);
  const event = (id, image) => ({ id, image, category: "Música", href: `/eventos/${id}`, name: id, dateLabel: "", priceLabel: "", isFree: false, priceCents: 0, place: "", km: 1, x: 1, y: 1 });
  const few = renderToStaticMarkup(React.createElement(FinalCta, { events: [event("a", "/a.jpg"), event("b", "/b.jpg"), event("c", null)] }));
  noMatch(few, /photoMarquee/, "no marquee with too few photos");
  match(few, /href="\/"[^>]*>Explorar eventos/);
  match(few, /href="\/para-organizadores"[^>]*>Sou organizador/);
  const many = renderToStaticMarkup(React.createElement(FinalCta, { events: ["a", "b", "c", "d", "e"].map(id => event(id, `/${id}.jpg`)).concat(event("x", null)) }));
  match(many, /<div class="photoMarquee"[^>]*aria-hidden="true"/, "marquee is decorative");
  assert.equal((many.match(/<img /g) || []).length, 10, "two copies of the five real photos (events without a banner skipped)");
  noMatch(many, /<a [^>]*>[^<]*<img/, "photos are not links");
  match(closing, /className=\{cn\(styles\.btn, styles\.btnPrimary, styles\.btnLarge\)\}/, "big lime CTA");
  match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.photoTrack \{\s*animation: landingPhotos/, "marquee animates only with motion allowed");
  match(css, /\.final:hover \.photoTrack \{\s*animation-play-state: paused;/, "pauses on hover");
  match(css, /@keyframes landingPhotos \{\s*from \{\s*transform: translateX\(0\);/, "transform-only animation");
  match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*\.photoTrack \{[^}]*animation: none;[\s\S]*\.photoList \+ \.photoList \{\s*display: none;/, "reduced motion: static row without the copy");
});

check("anchors and links to /conheca#… keep their targets; one h1 for the page", () => {
  const sources = [PAGE, ...fs.readdirSync(path.join(root, DIR)).filter(file => /\.tsx?$/.test(file)).map(file => `${DIR}/${file}`)].map(read).join("\n");
  const ids = new Set([...sources.matchAll(/\bid="([^"]+)"/g)].map(found => found[1]));
  for (const id of ["descobrir", "participar", "por-dentro", "organizar", "perguntas"]) assert.ok(ids.has(id), `#${id} exists`);
  for (const found of hero.matchAll(/href: "#([^"]+)"/g)) assert.ok(ids.has(found[1]), `chapter link #${found[1]} has a target`);
  const external = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      if (["node_modules", ".next", ".next-dev", ".git"].includes(entry.name)) continue;
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (/\.(tsx?|jsx?)$/.test(entry.name)) for (const found of read(rel).matchAll(/\/conheca#([\w-]+)/g)) external.push(found[1]);
    }
  };
  for (const dir of ["app", "components", "lib"]) walk(dir);
  for (const id of external) assert.ok(ids.has(id), `/conheca#${id} still resolves`);
  assert.equal((sources.match(/<h1\b/g) || []).length, 1, "exactly one h1");
  match(page, /export function generateMetadata\(\): Metadata/, "SEO metadata kept");
  match(page, /dangerouslySetInnerHTML=\{jsonLd\(structuredData\(\)\)\}/, "structured data kept");
  match(page, /dangerouslySetInnerHTML=\{jsonLd\(faqStructuredData\(\)\)\}/);
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${name}\n  ${error.message}`);
  }
}
console.log(`\n${checks.length - failed}/${checks.length} conheca immersive checks passed`);
if (failed) process.exit(1);
