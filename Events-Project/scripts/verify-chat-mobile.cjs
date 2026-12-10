// Chat on phones: no global realtime notice inside conversations, one connection status (quiet when healthy,
// "Reconectando…", then a failure notice with the only "Tentar de novo"), full-screen open conversation below 640px
// (header, footer and bottom bar hidden; list keeps them) and the "Match em…" strip with a 44px target.
const assert = require("node:assert/strict"), fs = require("node:fs"), ts = require("typescript");
const read = file => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n"); // CRLF checkouts (core.autocrlf)
const compile = (file, jsx = false) => ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}) } }).outputText;
const run = (source, resolve) => { const module = { exports: {} }; new Function("require", "module", "exports", source)(resolve, module, module.exports); return module.exports; };

// 1. Global notice opt-out also covers /conversas/[matchId] (the iPhone case), not the list.
const { routeShowsOwnRealtimeStatus } = run(compile("lib/realtimeRoutes.ts"), require);
for (const route of ["/conversas/m1", "/eventos/e1/chat", "/eventos/e1/conexoes/m1"]) assert.equal(routeShowsOwnRealtimeStatus(route), true, route);
for (const route of ["/conversas", "/conversas/m1/x", "/eventos/e1", "/eventos/e1/conexoes", "/"]) assert.equal(routeShowsOwnRealtimeStatus(route), false, route);

// 2. Connection state machine (display only), with fake timers and a minimal hook runtime.
let timers = [], now = 0, nextTimer = 1;
global.setTimeout = (fn, ms) => { const id = nextTimer++; timers.push({ id, at: now + ms, fn }); return id; };
global.clearTimeout = id => { timers = timers.filter(timer => timer.id !== id); };
let slots = [], index = 0, effects = [];
const differs = (a, b) => !a || a.some((value, i) => value !== b[i]);
const react = {
  useState(initial) { const i = index++; if (!(i in slots)) slots[i] = { value: initial }; return [slots[i].value, next => { slots[i].value = typeof next === "function" ? next(slots[i].value) : next; }]; },
  useCallback(fn, deps) { const i = index++; if (!slots[i] || differs(slots[i].deps, deps)) slots[i] = { fn, deps }; return slots[i].fn; },
  useRef(value) { const i = index++; return slots[i] ?? (slots[i] = { current: value }); },
  useEffect(effect, deps) { const i = index++, old = slots[i]; if (!old || differs(old.deps, deps)) { slots[i] = { deps, cleanup: old?.cleanup }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = effect(); }); } },
};
const hub = run(compile("components/MyComponents/EventChatHub.tsx", true), name => {
  if (name === "react") return react;
  if (name === "react/jsx-runtime") return { jsx: () => null, jsxs: () => null, Fragment: "fragment" };
  return new Proxy({}, { get: () => () => null });
});
let current;
const render = (realtime, online = true, denied = false) => { index = 0; current = hub.useChatConnection(realtime, online, denied); while (effects.length) effects.shift()(); index = 0; current = hub.useChatConnection(realtime, online, denied); return current.state; };
const advance = ms => { now += ms; for (const timer of timers.filter(t => t.at <= now).sort((a, b) => a.at - b.at)) { timers = timers.filter(t => t !== timer); timer.fn(); } };

assert.equal(render("live"), "ok", "healthy connection says nothing");
assert.equal(render("connecting"), "ok", "no flash while the room subscription is acknowledged");
advance(1500); assert.equal(render("fallback"), "reconnecting", "then Reconectando…");
advance(13499); assert.equal(render("fallback"), "reconnecting");
advance(1); assert.equal(render("fallback"), "failed", "after 15s the chat reports the failure");
current.retry(); assert.equal(render("fallback"), "reconnecting", "Tentar de novo restarts the wait at once");
advance(15000); assert.equal(render("connecting"), "failed", "connecting/fallback flapping does not restart the wait");
assert.equal(render("live"), "ok", "recovering clears every notice");
assert.equal(render("live", false), "failed", "browser offline is a failure");
assert.equal(render("fallback", true, true), "ok", "restricted access is not a connection problem");
assert.equal(render("denied"), "ok");

// 3. View wiring: one status, refresh only in the failure notice, history fallback copy.
const view = read("components/MyComponents/EventChatHub.tsx");
assert.doesNotMatch(view, /Sincronizando pelo histórico|Conectado ao chat/, "old status copy is gone");
assert.match(view, /connection\.state === "reconnecting" \? "Reconectando…"/);
assert.match(view, /partnerOnline \? "online" : "offline"/, "partner presence stays");
assert.equal((view.match(/>Tentar de novo<\/button>/g) || []).length, 1, "a single retry action");
assert.match(view, /\{connection\.state === "failed" && <div className=\{`\$\{styles\.notice\} \$\{styles\.noticeWarn\}`\}>/, "retry lives in the failure notice only");
assert.match(view, /className="min-h-11 [^"]*">Tentar de novo<\/button>/, "retry is a 44px target");
assert.match(view, /As mensagens chegam pelo histórico/);
assert.match(view, /if \(!socket\.connected\) \{ socket\.disconnect\(\); socket\.connect\(\); \}/, "Tentar de novo really reconnects (same action as the global Reconectar)");
assert.match(view, /data-chat-immersive=\{single \|\| conversationOpen \? "" : undefined\}/, "list view keeps the site chrome");
assert.match(view, /\{headerBadge && <div className=\{styles\.badgeStrip\}>\{headerBadge\}<\/div>\}/);
const header = read("components/MyComponents/chat/ChatHeader.tsx");
assert.doesNotMatch(header, /RefreshCw|Atualizar conversa/, "no permanent refresh button in the header");
assert.match(read("components/MyComponents/PartyConversation.tsx"), /<div className=\{styles\.page\} data-chat-immersive="">/, "loading conversation is full screen too");

// 4. Phones only (<640px): header, footer, spacer and bottom bar hidden while a conversation is open; >=640px untouched.
const shell = read("components/MyComponents/SiteHeader.module.css");
const phone = shell.match(/@media\(max-width:639px\) \{\n  \.shell:has\(\[data-chat-immersive\]\)[\s\S]*?\n\}/)?.[0] ?? "";
assert.match(phone, /--site-header-height:0px; --mobile-nav-space:0px;/);
for (const target of ["> .header", "> footer", "> .mobileNavSpacer", "~ [data-mobile-bottom-nav]"]) assert.ok(phone.includes(`.shell:has([data-chat-immersive]) ${target}`), target);
assert.ok(shell.indexOf(phone) > shell.indexOf(".shell[data-mobile-nav] { --mobile-nav-space"), "overrides the bottom bar inset");
assert.match(read("components/MyComponents/MobileBottomNav.tsx"), /<nav aria-label="Navegação rápida" data-mobile-bottom-nav /);
const chatCss = read("components/MyComponents/chat/Chat.module.css");
const chatPhone = chatCss.match(/@media \(max-width: 639px\) \{[\s\S]*?\n\}/)?.[0] ?? "";
assert.match(chatPhone, /\.headerBadge \{ display: none; \}/);
assert.match(chatPhone, /\.badgeStrip > a \{ display: flex; width: 100%; min-height: 44px;/, "strip is a 44px tap target");
assert.match(chatPhone, /\.page\[data-chat-immersive\] \{ padding-top: env\(safe-area-inset-top, 0px\); \}/, "notch safe area");
assert.match(chatCss, /\.badgeStrip \{ display: none; \}/, "no strip from sm up");
assert.match(chatCss, /\.composer \{ padding: 6px 12px max\(10px, calc\(env\(safe-area-inset-bottom, 0px\) - var\(--mobile-nav-space, 0px\) \+ 6px\)\)/, "composer keeps the home-indicator inset");
assert.match(chatCss, /height: calc\(100dvh - var\(--site-header-height, 76px\) - var\(--mobile-nav-space, 0px\)\)/, "dvh height follows the browser chrome");

// 5. Match strip: one line with ellipsis; the accessible name is the visible text with the full name (WCAG 2.5.3), opens the event page.
const inbox = read("components/MyComponents/PartyInbox.tsx");
assert.doesNotMatch(inbox, /Abrir página do evento`\}/, "no aria-label overriding the visible text");
assert.match(inbox, /title=\{event\.name\} /, "full name on hover when truncated");
assert.match(inbox, /<span className="min-w-0 truncate"><span className="sm:hidden">Match em <\/span>/);
assert.match(inbox, /<ChevronRight size=\{16\} className="ml-auto shrink-0 sm:hidden" aria-hidden="true" \/>/);

console.log("PASS chat mobile: global notice opt-out on /conversas/[id], single connection status (quiet/Reconectando…/failure + Tentar de novo), immersive open conversation below 640px, Match em… strip");
