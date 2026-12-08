// Offline checks for the agenda filters on phones: below 640px "Filtros" opens a bottom sheet (dialog over the bottom
// navigation, footer with Limpar / Ver X eventos, focus trapped, page locked); from 640px up the popover is unchanged.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const agenda = read("app/(publicRoutes)/EventsCreated/AgendaClient.tsx");
const css = read("app/(publicRoutes)/EventsCreated/agenda.module.css");
const filters = read("components/MyComponents/PublicEventFilters.tsx");

// One breakpoint: the sheet below 640px, the popover (same markup as before) from 640px up.
assert.match(agenda, /const isPhone = useMediaQuery\("\(max-width: 639px\)"\);/);
assert.match(agenda, /\{!isPhone && <div ref=\{filtersPanelRef\} id="agenda-more-filters" role="region" aria-label="Mais filtros" hidden=\{!filtersOpen\} className=\{styles\.panel\}>/, "popover kept as is from 640px");
assert.match(agenda, /<PublicEventFilters variant="panel" events=\{events\} value=\{discovery\} onChange=\{setDiscovery\} \/>/);
assert.match(css, /\.panel \{ position:absolute; top:calc\(100% \+ 8px\);/, "popover CSS untouched");

// Sheet: portaled to <body> (outside the shell's stacking context), above the bottom nav (z-40), modal dialog with a linked title.
assert.match(agenda, /\{isPhone && createPortal\(<div className=\{styles\.sheetRoot\} hidden=\{!filtersOpen\}>/);
assert.match(agenda, /role="dialog" aria-modal="true" aria-labelledby="agenda-filters-title"/);
assert.match(agenda, /<h2 id="agenda-filters-title"[^>]*>Filtros<\/h2>/);
assert.match(agenda, /<\/div>, document\.body\)\}/);
assert.match(css, /\.sheetRoot \{ position:fixed; inset:0; z-index:60;/);
assert.match(css, /\.sheetRoot\[hidden\] \{ display:none; \}/, "hidden wins over the flex display");
assert.match(css, /\.sheet \{[^}]*max-height:85vh; max-height:85dvh;/, "vh fallback before dvh");
assert.match(css, /\.sheetBody \{[^}]*overflow-y:auto; overscroll-behavior:contain;/);
assert.match(css, /\.sheetFooter \{[^}]*calc\(12px \+ env\(safe-area-inset-bottom,0px\)\)/, "footer clears the home indicator");
assert.match(css, /@media \(prefers-reduced-motion:reduce\) \{ \.sheet,\.sheetBackdrop \{ animation:none; \} \}/);

// Closing: X, backdrop and Escape all go through closeFilters, which brings focus back to "Filtros".
assert.match(agenda, /const closeFilters = useCallback\(\(\) => \{ setFiltersOpen\(false\); filtersButtonRef\.current\?\.focus\(\); \}, \[\]\);/);
assert.match(agenda, /className=\{styles\.sheetBackdrop\} onClick=\{closeFilters\}/);
assert.match(agenda, /aria-label="Fechar filtros"[^>]*><X className="h-5 w-5"/);
assert.match(agenda, /if \(event\.key === "Escape"\) closeFilters\(\);\s*else if \(isPhone\) trapSheetTab\(event, filtersPanelRef\.current\);/);
assert.match(agenda, /if \(isPhone\) return;/, "the popover's outside-click rule does not close the sheet");
// Focus trap and page lock.
// The trap runs on document (not on the dialog), so focus that fell back to <body> after a tap on plain text is caught.
assert.doesNotMatch(agenda, /onKeyDown=\{trapSheetFocus\}/);
assert.match(agenda, /if \(event\.key !== "Tab" \|\| !sheet\) return;/);
assert.match(agenda, /const inside = active instanceof Node && sheet\.contains\(active\);/);
assert.match(agenda, /if \(event\.shiftKey && \(!inside \|\| active === first\)\) \{ event\.preventDefault\(\); last\.focus\(\); \}/);
assert.match(agenda, /else if \(!event\.shiftKey && \(!inside \|\| active === last\)\) \{ event\.preventDefault\(\); first\.focus\(\); \}/);
// Crossing 640px with the filters open closes them instead of reopening them in the other form.
assert.match(agenda, /useEffect\(\(\) => \{ setFiltersOpen\(false\); \}, \[isPhone\]\);/);
assert.match(agenda, /const scroller = getScrollParent\(pageRef\.current\);/);
assert.match(agenda, /if \(scroller\) scroller\.style\.overflow = "hidden";/);
assert.match(agenda, /if \(scroller\) scroller\.style\.overflow = previousScroller;/, "page scroll restored on close");

// Quando and Categoria use the same state as the bar chips.
assert.match(agenda, /aria-labelledby="agenda-sheet-period"[\s\S]*?onClick=\{\(\) => setPeriod\(item\.value\)\}/);
assert.match(agenda, /aria-labelledby="agenda-sheet-category"[\s\S]*?onClick=\{\(\) => clearDiscovery\(\{ category: "" \}\)\}[\s\S]*?onClick=\{\(\) => clearDiscovery\(\{ category \}\)\}/);
assert.match(agenda, /<PublicEventFilters key=\{filtersResetKey\} variant="sheet"/);

// Footer: real list count (same resultEventCount as the list), "Nenhum evento" at 0; Limpar keeps the typed search.
assert.match(agenda, /\{resultEventCount === 0 \? "Nenhum evento" : `Ver \$\{resultEventCount\} \$\{resultEventCount === 1 \? "evento" : "eventos"\}`\}/);
assert.match(agenda, /const clearSheetFilters = \(\) => \{ setPeriod\("todos"\); setDiscovery\(emptyDiscoveryFilter\); setFiltersResetKey\(key => key \+ 1\); \};/);
assert.doesNotMatch(agenda.slice(agenda.indexOf("const clearSheetFilters"), agenda.indexOf('if (user?.role === "ADMIN")')), /setSearchTerm/);
// 44px targets: every pill (min-h-11) and the 44px close button.
assert.match(agenda, /const pill = "inline-flex min-h-11 /);
assert.match(agenda, /ref=\{sheetCloseRef\} type="button" onClick=\{closeFilters\} aria-label="Fechar filtros" className="grid h-11 w-11/);

// Bar details on phones: short placeholder, right fade only while the carousel can still scroll.
assert.match(agenda, /placeholder=\{isPhone \? "Buscar eventos" : "Buscar por nome ou data"\}/);
assert.match(agenda, /chips\.dataset\.fade = String\(chips\.scrollLeft \+ chips\.clientWidth < chips\.scrollWidth - 1\);/);
assert.match(css, /@media \(max-width:639px\) \{ \.chips\[data-fade="true"\] \{[^}]*mask-image:linear-gradient\(to right,#000 calc\(100% - 24px\),transparent\);/);

// PublicEventFilters: new "sheet" variant = "panel" minus its own clear link; "panel" and "details" unchanged.
assert.match(filters, /variant\?: "details" \| "panel" \| "sheet";/);
assert.match(filters, /const panel = variant === "panel" \|\| variant === "sheet";/);
assert.match(filters, /\{!sheet && <button className="mt-4 rounded-md/);
assert.match(filters, /if \(panel\) return <div className="min-w-0">\{fields\}<\/div>;/);

console.log("verify-agenda-filters-sheet: ok");
