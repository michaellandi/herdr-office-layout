import { test } from "node:test";
import assert from "node:assert/strict";
import * as K from "../../../mods/office/src/kiromcp.js";

const HOME = "/Users/you/.config/herdr-app";

test("parseKiroList: ok when a herdr-office entry is listed, missing otherwise", () => {
  assert.equal(K.parseKiroList("global:\n  • herdr-office sh\n  • other-server npx\n", 0), "ok");
  assert.equal(K.parseKiroList("  * herdr-office sh", 0), "ok", "a * bullet");
  assert.equal(K.parseKiroList("- herdr-office", 0), "ok", "a dash bullet and end of line");
  assert.equal(K.parseKiroList("\t•\therdr-office\tsh", 0), "ok");
  assert.equal(K.parseKiroList("• herdr-office-extra sh", 0), "missing", "a longer name is another server");
  assert.equal(K.parseKiroList("• my-herdr-office sh", 0), "missing");
  assert.equal(K.parseKiroList("• herdrXoffice sh", 0), "missing", "the dash is not a wildcard");
  assert.equal(K.parseKiroList("herdr-office sh", 0), "missing", "no bullet: not a list line");
  assert.equal(K.parseKiroList("", 0), "missing");
  assert.equal(K.parseKiroList(null, 0), "missing");
  assert.equal(K.parseKiroList(undefined, undefined), "missing");
});

test("parseKiroList: kiro-cli missing from the shell", () => {
  assert.equal(K.parseKiroList("", 127), "no-kiro");
  assert.equal(K.parseKiroList("zsh: command not found: kiro-cli", 1), "no-kiro");
  assert.equal(K.parseKiroList("sh: kiro-cli: Command not found.", 1), "no-kiro", "case-insensitive");
  assert.equal(K.parseKiroList("bash: not found: kiro-cli", 1), "no-kiro");
  assert.equal(K.parseKiroList("• herdr-office sh", 127), "no-kiro", "the exit code wins");
});

test("kiroStale: a check in flight is not repeated, an old answer or a force is", () => {
  const now = 1_000_000;
  assert.equal(K.kiroStale(null, now), true);
  assert.equal(K.kiroStale({}, now), true, "no time means never asked");
  assert.equal(K.kiroStale({ state: "ok", at: now - 1000 }, now), false);
  assert.equal(K.kiroStale({ state: "ok", at: now - K.KIRO_FRESH_MS }, now), false, "exactly a minute is fresh");
  assert.equal(K.kiroStale({ state: "ok", at: now - K.KIRO_FRESH_MS - 1 }, now), true);
  assert.equal(K.kiroStale({ state: "ok", at: now - 1000 }, now, true), true, "force after Set up or Remove");
  assert.equal(K.kiroStale({ state: "checking", at: now - 5000 }, now), false);
  assert.equal(K.kiroStale({ state: "checking", at: now - 5000 }, now, true), false, "even a force waits for the check running");
  // After 30 seconds a check counts as stuck and is treated like any answer: stale after a minute, or forced.
  assert.equal(K.kiroStale({ state: "checking", at: now - 30000 }, now), false);
  assert.equal(K.kiroStale({ state: "checking", at: now - 30000 }, now, true), true);
  assert.equal(K.kiroStale({ state: "checking", at: now - K.KIRO_FRESH_MS - 1 }, now), true);
});

test("kiroHireWarning: only when it can be true", () => {
  const cat = [{ key: "kiro", installed: true }, { key: "claude", installed: true }];
  const missing = { state: "missing" };
  const text = "Kiro won't get the office tools: not set up.";
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: missing }), text);
  assert.equal(K.kiroHireWarning({ mcpOn: false, catalog: cat, remote: false, status: missing }), null, "switch off");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: true, status: missing }), null, "a remote space");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: "ok" } }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: "checking" } }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: "no-kiro" } }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: "error" } }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: null }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: [{ key: "claude", installed: true }], remote: false, status: missing }), null, "no Kiro to hire");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: [{ key: "kiro", installed: false }], remote: false, status: missing }), null, "Kiro not installed");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: null, remote: false, status: missing }), null);
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: [null, { key: "kiro", installed: true }], remote: false, status: missing }), text, "a null entry is skipped");
});

test("kiroStatusText has words for every state, and cuts a long error note", () => {
  assert.match(K.kiroStatusText({ state: "ok" }), /^Set up/);
  assert.match(K.kiroStatusText({ state: "missing" }), /^Not set up/);
  assert.equal(K.kiroStatusText({ state: "no-kiro" }), "kiro-cli not found");
  assert.equal(K.kiroStatusText({ state: "error", note: "boom" }), "Could not check: boom");
  assert.equal(K.kiroStatusText({ state: "error" }), "Could not check: kiro-cli failed");
  assert.equal(K.kiroStatusText({ state: "error", note: "x".repeat(200) }), `Could not check: ${"x".repeat(60)}`);
  for (const s of [null, undefined, {}, { state: "checking" }, { state: "weird" }]) assert.equal(K.kiroStatusText(s), "Checking…");
});

test("the commands are the exact lines shown to the person", () => {
  assert.equal(K.kiroAddLine(HOME), `kiro-cli mcp add --scope global --name herdr-office --command sh --args ${HOME}/mods/office/office-say --args mcp`);
  assert.equal(K.KIRO_REMOVE_LINE, "kiro-cli mcp remove --scope global --name herdr-office");
  assert.equal(K.KIRO_LIST_LINE, "kiro-cli mcp list", "no scope: `mcp list global` prints nothing in kiro-cli 3.14");
  assert.equal(K.KIRO_DOC, "office.kiroTools");
});

test("kiroAddLine quotes a home that a shell would split or expand", () => {
  assert.match(K.kiroAddLine("/Users/you/My Apps/herdr"), /--args '\/Users\/you\/My Apps\/herdr\/mods\/office\/office-say' --args mcp$/);
  assert.match(K.kiroAddLine("/Users/you/it's"), /--args '\/Users\/you\/it'\\''s\/mods\/office\/office-say'/);
  assert.match(K.kiroAddLine("/Users/you/$HOME;x"), /--args '/);
  assert.doesNotMatch(K.kiroAddLine("/Users/you/a_b-c.d@e"), /'/, "a plain path is not quoted");
});

test("kiroConfirmText shows the exact command and says what it does", () => {
  const add = K.kiroConfirmText("add", HOME);
  assert.equal(add.line, K.kiroAddLine(HOME));
  assert.match(add.title, /^Set up/);
  assert.match(add.what, /adds one entry, herdr-office/);
  assert.match(add.what, /outside Herdr/);
  const rm = K.kiroConfirmText("remove", HOME);
  assert.equal(rm.line, K.KIRO_REMOVE_LINE);
  assert.match(rm.title, /^Remove/);
  assert.match(rm.what, /can still use office-say/);
  assert.equal(K.kiroConfirmText(undefined, HOME).line, add.line, "anything but remove is a set up");
});

test("kiroLineParts splits one option per line and rejoins to the same command", () => {
  const line = K.kiroAddLine(HOME);
  const parts = K.kiroLineParts(line);
  assert.equal(parts.length, 6);
  assert.ok(parts.slice(0, -1).every((p) => p.endsWith(" \\")));
  assert.equal(parts.at(-1).endsWith("\\"), false);
  assert.ok(parts.slice(1).every((p) => p.startsWith("--")));
  assert.equal(parts.join(" ").replace(/ \\ /g, " "), line.replace(/ --/g, " --").replace(/^(.*)$/, "$1"), "a shell sees the same command (continuations removed)");
  assert.deepEqual(K.kiroLineParts("kiro-cli mcp list"), ["kiro-cli mcp list"]);
  assert.deepEqual(K.kiroLineParts(""), [""]);
});

test("KIRO_ALLOW_NOTE tells the person to create an allow rule", () => {
  assert.match(K.KIRO_ALLOW_NOTE, /Create allow rule/);
});

test("on another machine: its own shell, the answer kept per machine, the copy's launcher there", () => {
  assert.equal(K.kiroDoc(null), K.KIRO_DOC);
  assert.equal(K.kiroDoc("studio"), `${K.KIRO_DOC}.studio`);
  const here = K.kiroShellArgs("kiro-cli mcp list", null);
  assert.match(here[1], /cd \/tmp && exec "\$\{SHELL:-\/bin\/zsh\}"/);
  const there = K.kiroShellArgs("kiro-cli mcp list", "studio");
  assert.match(there[1], /^cd && exec "\$\{SHELL:-\/bin\/sh\}"/);
  assert.deepEqual(there.slice(2), ["office-kiro", "kiro-cli mcp list"]);
  const say = "/home/you/.local/share/herdr-office/office-say";
  const add = K.kiroConfirmText("add", HOME, "studio", say);
  assert.equal(add.line, K.kiroAddLineSay(say));
  assert.match(add.title, / on studio$/);
  assert.match(add.what, /there gets the office tools/);
  assert.match(add.what, /copy on studio/);
  const rm = K.kiroConfirmText("remove", HOME, "studio", say);
  assert.equal(rm.line, K.KIRO_REMOVE_LINE);
  assert.match(rm.title, / on studio$/);
  assert.match(rm.what, /Kiro hires there then get no office tools/);
  assert.equal(K.kiroAddLineSay("/a b/office-say").includes("'/a b/office-say'"), true, "a path with a space is quoted");
  const cat = [{ key: "kiro", installed: true, run: ["kiro-cli"] }];
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: "missing" }, machine: "studio" }), "Kiro on studio won't get the office tools: not set up there.");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: true, status: { state: "missing" }, machine: "studio" }), null, "no copy there yet: the Node.js warning instead");
});
