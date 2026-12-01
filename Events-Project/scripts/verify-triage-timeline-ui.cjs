// Offline checks for the step-by-step triage UI: timeline view, organizer/admin page, admin panel and entry links.
// Renders the view with sample data; the rest is static wiring. No database, network or server.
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

const VIEW = "components/MyComponents/triage/TriageTimelineView.tsx";

function loadView() {
  const resolve = Module._resolveFilename;
  const previous = { ".ts": require.extensions[".ts"], ".tsx": require.extensions[".tsx"] };
  const compile = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
  require.extensions[".ts"] = compile;
  require.extensions[".tsx"] = compile;
  Module._resolveFilename = function (request, ...rest) { return resolve.call(this, request.startsWith("@/") ? path.join(root, request.slice(2)) : request, ...rest); };
  try { return require(path.join(root, VIEW)).TriageTimelineView; }
  finally {
    Module._resolveFilename = resolve;
    for (const ext of [".ts", ".tsx"]) { if (previous[ext]) require.extensions[ext] = previous[ext]; else delete require.extensions[ext]; }
  }
}

function checkView() {
  const TriageTimelineView = loadView();
  const render = (timeline, props = {}) => renderToStaticMarkup(React.createElement(TriageTimelineView, { timeline, ...props }));
  const step = (id, status, messages = []) => ({ id, label: `Etapa ${id}`, description: `Descrição ${id}`, status, messages });
  const triage = (extra = {}) => ({ kind: "triage", id: "t1", at: "2026-12-01T15:00:00.000Z", title: "Triagem automática", by: "Triagem automática", outcome: "admin", summary: "Resumo da triagem.", detailed: true, aiUsed: true, steps: [step("data", "pass"), step("cover", "fix", ["Troque a <b>capa</b>."]), step("trust", "review"), step("ai", "skipped")], ...extra });
  const timeline = (extra = {}) => ({ event: { id: "e1", name: "Evento" }, viewer: "organizer", entries: [{ kind: "action", id: "a1", at: "2026-12-02T01:30:00.000Z", title: "Enviado para análise", by: "Você", note: "linha 1\nlinha 2" }, triage()], current: { status: "PENDING", label: "Com a equipe", detail: "Detalhe.", waitingFor: "team" }, ...extra });

  const html = render(timeline());
  for (const text of ["Aprovado", "Precisa de ajuste", "Vai para a equipe", "Não executada", "Enviado para a equipe", "A IA participou desta triagem.", "Resumo da triagem.", "Etapa data", "Descrição data", "Com a equipe", "Aguardando a equipe", "Você"]) assert.ok(html.includes(text), text);
  has(html, /01\/12\/2026,? 22:30/, "dates use America/Sao_Paulo");
  has(html, /whitespace-pre-wrap[^>]*>linha 1\nlinha 2</, "notes keep line breaks");
  assert.ok(html.includes("&lt;b&gt;capa") && !html.includes("<b>"), "messages are plain text");
  assert.ok(html.indexOf("Enviado para análise") < html.indexOf("Resumo da triagem."), "entries keep the server order (oldest first)");
  assert.equal((html.match(/<ol/g) || []).length, 2, "timeline and nested steps are ordered lists");
  has(html, /<h3/, "page headings"); has(render(timeline(), { compact: true }), /<h4/, "compact headings");

  const icons = (waitingFor) => /<svg[^>]*class="([^"]*)"/.exec(render(timeline({ entries: [], current: { status: "PENDING", label: "x", detail: "y", waitingFor } })))[1];
  assert.equal(new Set(["team", "organizer", "none"].map(icons)).size, 3, "one icon per waiting state");
  const stateFor = (waitingFor, viewer) => render(timeline({ viewer, current: { status: "PENDING", label: "x", detail: "y", waitingFor } }));
  assert.ok(stateFor("organizer", "organizer").includes("Aguardando você") && stateFor("organizer", "admin").includes("Aguardando o organizador") && stateFor("none", "admin").includes("Nada pendente"));

  const old = render(timeline({ entries: [triage({ detailed: false, aiUsed: false, steps: [], outcome: "published" })] }));
  assert.ok(old.includes("Esta triagem é anterior ao passo a passo; só o resultado foi guardado.") && old.includes("A IA não participou desta triagem."));
  assert.ok(render(timeline({ entries: [triage({ outcome: "changes" })] })).includes("Devolvido para ajustes"));
  assert.ok(render(timeline({ entries: [] })).includes("Ainda não há etapas registradas"), "empty state");
  // Malformed data never crashes.
  const broken = render(timeline({ entries: [{ kind: "action", id: "", at: "nada", title: "x", by: "y", note: null }, triage({ id: "", at: "", outcome: "?", steps: [step("??", "??")] })], current: { status: "?", label: "x", detail: "y", waitingFor: "?" } }));
  assert.ok(broken.includes("Data não informada") && broken.includes("Não executada"));
}

function checkPage() {
  const page = plain(read("app/(private)/eventos/[id]/triagem/page.tsx"));
  has(page, /export const dynamic = "force-dynamic"/, "never cached");
  has(page, /robots: \{ index: false, follow: false \}/, "noindex");
  assert.doesNotMatch(page, /"use client"/, "server component");
  has(page, /const user = await getAuthenticatedUser\(\); if \(!user\) return \{ status: "guest" \}; return \{ status: "ready", timeline: await eventTriageTimeline\(prisma, id, user\) \}/, "user checked before loading");
  has(page, /redirect\(authPathWithReturn\("\/login", `\/eventos\/\$\{encodeURIComponent\(params\.id\)\}\/triagem`\)\)/, "login keeps the return path");
  has(page, /if \(!timeline\) notFound\(\)/, "no access is a 404");
  has(page, /<StateCard tone="error"/, "error state");
  has(page, /publicStatuses[^=]*= \["PUBLISHED", "CANCELLED", "ENDED"\]/, "event link only for public statuses");
  has(page, /publicStatuses\.includes\(status\) && .*Ver evento/, "event link");
  has(page, /timeline\.viewer === "organizer" && status === "CHANGES_REQUESTED" && .*\/editar`\}>Corrigir evento/, "edit link only for the organizer with changes requested");
  has(page, /timeline\.viewer === "admin" \? .*href="\/EventsCreated">Abrir central de revisão.* : .*href="\/myEvents">Meus eventos/, "links per viewer");
  has(page, /<TriageRefresh watch=\{status === "PENDING"\} \/>/, "focus refresh only while pending");
  assert.ok(!fs.existsSync(path.join(root, "app/eventos/[id]/triagem/page.tsx")), "single route");

  const refresh = plain(read("components/MyComponents/triage/TriageRefresh.tsx"));
  has(refresh, /^"use client";/);
  has(refresh, /if \(!watch\) return;/, "no listeners unless watching");
  for (const name of ["focus", "visibilitychange"]) {
    has(refresh, new RegExp(`addEventListener\\("${name}", onReturn\\)`), `${name} listener`);
    has(refresh, new RegExp(`removeEventListener\\("${name}", onReturn\\)`), `${name} cleanup`);
  }
  has(refresh, /Atualizar/);
}

function checkAdmin() {
  const panel = plain(read("components/MyComponents/admin/AdminTriageTimeline.tsx"));
  has(panel, /useState\(false\)/, "collapsed by default");
  has(panel, /aria-expanded=\{open\} aria-controls=\{`\$\{ids\}-panel`\}/, "disclosure semantics");
  has(panel, /if \(!open \|\| loaded\.current === key\) return;/, "loads on the first open only");
  has(panel, /fetch\(`\/api\/events\/\$\{encodeURIComponent\(eventId\)\}\/triage`, \{ signal: controller\.signal/, "abortable fetch");
  has(panel, /return \(\) => controller\.abort\(\)/, "aborts on change/unmount");
  has(panel, /isTimeline\(data\.timeline\)/, "runtime guard");
  has(panel, /role="alert".*Tentar novamente/, "error with retry");
  has(panel, /role="status"/, "loading announced");
  has(panel, /<TriageTimelineView timeline=\{state\.timeline\} compact \/>/, "compact view (with its own empty state)");
  has(panel, /\/triagem`\}/, "link to the full page");

  const detail = plain(read("components/MyComponents/admin/AdminReviewDetail.tsx"));
  has(detail, /<TriagePanel triage=\{event\.triage\} eventId=\{event\.id\} \/>\} <AdminTriageTimeline key=\{event\.id\} eventId=\{event\.id\} revision=\{`\$\{status\}\|/, "below the panel, for any event, reloaded when the status changes");
}

function checkLinks() {
  const card = read("components/MyComponents/CardEvents.tsx");
  has(card, /event\.status !== "DRAFT" && <Link href=\{`\/eventos\/\$\{encodeURIComponent\(event\.id\)\}\/triagem`\}[^>]*>Ver passo a passo da triagem</, "my events link, not for drafts");
  assert.ok(!card.includes("�"), "CardEvents keeps its encoding");
  const users = read("app/(private)/myEvents/page.tsx");
  has(users, /<CardEvents events=\{filteredEvents\}/, "cards are the organizer's own events");

  const page = plain(read("app/eventos/[id]/page.tsx"));
  has(page, /viewerIsOwner \? <OwnerEventPanel [^>]*\/> : viewerIsAdmin && event\.status !== "DRAFT" \? <Link href=\{`\/eventos\/\$\{encodeURIComponent\(event\.id\)\}\/triagem`\}/, "event page: admins that do not own the event");
  has(page, /event\.status !== "DRAFT" && <Link href=\{`\/eventos\/\$\{id\}\/triagem`\}/, "event page: owner panel");
  assert.equal(page.split("/triagem`").length, 3, "no link outside the owner/admin branches");

  const form = plain(read("components/MyComponents/EventoForm.tsx"));
  has(form, /const inReview = !draft && !result\.published && \(Boolean\(initialEvent\) \|\| recurrence === "none"\) && result\.evento\?\.status === "PENDING"; router\.push\(inReview && result\.evento \? `\/eventos\/\$\{encodeURIComponent\(result\.evento\.id\)\}\/triagem` : "\/myEvents"\)/, "review goes to the step-by-step page");
  has(form, /result\.triage\?\.applied === "published" && result\.evento\?\.id\).*router\.push\(`\/eventos\/\$\{encodeURIComponent\(result\.evento\.id\)\}`\); return;/, "published flow unchanged");
  has(form, /result\.triage\?\.applied === "changes" && result\.evento\?\.id\).*\/editar`\); router\.refresh\(\); return;/, "changes flow unchanged");

  has(read("lib/authPolicy.ts"), /\(\?:editar\|triagem\)/, "route policy covers the page");
}

checkView();
checkPage();
checkAdmin();
checkLinks();
console.log("verify-triage-timeline-ui: OK");
