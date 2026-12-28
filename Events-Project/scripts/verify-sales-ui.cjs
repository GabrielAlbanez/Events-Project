// Offline checks for the sales UI: /para-organizadores, /apresentacao, organizer nudges and testimonial,
// the admin growth page and the promo kit next step. Pure helpers run for real; components render with sample
// data; the rest is static wiring. No database, network or server.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => value.replace(/\s+/g, " ");
const has = (source, pattern, message) => assert.match(source, pattern, message);
const SALES = "components/MyComponents/sales/";
const PAGE = "app/(publicRoutes)/para-organizadores/page.tsx";
const PITCH = "app/apresentacao/page.tsx";
const ADMIN = "app/(adminRoutes)/admin/crescimento/page.tsx";

/** Loads a TS/TSX module with @/ paths, CSS modules as class-name proxies and optional module stubs. */
function load(file, stubs = {}) {
  const resolve = Module._resolveFilename;
  const previous = { ".ts": require.extensions[".ts"], ".tsx": require.extensions[".tsx"], ".css": require.extensions[".css"] };
  const compile = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
  require.extensions[".ts"] = compile;
  require.extensions[".tsx"] = compile;
  require.extensions[".css"] = (module) => { module.exports = new Proxy({}, { get: (_, key) => (key === "__esModule" ? false : String(key)) }); };
  const stubPaths = new Map();
  for (const [request, exports] of Object.entries(stubs)) {
    const fake = path.join(root, "__stubs__", request.replace(/[@/]/g, "_") + ".js");
    stubPaths.set(request, fake);
    require.cache[fake] = { id: fake, filename: fake, loaded: true, exports };
  }
  Module._resolveFilename = function (request, ...rest) {
    if (stubPaths.has(request)) return stubPaths.get(request);
    return resolve.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, ...rest);
  };
  try { return require(path.join(root, file)); }
  finally {
    Module._resolveFilename = resolve;
    for (const ext of Object.keys(previous)) { if (previous[ext]) require.extensions[ext] = previous[ext]; else delete require.extensions[ext]; }
  }
}

function checkHelpers() {
  const data = load(SALES + "salesData.ts");
  const tickets = load("lib/tickets.ts");
  const { PUBLIC_STAT_MIN } = load("lib/growth/marketing.ts");
  assert.deepEqual(data.visiblePublicStats(null), [], "no stats, no strip");
  assert.deepEqual(data.visiblePublicStats(undefined), [], "no stats, no strip");
  const stats = { publishedEvents: PUBLIC_STAT_MIN - 1, eventsHosted: PUBLIC_STAT_MIN, registrations: 1200, checkIns: 0, organizers: 3, generatedAt: "2026-12-03T00:00:00Z" };
  assert.deepEqual(data.visiblePublicStats(stats).map((item) => item.key), ["eventsHosted", "registrations"], "each counter below PUBLIC_STAT_MIN is hidden");
  assert.deepEqual(data.visiblePublicStats({ ...stats, eventsHosted: 0, registrations: 2 }), [], "all small: nothing to show");
  assert.equal(data.visiblePublicStats(stats)[1].value, 1200, "values are passed through untouched");

  const result = data.calculateRevenue(4000, 300);
  assert.equal(result.grossCents, 1_200_000);
  assert.equal(result.feeCents, tickets.ticketFeeCents(4000) * 300, "fee from the checkout helper");
  assert.equal(result.netCents, tickets.ticketNetCents(4000) * 300);
  assert.equal(result.feeCents + result.netCents, result.grossCents, "fee comes out of the organizer's amount");
  assert.equal(result.paybackTickets, Math.ceil(data.PAYBACK_PACKAGE.amountCents / tickets.ticketNetCents(4000)), "highlight payback from the real package price");
  assert.equal(data.calculateRevenue(1999, 1).feeCents, 200, "rounded half up like the checkout");
  assert.equal(data.calculateRevenue(0, 10).paybackTickets, null, "no payback line for a zero price");
  assert.equal(data.SALES_STEPS.length, 6, "six steps: publica, mapa, inscrições, Pix, QR, relatório");
  assert.deepEqual(data.SALES_STEPS.map((step) => step.id), ["publica", "mapa", "inscricoes", "pix", "portaria", "relatorio"]);
  const salesData = read(SALES + "salesData.ts");
  has(salesData, /import \{ ticketFeeCents, ticketNetCents \} from "@\/lib\/tickets"/, "calculator reuses the fee helpers");
  has(salesData, /import \{ PROMOTION_PACKAGES \} from "@\/lib\/promotions"/, "payback uses the real packages");
}

function checkRenders() {
  const avatarStub = { ProfileAvatar: (props) => React.createElement("span", { "data-avatar": props.name }) };
  const { OrganizerVoices } = load(SALES + "OrganizerVoices.tsx", { "@/components/MyComponents/ProfileAvatar": avatarStub });
  assert.equal(renderToStaticMarkup(React.createElement(OrganizerVoices, { items: [] })), "", "no approved testimonials: no section");
  const html = renderToStaticMarkup(React.createElement(OrganizerVoices, { items: [{ id: "t1", quote: "Publiquei e lotou <b>rápido</b>.", eventName: "Festa", name: "Ana", image: null }] }));
  assert.ok(html.includes("Ana") && html.includes("Festa") && html.includes("&lt;b&gt;rápido"), "renders the approved quote as plain text");

  const { PublicStatsStrip } = load(SALES + "PublicStatsStrip.tsx");
  assert.equal(renderToStaticMarkup(React.createElement(PublicStatsStrip, { items: [] })), "", "no items: no strip");
  assert.equal(renderToStaticMarkup(React.createElement(PublicStatsStrip, { items: [{ key: "registrations", value: 3, label: "inscrições" }] })), "", "guards PUBLIC_STAT_MIN again");
  const strip = renderToStaticMarkup(React.createElement(PublicStatsStrip, { items: [{ key: "registrations", value: 1234, label: "inscrições confirmadas" }] }));
  assert.ok(strip.includes("1.234") && strip.includes("inscrições confirmadas"), "real value rendered on the server (pt-BR)");
}

function checkTracking() {
  has(read(SALES + "SalesHero.tsx"), /useEffect\(\(\) => \{ trackMarketing\("organizer_page_view"\); \}, \[\]\)/, "page view on mount");
  has(read(SALES + "SalesCtaLink.tsx"), /onClick=\{\(\) => trackMarketing\("organizer_cta_click"\)\}/, "CTA click");
  const calc = read(SALES + "RevenueCalculator.tsx");
  has(calc, /if \(used\.current\) return;\s*used\.current = true;\s*trackMarketing\("calculator_used"\);/, "calculator counted once, on first interaction");
  has(read(SALES + "PitchDeck.tsx"), /useEffect\(\(\) => \{ trackMarketing\("pitch_view"\); \}, \[\]\)/, "pitch view on mount");
  const page = read(PAGE);
  assert.ok((page.match(/<SalesCtaLink /g) || []).length >= 3, "main CTAs are tracked links");
  has(page, /<StickyCtaBar /, "mobile sticky CTA");
  has(read(SALES + "StickyCtaBar.tsx"), /<SalesCtaLink /, "sticky CTA tracked too");
  has(read("lib/growth/trackMarketing.ts"), /hasMetricConsent\(\)/, "tracking stays consent-gated");
}

function checkTruth() {
  const files = fs.readdirSync(path.join(root, SALES)).filter((file) => /\.(tsx?|css)$/.test(file)).map((file) => SALES + file).concat([PAGE, PITCH]);
  const invented = [
    [/\b\d{1,3}(?:\.\d{3})+\s*\+/, "rounded '2.000+' style figures"],
    [/\+\s?\d{2,}\s*(eventos|organizadores|pessoas|inscri)/i, "'+500 eventos' style figures"],
    [/(pessoas|usuários|visitantes)\s+(vendo|online|olhando)\s+(agora|neste)/i, "fake live viewers"],
    [/restam\s+(apenas\s+)?\d+/i, "fake scarcity"],
    [/últimas vagas|oferta termina|só hoje|termina em \d|garanta já/i, "fake urgency"],
    [/setInterval\([^)]*(stats|publicStats)/i, "live stats never animate beyond the real value"],
  ];
  for (const file of files) {
    const source = read(file);
    for (const [pattern, why] of invented) assert.doesNotMatch(source, pattern, `${file}: ${why}`);
  }
  const page = read(PAGE);
  assert.doesNotMatch(page, /R\$\s?\d|depoimento|testemunh/i, "page source has no literal prices or testimonials (they come from constants and approved data)");
  has(page, /visiblePublicStats\(stats\)/, "stats strip filtered by the hiding rules");
  has(page, /listApprovedTestimonials\(/, "only approved testimonials");
  has(page, /<OrganizerVoices items=\{voices\} \/>/);
  has(page, /<OrganizerRequestPanel interest="access"/, "activation panel kept");
  has(page, /PROMOTION_PACKAGES\.map/, "highlight prices from the packages");
  has(page, /\{TICKET_FEE_PERCENT\}%/, "ticket fee from the constant");
  has(page, /Publicar meu evento grátis/, "single primary CTA label");
  has(page, /authPathWithReturn\("\/register", "\/para-organizadores#pedir-acesso"\)/, "logged out: sign up and come back to the activation");
  has(page, /role === "PROMOTER" \|\| role === "ADMIN"\) return \{ primary: \{ href: "\/CriarEvento"/, "organizers go straight to the event form");

  const scene = read(SALES + "NightCityScene.tsx");
  has(scene, />simulação</, "hero scene labeled on screen");
  has(scene, /aria-label="Simulação:/, "and for screen readers");
  const visuals = read(SALES + "StoryVisuals.tsx");
  has(visuals, />exemplo</, "story mockups labeled as examples");
  has(visuals, /TICKET_FEE_PERCENT/, "mockup fee from the constant");
  const calc = read(SALES + "RevenueCalculator.tsx");
  has(calc, /Fora a tarifa do Pix do Mercado Pago/, "calculator says Mercado Pago's fee is not included");
  has(calc, /Simulação/, "calculator labeled as a simulation");
  const strip = read(SALES + "PublicStatsStrip.tsx");
  has(strip, /if \(shown\.length === 0\) return null;/, "empty strip renders nothing");
  has(strip, /item\.value >= PUBLIC_STAT_MIN/, "strip guards the minimum");
  has(read(SALES + "OrganizerVoices.tsx"), /if \(items\.length === 0\) return null;/, "no testimonials, no section");
}

function checkMotionAndA11y() {
  const css = read(SALES + "Sales.module.css");
  const noPref = css.split("@media (prefers-reduced-motion: no-preference)").slice(1).join("");
  for (const name of ["pinDrop", "ring", "march", "pixIn", "grow", "scan"]) {
    has(noPref, new RegExp(`animation: ${name} `), `${name} only runs without reduced motion`);
  }
  has(css, /@media \(prefers-reduced-motion: reduce\)/, "explicit reduced-motion rules");
  has(css, /\[data-paused\]/, "loops pause off screen");
  has(read(SALES + "NightCityScene.tsx"), /useMotionAllowed\(\)/);
  has(read(SALES + "PublicStatsStrip.tsx"), /useMotionAllowed\(\)/);
  const deck = read(SALES + "PitchDeck.tsx");
  has(deck, /useReducedMotion\(\)/, "deck respects reduced motion");
  has(deck, /event\.key === "ArrowRight"/); has(deck, /event\.key === "ArrowLeft"/);
  has(deck, /removeEventListener\("keydown", onKey\)/, "keyboard listener cleaned up");
  has(deck, /aria-live="polite"/, "slide changes announced");
  has(deck, /aria-current=\{itemIndex === index \? "step" : undefined\}/);
  has(read(SALES + "SalesStory.tsx"), /observer\.disconnect\(\)/, "story observer cleaned up");
  for (const file of fs.readdirSync(path.join(root, SALES)).filter((name) => name.endsWith(".tsx"))) {
    const source = read(SALES + file);
    assert.doesNotMatch(source, /from "@\/components\/MyComponents\/Map"|<main\b/, `${file}: no real map component and no nested <main>`);
    if (file !== "OrganizerVoices.tsx") has(source, /^"use client";/, `${file} is a client component`);
  }
}

function checkPitch() {
  const page = read(PITCH);
  has(page, /robots: \{ index: false/, "pitch page is noindex");
  has(page, /export const dynamic = "force-dynamic"/, "live numbers read per request");
  has(page, /visiblePublicStats\(await getPublicStats\(\)\)/, "same hiding rules");
  const deck = read(SALES + "PitchDeck.tsx");
  has(deck, /if \(stats\.length > 0\) slides\.push/, "numbers slide only with real data");
  has(deck, /TICKET_FEE_PERCENT/); has(deck, /PROMOTION_PACKAGES\.map/);
}

function checkOrganizerArea() {
  const nudges = plain(read("components/MyComponents/organizer/OrganizerNudges.tsx"));
  has(nudges, /fetch\("\/api\/organizer\/nudges"/, "nudges load from the API");
  has(nudges, /if \(!showChecklist && promote\.length === 0 && tickets\.length === 0\) return null;/, "nothing to suggest: nothing rendered");
  has(nudges, /\/myEvents\/\$\{encodeURIComponent\(item\.eventId\)\}\/destaque/, "promote nudge opens the highlight flow");
  has(nudges, /\/eventos\/\$\{encodeURIComponent\(item\.eventId\)\}\/editar#event-tickets-title/, "tickets nudge opens the ticket settings");
  has(nudges, /views7d/); has(nudges, /waitlisted/);
  has(read("components/MyComponents/EventoForm.tsx"), /id="event-tickets-title"/, "ticket settings anchor exists");
  assert.ok(fs.existsSync(path.join(root, "app/(private)/myEvents/[id]/destaque/page.tsx")), "highlight route exists");

  const card = plain(read("components/MyComponents/organizer/TestimonialCard.tsx"));
  has(card, /method: "PUT", credentials: "same-origin", headers: \{ "Content-Type": "application\/json" \}/, "same-origin JSON PUT");
  has(card, /consent: true/); has(card, /method: "DELETE"/, "withdraw");
  has(card, /if \(!data \|\| !data\.eligible\) return null;/, "hidden when not eligible");
  has(card, /TESTIMONIAL_QUOTE_MAX/); has(card, /TESTIMONIAL_QUOTE_MIN/);
  has(card, /type="checkbox"/, "explicit consent checkbox");

  const myEvents = read("app/(private)/myEvents/page.tsx");
  has(myEvents, /\{user\?\.id && <OrganizerNudges \/>\}/); has(myEvents, /\{user\?\.id && <TestimonialCard \/>\}/);

  const form = plain(read("components/MyComponents/EventoForm.tsx"));
  has(form, /markPromoKitNextStep\(result\.evento\.id\); router\.push\(`\/eventos\/\$\{encodeURIComponent\(result\.evento\.id\)\}`\);/, "published flow marks the promo kit next step");
  const kit = read("components/MyComponents/promo/EventPromoKit.tsx");
  has(kit, /takePromoKitNextStep\(event\.id\)/); has(kit, /Abrir kit de divulgação/);
  has(read("lib/promoKitNextStep.ts"), /sessionStorage/, "only the event id, in this tab");
}

function checkAdmin() {
  assert.ok(fs.existsSync(path.join(root, ADMIN)), "admin growth page exists");
  const page = read(ADMIN);
  has(page, /<GrowthPanel \/>/); has(page, /<TestimonialsReview \/>/);
  const panel = read("components/MyComponents/admin/GrowthPanel.tsx");
  has(panel, /fetch\(`\/api\/admin\/growth\?dias=\$\{range\}`/, "range sent to the API");
  has(panel, /GROWTH_RANGES\.map/); has(panel, /aria-pressed=\{days === range\}/);
  has(panel, /aceitaram as métricas opcionais/, "explains the consent-based counting");
  const review = plain(read("components/MyComponents/admin/TestimonialsReview.tsx"));
  has(review, /method: "PATCH", credentials: "same-origin", headers: \{ "Content-Type": "application\/json" \}/);
  for (const status of ["APPROVED", "REJECTED", "PENDING"]) has(review, new RegExp(`review\\(item, "${status}"\\)`));
  has(read("components/ui/app-sidebar.tsx"), /\{ label: "Crescimento", href: "\/admin\/crescimento", icon: TrendingUp, roles: \["ADMIN"\] \}/, "admin navigation entry");
  has(read("components/MyComponents/admin/AdminShortcutGrid.tsx"), /href: "\/admin\/crescimento"/, "linked next to Destaques pagos");
}

checkHelpers();
checkRenders();
checkTracking();
checkTruth();
checkMotionAndA11y();
checkPitch();
checkOrganizerArea();
checkAdmin();
console.log("verify-sales-ui: OK");
