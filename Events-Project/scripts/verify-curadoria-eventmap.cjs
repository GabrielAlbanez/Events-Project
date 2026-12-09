// Offline checks for "Curadoria EventMap": events held by the admin account (imports) credit EventMap and the source
// (Sympla or the origin domain) instead of the admin's name and photo, the admin is never listed or linked as an
// organizer, and the claim button ("Sou o organizador deste evento") keeps its rule. No database or network.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
function load(file) {
  const m = { exports: {} };
  const source = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function("require", "module", "exports", source)((name) => { throw new Error(`Unexpected dependency of ${file}: ${name}`); }, m, m.exports);
  return m.exports;
}

// Source label: known platform name, else the origin domain without "www."; nothing for empty or non-http(s) values.
const { curationSourceLabel } = load("lib/aiEvents/sources.ts");
assert.equal(curationSourceLabel("https://www.sympla.com.br/evento/o-padrinho-podcast/3654480"), "Sympla");
assert.equal(curationSourceLabel("https://bileto.sympla.com.br/event/123"), "Sympla");
assert.equal(curationSourceLabel("https://www.eventim.com.br/artist/x"), "Eventim");
assert.equal(curationSourceLabel("https://www.sescsp.org.br/programacao/y"), "Sesc SP");
assert.equal(curationSourceLabel("https://www.cloudmasterclass.dev.br/inscricao"), "cloudmasterclass.dev.br");
assert.equal(curationSourceLabel("http://teatro.example.org/agenda"), "teatro.example.org");
for (const empty of [null, undefined, "", "javascript:alert(1)", "mailto:a@b.c", "não é link"]) assert.equal(curationSourceLabel(empty), null, String(empty));

// Event page: admin-held events show the credit (never the admin's name, photo or organizer link); others keep the link.
const page = read("app/eventos/[id]/page.tsx");
assert.match(page, /const curated = role === "ADMIN";/);
assert.match(page, /const curationSource = curated \? curationSourceLabel\(event\.aiImport\?\.sourceUrl\) \?\? curationSourceLabel\(event\.linkParaCompra\) : null;/);
assert.match(page, /\{curated \? <CurationCredit source=\{curationSource\} \/> : event\.user && <Link href=\{'\/promotores\/'\+event\.user\.id\}/);
const credit = page.slice(page.indexOf("function CurationCredit"), page.indexOf("function OwnerEventPanel"));
assert.match(credit, /<p className="font-semibold">Curadoria EventMap<\/p>/);
assert.match(credit, /\{source \? `Fonte: \$\{source\}` : "Cadastrado pela equipe do EventMap"\}/);
assert.doesNotMatch(credit, /ProfileAvatar|promotores|user\.name|href=/, "the credit carries no account data and no link");
// Claim: same rule as before, rendered right after the credit.
assert.match(page, /const showClaim = !preview && role === "ADMIN" && viewerId !== event\.userId;/);
assert.match(page, /\{showClaim && (?:<div className="max-sm:order-5">)?<ClaimEventCta eventId=\{event\.id\} eventName=\{event\.nome\} \/>(?:<\/div>)?\}/);

// City pages and sitemap: only promoters are public organizers.
assert.match(read("lib/services/cityPages.ts"), /const isPublicOrganizer = \(role: string \| undefined\) => role === "PROMOTER";/);
assert.match(read("app/sitemap.ts"), /if \(!event\.userId \|\| event\.user\?\.role !== "PROMOTER"\) continue;/);

console.log("verify-curadoria-eventmap: ok");
