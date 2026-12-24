const vscode = require("vscode");
const syms = require("./symbols");
const fs = require("fs");
const path = require("path");

function baseNames(lang) {
  const s = new Set();
  for (const k of lang.KW) s.add(k);
  for (const t of lang.TYPES) s.add(t);
  for (const b of Object.keys(lang.BUILTINS)) s.add(b);
  for (const m of Object.keys(lang.MODULES)) s.add(m);
  for (const x of ["self", "true", "false", "nil", "_", "cbuf"]) s.add(x);
  return s;
}

function resolveModule(dir, mod) {
  let base = dir;
  let rest = mod;
  if (rest.startsWith(".")) {
    let dots = 0;
    while (dots < rest.length && rest[dots] === ".") dots++;
    for (let i = 1; i < dots; i++) base = path.dirname(base);
    rest = rest.slice(dots);
  }
  if (!rest) return null;
  const rel = rest.split(".").join(path.sep) + ".lm";
  const cands = [path.join(base, rel), path.join(base, rest.split(".").pop() + ".lm")];
  for (const c of cands) { try { if (fs.statSync(c).isFile()) return c; } catch (_) {} }
  return null;
}

// The names that a file gets from its modules, or null if one of them cannot be
// found here (a dependency in lumen.toml, for example).
function importedNames(doc, seen, known) {
  const names = new Set();
  let dir;
  try { dir = path.dirname(doc.uri.fsPath); } catch (_) { return names; }
  if (!dir) return names;

  const text = doc.getText();
  for (const line of text.split(/\r?\n/)) {
    const im = line.match(/^\s*import\s+(\.*[A-Za-z_][\w.]*)/);
    const fm = line.match(/^\s*from\s+(\.*[A-Za-z_][\w.]*)\s+import\b/);
    const mod = (im && im[1]) || (fm && fm[1]);
    if (!mod) continue;
    const file = resolveModule(dir, mod);
    if (!file && !known.has(mod)) return null;
    if (!file || seen.has(file)) continue;
    seen.add(file);
    let src;
    try { src = fs.readFileSync(file, "utf8"); } catch (_) { continue; }
    const fdoc = { getText: () => src, uri: { fsPath: file } };
    for (const s of syms.scan(fdoc)) if (!s.local) names.add(s.name);
  }
  return names;
}

function strip(line) {
  let out = "";
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === "#" && line[i + 1] === "[") {
      const end = line.indexOf("]#", i + 2);
      if (end !== -1) {
        const len = end + 2 - i;
        out += " ".repeat(len);
        i = end + 2;
        continue;
      }
      out += " ".repeat(line.length - i);
      break;
    }
    if (c === "#") { out += " ".repeat(line.length - i); break; }
    if ((c === "r" || c === "R") && (line[i + 1] === '"' || line[i + 1] === "'")) {
      const q = line[i + 1];
      out += "  "; i += 2;
      while (i < line.length && line[i] !== q) {
        out += " "; i++;
      }
      if (i < line.length) { out += " "; i++; }
      continue;
    }
    if (c === '"' || c === "'") {
      const q = c;
      out += " "; i++;
      while (i < line.length && line[i] !== q) {
        if (line[i] === "\\") { out += "  "; i += 2; continue; }
        out += " "; i++;
      }
      if (i < line.length) { out += " "; i++; }
      continue;
    }

    if ((c === "f" || c === "b" || c === "u") && (line[i + 1] === '"' || line[i + 1] === "'")) { out += " "; i++; continue; }
    out += c; i++;
  }
  return out.replace(/@[A-Za-z_][A-Za-z0-9_]*(?:\([^)]*\))?/g, (m) => " ".repeat(m.length));
}

const WORD = /[A-Za-z_][A-Za-z0-9_]*/g;

function check(doc, lang) {
  const defined = baseNames(lang);
  for (const s of syms.scan(doc)) defined.add(s.name);

  // Without all modules, any name can be one of theirs: do not guess.
  const imported = importedNames(doc, new Set(), new Set(Object.keys(lang.MODULES)));
  if (!imported) return [];
  for (const n of imported) defined.add(n);

  const text = doc.getText();
  const lines = text.split(/\r?\n/);
  const diags = [];
  let inBlock = false;
  let inTriple = null;

  for (let ln = 0; ln < lines.length; ln++) {
    const raw = lines[ln];

    if (inBlock) {
      if (raw.includes("]#")) inBlock = false;
      continue;
    }
    if (inTriple) {
      if (raw.includes(inTriple)) inTriple = null;
      continue;
    }
    const open = raw.indexOf("#[");
    if (open !== -1 && raw.indexOf("]#", open) === -1) { inBlock = true; continue; }
    for (const q of ['"""', "'''"]) {
      const idx = raw.indexOf(q);
      if (idx !== -1 && raw.indexOf(q, idx + 3) === -1 && !raw.slice(0, idx).includes("#")) {
        inTriple = q;
        break;
      }
    }
    if (inTriple) continue;

    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    const line = strip(raw);

    let m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(line))) {
      const word = m[0];
      const start = m.index;
      const end = start + word.length;
      const prev = line[start - 1];
      const after = line.slice(end);

      if (prev === ".") continue;
      if (prev && /[0-9.]/.test(prev)) continue;
      if (/^(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|\d)/.test(word)) continue;
      if (prev === "0" && /^[xXbBoO]/.test(word)) continue;
      if (defined.has(word)) continue;

      const before = line.slice(0, start);
      if (/\b(let|mut|const|static|fn|struct|enum|trait|impl|type|import|as|volatile|case|catch)\s+$/.test(before)) continue;
      if (/\bimpl\s+[A-Za-z_][A-Za-z0-9_]*\s+for\s+$/.test(before)) continue;
      if (/\bfrom\s+\S+\s+import\s+/.test(before)) continue;
      if (/\boffsetof\s*\(\s*[A-Za-z_][A-Za-z0-9_]*\s*,\s*$/.test(before)) continue;
      if (/\brepr\s*\([^)]*$/.test(before)) continue;

      if (/^\s*:/.test(after) && !/^\s*::/.test(after)) continue;

      const range = new vscode.Range(ln, start, ln, end);
      diags.push(new vscode.Diagnostic(
        range, `'${word}' is not defined`, vscode.DiagnosticSeverity.Warning));
    }
  }
  return diags;
}

function toDiag(doc, e) {
  const lineIdx = Math.max(0, (e.line || 1) - 1);
  let startCh = e.col || 0;
  let endCh = e.endCol;
  try {
    const text = doc.lineAt(lineIdx).text;

    if (endCh == null) {
      const trimmedEnd = text.replace(/\s+$/, "").length;
      endCh = Math.max(startCh + 1, trimmedEnd);
    }

    startCh = Math.min(startCh, text.length);
    endCh = Math.min(Math.max(endCh, startCh + 1), Math.max(text.length, startCh + 1));
  } catch (_) { endCh = (endCh == null) ? startCh + 1 : endCh; }
  const range = new vscode.Range(lineIdx, startCh, lineIdx, endCh);
  const sev = e.severity === "warning"
    ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error;
  const d = new vscode.Diagnostic(range, e.message, sev);
  if (e.code) d.code = e.code;
  d.source = "lumen";
  return d;
}

function register(context, lang) {
  const compiler = require("./compiler");
  const col = vscode.languages.createDiagnosticCollection("lumen");
  context.subscriptions.push(col);

  const getCfg = () => vscode.workspace.getConfiguration("lumen").get("path");
  const versions = new Map();

  const run = (doc) => {
    if (!doc || doc.languageId !== "lumen") return;
    if (vscode.workspace.getConfiguration("lumen").get("diagnostics") === false) {
      col.delete(doc.uri); return;
    }
    const key = doc.uri.toString();
    const id = (versions.get(key) || 0) + 1;
    versions.set(key, id);

    const realPath = (doc.uri && doc.uri.fsPath) || null;
    compiler.checkSource(doc.getText(), realPath, getCfg, (res) => {
      if (versions.get(key) !== id) return;
      if (res.unavailable) {
        col.set(doc.uri, check(doc, lang));
        return;
      }
      col.set(doc.uri, (res.errors || []).map((e) => toDiag(doc, e)));
    });
  };

  const timers = new Map();
  const runSoon = (doc) => {
    if (!doc || doc.languageId !== "lumen") return;
    const key = doc.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { timers.delete(key); run(doc); }, 400));
  };

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(run),
    vscode.workspace.onDidChangeTextDocument((e) => runSoon(e.document)),
    vscode.workspace.onDidSaveTextDocument(run),
    vscode.workspace.onDidCloseTextDocument((d) => { versions.delete(d.uri.toString()); col.delete(d.uri); })
  );
  if (vscode.window.activeTextEditor) run(vscode.window.activeTextEditor.document);
  for (const d of vscode.workspace.textDocuments) run(d);
}

module.exports = { register, check, strip };

