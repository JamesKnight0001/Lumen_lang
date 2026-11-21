import json
import os
import re
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main():
    with open(os.path.join(ROOT, "package.json"), "r", encoding="utf-8") as f:
        pkg = json.load(f)
    ver = pkg["version"]
    out_vsix = os.path.join(ROOT, f"lumen-lang-{ver}.vsix")

    # Find base vsix to preserve bundled runtime node_modules (vscode-languageclient)
    base_vsix = None
    for name in sorted(os.listdir(ROOT), reverse=True):
        if name.endswith(".vsix") and name != f"lumen-lang-{ver}.vsix":
            base_vsix = os.path.join(ROOT, name)
            break
    if not base_vsix:
        raise RuntimeError("No base .vsix found in Lumen_lang")

    replacements = {
        "extension/CHANGELOG.md": os.path.join(ROOT, "CHANGELOG.md"),
        "extension/images/icon.png": os.path.join(ROOT, "images", "icon.png"),
        "extension/language-configuration.json": os.path.join(ROOT, "language-configuration.json"),
        "extension/LICENSE.txt": os.path.join(ROOT, "LICENSE"),
        "extension/package.json": os.path.join(ROOT, "package.json"),
        "extension/README.md": os.path.join(ROOT, "README.md"),
        "extension/server/lumenlance.exe": os.path.join(ROOT, "server", "lumenlance.exe"),
        "extension/snippets/lumen.json": os.path.join(ROOT, "snippets", "lumen.json"),
        "extension/src/client.js": os.path.join(ROOT, "src", "client.js"),
        "extension/src/compiler.js": os.path.join(ROOT, "src", "compiler.js"),
        "extension/src/diagnostics.js": os.path.join(ROOT, "src", "diagnostics.js"),
        "extension/src/extension.js": os.path.join(ROOT, "src", "extension.js"),
        "extension/src/indent.js": os.path.join(ROOT, "src", "indent.js"),
        "extension/src/lang.js": os.path.join(ROOT, "src", "lang.js"),
        "extension/src/symbols.js": os.path.join(ROOT, "src", "symbols.js"),
        "extension/syntaxes/lumen.tmLanguage.json": os.path.join(ROOT, "syntaxes", "lumen.tmLanguage.json"),
    }

    with zipfile.ZipFile(base_vsix, "r") as zin, zipfile.ZipFile(out_vsix, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            if info.filename == "extension.vsixmanifest":
                manifest = zin.read(info.filename).decode("utf-8")
                manifest = re.sub(r'Version="[^"]+"', f'Version="{ver}"', manifest)
                zout.writestr(info, manifest.encode("utf-8"))
            elif info.filename in replacements:
                src_path = replacements[info.filename]
                with open(src_path, "rb") as rf:
                    zout.writestr(info, rf.read())
            else:
                zout.writestr(info, zin.read(info.filename))

    print(f"packaged {out_vsix} ({os.path.getsize(out_vsix)} bytes)")

if __name__ == "__main__":
    main()
