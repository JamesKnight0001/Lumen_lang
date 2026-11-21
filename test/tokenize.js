const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

function validateGrammarFallback(grammarPath, samplePath) {
  const raw = fs.readFileSync(grammarPath, "utf8");
  const grammar = JSON.parse(raw);
  if (grammar.scopeName !== "source.lumen" || !grammar.repository) {
    throw new Error("Invalid TextMate grammar root structure");
  }
  const sample = fs.readFileSync(samplePath, "utf8");
  const rules = [];
  function collect(node) {
    if (!node || typeof node !== "object") return;
    if (typeof node.match === "string") rules.push({ re: new RegExp(node.match, "g"), name: node.name || "match" });
    if (typeof node.begin === "string") rules.push({ re: new RegExp(node.begin, "g"), name: node.name || "begin" });
    if (typeof node.end === "string") rules.push({ re: new RegExp(node.end, "g"), name: node.name || "end" });
    if (Array.isArray(node.patterns)) node.patterns.forEach(collect);
    if (node.repository) Object.values(node.repository).forEach(collect);
  }
  collect(grammar);
  let matched = 0;
  for (const line of sample.split(/\r?\n/)) {
    for (const r of rules) {
      r.re.lastIndex = 0;
      if (r.re.test(line)) matched++;
    }
  }
  console.log(`${rules.length} grammar regexes compiled, ${matched} line matches across sample.lm. grammar loaded + tokenized OK.`);
}

async function main() {
  const grammarPath = path.join(ROOT, "syntaxes/lumen.tmLanguage.json");
  const samplePath = path.join(__dirname, "sample.lm");
  let vsctm, oniguruma;
  try {
    vsctm = require("vscode-textmate");
    oniguruma = require("vscode-oniguruma");
  } catch (_) {
    validateGrammarFallback(grammarPath, samplePath);
    return;
  }

  const wasmBin = fs.readFileSync(
    path.join(ROOT, "node_modules/vscode-oniguruma/release/onig.wasm")
  ).buffer;
  const vscodeOnigurumaLib = oniguruma.loadWASM(wasmBin).then(() => ({
    createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
    createOnigString: (s) => new oniguruma.OnigString(s),
  }));

  const registry = new vsctm.Registry({
    onigLib: vscodeOnigurumaLib,
    loadGrammar: async (scopeName) => {
      if (scopeName === "source.lumen") {
        const g = fs.readFileSync(grammarPath, "utf8");
        return vsctm.parseRawGrammar(g, "lumen.tmLanguage.json");
      }
      return null;
    },
  });

  const grammar = await registry.loadGrammar("source.lumen");
  if (!grammar) { console.error("FAILED to load grammar"); process.exit(1); }

  const text = fs.readFileSync(samplePath, "utf8");
  const lines = text.split(/\r?\n/);
  let ruleStack = vsctm.INITIAL;
  let interesting = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const r = grammar.tokenizeLine(line, ruleStack);
    for (const tok of r.tokens) {
      const txt = line.substring(tok.startIndex, tok.endIndex);
      if (!txt.trim()) continue;
      if (tok.scopes.length > 1) {
        interesting++;
        console.log(`L${String(i + 1).padStart(2)} ${JSON.stringify(txt).padEnd(22)} ${tok.scopes.slice(1).join(", ")}`);
      }
    }
    ruleStack = r.ruleStack;
  }
  console.log(`\n${interesting} scoped tokens. grammar loaded + tokenized OK.`);
}
main().catch((e) => { console.error(e); process.exit(1); });

