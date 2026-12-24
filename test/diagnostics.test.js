const fs = require("fs");
const path = require("path");
const Module = require("module");

let fails = 0;
function ok(c, m) { if (c) console.log("  ok   " + m); else { console.log("  FAIL " + m); fails++; } }

const K = new Proxy({}, { get: (_t, p) => p });
const stub = {
  SymbolKind: K,
  DiagnosticSeverity: { Warning: 1, Error: 0 },
  Position: class { constructor(l, c) { this.line = l; this.character = c; } },
  Range: class { constructor(a, b, c, d) { Object.assign(this, { sl: a, sc: b, el: c, ec: d }); } },
  Location: class { constructor(u, p) { this.u = u; this.p = p; } },
  Diagnostic: class { constructor(r, msg, sev) { Object.assign(this, { range: r, message: msg, severity: sev }); } },
  MarkdownString: class { appendCodeblock() {} appendMarkdown() {} },
  Hover: class {},
  CompletionItemKind: new Proxy({}, { get: () => 0 }),
  CompletionItem: class {}, SnippetString: class {},
  languages: { createDiagnosticCollection: () => ({}), registerDefinitionProvider() {}, registerDocumentSymbolProvider() {} },
};
const load = Module._load;
Module._load = (req, p, m) => (req === "vscode" ? stub : load.call(Module, req, p, m));
const lang = require(path.join(__dirname, "..", "src", "lang"));
const diag = require(path.join(__dirname, "..", "src", "diagnostics"));
Module._load = load;

function fakeDoc(src, file) {
  return { getText: () => src, languageId: "lumen", uri: { fsPath: file || "t.lm" } };
}

const exDir = path.resolve(__dirname, "..", "..", "Lumen", "examples");
function walk(d) {
  let out = [];
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (f.endsWith(".lm")) out.push(p);
  }
  return out;
}
let scanned = 0, fp = 0;
const sweep = fs.existsSync(exDir) ? walk(exDir) : [];
const sample = path.join(__dirname, "sample.lm");
if (fs.existsSync(sample)) sweep.push(sample);

for (const file of sweep) {
  const src = fs.readFileSync(file, "utf8");
  const ds = diag.check(fakeDoc(src, file), lang);
  scanned++;
  if (ds.length) {
    fp += ds.length;
    console.log(`     ${path.basename(file)}: ${ds.map((d) => d.message + "@" + d.range.sl).join(", ")}`);
  }
}
ok(fp === 0, `no false positives across ${scanned} files (got ${fp})`);

const edge = `#[\na block comment spanning lines\n]#\nfn main():\n    print(1.5e-3, 2.0e10, 1_000_000)\n`;
const de = diag.check(fakeDoc(edge), lang);
ok(de.length === 0, `block comment + sci/underscore numbers clean (got ${de.length}: ${de.map(d=>d.message).join("; ")})`);

const stocksim = path.join(exDir, "stocksim", "main.lm");
if (fs.existsSync(stocksim)) {
  const ds = diag.check(fakeDoc(fs.readFileSync(stocksim, "utf8"), stocksim), lang);
  ok(ds.length === 0, `cross-file imports (stocksim/main.lm) clean (got ${ds.length})`);
}

const bad = `fn main():\n    print(undeclared_thing)\n`;
const ds = diag.check(fakeDoc(bad), lang);
ok(ds.some((d) => /undeclared_thing/.test(d.message)), "flags 'undeclared_thing'");

const fwd = `fn main():\n    let p = Point(1, 2)\n    print(p.x)\n    helper(p)\nfn helper(q):\n    return q\nstruct Point:\n    x: i64\n    y: i64\n`;
const ds3 = diag.check(fakeDoc(fwd), lang);
ok(ds3.length === 0, `forward refs / params / members clean (got ${ds3.length}: ${ds3.map(d=>d.message).join("; ")})`);

const en = `enum Color:\n    Red\n    Green\nfn main():\n    let c = Color.Red\n    match c:\n        case Red:\n            print(1)\n    print(reallyUndefined)\n`;
const ds4 = diag.check(fakeDoc(en), lang);
ok(ds4.length === 1 && /reallyUndefined/.test(ds4[0].message),
   `enum variants clean, real unknown flagged (got ${ds4.length}: ${ds4.map(d=>d.message).join("; ")})`);

const sysv2 = `@nogc\n@fastmath\nfn saxpy(a: f32, x: restrict *f32, y: restrict *f32, n: i64):\n    let s = b"abc"\n    let w = u"xyz"\n    for i in 0..n:\n        y[i] = math.fma(a, x[i], y[i])\n`;
const ds5 = diag.check(fakeDoc(sysv2), lang);
ok(ds5.length === 0, `@nogc/@fastmath/b""/u""/restrict clean (got ${ds5.length}: ${ds5.map(d=>d.message).join("; ")})`);

const waveN = `trait Show:\n    fn show(self) -> str\nstatic COUNTER: i64 = 0\nfn main():\n    let rx = r"raw \\unknown_ident\\ string"\n    let rx2 = r'single_raw_unknown'\n    let okv = #[ inline_block_comment_unknown ]# COUNTER\n    print(rx, rx2, okv)\n`;
const ds6 = diag.check(fakeDoc(waveN), lang);
ok(ds6.length === 0, `raw strings r"..."/r'...', inline #[]#, trait, static clean (got ${ds6.length}: ${ds6.map(d=>d.message).join("; ")})`);

const v090 = `type Score = int\nfrom math import sqrt, pi\nfn main():\n    let doc = """\n    unknown_inside_triple\n    """\n    let s = sorted([3, 1, 2])\n    let r = reversed(s)\n    let ok = any([true, false]) and all([true])\n    with ok as flag:\n        if flag:\n            pass\n    print(doc, r, sqrt(pi))\n`;
const ds7 = diag.check(fakeDoc(v090), lang);
ok(ds7.length === 0, `Lumen 0.90.0 type/triple-str/sorted/with/pass/multi-from clean (got ${ds7.length}: ${ds7.map(d=>d.message).join("; ")})`);
if (fails) process.exit(1);

if (fails) { console.error(`\n${fails} FAILED`); process.exit(1); }
console.log("\ndiagnostics.js: all checks passed.");

