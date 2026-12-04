// Offline: static checks of the admin courtesy highlight UI (search, duration, grant, end), the event-page shortcut and the organizer history label.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

// Route
const page = read("app/(adminRoutes)/admin/destaques/destacar/page.tsx");
assert.match(page, /title: "Destacar evento"/, "route metadata title");
assert.match(page, /import AdminGrantPromotion from "@\/components\/MyComponents\/promotions\/AdminGrantPromotion"/);
assert.match(page, /searchParams: Promise</, "Next 15: searchParams is awaited");
assert.match(page, /const \{ evento \} = await searchParams;/, "reads the evento search param");
assert.match(page, /typeof evento === "string" && evento\.length > 0 && evento\.length <= MAX_EVENT_ID_LENGTH/, "only a single, bounded string id is forwarded");
assert.match(page, /MAX_EVENT_ID_LENGTH = 64/);
assert.match(page, /<AdminGrantPromotion key=\{initialEventId \?\? "busca"\} initialEventId=\{initialEventId\} \/>/, "passes the preselected id");

// Grant screen
const grant = read("components/MyComponents/promotions/AdminGrantPromotion.tsx");
assert.match(grant, /^"use client";/, "client component");
assert.doesNotMatch(grant, /:\s*any\b|as any\b/, "no any");
assert.doesNotMatch(grant, /process\.env/, "no env access in client code");
assert.match(grant, /searchPromotableEvents\(value\)/, "searches through the server action");
assert.match(grant, /grantPromotion\(\{ eventId: selected\.id, days \}\)/, "grants only event id and days");
assert.doesNotMatch(grant, /amountCents|packageId/, "no price or package is sent from the client");
assert.match(grant, /SEARCH_DEBOUNCE_MS = \d+/, "search is debounced");
assert.match(grant, /window\.clearTimeout\(timer\)/, "debounce timer is cleaned up");
assert.match(grant, /id !== request\.current/, "stale search responses are ignored");
assert.match(grant, /Sem organizador/, "events without organizer are labeled");
assert.match(grant, /`Em destaque até \$\{formatPromotionDate\(item\.featuredUntil\)\}`/, "running highlight chip");
assert.match(grant, /`Agendado até \$\{formatPromotionDate\(item\.featuredUntil\)\}`/, "scheduled highlight chip");
assert.match(grant, /PRESET_DAYS = \[3, 7, 15, 30\] as const/, "duration presets");
assert.match(grant, /min=\{1\} max=\{ADMIN_PROMOTION_MAX_DAYS\}/, "custom duration is bounded by the shared limit");
assert.match(grant, /days >= 1 && days <= ADMIN_PROMOTION_MAX_DAYS/, "custom duration is validated before sending");
assert.match(grant, /O novo período começa quando o atual terminar\./, "stacking note for featured events");
assert.match(grant, /`Destacar por \$\{dayLabel\(days\)\}`/, "confirm button names the duration");
assert.match(grant, /O organizador recebeu uma notificação\./, "notified line");
assert.match(grant, /Evento sem organizador: ninguém foi notificado\./, "not-notified line");
assert.match(grant, /result\.data\.notified/, "notified line follows the server result");
assert.match(grant, /message: result\.message/, "shows the server success message");
assert.match(grant, /aria-live="polite"/, "results and messages are announced");
assert.match(grant, /role="alert"/, "errors are announced");
assert.match(grant, /aria-busy="true"/, "loading state");
assert.match(grant, /Tentar novamente/, "error state has retry");
assert.match(grant, /Nenhum evento encontrado/, "empty state for a search");
assert.match(grant, /Próximos eventos/, "empty query lists upcoming events");
assert.match(grant, /href="\/admin\/destaques"[^>]*>← Destaques</, "back link to the highlights page");
assert.match(grant, /min-h-11/, "44px touch targets");
assert.match(grant, /focus-visible:ring-2/, "visible focus");
assert.match(grant, /motion-reduce:/, "respects reduced motion");

// Preselected event (shortcut from the event page)
assert.match(grant, /export default function AdminGrantPromotion\(\{ initialEventId \}: AdminGrantPromotionProps\)/, "optional initialEventId prop");
assert.match(grant, /type AdminGrantPromotionProps = \{ initialEventId\?: string \}/);
assert.match(grant, /getPromotableEvent\(initialEventId\)/, "loads the event through the server action");
assert.match(grant, /if \(result\.success\) \{ setSelected\(result\.data\);/, "success goes straight to the duration step");
assert.match(grant, /else setPreselectMessage\(result\.message\)/, "failure shows the server message");
assert.match(grant, /if \(!cancelled\) setPreselectMessage\(preselectError\)/, "network failure has a fallback message");
assert.match(grant, /return \(\) => \{ cancelled = true; \};/, "preselection ignores late responses after unmount");
assert.match(grant, /\{preselecting \? \(\s*<section role="status" aria-busy="true"/, "loading state while the event loads, instead of the search");
assert.match(grant, /Carregando o evento\.\.\./);
assert.match(grant, /\{preselectMessage && \(\s*<div role="alert"[\s\S]*?<form role="search"/, "failure alert sits above the search");
assert.match(grant, /search\(value, !preselectingRef\.current\)/, "background empty-query search stays silent while preselecting");
assert.doesNotMatch(grant.slice(grant.indexOf("const search = useCallback"), grant.indexOf("const selectedId")), /setSelected\(null\)/, "searches never clear the preselected event");
assert.match(grant, /focusSearchNext\.current = true;\s*setSelected\(null\)/, "Trocar evento returns to the search");
assert.match(grant, />Trocar evento<\/Button>/);

// Event page shortcut for admins
const eventPage = read("app/eventos/[id]/page.tsx");
assert.match(eventPage, /const adminCanFeature = !preview && event\.status === "PUBLISHED" && \(viewerIsAdmin \|\| \(viewerIsOwner && role === "ADMIN"\)\);/, "admin-only gate, admin owners included");
assert.match(eventPage, /\{ownerPanel\}\{adminCanFeature && <Link href=\{`\/admin\/destaques\/destacar\?evento=\$\{encodeURIComponent\(event\.id\)\}`\}/, "link to the grant screen with the event, next to the owner panel");
assert.match(eventPage, /adminCanFeature && <Link[^>]*aria-label=\{`\$\{featured \? "Estender destaque" : "Destacar evento"\}: \$\{event\.nome\}`\}/, "accessible name includes the event");
assert.match(eventPage, /adminCanFeature && <Link[^>]*className="[^"]*min-h-11 w-full[^"]*bg-cta[^"]*focus-visible:outline-2[^"]*"/, "full-width CTA pill with visible focus");
assert.match(eventPage, /<Sparkles aria-hidden="true"[^>]*\/>\{featured \? "Estender destaque" : "Destacar evento"\}<\/Link>\}\{canPromote && <EventPromoKit/, "label follows featured state and sits before the promo kit");
assert.match(eventPage, /\{published && <Link href=\{`\/myEvents\/\$\{id\}\/destaque`\} className=\{link\}><Megaphone aria-hidden="true" className=\{icon\} \/>Destacar<\/Link>\}/, "owner paid highlight link unchanged");

// Admin highlights page
const admin = read("components/MyComponents/promotions/AdminPromotions.tsx");
assert.match(admin, /href="\/admin\/destaques\/destacar"/, "link to the grant screen");
assert.match(admin, /Destacar um evento/);
assert.match(admin, /item\.courtesy && <span[^>]*>.*Cortesia<\/span>/, "courtesy chip in the active list");
assert.match(admin, /endCourtesyPromotion\(\{ promotionId: item\.id \}\)/, "ends courtesy through the server action");
assert.match(admin, /if \(busyId \|\| !item\.courtesy\) return;/, "paid highlights cannot be ended from the UI");
assert.match(admin, /item\.courtesy && endingId !== item\.id && \(/, "Encerrar only for courtesy items");
assert.match(admin, />Encerrar<\/Button>/);
assert.match(admin, /item\.courtesy && endingId === item\.id && \(/, "ending asks for confirmation first");
assert.match(admin, /await load\(\);\s*\} catch \{\s*toast\.error\("Não foi possível encerrar/, "list refreshes after ending");
// Existing review wiring stays in place.
assert.match(admin, /Aguardando o organizador marcar o pagamento/);
assert.match(admin, /Pedido antigo/);

// Organizer history
const panel = read("components/MyComponents/promotions/PromoteEventPanel.tsx");
assert.match(panel, /isCourtesyPromotion\(item\.packageId\) \? "Cortesia do EventMap" : formatPromotionAmount\(item\.amountCents\)/, "courtesy shows a label instead of R$ 0,00");
assert.match(panel, /Resultado do destaque/);
assert.match(panel, /aria-label="Etapas do pagamento"/);

// Registered in the offline runner
assert.match(read("scripts/run-offline-tests.cjs"), /"verify-admin-highlight-ui\.cjs"/, "registered in run-offline-tests");

console.log("PASS admin highlight UI: grant route, preselected event, event-page shortcut, search/duration/grant states, courtesy chip and end, organizer history label.");
