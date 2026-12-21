// Offline checks for the event page redesign: countdown and "+1 dia" around midnight and the turn of the year, friendly
// timezone text, address split and banner source, always with a fixed `now`. No database, network or browser.
const assert = require("node:assert/strict"), fs = require("node:fs"), ts = require("typescript");
function load(file, dependencies = {}) {
  const m = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", source)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    throw new Error(`Unexpected dependency of ${file}: ${name}`);
  }, m, m.exports);
  return m.exports;
}
const time = load("lib/eventTime.ts");
const drawer = load("lib/eventDrawerCase.ts", { "@/lib/eventTime": time });
const detail = load("lib/eventDetail.ts", { "@/lib/eventTime": time, "@/lib/eventDrawerCase": drawer });
const { countdownLabel, scheduleTexts, timezoneNote, splitAddress, placeLine, categoryChip, bannerSource, peopleLabel } = detail;

// Réveillon: 31/12 21:00 to 01/01 02:30 in Brasília (UTC-3).
const nye = { dataInicio: "2026-12-31", dataFim: "2027-01-01", startTime: "21:00", endTime: "02:30", timezone: "America/Sao_Paulo" };
const at = iso => new Date(iso);

// Countdown: the calendar day of the event's timezone decides, never the server's.
const countdowns = [
  ["ten days before", nye, "2026-12-21T15:00:00Z", "em 10 dias"],
  ["last minute of 29/12 in Brasília", nye, "2026-12-30T02:59:59Z", "em 2 dias"],
  ["first minute of 30/12 in Brasília", nye, "2026-12-30T03:00:00Z", "amanhã"],
  ["23:59 of the day before", nye, "2026-12-31T02:59:59Z", "amanhã"],
  ["00:00 of the day", nye, "2026-12-31T03:00:00Z", "hoje"],
  ["already 2027 in UTC, still 31/12 in Brasília", nye, "2027-01-01T00:30:00Z", "hoje"],
  ["after midnight, party still on", nye, "2027-01-01T04:00:00Z", "hoje"],
  ["over", nye, "2027-01-01T05:31:00Z", null],
  ["same party stored with one date", { ...nye, dataFim: "2026-12-31" }, "2027-01-01T04:00:00Z", "hoje"],
  ["1 January seen on 31 December", { ...nye, dataInicio: "2027-01-01", dataFim: "2027-01-01", startTime: "16:00", endTime: "20:00" }, "2027-01-01T02:59:00Z", "amanhã"],
  ["Manaus is one hour behind Brasília", { ...nye, timezone: "America/Manaus" }, "2026-12-31T03:30:00Z", "amanhã"],
  ["past day without an end time", { dataInicio: "2026-12-20", dataFim: "2026-12-20", timezone: "America/Sao_Paulo" }, "2026-12-21T15:00:00Z", null],
  ["second day of a festival", { dataInicio: "2026-12-20", dataFim: "2026-12-22", startTime: "10:00", endTime: "18:00" }, "2026-12-21T15:00:00Z", "hoje"],
  ["leap day", { dataInicio: "2028-03-01", dataFim: "2028-03-01" }, "2028-02-28T15:00:00Z", "em 2 dias"],
  ["unknown date", { dataInicio: "a confirmar" }, "2026-12-21T15:00:00Z", null],
];
for (const [name, event, now, expected] of countdowns) assert.equal(countdownLabel(event, at(now)), expected, name);

// Date card.
const card = (event, now = "2026-12-21T15:00:00Z") => scheduleTexts(event, at(now));
assert.deepEqual(card(nye), { iso: "2026-12-31", month: "DEZ", day: "31", date: "Quinta, 31 de dezembro", until: null, time: "21:00 → 02:30 (+1 dia)", timeSpoken: "Das 21:00 às 02:30 do dia seguinte", short: "Qui, 31 dez" });
assert.equal(card({ ...nye, dataFim: "2026-12-31" }).time, "21:00 → 02:30 (+1 dia)", "one stored date, end before the start");
assert.equal(card({ ...nye, dataFim: "2026-12-31", endTime: "00:00" }).time, "21:00 → 00:00 (+1 dia)", "ends exactly at midnight");
assert.equal(card({ ...nye, dataFim: "2026-12-31", endTime: "23:59" }).time, "21:00 → 23:59", "ends a minute before midnight");
assert.equal(card({ ...nye, dataFim: "2026-12-31", endTime: null }).time, "21:00");
assert.equal(card({ ...nye, startTime: null, endTime: null }).time, null);
assert.equal(card({ ...nye, startTime: null, dataFim: "2026-12-31" }).time, "Até 02:30");
const festival = card({ dataInicio: "2026-12-31", dataFim: "2027-01-02", startTime: "10:00", endTime: "18:00" });
assert.deepEqual([festival.until, festival.time], ["até sábado, 2 de janeiro de 2027", "10:00 → 18:00"], "several days: last day, no +1");
assert.equal(card({ dataInicio: "2026-12-31", dataFim: "2027-01-01", startTime: "10:00", endTime: "18:00" }).until, "até sexta, 1 de janeiro de 2027", "two daytime days are not an overnight party");
assert.equal(card(nye, "2027-01-01T04:00:00Z").date, "Quinta, 31 de dezembro de 2026", "year shown once it is not the current one");
assert.equal(card({ dataInicio: "2027-02-07" }).date, "Domingo, 7 de fevereiro de 2027");
assert.equal(card({ dataInicio: "2027-03-02" }, "2027-03-01T12:00:00Z").short, "Ter, 2 mar");
assert.equal(card({ dataInicio: "sem data" }), null);

// Timezone: only when the visitor's clock differs, always friendly.
assert.equal(timezoneNote(nye, "America/Sao_Paulo"), null);
assert.equal(timezoneNote(nye, "America/Bahia"), null, "same time, other id");
assert.equal(timezoneNote(nye, "America/Manaus"), "horário de Brasília");
assert.equal(timezoneNote({ ...nye, timezone: "America/Manaus" }, "America/Sao_Paulo"), "horário de Manaus");
assert.equal(timezoneNote(nye, "Europe/Lisbon"), "horário de Brasília");
assert.equal(timezoneNote({ ...nye, timezone: null }, "Asia/Tokyo"), "horário de Brasília");
for (const zone of ["Europe/Lisbon", "Asia/Tokyo", "America/New_York", "America/Argentina/Buenos_Aires"]) assert.doesNotMatch(timezoneNote({ ...nye, timezone: zone }, "America/Sao_Paulo") ?? "", /\/|_|GMT|UTC/, zone);
assert.equal(timezoneNote(nye, null), null);

// Address: split without inventing a venue.
assert.deepEqual(splitAddress("Allianz Parque - Av. Francisco Matarazzo, 1705, São Paulo - SP"), { name: "Allianz Parque", rest: "Av. Francisco Matarazzo, 1705, São Paulo - SP" });
assert.deepEqual(splitAddress("Rua Dom Francisco de Aquino Corrêa, 52, Campinas, SP, 13073-038"), { name: "Rua Dom Francisco de Aquino Corrêa, 52", rest: "Campinas, SP, 13073-038" });
assert.deepEqual(splitAddress("R. Luiz Otávio, 1313 - Bl A - Taquaral, Campinas - SP, 13087-018"), { name: "R. Luiz Otávio, 1313", rest: "Bl A - Taquaral, Campinas - SP, 13087-018" });
assert.deepEqual(splitAddress("Praia de Copacabana, Rio de Janeiro - RJ"), { name: "Praia de Copacabana", rest: "Rio de Janeiro - RJ" });
assert.deepEqual(splitAddress("Online"), { name: "Online", rest: "" });
assert.deepEqual(splitAddress("Av. Brasil, 100"), { name: "Av. Brasil, 100", rest: "" });
assert.equal(placeLine("Allianz Parque - Av. Francisco Matarazzo, 1705, São Paulo - SP", "São Paulo, SP"), "Allianz Parque · São Paulo");
assert.equal(placeLine("Centro de Campinas, SP", "Campinas, SP"), "Centro de Campinas", "city not repeated");
assert.equal(placeLine("Online", null), "Online");
assert.equal(categoryChip("Outros"), null);
assert.equal(categoryChip(" Show "), "Show");
assert.equal(categoryChip(""), null);

// Banner: never hands next/image a source that would break the page.
for (const [source, expected] of [["/uploads/a.jpg", "/uploads/a.jpg"], [" https://images.sympla.com.br/a.jpg ", "https://images.sympla.com.br/a.jpg"], ["//evil.com/a.jpg", null], ["a.jpg", null], ["javascript:alert(1)", null], ["https://user:pass@x.com/a.jpg", null], ["", null], [null, null]]) assert.equal(bannerSource(source), expected, String(source));

// Who is going: the count already includes the visitor.
for (const [confirmed, going, expected] of [[0, false, null], [1, false, "1 confirmado"], [87, false, "87 confirmados"], [88, true, "Você e mais 87 pessoas confirmadas"], [2, true, "Você e mais 1 pessoa confirmada"], [1, true, "Você confirmou presença"], [0, true, "Você confirmou presença"]]) assert.equal(peopleLabel(confirmed, going), expected, `${confirmed} ${going}`);

// Program: only complete rows, in order, in the event's timezone, with the day when it is not the first one.
const { programItems } = load("lib/eventProgram.ts", { "@/lib/prisma": { default: {} }, "@/lib/eventDetail": detail, "@/lib/community/json": load("lib/community/json.ts") });
assert.deepEqual(programItems([
  { id: "late", data: { title: "Queima de fogos", startsAt: "2027-01-01T03:00:00.000Z", status: "UPCOMING" } },
  { id: "first", data: { title: "DJ de abertura", startsAt: "2027-01-01T00:30:00.000Z", status: "LIVE" } },
  { id: "untitled", data: { title: " ", startsAt: "2027-01-01T00:30:00.000Z" } },
  { id: "undated", data: { title: "Sem hora" } },
], "2026-12-31", "America/Sao_Paulo").map(item => [item.id, item.when, item.status]), [["first", "21:30", "LIVE"], ["late", "sex, 1 de jan · 00:00", "UPCOMING"]]);

console.log("verify-evento-detalhe: ok");
