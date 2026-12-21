// Offline checks for the AI assistant in the UI: "Pergunte sobre o evento", "Achar meu rolê" and the admin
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
  has(ask, /result\.answer\.answered \? "border-foreground\/20 bg-background" : "border-border bg-muted\/40"/, "unanswered is neutral");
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
  has(plan, /!data\.stops\.every\(isStop\)\) return false;/, "runtime guard");
  has(plan, /return data\.stops\.length > 0 \|\| typeof data\.message === "string";/, "an empty result always carries its message");
  has(plan, /data\.suggestions\.every\(isSuggestion\)/, "suggestions are checked");
  has(plan, /data\.data\.stops\.slice\(0, 3\)/, "at most 3 stops");
  has(plan, /<ol /, "ordered list");
  for (const field of ["name", "priceLabel"]) has(plan, new RegExp(`\\{stop\\.${field}\\}`), `shows ${field}`);
  has(plan, /const place = shortPlace\(stop\.place\)/, "short place derived in the UI");
  has(plan, /CLIENT_TIMEOUT_MS = 20000/, "plan request has a 20 s time limit");
  // A flag, not abort("timeout"): iOS before 16.4 drops the abort reason.
  has(plan, /let timedOut = false; const timer = window\.setTimeout\(\(\) => \{ timedOut = true; current\.abort\(\); \}, CLIENT_TIMEOUT_MS\);/, "time limit aborts the request");
  has(plan, /const cancelled = \(\) => current\.signal\.aborted && !timedOut;/, "only the time limit shows the message");
  assert.doesNotMatch(plan, /signal\.reason|abort\("timeout"\)/, "never depends on the abort reason");
  has(plan, /window\.clearTimeout\(timer\)/, "time limit cleared when the request ends");
  has(plan, /if \(!cancelled\(\)\) setError\(unavailable\)/, "time limit shows the unavailable message");
  has(plan, /\{reason && <p/, "reason only when it adds something");
  has(plan, /\{category && <span/, "category only when it is not Outros");
  has(plan, /\{stop\.timeLabel && <span/, "empty time is omitted");
  has(plan, /\{plan\.understood\}/, "understood sentence");
  has(plan, /href=\{`\/eventos\/\$\{encodeURIComponent\(stop\.id\)\}`\}/, "links to the event");
  for (const text of ["Achar meu rolê", "Diga o tipo de rolê, quando e quanto quer pagar. A gente procura entre os eventos do site.", "O que você procura?", "Procurar rolê", "Procurar de novo", "Procurando…", "Achamos 1 opção para você", "Achamos ${plan.stops.length} opções para você", "Não foi possível procurar agora. Tente novamente em instantes.", "Show sábado à noite", "Festa universitária", "Grátis no fim de semana", "Tente outra data, outro valor ou menos detalhes.", "Mudar pedido"]) assert.ok(plan.includes(text), `text: ${text}`);
  assert.doesNotMatch(plan, /Monte meu rolê|Montar|Montando|Montei/, "old name is gone");
  assert.ok(plan.includes("Busca com ajuda de IA nos eventos do site. Confira data, horário e valor antes de ir. Não escreva dados pessoais."), "plan disclaimer");
  // Empty result: a neutral card with the message, the filters and up to 2 wider searches sent right away.
  has(plan, /\{plan && plan\.stops\.length === 0 && <><section aria-labelledby=\{`\$\{ids\}-result`\} className="rounded-\[22px\] border border-border bg-card p-4">/, "empty state card");
  has(plan, /<SearchX /, "empty state icon");
  // "Parecidos": a separate section after the empty card, with what differs from the request; never counted as found.
  has(plan, /data\.similar\.every\(isSimilar\)/, "parecidos are checked");
  has(plan, /similar: \(data\.data\.similar \?\? \[\]\)\.slice\(0, 3\)/, "at most 3 parecidos");
  has(plan, /<\/section> \{plan\.similar && plan\.similar\.length > 0 && <section aria-labelledby=\{`\$\{ids\}-similar`\}/, "parecidos only in their own section, after the empty card");
  for (const text of ["Parecidos", "Mas olha o que chegou perto:", "Diferente do pedido: "]) assert.ok(plan.includes(text), `text: ${text}`);
  has(plan, /\{item\.differences\.map\(\(label\) => <span key=\{label\}/, "each difference is shown");
  has(plan, /href=\{`\/eventos\/\$\{encodeURIComponent\(item\.id\)\}`\}/, "parecido links to the event");
  has(plan, /\{plan\.message \|\| "Não achei eventos para esse pedido\."\}/, "server message, with a fallback");
  has(plan, /const pickSuggestion = \(value: string\) => \{ if \(controller\.current\) return; setText\(value\); setSubmitted\(value\); void run\(value\); \}/, "a suggestion searches once, right away");
  has(plan, /aria-disabled=\{loading\} onClick=\{\(\) => pickSuggestion\(suggestion\.text\)\}/, "suggestions disabled while loading");
  has(plan, /suggestions: \(data\.data\.suggestions \?\? \[\]\)\.slice\(0, 2\)/, "at most 2 suggestions");
  // Focus: the sheet itself can take focus, and opening never loses it.
  has(plan, /ref=\{contentRef\} tabIndex=\{-1\}/, "sheet is focusable");
  has(plan, /\?\? contentRef\.current\)\?\.focus\(\)/, "focus falls back to the sheet");

  // New look: bottom sheet on phones, centered dialog from 640px, entrance motion off under reduced motion.
  has(plan, /from "framer-motion"/, "Framer Motion");
  has(plan, /const still = reduced !== false/, "no motion when reduced motion is on or unknown");
  has(plan, /initial=\{still \? false :/, "reduced motion skips the entrance");
  has(plan, /aria-modal="true"/, "modal for assistive tech");
  has(plan, /window\.matchMedia\("\(max-width: 639px\)"\)/, "sheet only below 640px");
  has(plan, /className="fixed inset-x-0 bottom-\[var\(--keyboard,0px\)\][^"]*\bh-\[min\(94dvh,[^"]*rounded-t-\[28px\][^"]*sm:left-1\/2 sm:top-1\/2[^"]*sm:\[translate:-50%_-50%\]"/, "sheet in dvh, lifted by the keyboard, dialog on desktop");
  has(plan, /window\.visualViewport/, "follows the virtual keyboard");
  has(plan, /pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/, "footer respects the iPhone safe area");
  has(plan, /<DialogClose [^>]*h-11 w-11/, "44px close button in the header");
  has(plan, /type="submit" form=\{`\$\{ids\}-form`\}/, "primary button lives in the footer");
  has(plan, /\{loading && <PlanSkeleton \/>\}/, "skeleton while loading");
  has(plan, /aspect-\[2\/1\]/, "cover has a fixed ratio");
  has(plan, /loading="lazy"/, "cover loads lazily");
  has(plan, /onError=\{\(\) => setFailed\(true\)\}/, "broken cover falls back");

  // Behaviour: examples send once, the form collapses, edit and share never call the AI.
  has(plan, /if \(controller\.current\) return;\s*const request = value\.trim\(\)/, "one request at a time");
  has(plan, /const pickExample = \(example: string\) => \{ if \(controller\.current\) return; setText\(example\); void run\(example\); \}/, "an example builds right away, once");
  has(plan, /aria-disabled=\{loading\} onClick=\{\(\) => pickExample\(example\)\}/, "examples disabled while loading");
  has(plan, /setSubmitted\(request\); setFormOpen\(false\);/, "form collapses after building");
  has(plan, /const edit = \(\) => \{ focusInput\.current = true; setError\(""\); setFormOpen\(true\); \}/, "edit reopens without calling the AI");
  assert.equal(plan.match(/fetch\(/g).length, 1, "a single fetch, in run()");
  has(plan, /whatsappShareUrl\(outingShareText\(days, window\.location\.origin\)\)/, "WhatsApp link from the promo kit helper");
  has(plan, /target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" \/>Enviar no WhatsApp/, "share button");

  checkPlanHelpers();

  const home = plain(read("components/MyComponents/home/HomeDiscoveryClient.tsx"));
  has(home, /import \{ OutingPlanner \} from "@\/components\/MyComponents\/ai\/OutingPlanner"/, "home imports the planner");
  has(home, /<AiSearchBox [^>]*onClear=\{clearAiSearch\} \/> <OutingPlanner className="order-3 mt-2" \/>/, "planner next to the AI search");
}

/** Loads the pure helpers of OutingPlanner.tsx: project libs are real, UI packages are stubs. */
function loadPlanner() {
  const ts = require("typescript");
  const cache = new Map();
  const stub = new Proxy(function stub() { return null; }, { get: (_target, key) => key === "__esModule" ? true : stub });
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} };
    cache.set(file, mod);
    const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const req = (name) => {
      if (name.startsWith("@/lib/")) return load(path.join(root, name.slice(2) + ".ts"));
      if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"));
      return stub;
    };
    new Function("require", "module", "exports", code)(req, mod, mod.exports);
    return mod.exports;
  }
  return load(path.join(root, AI + "OutingPlanner.tsx"));
}

function checkPlanHelpers() {
  const ui = loadPlanner();
  const stop = (over) => ({ id: "a", name: "Samba do Zé", category: "Música", dateLabel: "x", timeLabel: "20:00 às 23:00", place: "Bar do Zé, Campinas", priceLabel: "Gratuito", reason: "Roda ao ar livre", startDay: "2030-12-14", endDay: "2030-12-14", cover: "", ...over });

  // The name appears once: a reason that (almost) repeats it is hidden (accents, case and punctuation ignored).
  assert.equal(ui.visibleReason(stop({ reason: "SAMBA DO ZE!" })), "");
  assert.equal(ui.visibleReason(stop({ reason: "Samba do Zé hoje" })), "", "one new word is not enough");
  assert.equal(ui.visibleReason(stop({ reason: "Roda de samba" })), "");
  assert.equal(ui.visibleReason(stop({ reason: "  " })), "");
  assert.equal(ui.visibleReason(stop({ reason: "Roda ao ar livre" })), "Roda ao ar livre");
  assert.equal(ui.visibleCategory("Outros"), "", "Outros never shows");
  assert.equal(ui.visibleCategory(" outros "), "");
  assert.equal(ui.visibleCategory("Música"), "Música");

  // Days: headings in São Paulo's calendar, ranges for several days.
  assert.equal(ui.dayHeading("2030-12-14"), "SÁB 14 DEZ");
  assert.equal(ui.dayHeading(""), "Data a confirmar");
  assert.equal(ui.dayTitle("2030-12-14", "2030-12-14"), "HOJE · SÁB 14 DEZ");
  assert.equal(ui.dayTitle("2030-12-15", "2030-12-14"), "AMANHÃ · DOM 15 DEZ");
  assert.equal(ui.dayRange("2030-12-12", "2030-12-14"), "12 a 14 dez");
  assert.equal(ui.dayRange("2030-11-30", "2030-12-02"), "30 nov a 2 dez");
  assert.equal(ui.dayRange("2030-12-12", "2030-12-12"), "");

  // Timeline: grouped by start day, a multi-day event appears once, repeated ids are dropped.
  const days = ui.groupByDay([
    stop({ id: "late", name: "Domingo", startDay: "2030-12-15", endDay: "2030-12-15", timeLabel: "10:00" }),
    stop({ id: "fest", name: "Festival", startDay: "2030-12-12", endDay: "2030-12-14", timeLabel: "" }),
    stop({ id: "night", name: "Sábado à noite", startDay: "2030-12-14", endDay: "2030-12-14", timeLabel: "23:30" }),
    stop({ id: "noon", name: "Sábado cedo", startDay: "2030-12-14", endDay: "2030-12-14", timeLabel: "12:00" }),
    stop({ id: "fest", name: "Festival de novo", startDay: "2030-12-13", endDay: "2030-12-14" }),
  ]);
  assert.deepEqual(days.map((day) => [day.day, day.stops.map((item) => item.id)]), [["2030-12-12", ["fest"]], ["2030-12-14", ["noon", "night"]], ["2030-12-15", ["late"]]]);

  // Short place: neighborhood and city, or venue and city.
  assert.equal(ui.shortPlace("R. Barão de Jaguara, 1000 - Centro, Campinas - SP, 13015-001, Brasil"), "Centro, Campinas");
  assert.equal(ui.shortPlace("Bar do Zé, Campinas"), "Bar do Zé · Campinas");
  assert.equal(ui.shortPlace("Teatro Castro Mendes, R. Conselheiro Gomide, 62 - Vila Industrial, Campinas - SP, 13035-200"), "Teatro Castro Mendes · Campinas");
  assert.equal(ui.shortPlace("Campinas - SP"), "Campinas");
  assert.equal(ui.shortPlace("Rua Doutor Emílio Ribas, 486, Campinas, SP, 13025-141"), "Campinas");
  assert.equal(ui.shortPlace("Taquaral, Campinas, SP"), "Taquaral · Campinas");

  // WhatsApp: day, time, name and public link, in timeline order; never the typed request.
  const message = ui.outingShareText(days, "https://events-project-lake.vercel.app/qualquer?x=1");
  assert.equal(message, [
    "Bora? Achei estes rolês no EventMap:",
    "", "📅 12 a 14 dez", "*Festival*", "https://events-project-lake.vercel.app/eventos/fest",
    "", "📅 Sáb 14 dez · 12:00", "*Sábado cedo*", "https://events-project-lake.vercel.app/eventos/noon",
    "", "📅 Sáb 14 dez · 23:30", "*Sábado à noite*", "https://events-project-lake.vercel.app/eventos/night",
    "", "📅 Dom 15 dez · 10:00", "*Domingo*", "https://events-project-lake.vercel.app/eventos/late",
  ].join("\n"));
  assert.doesNotMatch(ui.outingShareText(days, "javascript:alert(1)"), /javascript|undefined|null/, "invalid origin leaves the link out");
  assert.equal(ui.outingShareText([days[0]], "https://events-project-lake.vercel.app").split("\n")[0], "Bora? Achei este rolê no EventMap:", "one event: singular");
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
