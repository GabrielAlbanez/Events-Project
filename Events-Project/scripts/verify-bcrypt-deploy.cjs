// bcrypt 6 loads a prebuilt binary that Next 14's file tracing misses, so next.config.mjs must include it
// in every function (login, register, profile, password recovery).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const root = path.resolve(__dirname, "..");
const loadConfig = async () => {
  const exported = (await import(pathToFileURL(path.join(root, "next.config.mjs")).href)).default;
  return typeof exported === "function" ? exported("phase-production-build", { defaultConfig: {} }) : exported;
};

(async () => {
  const config = await loadConfig();
  const globs = config.experimental?.outputFileTracingIncludes?.["/**"] ?? [];
  const glob = globs.find(item => item.includes("node_modules/bcrypt/prebuilds/"));
  assert.ok(glob, "next.config.mjs must ship the bcrypt binary with every function");
  for (const arch of ["x64", "arm64"]) {
    assert.match(glob, new RegExp("linux-(\{[^}]*)?" + arch), "the include must cover linux-" + arch);
    const file = path.join(root, "node_modules/bcrypt/prebuilds", "linux-" + arch, "bcrypt.glibc.node");
    assert.ok(fs.existsSync(file), "bcrypt no longer ships " + path.relative(root, file) + "; update next.config.mjs");
  }

  const bcrypt = require("bcrypt");
  // Hash made by bcrypt 5.1.1: existing accounts must keep signing in after the upgrade.
  const legacy = "$2b$10$fSmpJ.VqHr0fyNDYRV3YcOjSDOXPLNqqFm.caRn9T62AFN8vhSS3m";
  assert.equal(await bcrypt.compare("senha-de-teste-ção", legacy), true);
  assert.equal(await bcrypt.compare("senha-errada", legacy), false);
  console.log("PASS bcrypt: Linux binary shipped with every function and hashes from bcrypt 5 still verify.");
})().catch(error => { console.error(error); process.exitCode = 1; });
