// Opening an artifact that lives on another machine (src/artifactfetch.js):
// its bytes are brought over with the stand-in hc (scripts/fake-hc.mjs), whose
// "machine" shares this computer's files, as hc 0.1.23 does them (exec keeps
// 8 MiB of stdout, file read about 8 MB a call with a lines note). A copy hit,
// eviction, paging, and each failure. Every name is invented; every folder is
// a temporary one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import * as F from "../../../mods/office/src/artifactfetch.js";

const FAKE = fileURLToPath(new URL("../../fake-hc.mjs", import.meta.url));
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

// A world: this computer's app home, the far machine's store, and an hc on PATH.
function world(t, env = {}) {
  const root = mkdtempSync(join(tmpdir(), "hol-artfetch-"));
  const home = join(root, "app-home");
  const far = join(root, "studio-store");
  const bin = join(root, "bin");
  const hcDir = join(root, "hc");
  for (const d of [home, far, bin, hcDir]) mkdirSync(d, { recursive: true });
  writeFileSync(join(bin, "hc"), `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "$@"\n`);
  chmodSync(join(bin, "hc"), 0o755);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = { PATH: `${bin}:/usr/bin:/bin`, FAKE_HC_DIR: hcDir, FAKE_HC_MACHINES: JSON.stringify(["studio"]), ...env };
  const w = {
    home, far,
    env: base,
    calls: () => (existsSync(join(hcDir, "hc-calls.log")) ? readFileSync(join(hcDir, "hc-calls.log"), "utf8").trim().split("\n").filter(Boolean) : []),
    // The mod's exec: a program in the app home (cwd), resolved on PATH.
    run: (cmd, args, o = {}) => new Promise((resolve, reject) => {
      const p = spawn(cmd, args, { cwd: o.cwd || home, env: w.env });
      let stdout = "";
      let stderr = "";
      p.stdout.on("data", (d) => (stdout += d));
      p.stderr.on("data", (d) => (stderr += d));
      p.on("error", reject);
      p.on("close", (code) => resolve({ code, stdout, stderr }));
    }),
    // A version stored on studio: its file there, and what the document says.
    version(id, n, name, buf, extra = {}) {
      const file = join(far, `${id}-v${n}-${name}`);
      writeFileSync(file, buf);
      return { n, name, abs: file, size: buf.length, sha: sha(buf), ...extra };
    },
    cached: (rel) => readFileSync(join(home, rel)),
  };
  return w;
}

const art = (id, kind) => ({ id, kind, title: id });

test("cachePaths, chunks, parseMeta, evictions, linesNote", () => {
  assert.deepEqual(F.cachePaths("studio", "ar-1", 2, "notes.md"), { dir: "data/office-remote/studio/ar-1-v2", file: "data/office-remote/studio/ar-1-v2/notes.md", part: "data/office-remote/studio/ar-1-v2/.part", meta: "data/office-remote/studio/ar-1-v2/.meta" });
  assert.equal(F.cachePaths("studio", "ar-1", 1, "../../x").file, "data/office-remote/studio/ar-1-v1/__.._x", "a name cannot climb out");
  assert.equal(F.cachePaths("stu dio", "ar-1", 1, "x"), null);
  assert.equal(F.cachePaths("studio", "../ar", 1, "x"), null);
  assert.equal(F.cachePaths("studio", "ar-1", 0, "x"), null);
  assert.equal(F.cachePaths("studio", "ar-1", 1, "").file.endsWith("/file"), true);
  assert.deepEqual(F.chunks(7, 3), [{ off: 0, len: 3 }, { off: 3, len: 3 }, { off: 6, len: 1 }]);
  assert.deepEqual(F.chunks(0, 3), []);
  const meta = F.parseMeta("data/office-remote/studio/ar-1-v1 10 5\njunk\n/etc/x 1 1\ndata/office-remote/studio/ar-2-v3 20 1\n");
  assert.deepEqual(meta.map((m) => m.dir), ["data/office-remote/studio/ar-1-v1", "data/office-remote/studio/ar-2-v3"]);
  assert.deepEqual(F.evictions(meta, 10, 40), [], "fits");
  assert.deepEqual(F.evictions(meta, 25, 40), ["data/office-remote/studio/ar-2-v3"], "the least recently opened first");
  assert.deepEqual(F.evictions(meta, 35, 40), ["data/office-remote/studio/ar-2-v3", "data/office-remote/studio/ar-1-v1"]);
  assert.deepEqual(F.evictions(meta, 30, 40, "data/office-remote/studio/ar-1-v1"), ["data/office-remote/studio/ar-2-v3"], "never the one being fetched");
  assert.equal(F.evictions(meta, 41, 40), null, "bigger than the whole cache");
  assert.deepEqual(F.linesNote("[hc] lines 1-102300 of 157895\n"), { last: 102300, total: 157895 });
  assert.equal(F.linesNote(""), null);
  assert.equal(F.progressWords({ done: 1048576, total: 3145728 }), "1.0 MB of 3.0 MB");
  assert.equal(F.progressWords({ done: 1, total: 10 }), "", "small: no numbers");
  assert.equal(F.progressWords(null), "");
});

test("markdown comes over with hc file read, byte for byte, into this computer's copies", async (t) => {
  const w = world(t);
  const text = Buffer.from("# Notes from Bo\n\n- a tab\there\r\n- no newline at the end ✓");
  const ver = w.version("ar-md1", 1, "notes.md", text);
  const progress = [];
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-md1", "markdown"), ver, onProgress: (p) => progress.push(p), now: 1000 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.hit, false);
  assert.equal(r.rel, "data/office-remote/studio/ar-md1-v1/notes.md");
  assert.deepEqual(w.cached(r.rel), text);
  assert.deepEqual(progress.at(-1), { done: text.length, total: text.length });
  assert.ok(w.calls().includes("file --on studio"), "hc file read --on studio");
  assert.ok(!w.calls().includes("exec --on studio"), "no exec for text");
  // The second open is a copy hit: nothing is asked of studio.
  const before = w.calls().length;
  const again = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-md1", "markdown"), ver, now: 2000 });
  assert.deepEqual([again.ok, again.hit, again.rel], [true, true, r.rel]);
  assert.equal(w.calls().length, before);
  assert.match(readFileSync(join(w.home, "data/office-remote/studio/ar-md1-v1/.meta"), "utf8"), / 2000\n$/, "touched: recently opened");
});

test("long text comes in pages (file read's lines note), and a line too long for it comes as bytes", async (t) => {
  const w = world(t, { FAKE_HC_READ_CAP: "1000" });
  const lines = Array.from({ length: 300 }, (_, i) => `line ${i} ${"x".repeat(20)}\n`).join("");
  const ver = w.version("ar-long", 1, "log.txt", Buffer.from(lines));
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-long", "text"), ver });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(w.cached(r.rel).toString(), lines);
  assert.ok(w.calls().filter((c) => c === "file --on studio").length > 5, "several pages");
  const one = w.version("ar-oneline", 1, "min.js", Buffer.from(`${"y".repeat(3000)}\n`));
  const r2 = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-oneline", "code"), ver: one });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(w.cached(r2.rel).length, 3001);
  assert.ok(w.calls().includes("exec --on studio"), "fell back to bytes");
});

test("an image comes as base64 pieces with hc exec, checked against its size and sha256", async (t) => {
  const w = world(t);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), Buffer.alloc(10000, 7)]);
  const ver = w.version("ar-pic", 2, "shot.png", png);
  const progress = [];
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-pic", "image"), ver, chunk: 4096, onProgress: (p) => progress.push(p.done) });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(w.cached(r.rel), png);
  assert.deepEqual(progress, [0, 4096, 8192, png.length], "one step per piece");
  assert.ok(!existsSync(join(w.home, "data/office-remote/studio/ar-pic-v2/.part")), "no part file left");
});

test("hc exec's output cap is caught: a piece cut short is not kept", async (t) => {
  const w = world(t, { FAKE_HC_EXEC_CAP: "1000" });
  const bin = Buffer.alloc(9000, 3);
  const ver = w.version("ar-bin", 1, "blob.bin", bin);
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-bin", "file"), ver, chunk: 4096 });
  assert.equal(r.ok, false);
  assert.equal(r.error.kind, "damaged");
  assert.ok(!existsSync(join(w.home, "data/office-remote/studio/ar-bin-v1")), "nothing kept");
});

test("a wrong checksum is not kept", async (t) => {
  const w = world(t);
  const ver = { ...w.version("ar-sum", 1, "a.txt", Buffer.from("hello\n")), sha: "0".repeat(64) };
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-sum", "file"), ver });
  assert.deepEqual([r.ok, r.error.kind], [false, "damaged"]);
  assert.match(r.error.message, /didn't match/);
});

test("eviction: the least recently opened copies go to make room; one bigger than the cap is refused", async (t) => {
  const w = world(t);
  const a = w.version("ar-a", 1, "a.bin", Buffer.alloc(400, 1));
  const b = w.version("ar-b", 1, "b.bin", Buffer.alloc(400, 2));
  const c = w.version("ar-c", 1, "c.bin", Buffer.alloc(400, 3));
  assert.equal((await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-a", "file"), ver: a, cap: 1000, now: 1 })).ok, true);
  assert.equal((await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-b", "file"), ver: b, cap: 1000, now: 2 })).ok, true);
  // Opening a again makes b the oldest.
  assert.equal((await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-a", "file"), ver: a, cap: 1000, now: 3 })).hit, true);
  assert.equal((await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-c", "file"), ver: c, cap: 1000, now: 4 })).ok, true);
  const kept = readdirSync(join(w.home, "data/office-remote/studio")).sort();
  assert.deepEqual(kept, ["ar-a-v1", "ar-c-v1"]);
  const big = w.version("ar-big", 1, "big.bin", Buffer.alloc(1200, 4));
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-big", "file"), ver: big, cap: 1000 });
  assert.deepEqual([r.ok, r.error.kind], [false, "too_big"]);
  assert.match(r.error.message, /at most 0 MB|at most \d+ MB/);
  assert.deepEqual(readdirSync(join(w.home, "data/office-remote/studio")).sort(), ["ar-a-v1", "ar-c-v1"], "nothing evicted for one that can never fit");
});

test("a machine that cannot be reached", async (t) => {
  const w = world(t, { FAKE_HC_DOWN: JSON.stringify(["studio"]) });
  const ver = w.version("ar-down", 1, "x.md", Buffer.from("x\n"));
  for (const kind of ["markdown", "image"]) {
    const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-down", kind), ver });
    assert.deepEqual([r.ok, r.error.kind], [false, "unreachable"], kind);
    assert.match(r.error.title, /Can't reach studio/);
  }
  assert.ok(!existsSync(join(w.home, "data/office-remote/studio/ar-down-v1")), "nothing left half made");
  // The mod's exec rejects outright when it cannot run at all.
  const r = await F.fetchVersion({ run: () => Promise.reject(new Error("no")), machine: "studio", art: art("ar-down", "file"), ver });
  assert.equal(r.ok, false);
});

test("a version whose file is gone there, and one with no stored path", async (t) => {
  const w = world(t);
  const ver = { n: 1, name: "gone.md", abs: join(w.far, "not-there.md"), size: 3, sha: "" };
  for (const kind of ["markdown", "image"]) {
    const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-gone", kind), ver });
    assert.deepEqual([r.ok, r.error.kind], [false, "gone"], kind);
    assert.match(r.error.title, /no longer on studio/);
  }
  const r = await F.fetchVersion({ run: w.run, machine: "studio", art: art("ar-np", "file"), ver: { n: 1, name: "x", size: 1 } });
  assert.deepEqual([r.ok, r.error.kind], [false, "no_path"]);
  const bad = await F.fetchVersion({ run: w.run, machine: "stu dio", art: art("ar-x", "file"), ver });
  assert.deepEqual([bad.ok, bad.error.kind], [false, "failed"]);
});

test("failure words and classify", () => {
  for (const kind of ["unreachable", "gone", "removed", "too_big", "damaged", "no_path", "failed", "other"]) {
    const f = F.failure(kind, "studio", "detail");
    assert.equal(f.kind, kind);
    assert.ok(f.title && f.message, kind);
  }
  assert.match(F.failure("unreachable", null).title, /that machine/);
  assert.equal(F.classify(null), "failed");
  assert.equal(F.classify({ code: 66 }), "gone");
  assert.equal(F.classify({ code: 71 }), "damaged");
  assert.equal(F.classify({ code: 4, stderr: "" }), "unreachable");
  assert.equal(F.classify({ code: 1, stderr: '{"error":{"kind":"machine_unreachable"}}' }), "unreachable");
  assert.equal(F.classify({ code: 2, stderr: "x" }), "failed");
});
