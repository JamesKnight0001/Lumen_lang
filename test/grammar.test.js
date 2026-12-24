// Asserts the TextMate scopes of tricky Lumen constructs, so grammar edits
// cannot silently regress highlighting. Run: node test/grammar.test.js
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const vsctm = require("vscode-textmate");
const onig = require("vscode-oniguruma");

const ROOT = path.join(__dirname, "..");

async function loadGrammar() {
  const wasm = fs.readFileSync(path.join(ROOT, "node_modules/vscode-oniguruma/release/onig.wasm")).buffer;
  const onigLib = onig.loadWASM(wasm).then(() => ({
    createOnigScanner: (p) => new onig.OnigScanner(p),
    createOnigString: (s) => new onig.OnigString(s),
  }));
  const registry = new vsctm.Registry({
    onigLib,
    loadGrammar: async () =>
      vsctm.parseRawGrammar(fs.readFileSync(path.join(ROOT, "syntaxes/lumen.tmLanguage.json"), "utf8"), "lumen.json"),
  });
  return registry.loadGrammar("source.lumen");
}

// Innermost scope of each occurrence of `text` on the last line of `src`.
function scopesOf(grammar, src, text) {
  let stack = vsctm.INITIAL;
  const lines = src.split("\n");
  let out = [];
  lines.forEach((line, i) => {
    const r = grammar.tokenizeLine(line, stack);
    stack = r.ruleStack;
    if (i !== lines.length - 1) return;
    for (const t of r.tokens) {
      if (line.substring(t.startIndex, t.endIndex).trim() === text) {
        out.push(t.scopes[t.scopes.length - 1].replace(/\.lumen$/, ""));
      }
    }
  });
  return out;
}

const CASES = [
  // [source (last line is checked), token, expected innermost scope(s) in order]
  ["fn length(self, other: Point, xs: list[Point] = []) -> f64:", "other", ["variable.parameter"]],
  ["fn length(self, other: Point, xs: list[Point] = []) -> f64:", "Point", ["entity.name.type", "entity.name.type"]],
  ["fn length(self, other: Point, xs: list[Point] = []) -> f64:", "list", ["support.type"]],
  ["fn length(self, other: Point, xs: list[Point] = []) -> f64:", "f64", ["support.type"]],
  ["fn run[M: Module](layer: M) -> i64:", "M", ["entity.name.type.parameter", "entity.name.type"]],
  ["fn run[M: Module](layer: M) -> i64:", "Module", ["entity.name.type"]],
  ["let double = fn(x) = x * 2", "double", ["variable.other.readwrite.declaration"]],
  ["let double = fn(x) = x * 2", "x", ["variable.parameter", "-"]],
  ["    let mut total: i64 = 0", "total", ["variable.other.readwrite.declaration"]],
  ["    let m: map[str, Point] = {}", "Point", ["entity.name.type"]],
  ["struct Header:\n    volatile length: u16", "length", ["variable.other.property.declaration"]],
  ["struct Header:\n    next: *Header", "*", ["storage.modifier.pointer"]],
  ["struct Header:\n    next: *Header", "Header", ["entity.name.type"]],
  ["impl Module for Layer:", "Layer", ["entity.name.type"]],
  ["struct Pair[T]:", "T", ["entity.name.type.parameter"]],
  ["        case Activation.Scale(a) if a > 0.0:", "Scale", ["constant.other.enum"]],
  ["    let c = Color.Red", "Red", ["constant.other.enum"]],
  ["import math", "math", ["entity.name.namespace"]],
  ["from geometry import Point", "geometry", ["entity.name.namespace"]],
  ["    x.field = self.other.method()", "field", ["variable.other.property"]],
  ["    x.field = self.other.method()", "method", ["entity.name.function.call"]],
  ["    let y = x ?? 0", "??", ["keyword.operator.logical.coalesce"]],
  ["    xs |> sum", "|>", ["keyword.operator.pipeline"]],
  ["extern \"C\" fn puts(s: *u8) -> i32", "s", ["variable.parameter"]],
  ["    print(math.sqrt(2.0))", "sqrt", null],
  ["type Score = int", "Score", ["entity.name.type"]],
  ["        pass", "pass", ["keyword.control"]],
  ["    let s = f\"hello {name:04d}\"", ":04d", ["constant.other.format-spec"]],
  ["    let t = \"\"\"triple string\"\"\"", "triple string", ["string.quoted.triple.double"]],
  ["    let x = 10 // 3", "//", ["keyword.operator.arithmetic"]],
  ["    for i in 0..=10:", "..=", ["keyword.operator.range"]],
  ["    let r = csv.parse(\"a,b\")", "csv", ["support.class.module"]],
  ["    let p = sorted([3, 1, 2])", "sorted", ["support.function.builtin"]],
];

(async () => {
  const g = await loadGrammar();
  let failed = 0;
  for (const [src, tok, want] of CASES) {
    const got = scopesOf(g, src, tok).map((s) => (s.startsWith("source") ? "-" : s));
    try {
      if (want === null) {
        assert.ok(got.length > 0 && !got.includes("-"), `expected some scope, got ${JSON.stringify(got)}`);
      } else {
        assert.deepStrictEqual(got, want);
      }
    } catch (e) {
      failed++;
      console.error(`FAIL ${JSON.stringify(src)} :: ${tok}\n  want ${JSON.stringify(want)}\n  got  ${JSON.stringify(got)}`);
    }
  }
  console.log(`grammar.test: ${CASES.length - failed}/${CASES.length} passed`);
  if (failed) process.exit(1);
})();
