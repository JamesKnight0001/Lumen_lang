const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const cp = require("child_process");
const os = require("os");
const compiler = require("./compiler");
const {
  startClient,
  stopClient,
  restartClient,
  sendConfig,
  showServerOutput,
  serverBinary,
} = require("./client");
const checker = require("./checker_info");

const termName = "Lumen";
let statusItem;
let outputChannel;
let contextRef;

function getConfig() {
  return vscode.workspace.getConfiguration("lumen");
}

function getPathConfig() {
  return getConfig().get("path");
}

function getTerminal() {
  let term = vscode.window.terminals.find((t) => t.name === termName);
  if (!term) term = vscode.window.createTerminal(termName);
  return term;
}

function quote(p) {
  return /\s/.test(p) ? `"${p}"` : p;
}

function workspaceRoot() {
  const f = vscode.workspace.workspaceFolders;
  return f && f.length ? f[0].uri.fsPath : null;
}

function lumenBin() {
  return compiler.lumenBin(getPathConfig);
}

function output() {
  if (!outputChannel) {
    outputChannel = vscode.window.createOutputChannel("Lumen");
  }
  return outputChannel;
}

function shellKind() {
  const plat = process.platform;
  const osKey = plat === "win32" ? "windows" : plat === "darwin" ? "osx" : "linux";
  const cfg = vscode.workspace.getConfiguration("terminal.integrated");
  const legacy = cfg.get("shell." + osKey) || "";

  let prof = "";
  try {
    const name = cfg.get("defaultProfile." + osKey);
    const profs = cfg.get("profiles." + osKey) || {};
    if (name && profs[name]) {
      const p = profs[name];
      prof = (p.path || (Array.isArray(p.source) ? "" : p.source) || "") + " " + name;
    } else if (name) {
      prof = String(name);
    }
  } catch (_) {}

  const hay = (legacy + " " + prof).toLowerCase();
  if (/pwsh|powershell/.test(hay)) return "powershell";
  if (/cmd(\.exe)?\b/.test(hay)) return "cmd";
  if (/bash|zsh|sh\b|fish|git.?bash|wsl/.test(hay)) return "posix";
  return plat === "win32" ? "powershell" : "posix";
}

function chainAnd(a, b, kind) {
  if (kind === "powershell") return `${a}; if ($?) { ${b} }`;
  return `${a} && ${b}`;
}

function invoke(cmd, kind) {
  return kind === "powershell" ? `& ${cmd}` : cmd;
}

async function activeFile() {
  const ed = vscode.window.activeTextEditor;
  if (!ed || ed.document.languageId !== "lumen") {
    vscode.window.showErrorMessage("Lumen: no .lm file is active.");
    return null;
  }
  await ed.document.save();
  return ed.document.fileName;
}

async function run(mode) {
  const file = await activeFile();
  if (!file) return;

  const kind = shellKind();
  const bin = quote(lumenBin());
  const f = quote(file);
  const term = getTerminal();
  term.show(true);

  if (mode === "build") {
    const exe = process.platform === "win32"
      ? file.replace(/\.lm$/i, ".exe")
      : file.replace(/\.lm$/i, "");
    const q = quote(exe);
    term.sendText(chainAnd(`${bin} build ${f} -o ${q}`, invoke(q, kind), kind));
  } else {
    term.sendText(`${bin} run ${f}`);
  }
}

function runCaptured(args, title, onDone) {
  const bin = compiler.resolveCompiler(getPathConfig);
  const channel = output();
  channel.show(true);
  const rendered = [bin.path, ...args].map((s) => (/\s/.test(s) ? `"${s}"` : s)).join(" ");
  channel.appendLine(`> ${rendered}`);
  cp.execFile(
    bin.path,
    args,
    { cwd: workspaceRoot() || undefined, timeout: 60000, maxBuffer: 32 * 1024 * 1024 },
    (err, stdout, stderr) => {
      if (stdout) channel.append(stdout);
      if (stderr) channel.append(stderr);
      const failed = !!err;
      if (failed) {
        const msg = (stderr || stdout || err.message || "").trim();
        channel.appendLine(`\n[${title}] failed${msg ? `: ${msg.split(/\r?\n/)[0]}` : ""}`);
      } else {
        channel.appendLine(`\n[${title}] ok`);
      }
      if (onDone) onDone({ err, stdout: stdout || "", stderr: stderr || "", bin });
    }
  );
}

async function checkFile() {
  const file = await activeFile();
  if (!file) return;
  runCaptured(["check", file], "check", ({ err }) => {
    if (err) vscode.window.showErrorMessage("Lumen: check failed. See the Lumen output.");
    else vscode.window.showInformationMessage("Lumen: check passed.");
  });
}

async function emitFile() {
  const file = await activeFile();
  if (!file) return;
  runCaptured(["emit", file], "emit", async ({ err, stdout }) => {
    if (err) {
      vscode.window.showErrorMessage("Lumen: emit failed. See the Lumen output.");
      return;
    }
    const doc = await vscode.workspace.openTextDocument({
      content: stdout,
      language: "plaintext",
    });
    await vscode.window.showTextDocument(doc, { preview: false });
  });
}

async function emitLlvmFile() {
  const file = await activeFile();
  if (!file) return;
  runCaptured(["emit", "--backend", "llvm", file], "emit llvm", async ({ err, stdout }) => {
    if (err) {
      vscode.window.showErrorMessage("Lumen: emit LLVM IR failed. See the Lumen output.");
      return;
    }
    const doc = await vscode.workspace.openTextDocument({
      content: stdout,
      language: "plaintext",
    });
    await vscode.window.showTextDocument(doc, { preview: false });
  });
}

async function buildDriverFile() {
  const file = await activeFile();
  if (!file) return;
  const sys = file.replace(/\.lm$/i, ".sys");
  runCaptured(
    ["build", file, "--kind", "freestanding", "--target", "x86_64-pc-windows-msvc", "-o", sys],
    "build driver",
    ({ err }) => {
      if (err) vscode.window.showErrorMessage("Lumen: Windows driver (.sys) build failed. See the Lumen output.");
      else vscode.window.showInformationMessage(`Lumen: built Windows driver ${sys}`);
    }
  );
}

async function buildNativeFast() {
  const file = await activeFile();
  if (!file) return;
  const exe = process.platform === "win32" ? file.replace(/\.lm$/i, ".exe") : file.replace(/\.lm$/i, "");
  runCaptured(
    ["build", file, "--backend", "llvm", "--native", "--fast-math", "-o", exe],
    "build native AVX2",
    ({ err }) => {
      if (err) vscode.window.showErrorMessage("Lumen: native AVX2/fast-math build failed. See the Lumen output.");
      else vscode.window.showInformationMessage(`Lumen: built native AVX2 binary ${exe}`);
    }
  );
}

async function buildGpuFile() {
  const file = await activeFile();
  if (!file) return;
  const exe = process.platform === "win32" ? file.replace(/\.lm$/i, ".exe") : file.replace(/\.lm$/i, "");
  runCaptured(
    ["build", file, "--backend", "llvm", "--gpu-arch", "sm_75", "-o", exe],
    "build @gpu CUDA",
    ({ err }) => {
      if (err) vscode.window.showErrorMessage("Lumen: @gpu CUDA build failed. See the Lumen output.");
      else vscode.window.showInformationMessage(`Lumen: built @gpu executable ${exe}`);
    }
  );
}

async function buildKernel64File() {
  const file = await activeFile();
  if (!file) return;
  const elf = file.replace(/\.lm$/i, ".elf");
  runCaptured(
    ["build", file, "--kind", "freestanding", "--target", "x86_64-unknown-none", "-o", elf],
    "build x86_64 kernel",
    ({ err }) => {
      if (err) vscode.window.showErrorMessage("Lumen: 64-bit ELF kernel build failed. See the Lumen output.");
      else vscode.window.showInformationMessage(`Lumen: built 64-bit ELF kernel ${elf}`);
    }
  );
}

async function scaffoldProject(kind) {
  let name = null;
  if (kind === "new") {
    name = await vscode.window.showInputBox({
      prompt: "New Lumen project name",
      placeHolder: "hello-lumen",
      validateInput: (v) =>
        /^[A-Za-z0-9_.-]+$/.test(v) && v !== "." && v !== ".."
          ? null
          : "Use letters, digits, _, ., or - (not . or ..)",
    });
    if (!name) return;
  } else if (!workspaceRoot()) {
    vscode.window.showErrorMessage("Lumen: open a folder before initializing a project.");
    return;
  }
  const cwd = workspaceRoot() || os.homedir();
  const args = kind === "new" ? ["new", name] : ["init"];
  runCaptured(args, kind === "new" ? "new project" : "init project", async ({ err, stdout }) => {
    if (err) {
      vscode.window.showErrorMessage("Lumen: project scaffold failed. See the Lumen output.");
      return;
    }
    const target = kind === "new" ? path.join(cwd, name) : cwd;
    const pick = await vscode.window.showInformationMessage(
      `Lumen: created ${target}`,
      "Open Folder"
    );
    if (pick === "Open Folder") {
      await vscode.commands.executeCommand("vscode.openFolder", vscode.Uri.file(target), {
        forceNewWindow: true,
      });
    }
  });
}

function startRepl() {
  const term = getTerminal();
  term.show(true);
  term.sendText(`${invoke(quote(lumenBin()), shellKind())} repl`);
}

async function selectCompiler() {
  const candidates = compiler.compilerCandidates(getPathConfig);
  const current = compiler.resolveCompiler(getPathConfig);
  const items = candidates.map((c) => {
    const exists = c.path === "lumen" || fs.existsSync(c.path);
    return {
      label: c.path,
      description: c.source,
      detail: exists ? "available" : "not found",
      picked: c.path === current.path,
      candidate: c,
    };
  });
  const choice = await vscode.window.showQuickPick(items, {
    title: "Lumen: Select Compiler",
    placeHolder: "Choose the lumen executable used for run, build, and diagnostics",
  });
  if (!choice) return;
  const target = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length
    ? vscode.ConfigurationTarget.Workspace
    : vscode.ConfigurationTarget.Global;
  await getConfig().update("path", choice.candidate.path, target);
  compilerVersion = null;
  if (lspActive) await restartClient(contextRef, getConfig());
  refreshStatus();
  vscode.window.showInformationMessage(`Lumen: compiler set to ${choice.candidate.path}`);
}

async function runDoctor() {
  runCaptured(["doctor"], "doctor", ({ err }) => {
    if (err) vscode.window.showWarningMessage("Lumen: doctor found issues. See the Lumen output.");
    else vscode.window.showInformationMessage("Lumen: toolchain looks good.");
  });
}

async function showCompilerVersion() {
  const info = await new Promise((resolve) => compiler.version(getPathConfig, resolve));
  const channel = output();
  channel.show(true);
  if (!info.ok) {
    channel.appendLine(`compiler: ${info.bin}`);
    channel.appendLine(`version check failed: ${info.error}`);
    vscode.window.showErrorMessage("Lumen: compiler not available. See the Lumen output.");
    refreshStatus();
    return;
  }
  channel.appendLine(`compiler: ${info.bin}`);
  channel.appendLine(info.version);
  vscode.window.showInformationMessage(`Lumen: ${info.version}`);
  refreshStatus();
}

async function showInfo() {
  const resolved = compiler.resolveCompiler(getPathConfig);
  const channel = output();
  channel.show(true);
  channel.appendLine("Lumen extension");
  channel.appendLine(`compiler path: ${resolved.path}`);
  channel.appendLine(`compiler source: ${resolved.source}`);
  channel.appendLine(`LSP enabled: ${getConfig().get("lsp.enabled") !== false}`);
  const server = serverBinary(contextRef, getConfig());
  channel.appendLine(`server: ${server || "(bundled binary not found)"}`);
  await new Promise((resolve) => {
    compiler.version(getPathConfig, (info) => {
      channel.appendLine(info.ok ? `compiler version: ${info.version}` : `compiler version: unavailable (${info.error})`);
      resolve();
    });
  });
}

async function restartLanguageServer() {
  const client = await restartClient(contextRef, getConfig());
  if (client) {
    vscode.window.showInformationMessage("Lumen: language server restarted.");
  } else {
    vscode.window.showWarningMessage(
      "Lumen: server binary not found; using in-process providers."
    );
  }
  refreshStatus();
}

async function showReferences(arg) {
  if (!arg || !arg.uri || !Array.isArray(arg.locations)) return;
  let uri;
  try {
    uri = vscode.Uri.parse(arg.uri);
  } catch (_) {
    return;
  }
  const position = new vscode.Position(arg.line || 0, arg.character || 0);
  const locations = arg.locations.map((loc) => {
    const u = typeof loc.uri === "string" ? vscode.Uri.parse(loc.uri) : uri;
    const r = loc.range || {};
    const start = new vscode.Position(r.start?.line || 0, r.start?.character || 0);
    const end = new vscode.Position(r.end?.line || 0, r.end?.character || 0);
    return new vscode.Location(u, new vscode.Range(start, end));
  });
  await vscode.commands.executeCommand("editor.action.showReferences", uri, position, locations);
}

async function runTestCommand(uriStr, testName) {
  let file = null;
  if (typeof uriStr === "string" && uriStr) {
    try {
      file = vscode.Uri.parse(uriStr).fsPath;
    } catch (_) {
      file = null;
    }
  }
  if (!file) file = await activeFile();
  if (!file) return;
  const args = testName ? ["test", file, "--filter", String(testName)] : ["test", file];
  const label = testName ? `test ${testName}` : "test";
  runCaptured(args, label, ({ err }) => {
    if (err) vscode.window.showErrorMessage(`Lumen: ${label} failed. See the Lumen output.`);
    else vscode.window.showInformationMessage(`Lumen: ${label} passed.`);
  });
}

async function showDoc() {
  let sym = "";
  const ed = vscode.window.activeTextEditor;
  if (ed && ed.document.languageId === "lumen") {
    const r = ed.selection.isEmpty
      ? ed.document.getWordRangeAtPosition(ed.selection.active, /[A-Za-z_][A-Za-z0-9_.]*/)
      : ed.selection;
    if (r) sym = ed.document.getText(r).trim();
  }
  if (!sym) {
    sym = await vscode.window.showInputBox({
      prompt: "Lumen library symbol (e.g. json.pretty, math.sqrt)",
      placeHolder: "json.pretty",
    });
  }
  if (!sym) return;
  runCaptured(["doc", sym], `doc ${sym}`, async ({ err, stdout }) => {
    if (err) {
      vscode.window.showWarningMessage(`Lumen: no docs found for '${sym}'.`);
      return;
    }
    const doc = await vscode.workspace.openTextDocument({
      content: stdout,
      language: "markdown",
    });
    await vscode.window.showTextDocument(doc, { preview: true });
  });
}

async function formatActiveFile() {
  await vscode.commands.executeCommand("editor.action.formatDocument");
}

function discoverTestsInText(text) {
  const lines = text.split(/\r?\n/);
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t !== "@test" && !t.startsWith("@test ") && !t.startsWith("@test(")) continue;
    for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
      const next = lines[j].trim();
      const m = next.match(/^(?:(?:pub|export|async|unsafe)\s+)*fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
      if (m) {
        found.push({ name: m[1], line: j });
        break;
      }
      if (!next.startsWith("@") && next !== "") break;
    }
  }
  return found;
}

function registerTestController(context) {
  if (!vscode.tests || typeof vscode.tests.createTestController !== "function") return;
  const ctrl = vscode.tests.createTestController("lumenTests", "Lumen Tests");
  context.subscriptions.push(ctrl);

  const syncDoc = (doc) => {
    if (!doc || doc.languageId !== "lumen") return;
    const fileId = doc.uri.toString();
    const tests = discoverTestsInText(doc.getText());
    if (!tests.length) {
      ctrl.items.delete(fileId);
      return;
    }
    const fileItem = ctrl.createTestItem(fileId, path.basename(doc.fileName), doc.uri);
    fileItem.canResolveChildren = true;
    const children = [];
    for (const t of tests) {
      const id = `${fileId}::${t.name}`;
      const child = ctrl.createTestItem(id, t.name, doc.uri);
      child.range = new vscode.Range(t.line, 0, t.line, 0);
      children.push(child);
    }
    fileItem.children.replace(children);
    ctrl.items.add(fileItem);
  };

  for (const d of vscode.workspace.textDocuments) syncDoc(d);
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(syncDoc),
    vscode.workspace.onDidChangeTextDocument((e) => syncDoc(e.document)),
    vscode.workspace.onDidSaveTextDocument(syncDoc)
  );

  ctrl.createRunProfile("Run", vscode.TestRunProfileKind.Run, async (request, token) => {
    const runSession = ctrl.createTestRun(request);
    const items = [];
    if (request.include && request.include.length) {
      for (const it of request.include) items.push(it);
    } else {
      ctrl.items.forEach((it) => items.push(it));
    }

    const bin = lumenBin();
    for (const item of items) {
      if (token.isCancellationRequested) break;
      const isChild = item.id.includes("::");
      const uri = item.uri || (item.parent && item.parent.uri);
      if (!uri || !uri.fsPath) continue;
      const testFilter = isChild ? item.label : null;
      const markTargets = isChild ? [item] : Array.from(item.children).map(([, c]) => c);
      for (const m of markTargets) runSession.started(m);
      if (!isChild && !markTargets.length) runSession.started(item);

      const args = ["test", uri.fsPath, "--format", "json"];
      if (testFilter) args.push("--filter", testFilter);

      await new Promise((resolve) => {
        cp.execFile(bin, args, { timeout: 60000 }, (err, stdout, stderr) => {
          const targets = markTargets.length ? markTargets : [item];
          let parsed = null;
          try { parsed = JSON.parse(stdout || ""); } catch (_) {}
          const suite = parsed && Array.isArray(parsed.suites) ? parsed.suites[0] : null;
          if (!err && (!suite || suite.ok)) {
            const dur = suite ? suite.duration_ms : undefined;
            for (const t of targets) runSession.passed(t, dur);
          } else {
            const msgText = (suite && suite.error) || (stderr || stdout || (err && err.message) || "Test failed").trim();
            const tmsg = new vscode.TestMessage(msgText);
            for (const t of targets) runSession.failed(t, tmsg, suite ? suite.duration_ms : undefined);
          }
          resolve();
        });
      });
    }
    runSession.end();
  }, true);
}

function registerDebugger(context) {
  if (!vscode.debug || typeof vscode.debug.registerDebugConfigurationProvider !== "function") return;
  context.subscriptions.push(
    vscode.debug.registerDebugConfigurationProvider("lumen", {
      provideDebugConfigurations() {
        return [{
          type: "lumen",
          request: "launch",
          name: "Lumen: Build (-g) & Debug Current File",
          program: "${file}",
          args: [],
        }];
      },
      async resolveDebugConfiguration(folder, config) {
        if (!config.type && !config.request && !config.name) {
          const ed = vscode.window.activeTextEditor;
          if (ed && ed.document.languageId === "lumen") {
            config.type = "lumen";
            config.request = "launch";
            config.name = "Lumen: Build (-g) & Debug Current File";
            config.program = "${file}";
          }
        }
        let program = config.program;
        if (program === "${file}" || !program) {
          program = await activeFile();
        }
        if (!program) {
          vscode.window.showErrorMessage("Lumen Debug: open a .lm file first.");
          return undefined;
        }
        const exe = process.platform === "win32"
          ? program.replace(/\.lm$/i, ".exe")
          : program.replace(/\.lm$/i, "");
        const bin = lumenBin();
        const ch = output();
        ch.show(true);
        ch.appendLine(`> ${bin} build ${program} --backend llvm -g -o ${exe}`);
        try {
          await new Promise((resolve, reject) => {
            cp.execFile(bin, ["build", program, "--backend", "llvm", "-g", "-o", exe], { timeout: 60000 }, (err, stdout, stderr) => {
              if (stdout) ch.append(stdout);
              if (stderr) ch.append(stderr);
              if (err) reject(err); else resolve();
            });
          });
        } catch (err) {
          vscode.window.showErrorMessage(`Lumen Debug: -g build failed: ${err.message}`);
          return undefined;
        }
        const exts = vscode.extensions ? vscode.extensions.all.map((e) => e.id.toLowerCase()) : [];
        let targetType = null;
        if (exts.includes("vadimcn.vscode-lldb")) targetType = "lldb";
        else if (exts.includes("ms-vscode.cpptools")) targetType = process.platform === "win32" ? "cppvsdbg" : "cppdbg";
        if (!targetType) {
          vscode.window.showInformationMessage(`Built debug binary ${exe} (-g). Install CodeLLDB (vadimcn.vscode-lldb) or C/C++ (ms-vscode.cpptools) to step-debug interactively.`);
          return undefined;
        }
        return {
          name: config.name || "Lumen Debug",
          type: targetType,
          request: "launch",
          program: exe,
          args: config.args || [],
          cwd: config.cwd || (folder ? folder.uri.fsPath : path.dirname(program)),
          ...(targetType === "cppdbg" ? { MIMode: process.platform === "darwin" ? "lldb" : "gdb" } : {}),
        };
      },
    })
  );
}

let compilerVersion = null;
let versionPending = false;
let lspActive = false;
// What the language server says about its compiler and the installed one.
let checkerInfo = null;

function showCompilers(info) {
  checkerInfo = info;
  const warning = checker.newWarning(info, contextRef.globalState);
  if (warning) vscode.window.showWarningMessage(warning);
  refreshStatus();
}

async function refreshStatus() {
  if (!statusItem) return;
  const ed = vscode.window.activeTextEditor;
  const isLumen = !!ed && ed.document.languageId === "lumen";
  if (!isLumen) {
    statusItem.hide();
    return;
  }
  statusItem.show();
  const bin = compiler.resolveCompiler(getPathConfig);
  const badge = lspActive ? " · LSP" : "";
  // With the server, the version is that of the compiler that finds the errors.
  const shown = lspActive && checkerInfo ? checker.status(checkerInfo) : null;
  const version = shown ? shown.version : compilerVersion;
  const icon = shown ? shown.icon : "$(flame)";
  statusItem.text = version ? `${icon} Lumen ${version}${badge}` : `${icon} Lumen${badge}`;
  statusItem.tooltip = [
    ...(shown ? shown.lines : [compilerVersion ? `Lumen ${compilerVersion}` : "Lumen compiler", bin.path]),
    `source: ${bin.source}`,
    `language server: ${lspActive ? "Lumenlance active" : "in-process fallback"}`,
    "Click for compiler and language-server info",
  ].join("\n");

  if (!compilerVersion && !versionPending) {
    versionPending = true;
    compiler.version(getPathConfig, (info) => {
      versionPending = false;
      if (info.ok) {
        compilerVersion = info.version.replace(/^Lumen\s+/i, "");
        refreshStatus();
      }
    });
  }
}

function syncStatus() {
  refreshStatus();
}

function registerCommands(context) {
  const reg = (id, fn) => context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg("lumen.run", () => run("run"));
  reg("lumen.build", () => run("build"));
  reg("lumen.check", checkFile);
  reg("lumen.emit", emitFile);
  reg("lumen.emitLlvm", emitLlvmFile);
  reg("lumen.buildDriver", buildDriverFile);
  reg("lumen.buildNative", buildNativeFast);
  reg("lumen.buildGpu", buildGpuFile);
  reg("lumen.buildKernel64", buildKernel64File);
  reg("lumen.repl", startRepl);
  reg("lumen.newProject", () => scaffoldProject("new"));
  reg("lumen.initProject", () => scaffoldProject("init"));
  reg("lumen.selectCompiler", selectCompiler);
  reg("lumen.version", showCompilerVersion);
  reg("lumen.doctor", runDoctor);
  reg("lumen.showInfo", showInfo);
  reg("lumen.restartServer", restartLanguageServer);
  reg("lumen.showOutput", () => showServerOutput(output()));
  reg("lumen.showReferences", showReferences);
  reg("lumen.runTest", runTestCommand);
  reg("lumen.doc", showDoc);
  reg("lumen.format", formatActiveFile);
}

function lumenTasks() {
  const ed = vscode.window.activeTextEditor;
  if (!ed || ed.document.languageId !== "lumen") return [];
  const file = ed.document.fileName;
  const bin = lumenBin();
  const exe = process.platform === "win32"
    ? file.replace(/\.lm$/i, ".exe")
    : file.replace(/\.lm$/i, "");
  const make = (command, args, label) =>
    new vscode.Task(
      { type: "lumen", command, file },
      vscode.TaskScope.Workspace,
      label,
      "lumen",
      new vscode.ProcessExecution(bin, args),
      []
    );
  const runTask = make("run", ["run", file], "Lumen: run current file");
  const buildTask = make(
    "build",
    ["build", file, "-o", exe],
    "Lumen: build current file"
  );
  buildTask.group = vscode.TaskGroup.Build;
  const checkTask = make("check", ["check", file], "Lumen: check current file");
  checkTask.group = vscode.TaskGroup.Test;
  const sys = file.replace(/\.lm$/i, ".sys");
  const driverTask = make(
    "build-driver",
    ["build", file, "--kind", "freestanding", "--target", "x86_64-pc-windows-msvc", "-o", sys],
    "Lumen: build Windows kernel driver (.sys)"
  );
  driverTask.group = vscode.TaskGroup.Build;
  return [runTask, buildTask, driverTask, checkTask];
}

function registerTasks(context) {
  context.subscriptions.push(
    vscode.tasks.registerTaskProvider("lumen", {
      provideTasks: lumenTasks,
      resolveTask(task) {
        return task;
      },
    })
  );
}

function activate(context) {
  contextRef = context;
  compiler.setExtensionPath(context.extensionPath);
  registerCommands(context);
  registerTasks(context);
  registerTestController(context);
  registerDebugger(context);

  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusItem.command = "lumen.showInfo";
  statusItem.text = "$(flame) Lumen";
  statusItem.tooltip = "Lumen compiler and language server";
  context.subscriptions.push(statusItem);

  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(syncStatus));
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("lumen.path") || e.affectsConfiguration("lumen.lsp.serverPath")) {
        compilerVersion = null;
        checkerInfo = null;
        if (lspActive) restartClient(contextRef, getConfig());
        refreshStatus();
      } else if (e.affectsConfiguration("lumen.lsp")) {
        sendConfig(getConfig());
        refreshStatus();
      }
    })
  );
  syncStatus();

  const cfg = getConfig();
  let lspStarted = false;
  if (cfg.get("lsp.enabled") !== false) {
    try {
      lspStarted = !!startClient(context, cfg, showCompilers);
    } catch (_) {
      lspStarted = false;
    }
  }
  lspActive = lspStarted;
  refreshStatus();
  context.subscriptions.push({ dispose: () => { lspActive = false; return stopClient(); } });

  if (lspStarted) {
    require("./indent").register(context);
  } else {
    require("./lang").register(context);
  }
}

function deactivate() {
  return stopClient();
}

module.exports = { activate, deactivate };
