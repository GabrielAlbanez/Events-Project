// Offline checks for the public agenda helpers (lib/agendaGroups.ts): recurring-event merge,
// "Hoje / Este fim de semana / ..." sections and short card locations. No database, no server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
function load(file, dependencies = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  new Function("require", "module", "exports", output)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name.startsWith("@/")) throw new Error("Unmocked project import in " + file + ": " + name);
    return require(name);
  }, module, module.exports);
  return module.exports;
}
const agenda = load("lib/agendaGroups.ts", { "@/lib/discoveryPeriod": load("lib/discoveryPeriod.ts") });
const {
  normalizeEventTitle, stripTrailingDates, recurrenceKey, groupRecurringEvents, distinctDates, agendaSectionOf, buildAgendaSections, canFeatureSection, shortLocation, localDayKey, eventDayKey,
} = agenda;

let next = 0;
const event = (nome, dataInicio, extra = {}) => ({ id: "e" + ++next, nome, dataInicio, dataFim: dataInicio, endereco: "Rua Doutor Shigeo Mori, 2043, Campinas, SP, 13083-770", startTime: "16:00", ...extra });

// 1. Trailing date fragments are stripped; the rest of the name is kept.
assert.equal(normalizeEventTitle("Entre Elos e Tensões. Existo. 03/12/2026"), "entre elos e tensoes existo");
assert.equal(normalizeEventTitle("BANDA TRIP NO ALMA GREY BOWL | 06.12"), "banda trip no alma grey bowl");
assert.equal(normalizeEventTitle("Show - 05/12"), "show");
assert.equal(normalizeEventTitle("Feira (05/12) "), "feira");
assert.equal(normalizeEventTitle("Feira dia 5/12"), "feira");
assert.equal(normalizeEventTitle("Feira 04/12 - 05/12"), "feira", "several trailing dates");
assert.equal(normalizeEventTitle("BikeCine - Zootopia 2"), "bikecine zootopia 2", "a trailing number without a date separator stays");
assert.equal(normalizeEventTitle("Sala Watari 2026"), "sala watari 2026", "a lone year stays");
assert.equal(normalizeEventTitle("03/12 Abertura"), "03 12 abertura", "only trailing dates are removed");
assert.equal(normalizeEventTitle("05/12"), "", "a name made only of a date has no title to compare");
assert.equal(stripTrailingDates("Entre Elos e Tensões. Existo. 03/12/2026"), "Entre Elos e Tensões. Existo.", "display title keeps case and accents");
assert.equal(stripTrailingDates("BANDA TRIP | 06.12"), "BANDA TRIP");
assert.equal(stripTrailingDates("05/12"), "05/12", "never returns an empty title");

// 2. Keys: series id wins; name + address otherwise; never merges on a missing address.
assert.equal(recurrenceKey({ id: "a", nome: "X", dataInicio: "2026-12-03", recurrenceSeriesId: "s1" }), "series:s1");
assert.equal(recurrenceKey(event("Entre Elos e Tensões. Existo. 03/12/2026", "2026-12-03")), recurrenceKey(event("Entre Elos e Tensões. Existo. 04/12/2026", "2026-12-04")));
assert.notEqual(recurrenceKey(event("Entre Elos", "2026-12-03")), recurrenceKey(event("Entre Elos", "2026-12-04", { endereco: "Avenida Aquidabã, 280, Campinas, SP" })), "same name at another address stays separate");
assert.equal(recurrenceKey({ id: "lonely", nome: "Sem local 03/12", dataInicio: "2026-12-03", endereco: "" }), "event:lonely");
assert.equal(recurrenceKey({ id: "x", nome: "05/12", dataInicio: "2026-12-05", endereco: "Rua A, 1, Campinas, SP" }), "event:x", "a name made only of a date never merges");

// 3. Grouping the production shape: 4 dates of the same play become one group linking to the next date.
const today = "2026-12-02"; // Wednesday
const play = ["03", "04", "05"].map(day => event(`Entre Elos e Tensões. Existo. ${day}/12/2026`, `2026-12-${day}`));
const played = event("Entre Elos e Tensões. Existo. 01/12/2026", "2026-12-01");
const other = event("Palestra Montese", "2026-12-05", { endereco: "Rua Falcão Filho, 96, Campinas, SP, 13020-160", startTime: "14:00" });
const series = [event("Oficina A", "2026-12-20", { recurrenceSeriesId: "s9", endereco: "" }), event("Oficina A — turma 2", "2026-12-13", { recurrenceSeriesId: "s9", endereco: "" })];
const groups = groupRecurringEvents([play[2], other, played, play[0], ...series, play[1]], today);
assert.equal(groups.length, 3);
const playGroup = groups.find(group => group.occurrences.includes(play[0]));
assert.equal(playGroup.primary, play[0], "primary is the next date that has not ended");
assert.deepEqual(playGroup.occurrences, [played, ...play], "occurrences are chronological");
assert.deepEqual(playGroup.upcoming, [play[1], play[2]], "past dates are not counted as upcoming");
assert.equal(distinctDates(playGroup), 4);
assert.equal(groups[0], playGroup, "groups are ordered by their next date");
const seriesGroup = groups.find(group => group.key === "series:s9");
assert.equal(seriesGroup.primary.dataInicio, "2026-12-13", "a series without address still merges and picks the earliest date");
const allPast = groupRecurringEvents([event("Feira 01/11", "2026-11-01"), event("Feira 08/11", "2026-11-08")], today);
assert.equal(allPast.length, 1);
assert.equal(allPast[0].primary.dataInicio, "2026-11-08", "when every date ended, the latest one is shown");
assert.equal(allPast[0].upcoming.length, 0);
const sessions = groupRecurringEvents([event("Sessão", "2026-12-04", { startTime: "20:00" }), event("Sessão", "2026-12-04", { startTime: "18:00" })], today);
assert.equal(sessions.length, 1);
assert.equal(sessions[0].primary.startTime, "18:00", "same-day sessions sort by time");
assert.equal(distinctDates(sessions[0]), 1, "same-day sessions count as one date");
const multiDay = groupRecurringEvents([event("Congresso", "2026-12-01", { dataFim: "2026-12-03" })], today);
assert.equal(multiDay[0].upcoming.length, 0);
assert.equal(multiDay[0].primary.dataInicio, "2026-12-01", "a multi-day event that has not ended is still current");
assert.equal(groupRecurringEvents([], today).length, 0);

// 4. Sections relative to the viewer's day.
const on = (dataInicio, dataFim = dataInicio) => ({ id: "s", nome: "S", dataInicio, dataFim });
assert.equal(agendaSectionOf(on("2026-12-02"), today), "hoje");
assert.equal(agendaSectionOf(on("2026-12-01", "2026-12-03"), today), "em-andamento");
assert.equal(agendaSectionOf(on("2026-12-01"), today), "encerrados");
assert.equal(agendaSectionOf(on("2026-12-05"), today), "fim-de-semana");
assert.equal(agendaSectionOf(on("2026-12-06"), today), "fim-de-semana");
assert.equal(agendaSectionOf(on("2026-12-03"), today), "esta-semana", "Thursday before the weekend reads before it");
assert.equal(agendaSectionOf(on("2026-12-04"), today), "esta-semana");
assert.equal(agendaSectionOf(on("2026-12-09"), today), "proximos-7-dias");
assert.equal(agendaSectionOf(on("2026-12-10"), today), "mais-adiante");
assert.equal(agendaSectionOf(on("invalid"), today), "data-a-confirmar");
assert.equal(agendaSectionOf(on("2026-12-06"), "2026-12-05"), "fim-de-semana", "on Saturday the weekend section holds Sunday");
assert.equal(agendaSectionOf(on("2026-12-12"), "2026-12-06"), "proximos-7-dias", "on Sunday there is no weekend section");
assert.equal(agendaSectionOf(on("2026-12-12T00:00:00"), today), "mais-adiante", "full timestamps are read as local days");

const sections = buildAgendaSections(groupRecurringEvents([on("2026-12-20"), { ...on("2026-12-02"), id: "t", nome: "Hoje" }, { ...on("2026-12-05"), id: "w", nome: "Sábado" }, { ...on("2026-11-20"), id: "p", nome: "Passado" }, { ...on("2026-11-25"), id: "p2", nome: "Passado 2" }], today), today);
assert.deepEqual(sections.map(section => section.id), ["hoje", "fim-de-semana", "mais-adiante", "encerrados"], "empty sections are skipped and order is fixed");
assert.deepEqual(sections.map(section => section.label), ["Hoje", "Este fim de semana", "Mais adiante", "Encerrados"]);
assert.equal(sections[1].from, "2026-12-05"); assert.equal(sections[1].to, "2026-12-06");
assert.equal(sections[2].from, "2026-12-10");
assert.deepEqual(sections[3].groups.map(group => group.primary.id), ["p2", "p"], "ended events read newest first");
assert.equal(canFeatureSection("hoje"), true);
assert.equal(canFeatureSection("encerrados"), false);
assert.equal(canFeatureSection("data-a-confirmar"), false);

// 5. Local day helpers.
assert.equal(localDayKey(new Date(2026, 11, 31, 23, 30)), "2026-12-31", "late evening stays on the local day");
assert.equal(eventDayKey("2026-12-03"), "2026-12-03");
assert.equal(eventDayKey(""), null);

// 6. Short location: neighborhood + city when present, street + city otherwise; never CEP or number.
assert.equal(shortLocation("R. Luiz Otávio, 1313 - Bl A - Taquaral, Campinas - SP, 13087-018"), "Taquaral, Campinas");
assert.equal(shortLocation("Rua Lupércio Arruda Camargo, 111, Campinas, SP, 13088-658"), "Rua Lupércio Arruda Camargo, Campinas");
assert.equal(shortLocation("Rua Treze de Maio, 500, Bela Vista, São Paulo, SP, 01327-000"), "Bela Vista, São Paulo");
assert.equal(shortLocation("Estrada da Rhodia, Km 16, Campinas, SP, 13085-000"), "Estrada da Rhodia, Campinas");
assert.equal(shortLocation("Av. Paulista, 1578 - Bela Vista, São Paulo - SP, 01310-200, Brasil"), "Bela Vista, São Paulo");
assert.equal(shortLocation("Campinas"), "Campinas");
assert.equal(shortLocation(""), "");
assert.equal(shortLocation(null), "");
for (const address of ["Rua A, 10, Campinas, SP, 13000-000", "R. B, 20 - Centro, Campinas - SP, 13010-000"]) assert.ok(!/\d{5}/.test(shortLocation(address)), "no CEP in " + address);

console.log("PASS agenda groups: recurring merge by series or name+address, next-date primary, sections Hoje/fim de semana/7 dias/adiante/encerrados, short locations");

// Sections follow date order: days before the weekend come before it.
{
  const order = buildAgendaSections(groupRecurringEvents([{ ...on("2026-12-07"), id: "m", nome: "Segunda" }, { ...on("2026-12-05"), id: "s", nome: "Sabado" }, { ...on("2026-12-04"), id: "f", nome: "Sexta" }], today), today);
  assert.deepEqual(order.map(section => section.id), ["esta-semana", "fim-de-semana", "proximos-7-dias"]);
  assert.equal(order[0].to, "2026-12-04");
  assert.equal(order[2].from, "2026-12-07");
}

// The public API sends the series id, so recurring dates merge by series instead of by name.
{
  const queries = require("node:fs").readFileSync(require("node:path").join(__dirname, "../lib/eventQueries.ts"), "utf8");
  const select = name => queries.slice(queries.indexOf(`export const ${name} = {`), queries.indexOf("} satisfies", queries.indexOf(`export const ${name} = {`)));
  assert.match(select("publicEventSelect"), /recurrenceSeriesId: true/, "full public select sends the series id");
  assert.match(select("publicEventCardSelect"), /recurrenceSeriesId: true/, "card select sends the series id");
}
