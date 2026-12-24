// Which compiler checks the code in the editor, and whether the installed
// `lumen` is another one. The language server reports both once it is ready
// (`lumen/compiler`). This module has no `vscode` in it, so tests can use it.

const WARNED = "lumen.warnedAboutCompiler";

function name(compiler) {
  if (!compiler) return "not found";
  return compiler.build ? `${compiler.version} (build ${compiler.build.slice(0, 8)})` : compiler.version;
}

// The version and the tooltip lines for the status bar.
function status(info) {
  const installed = info.installed;
  const lines = [
    `Errors in the editor come from Lumen ${name(info.checks)}`,
    `Installed: ${installed ? `Lumen ${name(installed)}, ${installed.path}` : "no `lumen` found"}`,
  ];
  if (info.warning) lines.push("They are different compilers. Run `lumen update` and update the extension.");
  return { version: info.checks.version, icon: info.warning ? "$(warning)" : "$(flame)", lines };
}

// The warning, if the user has not seen it for these two compilers. `state` is
// the global state of the extension.
function newWarning(info, state) {
  if (!info.warning || state.get(WARNED) === info.warning) return null;
  state.update(WARNED, info.warning);
  return info.warning;
}

module.exports = { status, newWarning };
