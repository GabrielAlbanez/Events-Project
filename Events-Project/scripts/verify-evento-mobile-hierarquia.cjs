// Offline checks for the event page on phones (< 640px): one filled action (the fixed bar), the organizer link once,
// a fixed bar of at most 80px with the privacy notice on one 12px line, the block order, empty "Antes de participar"
// fields hidden and the banner at its own ratio. Every change is behind max-sm:/sm: so 640px and up stay as they were.
// No database, network or browser.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const page = read("app/eventos/[id]/page.tsx");
const actions = read("components/MyComponents/EventPublicActions.tsx");
const ask = read("components/MyComponents/ai/EventAiAsk.tsx");

// 1. One filled action per screen: with the older bar (modals) body buttons turn outline on phones; on the event page the
// bar leaves when the panel arrives, so both can be lime. No blue call to action there.
assert.match(actions, /const bodyAction = stickyBar && !detail \? "max-sm:border-primary max-sm:bg-transparent max-sm:text-brand max-sm:hover:bg-primary\/\[0\.06\]" : "";/);
assert.ok((actions.match(/\$\{bodyAction\}/g) || []).length >= 3, "RSVP button, sign-in link and organizer link use bodyAction");
assert.match(actions, /: `\$\{button\} order-first basis-full bg-primary text-primary-foreground sm:order-none sm:basis-auto \$\{bodyAction\}`\}/);
// The fixed bar only shows while the actions panel is out of view, so its filled button never meets the body ones.
assert.match(actions, /const showStickyBar = showParticipation && stickyBar && panelOutOfView && !detail/);
assert.match(actions, /const showFooter = footer !== null && \(panelOutOfView \|\| /);
const bar = read("components/MyComponents/event-detail/EventFooterBar.tsx");
assert.match(bar, /primary: `\$\{base\} bg-cta text-cta-foreground/);
assert.doesNotMatch(bar, /bg-primary|text-brand|border-primary|Bookmark|Share2/, "no blue, no Salvar or Compartilhar in the bar");
assert.match(bar, /bg-background\/95 [^"]*pb-\[max\(0\.625rem,env\(safe-area-inset-bottom\)\)\][^"]*xl:hidden/);
assert.match(bar, /setProperty\("--event-cta-space", "8rem"\)[\s\S]*removeProperty\("--event-cta-space"\)/);
assert.match(bar, /view\.action\?\.kind === "join" && <p data-sticky-privacy/, "who sees the data, next to every button that registers");

// 2. Organizer link once: the source link hides on phones when it is the same page as the ticket link.
assert.match(page, /const ticketLink = !viewerIsOwner && event\.status !== "CANCELLED" && !ticketSale && \/\^https\?:\\\/\\\/\/i\.test\(event\.linkParaCompra \?\? ""\) \? event\.linkParaCompra : null;/);
assert.match(page, /\(sourceRepeatsTicketLink \? " max-sm:hidden" : ""\)\}>Conferir página oficial ↗<\/a>/);
const samePageSrc = page.match(/function samePage\(a: string, b: string\): boolean \{[\s\S]*?\n\}/);
assert.ok(samePageSrc, "samePage helper");
// eslint-disable-next-line no-new-func
const samePage = new Function(`${samePageSrc[0].replace(/\(a: string, b: string\): boolean/, "(a, b)").replace(/\(url: URL\)/g, "(url)")}; return samePage;`)();
assert.equal(samePage("https://www.sympla.com.br/evento/x/1?utm_source=a#t", "https://sympla.com.br/evento/x/1/"), true);
assert.equal(samePage("https://site.com/evento?id=1", "https://site.com/evento?id=2"), false);
assert.equal(samePage("https://site.com/evento?b=2&a=1", "https://site.com/evento?a=1&b=2&utm_medium=x"), true);
assert.equal(samePage("https://sympla.com.br/evento/x/1", "https://sympla.com.br/evento/x/2"), false);
assert.equal(samePage("https://instagram.com/p/1", "https://sympla.com.br/p/1"), false);
assert.equal(samePage("not a url", "https://sympla.com.br"), false);

// 3. Fixed bar: phones use pt-2/pb-2 (8 + 44 + 2 + 16 + 8 + 1px border = 79px) and a one-line 12px notice with "Saiba mais".
assert.match(actions, /pb-\[max\(0\.5rem,env\(safe-area-inset-bottom\)\)\] pt-2 [^"]*sm:pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\] sm:pt-3 xl:hidden/);
assert.match(actions, /data-sticky-privacy className="mx-auto mt-0\.5 max-w-xl text-xs leading-4 text-muted-foreground max-sm:truncate sm:mt-2 sm:text-\[11px\]"/);
assert.match(actions, /<span className="sm:hidden">\{stickyPrivacyNotice\} <Link href="\/privacidade"[^>]*>Saiba mais<\/Link><\/span><span className="hidden sm:inline">\{privacyNotice \?\? <>\{registrationPrivacyNotice\}<\/>\}<\/span>/);
assert.match(actions, /export const stickyPrivacyNotice = "Nome e e-mail ficam visíveis à organização\.";/);

// 4. Order on phones: aside and content flatten (display: contents) inside a flex column and take explicit orders.
assert.match(page, /data-event-layout className=\{preview \? "grid items-start gap-8 max-sm:flex max-sm:flex-col max-sm:items-stretch" : "grid items-start gap-8 max-sm:flex max-sm:flex-col max-sm:items-stretch xl:grid-cols-\[minmax\(0,1fr\)_340px\]"\}/);
assert.match(page, /className="min-w-0 space-y-5 max-sm:contents max-sm:space-y-0 xl:order-2 /);
assert.match(page, /<StaggerList className="min-w-0 space-y-8 max-sm:contents max-sm:space-y-0 xl:order-1" itemClassName="max-sm:contents">/);
const orderOf = (marker) => { const i = page.indexOf(marker); assert.ok(i >= 0, marker); const m = page.slice(i, i + 400).match(/max-sm:order-(\d)/); assert.ok(m, "order for " + marker); return Number(m[1]); };
const order = {
  sobre: orderOf('aria-labelledby="event-about-title"'),
  antes: orderOf('aria-labelledby="event-practical-title"'),
  fonte: orderOf('aria-labelledby="event-source-title"'),
  galeria: orderOf('aria-labelledby="event-gallery-title"'),
  comunidade: orderOf('aria-label="Participar da comunidade"'),
  curadoria: orderOf('data-curation="eventmap"'),
  promotor: orderOf("href={'/promotores/'+event.user.id}"),
  claim: orderOf("{showClaim && <div"),
};
// Participar (EventPublicActions) keeps order 0, so it comes first, right after the facts above the grid.
const actionsTag = page.slice(page.indexOf("<EventPublicActions"), page.indexOf("/>", page.indexOf("<EventPublicActions")));
assert.doesNotMatch(actionsTag, /max-sm:order-|className=/);
assert.ok(order.sobre < order.antes && order.antes < order.comunidade && order.comunidade < order.promotor, JSON.stringify(order));
assert.ok(order.fonte > order.antes && order.fonte < order.comunidade && order.galeria === order.fonte, JSON.stringify(order));
assert.equal(order.curadoria, order.promotor);
assert.equal(order.claim, order.promotor);

// 1b. The question box submit is filled only from sm up; on phones it is outlined so the sticky RSVP stays the only filled action.
assert.match(ask, /<button type="submit"[^>]*border-cta bg-cta[^>]*text-cta-foreground[^>]*max-sm:border-foreground\/25 max-sm:bg-transparent max-sm:text-foreground/);

// 3b. Registered state on phones: the external ticket action uses a short visible label (full name kept for screen readers).
assert.match(actions, /<span aria-hidden="true" className="sm:hidden">Ingresso ↗<\/span><span className="max-sm:sr-only">Comprar ingresso ↗<\/span><span className="sr-only"> no site do organizador \(abre em nova aba\)<\/span>/);

// 5. "Antes de participar": empty fields hidden on phones; with none filled, one line replaces intro and list.
assert.match(page, /filled: Boolean\(item\.value\?\.trim\(\)\)/);
assert.match(page, /<div key=\{label\} className=\{filled \? undefined : "max-sm:hidden"\}>/);
assert.match(page, /\{!practicalFilled && <p data-practical-empty className="[^"]*sm:hidden">Confira as condições com a organização\.<\/p>\}/);
assert.match(page, /<dl className=\{"space-y-4" \+ \(practicalFilled \? "" : " max-sm:hidden"\)\}>/);
// From sm up the fallback text stays.
assert.match(page, /\{value \|\| "Não informado por quem publicou o evento\."\}/);

// 6. The image opens the page: whole artwork over its own blurred copy, at a fixed height so nothing jumps while loading.
const hero = read("components/MyComponents/event-detail/EventHero.tsx");
assert.match(page, /<EventHero name=\{event\.nome\} banner=\{event\.banner\}/);
assert.doesNotMatch(page, /← Voltar à agenda/);
assert.match(hero, /h-\[clamp\(272px,72vw,340px\)\] sm:h-\[400px\] lg:h-\[440px\]/);
assert.match(hero, /object-cover blur-\[28px\] brightness-50/);
assert.match(hero, /max-h-full w-auto max-w-full rounded-\[18px\]/);
assert.equal((hero.match(/sizes="/g) || []).length, 3, "backdrop, artwork and compact thumbnail declare sizes");
// Scroll: the image lags 30% behind and a compact header replaces the hero; reduced motion turns the movement off.
assert.match(hero, /const animated = useReducedMotion\(\) === false;/);
assert.match(hero, /useTransform\(scrollY, value => animated \? value \* PARALLAX : 0\)/);
assert.match(hero, /const PARALLAX = 0\.3;/);
assert.match(hero, /initial=\{animated \? \{ opacity: 0, y: -12 \} : false\}/);
assert.match(hero, /aria-label="Voltar à agenda"/);
assert.match(hero, /<EventSlot name="compact"/);
assert.match(actions, /detail\?\.slots\.compact && createPortal\(<button type="button" aria-label="Compartilhar evento"/);
assert.match(hero, /<Link href="\/EventsCreated"/);
assert.match(page, /className="em-page w-full min-w-0 px-4 pb-10 sm:px-6 lg:px-10 /);
assert.match(page, /<h1 id="event-title" className="em-title break-words font-extrabold">/);
assert.match(page, /const category = categoryChip\(event\.category\);/, "Outros never becomes a chip");
assert.match(page, /const countdown = event\.status === "PUBLISHED" \? countdownLabel\(schedule, now\) : null;/);

// The note must hold for every status, including ENDED, where "Participar deste evento" is not rendered.
assert.match(page, /data-source-same-link className="[^"]*sm:hidden">A página oficial é o link do organizador nas ações acima\.<\/p>/);

// 7. Payment and confirmation flows untouched: same handlers and the EventMap checkout still replaces the RSVP.
assert.match(actions, /onClick=\{\(\) => void changeRegistration\("POST"\)\}/);
assert.match(actions, /<TicketPurchase eventId=\{eventId\} priceCents=\{ticketSale\.priceCents\} approval=\{ticketApproval\} refreshKey=\{ticketRefresh\} onState=\{setTicketSaleState\} \/>/);
assert.match(page, /ticketUrl=\{event\.status === "CANCELLED" \|\| ticketSale \? undefined : event\.linkParaCompra\}/);

console.log("verify-evento-mobile-hierarquia: OK");
