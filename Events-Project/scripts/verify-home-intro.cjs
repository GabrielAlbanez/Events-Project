// Home intro: once-per-tab flag (inline head script), CSS entrance and stats count-up.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
function load(file) {
  const module = { exports: {} };
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  new Function("module", "exports", "require", js)(module, module.exports, require);
  return module.exports;
}

const intro = load("lib/homeIntro.ts");

function run(pathname, storage) {
  const attributes = new Map();
  const timers = [];
  const documentElement = { setAttribute: (key, value) => attributes.set(key, value), removeAttribute: key => attributes.delete(key), getAttribute: key => attributes.get(key) ?? null };
  const window = { location: { pathname } };
  new Function("window", "document", "sessionStorage", "setTimeout", intro.homeIntroScript)(window, { documentElement }, storage, (fn, ms) => timers.push({ fn, ms }));
  return { attributes, timers };
}
function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)), data };
}

// 1) Once per tab, home only, storage failures tolerated.
assert.equal(intro.HOME_INTRO_ATTRIBUTE, "data-home-intro");
assert.equal(intro.HOME_INTRO_STORAGE_KEY, "eventmap:home-intro");
assert.equal(intro.HOME_INTRO_CLEAR_MS, 2000);
const storage = memoryStorage();
const first = run("/", storage);
assert.equal(first.attributes.get("data-home-intro"), "play", "first home view plays the intro");
assert.ok(storage.data.has("eventmap:home-intro"), "the tab remembers the intro played");
assert.equal(first.timers.length, 1);
assert.equal(first.timers[0].ms, 2000);
first.timers[0].fn();
assert.equal(first.attributes.has("data-home-intro"), false, "the mark is removed after the intro");
assert.equal(run("/", storage).attributes.has("data-home-intro"), false, "same tab: no replay (reload or back/forward)");
assert.equal(run("/salvos", memoryStorage()).attributes.has("data-home-intro"), false, "other pages never play it");
const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
assert.equal(run("/", broken).attributes.get("data-home-intro"), "play", "blocked storage still plays and does not throw");
assert.match(read("app/layout.tsx"), /dangerouslySetInnerHTML=\{\{ __html: homeIntroScript \}\}/, "layout injects the script in <head>");

console.log("PASS home intro: once-per-tab flag on the home only, cleared after 2 s, tolerant to blocked storage.");
