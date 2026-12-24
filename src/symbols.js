const vscode = require("vscode");

const ID = "[A-Za-z_][A-Za-z0-9_]*";
const RE = {
  fn:     new RegExp(`^(\\s*)(?:(?:export|pub|async|unsafe|fallible)\\s+)*fn\\s+(${ID})(?:\\s*\\[([^\\]]*)\\])?\\s*\\(([^)]*)\\)`),
  typ:    new RegExp(`^(\\s*)(?:(?:export|pub)\\s+)?(?:repr\\s*\\([^)]*\\)\\s+)?(struct|union|enum|trait)\\s+(${ID})(?:\\s*\\[([^\\]]*)\\])?`),
  alias:  new RegExp(`^(\\s*)(?:(?:export|pub)\\s+)?type\\s+(${ID})(?:\\s*\\[([^\\]]*)\\])?\\s*=`),
  impl:   new RegExp(`^(\\s*)impl(?:\\s*\\[([^\\]]*)\\])?\\s+(?:${ID}(?:\\[[^\\]]*\\])?\\s+for\\s+)?(${ID})`),
  const:  new RegExp(`^(\\s*)(?:(?:export|pub)\\s+)?(?:const|static(?:\\s+mut)?)\\s+(${ID})(?:\\s*:[^=]+)?\\s*(?:=|$)`),
  let:    new RegExp(`^(\\s*)(let\\s+mut|let|mut)\\s+(${ID})(?:\\s*:[^=]+)?\\s*=`),
  letDes: new RegExp(`^(\\s*)(let\\s+mut|let|mut)\\s+(${ID}(?:\\s*,\\s*${ID})+)\\s*=`),
  field:  new RegExp(`^(\\s*)(?:volatile\\s+)?(${ID})\\s*:\\s*([^#]+?)\\s*(?:#.*)?$`),
  variant:new RegExp(`^(\\s*)(${ID})\\s*(\\([^)]*\\))?\\s*(#.*)?$`),
  import: new RegExp(`^\\s*import\\s+(\\.*${ID}(?:\\.${ID})*)(?:\\s+as\\s+(${ID}))?`),
  fromImp:new RegExp(`^\\s*from\\s+(\\.*${ID}(?:\\.${ID})*)\\s+import\\s+([^#]+)`),
};

const FORALL = {
  forIn:  new RegExp(`\\bfor\\s+(${ID}(?:\\s*,\\s*${ID})*)\\s+in\\b`, "g"),
  catch:  new RegExp(`\\bcatch\\s+(${ID})`, "g"),
  withAs: new RegExp(`\\bwith\\b[^:#\\n]+\\bas\\s+(${ID})`, "g"),
  lambda: new RegExp(`\\bfn\\s*\\(([^)]*)\\)`, "g"),
};

const K = vscode.SymbolKind;

function indent(s) {
  const m = s.match(/^\s*/)[0];
  return m.replace(/\t/g, "    ").length;
}

function docAbove(lines, line) {
  const out = [];
  for (let i = line - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (t.startsWith("#") && !t.startsWith("#[")) out.unshift(t.replace(/^#+\s?/, ""));
    else break;
  }
  return out.join(" ").trim();
}

const scanCache = new Map();

function scan(doc) {
  const ver = doc.version;
  const key = ver != null && doc.uri ? `${doc.uri.toString()}@${ver}` : null;
  if (key && scanCache.has(key)) return scanCache.get(key);

  const text = doc.getText();
  const lines = text.split(/\r?\n/);
  const symbols = [];

  const stack = [];
  let inBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inBlock) { if (line.includes("]#")) inBlock = false; continue; }
    const bo = line.indexOf("#[");
    if (bo !== -1 && line.indexOf("]#", bo) === -1) { inBlock = true; continue; }
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const ind = indent(line);

    while (stack.length && ind <= stack[stack.length - 1].indent) stack.pop();
    const top = stack.length ? stack[stack.length - 1] : null;
    const parent = top ? top.name : null;

    let m;
    if ((m = RE.typ.exec(line))) {
      const name = m[3];
      const kind = m[2] === "trait" ? K.Interface : m[2] === "enum" ? K.Enum : K.Struct;
      push(name, kind, m[2], i, m[1].length, parent);
      if (m[4]) {
        for (const tp of params(m[4])) push(tp, K.TypeParameter || K.Variable, `type param ${tp}`, i, m[1].length, name, true);
      }
      stack.push({ name, indent: ind, isEnum: m[2] === "enum" });
    } else if ((m = RE.impl.exec(line))) {
      if (m[2]) {
        for (const tp of params(m[2])) push(tp, K.TypeParameter || K.Variable, `type param ${tp}`, i, m[1].length, m[3], true);
      }
      stack.push({ name: m[3], indent: ind });
    } else if ((m = RE.fn.exec(line))) {
      const name = m[2];
      const tparamStr = m[3] || "";
      const pstr = m[4] || "";
      const detail = `fn ${name}(${pstr.trim()})`;
      push(name, parent ? K.Method : K.Function, detail, i, m[1].length, parent);
      if (tparamStr) {
        for (const tp of params(tparamStr)) push(tp, K.TypeParameter || K.Variable, `type param ${tp}`, i, m[1].length, name, true);
      }
      for (const p of params(pstr)) {
        const col = line.indexOf(p, line.indexOf("("));
        push(p, K.Variable, `param of ${name}`, i, col < 0 ? m[1].length : col, name, true);
      }
      stack.push({ name, indent: ind });
    } else if ((m = RE.alias.exec(line))) {
      push(m[2], K.Class || K.Struct, line.split("#")[0].trim(), i, m[1].length, parent);
    } else if ((m = RE.const.exec(line))) {
      push(m[2], K.Constant || K.Variable, line.split("#")[0].trim(), i, m[1].length, parent);
    } else if ((m = RE.letDes.exec(line))) {
      // destructuring: let a, b, c = ... binds each name
      for (const nm of m[3].split(",").map((x) => x.trim())) {
        if (nm && nm !== "_") push(nm, K.Variable, `${m[2]} ${nm}`, i, m[1].length, parent);
      }
    } else if ((m = RE.let.exec(line))) {
      push(m[3], K.Variable, `${m[2]} ${m[3]}`, i, m[1].length, parent);
    } else if (top && top.isEnum && (m = RE.variant.exec(line))) {

      push(m[2], K.EnumMember, `${parent}.${m[2]}`, i, m[1].length, parent);
    } else if ((m = RE.field.exec(line)) && parent) {
      push(m[2], K.Field, `${m[2]}: ${m[3]}`, i, m[1].length, parent);
    } else if ((m = RE.import.exec(line))) {

      const last = m[1].split(".").pop();
      const alias = m[2] || last;
      push(alias, K.Module, alias === m[1] ? `import ${m[1]}` : `import ${m[1]} as ${alias}`, i, line.indexOf(alias), null);
    } else if ((m = RE.fromImp.exec(line))) {
      for (const part of m[2].split(",")) {
        const pm = part.trim().match(new RegExp(`^(${ID})(?:\\s+as\\s+(${ID}))?$`));
        if (!pm) continue;
        const alias = pm[2] || pm[1];
        push(alias, K.Module, `from ${m[1]} import ${pm[1]}${pm[2] ? ` as ${pm[2]}` : ""}`, i, line.lastIndexOf(alias), null);
      }
    }

    function push(name, kind, detail, ln, col, par, local) {
      symbols.push({
        name, kind, detail, line: ln, col, parent: par,
        local: !!local, summary: docAbove(lines, ln),
      });
    }

    let g;
    FORALL.forIn.lastIndex = 0;
    while ((g = FORALL.forIn.exec(line))) {
      for (const nm of g[1].split(",").map((x) => x.trim())) {
        if (nm && nm !== "_") push(nm, K.Variable, `loop var ${nm}`, i, g.index, parent, true);
      }
    }
    FORALL.catch.lastIndex = 0;
    while ((g = FORALL.catch.exec(line))) push(g[1], K.Variable, `caught ${g[1]}`, i, g.index, parent, true);
    FORALL.withAs.lastIndex = 0;
    while ((g = FORALL.withAs.exec(line))) push(g[1], K.Variable, `with ${g[1]}`, i, g.index, parent, true);
    FORALL.lambda.lastIndex = 0;
    while ((g = FORALL.lambda.exec(line))) {
      for (const p of params(g[1])) push(p, K.Variable, `lambda param ${p}`, i, g.index, parent, true);
    }
  }
  if (key) {
    if (scanCache.size >= 32) scanCache.delete(scanCache.keys().next().value);
    scanCache.set(key, symbols);
  }
  return symbols;
}

function params(s) {
  return s
    .split(",")
    .map((p) => p.trim().split(":")[0].split("=")[0].trim())
    .filter((p) => p && p !== "self");
}

function pos(doc, s) {
  return new vscode.Location(doc.uri, new vscode.Position(s.line, s.col));
}

function resolve(syms, word, line) {
  const hits = syms.filter((s) => s.name === word);
  if (!hits.length) return null;
  const locals = hits.filter((s) => s.local);
  if (locals.length) {

    const above = locals.filter((s) => s.line <= line).sort((a, b) => b.line - a.line);
    if (above.length) return above[0];
  }

  const above = hits.filter((s) => s.line <= line).sort((a, b) => b.line - a.line);
  return above[0] || hits[0];
}

function kindWord(k) {
  if (k === K.Method) return "method";
  if (k === K.Function) return "function";
  if (k === K.Struct) return "struct";
  if (k === K.Enum) return "enum";
  if (k === K.Interface) return "trait";
  if (k === K.Field) return "field";
  if (k === K.Module) return "module";
  if (K.Constant && k === K.Constant) return "constant";
  return "variable";
}

const definition = {
  provideDefinition(doc, p) {
    const r = doc.getWordRangeAtPosition(p, /[A-Za-z_][A-Za-z0-9_]*/);
    if (!r) return;
    const s = resolve(scan(doc), doc.getText(r), p.line);
    return s ? pos(doc, s) : null;
  },
};

function userHover(doc, p) {
  const r = doc.getWordRangeAtPosition(p, /[A-Za-z_][A-Za-z0-9_]*/);
  if (!r) return null;
  const s = resolve(scan(doc), doc.getText(r), p.line);
  if (!s) return null;
  const md = new vscode.MarkdownString();
  md.appendCodeblock(s.detail, "lumen");
  let ctx = kindWord(s.kind);
  if (s.parent) ctx += ` of ${s.parent}`;
  md.appendMarkdown(`\n\n${ctx}`);
  if (s.summary) md.appendMarkdown(`\n\n${s.summary}`);
  return new vscode.Hover(md, r);
}

const symbolsOutline = {
  provideDocumentSymbols(doc) {
    const syms = scan(doc).filter((s) => !s.local && s.kind !== K.Module);

    return syms.map((s) => {
      const range = new vscode.Range(s.line, s.col, s.line, s.col + s.name.length);
      const info = new vscode.SymbolInformation(s.name, s.kind, s.parent || "", new vscode.Location(doc.uri, range));
      return info;
    });
  },
};

function register(context) {
  const sel = { language: "lumen" };
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider(sel, definition),
    vscode.languages.registerDocumentSymbolProvider(sel, symbolsOutline)
  );
}

module.exports = { register, scan, resolve, userHover };

