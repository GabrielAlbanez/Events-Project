// Offline checks for the AI assistant in the UI: "Pergunte sobre o evento", "Monte meu rolê" and the admin
// "Uso da IA" page. Static wiring checks only: no database, network or server.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const plain = (value) => value.replace(/\s+/g, " ");
const has = (source, pattern, message) => assert.match(source, pattern, message);

const AI = "components/MyComponents/ai/";

function checkClient(source, name) {
  has(source, /^"use client";/, `${name} is a client component`);
  has(source, /new AbortController\(\)/, `${name} can be aborted`);
  has(source, /useEffect\(\(\) => \(\) => \{ controller\.current\?\.abort\(\)/, `${name} aborts on unmount`);
  has(source, /response\.json\(\)\.catch\(\(\) => null\)/, `${name} survives a non-JSON reply`);
  has(source, /setError\(data\.error\)/, `${name} shows the server message`);
  has(source, /setError\(unavailable\)/, `${name} has a network fallback`);
  has(source, /setLoading\(false\)/, `${name} never loads forever`);
  has(source, /aria-live="polite"/, `${name} announces async states`);
  has(source, /role="alert"/, `${name} announces errors`);
  has(source, /motion-reduce:animate-none/, `${name} respects reduced motion`);
  has(source, /min-h-11/, `${name} has 44px targets`);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|localStorage|sessionStorage|process\.env|GEMINI|GROQ/, `${name} renders plain text and stores nothing`);
}

function checkAsk() {
  const ask = plain(read(AI + "EventAiAsk.tsx"));
  checkClient(ask, "ask");
  has(ask, /fetch\("\/api\/ai\/ask", \{ method: "POST"/, "ask posts to /api/ai/ask");
  has(ask, /JSON\.stringify\(\{ eventId, question: asked \}\)/, "ask sends eventId and question");
  has(ask, /maxLength=\{200\}/, "question limit");
  for (const chip of ["Tem estacionamento?", "Pode levar criança?", "É acessível?"]) assert.ok(ask.includes(`"${chip}"`), `chip ${chip}`);
  has(ask, /setQuestion\(suggestion\); void ask\(suggestion\);/, "chips submit");
  has(ask, /typeof data\.answer === "string" && typeof data\.answered === "boolean"/, "runtime guard");
  has(ask, /result\.answer\.answered \? "border-primary\/25 bg-card" : "border-border bg-muted\/40"/, "unanswered is neutral");
  has(ask, /answered \? <p[^>]*>\{result\.answer\.answer\}<\/p> : <>.*\/comunidade`\}.*Perguntar à organização/, "community link only when not answered");
  assert.ok(fs.existsSync(path.join(root, "app/eventos/[id]/comunidade/page.tsx")), "community route exists");
  assert.ok(ask.includes("Resposta gerada por IA só com o texto do anúncio. Confirme com a organização. Não escreva dados pessoais."), "ask disclaimer");
  has(ask, /<label htmlFor=\{`\$\{ids\}-q`\}/, "question has a label");

  const page = plain(read("app/eventos/[id]/page.tsx"));
  has(page, /import \{ EventAiAsk \} from "@\/components\/MyComponents\/ai\/EventAiAsk"/, "page imports the question box");
  has(page, /Antes de participar.*<\/dl>\{event\.status === "PUBLISHED" && !preview && <EventAiAsk eventId=\{event\.id\} \/>\}<\/section>/, "after the practical details, published only, never on preview");
}

function checkPlan() {
  const plan = plain(read(AI + "OutingPlanner.tsx"));
  checkClient(plan, "plan");
  has(plan, /fetch\("\/api\/ai\/plan", \{ method: "POST"/, "plan posts to /api/ai/plan");
  has(plan, /JSON\.stringify\(\{ text: request \}\)/, "plan sends text");
  has(plan, /maxLength=\{300\}/, "request limit");
  has(plan, /from "@\/components\/ui\/dialog"/, "reuses the dialog");
  has(plan, /<DialogTitle.*<DialogDescription/, "dialog has title and description");
  has(plan, /event\.key === "Escape"\) event\.stopPropagation\(\)/, "Escape closes only the dialog");
  has(plan, /data\.stops\.length > 0 && data\.stops\.every\(isStop\)/, "runtime guard");
  has(plan, /data\.data\.stops\.slice\(0, 3\)/, "at most 3 stops");
  has(plan, /<ol /, "ordered list");
  for (const field of ["name", "dateLabel", "place", "priceLabel", "reason"]) has(plan, new RegExp(`\\{stop\\.${field}\\}`), `shows ${field}`);
  has(plan, /stop\.timeLabel \? ` · \$\{stop\.timeLabel\}` : ""/, "empty time is omitted");
  has(plan, /\{plan\.understood\}/, "understood sentence");
  has(plan, /href=\{`\/eventos\/\$\{encodeURIComponent\(stop\.id\)\}`\}/, "links to the event");
  has(plan, /Montar de novo/, "request can be edited and retried");
  assert.ok(plan.includes("Sugestão gerada por IA com eventos do site. Confira data, horário e valor antes de ir. Não escreva dados pessoais."), "plan disclaimer");

  const home = plain(read("components/MyComponents/home/HomeDiscoveryClient.tsx"));
  has(home, /import \{ OutingPlanner \} from "@\/components\/MyComponents\/ai\/OutingPlanner"/, "home imports the planner");
  has(home, /<AiSearchBox [^>]*onClear=\{clearAiSearch\} \/> <OutingPlanner className="order-3 mt-2" \/>/, "planner next to the AI search");
}

function checkAdmin() {
  const page = plain(read("app/(adminRoutes)/admin/uso-ia/page.tsx"));
  assert.doesNotMatch(page, /"use client"/, "server component");
  has(page, /export const dynamic = "force-dynamic"/, "never cached");
  has(page, /if \(!await getAuthenticatedAdminId\(\)\) redirect\("\/"\); const report = await loadReport\(\);/, "role checked before loading data");
  has(page, /try \{ return await aiUsageReport\(prisma\); \} catch \{/, "failure is handled");
  has(page, /<StateCard tone="error"/, "useful error state");
  has(page, /"Chave configurada" : "Sem chave"/, "keys: configured or not");
  assert.doesNotMatch(page, /process\.env|funcionando|operacional/i, "never claims the provider works nor reads keys");
  has(page, /report\.providers\.gemini/, "gemini key");
  has(page, /report\.providers\.groq/, "groq key");
  for (const text of ["Dias contados em UTC (viram às 21h de Brasília)", "Só contagens: nenhum texto, pessoa ou IP é guardado.", "Sem limite próprio"]) assert.ok(page.includes(text), text);
  for (const field of ["day.requests", "day.ok", "day.failed", "day.backup", "feature.today.requests", "feature.week.requests", "feature.week.failed", "feature.week.backup", "feature.limit.used", "feature.limit.max"]) assert.ok(page.includes(`number(${field})`), `shows ${field}`);
  assert.equal(page.match(/<caption /g).length, 2, "both tables have a caption");
  assert.equal(page.match(/tabIndex=\{0\} className=\{scroller\}/g).length, 2, "both tables scroll on their own and by keyboard");
  has(page, /const scroller = "[^"]*overflow-x-auto/, "horizontal scroll stays inside the table");

  const policy = read("lib/authPolicy.ts");
  has(policy, /pathname\.startsWith\("\/admin\/"\)\) return role === "ADMIN"/, "middleware policy covers the page");
  has(read("middleware.ts"), /"\/admin\/:path\*"/, "middleware matches the page");

  const sidebar = read("components/ui/app-sidebar.tsx");
  has(sidebar, /label: "Importar eventos"[^\n]*\n\s*\{ label: "Uso da IA", href: "\/admin\/uso-ia", icon: Gauge, roles: \["ADMIN"\] \}/, "sidebar link next to Importar eventos, admins only");
  has(sidebar, /label: "Administrar", paths: \[[^\]]*"\/admin\/uso-ia"/, "sidebar group");
}

checkAsk();
checkPlan();
checkAdmin();
console.log("verify-ai-assistant-ui: OK");
