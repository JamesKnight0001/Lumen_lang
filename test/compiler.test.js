const path = require("path");
const C = require(path.join(__dirname, "..", "src", "compiler"));

let fails = 0;
function ok(c, m) { if (c) console.log("  ok   " + m); else { console.log("  FAIL " + m); fails++; } }

const cases = [
  {
    name: "parse error with caret (missing colon)",
    text: "parse error: line 2: expected Colon, found Newline\n     2 |     print(1)\n       |     ^",
    expect: { line: 2, col: 4, message: /expected Colon/ },
  },
  {
    name: "parse error, no caret (just '(at line N)')",
    text: "parse error: line 3: unexpected token in expression: Newline\n  (at line 3)",
    expect: { line: 3, message: /unexpected token/ },
  },
  {
    name: "compile error with caret (undefined var)",
    text: "compile error: undefined variable 'undefined_var' - is it spelled correctly and in scope?\n     2 |     print(undefined_var)\n       |     ^",
    expect: { line: 2, col: 4, message: /undefined variable 'undefined_var'/ },
  },
  {
    name: "compile error, no caret (arity)",
    text: "compile error: too many arguments for struct 'P': it has 1 field(s) but 3 were given",
    expect: { line: 1, message: /too many arguments/ },
  },
  {
    name: "lex error with [E0001] code",
    text: "lex error[E0001]: line 4: unexpected character '@'\n     4 |     @\n       |     ^",
    expect: { line: 4, col: 4, code: "E0001", message: /unexpected character/ },
  },
  {
    name: "import error with [E0003] code",
    text: "import error[E0003]: line 2: module 'missing' not found",
    expect: { line: 2, code: "E0003", message: /module 'missing'/ },
  },
  {
    name: "type error with [E0004] code",
    text: "type error[E0004]: line 9: expected i64, found str",
    expect: { line: 9, code: "E0004", message: /expected i64/ },
  },
  {
    name: "compile (llvm backend) error with [E0005] code",
    text: "compile (llvm backend) error[E0005]: line 12: unsupported op\n    12 |     bad()\n       |     ^^^",
    expect: { line: 12, col: 4, code: "E0005", message: /unsupported op/ },
  },
];

for (const c of cases) {
  const errs = C.parseErrors(c.text);
  const e = errs[0];
  let good = e && e.line === c.expect.line && c.expect.message.test(e.message);
  if (good && c.expect.col !== undefined) good = e.col === c.expect.col;
  if (good && c.expect.code !== undefined) good = e.code === c.expect.code;
  ok(good, `${c.name} -> ${e ? `L${e.line}:${e.col} [${e.code || ""}] "${e.message.slice(0, 40)}"` : "NO MATCH"}`);
}

ok(C.parseErrors("ok.lm: OK (parses and compiles)").length === 0, "valid file -> 0 errors");

const jErrs = C.parseJsonErrors(
  '{"code":"E0004","kind":"type","message":"line 3: bad type","file":"main.lm","line":3,"column":5,"end_column":9}\n' +
  '{"code":"E0002","kind":"parse","message":"util.lm line 2: missing colon","file":"util.lm","line":2,"column":1,"end_column":4}',
  "main.lm"
);
ok(jErrs.length === 2 && jErrs[0].line === 3 && jErrs[0].col === 4 && jErrs[0].endCol === 8 && jErrs[0].code === "E0004", "parseJsonErrors local span");
ok(jErrs[1].message === "util.lm:2: missing colon" && jErrs[1].code === "E0002", "parseJsonErrors imported module");

if (fails) { console.error(`\n${fails} FAILED`); process.exit(1); }
console.log("\ncompiler.js: all checks passed.");

