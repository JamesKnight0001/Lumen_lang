const vscode = require("vscode");
const syms = require("./symbols");

const KW = [
  "let", "mut", "const", "fn", "if", "elif", "else", "for", "in", "while",
  "return", "match", "case", "struct", "enum", "trait", "impl", "type", "import", "from", "as",
  "export", "pub", "extern", "repr", "unsafe", "volatile", "union", "static", "restrict", "dynamic", "weak",
  "and", "or", "not", "true", "false", "nil", "pass", "break", "continue", "try", "catch",
  "raise", "defer", "errdefer", "do", "end", "self", "with", "async", "await", "yield", "fallible",
];

const TYPES = [
  "i8", "i16", "i32", "i64", "u8", "u16", "u32", "u64", "f16", "bf16", "f32", "f64",
  "int", "float", "bool", "str", "bytes", "list", "map", "dict", "ptr", "void",
  // C-width aliases for extern declarations.
  "c_char", "c_schar", "c_uchar", "c_short", "c_ushort", "c_int", "c_uint", "c_long", "c_ulong",
  "size_t", "ssize_t", "c_size_t", "c_ssize_t", "isize", "usize",
];

const BUILTINS = {
  print: { sig: "print(*args)", doc: "Print values space-separated, then a newline." },
  len: { sig: "len(x) -> int", doc: "Length of a str, list, or map." },
  str: { sig: "str(x) -> str", doc: "Convert to string." },
  int: { sig: "int(x) -> int", doc: "Convert a number or numeric string to int." },
  float: { sig: "float(x) -> float", doc: "Convert a number or numeric string to float." },
  type: { sig: "type(x) -> str", doc: "Runtime type name." },
  input: { sig: "input(prompt?) -> str", doc: "Read a line from stdin." },
  range: { sig: "range(stop) | range(start, stop[, step])", doc: "Integer range." },
  enumerate: { sig: "enumerate(xs) -> list", doc: "Return list of [index, value] pairs for a list." },
  zip: { sig: "zip(a, b) -> list", doc: "Pair elements of two lists up to the shorter length." },
  sum: { sig: "sum(list) -> number", doc: "Sum a list of numbers." },
  sorted: { sig: "sorted(items, key?) -> list", doc: "A new sorted list of the items, by `key(item)` if given." },
  reversed: { sig: "reversed(items) -> list", doc: "A new list of the items, last one first." },
  any: { sig: "any(items) -> bool", doc: "Whether one of the booleans is true." },
  all: { sig: "all(items) -> bool", doc: "Whether no boolean is false." },
  min: { sig: "min(a, b, ...) | min(list)", doc: "Smallest value." },
  max: { sig: "max(a, b, ...) | max(list)", doc: "Largest value." },
  abs: { sig: "abs(x) -> number", doc: "Absolute value." },
  likely: { sig: "likely(cond) -> bool", doc: "Hint that `cond` is usually true (lowers to `@llvm.expect.i1` in `@nogc`)." },
  unlikely: { sig: "unlikely(cond) -> bool", doc: "Hint that `cond` is rarely true (lowers to `@llvm.expect.i1` in `@nogc`)." },
  ord: { sig: "ord(ch) -> int", doc: "Code point of a 1-char string." },
  chr: { sig: "chr(n) -> str", doc: "1-char string for a code point." },
  is_digit: { sig: "is_digit(s) -> bool", doc: "All chars are digits." },
  is_alpha: { sig: "is_alpha(s) -> bool", doc: "All chars are alphabetic." },
  is_space: { sig: "is_space(s) -> bool", doc: "All chars are whitespace." },
  assert: { sig: "assert(cond, msg?)", doc: "Abort if cond is false." },
  drop: { sig: "drop(x)", doc: "Release a value / resource." },
  round: { sig: "round(x) -> number", doc: "Round to the nearest integer." },
  sizeof: { sig: "sizeof(T) -> int", doc: "Compile-time byte size of a scalar, pointer, fixed array, or repr(C) struct." },
  alignof: { sig: "alignof(T) -> int", doc: "Compile-time byte alignment of a scalar, pointer, fixed array, or repr(C) struct." },
  offsetof: { sig: "offsetof(Struct, field) -> int", doc: "Compile-time byte offset of a field inside a repr(C) struct." },
  zeroed: { sig: "zeroed() -> T", doc: "Zero-initialize a repr(C) struct, union, or fixed array." },
  asm: { sig: "asm(template, ...)", doc: "Emit inline assembly inside @nogc or freestanding functions." },
};

const METHODS = {
  len: "len() -> int",
  upper: "upper() -> str",
  lower: "lower() -> str",
  title: "title() -> str",
  capitalize: "capitalize() -> str  (first char upper, rest lower)",
  swapcase: "swapcase() -> str  (invert the case of each letter)",
  contains: "contains(x) -> bool",
  find: "find(sub) -> int  (-1 if absent)",
  rfind: "rfind(sub) -> int  (last match, -1 if absent)",
  replace: "replace(old, new) -> str",
  starts_with: "starts_with(prefix) -> bool",
  ends_with: "ends_with(suffix) -> bool",
  lstrip: "lstrip() -> str",
  rstrip: "rstrip() -> str",
  trim: "trim() -> str",
  ljust: "ljust(width) -> str  (pad right with spaces)",
  rjust: "rjust(width) -> str  (pad left with spaces)",
  center: "center(width) -> str  (pad both sides)",
  zfill: "zfill(width) -> str  (pad left with zeros)",
  split: "split(sep?) -> list",
  rsplit: "rsplit(sep, limit = -1) -> list",
  splitlines: "splitlines() -> list",
  partition: "partition(sep) -> list",
  rpartition: "rpartition(sep) -> list",
  words: "words() -> list",
  chars: "chars() -> list",
  char_count: "char_count() -> int",
  repeat: "repeat(n) -> str|list",
  join: "join(list) -> str",
  push: "push(x)",
  pop: "pop(key?, default?) -> value",
  insert: "insert(i, x)",
  index: "index(x) -> int",
  count: "count(x) -> int  (list occurrences, or a substring in a string)",
  map: "map(fn) -> list",
  filter: "filter(fn) -> list",
  reduce: "reduce(init, fn) -> value",
  flat_map: "flat_map(fn) -> list",
  any: "any(fn) -> bool",
  all: "all(fn) -> bool",
  sort_by: "sort_by(key_fn)",
  chunk: "chunk(n) -> list",
  group_by: "group_by(key_fn) -> map",
  zip: "zip(other) -> list",
  enumerate: "enumerate() -> list",
  sort: "sort()",
  reverse: "reverse()",
  extend: "extend(list)",
  clear: "clear()",
  copy: "copy() -> list|map",
  has: "has(key) -> bool",
  get: "get(key, default?) -> value",
  setdefault: "setdefault(key, value) -> value",
  update: "update(other)",
  keys: "keys() -> list",
  values: "values() -> list",
  items: "items() -> list  ([key, value] pairs; for k, v in m.items())",
  remove: "remove(x)",
};

const MODULES = {
  math: { sqrt: 1, sin: 1, cos: 1, tan: 1, abs: 1, floor: 1, ceil: 1, pow: 2, log: 1, log10: 1, exp: 1, pi: 0, e: 0, tau: 0, inf: 0, log2: 1, cbrt: 1, asin: 1, acos: 1, atan: 1, atan2: 2, sinh: 1, cosh: 1, tanh: 1, hypot: 2, round: 1, trunc: 1, min: 2, max: 2, sign: 1, deg: 1, rad: 1, isnan: 1, isinf: 1, gcd: 2, lcm: 2, factorial: 1, fmod: 2, copysign: 2, log1p: 1, expm1: 1, isfinite: 1, erf: 1, erfc: 1, tgamma: 1, lgamma: 1, complex: 2, c_add: 2, c_sub: 2, c_mul: 2, c_div: 2, c_abs: 1, mean: 1, median: 1, variance: 1, stdev: 1 },
  os: { read: 1, write: 2, append: 2, exists: 1, is_file: 1, is_dir: 1, remove: 1, rmdir: 1, rename: 2, mkdir: 1, listdir: 1, getenv: 1, setenv: 2, cwd: 0, time: 0, clock: 0, getpid: 0, sep: 0, platform: 0, system: 1, exec: 1, exit: 1, args: 0, user_args: 0, chdir: 1, environ: 0, homedir: 0 },
  rand: { seed: 1, int: 2, float: 0 },
  time: { now: 0, format: 1, sleep: 1 },
  json: { stringify: 1, parse: 1, pretty: 2, parse_result: 1 },
  csv: { parse: 2, parse_records: 2, stringify: 2, stringify_records: 3 },
  toml: { parse: 1, stringify: 1 },
  core: { text: 2, length: 1, equal: 3, is_text: 3, find: 3, copy: 3, fill: 3, parse_int: 3 },
  cffi: { cbuf: 1, len: 1, addr: 1, set_i8: 3, set_i16: 3, set_i32: 3, set_i64: 3, set_ptr: 3, set_f32: 3, set_f64: 3, get_i8: 2, get_i16: 2, get_i32: 2, get_i64: 2, get_ptr: 2, get_f32: 2, get_f64: 2, vcall: 4, peek_i16: 1, peek_i64: 1, poke_i64: 2, peek_i32: 1, poke_i32: 2, str_ptr: 1, guid: 1, callback: 1, callback_f64: 1, callback_free: 1, callback_error: 0, callback_error_clear: 0, callback_stats: 1, last_error: 0, utf16_buf: 1, utf16_read: 1, dlopen: 1, dlsym: 2, dlclose: 1, dlerror: 0, cstr_read: 1, bytes_read: 2, call_raw: 4 },
  net: { listen: 2, accept: 1, connect: 2, udp: 2, send: 2, recv: 2, sendto: 4, recvfrom: 2, close: 1, shutdown: 2, set_timeout: 2, set_blocking: 2, set_opt: 3, poll: 2, resolve: 1, local_port: 1, errno: 0, tcp_listen6: 2, tcp_connect6: 2, udp_bind6: 2, dns_lookup: 1, unix_listen: 1, unix_connect: 1, poll_many: 2, tls_connect: 2, tls_send: 2, tls_recv: 2, tls_close: 1 },
  mem: { alloc: 1, realloc: 2, free: 1, copy: 3, set: 3, cmp: 3, null: 0, fence: 0, read_i8: 1, read_u8: 1, read_i16: 1, read_u16: 1, read_i32: 1, read_u32: 1, read_i64: 1, read_u64: 1, read_f32: 1, read_f64: 1, read_ptr: 1, write_i8: 2, write_u8: 2, write_i16: 2, write_u16: 2, write_i32: 2, write_u32: 2, write_i64: 2, write_u64: 2, write_f32: 2, write_f64: 2, write_ptr: 2, vread_u8: 1, vread_u16: 1, vread_u32: 1, vread_u64: 1, vread_i32: 1, vread_i64: 1, vwrite_u8: 2, vwrite_u16: 2, vwrite_u32: 2, vwrite_u64: 2, vwrite_i32: 2, vwrite_i64: 2, alloc_aligned: 2, free_aligned: 1, virtual_alloc: 2, virtual_free: 2, protect: 3, zero: 2, ptr_add: 2, ptr_sub: 2, mmap_ro: 1, mmap_rw: 2, mmap_size: 1, munmap: 1 },
  arena: { new: 1, alloc: 2, reset: 1, used: 1, free: 1 },
  gc: { pause: 0, resume: 0, collect: 0, live: 0 },
  atomic: { fence: 0, fence_seq_cst: 0, fence_acquire: 0, fence_release: 0, load_u32: 1, store_u32: 2, add_u32: 2, fetch_add_u32: 2, sub_u32: 2, fetch_sub_u32: 2, xchg_u32: 2, cas_u32: 3, load_u64: 1, store_u64: 2, add_u64: 2, fetch_add_u64: 2, sub_u64: 2, fetch_sub_u64: 2, xchg_u64: 2, cas_u64: 3, load_i64: 1, store_i64: 2, fetch_add_i64: 2, fetch_sub_i64: 2, cas_i64: 3 },
  thread: { spawn: 2, join: 1, detach: 1, cpu_count: 0, current_id: 0, yield: 0, sleep_ms: 1 },
  parallel: { num_threads: 0, set_threads: 1, for_range: 4 },
  sync: { mutex_new: 0, mutex_lock: 1, mutex_unlock: 1, mutex_free: 1, spinlock_new: 0, spinlock_lock: 1, spinlock_unlock: 1, spinlock_free: 1, barrier_new: 1, barrier_wait: 1, barrier_free: 1, channel_new: 1, channel_send: 2, channel_recv: 1, channel_try_recv: 1, channel_close: 1, channel_free: 1 },
  simd: { dot_f32: 3, dot_f64: 3, sum_f32: 2, axpy_f32: 4, add_f32: 4, mul_f32: 4, relu_f32: 3, gemm_f32: 6 },
  gpu: { available: 0, device_count: 0, device_name: 1, init: 1, alloc: 1, free: 1, copy_h2d: 3, copy_d2h: 3, memset: 3, arg_clear: 0, arg_buf: 1, arg_i32: 1, arg_i64: 1, arg_f32: 1, arg_f64: 1, launch: 7, sync: 0, stream_create: 0, stream_destroy: 1, stream_sync: 1, set_stream: 1, set_shared_mem: 1, load_ptx: 1, unload_module: 1, set_module: 1, alloc_pinned: 1, free_pinned: 1, copy_h2d_async: 3, copy_d2h_async: 3, set_device: 1, alloc_managed: 1, buf_ptr: 1, copy_d2d_async: 3, event_create: 0, event_record: 1, event_sync: 1, event_elapsed_ms: 2, event_destroy: 1, graph_begin: 0, graph_end: 0, graph_launch: 1, graph_destroy: 1, last_error: 0 },
  tensor: { zeros: 2, ones: 2, full: 3, from_list: 3, to_list: 1, free: 1, rows: 1, cols: 1, numel: 1, data_ptr: 1, get: 3, set: 4, add: 2, sub: 2, mul: 2, scale: 2, matmul: 2, transpose: 1, relu: 1, sigmoid: 1, softmax: 1, sum: 1, mean: 1, dot: 2, argmax: 1, nd_zeros: 2, nd_ones: 2, nd_from_list: 3, nd_shape: 1, nd_ndim: 1, nd_dtype: 1, nd_numel: 1, nd_to_list: 1, nd_free: 1, nd_reshape: 2, nd_transpose: 2, nd_slice: 4, nd_cast: 2, nd_add: 2, nd_sub: 2, nd_mul: 2, nd_div: 2, nd_exp: 1, nd_log: 1, nd_relu: 1, nd_softmax: 1, nd_sum: 1, nd_mean: 1, nd_matmul: 2, nd_set_requires_grad: 2, nd_requires_grad: 1, nd_backward: 1, nd_grad: 1, nd_zero_grad: 1 },
  path: { join: 2, dirname: 1, basename: 1, stem: 1, ext: 1, normalize: 1, is_abs: 1, with_ext: 2, abs: 1 },
  fs: { read_text: 1, write_text: 2, append_text: 2, read_bytes: 1, write_bytes: 2, exists: 1, is_file: 1, is_dir: 1, size: 1, mkdir_all: 1, remove: 1, remove_all: 1, copy: 2, rename: 2, list: 1, walk: 1, temp_dir: 0, glob: 1, symlink: 2, readlink: 1, stat: 1, chmod: 2, mkstemp: 1, flock: 2, try_flock: 2, funlock: 1, sync_dir: 1, embed_text: 1, embed_bytes: 1 },
  bits: { popcount: 1, clz32: 1, ctz32: 1, rotl32: 2, rotr32: 2, bswap32: 1, bit_len: 1, get: 2, set: 2, clear: 2, toggle: 2, f64_to_u64: 1, u64_to_f64: 1, f64_hi32: 1, f64_lo32: 1, f64_from_parts: 2, f32_to_u32: 1, u32_to_f32: 1, f32_to_f16: 1, f16_to_f32: 1, f32_to_bf16: 1, bf16_to_f32: 1 },
  bytes: { from_str: 1, to_str: 1, to_hex: 1, from_hex: 1, b64_encode: 1, b64_decode: 1, b64_decode_bytes: 1, pack_u32_le: 1, pack_u32_be: 1, unpack_u32_le: 2, unpack_u32_be: 2, buf_new: 0, buf_from: 1, buf_push: 2, buf_push_bytes: 2, buf_get: 2, buf_set: 3, buf_len: 1, buf_to_bytes: 1, buf_to_str: 1, buf_clear: 1, buf_free: 1 },
  crypto: { sha256: 1, hmac_sha256: 2, fnv1a: 1, crc32: 1, random_bytes: 1, random_hex: 1, ct_eq: 2, sha512: 1, blake3: 1, hkdf_sha256: 4, pbkdf2_sha256: 4, argon2id: 5, aes_gcm_encrypt: 4, aes_gcm_decrypt: 4, chacha20_poly1305_encrypt: 4, chacha20_poly1305_decrypt: 4, x25519_keypair: 0, x25519_shared: 2, ed25519_keypair: 0, ed25519_sign: 2, ed25519_verify: 3, zeroize: 1 },
  regex: { is_valid: 1, is_match: 2, find: 2, find_all: 2, replace: 3, replace_all: 3, split: 2, compile: 1, compile_flags: 2, free: 1, captures: 2, match_compiled: 2, find_compiled: 2, captures_compiled: 2, replace_compiled: 3 },
  proc: { run: 2, shell: 1, output: 2, which: 1, spawn: 2, write_stdin: 2, close_stdin: 1, read_stdout: 2, read_stderr: 2, try_wait: 1, wait: 1, kill: 1 },
  http: { url_encode: 1, url_decode: 1, get: 1, post: 3, request: 4, request_ex: 5, server_listen: 2, server_accept: 1, server_next: 1, server_respond: 4, server_close: 1 },
  set: { new: 0, from_list: 1, add: 2, has: 2, remove: 2, len: 1, to_list: 1, union: 2, intersect: 2, diff: 2, clear: 1 },
  deque: { new: 0, push_front: 2, push_back: 2, pop_front: 1, pop_back: 1, peek_front: 1, peek_back: 1, len: 1, to_list: 1, clear: 1, free: 1 },
  heap: { new: 0, push: 2, pop: 1, peek: 1, len: 1, to_list: 1, free: 1 },
  bigint: { from_int: 1, to_int: 1, from_hex: 1, to_hex: 1, add: 2, sub: 2, mul: 2, div: 2, mod: 2, pow: 2, cmp: 2, abs: 1, neg: 1 },
  decimal: { add: 2, sub: 2, mul: 2, div: 2, div_scale: 3, round: 2, cmp: 2, abs: 1, neg: 1, to_float: 1 },
  io: { open: 2, read: 2, read_bytes: 2, read_line: 1, read_all: 1, write: 2, print: 1, seek: 3, tell: 1, flush: 1, flush_stdout: 0, sync: 1, close: 1, eprint: 1, eprintln: 1, stdin_read: 1, isatty: 1, signal_trap: 1, signal_poll: 1, in8: 1, in16: 1, in32: 1, out8: 2, out16: 2, out32: 2 },
  encoding: { csv_parse: 1, csv_stringify: 1, b64url_encode: 1, b64url_decode: 1, toml_parse: 1, yaml_parse: 1, xml_parse: 1, msgpack_encode: 1, msgpack_decode: 1, codepoint: 1, from_codepoint: 1 },
  compress: { deflate: 1, inflate: 1, inflate_max: 2, gzip: 1, gunzip: 1, gunzip_max: 2, zlib_compress: 1, zlib_decompress: 1, zlib_decompress_max: 2, tar_pack: 1, tar_unpack: 1, zip_pack: 1, zip_unpack: 1, zip_unpack_max: 2, zstd_available: 0, zstd_compress: 2, zstd_decompress: 1, zstd_decompress_max: 2 },
  datetime: { now_utc: 0, now_ms: 0, monotonic_ns: 0, format: 2, parse: 1, parts: 1, from_parts: 6, tz_offset: 0 },
  log: { set_level: 1, debug: 1, info: 1, warn: 1, error: 1 },
  cli: { parse: 2, args: 0 },
  uuid: { v4: 0, v7: 0, is_valid: 1 },
  url: { parse: 1, build: 1, encode: 1, decode: 1, query_parse: 1, query_build: 1 },
  ws: { connect: 1, accept: 1, send_text: 2, send_binary: 2, recv: 1, close: 1 },
  sqlite: { available: 0, open: 1, exec: 2, exec_params: 3, query: 2, query_params: 3, error: 1, close: 1 },
  cpu: { hlt: 0, cli: 0, sti: 0, pause: 0, rdtsc: 0, rdmsr: 1, wrmsr: 2, read_cr0: 0, read_cr2: 0, read_cr3: 0, read_cr4: 0, write_cr0: 1, write_cr3: 1, write_cr4: 1, invlpg: 1, lgdt: 1, lidt: 1, cpuid: 3 },
};
const ATTRS = {
  test:        { snip: "test",               doc: "Mark function as a runnable unit test executed by `lumen test`." },
  ignore:      { snip: "ignore",             doc: "Skip `@test` by default unless `lumen test --ignored` is passed." },
  should_panic:{ snip: "should_panic",       doc: "Expect `@test` to panic/abort during execution." },
  nogc:      { snip: "nogc",               doc: "Verify zero GC allocations / exceptions and compile unboxed 64-bit LLVM IR." },
  gpu:       { snip: "gpu",                doc: "Compile function to embedded NVIDIA NVPTX64 PTX kernel runnable via `gpu.*`." },
  fastmath:  { snip: "fastmath",           doc: "Enable LLVM fast-math FP contraction/reassociation & AVX2/FMA vectorization." },
  naked:     { snip: "naked",              doc: "Emit function without prologue/epilogue stack frame setup." },
  interrupt: { snip: "interrupt",          doc: "Use bare-metal interrupt handler calling convention in freestanding builds." },
  inline:    { snip: "inline",             doc: "Hint `alwaysinline` for hot `@nogc` or freestanding helpers." },
  section:   { snip: 'section("${1:.text}")', doc: 'Place symbol in custom ELF/PE linker section (e.g. `@section(".init")`).' },
  bits:      { snip: "bits(${1:8})",        doc: "Specify bitfield width inside a `repr(C)` struct." },
  extern:    { snip: "extern",              doc: "Mark a declaration with external C linkage." },
  cold:      { snip: "cold",                doc: "Mark function unlikely to execute on hot paths." },
  align:     { snip: "align(${1:16})",      doc: "Specify minimum alignment in bytes." },
};

const MEMBER_DOCS = {
  "mem.alloc":          { sig: "size: i64 -> ptr",                            doc: "Allocate uninitialized bytes from the C heap." },
  "mem.free":           { sig: "p: ptr",                                      doc: "Free a `mem.alloc` pointer (`0` is a safe no-op)." },
  "mem.alloc_aligned":  { sig: "size: i64, align: i64 -> ptr",                doc: "Allocate power-of-two aligned memory (`_aligned_malloc` / `aligned_alloc`)." },
  "mem.free_aligned":   { sig: "p: ptr",                                      doc: "Free a pointer allocated with `mem.alloc_aligned`." },
  "mem.virtual_alloc":  { sig: "size: i64, prot: i64 -> ptr",                 doc: "Allocate virtual OS pages (`RW=1`, `RX=2`, `RWX=3`, `RO=4`)." },
  "mem.virtual_free":   { sig: "p: ptr, size: i64 -> bool",                   doc: "Release virtual OS pages allocated by `mem.virtual_alloc`." },
  "mem.protect":        { sig: "p: ptr, size: i64, prot: i64 -> bool",        doc: "Change OS memory protection on `[p, p + size)`." },
  "mem.zero":           { sig: "dst: ptr, n: i64",                            doc: "Zero `n` bytes starting at `dst`." },
  "mem.ptr_add":        { sig: "p: ptr, offset: i64 -> ptr",                  doc: "Advance raw pointer `p` by `offset` bytes." },
  "mem.ptr_sub":        { sig: "a: ptr, b: ptr -> i64",                       doc: "Signed byte distance `a - b`." },
  "gc.pause":           { sig: "->",                                          doc: "Suppress automatic GC collections during real-time frames." },
  "gc.resume":          { sig: "->",                                          doc: "Resume automatic GC collections." },
  "gc.collect":         { sig: "->",                                          doc: "Trigger an immediate stop-the-world major GC." },
  "gc.live":            { sig: "-> i64",                                      doc: "Return live GC object count." },
  "atomic.add_u64":     { sig: "p: ptr, delta: u64 -> u64",                   doc: "Atomic fetch-add returning previous `u64` value." },
  "atomic.cas_u64":     { sig: "p: ptr, expected: u64, desired: u64 -> bool", doc: "Atomic compare-and-swap on 64-bit word." },
  "thread.spawn":       { sig: "entry: fn | ptr, arg: Any -> i64",            doc: "Spawn OS thread (with TLS GC state) running `entry(arg)`." },
  "thread.join":        { sig: "handle: i64 -> Any",                          doc: "Join thread `handle` and return its result." },
  "parallel.for_range": { sig: "lo: i64, hi: i64, worker: ptr, ctx: ptr",     doc: "Fork-join `[lo, hi)` across the persistent worker pool." },
  "sync.channel_new":   { sig: "capacity: i64 -> i64",                        doc: "Create bounded blocking MPMC channel." },
  "sync.channel_send":  { sig: "ch: i64, value: Any -> bool",                 doc: "Send value into bounded channel." },
  "sync.channel_recv":  { sig: "ch: i64 -> Any",                              doc: "Receive value (`nil` when closed & drained)." },
  "simd.dot_f32":       { sig: "a: *f32, b: *f32, n: i64 -> f64",             doc: "AVX2+FMA `f32` dot product." },
  "simd.gemm_f32":      { sig: "m: i64, n: i64, k: i64, a: *f32, b: *f32, c: *f32", doc: "Multi-core cache-blocked AVX2+FMA SGEMM `C = A * B`." },
  "gpu.init":           { sig: "ordinal: i64 -> bool",                        doc: "Initialize CUDA context and load embedded `@gpu` PTX module." },
  "gpu.alloc":          { sig: "bytes: i64 -> i64",                           doc: "Allocate GPU VRAM buffer handle." },
  "gpu.copy_h2d":       { sig: "dst_handle: i64, src_ptr: ptr, bytes: i64 -> bool", doc: "Copy bytes from host pointer to GPU buffer." },
  "gpu.copy_d2h":       { sig: "dst_ptr: ptr, src_handle: i64, bytes: i64 -> bool", doc: "Copy bytes from GPU buffer to host pointer." },
  "gpu.launch":         { sig: "kernel: str, gx: i64, gy: i64, gz: i64, bx: i64, by: i64, bz: i64 -> bool", doc: "Launch `@gpu` PTX kernel on CUDA device." },
  "gpu.sync":           { sig: "-> bool",                                     doc: "Synchronize CUDA context until kernels finish." },
  "cffi.callback_free": { sig: "cb_ptr: ptr -> bool",                         doc: "Free a CFFI callback trampoline slot back to the 256-slot pool." },
  "cpu.rdtsc":          { sig: "-> u64",                                      doc: "Read x86 64-bit timestamp counter (`RDTSC`)." },
  "cpu.rdmsr":          { sig: "msr: u32 -> u64",                             doc: "Read 64-bit x86 MSR (`RDMSR`)." },
  "cpu.wrmsr":          { sig: "msr: u32, val: u64",                          doc: "Write 64-bit x86 MSR (`WRMSR`)." },
  "cpu.cpuid":          { sig: "leaf: u32, subleaf: u32, out_i32_4: ptr",     doc: "Execute `CPUID` and write `[eax, ebx, ecx, edx]`." },
};

const MODS = Object.keys(MODULES);

const SNIPS = [
  ["fn",     "fn ${1:name}(${2:args}):\n\t$0",             "function"],
  ["if",     "if ${1:cond}:\n\t$0",                        "if"],
  ["elif",   "elif ${1:cond}:\n\t$0",                      "elif"],
  ["else",   "else:\n\t$0",                                "else"],
  ["for",    "for ${1:item} in ${2:iter}:\n\t$0",          "for"],
  ["while",  "while ${1:cond}:\n\t$0",                      "while"],
  ["struct", "struct ${1:Name}:\n\t$0",                    "struct"],
  ["repr",   "repr(C)\nstruct ${1:Name}:\n\t${2:field}: ${3:i64}\n\t$0", "repr(C) struct"],
  ["const",  "const ${1:NAME} = ${0:0}",                   "const"],
  ["unsafe", "unsafe:\n\t$0",                              "unsafe"],
  ["enum",   "enum ${1:Name}:\n\t$0",                      "enum"],
  ["trait",  "trait ${1:Name}:\n\t$0",                     "trait"],
  ["impl",   "impl ${1:Name}:\n\t$0",                       "impl"],
  ["match",  "match ${1:expr}:\n\tcase ${2:pat}:\n\t\t$0",  "match"],
  ["try",    "try:\n\t${1}\ncatch ${2:err}:\n\t$0",         "try/catch"],
  ["import", "import ${1:module}",                          "import"],
];

const C = vscode.CompletionItemKind;

function kwItem(s) {
  const it = new vscode.CompletionItem(s, C.Keyword);
  it.detail = "keyword";
  return it;
}
function typeItem(s) {
  const it = new vscode.CompletionItem(s, C.TypeParameter);
  it.detail = "type";
  return it;
}
function fnItem(name) {
  const b = BUILTINS[name];
  const it = new vscode.CompletionItem(name, C.Function);
  it.detail = b.sig;
  it.documentation = new vscode.MarkdownString(b.doc);
  it.insertText = new vscode.SnippetString(`${name}($0)`);
  return it;
}
function snipItem([trig, body, label]) {
  const it = new vscode.CompletionItem(trig, C.Snippet);
  it.detail = label;
  it.insertText = new vscode.SnippetString(body);
  it.sortText = "0" + trig;
  return it;
}
function modItem(name) {
  const it = new vscode.CompletionItem(name, C.Module);
  it.detail = "module";
  it.documentation = new vscode.MarkdownString(
    `Members: ${Object.keys(MODULES[name]).join(", ")}`
  );
  return it;
}
function memItem(mod, name) {
  const ar = MODULES[mod][name];
  const md = MEMBER_DOCS[`${mod}.${name}`];
  const it = new vscode.CompletionItem(name, ar === 0 ? C.Constant : C.Function);
  if (md) {
    it.detail = ar === 0 ? `${mod}.${name} ${md.sig}` : `${mod}.${name}(${md.sig})`;
    it.documentation = new vscode.MarkdownString(md.doc);
  } else {
    it.detail = ar === 0 ? `${mod}.${name}` : `${mod}.${name}(${"_, ".repeat(ar).replace(/, $/, "")})`;
  }
  if (ar > 0) it.insertText = new vscode.SnippetString(`${name}($0)`);
  return it;
}
function attrItem(name) {
  const a = ATTRS[name];
  const it = new vscode.CompletionItem(`@${name}`, C.Keyword);
  it.filterText = name;
  it.detail = "@attribute";
  it.documentation = new vscode.MarkdownString(a.doc);
  it.insertText = new vscode.SnippetString(a.snip);
  return it;
}
function methItem(name) {
  const it = new vscode.CompletionItem(name, C.Method);
  it.detail = METHODS[name];
  it.insertText = new vscode.SnippetString(`${name}($0)`);
  return it;
}

function ctxAt(doc, pos) {
  const line = doc.lineAt(pos.line).text.slice(0, pos.character);
  if (/@[A-Za-z_]*$/.test(line)) return { kind: "attr" };
  const m = line.match(/\b([a-z]+)\.([A-Za-z_][A-Za-z0-9_]*)?$/);
  if (m && MODS.includes(m[1])) return { kind: "member", mod: m[1] };
  if (/\.[A-Za-z_]*$/.test(line)) return { kind: "method" };
  return { kind: "top" };
}

const completion = {
  provideCompletionItems(doc, pos) {
    const c = ctxAt(doc, pos);
    if (c.kind === "attr") return Object.keys(ATTRS).map(attrItem);
    if (c.kind === "member") return Object.keys(MODULES[c.mod]).map((n) => memItem(c.mod, n));
    if (c.kind === "method") return Object.keys(METHODS).map(methItem);

    const items = [];
    for (const k of KW) items.push(kwItem(k));
    for (const t of TYPES) items.push(typeItem(t));
    for (const b of Object.keys(BUILTINS)) items.push(fnItem(b));
    for (const m of MODS) items.push(modItem(m));
    for (const s of SNIPS) items.push(snipItem(s));
    return items;
  },
};

const hover = {
  provideHover(doc, pos) {
    const range = doc.getWordRangeAtPosition(pos, /[A-Za-z_][A-Za-z0-9_]*/);
    if (!range) return;
    const word = doc.getText(range);
    const before = doc.lineAt(pos.line).text.slice(0, range.start.character);

    if (/@$/.test(before) && ATTRS[word]) {
      const md = new vscode.MarkdownString();
      md.appendCodeblock(`@${word}`, "lumen");
      md.appendMarkdown("\n\n" + ATTRS[word].doc);
      return new vscode.Hover(md, range);
    }

    const mm = before.match(/\b([a-z]+)\.$/);
    if (mm && MODULES[mm[1]] && MODULES[mm[1]][word] !== undefined) {
      const ar = MODULES[mm[1]][word];
      const info = MEMBER_DOCS[`${mm[1]}.${word}`];
      const md = new vscode.MarkdownString();
      if (info) {
        md.appendCodeblock(ar === 0 ? `${mm[1]}.${word} ${info.sig}` : `${mm[1]}.${word}(${info.sig})`, "lumen");
        md.appendMarkdown("\n\n" + info.doc);
      } else {
        md.appendCodeblock(ar === 0 ? `${mm[1]}.${word}` : `${mm[1]}.${word}(...)  // arity ${ar}`, "lumen");
      }
      return new vscode.Hover(md, range);
    }
    if (/\.$/.test(before) && METHODS[word]) {
      const md = new vscode.MarkdownString();
      md.appendCodeblock(METHODS[word], "lumen");
      return new vscode.Hover(md, range);
    }
    if (MODULES[word]) {
      return new vscode.Hover(
        `**${word}** module - members: ${Object.keys(MODULES[word]).join(", ")}`, range);
    }
    if (BUILTINS[word]) {
      const md = new vscode.MarkdownString();
      md.appendCodeblock(BUILTINS[word].sig, "lumen");
      md.appendMarkdown("\n\n" + BUILTINS[word].doc);
      return new vscode.Hover(md, range);
    }
    if (KW.includes(word)) return new vscode.Hover(`**${word}** - keyword`, range);
    if (TYPES.includes(word)) return new vscode.Hover(`**${word}** - type`, range);
    return syms.userHover(doc, pos);
  },
};

const sigHelp = {
  provideSignatureHelp(doc, pos) {
    const line = doc.lineAt(pos.line).text.slice(0, pos.character);

    let depth = 0, open = -1;
    for (let i = line.length - 1; i >= 0; i--) {
      const ch = line[i];
      if (ch === ")") depth++;
      else if (ch === "(") { if (depth === 0) { open = i; break; } depth--; }
    }
    if (open < 0) return;
    const head = line.slice(0, open);
    const id = head.match(/([A-Za-z_][A-Za-z0-9_]*)\s*$/);
    if (!id) return;
    const name = id[1];
    const mm = head.match(/\b([a-z]+)\.([A-Za-z_][A-Za-z0-9_]*)\s*$/);

    let label, doc2;
    if (mm && MODULES[mm[1]] && MODULES[mm[1]][mm[2]] !== undefined) {
      const ar = MODULES[mm[1]][mm[2]];
      const info = MEMBER_DOCS[`${mm[1]}.${mm[2]}`];
      if (info) {
        const [pPart, rPart] = info.sig.split("->").map((s) => s.trim());
        label = rPart ? `${mm[1]}.${mm[2]}(${pPart}) -> ${rPart}` : `${mm[1]}.${mm[2]}(${pPart})`;
        doc2 = info.doc;
      } else {
        const ps = Array.from({ length: ar }, (_, i) => `arg${i + 1}`);
        label = `${mm[1]}.${mm[2]}(${ps.join(", ")})`;
      }
    } else if (BUILTINS[name]) {
      label = BUILTINS[name].sig;
      doc2 = BUILTINS[name].doc;
    } else {
      return;
    }

    const sig = new vscode.SignatureInformation(label, doc2 ? new vscode.MarkdownString(doc2) : undefined);
    const inside = label.slice(label.indexOf("(") + 1, label.lastIndexOf(")"));
    sig.parameters = inside.split(",").map((p) => new vscode.ParameterInformation(p.trim()));
    const active = (line.slice(open + 1).match(/,/g) || []).length;
    const help = new vscode.SignatureHelp();
    help.signatures = [sig];
    help.activeSignature = 0;
    help.activeParameter = Math.min(active, Math.max(0, sig.parameters.length - 1));
    return help;
  },
};

function register(context) {
  const sel = { language: "lumen" };
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(sel, completion, ".", "@", "("),
    vscode.languages.registerHoverProvider(sel, hover),
    vscode.languages.registerSignatureHelpProvider(sel, sigHelp, "(", ",")
  );
  syms.register(context);
  require("./diagnostics").register(context, module.exports);
  require("./indent").register(context);
}

module.exports = { register, KW, TYPES, BUILTINS, METHODS, MODULES };

