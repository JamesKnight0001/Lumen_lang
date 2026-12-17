const fs = require("fs");
const os = require("os");
const path = require("path");
const compiler = require("../src/compiler");

let fails = 0;
function ok(cond, msg) {
  if (cond) console.log("  ok   " + msg);
  else { console.log("  FAIL " + msg); fails++; }
}

const oldHome = process.env.LUMEN_HOME;
const home = fs.mkdtempSync(path.join(os.tmpdir(), "lumen-discovery-"));
const exe = process.platform === "win32" ? "lumen.exe" : "lumen";
process.env.LUMEN_HOME = home;

try {
  ok(
    compiler.expandEnv(`%LUMEN_HOME%/bin/${exe}`).startsWith(home),
    "expandEnv resolves %VAR%"
  );
  ok(
    compiler.expandEnv("${LUMEN_HOME}/bin/lumen").startsWith(home),
    "expandEnv resolves ${VAR}"
  );

  const list = compiler.compilerCandidates(() => null);
  ok(list.some((c) => c.source === "LUMEN_HOME"), "LUMEN_HOME is a candidate");
  ok(list[list.length - 1].path === "lumen", "PATH is the final fallback");
  ok(
    list.filter((c) => c.path.toLowerCase() === path.join(home, "bin", exe).toLowerCase()).length === 1,
    "candidates are deduplicated"
  );

  const configured = path.join(home, `custom-${exe}`);
  const first = compiler.compilerCandidates(() => configured)[0];
  ok(first.path === path.normalize(configured), "configured path wins");
  ok(first.source === "lumen.path", "configured source is explained");

  fs.writeFileSync(configured, "");
  ok(compiler.resolveCompiler(() => configured).path === path.normalize(configured),
    "resolveCompiler picks an existing configured binary");
  const missing = path.join(home, `missing-${exe}`);
  ok(compiler.resolveCompiler(() => missing).path !== path.normalize(missing),
    "missing configured binary is skipped");
} finally {
  if (oldHome === undefined) delete process.env.LUMEN_HOME;
  else process.env.LUMEN_HOME = oldHome;
  fs.rmSync(home, { recursive: true, force: true });
}

if (fails) {
  console.error(`compiler discovery: ${fails} failure(s)`);
  process.exit(1);
}
console.log("compiler discovery: all checks passed.");
