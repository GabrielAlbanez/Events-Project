// Offline checks for the home hero carousel ("Descobrir"): every slide keeps the same height.
// Title clamped to 2 lines and always 2 lines tall, one-line date/place, and tag and reason rows reserved
// (empty) on slides without them, so the card and the stats below never jump between slides.
// The real component renders with framework stubs; no database, network or server.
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

const motion = new Proxy({}, { get: (_target, tag) => React.forwardRef(function Motion(props, ref) {
  const { initial, animate, exit, variants, transition, custom, drag, dragConstraints, dragElastic, dragMomentum, onDragStart, onDragEnd, children, ...dom } = props;
  return React.createElement(tag, { ...dom, ref }, children);
}) });
const stubs = {
  "next-auth/react": { useSession: () => ({ status: "unauthenticated", data: null }) },
  "framer-motion": { motion, m: motion, LazyMotion: ({ children }) => children, AnimatePresence: ({ children }) => children, useReducedMotion: () => true },
  "next/link": { __esModule: true, default: ({ href, children, ...props }) => React.createElement("a", { ...props, href }, children) },
  "next/image": { __esModule: true, default: ({ fill, priority, unoptimized, ...props }) => React.createElement("img", props) },
};
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename).exports;
  if (filename.endsWith(".css")) return { __esModule: true, default: new Proxy({}, { get: (_target, name) => name }) };
  const loaded = { exports: {} };
  cache.set(filename, loaded);
  const localRequire = Module.createRequire(filename);
  const requireSource = (request) => {
    if (stubs[request]) return stubs[request];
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
const event = (id, extra = {}) => ({ id, nome: `Evento ${id}`, banner: "", carrossel: [], descricao: "Evento fictício do teste", dataInicio: "2099-06-01", dataFim: "2099-06-01", startTime: "18:00", endTime: "20:00", timezone: "America/Sao_Paulo", status: "PUBLISHED", validate: true, category: "Música", endereco: "Rua A, 10 - Centro, Campinas - SP, 13010-000, Brasil", user: null, linkParaCompra: "", isFree: true, ...extra });

const source = read("components/MyComponents/home/HeroDiscovery.tsx");
const css = read("components/MyComponents/home/HeroDiscovery.module.css");
const rule = (selector) => {
  const match = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule exists`);
  return match[1];
};

// CSS: fixed-height slots.
has(rule(".title"), /-webkit-line-clamp:2/, "title clamps at 2 lines");
has(rule(".title"), /min-height:calc\(2em \* 1\.12\)/, "title always reserves 2 lines (2 × line-height 1.12)");
has(rule(".title"), /line-height:1\.12/, "title line-height matches the reserved height");
has(rule(".title"), /overflow:hidden/, "extra lines are hidden with an ellipsis");
has(rule(".meta"), /flex-wrap:nowrap/, "date/place stays on one line");
has(rule(".meta"), /min-height:1\.4em/, "date/place reserves one line");
has(rule(".tags"), /flex-wrap:nowrap/, "tags never wrap to a second row");
has(rule(".tags"), /min-height:28px/, "tag row keeps the chip height even when empty");
has(rule(".tag > span"), /text-overflow:ellipsis/, "a long category truncates instead of growing the row");
has(rule(".priceChip"), /flex:none/, "price chip never shrinks");
has(rule(".reason"), /min-height:1\.4em/, "reason row keeps one line even when empty");
has(rule(".media"), /aspect-ratio:16\/9/, "artwork keeps a fixed proportion");
for (const selector of [".title", ".meta", ".tags", ".reason"]) {
  for (const [, query, body] of css.matchAll(/@media\(([^)]*)\)\s*\{([^]*?)\n\}/g)) {
    const inner = body.match(new RegExp(`\\${selector} \\{([^}]*)\\}`));
    if (inner) lacks(inner[1], /min-height:auto|flex-wrap:wrap|-webkit-line-clamp:(?!2)/, `${selector} keeps its fixed slot under @media(${query})`);
  }
}

// Untouched: autoplay, progress, pager and details button.
has(source, /onAnimationEnd=\{animation => \{ if \(animation\.target === animation\.currentTarget && playing\) move\(1\); \}\}/, "autoplay unchanged");
has(css, /\.segmentFill\[data-mode="playing"\],\.segmentFill\[data-mode="paused"\] \{ animation:hero-timer 4\.5s linear forwards; \}/, "autoplay timer unchanged");
has(source, /\{safeIndex \+ 1\}\/\{count\}/, "pager counter unchanged");
has(source, />Ver detalhes <ArrowRight/, "details button unchanged");

// Render: the active slide reserves the rows other slides use.
const { HeroCarousel } = load(path.join(root, "components/MyComponents/home/HeroDiscovery.tsx"));
const render = (events, reasons) => renderToStaticMarkup(React.createElement(HeroCarousel, { events, reasons, loading: false, loadError: false, onExplore() {} }));
const panel = (html) => html.slice(html.indexOf('<div class="panel">'));
const longName = "Pegue e Pinte: Especial de Natal com oficina de cerâmica para toda a família";

// Active slide without category, price or reason, while another slide has them.
const bare = event("bare", { nome: longName, category: "", isFree: false, priceCents: null });
const rich = event("rich", { category: "Outros", isFree: true });
const reserved = panel(render([bare, rich], { rich: "De um organizador que você segue" }));
has(reserved, new RegExp(`<h2 class="title" title="${longName}">${longName}</h2>`), "full title stays available as a tooltip");
has(reserved, /<p class="tags" aria-hidden="true"><\/p>/, "empty tag row reserved and hidden from assistive tech");
has(reserved, /<p class="reason" aria-hidden="true"><\/p>/, "empty reason row reserved and hidden from assistive tech");

// Active slide with everything: rows filled and announced.
const full = panel(render([rich, bare], { rich: "De um organizador que você segue" }));
has(full, /<p class="tags"><span class="tag" title="Outros"><svg[^]*?<\/svg><span>Outros<\/span><\/span><span class="priceChip" data-free="true">Grátis<\/span><\/p>/, "tag row shows category and Grátis");
has(full, /<p class="reason"><svg[^]*?<\/svg><span title="De um organizador que você segue"><span class="sr-only">Sugestão: <\/span>De um organizador que você segue<\/span><\/p>/, "reason row shows the reason");

// No slide has a reason (signed-out viewers): no empty reason row at all.
const anonymous = panel(render([rich, bare]));
lacks(anonymous, /class="reason"/, "no reason row when no slide has a reason");
has(anonymous, /class="tags"/, "tag row still shown");

// No slide has tags: no empty tag row.
const plain = panel(render([event("x", { category: "", isFree: false }), event("y", { category: "  ", isFree: false })]));
lacks(plain, /class="tags"/, "no tag row when no slide has tags");

console.log("verify-hero-carousel-height: OK");
