// Offline: runs the real queue helpers and checks the wiring of the admin review workspace.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const previous = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  module._compile(outputText, filename);
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolve.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, ...rest);
};
const queue = require(path.join(root, "lib/adminReviewQueue.ts"));
Module._resolveFilename = resolve;
if (previous) require.extensions[".ts"] = previous; else delete require.extensions[".ts"];

const now = new Date(2026, 10, 22, 12);
const base = { nome: "Evento", banner: "/b.jpg", carrossel: [], descricao: "Descrição completa o suficiente.", dataInicio: "2026-12-10", dataFim: "2026-12-10", user: null, linkParaCompra: "", endereco: "Rua A", lat: -23, lng: -46, validate: false, status: "PENDING" };
const make = (id, extra = {}) => ({ ...base, id, nome: id, ...extra });
const events = [
  make("newest"),
  make("published", { status: "PUBLISHED", validate: true }),
  make("imported", { aiImport: { sourceUrl: "https://www.sympla.com.br/e/1", sourceVerifiedAt: "2026-11-20" } }),
  make("changes", { status: "CHANGES_REQUESTED" }),
  make("cancelled", { status: "CANCELLED" }),
  make("ended", { status: "ENDED" }),
  make("oldest"),
];

// Counts and default tab
assert.deepEqual(queue.countByTab(events), { pending: 3, published: 1, changes: 1, cancelled: 1, ended: 1, all: 7 });
assert.deepEqual(queue.countByTab(events, true), { pending: 1, published: 0, changes: 0, cancelled: 0, ended: 0, all: 1 });
assert.equal(queue.defaultTab(events), "pending");
assert.equal(queue.defaultTab(events.filter(event => event.status !== "PENDING")), "all");
assert.equal(queue.effectiveStatus({ validate: true }), "PUBLISHED", "legacy row without status");
assert.equal(queue.effectiveStatus({ validate: false }), "PENDING");

// Filter (including the ?importados=pendentes shortcut) and accent-insensitive search
assert.deepEqual(queue.filterQueue(events, { tab: "pending", importedOnly: true, query: "" }).map(event => event.id), ["imported"]);
const accented = [make("a", { organizerName: "Associação Música" }), make("b")];
assert.deepEqual(queue.filterQueue(accented, { tab: "all", importedOnly: false, query: "associacao musica" }).map(event => event.id), ["a"]);

// Sort: pending defaults to "Começa antes" (soonest first); "oldest" is the reverse of the API's updatedAt desc
assert.equal(queue.defaultSort("pending"), "eventDate");
assert.equal(queue.queueSortLabels.eventDate, "Começa antes");
assert.equal(Object.keys(queue.queueSortLabels)[0], "eventDate", "the default sort leads the menu");
assert.equal(queue.defaultSort("published"), "recent");
const pending = queue.filterQueue(events, { tab: "pending", importedOnly: false, query: "" });
const snapshot = pending.map(event => event.id);
assert.deepEqual(queue.sortQueue(pending, "oldest").map(event => event.id), ["oldest", "imported", "newest"]);
assert.deepEqual(pending.map(event => event.id), snapshot, "sort must not mutate its input");
assert.deepEqual(queue.sortQueue([make("late", { dataInicio: "2027-01-01" }), make("bad", { dataInicio: "x" }), make("soon", { dataInicio: "2026-12-01" })], "eventDate", now).map(event => event.id), ["soon", "late", "bad"]);
// Upcoming and ongoing first (by start), then events whose date passed, then events without a date
const dated = [
  make("none", { dataInicio: "" }),
  make("past", { dataInicio: "2026-11-01", dataFim: "2026-11-02" }),
  make("week", { dataInicio: "2026-11-29" }),
  make("ongoing", { dataInicio: "2026-11-20", dataFim: "2026-11-25" }),
  make("tomorrow", { dataInicio: "2026-11-23" }),
];
assert.deepEqual(queue.sortQueue(dated, "eventDate", now).map(event => event.id), ["ongoing", "tomorrow", "week", "past", "none"]);

// Queue row facts: relative start (urgent up to SOON_DAYS), city only, compact price
const when = extra => queue.relativeStart({ dataInicio: "", dataFim: "", ...extra }, now);
assert.equal(when({}), null);
assert.deepEqual(when({ dataInicio: "2026-11-22" }), { label: "hoje", tone: "soon", days: 0 });
assert.equal(when({ dataInicio: "2026-11-23" }).label, "amanhã");
assert.deepEqual(when({ dataInicio: "2026-11-25" }), { label: "em 3 dias", tone: "soon", days: 3 });
assert.deepEqual(when({ dataInicio: "2026-11-30" }), { label: "em 8 dias", tone: "later", days: 8 });
assert.equal(when({ dataInicio: "2026-11-20", dataFim: "2026-11-24" }).tone, "live");
assert.equal(when({ dataInicio: "2026-11-01" }).tone, "past");
assert.match(when({ dataInicio: "2027-01-12" }).label, /^12 jan/);
assert.equal(queue.SOON_DAYS, 3);
assert.equal(queue.cityOf("Rua Lupércio Arruda Camargo, 111, Campinas, SP, 13088-658"), "Campinas");
assert.equal(queue.cityOf("Av. Paulista, 1000 - Bela Vista, São Paulo - SP"), "São Paulo");
assert.equal(queue.cityOf("Teatro Municipal"), null);
assert.equal(queue.cityOf(""), null);
assert.equal(queue.shortPrice({ isFree: true }), "Grátis");
assert.match(queue.shortPrice({ isFree: false, priceCents: 2500 }), /25,00/);
assert.equal(queue.shortPrice({ isFree: false, priceCents: 0 }), null, "unknown price is hidden, not invented");

// Next pending wraps, skips decided events and ends with null
const order = queue.sortQueue(pending, "oldest");
assert.equal(queue.nextPendingId(order, "oldest"), "imported");
assert.equal(queue.nextPendingId(order, "newest"), "oldest", "wraps around");
assert.equal(queue.nextPendingId(order, "oldest", new Set(["oldest", "imported"])), "newest");
assert.equal(queue.nextPendingId([make("only")], "only"), null);
assert.equal(queue.nextPendingId([make("p", { status: "PUBLISHED" })], "p"), null);

// Data problems come only from loaded fields
assert.deepEqual(queue.reviewProblems(make("ok"), now), []);
const ids = extra => queue.reviewProblems(make("x", extra), now).map(problem => problem.id);
assert.ok(ids({ banner: "" }).includes("banner"));
assert.ok(ids({ endereco: " " }).includes("address"));
assert.ok(ids({ lat: null }).includes("coordinates"));
assert.ok(ids({ dataInicio: "" }).includes("date"));
assert.ok(ids({ dataFim: "2026-12-01" }).includes("date-order"));
assert.ok(ids({ dataInicio: "2026-01-01", dataFim: "2026-01-02" }).includes("past"));
assert.ok(!ids({ dataInicio: "2026-01-01", dataFim: "2026-01-02", status: "ENDED" }).includes("past"), "past is only a pending-review problem");
assert.ok(ids({ isFree: false, priceCents: 0, linkParaCompra: "" }).includes("price"));
assert.ok(!ids({ isFree: false, priceCents: 0, linkParaCompra: "https://www.sympla.com.br/evento/x/1" }).includes("price"), "official ticket link: the page shows “Consulte os ingressos”");
assert.ok(ids({ isFree: false, priceCents: 0, linkParaCompra: "javascript:alert(1)" }).includes("price"));
assert.deepEqual(queue.queueSummary(events, now), { pending: 3, imported: 1, withProblems: 0 });

// Links and formatting
assert.equal(queue.safeHref("javascript:alert(1)"), null);
assert.equal(queue.safeHref("//evil.example/x"), null);
assert.equal(queue.safeHref("data:text/html,x"), null);
assert.equal(queue.safeHref("/uploads/a.jpg"), "/uploads/a.jpg");
assert.equal(queue.safeHref("https://www.sympla.com.br/e/1"), "https://www.sympla.com.br/e/1");
assert.equal(queue.formatPrice({ isFree: true }), "Gratuito");
assert.match(queue.formatPrice({ isFree: false, priceCents: 2500 }), /25,00/);
assert.equal(queue.formatPrice({ isFree: false, priceCents: 0 }), "Preço não informado");
assert.equal(queue.formatSchedule({ dataInicio: "", dataFim: "" }), "Data não informada");

// Wiring
// The agenda's interactive part lives in AgendaClient; page.tsx is the server wrapper that pre-renders events.
const page = read("app/(publicRoutes)/EventsCreated/AgendaClient.tsx");
const workspace = read("components/MyComponents/admin/AdminReviewWorkspace.tsx");
const detail = read("components/MyComponents/admin/AdminReviewDetail.tsx");
const dialogs = read("components/MyComponents/admin/AdminReviewDialogs.tsx");
const row = read("components/MyComponents/admin/AdminReviewQueue.tsx");

assert.match(page, /user\?\.role === "ADMIN"\) \{\s*return <AdminReviewWorkspace/, "admin gets the workspace");
for (const text of ["<TableEventsClient", "<PublicEventFilters", "Agenda de eventos", "filterDiscovery(events, discovery)", '"/api/AllEvents"']) assert.ok(page.includes(text), "public agenda keeps " + text);
assert.ok(page.includes('"/api/admin/events"') && page.includes('"update-events"') && page.includes('"events-changed"'), "data and realtime stay wired");

assert.match(workspace, /validate: validateEvents/);
assert.match(workspace, /requestCorrection: solicitarCorrecao/);
assert.match(workspace, /remove: deleteEvents/);
assert.match(workspace, /get\("importados"\) === "pendentes"/);
assert.ok(workspace.includes("Importados aguardando validação") && workspace.includes("Ver todos"));
assert.ok(workspace.includes("Atualizações automáticas indisponíveis") && workspace.includes("Tentar novamente"));

// Never optimistic: list changes only after the server's success check
for (const [name, guard, patch] of [
  ["publish", 'if (!validated.includes(event.id))', 'status: "PUBLISHED"'],
  ["correction", "if (!result.success)", 'status: "CHANGES_REQUESTED"'],
  ["delete", 'if (result.status !== "success") return', "list.filter(item => !ids.includes(item.id))"],
]) assert.ok(workspace.indexOf(guard) > -1 && workspace.indexOf(guard) < workspace.indexOf(patch), name + " waits for the result");

// Destructive actions go through an explicit dialog, without keyboard shortcuts
assert.ok(!/onDelete=\{[^}]*actions\.remove/.test(workspace));
assert.equal((workspace.match(/actions\.remove\(/g) || []).length, 1, "delete has one call site");
assert.ok(workspace.indexOf("async function confirmDelete") < workspace.indexOf("actions.remove("));
assert.ok(workspace.includes("<DeleteDialog") && workspace.includes("onConfirm={confirmDelete}"));
assert.ok(dialogs.includes("Esta ação não pode ser desfeita") && dialogs.includes("Excluir definitivamente") && dialogs.includes('role="alert"'));
assert.match(workspace, /event\.key !== "ArrowDown" && event\.key !== "ArrowUp"/, "the only list shortcuts are navigation");
assert.ok(!/addEventListener\("keydown"/.test(workspace), "no global shortcuts");

// Accessibility contract
for (const text of ['role="tablist"', 'role="tab"', "aria-selected", "aria-controls"]) assert.ok(row.includes(text), text);
assert.ok(workspace.includes('role="tabpanel"') && workspace.includes("SheetTitle") && workspace.includes("motion-reduce"));
assert.ok(detail.includes('rel="noopener noreferrer"') && detail.includes("safeHref"));

// Automatic triage: verdict badge in the row, full panel (reasons, trust, AI) in the detail; nothing without triage
const triage = read("components/MyComponents/admin/AdminTriageBadge.tsx");
for (const text of ["Publicado automaticamente", "Devolvido para correção", "Precisa da sua revisão", 'NEW: "Novo"', 'TESTING: "Em teste"', 'TRUSTED: "Confiável"', "Imagem conferida por IA", "triage.reasons.map"]) assert.ok(triage.includes(text), "triage shows " + text);
assert.ok(!/🟢|🟡|🔴/u.test(triage), "triage uses icons, not emoji");
assert.match(row, /event\.triage \? <m\.span key=\{event\.triage\.createdAt\}[^\n]*<TriageBadge triage=\{event\.triage\} compact \/>/);
assert.match(detail, /\{event\.triage && <TriagePanel triage=\{event\.triage\} eventId=\{event\.id\} \/>\}/);

// Overview: zero values never render as a stat; progress comes only from confirmed decisions
assert.deepEqual(queue.overviewStats({ imported: 0, withProblems: 0 }, 0), []);
assert.deepEqual(queue.overviewStats({ imported: 2, withProblems: 0 }, 1).map(stat => stat.id), ["imported", "decided"]);
assert.equal(queue.queueProgress(0, 0), 0);
assert.equal(queue.queueProgress(0, 4), 0);
assert.equal(queue.queueProgress(1, 3), 0.25);
assert.equal(queue.queueProgress(4, 0), 1);
assert.ok(row.includes('count === 0 ? "bg-transparent'), "zero tab count stays neutral");
assert.ok(workspace.includes("summary.pending > 0 ? <CountUp"), "the count-up is hidden at zero");

// Reduced motion
assert.ok(workspace.includes('reducedMotion="user"'));
assert.ok(workspace.includes("if (reducedMotion) { release(true); return; }"), "no success hold with reduced motion");
assert.ok(workspace.includes("!isDesktop || reducedMotion"), "no artwork flight with reduced motion");
assert.ok(workspace.includes("const entrance = !reducedMotion"), "no stagger with reduced motion");
for (const [name, source] of [["queue", row], ["detail", detail]]) assert.ok(source.includes("useReducedMotion()") && source.includes("motion-reduce:"), name + " respects reduced motion");
assert.ok(row.includes("if (reduced || from === value)"), "count-up jumps to the value");

// Exit and advance happen only after a confirmed result, and socket refreshes do not animate
assert.equal(workspace.split("setConfirmedExitIds(").length, 2, "exit ids have one writer");
assert.ok(workspace.indexOf("function advanceFrom") < workspace.indexOf("setConfirmedExitIds(decided)") && workspace.indexOf("setConfirmedExitIds(decided)") < workspace.indexOf("async function publish"));
for (const call of ['advanceFrom([event.id], order, "Evento publicado."', 'advanceFrom([event.id], order, "Pedido de correção', "advanceFrom(ids, order"]) assert.equal(workspace.split(call).length, 2, call);
assert.ok(workspace.indexOf("if (!validated.includes(event.id))") < workspace.indexOf('advanceFrom([event.id], order, "Evento publicado."'));
assert.ok(workspace.indexOf("if (!result.success)") < workspace.indexOf('advanceFrom([event.id], order, "Pedido de correção'));
assert.ok(workspace.indexOf('if (result.status !== "success") return') < workspace.indexOf("advanceFrom(ids, order"));
assert.ok(row.includes("confirmed?.has(event.id)") && row.includes("transition: { duration: 0 }"), "unconfirmed removals do not slide");
assert.ok(row.includes("layoutDependency={layoutTick}"), "reflow only after a confirmed decision");
assert.ok(row.includes("const [enter] = useState(entrance)") && row.includes('enter && !reduced && "') && row.includes("motion-reduce:animate-none"), "stagger only on first load or tab change");
assert.ok(row.includes("variants={variants} initial={false}"), "rows never depend on lazy motion features to become visible");
assert.ok(!/animate=\{\{[^}]*(width|height|top|left|margin|padding)/.test(row + detail + workspace), "transform and opacity only");

// Slim header: one connection indicator; the offline banner only after a lasting failure, never while connecting
assert.equal((workspace.match(/<LiveIndicator /g) || []).length, 1, "a single connection indicator");
assert.ok(workspace.indexOf('liveState === "offline" && <div') > -1 && workspace.indexOf('liveState === "offline" && <div') < workspace.indexOf("Atualizações automáticas indisponíveis"), "banner only when offline");
assert.ok(!workspace.includes("!socketConnected && <div"), "connecting is not offline");
assert.match(workspace, /return connected \? "live" : offline \? "offline" : "connecting";/);
assert.ok(!workspace.includes("bg-primary text-white"), "no saturated hero band");
for (const stat of ['id: "pending"', 'id: "changes"', 'id: "published"']) assert.ok(workspace.includes(stat), "header stat " + stat);
assert.ok(workspace.includes("aria-pressed={tab === stat.id} onClick={() => changeTab(stat.id)}"), "stats are shortcuts to their queues");

// Tabs: three always visible, the rest in "Mais" (joining the tab row while selected)
assert.ok(row.includes('const primaryTabs: readonly QueueTab[] = ["pending", "changes", "published"]'));
assert.ok(row.includes("primaryTabs.includes(active) ? primaryTabs : [...primaryTabs, active]") && row.includes('aria-label="Outras filas"'));

// Rows: two lines (relative start · city · price), whole row opens the review, no "Revisar" link nor "…" menu
assert.ok(row.includes("relativeStart(event, now)") && row.includes("cityOf(event.endereco)") && row.includes("shortPrice(event)"));
assert.ok(!row.includes("event.endereco ||"), "the full address stays in the detail");
assert.ok(!row.includes("Mais ações para") && !row.includes('"Revisar"') && !row.includes("ChevronRight"), "no redundant row actions");
assert.ok(row.includes("showStatus ? <EventStatusBadge"), "status badge only where statuses vary");
assert.ok(workspace.includes('showStatus={tab === "all"}'));
assert.ok(row.includes("aria-label={`Publicar ${event.nome}`}") && row.includes("aria-label={`Pedir correção de ${event.nome}`}") && row.includes("lg:group-focus-within/row:opacity-100"), "quick actions on hover and keyboard focus");

// AI run: the row being checked shows the real current step; nothing is driven by timers
const ai = read("components/MyComponents/admin/AdminAiReview.tsx");
assert.ok(workspace.includes('scanStep={scan === "scanning" ? aiStepLabel(aiRun.active.get(event.id) ?? []) : undefined}'), "step label comes from the server stream");
assert.ok(!/setInterval|setTimeout/.test(ai), "no fake progress timers");
assert.match(workspace, /aiRun\.active\.has\(id\) \? "scanning" : !aiRunIds\.has\(id\) \? null : aiSeenIds\.has\(id\) \? "done" : aiRunning \? "queued" : null/);
assert.ok(row.includes('initial={scan === "done" && !reduced ? { opacity: 0, scale: 1.35 } : false}'), "verdict stamps in only for this run's results");
assert.ok(ai.includes('role="progressbar" aria-label="Validação com IA"') && workspace.includes("<AiRunHud") && workspace.includes("<AiResultsStrip"));
assert.ok(!/em-ai-glow|em-ai-pulse/.test(ai + row + read("app/globals.css")), "no continuous glow or pulse loops");

console.log("PASS: fila de revisão do admin");

// The workspace shows its own connection status, so the floating global notice stays hidden while it is mounted.
assert.match(read("components/MyComponents/admin/AdminReviewWorkspace.tsx"), /useHideGlobalRealtimeNotice\(\);/, "admin workspace hides the global realtime notice");
assert.match(read("context/SocketContext.tsx"), /noticeOptOuts === 0/, "global notice respects screen opt-outs");
