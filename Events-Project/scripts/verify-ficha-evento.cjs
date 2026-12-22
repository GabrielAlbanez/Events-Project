// Offline checks for the map drawer ("ficha do evento"): every row of the spec table shows exactly its line and buttons
// (lib/eventDrawerCase), the "past" rule with a fixed `now`, the consent-only counters and the drawer wiring.
// Pure modules are transpiled in memory; nothing touches a database or the network.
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
const time = load("lib/eventTime.ts");
const { drawerCase, eventIsPast, drawerPriceLabel } = load("lib/eventDrawerCase.ts", { "@/lib/eventTime": time });

const R$ = cents => drawerPriceLabel(cents);
const reg = (extra = {}) => ({ phase: "ready", data: { capacity: null, confirmedCount: 0, requiresApproval: false, ticketSale: false, ticketSalesPaused: false, status: null, ...extra } });
const base = { status: "PUBLISHED", isPast: false, isFree: false, priceCents: 5000, externalUrl: null, hasPage: true, viewer: "visitor", registration: reg(), purchase: { phase: "idle" } };
const sale = (state, priceCents = 5000, extra = {}) => ({ ...base, registration: reg({ ticketSale: true, ...extra }), purchase: { phase: "ready", state, priceCents } });
const view = input => {
  const result = drawerCase(input);
  return { id: result.id, line: result.line, primary: result.primary && result.primary.label, primaryKind: result.primary && result.primary.kind, secondary: result.secondary && result.secondary.label };
};
const PAGE = "Ver página completa";
const BUY_KINDS = new Set(["buy", "pay", "external"]);

// Criterion 3: each row of the table.
const rows = [
  ["A available", sale("available"), { id: "A", line: R$(5000), primary: "Comprar ingresso", primaryKind: "buy", secondary: PAGE }],
  ["A login", sale("login"), { id: "A", line: R$(5000), primary: "Comprar ingresso", primaryKind: "buy", secondary: PAGE }],
  ["A1 pending", sale("pending"), { id: "A1", line: R$(5000), primary: "Concluir pagamento", primaryKind: "pay", secondary: PAGE }],
  ["A2 owned", sale("owned"), { id: "A2", line: "Ingresso garantido", primary: "Ver meu ingresso", primaryKind: "my_ticket", secondary: PAGE }],
  ["A3 approval", sale("approval", 5000, { requiresApproval: true }), { id: "A3", line: R$(5000), primary: "Pedir para participar", primaryKind: "request", secondary: PAGE }],
  ["A3 pending request", sale("approval", 5000, { requiresApproval: true, status: "PENDING" }), { id: "A3", line: R$(5000), primary: "Ver meu pedido", primaryKind: "request", secondary: PAGE }],
  ["A3 approved request", sale("approval", 5000, { requiresApproval: true, status: "APPROVED" }), { id: "A3", line: R$(5000), primary: "Ver meu pedido", primaryKind: "request", secondary: PAGE }],
  ["B free", { ...base, isFree: true, priceCents: 0 }, { id: "B", line: "Entrada gratuita", primary: "Confirmar presença", primaryKind: "register", secondary: PAGE }],
  ["B free with approval", { ...base, isFree: true, registration: reg({ requiresApproval: true }) }, { id: "B", line: "Entrada gratuita", primary: "Pedir para participar", primaryKind: "register", secondary: PAGE }],
  ["B free with external link", { ...base, isFree: true, externalUrl: "https://example.com" }, { id: "B", line: "Entrada gratuita", primary: "Confirmar presença", primaryKind: "register", secondary: PAGE }],
  ["B1 free full", { ...base, isFree: true, registration: reg({ capacity: 10, confirmedCount: 10 }) }, { id: "B1", line: "Vagas esgotadas", primary: "Entrar na lista de espera", primaryKind: "register", secondary: PAGE }],
  ["B2 confirmed", { ...base, isFree: true, registration: reg({ status: "CONFIRMED" }) }, { id: "B2", line: "Presença confirmada", primary: PAGE, primaryKind: "page", secondary: null }],
  ["B2 waitlisted", { ...base, isFree: true, registration: reg({ capacity: 1, confirmedCount: 1, status: "WAITLISTED" }) }, { id: "B2", line: "Você está na lista de espera", primary: PAGE, primaryKind: "page", secondary: null }],
  ["C sold out", sale("sold_out"), { id: "C", line: `${R$(5000)} · Esgotado`, primary: PAGE, primaryKind: "page", secondary: null }],
  ["D external", { ...base, externalUrl: "https://example.com" }, { id: "D", line: R$(5000), primary: "Comprar ingresso ↗", primaryKind: "external", secondary: PAGE }],
  ["D external, no price", { ...base, priceCents: 0, externalUrl: "https://example.com" }, { id: "D", line: "Valor não informado", primary: "Comprar ingresso ↗", primaryKind: "external", secondary: PAGE }],
  ["D1 no sale, no link", base, { id: "D1", line: R$(5000), primary: PAGE, primaryKind: "page", secondary: null }],
  ["D1 no price", { ...base, priceCents: 0 }, { id: "D1", line: "Valor não informado", primary: PAGE, primaryKind: "page", secondary: null }],
  ["D1 payments off", sale("unavailable"), { id: "D1", line: R$(5000), primary: PAGE, primaryKind: "page", secondary: null }],
  ["D2 paused", { ...base, registration: reg({ ticketSalesPaused: true }) }, { id: "D2", line: `${R$(5000)} · Vendas pausadas`, primary: PAGE, primaryKind: "page", secondary: null }],
  ["E past", { ...base, isPast: true, externalUrl: "https://example.com" }, { id: "E", line: "Este evento já aconteceu", primary: "Voltar ao mapa", primaryKind: "close", secondary: PAGE }],
  ["E ended status", { ...sale("available"), status: "ENDED" }, { id: "E", line: "Este evento já aconteceu", primary: "Voltar ao mapa", primaryKind: "close", secondary: PAGE }],
  ["F closed", sale("closed"), { id: "F", line: `${R$(5000)} · Vendas encerradas`, primary: PAGE, primaryKind: "page", secondary: null }],
  ["G cancelled", { ...sale("available"), status: "CANCELLED" }, { id: "G", line: "Evento cancelado", primary: "Voltar ao mapa", primaryKind: "close", secondary: PAGE }],
  ["owner", { ...base, viewer: "owner", externalUrl: "https://example.com" }, { id: "owner", line: R$(5000), primary: PAGE, primaryKind: "page", secondary: null }],
  ["own_event", sale("own_event"), { id: "owner", line: R$(5000), primary: PAGE, primaryKind: "page", secondary: null }],
];
for (const [name, input, expected] of rows) assert.deepEqual(view(input), expected, name);
assert.equal(R$(5000), "R$\u00a050,00");
assert.equal(drawerPriceLabel(0), null, "rule 6: no invented price");
assert.ok(rows.every(([, input]) => !/a partir de/i.test(drawerCase(input).line)), "rule 5: no 'a partir de'");
// The sale state's price wins over the catalog one.
assert.equal(drawerCase({ ...sale("available", 7000), priceCents: 5000 }).line, R$(7000));

// Rule 14: while the sale state loads, the primary holds its slot disabled; a failure becomes "Ver página completa".
for (const input of [{ ...base, registration: { phase: "loading" } }, { ...base, viewer: "loading" }, { ...base, registration: reg({ ticketSale: true }), purchase: { phase: "loading" } }, { ...base, registration: reg({ ticketSale: true }), purchase: { phase: "idle" } }]) {
  assert.deepEqual(view(input), { id: "loading", line: R$(5000), primary: "Carregando…", primaryKind: "loading", secondary: PAGE });
  assert.equal(drawerCase(input).hideBodyTicket, true, "no body buy link while loading");
}
for (const input of [{ ...base, registration: { phase: "error" } }, { ...base, registration: reg({ ticketSale: true }), purchase: { phase: "error" } }]) {
  assert.deepEqual(view(input), { id: "error", line: R$(5000), primary: PAGE, primaryKind: "page", secondary: null });
  // Review of PR #48: the body's "Comprar ingresso · R$ …" link (internal or external) is hidden too.
  assert.equal(drawerCase(input).hideBodyTicket, true, "no body buy link after a failed read");
  assert.equal(drawerCase({ ...input, externalUrl: "https://example.com/ingressos" }).hideBodyTicket, true, "no external body buy link after a failed read");
}
// Criterion 6: no active purchase in C, D2, E, F and G; rule 18: past and cancelled are inactive.
for (const [name, input] of rows.filter(([name]) => /^(C|D2|E|F|G) /.test(name))) {
  const result = drawerCase(input);
  assert.ok(!BUY_KINDS.has(result.primary.kind) && !(result.secondary && BUY_KINDS.has(result.secondary.kind)), name);
}
for (const [name, input] of rows.filter(([name]) => /^(E|G) /.test(name))) assert.equal(drawerCase(input).inactive, true, name);
// Rule 15 / criterion 4: when the footer sells, the body's buy link is hidden.
for (const [name, input] of rows) if (BUY_KINDS.has(drawerCase(input).primary.kind)) assert.equal(drawerCase(input).hideBodyTicket, true, name);
// Free + external link: the access link stays in the body.
assert.equal(drawerCase({ ...base, isFree: true, externalUrl: "https://example.com" }).hideBodyTicket, false);
// No event page (no id): never a "Ver página completa" without a destination.
assert.deepEqual(view({ ...base, hasPage: false, externalUrl: "https://example.com" }), { id: "D", line: R$(5000), primary: "Comprar ingresso ↗", primaryKind: "external", secondary: null });
assert.equal(drawerCase({ ...base, hasPage: false, isPast: true }).secondary, null);

// Criterion 7 / rule 17: past, with a fixed `now` (São Paulo is UTC-3, no DST).
const sp = { timezone: "America/Sao_Paulo" };
const at = iso => new Date(iso);
// Ends today at 23:00, seen at 22:00: not past; seen at 23:01: past.
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-20", dataFim: "2026-12-20", startTime: "20:00", endTime: "23:00" }, at("2026-12-21T01:00:00Z")), false);
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-20", dataFim: "2026-12-20", startTime: "20:00", endTime: "23:00" }, at("2026-12-21T02:01:00Z")), true);
// Crosses midnight (22:00 to 04:00): still on at 02:00 the next day, over at 04:01.
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-20", dataFim: "2026-12-20", startTime: "22:00", endTime: "04:00" }, at("2026-12-21T05:00:00Z")), false);
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-20", dataFim: "2026-12-20", startTime: "22:00", endTime: "04:00" }, at("2026-12-21T07:01:00Z")), true);
// Without endTime: 23:59 of the last day.
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-18", dataFim: "2026-12-20", startTime: "10:00", endTime: null }, at("2026-12-21T02:58:00Z")), false);
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-18", dataFim: "2026-12-20", startTime: "10:00", endTime: null }, at("2026-12-21T03:00:00Z")), true);
// Multi-day event with endTime earlier than startTime ends on its last day (the overnight rule is only for one-day events).
assert.equal(eventIsPast({ ...sp, dataInicio: "2026-12-19", dataFim: "2026-12-20", startTime: "22:00", endTime: "04:00" }, at("2026-12-20T08:00:00Z")), true);
// Another timezone: Lisbon (UTC+0 in December) ends 23:00 local = 23:00Z, earlier than the same clock in São Paulo.
const lisbon = { dataInicio: "2026-12-20", dataFim: "2026-12-20", startTime: "20:00", endTime: "23:00", timezone: "Europe/Lisbon" };
assert.equal(eventIsPast(lisbon, at("2026-12-20T22:59:00Z")), false);
assert.equal(eventIsPast(lisbon, at("2026-12-20T23:01:00Z")), true);
assert.equal(eventIsPast({ ...lisbon, timezone: "America/Sao_Paulo" }, at("2026-12-20T23:01:00Z")), false, "same clock in São Paulo is still on");
// Missing timezone falls back to São Paulo; unknown dates are never past; ISO dates keep their calendar day.
assert.equal(eventIsPast({ dataInicio: "2026-12-20", endTime: "23:00" }, at("2026-12-21T01:00:00Z")), false);
assert.equal(eventIsPast({ dataInicio: "" }, at("2030-01-01T00:00:00Z")), false);
assert.equal(eventIsPast({ dataInicio: "2026-12-20T00:00:00.000Z", endTime: "23:00", ...sp }, at("2026-12-21T02:01:00Z")), true);

// Counters (criterion 9): appended at the end, consent-only through trackMarketing, shown in the growth panel.
const marketing = load("lib/growth/marketing.ts");
assert.deepEqual(marketing.MARKETING_METRIC_KEYS.slice(14, 18), ["drawer_open", "drawer_buy_click", "drawer_page_click", "drawer_route_click"], "positions never move; later keys go after them");
assert.equal(marketing.MARKETING_METRIC_KEYS.indexOf("reveillon_home_click"), 13, "older keys keep their position");
assert.equal(marketing.MARKETING_THROTTLE_MS.drawer_open, 3_600_000);
for (const key of ["drawer_buy_click", "drawer_page_click", "drawer_route_click"]) assert.equal(marketing.MARKETING_THROTTLE_MS[key], 60_000, key);
assert.match(read("lib/growth/trackMarketing.ts"), /if \(!hasMetricConsent\(\)\) return;/, "no consent, no request");
const funnel = read("lib/services/growthFunnel.ts");
for (const [key, field] of [["drawer_open", "drawerOpens"], ["drawer_buy_click", "drawerBuyClicks"], ["drawer_page_click", "drawerPageClicks"], ["drawer_route_click", "drawerRouteClicks"]]) {
  assert.match(funnel, new RegExp(`row\\.key === "${key}"\\) campaigns\\.${field} \\+= row\\.count`), key);
  assert.match(read("components/MyComponents/admin/GrowthPanel.tsx"), new RegExp(`data\\.campaigns\\.${field}`), field);
}

// Drawer wiring (criteria 4, 5, 8, 9): one route action and no Google Maps link, counters only through trackMarketing,
// the sale state is read only when the registration says EventMap sells, and the external link keeps "ticket".
const drawer = read("components/MyComponents/DrawerEventos.tsx");
assert.doesNotMatch(drawer, /Abrir no Google Maps|google\.com\/maps/, "no Google Maps in the drawer");
assert.equal((drawer.match(/Traçar rota/g) || []).length, 1, "a single route action");
for (const key of ["drawer_open", "drawer_buy_click", "drawer_page_click", "drawer_route_click"]) assert.match(drawer, new RegExp(`trackMarketing\\("${key}"\\)`), key);
assert.doesNotMatch(drawer, /fetch\(["'`]\/api\/marketing-metric/, "counters go through trackMarketing (consent)");
assert.match(drawer, /getTicketPurchaseState\(/);
assert.match(drawer, /ticketSale === true/, "sale state only when the registration sells on EventMap");
assert.match(drawer, /hasMetricConsent\(\)\) trackEngagement\(/, "external link keeps the consent-only ticket counter");
assert.match(drawer, /#ticket-title/);
assert.match(drawer, /registration-title/);
assert.match(drawer, /hideTicketCta=\{/);
assert.match(drawer, /participationClosed=\{/);
assert.doesNotMatch(drawer, /seatsLeft|vagas restantes/, "no remaining seats or urgency");
// The event page does not use the drawer-only props.
const page = read("app/eventos/[id]/page.tsx");
assert.doesNotMatch(page, /hideTicketCta|participationClosed|onRegistration/);

console.log("verify-ficha-evento: ok");
