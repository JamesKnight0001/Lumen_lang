const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

// Set by activate() so discovery can find a local compiler checkout during
// extension development without hard-coding a user's directory layout.
let extensionPath = null;

function setExtensionPath(p) {
  extensionPath = p || null;
}

// Expand environment variables in a configured path: %VAR% (Windows) and
// ${VAR} / $VAR (POSIX). Unknown vars are left as-is so a miss is visible in
// the compiler picker instead of silently resolving to a bogus path.
function expandEnv(p) {
  if (!p) return p;
  return p
    .replace(/%([^%]+)%/g, (m, name) => process.env[name] || m)
    .replace(/\$\{([^}]+)\}/g, (m, name) => process.env[name] || m)
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, name) => process.env[name] || m);
}

function exeName() {
  return process.platform === "win32" ? "lumen.exe" : "lumen";
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (_) {
    return false;
  }
}

function addCandidate(out, seen, p, source) {
  if (!p) return;
  const expanded = expandEnv(String(p));
  const normalized = expanded === "lumen" ? "lumen" : path.normalize(expanded);
  const key = process.platform === "win32" ? normalized.toLowerCase() : normalized;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({ path: normalized, source });
}

// Ordered list of compiler locations. The configured path wins, then the
// per-user install, then a development checkout next to this extension, then
// PATH. Each entry keeps its source so the picker can explain the choice.
function compilerCandidates(getConfig) {
  const out = [];
  const seen = new Set();
  const configured = typeof getConfig === "function" ? getConfig() : null;
  if (configured && configured !== "lumen") {
    addCandidate(out, seen, configured, "lumen.path");
  }

  if (process.env.LUMEN_HOME) {
    addCandidate(out, seen, path.join(process.env.LUMEN_HOME, "bin", exeName()), "LUMEN_HOME");
    addCandidate(out, seen, path.join(process.env.LUMEN_HOME, exeName()), "LUMEN_HOME");
  }

  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    addCandidate(
      out,
      seen,
      path.join(process.env.LOCALAPPDATA, "Lumen", "bin", "lumen.exe"),
      "per-user install"
    );
  } else if (process.platform !== "win32") {
    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
    addCandidate(out, seen, path.join(xdgData, "lumen", "bin", "lumen"), "per-user install");
    addCandidate(out, seen, path.join(os.homedir(), ".local", "bin", "lumen"), "per-user install");
    addCandidate(out, seen, "/usr/local/bin/lumen", "system install");
  }

  if (extensionPath) {
    const root = path.join(extensionPath, "..", "Lumen", "compiler", "target");
    addCandidate(out, seen, path.join(root, "release", exeName()), "local checkout");
    addCandidate(out, seen, path.join(root, "debug", exeName()), "local checkout (debug)");
    addCandidate(
      out,
      seen,
      path.join(extensionPath, "compiler", exeName()),
      "bundled compiler"
    );
  }

  addCandidate(out, seen, "lumen", "PATH");
  return out;
}

function resolveCompiler(getConfig) {
  const list = compilerCandidates(getConfig);
  for (const c of list) {
    if (c.path === "lumen" || isFile(c.path)) return c;
  }
  return { path: "lumen", source: "PATH" };
}

function lumenBin(getConfig) {
  return resolveCompiler(getConfig).path;
}

function version(getConfig, cb) {
  const bin = lumenBin(getConfig);
  cp.execFile(bin, ["version"], { timeout: 10000 }, (err, stdout, stderr) => {
    if (err) return cb({ ok: false, bin, error: (stderr || err.message || "").trim() });
    cb({ ok: true, bin, version: (stdout || "").trim() });
  });
}

function parseJsonErrors(text, checked) {
  const out = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith("{")) continue;
    let obj;
    try { obj = JSON.parse(line); } catch (_) { continue; }
    if (!obj || typeof obj.message !== "string") continue;
    const ln = typeof obj.line === "number" ? obj.line : 1;
    const col = typeof obj.column === "number" ? Math.max(0, obj.column - 1) : 0;
    const endCol = typeof obj.end_column === "number" ? Math.max(col + 1, obj.end_column - 1) : undefined;
    const file = typeof obj.file === "string" && obj.file && obj.file.split(/[\\/]/).pop() !== checked ? obj.file : undefined;
    let message = obj.message;
    const marker = `line ${ln}: `;
    const pos = message.indexOf(marker);
    if (pos === 0 || (pos > 0 && file && message.slice(0, pos).trim() === file)) {
      message = message.slice(pos + marker.length);
    }
    out.push({
      line: ln,
      col,
      endCol,
      message: file ? `${file}:${ln}: ${message}` : message,
      code: typeof obj.code === "string" ? obj.code : undefined,
      severity: "error",
    });
  }
  return out;
}

function parseErrors(text) {
  const lines = text.split(/\r?\n/);
  const out = [];
  const headerRe = /^(?:(?:lex|parse|import|type|runtime)\s+error|compile(?:\s*\([^)]*\))?\s+error|error)(?:\[(E\d+)\])?:\s*(.*)$/;

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const hm = ln.match(headerRe);
    if (!hm) continue;

    let code = hm[1] || undefined;
    let rest = hm[2].trim();
    let line = null, col = 0, endCol = undefined, message = rest;

    const lm = rest.match(/^line\s+(\d+):\s*(.*)$/);
    if (lm) {
      line = parseInt(lm[1], 10);
      message = lm[2].trim();
    }

    for (let j = i + 1; j < Math.min(i + 4, lines.length); j++) {
      const arrow = lines[j].match(/^\s*-->\s+(.+?):(\d+)(?::(\d+))?\s*$/);
      if (arrow && !arrow[1].startsWith("line ")) {
        line = parseInt(arrow[2], 10);
        if (arrow[3]) col = Math.max(0, parseInt(arrow[3], 10) - 1);
      }
      const src = lines[j].match(/^\s*(\d+)\s*\|(.*)$/);
      const car = (lines[j + 1] || "").match(/^\s*\|(\s*)(\^+)/);
      if (src) {
        if (line == null) line = parseInt(src[1], 10);
        if (car) {
          col = Math.max(0, car[1].length - 1);
          endCol = col + car[2].length;
        }
        break;
      }
    }

    if (line == null) line = 1;
    out.push({ line, col, endCol, message, code, severity: "error" });
  }
  return out;
}

const activeChecks = new Map();

function check(file, getConfig, cb) {
  const bin = lumenBin(getConfig);
  const checked = path.basename(file);
  return cp.execFile(bin, ["check", file, "--message-format", "json"], { timeout: 10000 }, (err, stdout, stderr) => {
    if (err && err.code === "ENOENT") return cb({ unavailable: true });
    const text = (stderr || "") + "\n" + (stdout || "");
    const jsonErrs = parseJsonErrors(text, checked);
    if (!err || jsonErrs.length) {
      return cb({ ok: !err, errors: jsonErrs, stderr: text });
    }
    // Fallback for older compilers without --message-format json.
    return cp.execFile(bin, ["check", file], { timeout: 10000 }, (err2, out2, serr2) => {
      if (err2 && err2.code === "ENOENT") return cb({ unavailable: true });
      const text2 = (serr2 || "") + (out2 || "");
      cb({ ok: !err2, errors: parseErrors(text2), stderr: text2 });
    });
  });
}

function checkSource(content, realPath, getConfig, cb) {
  const key = realPath || "__untitled__";
  const prev = activeChecks.get(key);
  if (prev) {
    activeChecks.delete(key);
    try { prev.proc.kill(); } catch (_) {}
    try { fs.unlinkSync(prev.tmp); } catch (_) {}
  }

  let tmp;
  try {
    const dir = realPath ? path.dirname(realPath) : os.tmpdir();
    tmp = path.join(dir, `.lumen-check-${process.pid}-${Date.now()}.lm`);
    fs.writeFileSync(tmp, content);
  } catch (e) {
    return cb({ unavailable: true });
  }
  let settled = false;
  const proc = check(tmp, getConfig, (res) => {
    if (settled) return;
    settled = true;
    const cur = activeChecks.get(key);
    if (cur && cur.tmp === tmp) activeChecks.delete(key);
    try { fs.unlinkSync(tmp); } catch (_) {}
    cb(res);
  });
  activeChecks.set(key, { proc, tmp });
}

module.exports = {
  setExtensionPath,
  expandEnv,
  compilerCandidates,
  resolveCompiler,
  lumenBin,
  version,
  parseErrors,
  parseJsonErrors,
  check,
  checkSource,
};
