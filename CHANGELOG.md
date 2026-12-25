# Changelog

All notable changes to the Lumen VS Code extension.

## [0.28.0] - Lumen 0.91.0 and Lumenlance v2.1.0

- The status bar shows the version of the compiler that finds the errors in the editor, and its tooltip also the installed `lumen`. When they are different compilers, the extension warns once and says what to do.
- A change of `lumen.toml` checks the open files again.
- Without the language server and without a compiler, names are no longer reported when a module of the file cannot be found, and `static name: type` in an `extern` block counts as a definition.

## [0.27.0] - Lumen 0.90.0 and Lumenlance v2.0.0

- Bundles **Lumenlance v2.0.0** (pinned to `lumenc` 0.90.0 at `22a38a7`): zero-false-positive f-string interpolation indexing, destructuring/comprehension/`catch`/`with`/`case` scoping, generic `impl Trait[T] for Box[T]:` & `impl Enum:`, bare catch-all `case other:`, cross-file `impl` awareness, import aliases, scope-sound cross-file member rename, cursor-range `prepare_rename`, cross-file hover/sig-help/goto-type-def/param inlay hints, import & type completion, trait-stub/prefix-`_`/type-annotation code actions, `type`/`decorator` semantic tokens, `did_save` importer re-checking, `did_close` diagnostic clearing, and live settings toggles.
- **Grammar (`syntaxes/lumen.tmLanguage.json`)**: triple-quoted strings (`"""..."""`, `'''...'''`, plus `f`/`r`/`b`/`u` variants), hex/unicode escapes (`\xNN`, `\u{...}`), richer f-string interpolation with format specifiers, keywords (`pass`, `type`, `async`, `await`, `yield`, `fallible`), `type Name = ...` aliases, operators (`//`, `//=`, `**=`, `..=`, `...`, `=>`, `?`), `@bits`/`@cold`/`@align`/`@extern` decorators, and 100% Lumen 0.90.0 parity (44 modules, 700 functions incl. `core`, `csv`, `toml`, 33 builtins incl. `sorted`/`reversed`/`any`/`all`, 58 methods).
- **Language configuration & snippets**: triple-quote auto-closing pairs, `#[`/`]#` enter rules, and 9 new snippets (`type`, `with`, `defer`, `errdefer`, `listcomp`, `mapcomp`, `forkv`, `asyncfn`, `testeq`).
- **In-process fallback (`src/lang.js`, `src/diagnostics.js`, `src/symbols.js`, `src/compiler.js`, `src/indent.js`)**: full Lumen 0.90.0 parity, triple-quoted string stripping, `lumen check --message-format json` with automatic fallback, multi-name `from ... import` with aliases, `type` aliases, `async fn`, `with ... as`, and `pass` smart dedent.
- **VS Code client & commands (`src/client.js`, `src/extension.js`, `package.json`)**: LSP active on both `file` and `untitled` Lumen docs, live `lumen.lsp.inlayHints.types` / `lumen.lsp.inlayHints.parameters` / `lumen.lsp.semanticDiagnostics` / `lumen.lsp.codeLens` settings, auto-restart on compiler/server path change, `lumen.doc` and `lumen.format` commands, expanded semantic token scopes, and stacked `@test` discovery.

## [0.26.0] - Lumen 0.89.0 and Lumenlance v1.15.0

- **Grammar**: highlights the C width aliases (such as `size_t`) used in `extern` declarations.
- Bundles **Lumenlance v1.15.0**, built against Lumen 0.89.0: project files that replace a builtin module, completion for stdlib modules written in Lumen, and errors of an imported module shown on its import line.

## [0.25.0] - grammar precision and Lumenlance v1.14.0 intelligence

- **Grammar**: parameters, type annotations (builtin vs user types, pointers, fixed arrays, generic arguments), generic parameters and bounds, struct field declarations, `impl Trait for Type`, import module names, `Enum.Variant(...)` patterns, property access, `??` coalescing and `?.` are now scoped. `test/grammar.test.js` asserts 25 cases in `npm test`.
- **Semantic tokens**: declares Lumenlance's `mutable` modifier (underlined, like rust-analyzer) and maps stdlib functions and modules to builtin scopes.
- **Fallback mode (LSP disabled)**: `pub` is a keyword and `pub fn`/`pub struct`/`pub const` are recognized, removing 68 false "not defined" diagnostics on the current examples.
- Bundles **Lumenlance v1.14.0**:
  - Type inference that works while the file does not parse: struct/list/map/str types through call, index and field chains, inferred return types, loop variables, comprehensions.
  - Typed completion (`x: f64`, `fn moved(self, dx) -> Point`), expected-type ranking, `case` completion with unmatched enum variants, members of imported workspace modules.
  - Live semantic errors with exact ranges and quick fixes: unknown field/method/variant/module member (did you mean), wrong argument count, non-exhaustive `match` with "Add missing match arms".
  - Hover with inferred types and struct summaries, richer inlay hints, typed signature help, Go to Type Definition, semantic token modifiers.
  - Features no longer go blank while a line has an unclosed string; imports keep resolving mid-edit.

## [0.21.0] - faster syntaxer, @attr/typed docs, 0-false-positive diagnostics

- Bundles **Lumenlance v1.8.0** (with cached per-version `Doc::index`, 150ms debounced diagnostics, `@` attribute completion/hover, and named-parameter signature help for `mem`, `gc`, `atomic`, `thread`, `parallel`, `sync`, `simd`, `gpu`, `cffi`, `io`, `cpu`).
- **Diagnostics & Performance (`src/diagnostics.js`, `src/symbols.js`, `src/compiler.js`)**:
  - Fixed relative import resolution (`import .sim`, `from .mod import ...`), `b"..."`/`u"..."` prefixes, `@attr` decorator masking, and `cbuf` field type handling (all 61 examples pass with 0 false positives).
  - Memoized `symbols.scan(doc)` per document version and cancelled stale `lumen check` child processes on rapid edits.
- **In-process intelligence, commands & snippets (`src/lang.js`, `src/extension.js`, `snippets/lumen.json`)**:
  - Added `@` trigger completion + hover, rich `MEMBER_DOCS` hover & typed signature help, status bar LSP badge (`· LSP`), auto-restart on compiler switch, build commands (`Build Native AVX2+FMA`, `Build @gpu CUDA`, `Build 64-bit Bare-Metal Kernel`), and 8 systems/compute snippets (`nogc`, `gpu`, `repralign`, `union`, `staticmut`, `parfor`, `kmain`, `efimain`).

## [0.20.0] - @nogc, concurrency, SIMD, GPU compute, and systems v2 support

- Bundles **Lumenlance v1.7.0**, verified against Lumen compiler **v0.80.0**.
- **TextMate grammar & language-data parity (`syntaxes/lumen.tmLanguage.json`, `src/lang.js`, `src/symbols.js`)**:
  - Highlights `@nogc`, `@gpu`, `@fastmath`, `@naked`, `@interrupt`, `@inline`, `@section(...)` decorators, `repr(C, align(N))`, `union`, `static [mut]`, `restrict`, `void`, `b"..."`/`u"..."` literals, and `zeroed()`/`asm()`.
  - Adds completion and highlighting for `gc`, `atomic`, `thread`, `parallel`, `sync`, `simd`, `gpu`, `cffi.callback_free`, extended `mem.*` aligned/virtual/ptr helpers, and expanded `cpu.*` intrinsics (17 modules, 270 module functions).

## [0.19.0] - systems, memory, bitwise, and driver language support

- Bundles **Lumenlance v1.6.0**, verified against Lumen compiler **v0.79.0**.
- **TextMate grammar upgrades (`syntaxes/lumen.tmLanguage.json`)**:
  - Highlights hexadecimal (`0xDEAD_BEEF`), binary (`0b1010_0101`), and octal (`0o755`) integer literals with `_` separators.
  - Highlights bitwise operators (`&`, `|`, `^`, `~`, `<<`, `>>`) and bitwise compound assignments (`&=`, `|=`, `^=`, `<<=`, `>>=`).
  - Highlights `const NAME` declarations, `repr(C)` and `repr(C, packed)` struct attributes, `unsafe` and `volatile` keywords, pointer return types (`-> *T`), fixed-array `;` separators, and compile-time layout intrinsics (`sizeof`, `alignof`, `offsetof`).
  - Highlights all 42 `mem.*` functions, plus freestanding hardware intrinsic modules `io.*` (`in8`..`out32`) and `cpu.*` (`hlt`, `cli`, `sti`, `pause`).
- **New commands & tasks**:
  - `Lumen: Emit LLVM IR` (`lumen.emitLlvm`)
  - `Lumen: Build Windows Kernel Driver (.sys)` (`lumen.buildDriver`) + corresponding VS Code build task.
- **New snippets**: `const`, `unsafe`, `reprc`, `reprpacked`, `externc`, and `driverentry`.
- **In-process fallback parity**: updated `src/lang.js`, `src/symbols.js`, and `src/diagnostics.js` so `const`, `repr(C, packed)`, `volatile` fields, `export unsafe fn`, `sizeof`/`alignof`/`offsetof`, `mem`/`io`/`cpu`, and radix literals work identically even when running without the LSP binary.

## [0.18.0] - modern client + compiler discovery

- Bundles **Lumenlance v1.5.0**, verified against Lumen compiler **v0.79.0**.
- **Compiler discovery works out of the box**: configured `lumen.path`,
  `LUMEN_HOME`, the per-user install at `%LOCALAPPDATA%\Lumen\bin`, a local
  checkout during extension development, then `lumen` on PATH. The status bar
  shows the active compiler version for `.lm` files, and the selected compiler
  is forwarded to Lumenlance as `LUMEN_BIN` so LSP diagnostics use the same
  binary as explicit check/build commands.
- **New commands**: Check File, Emit Assembly, Start REPL, New Project, Initialize
  Project, Select Compiler, Show Compiler Version, Toolchain Doctor, Restart
  Language Server, and Show Language Server Output. Check/emit capture compiler
  output in a dedicated "Lumen" channel.
- **Task provider** for run/build/check of the active file, plus **snippets** for
  functions, structs, enums, impls, matches, loops, try/catch, and imports.
- **Watched files**: the client sends `**/*.lm` changes so cross-file navigation
  refreshes when files change outside the editor.
- **Code lenses**: reference counts on top-level declarations are clickable via
  `lumen.showReferences`.
- Added the global `round` builtin to completion/hover and grammar.
- Corrected the VS Code engine floor to `^1.82.0` (the installed language-client
  version requires it) and added tests for compiler discovery and package data.

## [0.17.0] - smarter enum + method intelligence

- Bundles **Lumenlance v1.4.0** (rebuilt), verified against Lumen compiler **v0.79.0**.
- **Enums are now first-class** in the language server: `enum` declarations and
  their variants get their own semantic-token colors, `Color.Red` resolves to the
  variant (go-to-definition, references, rename, hover), and hover on an enum
  lists its variants. The outline shows enums with their variants nested.
- **Enum highlighting** in the grammar: `Color.Red` paints the type and the
  variant constant distinctly, not as a plain property.
- **New built-in methods** are recognized everywhere (completion, hover,
  highlighting): `map.items()`, and the string methods `capitalize`, `swapcase`,
  `rfind`, `ljust`, `rjust`, `center`, `zfill`, plus string `count`.

## [0.16.0] - compiler v0.79 sync

- Bundles **Lumenlance v1.4.0**, verified against Lumen compiler **v0.79.0**.
- Recognizes the language surface added since the last release: `match` / `case`
  pattern matching, `enum` types, list and pair destructuring (`let a, b = ...`,
  `for k, v in m.items()`), `map.items()`, and the new string methods. Existing
  keywords already covered `match`/`case`/`enum`, so highlighting needed no change.

## [0.15.0] - compiler v0.77 sync

- Bundles **Lumenlance v1.2.0**, verified against Lumen compiler **v0.77.0**.
- The language surface added since the last release - relative imports
  (`.mod` / `..mod`), default function arguments (`fn f(x=2)`), and numeric map
  keys - is fully recognized by completions, hover, go-to-definition, references,
  rename, and outline. No new keywords were introduced, so syntax highlighting
  was already complete.
- README refreshed to describe the current (type-aware) intelligence level.

## [0.14.1]

- Default to the bundled Lumenlance server when `lumen.lsp.serverPath` is unset.

## [0.14.0]

- Better Lumenlance integration.

## [0.13.2]

- Base extension: syntax highlighting, indentation, completions, hover,
  go-to-definition, references, rename, semantic highlighting, inlay type hints,
  compiler-backed diagnostics, and Run/Build commands.
