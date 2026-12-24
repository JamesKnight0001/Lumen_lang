# Lumen for VS Code (`v0.27.0`)

Official Visual Studio Code extension for the [**Lumen**](https://github.com/JamesKnight0001/Lumen) programming language (`v0.90.0`), bundling the **Lumenlance v2.0.0** Rust language server.

## Features

- **Full Syntax Highlighting (`syntaxes/lumen.tmLanguage.json`)**:
  - Core syntax: functions, closures, `async`/`await`/`yield`, `type` aliases, structs, `impl Trait for Type`, `enum` variants (`Color.Red`), `match`/`case`, `try`/`catch`/`raise`, `with`, `pass`, triple-quoted strings (`"""..."""`, `'''...'''` with `f`/`r`/`b`/`u` prefixes), hex/unicode escapes (`\xNN`, `\u{...}`), rich f-string interpolation with format specs, and block comments (`#[ ... ]#`).
  - Systems & low-level syntax: `const`/`static [mut]` declarations, hex/binary/octal numbers with `_`, `b"..."`/`u"..."`, `@nogc`/`@gpu`/`@fastmath`/`@naked`/`@interrupt`/`@inline`/`@section`/`@bits`/`@cold`/`@align`/`@extern` decorators, `union`, `restrict`, `void`, `repr(C)` / `repr(C, packed)` / `repr(C, align(N))`, `unsafe:` blocks, `volatile` MMIO fields, pointer types (`*T`, `**T`), C width aliases (`c_char`..`c_ssize_t`, `size_t`, `ssize_t`, `isize`, `usize`), fixed-size arrays (`[T; N]`), and `sizeof`/`alignof`/`offsetof`/`zeroed`/`asm`.
  - Complete Lumen 0.90.0 parity: **44 built-in & embedded stdlib modules (700 functions, incl. `core`, `csv`, `toml`)**, **33 builtins (incl. `sorted`, `reversed`, `any`, `all`)**, and **58 methods**.
- **Lumenlance v2.0.0 Language Intelligence**:
  - Zero-false-positive live diagnostics (`lumen check --message-format json` + automatic fallback), semantic checks (unknown members/variants/module members, arity, match exhaustiveness incl. bare catch-all arms, cross-file `impl` awareness), and unused-local hints (f-string interpolations indexed, `_`-prefixed names skipped).
  - Deep type inference working even on unparseable buffers: ranges (`0..10`), `as T` casts, `|>` pipelines, multi-clause comprehensions, `type` aliases, import aliases, and chained calls/indexes.
  - Cross-file hover (with multi-line `#` doc comments), signature help (with named-argument highlighting), go-to-definition (`alias.member` and `import` jumps), go-to-type-definition, scope-sound cross-file member rename, cursor-range `prepare_rename`, and parameter inlay hints.
  - Import (`import ` / `from <mod> import `), type-context, enum payload variant, and project auto-import completion.
  - Code actions: quick-fix typo replacements, "Add missing match arms", "Prefix with `_`", "Add explicit type annotation", and "Implement missing trait methods".
  - `did_save` re-checks importers, `did_close` clears diagnostics, LSP runs on both `file` and `untitled` documents, and live toggles (`lumen.lsp.inlayHints.types`, `lumen.lsp.inlayHints.parameters`, `lumen.lsp.semanticDiagnostics`, `lumen.lsp.codeLens`).
- **Commands & Build Tasks**:
  - `Lumen: Run File` (`F5`), `Lumen: Build & Run Native Executable` (`Ctrl+F5`)
  - `Lumen: Build Native AVX2+FMA Executable`, `Lumen: Build @gpu CUDA Executable (sm_75)`
  - `Lumen: Build Windows Kernel Driver (.sys)`, `Lumen: Build 64-bit Bare-Metal Kernel (.elf)`
  - `Lumen: Check File`, `Lumen: Show Library Documentation`, `Lumen: Format Document`, `Lumen: Run Tests`
  - `Lumen: Emit Assembly`, `Lumen: Emit LLVM IR`, `Lumen: Start REPL`, `Lumen: New Project`, `Lumen: Toolchain Doctor`, `Lumen: Select Compiler`, `Lumen: Restart Language Server`

## Install

```sh
code --install-extension lumen-lang-0.27.0.vsix --force
```

## Development & Testing

```sh
npm run build-server   # copies ../Lumenlance/server/target/release/lumenlance.exe
npm test               # runs all 8 grammar, language, symbol, diagnostic, compiler, discovery, and indent suites
npx vsce package       # packages lumen-lang-0.27.0.vsix
```
