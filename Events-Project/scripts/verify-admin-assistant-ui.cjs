// Offline checks of Mira's text interface: conversation rules, the hook that talks to the two routes, the cards, and who gets the button.
// No browser, database or network: fetch and React state are replaced here, and the cards are rendered to static HTML.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { load, root } = require("./lib/load-ts.cjs");

const FOLDER = "components/MyComponents/assistant";
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const rules = load(`${FOLDER}/conversation`);
const { texts } = rules;
const { describeResult } = load("lib/assistant/describe");

const event = (id, extra = {}) => ({ id, name: `Evento ${id}`, status: "Pendente", schedule: "12 de janeiro, 20h", startsIn: null, city: "Recife, PE", organizer: "Ana", ...extra });
const pending = (id, extra = {}) => ({ ...event(id), problems: [], triage: null, ...extra });
const tool = (name, data) => ({ type: "tool", name, result: { status: "ok", data } });
const list = (...ids) => tool("list_pending", { total: ids.length, remaining: 0, events: ids.map(id => pending(id)) });
const proposal = (id = "a", extra = {}) => ({ type: "proposal", proposal: { actionId: `act-${id}`, tool: "propose_approve", event: event(id), effect: "", text: `Vou aprovar Evento ${id}. Confirma?`, expiresAt: new Date(Date.now() + 120_000).toISOString(), ...extra } });
/** A plan and its steps, with the texts of the server. */
const planCard = (id = "p", extra = {}) => ({ type: "proposal", proposal: { actionId: id, tool: "propose_import_events", plan: { title: "Plano em 2 etapas", steps: ["Buscar até 3 eventos em Campinas", "Analisar cada evento criado com IA"], notes: ["Não publico em lote."] }, effect: "Nada será publicado.", text: "Vou buscar. Confirma?", expiresAt: new Date(Date.now() + 120_000).toISOString(), ...extra } });
const planStep = (progress, id = "p") => ({ status: 200, body: { status: "plan", actionId: id, tool: "propose_import_events", progress } });
const running = done => ({ running: true, lines: [{ state: "done", text: "Busca: 2 criados" }, { state: "doing", text: `Análise: ${done} de 2` }] });
const finished = (extra = {}) => ({ running: false, lines: [{ state: "done", text: "Análise: 2 de 2" }], summary: { done: "Busquei e criei 2.", missing: "Nada foi publicado.", needed: "Decidir os 2 na fila.", href: "/EventsCreated" }, ...extra });
const items = (...all) => all.map((item, index) => ({ id: index + 1, ...item }));

async function checkStream() {
  const lines = [{ type: "answer", text: "Olá, 2 eventos é ótimo 🎉" }, { type: "refused", text: "Não faço isso." }];
  const bytes = new TextEncoder().encode(`${lines.map(line => JSON.stringify(line)).join("\n")}\nquebrada{\n{"type":"novo"}\n{"type":"answer"}\n{"type":"answer","text":"fim"}`);
  for (const size of [1, 7, bytes.length]) {
    const seen = [];
    await rules.readMessages(new ReadableStream({ start(controller) { for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size)); controller.close(); } }), line => seen.push(line));
    assert.deepEqual(seen, [...lines, { type: "answer", text: "fim" }], `chunks of ${size}: accents survive, broken and unknown lines are dropped`);
  }
}

function checkRules() {
  const now = Date.parse("2026-01-10T12:00:00Z"), expires = "2026-01-10T12:07:00.000Z";
  assert.equal(rules.deadlineOf(expires, "Sat, 10 Jan 2026 12:05:00 GMT", now) - now, 119_000, "a wrong device clock still gives two minutes, less the second that the header cannot tell");
  assert.equal(rules.deadlineOf(expires, null, now), Date.parse(expires));

  const shown = message => ({ kind: "tool", message });
  const ids = (...all) => rules.knownEvents(items(...all)).map(({ id }) => id);
  assert.deepEqual(ids(shown(list("a", "b")), shown(tool("get_event_summary", pending("b")))), ["a", "b"], "opening one event keeps the list");
  assert.deepEqual(ids(shown(list("a", "b")), shown(tool("get_event_summary", pending("z")))), ["z"]);
  assert.deepEqual(ids(shown(list("a")), shown({ type: "tool", name: "propose_approve", result: { status: "ambiguous", total: 2, candidates: [event("x"), event("y")] } })), ["x", "y"]);
  assert.equal(rules.knownEvents(items(shown(list(..."abcdefghij")))).length, 8);

  const history = rules.historyOf(items({ kind: "admin", text: "perdida", failed: true }, { kind: "error", text: "x" }, { kind: "admin", text: "aprova" },
    { kind: "proposal", proposal: proposal().proposal, deadline: 0, status: "cancelled", note: texts.cancelled }, { kind: "mira", text: "m".repeat(2000) }));
  assert.deepEqual(history.map(({ role, text }) => [role, text.slice(0, 12)]), [["admin", "aprova"], ["mira", "Vou aprovar "], ["mira", "Cancelado. N"], ["mira", "mmmmmmmmmmmm"]]);
  assert.equal(history.at(-1).text.length, 1200);

  // What the page sends always fits what the route accepts.
  const { assistantRequestSchema } = load("lib/assistant/chat", { "@/lib/prisma": {} });
  const long = items(...Array.from({ length: 30 }, (_, index) => ({ kind: index % 2 ? "mira" : "admin", text: `${index} ${"t".repeat(1500)}` })), shown(tool("search_events", { total: 9, events: [..."abcdefghi"].map(id => event(id, { name: "n".repeat(300) })) })));
  for (const ask of [{ kind: "talk", text: "oi" }, { kind: "tool", label: "x", tool: "list_pending" }, { kind: "tool", label: "x", tool: "search_events", params: { name: "samba" } }]) assert.ok(assistantRequestSchema.safeParse(rules.requestOf(ask, long)).success);

  const say = (message, params) => describeResult(message, params);
  assert.equal(say(tool("list_pending", { total: 0, remaining: 0, events: [] })), "Nenhum evento espera revisão.");
  assert.equal(say(list("a")), "1 evento espera revisão.");
  assert.equal(say(tool("list_pending", { total: 7, remaining: 5, events: [pending("a"), pending("b")] })), "7 eventos esperam revisão. Estes são os 2 primeiros.");
  assert.equal(say(tool("list_pending", { total: 7, remaining: 1, events: [pending("a")] }), { afterId: "z" }), "Este é o próximo da fila. Depois falta mais 1.");
  assert.equal(say(tool("search_events", { total: 0, events: [] })), "Não achei nenhum evento nessa busca.");
  assert.equal(say(tool("search_events", { total: 0, events: [] }), { name: "x" }), "Não achei nenhum evento com esse nome.");
  assert.equal(say(tool("count_pending_reports", { pending: 1 })), "1 denúncia de evento espera análise.");
  assert.equal(say({ type: "tool", name: "get_event_summary", result: { status: "not_found", message: "Não achei." } }), "Não achei.");
}

/** Runs the hook without a browser: `answers` replaces the server. The same `cache` is the same tab: the conversation goes on. */
function startHook(answers, onNavigate = () => {}, cache = new Map()) {
  const view = { requests: [], cleanups: [], decided: [] };
  const fakeReact = {
    useSyncExternalStore: (_watch, get) => get(), useRef: value => ({ current: value }), useCallback: fn => fn,
    useEffect: fn => { const cleanup = fn(); if (cleanup) view.cleanups.push(cleanup); },
  };
  const { useAssistant: start } = load(`${FOLDER}/useAssistant`, { react: fakeReact }, cache);
  const kept = load(`${FOLDER}/kept`, {}, cache);
  global.window = globalThis;
  global.dispatchEvent = event => { view.decided.push([event.type, event.detail]); };
  global.fetch = async (url, options) => {
    view.requests.push({ url, body: JSON.parse(options.body) });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return Array.isArray(answer) ? new Response(answer.map(line => JSON.stringify(line)).join("\n")) : Response.json(answer.body, { status: answer.status });
  };
  const { ask, confirm, dismiss, goOn, recover } = start(onNavigate);
  return { ask, confirm, dismiss, goOn, recover, requests: view.requests, decided: view.decided, leave: () => view.cleanups.forEach(cleanup => cleanup()), get items() { return kept.readConversation().items; }, get last() { return kept.readConversation().items.at(-1); } };
}
const talk = text => ({ kind: "talk", text });

async function checkConversation() {
  const visited = [];
  let mira = startHook([[tool("navigate_admin", { page: "denuncias-eventos", href: "/admin/reports", label: "Denúncias" }), { type: "answer", text: "Abri." }]], href => visited.push(href));
  await Promise.all([mira.ask(talk("abre as denúncias")), mira.ask(talk("de novo"))]);
  assert.equal(mira.requests.length, 1, "one request at a time");
  assert.deepEqual([mira.requests[0].url, mira.requests[0].body], ["/api/admin/assistant", { message: "abre as denúncias", history: [], events: [] }]);
  assert.deepEqual(mira.items.map(item => item.kind), ["admin", "tool", "mira"]);
  assert.deepEqual(visited, ["/admin/reports"]);

  // Buttons work when the AI does not: a tool call, a sentence written here, no message to the model.
  mira = startHook([{ status: 429, body: { message: "Você chegou ao limite." } }, [list("a", "b")], [{ type: "answer", text: "ok" }]]);
  await mira.ask(talk("oi"));
  assert.deepEqual([mira.last.kind, mira.last.text, mira.last.retry], ["error", "Você chegou ao limite.", undefined], "no retry button at the limit");
  await mira.ask({ kind: "tool", label: "Ver eventos pendentes", tool: "list_pending" });
  assert.deepEqual(mira.requests[1].body, { tool: "list_pending", params: {} });
  assert.deepEqual(mira.items.slice(-2).map(item => item.kind), ["mira", "tool"]);
  await mira.ask(talk("resume o segundo"));
  assert.deepEqual(mira.requests[2].body.events.map(({ id }) => id), ["a", "b"]);
  assert.ok(!mira.requests[2].body.history.some(line => line.text === "oi"), "a sentence without an answer is not history");

  // Failures: short text, nothing technical, the same request again.
  for (const [answer, text] of [[new Error("ECONNREFUSED 10.0.0.1"), texts.offline], [{ status: 503, body: { message: texts.down } }, texts.down], [{ status: 500, body: "x" }, texts.down], [[], texts.cut], [[{ type: "error", message: "Falhou." }], "Falhou."]]) {
    mira = startHook([answer]);
    await mira.ask(talk("oi"));
    assert.deepEqual([mira.last.text, mira.last.retry], [text, talk("oi")]);
  }

  // The result is already on the screen: a late failure becomes an answer, never the red box, and the next question knows it.
  for (const late of [[], [{ type: "error", message: "Falhou." }]]) {
    mira = startHook([[list("a", "b"), ...late], [{ type: "answer", text: "ok" }]]);
    await mira.ask(talk("o que tem na fila?"));
    assert.deepEqual(mira.items.map(item => item.kind), ["admin", "tool", "mira"]);
    assert.equal(mira.last.text, "2 eventos esperam revisão. Se faltou alguma coisa, pergunte de novo.");
    assert.equal(rules.stateOf(mira.items, false), "idle", "the header does not say that something went wrong");
    await mira.ask(talk("e depois?"));
    assert.deepEqual(mira.requests[1].body.history.map(line => line.role), ["admin", "mira"]);
    assert.equal(mira.last.text, "ok");
  }
  mira = startHook([[list("a")]]);
  await mira.ask(talk("aprova o primeiro"));
  assert.match(mira.last.text, /nada foi alterado/, "an order that stopped halfway never sounds done");
}

/** The admin pages and the review queue have different layouts, so going from one to the other mounts Mira again. */
async function checkKept() {
  const tab = new Map(), visited = [];
  const first = startHook([[proposal("a")], [tool("navigate_admin", { page: "fila", href: "/EventsCreated", label: "Fila" }), { type: "answer", text: "Abri." }]], href => visited.push(href), tab);
  await first.ask(talk("aprova"));
  const late = first.ask(talk("abre a fila"));
  first.leave();
  await late;
  assert.deepEqual(visited, [], "an answer that arrives after leaving opens no page");
  const done = { status: 200, body: { status: "executed", tool: "propose_approve", eventId: "b", message: "Pronto." } };
  const second = startHook([[proposal("b")], done, [proposal("c")], { status: 409, body: { message: "Mudou." } }], undefined, tab);
  assert.deepEqual(second.items.map(item => item.kind), ["admin", "proposal", "admin", "tool", "mira"], "the conversation goes on, with the answer that arrived meanwhile");
  await second.ask(talk("aprova b"));
  assert.equal(new Set(second.items.map(item => item.id)).size, second.items.length, "no repeated id");
  await second.confirm(second.last.id);
  await second.ask(talk("aprova c"));
  await second.confirm(second.last.id);
  assert.deepEqual(second.decided, [["assistant-decided", { validatedEventIds: ["b"] }]], "the queue hears about what changed, and only that");
  assert.equal(startHook([]).items.length, 0, "a reload starts again");
}

/** The button with a small copy of the browser history and of the rule of Next: an entry without its state reloads the page. */
async function checkHistory() {
  const mount = (pathname, cache) => {
    const stack = [{ __NA: true, tree: "next" }], listeners = [], opened = [], effects = [], routes = [];
    let at = 0, reloads = 0;
    const travel = to => { at = to; const event = { state: stack[at] }; if (event.state && !event.state.__NA) reloads++; listeners.forEach(listener => listener(event)); };
    global.window = {
      history: { get state() { return stack[at]; }, pushState: state => { stack.splice(++at, Infinity, state); }, back: () => travel(at - 1) },
      addEventListener: (_type, listener) => listeners.push(listener), removeEventListener: () => {},
    };
    let hooks = 0;
    const fakeReact = {
      useState: first => { const index = hooks++; let value = typeof first === "function" ? first() : first; if (index === 0) opened.push(value); return [value, next => { value = typeof next === "function" ? next(value) : next; if (index === 0) opened.push(value); }]; },
      useRef: value => ({ current: value }), useCallback: fn => fn, useEffect: fn => { effects.push(fn); },
    };
    const { AssistantLauncher } = load(`${FOLDER}/AssistantLauncher`, {
      react: fakeReact, "next/dynamic": () => "Panel", "./AssistantPanel": {}, "./Assistant.module.css": {},
      "next/navigation": { usePathname: () => pathname, useRouter: () => ({ push: href => routes.push(["push", href]), replace: href => routes.push(["replace", href]) }) },
      "react-toastify": { toast: { error: () => {} } },
    }, cache);
    // One render: the panel is drawn from the state that the first render already had.
    const [button, panel] = AssistantLauncher().props.children;
    effects.forEach(effect => effect());
    return { tap: button.props.onClick, panel, routes, stack, travel, get at() { return at; }, get isOpen() { return opened.at(-1); }, get reloads() { return reloads; } };
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));

  const page = mount("/admin", new Map());
  assert.equal(page.isOpen, false);
  page.tap();
  await settle();
  assert.deepEqual([page.isOpen, page.at, page.stack[1]], [true, 1, { __NA: true, tree: "next", assistantPanel: true }], "the entry of the panel keeps the state of Next");
  page.travel(0);
  assert.equal(page.isOpen, false, "back closes the panel");
  page.travel(1);
  assert.equal(page.reloads, 0, "back and forward do not reload the page, so the conversation stays");

  // Mira opens the queue: the window covers the page, so it closes there and gives its place in the history. The conversation stays.
  for (const tapped of [false, true]) {
    const cache = new Map();
    load(`${FOLDER}/kept`, {}, cache).changeConversation({ items: items({ kind: "mira", text: "oi" }) });
    const admin = mount("/admin", cache);
    if (tapped) { admin.tap(); await settle(); }
    admin.panel.props.onNavigate("/EventsCreated");
    assert.deepEqual([admin.isOpen, admin.routes], [false, [[tapped ? "replace" : "push", "/EventsCreated"]]]);
    cache.delete(path.join(root, FOLDER, "AssistantLauncher.tsx"));
    const queue = mount("/EventsCreated", cache);
    assert.deepEqual([queue.isOpen, Boolean(queue.panel)], [false, true]);
  }
}

async function checkConfirm() {
  const card = view => view.items.findLast(item => item.kind === "proposal");
  const done = { status: 200, body: { status: "executed", tool: "propose_approve", eventId: "a", message: "Pronto, publicado." } };
  let mira = startHook([[proposal()], done]);
  await mira.ask(talk("aprova"));
  assert.equal(mira.requests.length, 1, "a proposal alone confirms nothing");
  const { id } = card(mira);
  await Promise.all([mira.confirm(id), mira.confirm(id)]);
  mira.dismiss(id, "cancelled");
  assert.deepEqual(mira.requests.slice(1), [{ url: "/api/admin/assistant/confirm", body: { actionId: "act-a", via: "button" } }], "two taps, one confirmation");
  assert.deepEqual([card(mira).status, card(mira).note], ["done", "Pronto, publicado."]);

  mira = startHook([[proposal()]]);
  await mira.ask(talk("aprova"));
  mira.dismiss(card(mira).id, "cancelled");
  await mira.confirm(card(mira).id);
  assert.deepEqual([mira.requests.length, card(mira).status, card(mira).note], [1, "cancelled", texts.cancelled], "nothing is sent after Cancelar");

  mira = startHook([[proposal("a", { expiresAt: new Date(Date.now() - 1).toISOString() })]]);
  await mira.ask(talk("aprova"));
  await mira.confirm(card(mira).id);
  assert.deepEqual([mira.requests.length, card(mira).note], [1, texts.expired], "an expired card is not sent");

  for (const [answer, status, note] of [[{ status: 410, body: { message: "Expirou." } }, "expired", texts.expired], [{ status: 409, body: { message: "O evento mudou." } }, "failed", "O evento mudou."], [new Error("offline"), "failed", texts.notSure], [{ status: 200, body: {} }, "failed", texts.notSure]]) {
    mira = startHook([[proposal()], answer]);
    await mira.ask(talk("aprova"));
    await mira.confirm(card(mira).id);
    assert.deepEqual([card(mira).status, card(mira).note], [status, note]);
  }

  mira = startHook([[proposal("a")], [proposal("b")]]);
  await mira.ask(talk("aprova a"));
  await mira.ask(talk("aprova b"));
  assert.deepEqual(mira.items.filter(item => item.kind === "proposal").map(item => item.status), ["replaced", "pending"], "only the newest card can be confirmed");
}

async function checkPlan() {
  const plan = view => view.items.findLast(item => item.kind === "plan");
  const sent = view => view.requests.filter(item => item.url.endsWith("/confirm")).map(item => item.body);
  const start = async (...answers) => { const view = startHook([[planCard()], ...answers]); await view.ask(talk("importe eventos novos e já avalie")); await view.confirm(view.last.id); return view; };

  // One tap runs everything, one request at a time, and the queue on the page updates.
  let mira = await start(planStep(running(0)), planStep(running(1)), planStep(finished()));
  assert.deepEqual(sent(mira), [{ actionId: "p", via: "button" }, { actionId: "p", step: "next" }, { actionId: "p", step: "next" }]);
  assert.deepEqual([plan(mira).progress, plan(mira).busy], [finished(), false]);
  assert.deepEqual(mira.decided, [["assistant-decided", {}], ["assistant-decided", {}]], "after the search and at the end");
  assert.deepEqual(rules.historyOf(mira.items).at(-1), { role: "mira", text: "Fiz: Busquei e criei 2. Falta: Nada foi publicado. Precisa de você: Decidir os 2 na fila." });
  assert.equal(rules.stateOf(mira.items, false), "idle");
  assert.equal(rules.stateOf(items({ kind: "plan", actionId: "p", progress: running(0), busy: true }), false), "working");

  // The contact is lost in the middle: what was done stays, and one tap goes on with the same plan.
  for (const [answer, message] of [[new Error("offline"), texts.planLost], [{ status: 503, body: { message: "Fora." } }, "Fora."], [{ status: 409, body: { message: "Em andamento.", code: "running" } }, "Em andamento."], [{ status: 200, body: {} }, texts.planLost]]) {
    mira = await start(planStep(running(1)), answer, planStep(finished()));
    assert.deepEqual([plan(mira).progress.running, plan(mira).progress.lines[1].state, plan(mira).progress.summary.missing, plan(mira).progress.offer.step], [false, "waiting", message, "next"]);
    await Promise.all([mira.goOn(plan(mira).id, "accept"), mira.goOn(plan(mira).id, "accept")]);
    assert.equal(sent(mira).length, 3, "two taps, one request"); assert.equal(plan(mira).progress.summary.done, "Busquei e criei 2.");
  }
  mira = await start(planStep(running(1)), { status: 409, body: { message: "Já foi usada.", code: "already_used" } });
  assert.equal(plan(mira).progress.offer, undefined, "nothing left to go on with");
  // The first answer is lost: the search may have ended on the server, so the plan can still go on.
  mira = await start(new Error("offline")); assert.equal(plan(mira).progress.offer.step, "next");
  mira = await start({ status: 410, body: { message: "Expirou." } }); assert.deepEqual([mira.last.kind, mira.last.status], ["proposal", "expired"]);
  mira = await start({ status: 409, body: { message: "Já foi usada.", code: "already_used" } }); assert.deepEqual([mira.last.status, mira.last.note], ["failed", "Já foi usada."]);

  // What is missing comes back as a new card, and leaving it closes the plan.
  mira = await start(planStep(finished({ offer: { label: "Continuar", step: "again" } })), { status: 200, body: { status: "proposal", proposal: planCard("q").proposal } });
  await mira.goOn(plan(mira).id, "accept");
  assert.deepEqual([sent(mira).at(-1), mira.last.kind, mira.last.status, plan(mira).progress.offer], [{ actionId: "p", step: "again" }, "proposal", "pending", undefined]);
  mira = startHook([[planCard()], { status: 200, body: { status: "cancelled" } }]);
  await mira.ask(talk("importe")); mira.dismiss(mira.last.id, "cancelled"); await new Promise(resolve => setTimeout(resolve));
  assert.deepEqual([sent(mira), mira.last.status], [[{ actionId: "p", step: "cancel" }], "cancelled"], "Cancelar closes the line of the log");

  // After a reload: one question per page load, silent when there is nothing.
  const paused = { running: false, lines: [], summary: { missing: "A análise parou em 1 de 2. Quer continuar?" }, offer: { label: "Continuar", step: "next" } };
  mira = startHook([planStep(paused), { status: 200, body: { status: "cancelled" } }]);
  await mira.recover(); await mira.recover();
  assert.deepEqual([sent(mira), plan(mira).progress], [[{ step: "last" }], paused], "asked once, and nothing runs by itself");
  await mira.goOn(plan(mira).id, "leave"); assert.deepEqual([sent(mira).at(-1), plan(mira).progress.offer, plan(mira).progress.summary.missing], [{ actionId: "p", step: "cancel" }, undefined, texts.planGivenUp]);
  for (const answer of [{ status: 200, body: { status: "none" } }, { status: 503, body: { message: "x" } }, new Error("offline")]) { mira = startHook([answer]); await mira.recover(); assert.equal(mira.items.length, 0); }

  // The cards.
  const styles = { "./Assistant.module.css": {} }, nothing = () => {}, bad = "<img src=x>";
  const { PlanCard } = load(`${FOLDER}/PlanCard`, styles, new Map()), { ProposalCard } = load(`${FOLDER}/ProposalCard`, styles, new Map());
  const card = (status, extra) => html(ProposalCard, { onConfirm: nothing, onDismiss: nothing, item: { id: 1, kind: "proposal", status, deadline: Date.now() + 119_500, proposal: planCard("p", extra).proposal } });
  const open = card("pending", { plan: { title: "Plano em 2 etapas", steps: [bad], notes: ["Nota."] } });
  for (const text of ["Plano em 2 etapas", "Nota.", "Nada será publicado.", "Cancelar", ">Confirmar<", "&lt;img"]) assert.ok(open.includes(text), text);
  const working = card("confirming"); assert.ok(working.includes('data-step="doing"') && working.includes('role="status"'));
  const show = progress => html(PlanCard, { onGoOn: nothing, onNavigate: nothing, item: { id: 1, kind: "plan", actionId: "p", progress, busy: progress.running } });
  assert.ok(!show(running(1)).includes("<button"), "nothing to tap while it runs");
  const end = show(finished({ offer: { label: "Continuar", step: "again" } }));
  for (const text of ["Fiz", "Falta", "Precisa de você", 'href="/EventsCreated"', "Abrir fila de revisão", "Continuar"]) assert.ok(end.includes(text), text);
  assert.ok(!end.includes("destructive") && !end.includes("Agora não"), "never a red box after a result"); assert.ok(show(paused).includes("Agora não"));
}

const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
/** "Continue" about the plan on the screen, the kept plan in each sentence, and the size of what goes to the server. */
async function checkContext() {
  const plan = (id, progress, busy = false) => ({ kind: "plan", actionId: id, progress, busy });
  const shown = message => ({ kind: "tool", message });
  const body = (all, screen) => rules.requestOf(talk("continue"), items(...all), screen);
  assert.equal(body([{ kind: "mira", text: "oi" }]).plan, undefined);
  assert.equal(body([plan("p1", finished()), plan("p2", finished())]).plan, "p2", "the last plan");
  assert.deepEqual(body([shown(list("a")), plan("p1", finished())]).events, [], "a plan with events is newer than the list before it");
  assert.deepEqual(body([plan("p1", finished()), shown(list("a"))]).events.map(({ id }) => id), ["a"]);
  assert.deepEqual([body([], { page: "/admin", selectedEventId: "x" }).page, body([], { page: "/admin", selectedEventId: "x" }).selectedEventId], ["/admin", "x"]);
  assert.equal(rules.requestOf({ kind: "tool", label: "x", tool: "list_pending" }, items(plan("p1", finished())), { page: "/admin" }).page, undefined, "buttons do not need it");

  // 12 lines, the oldest one leaves; long answers leave earlier, so the route never refuses the size.
  const lines = total => Array.from({ length: total }, (_, index) => ({ kind: index % 2 ? "mira" : "admin", text: `fala ${index + 1}` }));
  assert.deepEqual([body(lines(12)).history.length, body(lines(12)).history[0].text], [12, "fala 1"]);
  assert.deepEqual([body(lines(13)).history.length, body(lines(13)).history[0].text], [12, "fala 2"]);
  const big = body(Array.from({ length: 12 }, (_, index) => ({ kind: "mira", text: `${index}${"ç".repeat(1190)}` })));
  assert.ok(Buffer.byteLength(JSON.stringify(big)) <= 15_000); assert.ok(big.history.length > 3); assert.equal(big.history.at(-1).text.slice(0, 2), "11", "the newest stays");

  // The page reads only its own address and the event that the queue already marks as open.
  const keep = { document: global.document, window: global.window };
  try {
    global.document = { querySelector: () => ({ getAttribute: () => "ev1" }) };
    global.window = { location: { pathname: "/EventsCreated", search: "?token=1" } }; assert.deepEqual(rules.readScreen(), { page: "/EventsCreated", selectedEventId: "ev1" });
    global.window = { location: { pathname: "/admin" } }; assert.deepEqual(rules.readScreen(), { page: "/admin" });
  } finally { for (const [key, value] of Object.entries(keep)) { if (value === undefined) delete global[key]; else global[key] = value; } }

  const stopped = async (...answers) => {
    const mira = startHook([[planCard()], planStep(running(1)), { status: 503, body: { message: "Caiu." } }, ...answers]);
    await mira.ask(talk("importe e avalie")); await mira.confirm(mira.last.id);
    assert.equal(mira.last.progress.offer.step, "next"); return mira;
  };
  for (const phrase of ["continue", "sim", "analise os que faltam"]) {
    const mira = await stopped(planStep(finished())); await mira.ask(talk(phrase));
    assert.deepEqual(mira.requests.at(-1).body, { actionId: "p", step: "next" }, `"${phrase}" is the button of the plan that stopped`);
    assert.equal(mira.items.filter(item => item.kind === "plan").length, 1); assert.equal(mira.items.find(item => item.kind === "plan").progress.running, false);
  }
  for (const phrase of ["não", "o que falta no Festival X?", "continue e aprove"]) {
    const mira = await stopped([{ type: "answer", text: "ok" }]); await mira.ask(talk(phrase));
    assert.deepEqual([mira.requests.at(-1).url, mira.requests.at(-1).body.plan], ["/api/admin/assistant", "p"], phrase);
  }

  // A newer plan takes the place of the offer of the older one.
  const mira = startHook([[planCard()], planStep(finished({ offer: { label: "Continuar", step: "again" } })), [planCard("q")], planStep(finished(), "q")]);
  await mira.ask(talk("importe e avalie")); await mira.confirm(mira.last.id);
  await mira.ask(talk("continue")); assert.equal(mira.requests.at(-1).body.plan, "p"); await mira.confirm(mira.last.id);
  assert.deepEqual(mira.items.filter(item => item.kind === "plan").map(item => item.progress.offer), [undefined, undefined]);
}

function checkCards() {
  const styles = { "./Assistant.module.css": {} };
  const { ProposalCard } = load(`${FOLDER}/ProposalCard`, styles, new Map());
  const { ToolCard } = load(`${FOLDER}/EventCards`, styles, new Map());
  const bad = "<img src=x onerror=alert(1)>";
  const nothing = () => {};
  const show = (status, extra = {}, note) => html(ProposalCard, { onConfirm: nothing, onDismiss: nothing, item: { id: 1, kind: "proposal", status, note, deadline: Date.now() + 119_500, proposal: { ...proposal().proposal, ...extra } } });

  const open = show("pending", { tool: "propose_request_changes", reason: `Troque ${bad}`, event: event("a", { name: bad }) });
  for (const text of ["Pedir correção", "O organizador vai ler:", "Cancelar", "Confirmar pedido", "2:00", "Vou aprovar Evento a. Confirma?"]) assert.ok(open.includes(text), text);
  assert.ok(!open.includes("<img") && open.includes("&lt;img"), "event text is text");
  const ended = show("expired", {}, texts.expired);
  assert.ok(ended.includes("Passaram os 2 minutos") && !ended.includes("<button"), "an ended card has no buttons");
  assert.ok(show("done", {}, "Pronto.").includes('href="/eventos/a"'));

  const toolCard = message => html(ToolCard, { message, onAsk: nothing, onNavigate: nothing, busy: false });
  const queue = toolCard(tool("list_pending", { total: 9, remaining: 7, events: [pending("a", { name: bad, problems: ["Sem capa"] }), pending("b")] }));
  assert.ok(queue.includes("Ver os próximos") && queue.includes("Sem capa") && !queue.includes("<img"));
  assert.ok(!toolCard(list("a")).includes("Ver os próximos"));
  const details = toolCard(tool("get_event_summary", { ...pending("a"), address: "Rua 1", price: "Grátis", category: "Música", ageRating: "Livre", description: bad, imported: false, reviewNote: "" }));
  assert.ok(details.includes("Rua 1") && !details.includes("Último recado") && !details.includes("<img"));
  assert.equal(toolCard(tool("count_pending_reports", { pending: 0 })), "");
  assert.ok(toolCard(tool("count_pending_reports", { pending: 2 })).includes('href="/admin/reports"'));
  assert.equal(toolCard(tool("queue_summary", { pending: 2, imported: 0, withProblems: 0 })), "");
  assert.equal(toolCard({ type: "tool", name: "get_event_summary", result: { status: "not_found", message: "x" } }), "");
}

/** The logo is drawn with theme colors only, and its three versions keep the same frame. */
function checkLogo() {
  const { AssistantMark, AssistantOrb } = load(`${FOLDER}/AssistantMark`, { "./Assistant.module.css": {} }, new Map());
  const [button, avatar, mono] = ["button", "avatar", "mono"].map(variant => html(AssistantMark, { variant }));
  assert.equal(html(AssistantMark, {}), button, "the plain version is the one of the button");
  for (const mark of [button, avatar, mono]) {
    assert.match(mark, /^<svg [^>]*aria-hidden="true"/);
    assert.match(mark, /viewBox="0 0 32 32"/);
    assert.doesNotMatch(mark, /#[0-9a-f]{3}|<img|<text|href=|Gradient/i);
  }
  for (const mark of [button, avatar]) for (const part of ["fill-primary", "fill-cta", "hsl(var(--primary-foreground))"]) assert.ok(mark.includes(part), part);
  assert.ok(!button.includes("stroke-dasharray") && !button.includes("data-radar"), "a whole ring at a small size");
  assert.ok(avatar.includes("stroke-dasharray") && avatar.includes("data-radar"), "the gaps show the turn");
  assert.ok(mono.includes('fill="currentColor"') && mono.includes('fill-rule="evenodd"') && !/fill-|hsl/.test(mono.replace("fill-rule", "")), "one color, cut out");
  assert.ok(html(AssistantOrb, { state: "thinking" }).includes('data-state="thinking"'));
  const css = read(`${FOLDER}/Assistant.module.css`), launcher = read(`${FOLDER}/AssistantLauncher.tsx`);
  assert.match(css, /\.launcher \{[^}]*width:56px; height:56px;[^}]*border-radius:999px/, "always a circle");
  assert.match(launcher, /aria-label="Abrir a Mira[^"]*"/);
  assert.doesNotMatch(launcher, />\s*Mira\s*</, "no name beside the logo");
  assert.match(css, /\[data-state="error"\] \[data-dot\] \{ fill:hsl\(var\(--muted-foreground\)\)/, "an error is not red");
}

/** /admin: what needs the admin comes first, and the page never shows a number that it did not load. */
function checkAdminPage() {
  const link = { "next/link": ({ children, ...props }) => React.createElement("a", props, children) };
  const from = name => load(`components/MyComponents/admin/${name}`, link, new Map());
  const card = html(from("AdminAttentionCard").AdminAttentionCard, {});
  assert.match(card, /<a href="\/EventsCreated"/);
  assert.doesNotMatch(card.replace(/<[^>]*>/g, ""), /\d/, "no invented number of events");
  const grid = html(from("AdminShortcutGrid").AdminShortcutGrid, {});
  assert.deepEqual([...grid.matchAll(/href="([^"]+)"/g)].map(match => match[1]), ["/admin/eventos-ia", "/admin/destaques", "/admin/crescimento", "/admin/reports"]);
  assert.ok(!grid.includes("<button"), "the whole card is the link");

  const states = from("AdminUsersStates");
  const empty = filtered => html(states.UsersEmpty, { filtered, onClear() {} });
  assert.ok(empty(true).includes("Nenhum usuário encontrado") && empty(true).includes("Limpar busca"));
  assert.ok(empty(false).includes("Nenhum usuário cadastrado ainda.") && !empty(false).includes("<button"));
  const failed = html(states.UsersError, { message: "Falhou.", onRetry() {} });
  assert.ok(failed.includes('role="alert"') && failed.includes("Tentar de novo") && !failed.includes("bg-destructive"));

  const page = read("app/(adminRoutes)/admin/page.tsx"), table = read("components/MyComponents/UserTable.tsx");
  assert.match(page, /<h1[^>]*>Painel do admin<\/h1>/);
  assert.match(page, /<h2[^>]*>Usuários<\/h2>/);
  assert.doesNotMatch(page, /ParallaxCard/);
  assert.match(page, /error \? <UsersError [^\n]*: !loaded \? <UsersSkeleton rows=\{pagination\.pageSize\} \/>/, "the skeleton is only for the first load, with one shape per account of a page");
  const waiting = html(states.UsersSkeleton, { rows: 25 });
  assert.equal(waiting.split("rounded-xl border").length - 1, 25, "one card per account on phones");
  assert.equal(waiting.split("h-14 border-b").length - 1, 25, "one row per account on computers");
  assert.ok(!waiting.includes("overflow"), "no scroll box of its own");
  for (const source of [waiting, table]) assert.ok(source.includes("min-h-[58px]"), "the waiting card and the real card start with the same height");
  assert.equal(page.match(/fetch\(/g).length, 1, "no new request");
  assert.match(table, /<TableColumn [^>]*scope="col"/);
  assert.doesNotMatch(table, /last-child\]:hidden/, "the column names stay visible");
}

async function checkAccess() {
  const Launcher = () => null;
  const calls = [];
  // The admin pages, and the page that is the agenda for everyone and the review queue for the admin.
  for (const file of ["app/(adminRoutes)/layout.tsx", "app/(publicRoutes)/EventsCreated/layout.tsx"]) {
    const gate = async (enabled, getUser) => {
      calls.length = 0;
      const layout = load(file, {
        "next/headers": { headers: async () => { calls.push("headers"); } },
        "./AssistantLauncher": { AssistantLauncher: Launcher },
        "@/lib/adminAuth": { getAuthenticatedUser: async (...args) => { calls.push(args); return getUser(); } },
        "@/lib/assistant/chat": { assistantEnabled: () => enabled },
      }, new Map()).default({ children: "página" });
      const [page, slot] = layout.props.children;
      assert.equal(page, "página", "the page is untouched");
      const log = console.error;
      console.error = () => {};
      try { return (await slot.type().props.children.type())?.type ?? null; } finally { console.error = log; }
    };
    assert.equal(await gate(true, () => ({ id: "1", role: "ADMIN" })), Launcher);
    assert.deepEqual(calls, ["headers", [undefined, { allowImpersonation: false }]]);
    assert.equal(await gate(false, () => ({ id: "1", role: "ADMIN" })), null);
    assert.deepEqual(calls, [], "switch off: no session or database read");
    for (const user of [null, { id: "1", role: "BASIC" }]) assert.equal(await gate(true, () => user), null);
    assert.equal(await gate(true, () => { throw new Error("database"); }), null, "a database failure hides the button, not the page");
  }
}

function checkWiring() {
  const files = fs.readdirSync(path.join(root, FOLDER)).filter(file => /\.tsx?$/.test(file));
  const all = files.map(file => read(`${FOLDER}/${file}`)).join("\n");
  assert.doesNotMatch(all, /dangerouslySetInnerHTML|innerHTML|localStorage|sessionStorage/);
  const launcher = read(`${FOLDER}/AssistantLauncher.tsx`);
  assert.match(launcher, /import\("\.\/AssistantPanel"\)/);
  assert.match(launcher, /dynamic\(loadPanel, \{ ssr: false \}\)/);
  assert.doesNotMatch(launcher, /from "\.\/(AssistantPanel|useAssistant|EventCards|ProposalCard)"/, "the panel is not in the first download");
  assert.match(read("app/(publicRoutes)/EventsCreated/AgendaClient.tsx"), /if \(!isAdmin\) return;\s+const onDecided = [^\n]*handleAdminChanged/, "the queue refreshes after a decision in the assistant");
  assert.match(read("components/MyComponents/SiteHeader.module.css"), /\.shell\[data-mobile-nav\] \{ --mobile-nav-space:/, "the site shell sets the height of the phone bar");
  assert.match(read(`${FOLDER}/Assistant.module.css`), /\.launcher \{[^}]*bottom:calc\(var\(--mobile-nav-space, env\(safe-area-inset-bottom, 0px\)\) \+ 16px\)/, "above the phone bar and the safe area");
  assert.match(read("components/MyComponents/admin/AdminReviewWorkspace.tsx"), /<aside data-review-detail /, "the review detail is marked for the launcher");
  assert.match(read(`${FOLDER}/Assistant.module.css`), /:has\(\[data-review-detail\]\)\) \.launcher \{ right:/, "beside the review detail, not over its decision buttons");
  const panel = read(`${FOLDER}/AssistantPanel.tsx`), css = read(`${FOLDER}/Assistant.module.css`);
  assert.doesNotMatch(panel, /modal=\{|onInteractOutside|onEscapeKeyDown/, "a real dialog: Esc and a tap outside close it");
  assert.match(css, /\.panel \{ inset:0; margin:auto;/, "in the middle of larger screens");
  const barSpace = "--mobile-nav-space:calc(64px + env(safe-area-inset-bottom,0px))";
  assert.ok(css.includes(barSpace) && read("components/MyComponents/SiteHeader.module.css").includes(barSpace), "the window and the site shell reserve the same height for the phone bar");
  assert.match(css, /\.panel \{ --panel[^}]*var\(--keyboard, var\(--mobile-nav-space,/, "on phones the window stays above the bar, or above the keyboard");
  assert.ok(!/animation:|transition:/.test(css.slice(0, css.indexOf("@media(prefers-reduced-motion:no-preference)"))), "nothing moves for who asked for less motion");
}

(async () => {
  await checkStream();
  checkRules();
  await checkConversation();
  await checkKept();
  await checkHistory();
  await checkConfirm();
  await checkPlan();
  await checkContext();
  checkCards();
  checkLogo();
  checkAdminPage();
  await checkAccess();
  checkWiring();
  console.log("Admin assistant UI: OK");
})().catch(error => { console.error(error); process.exitCode = 1; });
