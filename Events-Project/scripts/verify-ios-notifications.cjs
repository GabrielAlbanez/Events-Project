// iOS-inspired notifications: centered glass center with Notificações/Conversas segments and fullscreen,
// stacked swipeable banners, top-center pill toasts, reduced motion respected, no third-party brand assets.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

const bell = read("components/MyComponents/NotificationBell.tsx");
const center = read("components/MyComponents/notifications/NotificationCenter.tsx");
const conversations = read("components/MyComponents/notifications/ConversationsPanel.tsx");
const glass = read("components/MyComponents/notifications/glass.tsx");
const banners = read("components/MyComponents/NotificationBanners.tsx");
const toaster = read("components/ui/AppToaster.tsx");
const toasterCss = read("components/ui/AppToaster.module.css");
const css = read("app/globals.css");

// 1) Bell keeps the Radix dialog and data flow; the center is a centered modal.
assert.match(bell, /<Dialog open=\{open\} onOpenChange=\{setOpen\}>/, "Radix dialog keeps focus trap, Esc and aria");
assert.match(bell, /<NotificationCenter count=\{count\} items=\{items\} loading=\{loading\} error=\{error\} busy=\{busy\}/);
assert.match(bell, /getNotificationPage\(\{ limit: 10 \}\)/, "panel data source unchanged");
assert.match(bell, /setAppBadge/, "app badge kept");
assert.match(center, /fixed inset-0 z-\[101\] flex items-center justify-center/, "content is centered on screen");
assert.match(center, /max-w-\[560px\]/, "about 560px wide");
assert.match(center, /<DialogPrimitive\.Content/);
assert.match(center, /<DialogTitle/);
assert.match(center, /<DialogDescription/);

// 2) Segmented control with two tabs and unread badges.
assert.match(center, /role="tablist"/);
assert.match(center, /role="tab"/);
assert.match(center, /aria-selected=\{selected\}/);
assert.match(center, /role="tabpanel"/);
assert.match(center, /label: "Notificações"/);
assert.match(center, /label: "Conversas"/);
assert.match(center, /badge: inbox\.loading \? 0 : inbox\.unreadTotal/, "Conversas badge from the inbox");
assert.match(center, /ArrowLeft[\s\S]*ArrowRight/, "tabs support arrow keys");

// 3) Fullscreen toggle with aria-pressed and session memory.
assert.match(center, /aria-pressed=\{fullscreen\}/);
assert.match(center, /"Sair da tela cheia" : "Abrir em tela cheia"/);
assert.match(center, /Maximize2/);
assert.match(center, /Minimize2/);
assert.match(center, /sessionStorage/);

// 4) Notifications tab: grouped list, actions and states kept.
assert.match(center, /label: "Hoje"/);
assert.match(center, /label: "Anteriores"/);
assert.match(center, /Marcar todas como lidas/);
assert.match(center, /Tentar novamente/);
assert.match(center, /<NotificationSkeleton compact \/>/);
assert.match(center, /<NotificationEmpty \/>/);
assert.match(center, /"\/notificacoes"/);
assert.match(center, /safeNotificationHref\(item\.href\)/);

// 5) Conversations come from usePartyInbox, mounted only inside the open dialog content.
const body = center.slice(center.indexOf("function CenterBody"), center.indexOf("export function NotificationCenter"));
assert.match(body, /const inbox = usePartyInbox\(\);/, "hook lives in CenterBody (inside Dialog.Content)");
assert.equal((center.match(/usePartyInbox\(\)/g) || []).length, 1, "a single hook instance in the center");
assert.match(center, /<DialogPrimitive\.Content[\s\S]*<CenterBody /, "CenterBody renders inside Dialog.Content, which unmounts when closed");
assert.match(center, /tab === "notifications" \? \([\s\S]*<ConversationsPanel inbox=\{inbox\} onNavigate=\{onClose\} \/>/, "conversation rows only render on their tab");
assert.match(center, /"\/conversas"/, "footer links to /conversas");
assert.match(conversations, /conversationHref\(item\.id\)/, "rows use the existing conversation route");
assert.match(conversations, /inboxPreview\(item\)/, "preview includes \"Você:\" for own messages");
assert.match(conversations, /formatActivity\(activity\)/);
assert.match(conversations, /inbox\.refresh\(\)/, "error has retry");
assert.match(conversations, /Carregando conversas/);
assert.match(conversations, /Você ainda não tem conversas/);

// 6) Banners: glass, swipe up/sideways, stack with +N, existing safety and timing.
assert.match(glass, /supports-\[backdrop-filter\]:backdrop-blur-2xl/);
assert.match(glass, /supports-\[backdrop-filter\]:bg-card\/70/, "translucent only when blur is supported");
assert.match(banners, /glassSurface/);
assert.match(banners, /rounded-\[22px\]/);
assert.match(banners, /<span className="text-\[11px\] font-semibold uppercase tracking-\[0\.08em\] text-muted-foreground">EventMap<\/span>/);
assert.match(banners, /relativeNotificationTime\(item\.createdAt\)\.toLocaleLowerCase\("pt-BR"\)/, "\"agora\" / \"há 2 min\"");
assert.match(banners, /const up = offset\.y < -SWIPE_UP/, "swipe up dismisses");
assert.match(banners, /const side = Math\.abs\(offset\.x\) > SWIPE_SIDE/, "swipe sideways dismisses");
assert.match(banners, /const DISPLAY_MS = 4000;/);
assert.match(banners, /safeNotificationHref\(item\.href\)/);
assert.match(banners, /aria-expanded=\{expanded\}/, "stack hint is a disclosure button");
assert.match(banners, /\+\{hidden\}/, "+N hint");
assert.match(banners, /gridArea: expanded \? undefined : "1 \/ 1"/, "collapsed cards share one cell");
assert.match(bell, /items=\{open \|\| pathname === "\/notificacoes" \? \[\] : banners\}/, "hidden while the panel is open or on /notificacoes");

// 7) Toasts: top-center pills with custom icons, drag to dismiss, timing unchanged.
assert.match(toaster, /position="top-center"/);
assert.match(toaster, /autoClose=\{4000\}/);
assert.match(toaster, /icon=\{ToastIcon\}/);
assert.match(toaster, /success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info/);
assert.match(toaster, /draggableDirection="y"/);
assert.match(toasterCss, /env\(safe-area-inset-top/);
assert.match(toasterCss, /border-radius: 26px/);
assert.match(toasterCss, /backdrop-filter: blur\(20px\)/);
assert.match(toasterCss, /animation: toast-drop [^;]*backwards;/, "enter does not pin transform over the drag");

// 8) Reduced motion.
assert.match(banners, /useReducedMotion\(\)/);
assert.match(banners, /transition=\{reduced \? \{ duration: 0 \} : SPRING\}/);
assert.match(center, /if \(!reduced\) content\.current\?\.animate/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.em-center-panel, \.em-center-backdrop, \.em-center-tab \{ animation: none; \} \}/);
assert.match(toasterCss, /@media \(prefers-reduced-motion: reduce\)/);

// 9) Style only: no licensed fonts, third-party names or logos.
for (const [file, source] of Object.entries({ bell, center, conversations, glass, banners, toaster, toasterCss })) {
  assert.ok(!/SF Pro|San Francisco|-apple-system/i.test(source), `${file}: no SF Pro`);
  assert.doesNotMatch(source, /\bApple\b|\biOS\b/, `${file}: no third-party name in code or UI`);
}

// 10) Header conversations icon opens the same center on the "Conversas" tab; focus returns to the icon.
const conversationsLink = read("components/MyComponents/ConversationsLink.tsx");
assert.match(conversationsLink, /new CustomEvent<OpenCenterDetail>\(OPEN_CENTER_EVENT, \{ cancelable: true, detail: \{ tab: "conversations", opener: event\.currentTarget \} \}\)/);
assert.match(conversationsLink, /if \(!window\.dispatchEvent\(request\)\) event\.preventDefault\(\);/, "falls back to /conversas when no center handles it");
assert.match(conversationsLink, /event\.metaKey \|\| event\.ctrlKey \|\| event\.shiftKey \|\| event\.altKey\) return;/, "modified clicks still open the page");
assert.match(conversationsLink, /<Link href="\/conversas"/);
assert.match(bell, /window\.addEventListener\(OPEN_CENTER_EVENT, openCenter\)/);
assert.match(bell, /window\.removeEventListener\(OPEN_CENTER_EVENT, openCenter\)/, "listener cleaned up");
assert.match(bell, /initialTab=\{initialTab\} returnFocus=\{opener\}/);
assert.match(center, /useState<Tab>\(initialTab \?\? "notifications"\)/);
assert.match(center, /onCloseAutoFocus=\{event => \{ const target = props\.returnFocus\?\.current; if \(target\?\.isConnected\) \{ event\.preventDefault\(\); target\.focus\(\); \} \}\}/);

// 11) Smooth motion: no overshoot curve on the modal; tab panels fade in.
assert.match(css, /\.em-center-panel\[data-state="open"\] \{ animation: em-center-in 520ms cubic-bezier\(0\.32, 0\.72, 0, 1\) both; \}/);
assert.doesNotMatch(css, /em-center-in [^;]*cubic-bezier\(0\.22, 1\.25/, "no overshoot");
assert.match(center, /className="em-center-tab/);

console.log("verify-ios-notifications: ok");
