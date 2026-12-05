// Offline: static checks of the printable highlight report (route, metrics table, honest empty/error states, print),
// the links to it, the organizer Pix order helpers (copy code, stale notice) and the admin queue auto-refresh.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
// Windows checkouts use CRLF: normalize so multi-line patterns behave the same everywhere.
const read = file => fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

// Route
const routeFile = "app/(private)/myEvents/[id]/destaque/[promotionId]/page.tsx";
assert.ok(fs.existsSync(path.join(root, routeFile)), "report route exists");
const page = read(routeFile);
assert.doesNotMatch(page, /^"use client";/, "the report page is a server component");
assert.match(page, /title: "Relatório do destaque"/, "route metadata title");
assert.match(page, /import \{ getPromotionReport \} from "@\/app\/\(actions\)\/promotions\/action"/, "loads through the server action");
assert.match(page, /await getPromotionReport\(eventId, promotionId\)/, "calls getPromotionReport with both ids");
assert.match(page, /params: Promise<\{ id: string; promotionId: string \}>/, "Next 15: params are awaited");
assert.doesNotMatch(page, /:\s*any\b|as any\b/, "no any");
assert.doesNotMatch(page, /process\.env/, "no env access");

// Header
assert.match(page, /href=\{`\/eventos\/\$\{encodeURIComponent\(event\.id\)\}`\}/, "event name links to the public page");
assert.match(page, /font-mono[^"]*">\{promotion\.code\}/, "order code in mono");
assert.match(page, /formatPromotionDate\(startsAt\)\} a \$\{formatPromotionDate\(endsAt\)\}/, "period");
assert.match(page, /promotion\.courtesy && <span[^>]*>.*Cortesia<\/span>/, "courtesy badge");
assert.match(page, /`Em andamento · dia \$\{range\.daysElapsed\} de \$\{range\.totalDays\}`/, "running status with day X of Y");
assert.match(page, /"Encerrado"/, "ended status");

// Metrics table
const format = read("components/MyComponents/promotions/promotionResultFormat.ts");
assert.doesNotMatch(format, /"use client"/, "shared helpers work on the server and the client");
for (const label of ["Visualizações", "Cliques no ingresso", "Inscrições", "Lista de espera", "Check-ins"]) {
  assert.match(format, new RegExp(`label: "${label}"`), `metric ${label}`);
}
for (const key of ["views", "ticketClicks", "registrations", "waitlist", "checkIns"]) assert.match(format, new RegExp(`key: "${key}"`), `metric key ${key}`);
assert.match(page, /promotionResultRows\(result\)/, "table rows come from the shared metric list");
assert.match(page, /<table aria-labelledby="report-metrics-title" aria-describedby="report-metrics-range"/, "labelled table");
assert.match(page, /<th scope="col"[^>]*>Durante o destaque<\/th>/);
assert.match(page, /<th scope="col"[^>]*>Antes \(mesmo nº de dias\)<\/th>/);
assert.match(page, /<th scope="col"[^>]*>Variação<\/th>/);
assert.match(page, /<th scope="row"/, "row headers");
assert.match(page, /if \(value == null\) return <span[^>]*>sem base/, "null change reads \"sem base\", not 0%");
assert.match(page, /comparisonSentence\(result\)/, "explains the compared ranges");
assert.match(page, /Check-ins costumam acontecer no dia do evento/, "check-in note");

// Shared formatting
// The module only has type imports, so it runs on its own once transpiled.
const loadFormat = () => {
  const ts = require("typescript");
  const output = ts.transpileModule(format, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function("module", "exports", "require", output)(module, module.exports, () => { throw new Error("unexpected runtime import"); });
  return module.exports;
};
const helpers = loadFormat();
assert.equal(helpers.formatChange(12), "+12%");
assert.equal(helpers.formatChange(-8), "−8%", "true minus sign");
assert.equal(helpers.formatChange(0), "0%");
assert.equal(helpers.formatDayKey("2026-12-05"), "05/12");
const sample = {
  running: true, daysElapsed: 2, totalDays: 7, comparedDays: 2, hasData: true,
  during: { from: "2026-12-04", to: "2026-12-05", views: 10, ticketClicks: 2, registrations: 1, waitlist: 0, checkIns: 0 },
  before: { from: "2026-12-02", to: "2026-12-03", views: 5, ticketClicks: 0, registrations: 0, waitlist: 0, checkIns: 0 },
  change: { views: 100, ticketClicks: null, registrations: null, waitlist: null, checkIns: null },
};
assert.deepEqual(helpers.promotionResultRows(sample).map(row => [row.label, row.during, row.before, row.change]), [
  ["Visualizações", 10, 5, 100], ["Cliques no ingresso", 2, 0, null], ["Inscrições", 1, 0, null], ["Lista de espera", 0, 0, null], ["Check-ins", 0, 0, null],
]);
assert.equal(helpers.comparisonSentence(sample), "Destaque em andamento: comparamos os dias até hoje (04/12 a 05/12) com os 2 dias imediatamente anteriores (02/12 a 03/12).");

// Honest states
assert.match(page, /resultUnavailable \? \(\s*<div role="status"[\s\S]*?Não foi possível carregar os números agora[\s\S]*?<ReloadReportButton \/>/, "unavailable numbers: message and retry");
assert.match(page, /!result \|\| !result\.hasData \? \(\s*<div role="status"[\s\S]*?Ainda não há dados suficientes para este relatório\./, "no data: says so instead of showing zeros");
assert.match(page, /!report\.success \? \(/, "failure branch");
assert.match(page, /const notStarted = "Este destaque ainda não começou\. O relatório aparece no primeiro dia\.";/, "not-started copy matches the service");
assert.match(page, /\{report\.message \|\| loadError\}/, "shows the service message (not found, not started, generic)");
assert.match(page, /const panelHref = `\/myEvents\/\$\{encodeURIComponent\(id\)\}\/destaque`;/);
assert.match(page, /<Link href=\{panelHref\}>Voltar para o destaque do evento<\/Link>/, "error state links back to the highlight panel");
assert.match(page, /catch \{\s*return \{ success: false, message: loadError \};/, "thrown errors become a message, not a crash");
assert.doesNotMatch(page, /compartilh|público pode|link público/i, "private report: no public sharing");

// Print
const actions = read("components/MyComponents/promotions/PromotionReportActions.tsx");
assert.match(actions, /^"use client";/, "only the buttons are client code");
assert.match(actions, /onClick=\{\(\) => window\.print\(\)\}/, "print button");
assert.match(actions, /Imprimir ou salvar PDF/);
assert.match(actions, /onClick=\{\(\) => window\.location\.reload\(\)\}/, "retry reloads the page");
assert.match(actions, /print:hidden/, "buttons are hidden on paper");
assert.match(page, /<PrintReportButton \/>/);
assert.match(page, /data-print-report/, "print scope marker");
assert.match(page, /print:hidden">← Destaque do evento<\/Link>/, "back link hidden on paper");
assert.match(page, /print:shadow-none/);
const css = read("app/globals.css");
assert.match(css, /body:has\(\[data-print-report\]\) :has\(> #conteudo\) > :not\(#conteudo\)/, "site header and footer hidden on paper");
assert.match(css, /body:has\(\[data-print-report\]\) :has\(> #conteudo\) \{\s*height: auto !important;\s*overflow: visible !important;/, "the scrolling shell grows when printing");
assert.match(css, /\.dark \[data-print-report\] \{\s*color-scheme: light;/, "dark theme prints in light colors");

// Links to the report
const panel = read("components/MyComponents/promotions/PromoteEventPanel.tsx");
assert.match(panel, /const rows = result \? promotionResultRows\(result\) : \[\];/, "result card shows all five metrics");
assert.match(panel, /href=\{`\/myEvents\/\$\{encodeURIComponent\(eventId\)\}\/destaque\/\$\{encodeURIComponent\(result\.promotionId\)\}`\}[^]*?Ver relatório completo/, "result card links to the full report");
assert.match(panel, /const hasStarted = \(item: Pick<PromotionView, "status" \| "startsAt">\) => item\.status === "ACTIVE" && item\.startsAt != null && new Date\(item\.startsAt\)\.getTime\(\) <= Date\.now\(\);/, "history link only for started ACTIVE items");
assert.match(panel, /\{hasStarted\(item\) && <Link href=\{`\/myEvents\/\$\{encodeURIComponent\(overview\.event\.id\)\}\/destaque\/\$\{encodeURIComponent\(item\.id\)\}`\}[^>]*>.*Relatório<\/Link>\}/, "history Relatório link");
assert.match(panel, /Sem base de comparação/, "the card keeps its own null wording");
const admin = read("components/MyComponents/promotions/AdminPromotions.tsx");
assert.match(admin, /const started = item\.startsAt != null && !scheduled;/, "scheduled highlights have no report");
assert.match(admin, /\{started && <Link href=\{`\/myEvents\/\$\{encodeURIComponent\(item\.event\.id\)\}\/destaque\/\$\{encodeURIComponent\(item\.id\)\}`\}[^>]*>.*Relatório<\/Link>\}/, "admin Relatório link");

// Organizer Pix order: copy the order code and the stale-order notice
assert.match(panel, /const copyOrderCode = \(code: string\) => copyText\(code, "Identificador copiado\.",/, "copy code reuses the clipboard helper");
assert.match(panel, /const copyPixKey = \(key: string\) => copyText\(key, "Chave Pix copiada\.",/, "Pix key copy unchanged");
assert.match(panel, /onClick=\{\(\) => void copyOrderCode\(open\.code\)\}><Copy[^>]*\/>Copiar<\/Button>/, "Copiar button next to the code");
assert.match(panel, /Cole o identificador na descrição do Pix para confirmarmos mais rápido\./, "code hint");
assert.match(panel, /\{isStalePromotionOrder\(open\.createdAt, new Date\(\)\) && \(\s*<p role="status"[^>]*amber[^>]*>[\s\S]*?Seu pedido está aberto há mais de \{STALE_PROMOTION_ORDER_HOURS\} horas\. Se você já fez o Pix, clique em “Já paguei” para entrarmos na fila de confirmação\. Se desistiu, cancele o pedido\./, "stale-order notice");
const stale = panel.indexOf("isStalePromotionOrder(open.createdAt"), form = panel.indexOf("onSubmit={(event) => submitPaid(event, open.id)}");
assert.ok(stale > 0 && stale < form, "stale notice sits above the form");
assert.ok(panel.indexOf('open?.status === "PENDING_PAYMENT"') < stale, "stale notice is inside the Pix section");

// Admin queue auto-refresh
assert.match(admin, /const AUTO_REFRESH_MS = 60_000;/, "refreshes every 60 s");
assert.match(admin, /if \(silent && inFlight\.current\) return;/, "background refresh never overlaps a running load");
assert.match(admin, /if \(!silent\) \{ setLoading\(true\); setError\(""\); \}/, "background refresh shows no skeleton");
assert.match(admin, /if \(id === request\.current\) \{ inFlight\.current = false; setLoading\(false\); \}/);
assert.match(admin, /const refresh = \(\) => \{ if \(document\.visibilityState === "visible"\) void load\(\{ silent: true \}\); \};/, "only while visible");
assert.match(admin, /window\.setInterval\(refresh, AUTO_REFRESH_MS\)/);
assert.match(admin, /document\.addEventListener\("visibilitychange", refresh\)/);
assert.match(admin, /window\.addEventListener\("focus", refresh\)/);
assert.match(admin, /window\.clearInterval\(timer\);\s*document\.removeEventListener\("visibilitychange", refresh\);\s*window\.removeEventListener\("focus", refresh\);/, "cleanup");
assert.match(admin, /onClick=\{\(\) => void load\(\)\}>Atualizar<\/Button>/, "manual refresh kept");

// Registered in the offline runner
assert.match(read("scripts/run-offline-tests.cjs"), /"verify-promotion-report-ui\.cjs"/, "registered in run-offline-tests");

console.log("PASS promotion report UI: route and action, five metrics with \"sem base\", honest empty/unavailable/error states, print, links from panel and admin, order code copy, stale notice, admin auto-refresh.");
