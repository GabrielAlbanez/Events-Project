// Carrega um módulo TypeScript do projeto dentro de um teste offline, trocando as dependências citadas em `deps`.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "../..");
const shared = new Map();
/** O cache padrão é um por processo: módulos com estado, como o contador de uso, são os mesmos para todos. */
function load(file, deps = {}, cache = shared) {
  const base = path.isAbsolute(file) ? file : path.join(root, file);
  const full = [base, `${base}.ts`, `${base}.tsx`].find(item => fs.existsSync(item) && fs.statSync(item).isFile());
  if (!full) throw new Error(`Cannot resolve ${file}`);
  if (cache.has(full)) return cache.get(full).exports;
  const loaded = { exports: {} };
  cache.set(full, loaded);
  const output = ts.transpileModule(fs.readFileSync(full, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const localRequire = name => {
    if (name in deps) return deps[name];
    if (name.startsWith("@/")) return load(name.slice(2), deps, cache);
    if (name.startsWith(".")) return load(path.resolve(path.dirname(full), name), deps, cache);
    return require(name);
  };
  new Function("require", "module", "exports", output)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}
module.exports = { load, root };
