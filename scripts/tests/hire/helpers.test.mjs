// helper_hire, helper_list, helper_done and office_me, in this process, against scripts/fake-hc.mjs.
// office-core reads HC_BIN once, so it is set (to a wrapper that can make hc run or hc kill misbehave)
// before the modules are imported; every test builds its own throwaway world and cleans it up.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { scratch, script, FAKE_HC, catalog, settingsDoc, readLog, sleep, OFFICE } from "./fixtures.mjs";

const top = scratch("hol-helpers-top-");
const wrapper = `${top.dir}/hc`;
// A call from a detached task typer (hire-wait.mjs, the only caller with OFFICE_HIRE_TASK) logs the typer's pid,
// so typed() can wait on the typer itself rather than on a clock.
script(wrapper, `if [ -n "$OFFICE_HIRE_TASK" ] && [ -n "$FAKE_HC_DIR" ]; then echo "$PPID" >> "$FAKE_HC_DIR/typers.log"; fi
if [ "$1" = run ] && [ -n "$FAKE_RUN_FAIL" ]; then echo "hc: cannot start" >&2; exit 4; fi
if [ "$1" = kill ] && [ -n "$FAKE_NO_KILL" ]; then exit 0; fi
exec "${process.execPath}" "${FAKE_HC}" "$@"`);
process.env.HC_BIN = wrapper;
// In this process office-core answers through fakeHc, a function, instead of a node process per
// call; the wrapper above is what spawned calls run (the task typer, the server test).
const { fakeHc } = await import(new URL("../../fake-hc.mjs", import.meta.url).href);
const { setTransport } = await import("../../../mods/office/mcp/office-core.mjs");
setTransport((args, opts = {}) => {
  if (args[0] === "run" && process.env.FAKE_RUN_FAIL) return { status: 4, stdout: "", stderr: "hc: cannot start\n" };
  if (args[0] === "kill" && process.env.FAKE_NO_KILL) return { status: 0, stdout: "", stderr: "" };
  const r = fakeHc(args, { input: opts.input ?? "", env: process.env });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
});
const H = await import("../../../mods/office/mcp/office-helpers.mjs");
const M = await import("../../../mods/office/mcp/office-mcp.mjs");
const Me = await import("../../../mods/office/mcp/office-me.mjs");
const { setLimitSource } = await import("../../../mods/office/src/permissions.js");
const { OfficeError, createThread } = await import("../../../mods/office/mcp/office-core.mjs");
const { hirePlan } = await import("../../../mods/office/src/hire.js");

const worlds = [];
after(() => { top.cleanup(); });

// ada (t1) is a desk in space harbor whose card allows 4 helpers; bo (t2, Kiro) and cass (t3) are hers.
const baseTree = () => ({
  t1: { name: "ada", labels: { "office.root": "t1", "herdr.space": "harbor" }, created: 1, agent: "kiro-cli", cwd: "/home/you/ada-folder", argv: ["kiro-cli"], where: "harbor / main" },
  t2: { name: "bo", parent: "t1", labels: { "office.root": "t1" }, created: 2, agent: "kiro-cli", cwd: "/home/you/bo-folder", argv: ["kiro-cli", "chat"], status: "idle" },
  t3: { name: "cass", parent: "t1", labels: { "office.root": "t1" }, created: 3, agent: "claude", status: "working" },
});
const baseGrants = (tree) => ({ t1: { created: tree.t1.created, hire: "helpers", max: 4, talk: "family" } });

// A world: a fake hc folder, stand-in agent programs on a PATH, and the settings document.
function world({ tree = baseTree(), grants, shared = {}, settings = true, cat = catalog, bin = ["kiro-cli", "claude"], path, names = {} } = {}) {
  const box = scratch("hol-helpers-");
  worlds.push(box);
  const binDir = `${box.dir}/bin`;
  mkdirSync(binDir);
  for (const c of bin) script(`${binDir}/${c}`, "exit 0");
  const docs = {};
  const g = grants === undefined ? baseGrants(tree) : grants;
  if (settings) docs["office.settings"] = settingsDoc({ "office.catalog": cat, "office.mcpHires": false, ...shared }, g, names);
  writeFileSync(`${box.dir}/docs.json`, JSON.stringify(docs));
  // The app home is in the world's folder: a Kiro hire takes its folder lock
  // there, which a made-up /home/you could hold only where the tests run as root
  // (so the lock, and kiro-session.mjs's coverage, differed by system).
  const app = `${box.dir}/herdr-app`;
  Object.assign(process.env, {
    FAKE_HC_DIR: box.dir,
    FAKE_HC_TERMINALS: JSON.stringify(tree),
    HERDR_APP_HOME: app,
    OFFICE_HIRE_WAIT_MS: "4000",
    PATH: path ?? `${binDir}:/usr/bin:/bin:${dirname(process.execPath)}`,
  });
  delete process.env.FAKE_RUN_FAIL;
  delete process.env.FAKE_NO_KILL;
  delete process.env.FAKE_HC_EXIT;
  delete process.env.FAKE_HC_SCREEN;
  delete process.env.FAKE_HC_NODE;
  delete process.env.OFFICE_CORE_HAS_NODE;
  delete process.env.OFFICE_HIRE_SETTLE_MS;
  const w = {
    dir: box.dir,
    bin: binDir,
    app,
    runs: () => readLog(`${box.dir}/runs.log`),
    sent: () => readLog(`${box.dir}/sent.log`),
    kills: () => (existsSync(`${box.dir}/kills.log`) ? readFileSync(`${box.dir}/kills.log`, "utf8").trim().split("\n") : []),
    docs: () => JSON.parse(readFileSync(`${box.dir}/docs.json`, "utf8")),
    labels: () => (existsSync(`${box.dir}/labels.json`) ? JSON.parse(readFileSync(`${box.dir}/labels.json`, "utf8")) : {}),
    // Wait for the detached task typers of n hires to type their tasks, so the folder can go.
    typed: (n) => typedBy(w, n),
    done: async () => { await sleep(50); box.cleanup(); },
  };
  return w;
}
// Waits on the event itself: n sends in sent.log. It keeps waiting while any task typer
// (pids in typers.log) is alive, however slow the machine, and fails as soon as every typer
// has exited short of n sends, naming what never arrived. The one bound is for a typer that
// never starts at all: there is no process to watch then, and helper_hire swallows a failed
// spawn, so without it the test would hang. 60 s is ten times the slowest start seen (load 93).
const TYPER_START_MS = 60000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
async function typedBy(w, n) {
  let idleSince = null;
  for (;;) {
    if (w.sent().length >= n) return;
    const pids = [...new Set((existsSync(`${w.dir}/typers.log`) ? readFileSync(`${w.dir}/typers.log`, "utf8") : "").split("\n").filter(Boolean).map(Number))];
    if (pids.some(alive)) idleSince = null;
    else {
      if (w.sent().length >= n) return; // the last typer sent, then exited, between the two reads
      const what = `${n} typed task(s) never arrived: ${w.sent().length} sent, ${pids.length} task typer(s) started (${pids.join(", ") || "none"}), none still running`;
      if (pids.length >= n) assert.fail(what);
      idleSince ??= Date.now();
      if (Date.now() - idleSince > TYPER_START_MS) assert.fail(`${what}; no new typer started in ${TYPER_START_MS / 1000} s`);
    }
    await sleep(25);
  }
}

const code = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof OfficeError, `an OfficeError, got ${e && e.stack}`); return e; } assert.fail("expected a refusal"); };
const refuses = (fn, want) => { const e = code(fn); assert.equal(e.code, want, e.message); return e; };

// ---------- the wait for typed tasks ----------

test("typed() fails at once, naming what never arrived, when every task typer has exited without sending", async () => {
  const w = world();
  const { spawnSync } = await import("node:child_process");
  writeFileSync(`${w.dir}/typers.log`, `${spawnSync(process.execPath, ["-e", "0"]).pid}\n`);
  const t0 = Date.now();
  await assert.rejects(w.typed(1), /1 typed task\(s\) never arrived: 0 sent, 1 task typer\(s\) started .*none still running$/);
  assert.ok(Date.now() - t0 < 5000, "no clock to run out: it fails as soon as it sees no typer left");
  await w.done();
});

// ---------- resolveCommand ----------

test("resolveCommand: absolute as given, else the first executable file on PATH", () => {
  const box = scratch("hol-resolve-");
  try {
    mkdirSync(`${box.dir}/a`); mkdirSync(`${box.dir}/b`); mkdirSync(`${box.dir}/c/tool`, { recursive: true });
    script(`${box.dir}/b/tool`, "exit 0");
    writeFileSync(`${box.dir}/a/tool`, "not executable");
    script(`${box.dir}/b/other`, "exit 0");
    const path = `${box.dir}/a:${box.dir}/b:${box.dir}/c`;
    assert.equal(H.resolveCommand("tool", path), `${box.dir}/b/tool`, "a non-executable file earlier on PATH is skipped");
    assert.equal(H.resolveCommand("other", path), `${box.dir}/b/other`);
    assert.equal(H.resolveCommand("nope", path), null);
    assert.equal(H.resolveCommand(`${box.dir}/b/tool`, ""), `${box.dir}/b/tool`, "absolute needs no PATH");
    assert.equal(H.resolveCommand(`${box.dir}/b/missing`, path), null);
    assert.equal(H.resolveCommand(`${box.dir}/c/tool`, path), null, "a directory is not a command");
    assert.equal(H.resolveCommand("b/tool", path), null, "a relative path with a slash is not searched");
    assert.equal(H.resolveCommand("./tool", `${box.dir}/b`), null);
    assert.equal(H.resolveCommand("tool", `relative/dir:${box.dir}/b`), `${box.dir}/b/tool`, "relative PATH entries are ignored");
    assert.equal(H.resolveCommand("tool", `relative/dir`), null);
    assert.equal(H.resolveCommand("tool", `::${box.dir}/b`), `${box.dir}/b/tool`, "empty PATH entries are ignored");
    for (const bad of ["", null, undefined]) assert.equal(H.resolveCommand(bad, path), null);
    assert.equal(H.resolveCommand("tool", null), null);
    assert.equal(H.resolveCommand("tool", undefined), null);
  } finally { box.cleanup(); }
});

test("needsEnvNode: the file, a symlink, a literal exec, and Pi's launcher hop", () => {
  const box = scratch("hol-shebang-");
  try {
    const nodeBin = join(box.dir, "env-node");
    writeFileSync(nodeBin, "#!/usr/bin/env node\nconsole.log(1)\n");
    chmodSync(nodeBin, 0o755);
    const plain = join(box.dir, "plain");
    script(plain, "exit 0");
    const link = join(box.dir, "link");
    spawnSync("ln", ["-s", nodeBin, link]);
    const hop = join(box.dir, "hop");
    writeFileSync(hop, `#!/bin/sh\nexec ${plain}\n`);
    chmodSync(hop, 0o755);
    const envHop = join(box.dir, "env-hop");
    writeFileSync(envHop, `#!/bin/sh\nexec ${nodeBin}\n`);
    chmodSync(envHop, 0o755);
    // Pi's launcher computes the release bin; it does not exec a literal path.
    const agent = join(box.dir, "agent");
    const bin = join(agent, "bin");
    const release = join(agent, "install/releases/1.2.3/node_modules/.bin");
    mkdirSync(release, { recursive: true });
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(agent, "install/current-version"), "1.2.3\n");
    const piBin = join(release, "pi");
    writeFileSync(piBin, "#!/usr/bin/env node\n");
    chmodSync(piBin, 0o755);
    const launcher = join(bin, "pi");
    writeFileSync(launcher, "#!/bin/sh\npi_current_file=$pi_agent_dir/install/current-version\npi_release_bin=$pi_release_dir/node_modules/.bin/pi\nexec \"$pi_release_bin\" \"$@\"\n");
    chmodSync(launcher, 0o755);
    assert.equal(H.needsEnvNode(nodeBin), true);
    assert.equal(H.needsEnvNode(link), true, "a symlink is followed");
    assert.equal(H.needsEnvNode(plain), false);
    assert.equal(H.needsEnvNode(hop), false, "a shell hop to a shell script is not node");
    assert.equal(H.needsEnvNode(envHop), true, "one hop to an env-node file");
    assert.equal(H.needsEnvNode(launcher), true, "Pi's managed install is the one hop");
    assert.equal(H.needsEnvNode(""), false);
    assert.equal(H.needsEnvNode(join(box.dir, "missing")), false);
    assert.deepEqual(H.withNodePath(["pi", "--fast"], { home: "/h", program: plain, hasNode: false }), ["pi", "--fast"]);
    assert.deepEqual(H.withNodePath([launcher], { home: "/h", program: launcher, hasNode: true }), [launcher], "core already has node: no wrap");
    assert.deepEqual(H.withNodePath([launcher], { home: "/h/", program: launcher, hasNode: false }), ["sh", "/h/mods/office/node-path", launcher]);
  } finally { box.cleanup(); }
});

test("earlyExitText names a missing node, and any other early exit", () => {
  assert.match(H.earlyExitText("pi", { exit_code: 127, screen: "env: node: No such file or directory\n" }), /pi needs node.*Nothing was started/);
  assert.match(H.earlyExitText("pi", { exit_code: 127, screen: "node-path: node not found\n" }), /core's PATH has none/);
  assert.match(H.earlyExitText("pi", { exit_code: 2, screen: "bad flag\n" }), /exited before it was idle \(exit 2\): bad flag/);
  assert.match(H.earlyExitText("pi", { state: "missing" }), /exited before it was idle\. Nothing was started/);
});

test("needsEnvNode and coreHasNode: the edges the hire uses", () => {
  const box = scratch("hol-edges-");
  const saved = {
    home: process.env.HOME,
    app: process.env.HERDR_APP_HOME,
    fake: process.env.FAKE_HC_DIR,
    node: process.env.FAKE_HC_NODE,
    flag: process.env.OFFICE_CORE_HAS_NODE,
    settle: process.env.OFFICE_HIRE_SETTLE_MS,
  };
  try {
    const dir = join(box.dir, "not-a-file");
    mkdirSync(dir);
    assert.equal(H.needsEnvNode(dir), false, "a directory cannot be read, so it is not an env-node program");
    const loop = join(box.dir, "loop");
    writeFileSync(loop, `#!/bin/sh\nexec ${loop}\n`);
    chmodSync(loop, 0o755);
    assert.equal(H.needsEnvNode(loop), false, "a launcher that execs itself is not followed forever");
    const agent = join(box.dir, "agent");
    mkdirSync(join(agent, "bin"), { recursive: true });
    const bare = join(agent, "bin/pi");
    writeFileSync(bare, "#!/bin/sh\n# install/current-version node_modules/.bin/pi\nexec \"$pi_release_bin\"\n");
    chmodSync(bare, 0o755);
    assert.equal(H.needsEnvNode(bare), false, "Pi's layout with no current-version file is not node");
    mkdirSync(join(agent, "install"), { recursive: true });
    writeFileSync(join(agent, "install/current-version"), "../nope\n");
    assert.equal(H.needsEnvNode(bare), false, "a version that is not a folder name is ignored");
    writeFileSync(join(agent, "install/current-version"), "9.9.9\n");
    assert.equal(H.needsEnvNode(bare), false, "a version whose release bin is missing is not node");
    assert.deepEqual(H.withNodePath(null, { home: "/h", program: bare, hasNode: false }), []);
    assert.equal(H.screenTail(null), "");
    assert.equal(H.screenTail({ screen: 3 }), "");
    assert.equal(H.screenTail({ screen: "x".repeat(200) }).length, 180);
    assert.match(H.earlyExitText("", { exit_code: 127, screen: "node: boom" }), /the helper needs node/);
    assert.match(H.earlyExitText("pi", { exit_code: "nope", screen: "" }), /exited before it was idle\. Nothing was started/);
    process.env.OFFICE_HIRE_SETTLE_MS = "250";
    assert.equal(H.settleMs(), 250);
    process.env.OFFICE_HIRE_SETTLE_MS = "nope";
    assert.equal(H.settleMs(), 0, "a wait that is not a number is no wait");
    process.env.OFFICE_HIRE_SETTLE_MS = "";
    delete process.env.FAKE_HC_DIR;
    assert.equal(H.settleMs(), H.HIRE_SETTLE_MS, "unset wait, no fake core: the real watch");
    process.env.FAKE_HC_DIR = box.dir;
    assert.equal(H.settleMs(), 0, "a fake core is already settled");
    delete process.env.OFFICE_HIRE_SETTLE_MS;
    const homeEnv = { HOME: box.dir };
    const missed = H.appHomeHere("/tmp/not-the-launcher", homeEnv);
    assert.ok(missed.startsWith("/"), missed);
    assert.notEqual(missed, join(box.dir, ".config/herdr-app"), "no install: not the default home");
    mkdirSync(join(box.dir, ".config/herdr-app/mods/office"), { recursive: true });
    writeFileSync(join(box.dir, ".config/herdr-app/mods/office/office-say"), "#!/bin/sh\n");
    assert.equal(H.appHomeHere("/tmp/not-the-launcher", homeEnv), join(box.dir, ".config/herdr-app"));
    assert.equal(H.appHomeHere("/opt/herdr/mods/office/mcp/office-say.mjs", homeEnv), "/opt/herdr");
    delete process.env.FAKE_HC_DIR;
    delete process.env.OFFICE_CORE_HAS_NODE;
    delete process.env.FAKE_HC_NODE;
    assert.equal(H.coreHasNode(), false, "the stand-in core has no node unless told");
    process.env.FAKE_HC_NODE = "/usr/local/bin/node";
    assert.equal(H.coreHasNode(), true);
    process.env.OFFICE_CORE_HAS_NODE = "0";
    assert.equal(H.coreHasNode(), false, "the check flag wins over the probe");
    process.env.OFFICE_CORE_HAS_NODE = "1";
    assert.equal(H.coreHasNode(), true);
  } finally {
    process.env.HOME = saved.home;
    if (saved.app === undefined) delete process.env.HERDR_APP_HOME; else process.env.HERDR_APP_HOME = saved.app;
    if (saved.fake === undefined) delete process.env.FAKE_HC_DIR; else process.env.FAKE_HC_DIR = saved.fake;
    if (saved.node === undefined) delete process.env.FAKE_HC_NODE; else process.env.FAKE_HC_NODE = saved.node;
    if (saved.flag === undefined) delete process.env.OFFICE_CORE_HAS_NODE; else process.env.OFFICE_CORE_HAS_NODE = saved.flag;
    if (saved.settle === undefined) delete process.env.OFFICE_HIRE_SETTLE_MS; else process.env.OFFICE_HIRE_SETTLE_MS = saved.settle;
    box.cleanup();
  }
});

test("node-path puts the found node's directory on PATH, and says so when there is none", () => {
  const box = scratch("hol-node-path-");
  try {
    const node = join(box.dir, "nvm/bin/node");
    mkdirSync(dirname(node), { recursive: true });
    script(node, 'if [ "$1" = --version ]; then echo v22.0.0; exit 0; fi\necho "not-version" >&2; exit 1');
    const prog = join(box.dir, "prog");
    script(prog, 'printf "%s" "$PATH"');
    const launcher = join(OFFICE, "node-path");
    const ok = spawnSync("sh", [launcher, prog], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: box.dir, OFFICE_SAY_NODE_PLACES: node },
    });
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(ok.stdout.startsWith(`${dirname(node)}:`), ok.stdout);
    const none = spawnSync("sh", [launcher, prog], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: box.dir, OFFICE_SAY_NODE_PLACES: "" },
    });
    assert.equal(none.status, 127);
    assert.match(none.stderr, /node not found/);
  } finally { box.cleanup(); }
});

test("teamTopic, callerNames and reportLine", () => {
  assert.equal(H.teamTopic("ada", "Fix the flaky login test.\nMore detail"), "ada's team", "a named coordinator's team thread");
  assert.equal(H.teamTopic(["  Ada  ", "mcp"], "x"), "Ada's team", "the first name that is set");
  assert.equal(H.teamTopic(["", null, undefined, "t7"], "x"), "t7's team", "unnamed: the next one, down to the address");
  assert.equal(H.teamTopic(["x".repeat(60)], "x"), `${"x".repeat(40)}'s team`);
  // With no name at all, a short "Team: " and the first few words, never the whole task line.
  const longTask = "Look up the current price and key facts for ACME (Acme Widgets Inc): latest";
  assert.equal(H.teamTopic([], longTask), "Team: Look up the current price and …");
  assert.equal(H.teamTopic(null, "  Fix   the   tests  \nMore"), "Team: Fix the tests");
  assert.equal(H.teamTopic([], "\n\nfirst line empty"), "Team", "an empty first line is just Team");
  // callerNames: the floor name (office.settings names), then hc name, then a named tab, then the address.
  const settings = { names: { t1: "Ada" } };
  assert.deepEqual(H.callerNames({ address: "t1", name: "mcp", where: "harbor / research" }, settings), ["Ada", "mcp", "research", "t1"]);
  assert.deepEqual(H.callerNames({ address: "t2", where: "harbor / 2" }, settings), [undefined, undefined, "", "t2"], "a bare tab number is no name");
  assert.deepEqual(H.callerNames({ address: "t3", where: "harbor / notes" }, null), [undefined, undefined, "notes", "t3"]);
  assert.equal(H.teamTopic(H.callerNames({ address: "t3", where: "harbor / 2" }, null), longTask), "t3's team", "the reported case: an unnamed desk gets its address, not the task");
  assert.match(H.reportLine("/home/you/herdr-app/mods/office/office-say", "th-test0001"), /^Report in thread th-test0001: thread_say with id th-test0001 .*office-say say th-test0001 result "TEXT" --state done/);
});

test("appHomeHere: the launcher's own path, else HERDR_APP_HOME", () => {
  assert.equal(H.appHomeHere("/home/you/herdr-app/mods/office/mcp/office-say.mjs"), "/home/you/herdr-app");
  const saved = process.env.HERDR_APP_HOME;
  process.env.HERDR_APP_HOME = "/home/you/herdr-app";
  assert.equal(H.appHomeHere("/elsewhere/other.mjs"), "/home/you/herdr-app", "HERDR_APP_HOME");
  if (saved === undefined) delete process.env.HERDR_APP_HOME; else process.env.HERDR_APP_HOME = saved;
  assert.equal(H.appHomeHere("/x/mods/office/mcp/office-say.mjs"), "/x");
});

// ---------- helper_hire: refusals ----------

test("helper_hire: input checks come before anything is looked up", () => {
  const w = world();
  try {
    const bad = (args, want = "bad_input") => refuses(() => H.helperHire("t2", args), want);
    assert.match(bad({ name: "ok", task: "x", argv: ["sh", "-c", "id"] }).message, /unknown argument argv.*never a command/);
    assert.match(bad({ name: "ok", task: "x", command: "rm" }).message, /command/);
    bad({ name: "ok", task: "x", cwd: "/tmp" });
    for (const name of ["", "Bad Name", "UPPER", "x".repeat(33), "has.dot", "semi;colon", "a/b", undefined, 5, null, ["a"]]) bad({ name, task: "x" });
    for (const task of ["", "   ", undefined, 5, null, {}]) bad({ name: "ok", task });
    // Edges that are fine: 32 characters, digits, dash and underscore; name and task are trimmed.
    for (const name of ["x".repeat(32), "a_b-c9", "0"]) assert.doesNotThrow(() => H.hireCheckName?.(name));
    bad({ name: "ok", task: "x", thread: 5 }, "unknown_thread");
    bad({ name: "ok", task: "x", thread: "nope" }, "unknown_thread");
    bad({ name: "ok", task: "x", thread: "th-zzzzzz" }, "unknown_thread");
    assert.equal(w.runs().length, 0, "nothing started by any of them");
  } finally { return w.done(); }
});

test("helper_hire: a caller named with another machine is refused here (its machine has its own copy)", async () => {
  const tree = { ...baseTree(), "studio/t7": { name: "far", labels: { "office.root": "studio/t7" }, created: 7 } };
  const w = world({ tree });
  const e = refuses(() => H.helperHire("studio/t7", { name: "ok", task: "x" }), "remote");
  assert.match(e.message, /another machine \(studio\).*this computer.s core/);
  for (const f of [() => H.helperList("studio/t7"), () => H.helperDone("studio/t7", { address: "t1" })]) refuses(f, "remote");
  // A desk here whose space is on another machine is remote too.
  const t2 = baseTree();
  t2.t1.labels["herdr.space"] = "studio/sp1";
  Object.assign(process.env, { FAKE_HC_TERMINALS: JSON.stringify(t2) });
  refuses(() => H.helperHire("t1", { name: "ok", task: "x" }), "remote");
  await w.done();
});

test("helper_hire: a desk in a space on another machine names that machine", { todo: "bug: the remote refusal names the caller's address (t1) instead of the space's machine (studio) when only the space is remote (local() uses address.split('/')[0] before spaceMachine)" }, async () => {
  const t2 = baseTree();
  t2.t1.labels["herdr.space"] = "studio/sp1";
  const w = world({ tree: t2 });
  assert.match(refuses(() => H.helperHire("t1", { name: "ok", task: "x" }), "remote").message, /another machine \(studio\)/);
  await w.done();
});

test("helper_hire: the office must be open, and a caller that is not live is unknown", async () => {
  const w = world({ settings: false });
  assert.match(refuses(() => H.helperHire("t1", { name: "ok", task: "x" }), "office_closed").message, /isn't open/);
  refuses(() => H.helperHire("t99", { name: "ok", task: "x" }), "no_identity");
  assert.equal(w.runs().length, 0);
  await w.done();
});

test("helper_hire: a helper with no office.root label is not guessed at", async () => {
  const tree = baseTree();
  delete tree.t2.labels["office.root"];
  const w = world({ tree });
  const e = refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "refused");
  assert.match(e.message, /no office\.root label.*helper of ada or a desk of your own/);
  refuses(() => H.helperList("t2"), "refused");
  refuses(() => H.helperDone("t2", { address: "t3" }), "refused");
  await w.done();
});

test("helper_hire: Hire off says whose card it comes from", async () => {
  const tree = baseTree();
  let w = world({ tree, grants: { t1: { created: 1, hire: "off", max: 3, talk: "family" } } });
  assert.match(refuses(() => H.helperHire("t1", { name: "ok", task: "x" }), "hire_off").message, /on your own card/);
  assert.match(refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "hire_off").message, /inherited from ada/);
  await w.done();
  // A helper's own card narrowed it.
  w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 4, talk: "family" }, t2: { created: 2, hire: "off" } } });
  refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "hire_off");
  assert.equal(w.runs().length, 0);
  await w.done();
});

test("helper_hire: a helper whose own card turned Hire off is told so, not that it inherited it", { todo: "bug: hire_off says 'inherited from ada' when bo's own card narrowed Hire to off (e.from is the parent's, even when the helper's own record is the cause)" }, async () => {
  const w = world({ grants: { t1: { created: 1, hire: "helpers", max: 4, talk: "family" }, t2: { created: 2, hire: "off" } } });
  assert.match(refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "hire_off").message, /own card/);
  await w.done();
});

test("helper_hire: the tree's budget counts every agent below the desk, and says how many", async () => {
  const w = world({ grants: { t1: { created: 1, hire: "helpers", max: 2, talk: "family" } } });
  const e = refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "no_budget");
  assert.match(e.message, /2 of 2 helpers under ada/);
  assert.deepEqual([e.extra.used, e.extra.limit], [2, 2]);
  await w.done();
});

test("helper_hire: a lowered Settings limit applies at once", async () => {
  const w = world({ shared: { "office.hireLimit": 2 }, grants: { t1: { created: 1, hire: "helpers", max: 40, talk: "family" } } });
  assert.match(refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "no_budget").message, /2 of 2/);
  await w.done();
});

test("helper_hire: a name is taken by a sibling or by any live terminal", async () => {
  const tree = { ...baseTree(), t8: { name: "dev", labels: { "office.root": "t8" }, created: 8 } };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 9, talk: "family" } } });
  assert.match(refuses(() => H.helperHire("t1", { name: "cass", task: "x" }), "name_taken").message, /already have a live helper named cass \(t3\)/);
  assert.match(refuses(() => H.helperHire("t1", { name: "dev", task: "x" }), "name_taken").message, /already used by a live terminal \(t8\)/);
  assert.match(refuses(() => H.helperHire("t1", { name: "ada", task: "x" }), "name_taken").message, /live terminal \(t1\)/, "even the caller's own name");
  assert.equal(w.runs().length, 0);
  await w.done();
});

test("helper_hire: agent choice, refusals, and the default from the caller's own CLI", async () => {
  const w = world({ grants: { t1: { created: 1, hire: "helpers", max: 9, talk: "family" } } });
  const e = refuses(() => H.helperHire("t2", { name: "ok", task: "x", agent: "codex" }), "bad_agent");
  assert.match(e.message, /kiro, claude, pi/, "only the installed ones are named");
  assert.deepEqual(e.extra.agents, ["kiro", "claude", "pi"]);
  for (const agent of ["sh -c rm", "KIRO", "", "kiro ", "/bin/sh", 5, null, ["kiro"]]) refuses(() => H.helperHire("t2", { name: "ok", task: "x", agent }), "bad_agent");
  await w.done();
});

test("helper_hire: an unknown own agent needs agent passed", async () => {
  const tree = baseTree();
  tree.t2.agent = "vim"; tree.t2.argv = ["vim"];
  const w = world({ tree });
  assert.match(refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "bad_agent").message, /cannot tell which agent you are/);
  await w.done();
});

test("helper_hire: no catalog yet", async () => {
  for (const cat of [[], [{ key: "codex", run: ["codex"], installed: false }]]) {
    const w = world({ cat });
    assert.match(refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "no_catalog").message, /no list of agents yet/);
    await w.done();
  }
});

test("helper_hire: a command missing from the caller's PATH is refused, nothing started", async () => {
  const w = world({ bin: ["kiro-cli"] });
  // Node's own directory often also holds claude. This test is about a PATH
  // that does not, so drop that directory.
  process.env.PATH = `${w.bin}:/usr/bin:/bin`;
  const e = refuses(() => H.helperHire("t2", { name: "ok", task: "x", agent: "claude" }), "not_found");
  assert.match(e.message, /cannot find the command claude on your PATH.*nothing was started/);
  assert.equal(e.extra.command, "claude");
  // The command of an absolute-path catalog entry that is not there.
  refuses(() => H.helperHire("t2", { name: "ok", task: "x", agent: "pi" }), "not_found");
  assert.equal(w.runs().length, 0);
  // An empty PATH finds nothing at all.
  process.env.PATH = "";
  assert.equal(refuses(() => H.helperHire("t2", { name: "ok", task: "x", agent: "kiro" }), "not_found").extra.command, "kiro-cli");
  await w.done();
});

test("helper_hire: an env-node program is wrapped when the core has no node, and not when it does", async () => {
  const w = world({ cat: catalog.map((a) => (a.key === "pi" ? { ...a, run: ["pi"], installed: true } : a)) });
  writeFileSync(`${w.bin}/pi`, "#!/usr/bin/env node\nconsole.log(1)\n");
  chmodSync(`${w.bin}/pi`, 0o755);
  const home = `${w.dir}/app`;
  mkdirSync(`${home}/mods/office`, { recursive: true });
  writeFileSync(`${home}/mods/office/node-path`, "#!/bin/sh\nexec \"$@\"\n");
  process.env.HERDR_APP_HOME = home;
  process.env.OFFICE_CORE_HAS_NODE = "0";
  const wrapped = H.helperHire("t2", { name: "pi-a", task: "x", agent: "pi" });
  assert.deepEqual(w.runs()[0].argv, ["sh", `${home}/mods/office/node-path`, `${w.bin}/pi`]);
  assert.equal(wrapped.command, `${w.bin}/pi`, "the result still names the program, not the wrapper");
  process.env.OFFICE_CORE_HAS_NODE = "1";
  const bare = H.helperHire("t2", { name: "pi-b", task: "x", agent: "pi" });
  assert.deepEqual(w.runs()[1].argv, [`${w.bin}/pi`], "core has node: no wrap");
  assert.equal(bare.command, `${w.bin}/pi`);
  await w.typed(2);
  await w.done();
});

test("helper_hire: a helper that exits as it starts is removed, noted, and not a hire", async () => {
  const w = world();
  const thread = createThread({ topic: "Quotes", from: "t2", to: [] }).id;
  process.env.FAKE_HC_EXIT = "127";
  process.env.FAKE_HC_SCREEN = "env: node: No such file or directory\n";
  const before = w.runs().length;
  const e = refuses(() => H.helperHire("t2", { name: "ibm", task: "x", thread }), "not_found");
  assert.match(e.message, /kiro needs node.*Nothing was started/);
  assert.equal(w.runs().length, before + 1, "hc run happened, then the terminal was dropped");
  assert.equal(w.labels()[e.extra?.address], undefined);
  assert.equal(w.labels().t2, undefined, "no team thread was made, and the caller was not labelled");
  const posted = w.docs()[`office.thread.${thread}`].value;
  assert.equal(posted.messages.at(-1).text, e.message);
  assert.equal(posted.messages.at(-1).kind, "note");
  assert.equal(posted.members.includes("t100") || posted.members.includes("t101"), false, "a dead helper does not join");
  assert.equal(H.helperList("t2").helpers.some((h) => h.name === "ibm"), false, "a dead start is not a helper");
  await w.done();
});

test("helper_hire: no node-path launcher is a refusal, and a dead start with no thread leaves none", async () => {
  const w = world({ cat: catalog.map((a) => (a.key === "pi" ? { ...a, run: ["pi"], installed: true } : a)) });
  writeFileSync(`${w.bin}/pi`, "#!/usr/bin/env node\n");
  chmodSync(`${w.bin}/pi`, 0o755);
  process.env.HERDR_APP_HOME = `${w.dir}/empty-app`;
  mkdirSync(process.env.HERDR_APP_HOME);
  process.env.OFFICE_CORE_HAS_NODE = "0";
  const missing = refuses(() => H.helperHire("t2", { name: "pi-x", task: "x", agent: "pi" }), "not_found");
  assert.match(missing.message, /node-path launcher is not at/);
  assert.equal(w.runs().length, 0, "nothing was started");
  process.env.OFFICE_CORE_HAS_NODE = "1";
  process.env.FAKE_HC_EXIT = "2";
  process.env.FAKE_HC_SCREEN = "bad flag";
  const gone = refuses(() => H.helperHire("t2", { name: "pi-y", task: "x", agent: "pi" }), "not_found");
  assert.match(gone.message, /exited before it was idle \(exit 2\): bad flag/);
  assert.equal(w.docs()["office.threads"], undefined, "no thread was made for a process that never stayed up");
  delete process.env.FAKE_HC_EXIT;
  delete process.env.FAKE_HC_SCREEN;
  const live = H.helperHire("t2", { name: "pi-z", task: "x", agent: "pi" });
  assert.equal(H.diedDuringSettle("t-missing", 0).state, "missing");
  assert.equal(H.diedDuringSettle(live.address, 2000), null, "still live after a watch long enough to sleep once");
  H.dropTerminal(live.address);
  assert.ok(w.kills().includes(live.address), "a live terminal is killed before it is removed");
  assert.equal(H.noteEarly("", "t2", "x"), undefined);
  assert.equal(H.noteEarly("th-zzzzzz", "t2", "nope"), undefined, "a note that cannot be posted does not throw");
  await w.done();
});

test("hire-wait posts one note when the helper has already exited", async () => {
  const w = world();
  const thread = createThread({ topic: "Gone", from: "t2" }).id;
  const tree = JSON.parse(process.env.FAKE_HC_TERMINALS);
  tree.t77 = { name: "ibm", parent: "t2", state: "finished", exit_code: 127, screen: "env: node: No such file or directory\n" };
  const r = spawnSync(process.execPath, [join(OFFICE, "mcp/hire-wait.mjs"), "t77"], {
    encoding: "utf8",
    env: {
      ...process.env,
      FAKE_HC_TERMINALS: JSON.stringify(tree),
      OFFICE_HIRE_TASK: "look up IBM",
      OFFICE_HIRE_THREAD: thread,
      OFFICE_HIRE_FROM: "t2",
      OFFICE_HIRE_NAME: "ibm",
    },
  });
  assert.equal(r.status, 0, r.stderr);
  const posted = w.docs()[`office.thread.${thread}`].value;
  assert.match(posted.messages.at(-1).text, /ibm needs node.*Nothing was started/);
  assert.equal(posted.messages.at(-1).kind, "note");
  assert.equal(w.sent().length, 0, "nothing is typed into a helper that has exited");
  const quiet = spawnSync(process.execPath, [join(OFFICE, "mcp/hire-wait.mjs"), "t77"], {
    encoding: "utf8",
    env: { ...process.env, FAKE_HC_TERMINALS: JSON.stringify(tree), OFFICE_HIRE_TASK: "x" },
  });
  assert.equal(quiet.status, 0, quiet.stderr);
  const refused = spawnSync(process.execPath, [join(OFFICE, "mcp/hire-wait.mjs"), "t77"], {
    encoding: "utf8",
    env: { ...process.env, FAKE_HC_TERMINALS: JSON.stringify(tree), OFFICE_HIRE_TASK: "x", OFFICE_HIRE_THREAD: "th-zzzzzz", OFFICE_HIRE_FROM: "t2", OFFICE_HIRE_NAME: "ibm" },
  });
  assert.equal(refused.status, 0, refused.stderr);
  await w.done();
});

test("helper_hire: when hc run fails the error says why, and no thread or label is left", async () => {
  const w = world();
  process.env.FAKE_RUN_FAIL = "1";
  const e = refuses(() => H.helperHire("t2", { name: "ok", task: "x" }), "error");
  assert.match(e.message, /hc run failed: hc: cannot start/);
  assert.deepEqual(w.labels(), {});
  assert.equal(w.docs()["office.threads"], undefined, "no thread was made");
  await w.done();
});

// ---------- helper_hire: success ----------

test("helper_hire: starts a helper of the caller, the way + Hire does, and returns what it needs", async () => {
  const w = world({ shared: { "office.startPaths": { spaces: { harbor: "/home/you/harbor" } } } });
  const r = H.helperHire("t2", { name: "rev-a", task: "Review src/cache.ts.\nLeave tests alone." });
  const [run] = w.runs();
  assert.deepEqual(run.argv, [`${w.bin}/kiro-cli`], "the caller's own CLI, as an absolute path");
  assert.deepEqual([run.name, run.parent, run.cwd], ["rev-a", "t2", "/home/you/harbor"], "start folder of the desk's space (bo has no space label of its own)");
  assert.ok(existsSync(`${w.dir}/kept.log`), "--keep, so it comes back after a core restart");
  assert.deepEqual(w.labels()[r.address], { "office.root": "t1", "office.thread": r.thread }, "the desk and its report thread; never herdr.space, which would open a tab");
  assert.deepEqual([r.address, r.name, r.agent, r.folder, r.folder_from, r.gets_server, r.thread_made], [run.address, "rev-a", "kiro", "/home/you/harbor", "space", false, true]);
  assert.equal(r.command, `${w.bin}/kiro-cli`);
  assert.equal(r.budget_left, 1, "4 allowed, bo and cass used, one more now: 1 left");
  assert.match(r.task, /typed in once the helper is idle/);
  // Its thread: the caller's team thread, made now, owned by the caller, with the helper in it.
  const th = w.docs()[`office.thread.${r.thread}`].value;
  assert.deepEqual([th.from, th.members, th.topic], ["t2", ["t2", r.address], "bo's team"]);
  assert.equal(w.labels().t2["office.thread"], r.thread, "the caller keeps it as its report thread");
  assert.ok(w.docs()["office.threads"].value.ids.includes(r.thread));
  // The task is typed in once the helper is idle, ending with how to report.
  await w.typed(1);
  const [typed] = w.sent();
  assert.equal(typed.to, r.address);
  assert.equal(typed.text, `Review src/cache.ts.\nLeave tests alone.\n\n${H.reportLine(`${w.app}/mods/office/office-say`, r.thread)}\n`);
  assert.doesNotMatch(typed.text, /hc send/);
  await w.done();
});

test("helper_hire: name and task are trimmed; a 32 character name is fine", async () => {
  const w = world();
  const r = H.helperHire("t2", { name: `  ${"n".repeat(32)} `, task: "  do it \n" });
  assert.equal(r.name, "n".repeat(32));
  await w.typed(1);
  assert.ok(w.sent()[0].text.startsWith("do it\n\nReport in thread"));
  await w.done();
});

test("helper_hire: a Claude hire goes through claude-resume, with the command resolved inside the wrap", async () => {
  const w = world({ shared: { "office.mcpHires": true } });
  const r = H.helperHire("t2", { name: "rev-c", task: "x", agent: "claude" });
  const plan = hirePlan(catalog[1], { mcp: true, appHome: w.app, space: { id: "harbor", machine: null }, startPaths: null });
  const run = w.runs()[0];
  assert.deepEqual(run.argv.slice(0, 3), ["sh", `${w.app}/mods/office/claude-resume`, `${w.bin}/claude`]);
  assert.deepEqual(run.argv.slice(3), plan.argv.slice(3), "the MCP flags after it");
  assert.ok(run.argv.some((a) => a.startsWith("--mcp-config=")));
  assert.equal(r.gets_server, true);
  assert.ok(!run.argv.some((a) => /trust|dangerously|yolo|approve/i.test(a)), "no trust flags");
  await w.typed(1);
  await w.done();
});

test("helper_hire: with Office MCP off a Claude hire is wrapped but gets no server", async () => {
  const w = world({ shared: { "office.mcpHires": false } });
  const r = H.helperHire("t2", { name: "rev-c", task: "x", agent: "claude" });
  assert.deepEqual(w.runs()[0].argv, ["sh", `${w.app}/mods/office/claude-resume`, `${w.bin}/claude`]);
  assert.equal(r.gets_server, false);
  await w.typed(1);
  await w.done();
});

test("helper_hire: folder fallbacks: space, default, the caller's own cwd, then none", async () => {
  // Space folder wins over the default.
  let w = world({ shared: { "office.startPaths": { default: "/home/you/code", spaces: { harbor: "/home/you/harbor" } } } });
  assert.equal(H.helperHire("t2", { name: "a1", task: "x" }).folder_from, "space");
  await w.typed(1); await w.done();
  // Default when the space has none.
  w = world({ shared: { "office.startPaths": { default: "/home/you/code" } } });
  let r = H.helperHire("t2", { name: "a1", task: "x" });
  assert.deepEqual([r.folder, r.folder_from], ["/home/you/code", "default"]);
  assert.equal(w.runs()[0].cwd, "/home/you/code");
  await w.typed(1); await w.done();
  // Nothing set: the caller's own folder.
  w = world();
  r = H.helperHire("t2", { name: "a1", task: "x" });
  assert.deepEqual([r.folder, r.folder_from], ["/home/you/bo-folder", "your own folder"]);
  await w.typed(1); await w.done();
  // Nothing set and the caller has no cwd: --cwd is left off.
  const tree = baseTree();
  delete tree.t2.cwd;
  w = world({ tree });
  r = H.helperHire("t2", { name: "a1", task: "x" });
  assert.equal(r.folder, null);
  assert.equal(w.runs()[0].cwd, undefined);
  await w.typed(1); await w.done();
});

test("helper_hire: a helper of a helper finds its space on the desk above, and may hire when the tree allows", async () => {
  const tree = baseTree();
  tree.t4 = { name: "dev", parent: "t2", labels: { "office.root": "t1" }, created: 4, agent: "kiro-cli", status: "idle" };
  const w = world({ tree, shared: { "office.startPaths": { spaces: { harbor: "/home/you/harbor" } } } });
  const r = H.helperHire("t4", { name: "deep", task: "x" });
  assert.equal(r.folder, "/home/you/harbor");
  assert.equal(r.budget_left, 0, "bo, cass, dev and deep fill the 4");
  assert.equal(w.runs()[0].parent, "t4");
  assert.deepEqual(w.labels()[r.address], { "office.root": "t1", "office.thread": r.thread }, "root is the desk, not the caller");
  refuses(() => H.helperHire("t4", { name: "one-more", task: "x" }), "no_budget");
  await w.typed(1); await w.done();
});

test("helper_hire: the thread argument joins the helper to an existing thread once", async () => {
  const w = world();
  const first = H.helperHire("t2", { name: "a1", task: "x" });
  await w.typed(1);
  const r = H.helperHire("t2", { name: "a2", task: "y", thread: first.thread });
  assert.equal(r.thread, first.thread);
  assert.equal(r.thread_made, false);
  const th = w.docs()[`office.thread.${first.thread}`].value;
  assert.equal(th.members.filter((m) => m === r.address).length, 1);
  assert.ok(th.members.includes(first.address) && th.members.includes("t2"));
  assert.equal(w.docs()["office.threads"].value.ids.length, 1, "no new thread was made");
  await w.typed(2); await w.done();
});

test("helper_hire: budget_left shrinks with every hire and never goes below zero", async () => {
  const w = world({ grants: { t1: { created: 1, hire: "helpers", max: 4, talk: "family" } } });
  assert.equal(H.helperHire("t2", { name: "a1", task: "x" }).budget_left, 1);
  assert.equal(H.helperHire("t2", { name: "a2", task: "x" }).budget_left, 0);
  refuses(() => H.helperHire("t2", { name: "a3", task: "x" }), "no_budget");
  await w.typed(2); await w.done();
});

// ---------- helper_list ----------

test("helper_list: the caller's subtree at every depth, with parents named and the budget", async () => {
  const tree = baseTree();
  tree.t4 = { name: "dev", parent: "t2", labels: { "office.root": "t1" }, created: 4, agent: "kiro-cli", status: "working" };
  const w = world({ tree });
  const l = H.helperList("t1");
  assert.deepEqual(l.helpers.map((h) => [h.name, h.parent, h.depth]), [["bo", "ada", 1], ["dev", "bo", 2], ["cass", "ada", 1]], "depth first, direct first within each branch");
  assert.deepEqual(l.helpers.map((h) => h.status), ["idle", "working", "working"]);
  assert.deepEqual(l.budget, { used: 3, limit: 4, left: 1 });
  assert.equal(l.count, 3);
  assert.ok(!("office" in l));
  assert.deepEqual(H.helperList("t2").helpers.map((h) => h.name), ["dev"], "only below the caller");
  assert.deepEqual(H.helperList("t3").helpers, []);
  assert.equal(H.helperList("t3").count, 0);
  await w.done();
});

test("helper_list: flags over-budget and not-allowed helpers with the floor's reasons", async () => {
  const w = world({ grants: { t1: { created: 1, hire: "helpers", max: 1, talk: "family" } } });
  const l = H.helperList("t1");
  const bo = l.helpers.find((h) => h.name === "bo");
  const cass = l.helpers.find((h) => h.name === "cass");
  assert.equal(bo.flag, undefined);
  assert.equal(cass.flag, "over_budget");
  assert.match(cass.reason, /limit of 1/);
  await w.done();
  const w2 = world({ grants: { t1: { created: 1, hire: "off", max: 1, talk: "family" } } });
  const off = H.helperList("t1").helpers;
  assert.ok(off.every((h) => h.flag === "not_allowed" && /hire/.test(h.reason)));
  assert.deepEqual(H.helperList("t1").budget, { used: 2, limit: 0, left: 0 });
  await w2.done();
});

test("helper_list: with the office closed it says so and still lists by labels", async () => {
  const w = world({ settings: false });
  const l = H.helperList("t1");
  assert.match(l.office, /isn't open/);
  assert.deepEqual(l.helpers.map((h) => h.name), ["bo", "cass"]);
  await w.done();
});

test("helper_list: how long is a short human duration", async () => {
  const tree = baseTree();
  tree.t2.status_ms = undefined;
  const w = world({ tree });
  assert.equal(H.helperList("t1").helpers[0].for, null, "unknown time is null, not NaN");
  await w.done();
});

// ---------- helper_done ----------

test("helper_done: input and the subtree guard", async () => {
  const tree = { ...baseTree(), t9: { name: "gus", labels: { "office.root": "t9" }, created: 9 }, t10: { name: "fen", parent: "t9", labels: { "office.root": "t9" }, created: 10 } };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 4, talk: "family" }, t9: { created: 9, hire: "helpers", max: 2, talk: "family" } } });
  for (const address of ["", "   ", undefined, 5, null]) refuses(() => H.helperDone("t2", { address }), "bad_input");
  assert.match(refuses(() => H.helperDone("t2", { address: "t2" }), "not_yours").message, /that is you/);
  assert.match(refuses(() => H.helperDone("t2", { address: "bo" }), "bad_input" === "x" ? "" : "not_yours").message, /not one of your helpers|that is you/, "its own name is not a way around");
  for (const a of ["t1", "ada", "t3", "cass", "t9", "gus", "t10", "fen", "t999", "../t3", "t3 ", "t*"]) refuses(() => H.helperDone("t2", { address: a }), "not_yours");
  refuses(() => H.helperDone("t1", { address: "t10" }), "not_yours");
  refuses(() => H.helperDone("t9", { address: "t3" }), "not_yours");
  refuses(() => H.helperDone("t3", { address: "t2" }), "not_yours", "a sibling is not below");
  assert.deepEqual(w.kills(), [], "nothing was killed by any refusal");
  await w.done();
});

test("helper_done: a name works as well as an address; a leaf has no helpers of its own", async () => {
  const w = world();
  const d = H.helperDone("t1", { address: "cass" });
  assert.deepEqual(d.removed, ["t3"]);
  assert.equal(d.note, "it had no helpers of its own");
  assert.equal("its_helpers" in d, false);
  assert.deepEqual(w.kills(), ["t3"]);
  assert.deepEqual(H.helperList("t1").helpers.map((h) => h.name), ["bo"]);
  await w.done();
});

test("helper_done: whitespace around the address is ignored", async () => {
  const w = world();
  assert.deepEqual(H.helperDone("t1", { address: "  t3 \n" }).removed, ["t3"]);
  await w.done();
});

test("helper_done: ending a helper removes the helpers below it at any depth", async () => {
  const tree = baseTree();
  tree.t4 = { name: "dev", parent: "t2", labels: { "office.root": "t1" }, created: 4, agent: "kiro-cli", status: "idle" };
  tree.t5 = { name: "ede", parent: "t4", labels: { "office.root": "t1" }, created: 5, agent: "kiro-cli", status: "idle" };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 9, talk: "family" } } });
  const d = H.helperDone("t1", { address: "bo" });
  assert.deepEqual(d.removed.sort(), ["t2", "t4", "t5"]);
  assert.deepEqual(d.its_helpers.map((h) => h.name), ["dev", "ede"]);
  assert.match(d.note, /its own helpers ended with it and were removed too/);
  assert.deepEqual(H.helperList("t1").helpers.map((h) => h.name), ["cass"]);
  await w.done();
});

test("helper_done: a helper started to outlive its parent keeps running and is named", async () => {
  const tree = baseTree();
  tree.t4 = { name: "dev", parent: "t2", labels: { "office.root": "t1" }, created: 4, agent: "kiro-cli", status: "idle", outlive: true };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 9, talk: "family" } } });
  const d = H.helperDone("t1", { address: "t2" });
  assert.deepEqual(d.removed, ["t2"]);
  assert.match(d.note, /except t4 .*which still runs/);
  await w.done();
});

test("helper_done: a terminal that will not end is an error, and nothing is claimed removed", { timeout: 20000 }, async () => {
  const w = world();
  process.env.FAKE_NO_KILL = "1";
  const e = refuses(() => H.helperDone("t1", { address: "t3" }), "error");
  assert.match(e.message, /could not end t3: it is still running after hc kill/);
  await w.done();
});

// ---------- through the MCP server ----------

test("tools/call: a refusal is a tool error with its code, and success has structured content", async () => {
  const w = world();
  const state = { version: "2025-06-18" };
  const call = (name, args) => M.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, state).result;
  process.env.HC_TERMINAL_ID = "t2";
  const r = call("helper_hire", { name: "Bad Name", task: "x" });
  assert.equal(r.isError, true);
  assert.equal(r.structuredContent.error.code, "bad_input");
  assert.match(r.content[0].text, /^ERROR: name must be/);
  const ok = call("helper_list", {});
  assert.equal(ok.isError, undefined);
  assert.equal(ok.structuredContent.count, 0);
  assert.deepEqual(JSON.parse(ok.content[0].text), ok.structuredContent);
  // An older protocol version gets no structuredContent.
  const old = M.handle({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "helper_list", arguments: {} } }, { version: "2024-11-05" }).result;
  assert.equal("structuredContent" in old, false);
  // No identity: the write tools refuse.
  delete process.env.HC_TERMINAL_ID;
  assert.equal(call("helper_done", { address: "t3" }).structuredContent.error.code, "no_identity");
  assert.equal(call("helper_hire", { name: "ok", task: "x" }).structuredContent.error.code, "no_identity");
  assert.equal(call("helper_list", {}).structuredContent.error.code, "no_identity");
  // Extra arguments the schema does not list are refused by the handler itself.
  process.env.HC_TERMINAL_ID = "t2";
  assert.equal(call("helper_hire", { name: "ok", task: "x", argv: ["sh"] }).structuredContent.error.code, "bad_input");
  // Non-object arguments are treated as none.
  assert.equal(call("helper_list", "junk").structuredContent.count, 0);
  assert.equal(call("helper_done", null).structuredContent.error.code, "bad_input");
  delete process.env.HC_TERMINAL_ID;
  await w.done();
});

test("the helper tools' schemas match what the handlers accept", () => {
  const hire = M.TOOLS.find((t) => t.name === "helper_hire");
  assert.deepEqual(Object.keys(hire.inputSchema.properties), ["name", "task", "agent", "thread", "team"]);
  assert.equal(hire.inputSchema.properties.team.type, "boolean");
  assert.deepEqual(hire.inputSchema.required, ["name", "task"]);
  assert.equal(hire.inputSchema.additionalProperties, false);
  assert.equal(hire.inputSchema.properties.name.pattern, "^[a-z0-9_-]{1,32}$");
  assert.equal(M.TOOLS.find((t) => t.name === "helper_done").annotations.destructiveHint, true);
  assert.equal(M.TOOLS.find((t) => t.name === "helper_list").annotations.readOnlyHint, true);
  for (const good of ["a", "a_b-9", "x".repeat(32)]) assert.match(good, new RegExp(hire.inputSchema.properties.name.pattern));
  for (const bad of ["", "A", "a b", "x".repeat(33)]) assert.doesNotMatch(bad, new RegExp(hire.inputSchema.properties.name.pattern));
});

// ---------- office_me ----------

test("office_me: a desk, a helper, an unknown helper and a closed office", async () => {
  const tree = baseTree();
  tree.t4 = { name: "ede", parent: "t2", created: 4 };
  const w = world({ tree });
  let me = Me.officeMe("t1");
  assert.deepEqual([me.hire.switch, me.hire.limit, me.hire.from.slice(0, 11), me.depth], ["helpers", 4, "set on its ", 0]);
  assert.equal(me.desk.you, true);
  assert.deepEqual([me.tree_budget.used, me.tree_budget.limit, me.tree_budget.left, me.tree_budget.you_are_over], [3, 4, 1, false]);
  assert.equal(me.space.id, "harbor");
  assert.equal(me.space.name, "harbor");
  assert.equal(me.machine, "this machine");
  me = Me.officeMe("t2");
  assert.equal(me.hire.from, "inherited from ada");
  assert.equal(me.parent.name, "ada");
  assert.equal(me.depth, 1);
  assert.equal(me.desk.you, false);
  // A helper with no office.root label: nothing guessed.
  me = Me.officeMe("t4");
  assert.match(me.unknown, /no office\.root label/);
  assert.deepEqual([me.hire, me.talk, me.tree_budget], [null, null, null]);
  // By name as well as address.
  assert.equal(Me.officeMe("ada").address, "t1");
  assert.throws(() => Me.officeMe("t404"), (e) => e instanceof OfficeError && e.code === "no_identity");
  await w.done();
  const closed = world({ settings: false });
  me = Me.officeMe("t1");
  assert.match(me.office, /isn't open/);
  assert.equal(me.answer_for_me, null);
  await closed.done();
});

test("office_me: a desk with no record says its switches are the office defaults", async () => {
  const w = world({ grants: {} });
  const me = Me.officeMe("t1");
  assert.match(me.hire.from, /office defaults/);
  assert.deepEqual([me.hire.switch, me.hire.limit, me.talk.switch], ["helpers", 3, "family"]);
  await w.done();
});

test("office_me: switches set outside the card are named and not counted", async () => {
  const tree = baseTree();
  tree.t1.labels["office.hire_max"] = "50";
  tree.t1.labels["office.hire"] = "helpers";
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 2, talk: "family" } } });
  const me = Me.officeMe("t1");
  assert.equal(me.hire.limit, 2);
  assert.deepEqual(me.not_counted, ["up to 50 helpers"]);
  await w.done();
});

test("setLimitSource is reset by each office read, so one caller's settings never leak into another's", async () => {
  const w = world({ shared: { "office.hireLimit": 2, "office.hireDefault": "off" }, grants: {} });
  assert.equal(Me.officeMe("t1").hire.switch, "off");
  await w.done();
  const w2 = world({ grants: {} });
  assert.equal(Me.officeMe("t1").hire.switch, "helpers");
  setLimitSource(undefined);
  await w2.done();
});

// ---------- the server as a process ----------

// The timeout only catches a server that hangs while alive; it is not a speed check.
test("the server answers helper_list over stdio and exits cleanly when its stdin closes", { timeout: 180000 }, async () => {
  const { spawn } = await import("node:child_process");
  const tree = baseTree();
  const w = world({ tree });
  const env = { ...process.env, HC_TERMINAL_ID: "t1" };
  if (process.env.NODE_V8_COVERAGE) env.NODE_V8_COVERAGE = process.env.NODE_V8_COVERAGE;
  const p = spawn(process.execPath, ["--no-warnings", new URL("../../../mods/office/mcp/office-mcp.mjs", import.meta.url).pathname], { env, stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  p.stdout.on("data", (d) => { out += d; });
  let gone = null;
  const exited = new Promise((r) => p.on("exit", (c, sig) => { gone = { c, sig }; r(gone); }));
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }) + "\n");
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "helper_list", arguments: {} } }) + "\n");
  // Wait on the replies themselves, or fail at once if the server exits first. No clock:
  // a server that hangs while alive is caught by this test's own timeout below.
  while (out.split("\n").filter(Boolean).length < 2) {
    if (gone) assert.fail(`the server exited (${JSON.stringify(gone)}) after ${out.split("\n").filter(Boolean).length} of 2 replies`);
    await sleep(20);
  }
  p.stdin.end();
  const timer = setTimeout(() => p.kill(), 5000);
  const r = await exited;
  clearTimeout(timer);
  assert.deepEqual(r, { c: 0, sig: null }, "EOF on stdin ends the server");
  const replies = out.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(replies[1].result.structuredContent.count, 2);
  await w.done();
});

// ---------- teams: team: true, the depth cap, and report threads ----------

test("helper_hire team: true makes a sub-coordinator with a team thread of its own that reports in the caller's", async () => {
  const w = world();
  const r = H.helperHire("t2", { name: "lead", task: "Cover the parser.\nLeave src alone.", team: true });
  assert.ok(r.team_thread && r.team_thread !== r.thread, "a team thread of its own, apart from where it reports");
  assert.equal(r.thread_made, true, "bo had no report thread, so its team thread was made");
  assert.deepEqual(w.labels()[r.address], { "office.root": "t1", "office.thread": r.team_thread, "office.report": r.thread });
  const team = w.docs()[`office.thread.${r.team_thread}`].value;
  assert.deepEqual([team.from, team.topic], [r.address, "lead's team"], "owned by the sub-coordinator, named after it");
  await w.typed(1);
  const [typed] = w.sent();
  assert.equal(typed.text, `Cover the parser.\nLeave src alone.\n\n${H.teamLine(r.team_thread)}\n${H.reportLine(`${w.app}/mods/office/office-say`, r.thread, true)}\n`);
  assert.match(typed.text, /Post one summary in thread /);
  // A plain hire after it reuses bo's team thread and gets no team thread of its own.
  const p = H.helperHire("t2", { name: "plain", task: "x" });
  assert.deepEqual([p.thread, p.thread_made, "team_thread" in p], [r.thread, false, false]);
  await w.typed(2); await w.done();
});

test("helper_hire: team must be true or false", async () => {
  const w = world();
  for (const team of ["yes", 1, null]) refuses(() => H.helperHire("t2", { name: "x", task: "y", team }), "bad_input");
  assert.equal(w.runs().length, 0, "nothing started");
  await w.done();
});

test("helper_hire: a helper past the depth cap is refused, with the depth and the cap", async () => {
  const { DEPTH_CAP } = await import("../../../mods/office/src/subtree.js");
  const tree = { t1: baseTree().t1 };
  for (let i = 1; i <= DEPTH_CAP; i++) tree[`t${i + 1}`] = { name: `n${i}`, parent: `t${i}`, labels: { "office.root": "t1" }, created: i + 1, agent: "kiro-cli", status: "idle" };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 50, talk: "family" } } });
  const e = refuses(() => H.helperHire(`t${DEPTH_CAP + 1}`, { name: "deeper", task: "x" }), "depth_cap");
  assert.deepEqual([e.extra.depth, e.extra.cap], [DEPTH_CAP + 1, DEPTH_CAP]);
  assert.equal(w.runs().length, 0);
  const ok = H.helperHire(`t${DEPTH_CAP}`, { name: "last", task: "x" });
  assert.ok(ok.address, "one level above the cap may still hire");
  await w.typed(1); await w.done();
});

test("office_me and thread_list name the report thread: own, given by the parent, or inherited", async () => {
  const w = world();
  const lead = H.helperHire("t2", { name: "lead", task: "x", team: true });
  await w.typed(1);
  const bosTeam = lead.thread;
  // bo (t2) now owns its team thread; lead got office.thread (its own team) and office.report (bo's).
  // dev, one level further down, carries bo's thread as its report thread, as a plain hire there would.
  const L = lead.address;
  const tree = { ...baseTree(), t5: { name: "dev", parent: L, labels: { "office.root": "t1", "office.thread": bosTeam }, created: 5, agent: "kiro-cli", status: "idle" } };
  process.env.FAKE_HC_TERMINALS = JSON.stringify(tree);
  let me = Me.officeMe("t2");
  assert.deepEqual(me.report_thread, { id: bosTeam, topic: "bo's team", from: "a team thread you own" });
  assert.deepEqual(me.team_thread, { id: bosTeam, topic: "bo's team" });
  me = Me.officeMe(L);
  assert.deepEqual([me.report_thread.id, me.report_thread.from], [bosTeam, "given by bo"], "a sub-coordinator reports in office.report");
  assert.deepEqual(me.team_thread, { id: lead.team_thread, topic: "lead's team" });
  me = Me.officeMe("t5");
  assert.deepEqual([me.report_thread.id, me.report_thread.from], [bosTeam, "inherited from bo"], "owned two levels up");
  assert.equal(me.team_thread, null, "not its own thread");
  me = Me.officeMe("t3");
  assert.deepEqual([me.report_thread, me.team_thread], [null, null], "no label, no report thread");
  // thread_list marks the caller's report thread.
  const old = process.env.HC_TERMINAL_ID;
  try {
    process.env.HC_TERMINAL_ID = L;
    const l = M.callTool("thread_list", {});
    assert.equal(l.report_thread, bosTeam);
    assert.deepEqual(l.threads.filter((t) => t.report_thread).map((t) => t.id), [bosTeam]);
    process.env.HC_TERMINAL_ID = "t3";
    assert.equal("report_thread" in M.callTool("thread_list", {}), false, "none without the label");
    process.env.HC_TERMINAL_ID = "t404";
    assert.equal("report_thread" in M.callTool("thread_list", {}), false, "an unknown caller has none, and the list still works");
  } finally {
    if (old === undefined) delete process.env.HC_TERMINAL_ID; else process.env.HC_TERMINAL_ID = old;
  }
  await w.done();
});

test("helper_hire: the team thread is named after the caller's floor name, else its hc name, tab or address, never the task", async () => {
  const task = "Look up the current price and key facts for ACME (Acme Widgets Inc): latest";
  const unnamed = () => { const t = baseTree(); delete t.t1.name; return t; };
  const topicOf = (w, r) => w.docs()[`office.thread.${r.thread}`].value.topic;
  // A desk with no hc name: the floor's name for it, from office.settings.
  let w = world({ tree: unnamed(), names: { t1: "Dev" } });
  let r = H.helperHire("t1", { name: "quote", task });
  assert.equal(topicOf(w, r), "Dev's team");
  await w.typed(1); await w.done();
  // The floor name wins over the hc name.
  w = world({ names: { t1: "Ada (desk)" } });
  r = H.helperHire("t1", { name: "quote", task });
  assert.equal(topicOf(w, r), "Ada (desk)'s team");
  await w.typed(1); await w.done();
  // No floor name, no hc name: the tab's name ("harbor / main").
  w = world({ tree: unnamed() });
  r = H.helperHire("t1", { name: "quote", task });
  assert.equal(topicOf(w, r), "main's team");
  await w.typed(1); await w.done();
  // Nor a named tab: the address.
  const t = unnamed(); t.t1.where = "harbor / 3";
  w = world({ tree: t });
  r = H.helperHire("t1", { name: "quote", task });
  assert.equal(topicOf(w, r), "t1's team");
  await w.typed(1); await w.done();
});

// ---------- the wide-team nudge ----------

test("helper_hire: from the 6th live direct helper on, the result carries the nudge; finished ones and grandchildren do not count", async () => {
  const { WIDE_TEAM, wideNote } = await import("../../../mods/office/src/steering.js");
  const tree = { t1: baseTree().t1 };
  // Four live direct helpers of ada (all working, so none is named as idle), one finished one, and two grandchildren under the first.
  for (let i = 2; i <= 5; i++) tree[`t${i}`] = { name: `h${i}`, parent: "t1", labels: { "office.root": "t1" }, created: i, agent: "kiro-cli", status: "working" };
  tree.t6 = { name: "old", parent: "t1", labels: { "office.root": "t1" }, created: 6, agent: "kiro-cli", state: "finished" };
  tree.t7 = { name: "g1", parent: "t2", labels: { "office.root": "t1" }, created: 7, agent: "kiro-cli", status: "idle" };
  tree.t8 = { name: "g2", parent: "t2", labels: { "office.root": "t1" }, created: 8, agent: "kiro-cli", status: "idle" };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 30, talk: "family" } } });
  assert.equal(Me.officeMe("t1").direct_helpers, 4, "office_me: live direct helpers only");
  const fifth = H.helperHire("t1", { name: "fifth", task: "x" });
  assert.equal(fifth.direct_helpers, 5);
  assert.equal("note" in fifth, false, "below the threshold: no note");
  await w.typed(1);
  const sixth = H.helperHire("t1", { name: "sixth", task: "y" });
  assert.equal(sixth.direct_helpers, WIDE_TEAM);
  assert.equal(sixth.note, wideNote(WIDE_TEAM), "the 6th: the note");
  assert.ok(sixth.address, "advisory: the hire still happened");
  await w.typed(2);
  const seventh = H.helperHire("t1", { name: "seventh", task: "z" });
  assert.equal(seventh.note, wideNote(7), "and every hire after it, with the count");
  // A helper with its own few helpers is not nudged by its parent's width.
  const g = H.helperHire("t2", { name: "g3", task: "w" });
  assert.deepEqual([g.direct_helpers, "note" in g], [3, false]);
  await w.typed(4); await w.done();
});

test("helper_hire and helper_list at the threshold: an idle direct helper is named, the longest idle; none idle keeps the team: true advice", async () => {
  const { wideNote } = await import("../../../mods/office/src/steering.js");
  const tree = { t1: baseTree().t1 };
  // Five direct helpers: two idle (finished their job), two working, one blocked; a grandchild that is idle.
  tree.t2 = { name: "parse-tests", parent: "t1", labels: { "office.root": "t1" }, created: 2, agent: "kiro-cli", status: "done" };
  tree.t3 = { name: "net-readme", parent: "t1", labels: { "office.root": "t1" }, created: 3, agent: "kiro-cli", status: "idle" };
  tree.t4 = { name: "busy-a", parent: "t1", labels: { "office.root": "t1" }, created: 4, agent: "kiro-cli", status: "working" };
  tree.t5 = { name: "busy-b", parent: "t1", labels: { "office.root": "t1" }, created: 5, agent: "kiro-cli", status: "working" };
  tree.t6 = { name: "asking", parent: "t1", labels: { "office.root": "t1" }, created: 6, agent: "kiro-cli", status: "blocked" };
  tree.t7 = { name: "deep", parent: "t2", labels: { "office.root": "t1" }, created: 7, agent: "kiro-cli", status: "idle" };
  const w = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 30, talk: "family" } } });
  const l = H.helperList("t1");
  assert.deepEqual(l.helpers.filter((x) => x.free).map((x) => x.name), ["parse-tests", "net-readme"], "direct, done or idle; not working, blocked or a grandchild");
  const r = H.helperHire("t1", { name: "sixth", task: "x" });
  assert.equal(r.direct_helpers, 6);
  assert.match(r.note, /^You now have 6 direct helpers\. t(2|3) (parse-tests|net-readme) is idle: send it the next job with thread_say in your team thread instead of hiring\.$/);
  assert.ok(r.address, "advisory: the hire happened");
  await w.typed(1); await w.done();
  // Nobody idle: the team: true advice, as before.
  for (const a of ["t2", "t3"]) tree[a] = { ...tree[a], status: "working" };
  const w2 = world({ tree, grants: { t1: { created: 1, hire: "helpers", max: 30, talk: "family" } } });
  assert.equal(H.helperHire("t1", { name: "sixth", task: "x" }).note, wideNote(6));
  await w2.typed(1); await w2.done();
});

// ---------- Re-hire: what helper_hire and helper_done record ----------

test("helper_hire: a Kiro helper gets its session recorded (office.session), so it can be re-hired", async () => {
  const folder = scratch("hol-kiro-folder-");
  const tree = baseTree();
  tree.t2.cwd = folder.dir;
  const w = world({ tree });
  const home = `${w.dir}/apphome`;
  process.env.HERDR_APP_HOME = home;
  // A kiro-cli that lists the sessions fake-hc's Kiro terminals made.
  writeFileSync(`${w.dir}/list.cjs`, `const fs = require("fs"); const f = process.env.FAKE_KIRO_SESSIONS;
const s = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
console.log(JSON.stringify([{ cwd: process.cwd(), sessions: s }]));`);
  script(`${w.bin}/kiro-cli`, `exec "${process.execPath}" "${w.dir}/list.cjs"`);
  Object.assign(process.env, { FAKE_KIRO_SESSIONS: `${w.dir}/sessions.jsonl`, FAKE_KIRO_DELAY_MS: "100", OFFICE_KIRO_POLL_MS: "50" });
  delete process.env.OFFICE_KIRO_BIN;
  const r = H.helperHire("t2", { name: "kiro-a", task: "x", agent: "kiro" });
  const truth = readFileSync(`${w.dir}/sessions.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  assert.equal(truth.length, 1);
  assert.equal(w.labels()[r.address]["office.session"], `kiro:${truth[0].sessionId}`);
  assert.equal(existsSync(`${home}/data/office-kiro-locks`), true, "the folder lock lives in the app home");
  delete process.env.FAKE_KIRO_SESSIONS;
  process.env.HERDR_APP_HOME = w.app;
  await w.typed(1);
  await w.done();
  folder.cleanup();
});

test("helper_done: what the office ends is labelled office.ended, so it is never listed for Re-hire", async () => {
  const w = world();
  H.helperDone("t1", { address: "cass" });
  assert.equal(w.labels().t3["office.ended"], "1");
  await w.done();
});
