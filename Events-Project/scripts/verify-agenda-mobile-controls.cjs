// Offline checks for the agenda controls on phones (spec 7): full-width view toggle with equal halves, no repeated count,
// month navigation on one line, month count announced to screen readers on month change, day heading on one line.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const agenda = read("app/(publicRoutes)/EventsCreated/AgendaClient.tsx");
const table = read("components/MyComponents/TableEventsClient.tsx");

// Line 1: the Eventos/Calendário toggle spans the width on phones, two equal buttons, 44px targets, aria-pressed in a group.
assert.match(agenda, /<ViewModeToggle mode=\{viewMode\} onChange=\{setViewMode\} className="w-full sm:ml-auto sm:w-auto" \/>/, "toggle is full width below 640px");
const toggle = table.slice(table.indexOf("export function ViewModeToggle"), table.indexOf("/** One row per date"));
assert.match(toggle, /role="group" aria-label="Visualização de eventos"/);
assert.match(toggle, /aria-pressed=\{mode === value\}/);
assert.match(toggle, /min-h-11 flex-1 items-center justify-center/, "equal halves, 44px tall");
assert.match(toggle, /sm:flex-none/, "natural width from 640px");

// Count: shown in cards mode only when filters narrowed the list (the header already shows the total); always announced.
assert.match(agenda, /const showResultCount = viewMode === "cards" && filteredOfTotal;/);
assert.match(agenda, /role="status" aria-live="polite" className=\{showResultCount \? "text-sm text-muted-foreground" : "sr-only"\}/);
assert.doesNotMatch(agenda, /`de \$\{publishedEventCount\} eventos`/, "the filtered count no longer repeats the header total");

// Line 2 (calendar): month navigation with 44px arrows; the month count is only announced (on screen it could repeat the header total).
assert.match(table, /aria-label="Mês anterior" className=\{"grid h-11 w-11/);
assert.match(table, /aria-label="Próximo mês" className=\{"grid h-11 w-11/);
assert.match(table, /const monthCountText = `\$\{monthCount\} \$\{monthCount === 1 \? "evento" : "eventos"\} em \$\{monthName\.format\(monthDate\)\}`;/);
assert.match(table, /<p aria-live="polite" className="sr-only">\{capitalize\(monthLabel\.format\(monthDate\)\)\}: \{monthCountText\}<\/p>/);
assert.equal(table.match(/\{monthCountText\}/g).length, 1, "the month count is not rendered visibly as well");
assert.match(table, /\{month !== currentMonth && <div className="flex min-w-0 flex-1 justify-end text-right">\s*<button type="button" onClick=\{\(\) => setMonth\(currentMonth\)\} className=\{"min-h-11/, "\"Voltar para este mês\" wraps in a flexible right column, on the month line");
assert.match(table, /const showBar = !controlled \|\| mode === "calendar";/, "month navigation only in calendar mode");

// Day heading: chip alone on top on phones, date + count on one line (truncate), abbreviated month on phones.
assert.match(table, /"flex flex-col items-start gap-1 text-sm sm:flex-row sm:items-baseline sm:gap-x-2 "/);
assert.match(table, /<span className="min-w-0 truncate text-base font-bold tracking-tight text-foreground"><span className="sm:hidden">\{dayHeading\(key, mediumDay\)\}<\/span><span className="max-sm:hidden">\{dayHeading\(key, longDay\)\}<\/span><\/span>/);
assert.match(table, /<span className="shrink-0 text-muted-foreground"><span aria-hidden="true">· <\/span>\{items\.length\}/, "the count never wraps alone");
const medium = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "short" });
const heading = medium.format(new Date(2026, 11, 9)).replace(/\./g, "");
assert.equal(heading.charAt(0).toLocaleUpperCase("pt-BR") + heading.slice(1), "Quarta-feira, 9 de dez", "phone day heading");

// Cards sections: hint and count wrap together.
assert.match(table, /<span className="shrink-0 text-sm text-muted-foreground"><span aria-hidden="true">· <\/span>\{section\.groups\.length\}/);

// Untouched: Brasília "today" and server-rendered events (PR #22).
assert.match(agenda, /const today = agendaToday\(\);/);
assert.match(table, /const today = agendaToday\(\);/);
assert.match(agenda, /useState<Evento\[\]>\(initialEvents \?\? \[\]\)/);

console.log("agenda mobile controls checks passed");
