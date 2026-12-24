const { status, newWarning } = require("../src/checker_info");

let fails = 0;
function ok(c, m) { if (c) console.log("  ok   " + m); else { console.log("  FAIL " + m); fails++; } }

const checks = { version: "0.90.0", build: "0123456789abcdef" };
const same = { checks, installed: { ...checks, path: "/bin/lumen" }, warning: null };
const older = { checks, installed: { version: "0.90.0", build: null, path: "/bin/lumen" }, warning: "0.90.0 is another build" };
const none = { checks, installed: null, warning: null };

const text = (info) => status(info).lines.join("\n");
ok(status(same).version === "0.90.0", "the version is the one that checks the code");
ok(text(same).includes("Lumen 0.90.0 (build 01234567)"), "the tooltip names the build");
ok(!text(same).includes("different"), "no warning for the same compiler");
ok(status(older).icon === "$(warning)" && status(same).icon === "$(flame)", "another compiler shows in the status bar");
ok(text(older).includes("lumen update"), "the tooltip says what to do");
ok(text(none).includes("no `lumen` found"), "a missing compiler is named");

const kept = new Map();
const state = { get: (k) => kept.get(k), update: (k, v) => kept.set(k, v) };
ok(newWarning(older, state) === older.warning, "the first difference warns");
ok(newWarning(older, state) === null, "the same difference warns once");
ok(newWarning({ ...older, warning: "0.91.0 is newer" }, state) !== null, "another difference warns again");
ok(newWarning(same, state) === null, "the same compiler never warns");

// The client must tell the server that it shows the warning itself, else the
// user gets two.
const client = require("fs").readFileSync(require("path").join(__dirname, "../src/client.js"), "utf8");
ok(/showsCompiler:\s*true/.test(client) && client.includes('"lumen/compiler"'), "the client handles the notification");

console.log(fails ? `\n${fails} FAILED` : "\nall checker info tests passed");
process.exit(fails ? 1 : 0);
