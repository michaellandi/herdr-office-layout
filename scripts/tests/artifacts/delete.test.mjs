// The person deleting an artifact (src/artifactdelete.js): what the confirm
// offers, the same core path as artifact_delete run as "you" (any artifact the
// office shows, a version or all of it, a link), the chip afterwards, and an
// artifact on another machine deleted there through that machine's office-say
// with its cached copy dropped here, or refused when the machine cannot be
// reached. The far machine is the stand-in hc (scripts/fake-hc.mjs). Every name
// is invented; every folder is a temporary one.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { artifactCore, useArt, inProcess } from "./fixtures.mjs";
import * as D from "../../../mods/office/src/artifactdelete.js";
import * as U from "../../../mods/office/src/artifactui.js";

await inProcess();
const C = await import("../../../mods/office/mcp/artifact-core.mjs");
const FAKE = fileURLToPath(new URL("../../fake-hc.mjs", import.meta.url));

const cores = [];
const fresh = (me = "t1") => {
  const art = artifactCore();
  cores.push(art);
  return useArt(art, me);
};
after(async () => { for (const c of cores) await c.cleanup(); });

describe("what the confirm offers", () => {
  const v = (n, pruned) => ({ n, name: "a.txt", ...(pruned ? { pruned: true } : {}) });
  test("one version, a link and an unknown artifact: just Delete; several versions: this one or all", () => {
    assert.deepEqual(D.deleteChoices({ kind: "text", versions: [v(1)] }).map((c) => c.id), ["delete"]);
    assert.deepEqual(D.deleteChoices({ kind: "link", versions: [v(1), v(2)] }).map((c) => c.id), ["delete"]);
    assert.deepEqual(D.deleteChoices(null).map((c) => c.id), ["delete"]);
    assert.deepEqual(D.deleteChoices({ kind: "text", versions: [v(1, true), v(2)] }).map((c) => c.id), ["delete"], "a removed version does not count");
    const two = D.deleteChoices({ kind: "markdown", versions: [v(1), v(2)] });
    assert.deepEqual(two.map((c) => c.id), ["version", "all"]);
    assert.equal(D.choiceLabel(two[0], 2), "This version (v2)");
    assert.equal(D.choiceLabel(two[1], 2), "All versions");
  });
  test("the arguments for office-say, as the person", () => {
    assert.deepEqual(D.deleteArgs({ id: "ar-a", scope: "all" }), ["artifact", "rm", "ar-a", "--from", "you"]);
    assert.deepEqual(D.deleteArgs({ id: "ar-a", scope: "version", version: 2 }), ["artifact", "rm", "ar-a", "--version", "2", "--from", "you"]);
    assert.deepEqual(D.deleteArgs({ id: "ar-a", scope: "version", version: null }), ["artifact", "rm", "ar-a", "--from", "you"]);
  });
});

describe("the person deletes through the core, as artifact_delete does", () => {
  test("any artifact the office shows, not only their own: one version, then all of it", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Limits", text: "one" });
    C.put("t1", { id: r.id, text: "two" });
    assert.deepEqual(art.files(r.id), ["v1", "v1/limits.txt", "v2", "v2/limits.txt"]);
    const out = C.remove("you", { id: r.id, version: 2 });
    assert.equal(out.removed, "version 2");
    assert.equal(out.versions_left, 1);
    assert.deepEqual(art.files(r.id), ["v1", "v1/limits.txt"], "its file went");
    assert.equal(C.remove("you", { id: r.id }).removed, "the artifact");
    assert.deepEqual(art.files(r.id), [], "every file went");
    const entry = art.index().find((e) => e.id === r.id);
    assert.equal(entry.gone, "deleted", "a tombstone is left");
    assert.equal(art.doc(r.id).gone, "deleted");
  });
  test("a link, and the agents' own rule is unchanged", () => {
    const art = fresh();
    const link = C.put("t1", { title: "Design", url: "https://example.com/d" });
    assert.throws(() => C.remove("t5", { id: link.id }), (e) => e.code === "not_author" || e.code === "unknown_artifact");
    assert.equal(C.remove("you", { id: link.id }).removed, "the artifact");
    assert.equal(art.index().find((e) => e.id === link.id).gone, "deleted");
  });
  test("the chip of a deleted artifact says deleted, and the list no longer shows it", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Limits", text: "x" });
    C.remove("you", { id: r.id });
    const entry = art.index().find((e) => e.id === r.id);
    const chip = U.chipOf({ id: r.id, v: 1 }, entry);
    assert.equal(chip.state, "gone");
    assert.equal(chip.line, "deleted");
    assert.deepEqual(U.listRows(art.index()), []);
    assert.equal(U.badgeCount(art.index(), { at: 0 }), 0);
    assert.equal(U.chipOf({ id: "ar-x", v: 1 }, { ...entry, gone: "expired" }).line, "expired");
  });
});

// The far machine and this computer's app home, with an hc on PATH (as fetch.test.mjs does).
function world(t, env = {}) {
  const root = mkdtempSync(join(tmpdir(), "hol-artdel-"));
  const home = join(root, "app-home");
  const bin = join(root, "bin");
  const hcDir = join(root, "hc");
  for (const d of [home, bin, hcDir]) mkdirSync(d, { recursive: true });
  writeFileSync(join(bin, "hc"), `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
  chmodSync(join(bin, "hc"), 0o755);
  // The office-say on "studio": it records what it was asked and answers as set.
  const say = join(root, "office-say");
  writeFileSync(say, `echo "$@" >> "${root}/say.log"\n${env.SAY_BODY || "exit 0"}\n`);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = { PATH: `${bin}:/usr/bin:/bin`, FAKE_HC_DIR: hcDir, FAKE_HC_MACHINES: JSON.stringify(["studio"]), ...env };
  const exec = (cmd, args, o = {}) => new Promise((resolve, reject) => {
    // `on` goes through hc exec, as the mod's exec does for a machine.
    const [c, a] = o.on ? ["hc", ["exec", "--on", o.on, "--", cmd, ...args]] : [cmd, args];
    const p = spawn(c, a, { cwd: o.cwd || home, env: base });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", reject);
    p.on("close", (code) => resolve({ code, stdout, stderr }));
  });
  return { root, home, say, run: exec, runHere: (c, a, o = {}) => exec(c, a, { ...o, cwd: home }), log: () => (existsSync(join(root, "say.log")) ? readFileSync(join(root, "say.log"), "utf8") : "") };
}

const doc = { id: "ar-far1", kind: "markdown", title: "Far limits", versions: [{ n: 1, name: "far.md" }, { n: 2, name: "far.md" }] };
const cacheOf = (w, n) => join(w.home, "data/office-remote/studio", `ar-far1-v${n}`);
const cache = (w, n) => {
  mkdirSync(cacheOf(w, n), { recursive: true });
  writeFileSync(join(cacheOf(w, n), "far.md"), "x");
};

describe("an artifact on another machine", () => {
  test("it is deleted there through that machine's office-say, as the person, and its cached copies go", async (t) => {
    const w = world(t);
    cache(w, 1);
    cache(w, 2);
    const r = await D.deleteArtifact({ run: w.run, runHere: w.runHere, machine: "studio", say: w.say, art: doc, scope: "all" });
    assert.deepEqual(r, { ok: true });
    assert.equal(w.log().trim(), `artifact rm ar-far1 --from you`);
    assert.ok(!existsSync(cacheOf(w, 1)) && !existsSync(cacheOf(w, 2)), "both cached copies were dropped");
  });
  test("one version: only its copy is dropped", async (t) => {
    const w = world(t);
    cache(w, 1);
    cache(w, 2);
    const r = await D.deleteArtifact({ run: w.run, runHere: w.runHere, machine: "studio", say: w.say, art: doc, scope: "version", version: 2 });
    assert.equal(r.ok, true);
    assert.equal(w.log().trim(), "artifact rm ar-far1 --version 2 --from you");
    assert.ok(existsSync(cacheOf(w, 1)) && !existsSync(cacheOf(w, 2)));
  });
  test("a machine that cannot be reached: a clear error, nothing deleted, the cached copy kept", async (t) => {
    const w = world(t, { FAKE_HC_DOWN: JSON.stringify(["studio"]) });
    cache(w, 1);
    const r = await D.deleteArtifact({ run: w.run, runHere: w.runHere, machine: "studio", say: w.say, art: doc, scope: "all" });
    assert.equal(r.error.kind, "unreachable");
    assert.match(r.error.message, /Can't reach studio.*nothing was deleted/);
    assert.equal(w.log(), "", "office-say was never run");
    assert.ok(existsSync(cacheOf(w, 1)));
    const down = await D.deleteArtifact({ run: () => Promise.reject(new Error("no route")), machine: "studio", say: w.say, art: doc, scope: "all" });
    assert.equal(down.error.kind, "unreachable", "a run that cannot start is the machine not answering");
  });
  test("a machine the office is not set up on, and an office-say that fails", async (t) => {
    const w = world(t);
    const none = await D.deleteArtifact({ run: w.run, runHere: w.runHere, machine: "studio", say: null, art: doc, scope: "all" });
    assert.equal(none.error.kind, "no_tools");
    assert.match(none.error.message, /not set up on studio/);
    const bad = world(t, { SAY_BODY: "echo 'office-say: bad_input: it broke' >&2; exit 1" });
    cache(bad, 1);
    const r = await D.deleteArtifact({ run: bad.run, runHere: bad.runHere, machine: "studio", say: bad.say, art: doc, scope: "all" });
    assert.equal(r.error.kind, "failed");
    assert.match(r.error.message, /Could not delete it on studio \(bad_input: it broke\)/);
    assert.ok(existsSync(cacheOf(bad, 1)), "a failed delete drops nothing");
  });
  test("already gone there is the result that was wanted: the cached copy goes", async (t) => {
    const w = world(t, { SAY_BODY: "echo 'office-say: unknown_artifact: no artifact ar-far1 that you can see' >&2; exit 1" });
    cache(w, 1);
    const r = await D.deleteArtifact({ run: w.run, runHere: w.runHere, machine: "studio", say: w.say, art: doc, scope: "all" });
    assert.deepEqual(r, { ok: true, already: true });
    assert.ok(!existsSync(cacheOf(w, 1)));
  });
  test("on this computer nothing is cached here to drop, and no machine is named", async (t) => {
    const w = world(t);
    let seen = null;
    const run = (cmd, args, o) => { seen = { cmd, args, on: o.on }; return Promise.resolve({ code: 0, stdout: "", stderr: "" }); };
    const r = await D.deleteArtifact({ run, machine: null, say: "/app/mods/office/office-say", art: doc, scope: "all" });
    assert.equal(r.ok, true);
    assert.deepEqual(seen, { cmd: "sh", args: ["/app/mods/office/office-say", "artifact", "rm", "ar-far1", "--from", "you"], on: undefined });
    assert.deepEqual(D.cacheDirs(null, doc, "all"), []);
    assert.deepEqual(D.cacheDirs("studio", doc, "version", 1), ["data/office-remote/studio/ar-far1-v1"]);
    assert.equal(w.log(), "");
  });
  test("each failure in words, and a stray result is still an error", () => {
    assert.match(D.failureWords("gone"), /already gone/);
    assert.match(D.failureWords("nonsense"), /Could not delete it/);
    assert.equal(D.classifyDelete(null, "studio").error.kind, "unreachable");
    assert.equal(D.classifyDelete({ code: 127, stderr: "sh: not found" }, "studio").error.kind, "no_tools");
    assert.equal(D.classifyDelete({ code: 0 }, null).ok, true);
  });
});
