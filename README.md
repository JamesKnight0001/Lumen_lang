# Lumen for VS Code (`v0.19.0`)

Official Visual Studio Code extension for the [**Lumen**](https://github.com/JamesKnight0001/Lumen) programming language (`v0.79.0`), bundling the [**Lumenlance v1.6.0**](https://github.com/JamesKnight0001/Lumenlance) Rust language server.

## Features

- **Full Syntax Highlighting (`syntaxes/lumen.tmLanguage.json`)**:
  - Core syntax: functions, closures, structs, `impl` methods, `enum` variants (`Color.Red`), `match`/`case`, `try`/`catch`/`raise`, f-strings (`f"..."`), and block comments (`#[ ... ]#`).
  - Systems & low-level syntax: `const` declarations, hex (`0xDEAD_BEEF`), binary (`0b1010_0101`), and octal (`0o755`) numbers with `_`, bitwise and shift operators (`&`, `|`, `^`, `~`, `<<`, `>>`, `&=`, `|=`, `^=`, `<<=`, `>>=`), `repr(C)` and `repr(C, packed)` attributes, `unsafe:` blocks, `volatile` MMIO fields, pointer types (`*T`, `**T`), fixed-size arrays (`[T; N]`), and layout intrinsics (`sizeof`, `alignof`, `offsetof`).
  - All 10 built-in modules and 167 module functions (`math`, `os`, `rand`, `time`, `json`, `net`, `cffi`, `mem`, `io`, `cpu`).
- **Lumenlance v1.6.0 Language Intelligence**:
  - Compiler-backed live diagnostics (`lumen check`, 0 false positives) + unused local hints.
  - Type-aware member completion (structs, enums, lists, strings, maps, and modules) + project-wide auto-import completions.
  - Hover with function/struct/const/field signatures, `#` doc comments, and compiler-inferred numeric types (`: i64`, `: f64`, `: [i64]`, `: [f64]`).
  - Inlay type hints and call-site parameter-name hints.
  - Cross-file go-to-definition, find references, rename, workspace symbols, clickable import document links, and reference-count code lenses.
- **Commands & Build Tasks**:
  - `Lumen: Run File` (`Ctrl+Shift+R`)
  - `Lumen: Build & Run Native Executable` (`Ctrl+Shift+B`)
  - `Lumen: Build Windows Kernel Driver (.sys)`
  - `Lumen: Check File`
  - `Lumen: Emit Assembly` / `Lumen: Emit LLVM IR`
  - `Lumen: Start REPL`, `Lumen: New Project`, `Lumen: Toolchain Doctor`, `Lumen: Select Compiler`, `Lumen: Restart Language Server`
- **Code Snippets**:
  - `fn`, `main`, `if`, `elif`, `else`, `for`, `while`, `struct`, `enum`, `impl`, `match`, `try`, `import`, `from`, `const`, `unsafe`, `reprc`, `reprpacked`, `externc`, `driverentry`.

## Install

```sh
code --install-extension lumen-lang-0.19.0.vsix --force
```

## Development & Testing

```sh
npm run build-server            # copies ../Lumenlance/server/target/release/lumenlance.exe
npm test                        # runs all 7 grammar, language, symbol, diagnostic, and compiler suites
python scripts/package-vsix.py  # packages lumen-lang-0.19.0.vsix
```
