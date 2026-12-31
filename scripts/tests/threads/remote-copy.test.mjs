// remote-copy.mjs: the office's copy on another machine, made from the files on
// disk, staged and checked before it is used. Against fake-hc in this process; the
// made-up machine "studio" shares this computer's files, so its folder is a temp one.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, cpSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const { fakeHc } = await import(new URL("../../fake-hc.mjs", import.meta.url).href);
const { setTransport } = await import("../../../mods/office/mcp/office-core.mjs");
setTransport((args, opts = {}) => fakeHc(args, { input: opts.input ?? "", env: process.env }));
const RC = await import("../../../mods/office/mcp/remote-copy.mjs");
const RM = await import("../../../mods/office/src/remote.js");

const MOD = fileURLToPath(new URL("../../../mods/office/", import.meta.url));
const boxes = [];
after(() => { for (const b of boxes) rmSync(b, { recursive: true, force: true }); });

// A world: a fake core folder, the office files as a checkout has them (a copy, so
// a test can change them), and the machine's data folder.
function world() {
  const box = mkdtempSync(join(tmpdir(), "hol-rcopy-"));
  boxes.push(box);
  const mod = join(box, "checkout/mods/office");
  mkdirSync(mod, { recursive: true });
  for (const f of RM.copyFiles((p) => (existsSync(join(MOD, p)) ? readFileSync(join(MOD, p), "utf8") : null)).files) {
    mkdirSync(join(mod, f, ".."), { recursive: true });
    cpSync(join(MOD, f), join(mod, f));
  }
  mkdirSync(join(box, "core"));
  writeFileSync(join(box, "core/docs.json"), "{}");
  Object.assign(process.env, { FAKE_HC_DIR: join(box, "core"), FAKE_HC_MACHINES: JSON.stringify(["studio"]), FAKE_HC_TERMINALS: "{}" });
  delete process.env.FAKE_HC_WRITE_FAIL_AT;
  const root = join(box, "studio/.local/share/herdr-office");
  const copy = (o = {}) => RC.remoteCopy({ machine: "studio", node: process.execPath, root, dir: mod, ...o });
  const say = (args) => spawnSync(join(root, "office-say"), args, { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: box } });
  const current = () => readFileSync(join(root, "current"), "utf8").trim();
  const resetWrites = () => rmSync(join(box, "core/writes.count"), { force: true });
  return { box, mod, root, copy, say, current, resetWrites };
}

test("copyFiles follows the imports from the files themselves, and finds what is missing or outside", () => {
  const files = { "mcp/a.mjs": 'import "./b.mjs"; import x from "../src/c.js"; const u = new URL("./d.mjs", import.meta.url);', "mcp/b.mjs": "", "src/c.js": 'import("./c.js")', "mcp/d.mjs": "", "x": "" };
  const r = RM.copyFiles((f) => files[f] ?? null, ["mcp/a.mjs"], ["x"]);
  assert.deepEqual(r.files, ["mcp/a.mjs", "mcp/b.mjs", "mcp/d.mjs", "src/c.js", "x"]);
  assert.deepEqual([r.missing, r.outside], [[], []]);
  const bad = RM.copyFiles((f) => ({ "mcp/a.mjs": 'import "./gone.js"; import "../../up.js";' })[f] ?? null, ["mcp/a.mjs"], ["y"]);
  assert.deepEqual(bad.missing, ["mcp/gone.js", "y"]);
  assert.deepEqual(bad.outside, ["mcp/a.mjs -> ../../up.js"]);
  assert.equal(RM.joinPath("mcp/a.mjs", "../src/./c.js"), "src/c.js");
  assert.equal(RM.joinPath("a.mjs", "../x.js"), null);
  // In this checkout it is exactly REMOTE_FILES.
  const here = RM.copyFiles((f) => (existsSync(join(MOD, f)) ? readFileSync(join(MOD, f), "utf8") : null));
  assert.deepEqual(here.files, [...RM.REMOTE_FILES].sort());
});

test("parseCheck and needsCopy: a matching stamp with a missing file is copied again", () => {
  const have = RM.parseCheck("stamp\t1.6.0.s2.f2 abc\n\ncurrent\t1.6.0.s2.f2\n\nmissing\tsrc/rehire.js\n");
  assert.deepEqual(have, { stamp: "1.6.0.s2.f2 abc", current: "1.6.0.s2.f2", missing: ["src/rehire.js"] });
  assert.equal(RM.needsCopy(have, "1.6.0.s2.f2 abc", "1.6.0.s2.f2"), true);
  assert.equal(RM.needsCopy({ ...have, missing: [] }, "1.6.0.s2.f2 abc", "1.6.0.s2.f2"), false);
  assert.equal(RM.needsCopy({ ...have, missing: [] }, "1.6.0.s2.f2 new", "1.6.0.s2.f2"), true);
  assert.equal(RM.needsCopy({ ...have, missing: [], current: "1.5.0.s2.f2" }, "1.6.0.s2.f2 abc", "1.6.0.s2.f2"), true);
  assert.equal(RM.nothingThere(RM.parseCheck("stamp\t\ncurrent\t\n")), true);
  assert.equal(RM.nothingThere(have), false);
  assert.deepEqual(RM.parseCheck(null), { stamp: "", current: "", missing: [] });
});

test("the old-list, new-files case: a file only the new code imports is copied, and the copy starts", () => {
  const w = world();
  // A new module that office-say.mjs imports and the running code's REMOTE_FILES has never heard of.
  writeFileSync(join(w.mod, "src/brand-new.js"), "export const NEW = 1;\n");
  const say = join(w.mod, "mcp/office-say.mjs");
  const text = readFileSync(say, "utf8");
  const nl = text.startsWith("#!") ? text.indexOf("\n") + 1 : 0;
  writeFileSync(say, `${text.slice(0, nl)}import "../src/brand-new.js";\n${text.slice(nl)}`);
  assert.equal(RM.REMOTE_FILES.includes("src/brand-new.js"), false);
  const r = w.copy();
  assert.equal(r.state, "ok", r.error);
  assert.equal(r.copied, true);
  assert.equal(r.had, "none");
  const inst = join(w.root, r.version, "mods/office");
  assert.equal(readFileSync(join(inst, "src/brand-new.js"), "utf8"), "export const NEW = 1;\n");
  for (const f of RC.copyPlan(w.mod).files) assert.ok(existsSync(join(inst, f)), f);
  assert.equal(w.current(), r.version);
  assert.equal(readFileSync(join(w.root, r.version, ".stamp"), "utf8").trim(), r.stamp);
  const help = w.say(["help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /Threads/);
  assert.deepEqual(readdirSync(w.root).filter((f) => f.startsWith(".")), [], "no staging folder left");
  assert.ok(help.stdout.includes(`${join(w.root, r.version)}/mods/office/office-say`), "it tells agents its own path");
  // The stable launcher with no version to run says so.
  writeFileSync(join(w.root, "current"), "9.9.9\n");
  const gone = w.say(["help"]);
  assert.equal(gone.status, 127);
  assert.match(gone.stderr, /no office install/);
  writeFileSync(join(w.root, "current"), `${r.version}\n`);
  // Again with nothing changed: nothing is copied.
  const again = w.copy();
  assert.deepEqual([again.state, again.copied, again.had], ["ok", false, "ok"]);
});

test("a copy that fails halfway leaves the old copy in use", () => {
  const w = world();
  const first = w.copy();
  assert.equal(first.state, "ok", first.error);
  const oldStamp = readFileSync(join(w.root, first.version, ".stamp"), "utf8").trim();
  // The files change, and the connection drops on the 5th write of the new copy.
  writeFileSync(join(w.mod, "src/hire.js"), `${readFileSync(join(w.mod, "src/hire.js"), "utf8")}\n// changed\n`);
  w.resetWrites();
  process.env.FAKE_HC_WRITE_FAIL_AT = "5";
  const r = w.copy();
  delete process.env.FAKE_HC_WRITE_FAIL_AT;
  assert.equal(r.state, "error");
  assert.match(r.error, /could not write/);
  assert.notEqual(r.stamp, oldStamp);
  assert.equal(w.current(), first.version, "current still names the working copy");
  assert.equal(readFileSync(join(w.root, first.version, ".stamp"), "utf8").trim(), oldStamp, "the working copy is untouched");
  assert.doesNotMatch(readFileSync(join(w.root, first.version, "mods/office/src/hire.js"), "utf8"), /changed/);
  assert.deepEqual(readdirSync(w.root).filter((f) => f.startsWith(".")), [], "the staging folder was removed");
  assert.equal(w.say(["help"]).status, 0);
  // Once the connection is back, the new copy goes in.
  const next = w.copy();
  assert.deepEqual([next.state, next.copied, next.had], ["ok", true, "old"]);
  assert.match(readFileSync(join(w.root, next.version, "mods/office/src/hire.js"), "utf8"), /changed/);
});

test("a file missing under a matching stamp is copied again (self-heal)", () => {
  const w = world();
  const first = w.copy();
  rmSync(join(w.root, first.version, "mods/office/src/rehire.js"));
  assert.notEqual(w.say(["help"]).status, 0, "the copy is broken");
  const r = w.copy();
  assert.deepEqual([r.state, r.copied, r.had], ["ok", true, "partial"]);
  assert.ok(existsSync(join(w.root, first.version, "mods/office/src/rehire.js")));
  assert.equal(w.say(["help"]).status, 0);
});

test("a copy that does not check out is never used", () => {
  const w = world();
  const first = w.copy();
  writeFileSync(join(w.mod, "mod.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(w.mod, "mod.json"), "utf8")), note: "changed" }));
  // A node there that fails without a word, and one that is not there at all (the
  // shell says so on stderr). Made here, so the result is the same on every system
  // (/bin/false is missing on macOS).
  const silent = join(w.box, "silent-node");
  writeFileSync(silent, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  for (const [node, said] of [[silent, /did not check out: no answer$/], [join(w.box, "no-such-node"), /did not check out: .*no-such-node/]]) {
    const r = w.copy({ node });
    assert.equal(r.state, "error");
    assert.match(r.error, said);
    assert.equal(w.current(), first.version);
    assert.equal(w.say(["help"]).status, 0);
    assert.deepEqual(readdirSync(w.root).filter((f) => f.startsWith(".")), []);
  }
});

test("incomplete files here, or a machine that can't be asked, copy nothing", () => {
  const w = world();
  rmSync(join(w.mod, "src/rehire.js"));
  const r = w.copy();
  assert.equal(r.state, "error");
  assert.match(r.error, /incomplete: no src\/rehire.js/);
  assert.equal(existsSync(w.root), false);
  const w2 = world();
  const far = RC.remoteCopy({ machine: "nowhere", node: process.execPath, root: w2.root, dir: w2.mod });
  assert.equal(far.state, "error");
  assert.match(far.error, /could not ask the machine/);
});

// Each step after the check can fail on the far side. A stub run fails exactly one
// (the rest go to the fake hc), and the error names the step.
test("each copy step that fails is named in the error; before the swap the staging folder goes, after it the old copy is still current", () => {
  const via = (args, opts = {}) => fakeHc(args, { input: opts.input ?? "", env: process.env });
  const failing = (match, answer = { status: 1, stdout: "", stderr: "first line\nquota exceeded\n" }) => (args, opts) => (match(args) ? answer : via(args, opts));
  const isWrite = (end) => (a) => a[0] === "file" && a[1] === "write" && String(a.at(-1)).endsWith(end);
  const isExec = (word) => (a) => a[0] === "exec" && a.includes(word);
  const cases = [
    [isWrite("/.node"), /^could not write \.node: quota exceeded$/, true],
    [(a) => isExec("chmod")(a) && a.some((x) => String(x).includes("/.stage-")), /^could not make the launchers executable: quota exceeded$/, true],
    [isExec("office-swap"), /^could not put the new copy in place: quota exceeded$/, true],
    [(a) => isWrite("/office-say")(a) && !a.some((x) => String(x).includes("/.stage-")), /^could not write office-say: quota exceeded$/, false],
    [(a) => isExec("chmod")(a) && !a.some((x) => String(x).includes("/.stage-")), /^could not make the launcher executable: quota exceeded$/, false],
  ];
  for (const [match, error, staged] of cases) {
    const w = world();
    const r = w.copy({ run: failing(match) });
    assert.equal(r.state, "error", String(error));
    assert.match(r.error, error);
    assert.equal(r.had, "none");
    if (staged) assert.deepEqual(existsSync(w.root) ? readdirSync(w.root).filter((f) => f.startsWith(".stage")) : [], [], `${error}: the staging folder was removed`);
  }
  // No answer at all, or an empty one, reads "no answer".
  const w = world();
  assert.match(w.copy({ run: failing(isExec("office-swap"), null) }).error, /^could not put the new copy in place: no answer$/);
  const w2 = world();
  assert.match(w2.copy({ run: failing(isExec("office-swap"), { status: 1, stdout: "", stderr: "" }) }).error, /: no answer$/);
});

test("copyPlan: a mod.json without a usable version counts as version 0", () => {
  for (const text of ["not json {", JSON.stringify({ name: "office" }), JSON.stringify({ version: "!!!" })]) {
    const w = world();
    writeFileSync(join(w.mod, "mod.json"), text);
    const plan = RC.copyPlan(w.mod);
    assert.equal(plan.error, undefined, text);
    assert.equal(plan.version, RC.copyPlan(w.mod).version);
    assert.match(plan.version, /^0(\.|$)/, `${text}: ${plan.version}`);
  }
});
