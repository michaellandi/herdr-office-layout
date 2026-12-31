// Where artifacts are stored: the order the folder is chosen in (env, private
// core, the space's folder, the default, the built-in one), artifacts made
// before a change staying readable where they are, and a folder that cannot be
// written refusing with a clear code and writing nothing. Settings are read
// from office.settings (settingsdoc.js), as the MCP server reads them.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { artifactCore, useArt, inProcess } from "./fixtures.mjs";
import { settingsDoc } from "../threads/fixtures.mjs";
import { settingsValue, fromSettings, machineSettings } from "../../../mods/office/src/settingsdoc.js";

await inProcess();
const C = await import("../../../mods/office/mcp/artifact-core.mjs");

const cores = [];
const made = [];
const folder = (name) => {
  const dir = mkdtempSync(join(tmpdir(), `hol-artfolder-${name}-`));
  made.push(dir);
  return dir;
};
const fresh = (shared = {}, me = "t1") => {
  const art = artifactCore({ shared });
  cores.push(art);
  return useArt(art, me);
};
after(async () => { for (const c of cores) await c.cleanup(); });
const fails = (fn, code, re) => assert.throws(fn, (e) => { assert.equal(e.code, code, `${e.code}: ${e.message}`); if (re) assert.match(e.message, re); return true; });

const settings = (artifactPaths, machine = null) => ({ artifactPaths, ...(machine ? { machine } : {}) });
const sender = (space) => ({ address: "t1", space });

describe("which folder, in what order", () => {
  const cfg = settings({ default: "/data/everyone", spaces: { harbor: "/data/harbor" } });
  test("an explicit folder in the environment wins over everything", () => {
    assert.deepEqual(C.storeFor(sender("harbor"), { OFFICE_ARTIFACTS_DIR: "/tmp/explicit", HC_SESSION: "rehearsal" }, cfg), { dir: "/tmp/explicit", from: "env" });
  });
  test("a private core keeps its own store, whatever the settings say", () => {
    const got = C.storeFor(sender("harbor"), { HC_SESSION: "rehearsal", XDG_STATE_HOME: "/state" }, cfg);
    assert.equal(got.from, "core");
    assert.equal(got.dir, "/state/herdr-core/rehearsal/office-artifacts");
  });
  test("then the space's own folder, then the default, then the built-in one", () => {
    const env = { HERDR_APP_HOME: tmpdir() };
    assert.deepEqual(C.storeFor(sender("harbor"), env, cfg), { dir: "/data/harbor", from: "space" });
    assert.deepEqual(C.storeFor(sender("web"), env, cfg), { dir: "/data/everyone", from: "default" });
    assert.deepEqual(C.storeFor(sender(null), env, cfg), { dir: "/data/everyone", from: "default" });
    const none = C.storeFor(sender("web"), env, settings({}));
    assert.equal(none.from, "built-in");
    assert.equal(none.dir, join(tmpdir(), "data", "office-artifacts"));
    assert.equal(C.storeFor(sender("web"), env, null).from, "built-in");
  });
  test("a relative or odd value is ignored, not guessed at", () => {
    const env = { HERDR_APP_HOME: tmpdir() };
    assert.equal(C.storeFor(sender("harbor"), env, settings({ default: "relative/dir", spaces: { harbor: 5 } })).from, "built-in");
  });
  test("on another machine its space's folder works, the default (this computer's) does not", () => {
    const env = { HERDR_APP_HOME: tmpdir() };
    const there = settings({ default: "/data/everyone", spaces: { harbor: "/srv/harbor" } }, "studio");
    assert.deepEqual(C.storeFor(sender("harbor"), env, there), { dir: "/srv/harbor", from: "space" });
    assert.equal(C.storeFor(sender("web"), env, there).from, "built-in");
  });
  test("the settings document carries the folders to the MCP server, and the other machine's copy only its own spaces", () => {
    const shared = { "office.artifactPaths": { default: "/data/everyone", spaces: { harbor: "/data/harbor", "studio/s1": "/srv/s1", junk: "relative" } } };
    const value = settingsValue((n) => shared[n], null, {});
    assert.deepEqual(fromSettings(value).artifactPaths, { default: "/data/everyone", spaces: { harbor: "/data/harbor", "studio/s1": "/srv/s1" } });
    const there = machineSettings(value, "studio", [], null);
    assert.deepEqual(fromSettings(there).artifactPaths, { spaces: { s1: "/srv/s1" } });
  });
});

describe("settings that cannot be read", () => {
  test("a core that does not answer leaves the built-in folder, not an error", () => {
    const art = artifactCore({});
    cores.push(art);
    useArt(art, "t1", "rpcerror");
    const got = C.storeFor({ address: "t1", space: "harbor" }, { HERDR_APP_HOME: tmpdir() });
    assert.equal(got.from, "built-in");
  });
});

describe("a put follows the setting", () => {
  test("a space's folder, the default for another space, and nothing in the built-in folder", () => {
    const a = folder("space");
    const b = folder("default");
    const art = fresh({ "office.artifactPaths": { default: b, spaces: { harbor: a } } });
    const mine = C.put("t1", { title: "From harbor", text: "one" });
    const other = C.put("t7", { title: "From lighthouse", text: "two" });
    assert.equal(art.doc(mine.id).dir, a);
    assert.equal(art.doc(other.id).dir, b);
    assert.ok(existsSync(join(a, mine.id, "v1", "from-harbor.txt")));
    assert.ok(existsSync(join(b, other.id, "v1", "from-lighthouse.txt")));
    assert.equal(art.doc(mine.id).versions[0].abs, join(a, mine.id, "v1", "from-harbor.txt"));
    assert.ok(!existsSync(art.store), "the built-in folder was not touched");
    assert.equal(C.get("t1", { id: mine.id }).path, join(a, mine.id, "v1", "from-harbor.txt"));
  });
  test("a path an agent names is still checked against its own working folder, whatever the store folder is", () => {
    const a = folder("space");
    const art = fresh({ "office.artifactPaths": { spaces: { harbor: a } } });
    writeFileSync(join(a, "secret.txt"), "not yours to read");
    fails(() => C.put("t1", { title: "Sneaky", path: join(a, "secret.txt") }), "outside_cwd");
    art.work.file("ok.txt", "fine");
    assert.equal(C.put("t1", { title: "Fine", path: join(art.work.dir, "ok.txt") }).version, 1);
  });
});

describe("a change of folder applies to new artifacts only", () => {
  test("old artifacts stay where they are and keep working, new versions go beside them", () => {
    const art = fresh();
    const old = C.put("t1", { title: "Made before", text: "first" });
    const builtIn = join(art.store, old.id, "v1", "made-before.txt");
    assert.ok(existsSync(builtIn));
    const later = folder("later");
    art.core.setDoc("office.settings", settingsDoc({ "office.artifactPaths": { default: later } }).value);
    const fresh1 = C.put("t1", { title: "Made after", text: "second" });
    assert.equal(art.doc(fresh1.id).dir, later);
    assert.ok(existsSync(join(later, fresh1.id, "v1", "made-after.txt")));
    assert.ok(!existsSync(join(later, old.id)), "the old artifact was not moved");
    assert.equal(readFileSync(builtIn, "utf8"), "first");
    assert.equal(C.get("t1", { id: old.id }).text, "first");
    // a new version of the old artifact goes beside its earlier ones
    const v2 = C.put("t1", { id: old.id, text: "first, again" });
    assert.equal(v2.version, 2);
    assert.ok(existsSync(join(art.store, old.id, "v2", "made-before.txt")));
    assert.equal(C.get("t1", { id: old.id }).text, "first, again");
    assert.equal(C.get("t1", { id: old.id, version: 1 }).text, "first");
    assert.equal(C.list("t1", {}).artifacts.length, 2);
    // deleting each removes its own files
    C.remove("t1", { id: old.id });
    C.remove("t1", { id: fresh1.id });
    assert.ok(!existsSync(join(art.store, old.id)));
    assert.ok(!existsSync(join(later, fresh1.id)));
  });
  test("the record names the folder, so an artifact made without one (earlier) still resolves to the built-in folder", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Early", text: "x" });
    const doc = art.doc(r.id);
    delete doc.dir;
    delete doc.versions[0].abs;
    art.core.setDoc(`office.artifact.${r.id}`, doc);
    art.core.setDoc("office.settings", settingsDoc({ "office.artifactPaths": { default: folder("moved") } }).value);
    assert.equal(C.get("t1", { id: r.id }).text, "x");
  });
});

describe("a bad folder is refused, with nothing written", () => {
  const nothing = (art) => {
    assert.deepEqual(art.index(), []);
    assert.ok(!Object.keys(art.core.docs()).some((n) => n.startsWith("office.artifact.")));
  };
  test("a folder that is a file", () => {
    const base = folder("file");
    const file = join(base, "afile");
    writeFileSync(file, "x");
    const art = fresh({ "office.artifactPaths": { spaces: { harbor: file } } });
    fails(() => C.put("t1", { title: "Nope", text: "x" }), "bad_store", /cannot be written to/);
    nothing(art);
  });
  test("a folder that cannot be made, because something in its path is a file", () => {
    const base = folder("blocked");
    const file = join(base, "inside");
    writeFileSync(file, "x");
    const dir = join(file, "deeper");
    const art = fresh({ "office.artifactPaths": { spaces: { harbor: dir } } });
    fails(() => C.put("t1", { title: "Nope", text: "x" }), "bad_store", new RegExp(dir.replace(/[/.]/g, "\\$&")));
    nothing(art);
    assert.equal(readFileSync(file, "utf8"), "x", "the file in the way was left alone");
  });
  test("an existing artifact whose folder went bad refuses a new version and keeps its old record", () => {
    const a = folder("goes-bad");
    const art = fresh({ "office.artifactPaths": { spaces: { harbor: a } } });
    const r = C.put("t1", { title: "Kept", text: "one" });
    // its folder is replaced by a file, which no one (not even root) can write under
    rmSync(join(a, r.id), { recursive: true });
    writeFileSync(join(a, r.id), "in the way");
    fails(() => C.put("t1", { id: r.id, text: "two" }), "bad_store");
    assert.equal(art.doc(r.id).versions.length, 1);
    assert.equal(art.doc(r.id).dir, a);
  });
  test("a refusal is one the thread is told about, and the explicit folder still wins in tests", () => {
    const C2 = C.A.REFUSED;
    assert.ok(C2.includes("bad_store"));
    const explicit = folder("explicit");
    const art = fresh({ "office.artifactPaths": { spaces: { harbor: "/nonexistent/never/made/\u0000" } } });
    process.env.OFFICE_ARTIFACTS_DIR = explicit;
    try {
      const r = C.put("t1", { title: "Explicit", text: "x" });
      assert.equal(art.doc(r.id).dir, explicit);
      assert.deepEqual(readdirSync(explicit), [r.id]);
    } finally {
      delete process.env.OFFICE_ARTIFACTS_DIR;
    }
  });
});

describe("the built-in folder without a named app home, and what is left when things are missing", () => {
  test("with no HERDR_APP_HOME it is under the user's own folders", () => {
    const dir = C.artifactsDir({});
    assert.ok(/office-artifacts$|herdr-office\/artifacts$/.test(dir), dir);
    assert.ok(C.artifactsDir({ HERDR_APP_HOME: join(tmpdir(), "no-such-home-for-artifacts") }).endsWith("/herdr-office/artifacts"));
  });
  test("an address that is no terminal is still somebody, with no family", () => {
    fresh();
    assert.deepEqual(C.whoIs("t99"), { address: "t99", root: null, name: "", talk: "family" });
    assert.deepEqual(C.whoIs("you"), { address: "you", root: null });
  });
  test("an artifact that expires after its document is gone is still cleared from the index", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Short lived", text: "x", ttl: "1h" });
    art.core.setDoc(`office.artifact.${r.id}`, null);
    const out = C.sweep(Date.now() + 2 * 3600 * 1000);
    assert.deepEqual(out.expired, [r.id]);
  });
});
