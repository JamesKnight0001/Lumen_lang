const os = require("os");
const path = require("path");
const fs = require("fs");
const vscode = require("vscode");
const compiler = require("./compiler");

let client = null;
let watcher = null;

// Expand environment variables in a configured path: %VAR% (Windows) and
// ${VAR} / $VAR (POSIX). Unknown vars are left as-is so a miss falls through
// to the bundled build rather than resolving to a bogus path.
function expandEnv(p) {
  if (!p) return p;
  return p
    .replace(/%([^%]+)%/g, (m, name) => process.env[name] || m)
    .replace(/\$\{([^}]+)\}/g, (m, name) => process.env[name] || m)
    .replace(/\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, name) => process.env[name] || m);
}

function serverBinary(ctx, cfg) {
  // Configured path, if set. Expand env vars and use it IF it exists;
  // otherwise check platform per-user install, then bundled/dev builds.
  const override = cfg.get("lsp.serverPath");
  if (override) {
    const resolved = path.normalize(expandEnv(override));
    if (fs.existsSync(resolved)) return resolved;
  }
  const exe = process.platform === "win32" ? "lumenlance.exe" : "lumenlance";

  const candidates = [];
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, "Lumen", "bin", exe));
  } else if (process.platform !== "win32") {
    const xdgData = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
    candidates.push(path.join(xdgData, "lumen", "bin", exe));
    candidates.push(path.join(os.homedir(), ".local", "bin", exe));
  }
  candidates.push(
    path.join(ctx.extensionPath, "server", exe),
    path.join(
      ctx.extensionPath,
      "..",
      "Lumenlance",
      "server",
      "target",
      "release",
      exe
    ),
    path.join(
      ctx.extensionPath,
      "..",
      "Lumenlance",
      "server",
      "target",
      "debug",
      exe
    )
  );
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function lspInitOptions(cfg) {
  return {
    lumen: {
      lsp: {
        inlayHints: {
          types: cfg.get("lsp.inlayHints.types") !== false,
          parameters: cfg.get("lsp.inlayHints.parameters") !== false,
        },
        semanticDiagnostics: cfg.get("lsp.semanticDiagnostics") !== false,
        codeLens: cfg.get("lsp.codeLens") !== false,
        // The status bar shows the compilers, and this extension warns once.
        showsCompiler: true,
      },
    },
  };
}

function sendConfig(cfg) {
  if (!client) return;
  try {
    client.sendNotification("workspace/didChangeConfiguration", {
      settings: lspInitOptions(cfg),
    });
  } catch (_) {}
}

// `onCompiler` gets the compiler of the server and the installed one.
let onCompiler = () => {};

function startClient(ctx, cfg, compilerHandler) {
  if (compilerHandler) onCompiler = compilerHandler;
  const bin = serverBinary(ctx, cfg);
  if (!bin) return null;
  let lc;
  try {
    lc = require("vscode-languageclient/node");
  } catch (_) {
    return null;
  }
  const { LanguageClient, TransportKind } = lc;
  // The server checks code with its own compiler. It compares that one with
  // the compiler that the user selected, which it finds in LUMEN_BIN.
  const compilerPath = compiler.resolveCompiler(() => cfg.get("path")).path;
  const env = { ...process.env, LUMEN_BIN: compilerPath };
  const serverOptions = {
    run: { command: bin, transport: TransportKind.stdio, options: { env } },
    debug: { command: bin, transport: TransportKind.stdio, options: { env } },
  };
  const clientOptions = {
    documentSelector: [
      { scheme: "file", language: "lumen" },
      { scheme: "untitled", language: "lumen" },
    ],
    initializationOptions: lspInitOptions(cfg),
    // Tell the server when imported files or the dependencies of a project
    // change outside the editor, else its errors stay the old ones.
    synchronize: {
      fileEvents: (watcher = vscode.workspace.createFileSystemWatcher("**/{*.lm,lumen.toml}")),
    },
  };
  client = new LanguageClient(
    "lumenlance",
    "Lumenlance",
    serverOptions,
    clientOptions
  );
  client.onNotification("lumen/compiler", (info) => onCompiler(info));
  client.start().catch((err) => {
    try {
      client.outputChannel.appendLine(`[client] server failed to start: ${err}`);
    } catch (_) {}
  });
  // Surface which binary we launched in the "Lumenlance" output channel - the
  // server then logs its own + the compiler's version once it initializes.
  try {
    client.outputChannel.appendLine(`[client] launching server: ${bin}`);
  } catch (_) {}
  return client;
}

function stopClient() {
  if (watcher) {
    watcher.dispose();
    watcher = null;
  }
  if (!client) return Promise.resolve();
  const c = client;
  client = null;
  return c.stop().catch(() => {});
}

async function restartClient(ctx, cfg) {
  await stopClient();
  return startClient(ctx, cfg);
}

function showServerOutput(fallback) {
  if (client && client.outputChannel) {
    client.outputChannel.show(true);
    return;
  }
  if (fallback) fallback.show(true);
}

module.exports = {
  startClient,
  stopClient,
  restartClient,
  sendConfig,
  showServerOutput,
  serverBinary,
};
