// mcp/artifact-core.mjs against a fake core: what put, list, get, share,
// attach and delete store and refuse, the path rule, versions, expiry,
// visibility and the limits.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, existsSync, readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { artifactCore, useArt, inProcess, threadWith, PNG, PATCH } from "./fixtures.mjs";

const WRAPPER = await inProcess();
const C = await import("../../../mods/office/mcp/artifact-core.mjs");
const { setTransport } = await import("../../../mods/office/mcp/office-core.mjs");
const { inProcessTransport } = await import("../threads/fixtures.mjs");
const A = C.A;

const cores = [];
const fresh = (me = "t1", opts) => {
  const art = artifactCore(opts);
  cores.push(art);
  return useArt(art, me);
};
after(async () => { for (const c of cores) await c.cleanup(); });
const fails = (fn, code, re) => assert.throws(fn, (e) => { assert.equal(e.code, code, `${e.code}: ${e.message}`); if (re) assert.match(e.message, re); return true; });

describe("put: a new artifact", () => {
  test("records its desk's space (a helper's too), in the document and the index", () => {
    const art = fresh();
    const a = C.put("t1", { title: "From the desk", text: "x" });
    assert.equal(art.doc(a.id).space, "harbor");
    useArt(art, "t2");
    const b = C.put("t2", { title: "From its helper", text: "y" });
    assert.equal(art.doc(b.id).space, "harbor", "the desk's, not the helper's (which has none)");
    assert.deepEqual(art.index().filter((e) => [a.id, b.id].includes(e.id)).map((e) => e.space), ["harbor", "harbor"]);
    useArt(art, "t10");
    const c = C.put("t10", { title: "From no desk", text: "z" });
    assert.equal(art.doc(c.id).space, undefined, "no space known: none recorded");
  });

  test("text becomes a version file and two documents, and nothing else", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Limits page", text: "# Rate limits\n600 a minute\n", kind: "markdown" });
    assert.match(r.id, /^ar-/);
    assert.equal(r.kind, "markdown");
    assert.equal(r.version, 1);
    assert.equal(r.size, 27);
    assert.equal(r.author, "t1");
    assert.equal(r.visible_via, "author");
    assert.deepEqual(art.files(r.id), ["v1", "v1/limits-page.md"]);
    assert.equal(art.read(`${r.id}/v1/limits-page.md`).toString(), "# Rate limits\n600 a minute\n");
    const doc = art.doc(r.id);
    assert.equal(doc.title, "Limits page");
    assert.equal(doc.author, "t1");
    assert.equal(doc.authorName, "lead");
    assert.equal(doc.root, "t1");
    assert.equal(doc.versions.length, 1);
    assert.match(doc.versions[0].sha, /^[a-f0-9]{64}$/);
    assert.equal(doc.versions[0].file, `${r.id}/v1/limits-page.md`);
    assert.deepEqual(art.index().map((e) => [e.id, e.v, e.size, e.by]), [[r.id, 1, 27, "t1"]]);
  });

  test("the store is private to the user", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Notes", text: "hello" });
    assert.equal(statSync(art.store).mode & 0o777, 0o700);
    assert.equal(statSync(join(art.store, r.id)).mode & 0o777, 0o700);
    assert.equal(statSync(join(art.store, r.id, "v1", "notes.txt")).mode & 0o777, 0o600);
  });

  test("a file in the working folder is read, named and its kind guessed", () => {
    const art = fresh();
    const md = C.put("t1", { title: "Limits", path: art.work.file("limits.md", "# Limits\n") });
    assert.equal(md.kind, "markdown");
    const patch = C.put("t1", { title: "The patch", path: art.work.file("rate-limit.patch", PATCH) });
    assert.equal(patch.kind, "diff");
    assert.deepEqual(art.doc(patch.id).versions[0].stats, { files: 1, add: 2, del: 1 });
    const img = C.put("t1", { title: "Chart", path: art.work.file("chart.png", PNG) });
    assert.equal(img.kind, "image");
    assert.equal(art.doc(img.id).versions[0].mime, "image/png");
    assert.deepEqual(art.read(`${img.id}/v1/chart.png`), PNG);
    const code = C.put("t1", { title: "Limit", path: art.work.file("limit.js", "export {}\n") });
    assert.equal(art.doc(code.id).kind, "code");
    assert.equal(art.doc(code.id).versions[0].lang, "javascript");
    const zip = C.put("t1", { title: "Export", path: art.work.file("export.zip", Buffer.from([0x50, 0x4b, 3, 4, 0, 0, 0, 0])) });
    assert.equal(zip.kind, "file");
  });

  test("a relative path is read from the terminal's working folder", () => {
    const art = fresh();
    art.work.file("sub/notes.md", "# n");
    assert.equal(C.put("t1", { title: "Notes", path: "sub/notes.md" }).kind, "markdown");
  });

  test("a new artifact needs a title and exactly one of path, text and url", () => {
    const art = fresh();
    fails(() => C.put("t1", { text: "x" }), "bad_input", /title is required/);
    fails(() => C.put("t1", { title: "   ", text: "x" }), "bad_input", /title is empty/);
    fails(() => C.put("t1", { title: "x" }), "bad_input", /one of path, text or url/);
    fails(() => C.put("t1", { title: "x", text: "a", url: "https://example.com" }), "bad_input", /one of path, text or url \(got text and url\)/);
    fails(() => C.put("t1", { title: "x", text: "" }), "bad_input", /text is empty/);
    fails(() => C.put("t1", { title: "x", path: "" }), "bad_input", /path is empty/);
    assert.deepEqual(art.index(), []);
  });

  test("a kind the bytes cannot be is an error and nothing is stored", () => {
    const art = fresh();
    fails(() => C.put("t1", { title: "x", path: art.work.file("a.txt", "plain"), kind: "image" }), "bad_kind", /PNG, JPEG, GIF or WebP/);
    fails(() => C.put("t1", { title: "x", text: "plain", kind: "sheet" }), "bad_kind", /kind must be one of/);
    fails(() => C.put("t1", { title: "x", text: "plain", kind: "link" }), "bad_kind", /made with url/);
    assert.deepEqual(art.index(), []);
    assert.deepEqual(art.files(""), []);
  });

  test("a title with control characters or no room is cleaned, never refused", () => {
    fresh();
    const r = C.put("t1", { title: `  A\u0007 ${"long ".repeat(60)}`, text: "x" });
    assert.ok(r.title.length <= A.LIMITS.title);
    assert.ok(!/\u0007/.test(r.title));
  });
});

describe("put: the path rule", () => {
  test("a file outside the working folder is refused with where it may be", () => {
    const art = fresh();
    const other = artifactCore();
    cores.push(other);
    const file = other.work.file("secret-plans.md", "x");
    fails(() => C.put("t1", { title: "x", path: file }), "outside_cwd", /not under your working folder/);
    fails(() => C.put("t1", { title: "x", path: "../../../etc/hosts" }), "outside_cwd");
    assert.deepEqual(art.index(), []);
  });

  test("a link inside the folder that points outside it is followed and refused", () => {
    const art = fresh();
    const other = artifactCore();
    cores.push(other);
    const target = other.work.file("real.md", "x");
    const link = art.work.link("innocent.md", target);
    fails(() => C.put("t1", { title: "x", path: link }), "outside_cwd");
  });

  test("names that look like credentials are refused, in any folder under the working one", () => {
    const art = fresh();
    for (const name of [".env", ".env.local", "id_rsa", "id_ed25519.pub", "server.pem", "api.key", "credentials.json", ".netrc", ".ssh/config", ".aws/config", ".kiro/settings/mcp.json", ".claude/settings.json"]) {
      art.work.file(name, "x");
      fails(() => C.put("t1", { title: "x", path: name }), "outside_cwd", /credentials|keys/);
    }
    assert.deepEqual(art.index(), []);
  });

  test("the office's own store cannot be read back through a path", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Mine", text: "hello" });
    fails(() => C.put("t1", { title: "again", path: join(art.store, r.id, "v1", "mine.txt") }), "outside_cwd");
  });

  test("a missing file, a folder and a bad path say what is wrong", () => {
    const art = fresh();
    fails(() => C.put("t1", { title: "x", path: "nope.md" }), "unreadable", /no such file/);
    // Missing folders too: still "no such file" inside the working folder.
    fails(() => C.put("t1", { title: "x", path: "no/such/folder/nope.md" }), "unreadable", /no such file/);
    // Under a top folder that does not exist, nothing above it is real but /:
    // it is outside the working folder, not read.
    fails(() => C.put("t1", { title: "x", path: "/hol-no-such-top/a/nope.md" }), "outside_cwd");
    art.work.file("a/b.txt", "x");
    fails(() => C.put("t1", { title: "x", path: "a" }), "unreadable", /not a regular file/);
  });

  test("an agent that is not a live terminal still gets the server's own folder", () => {
    const art = fresh("t99");
    assert.ok(art.work.dir);
    const r = C.put("t99", { title: "Unknown agent", text: "x" });
    assert.equal(r.author, "t99");
  });
});

describe("put: sizes", () => {
  test("a file over 8 MiB is refused with both numbers and nothing is stored", () => {
    const art = fresh();
    const file = art.work.file("big.bin", Buffer.alloc(8 * 1024 * 1024 + 1, 7));
    assert.throws(() => C.put("t1", { title: "Big", path: file }), (e) => {
      assert.equal(e.code, "too_large");
      assert.deepEqual([e.extra.limit, e.extra.size], [8 * 1024 * 1024, 8 * 1024 * 1024 + 1]);
      assert.match(e.message, /8\.0 MiB per version/);
      assert.match(e.message, /Nothing was stored/);
      return true;
    });
    assert.deepEqual(art.index(), []);
    assert.deepEqual(art.files(""), []);
  });

  test("exactly 8 MiB is fine", () => {
    const art = fresh();
    const r = C.put("t1", { title: "Edge", path: art.work.file("edge.bin", Buffer.alloc(8 * 1024 * 1024, 1)) });
    assert.equal(r.size, 8 * 1024 * 1024);
  });

  test("text over 8 MiB is refused the same way", () => {
    const art = fresh();
    fails(() => C.put("t1", { title: "Big text", text: "a".repeat(8 * 1024 * 1024 + 1) }), "too_large", /Nothing was stored/);
    assert.deepEqual(art.index(), []);
  });

  test("an empty file is refused", () => {
    const art = fresh();
    fails(() => C.put("t1", { title: "x", path: art.work.file("empty.txt", "") }), "bad_input", /is empty/);
  });
});

describe("links", () => {
  test("a link is stored with its address and no bytes", () => {
    const art = fresh();
    const r = C.put("t1", { title: "PR 214: Add rate limits", url: "https://git.example.com/api/pull/214" });
    assert.equal(r.kind, "link");
    assert.equal(r.url, "https://git.example.com/api/pull/214");
    assert.equal(r.size, 0);
    assert.deepEqual(art.files(r.id), []);
    assert.equal(art.doc(r.id).shared.length, 1);
    assert.equal(art.index()[0].url, "https://git.example.com/api/pull/214");
  });

  test("only web addresses are kept", () => {
    const art = fresh();
    for (const url of ["file:///etc/hosts", "javascript:alert(1)", "ssh://host/x", "not a url", "https://user:pw@example.com/"]) fails(() => C.put("t1", { title: "x", url }), "bad_url");
    assert.deepEqual(art.index(), []);
  });

  test("the same address again adds a shared line instead of a second link", () => {
    const art = fresh();
    const a = C.put("t1", { title: "PR 214", url: "https://git.example.com/api/pull/214" });
    useArt(art, "t2");
    const b = C.put("t2", { title: "Same PR", url: "https://GIT.example.com/api/pull/214" });
    assert.equal(b.id, a.id);
    assert.equal(b.existing, true);
    assert.deepEqual(art.doc(a.id).shared.map((s) => s.by), ["t1", "t2"]);
    assert.equal(art.index().length, 1);
    assert.equal(art.doc(a.id).title, "PR 214", "the first title stays");
  });

  test("someone who cannot see an existing link gets a link of their own, so nothing leaks", () => {
    const art = fresh();
    const a = C.put("t1", { title: "PR 214", url: "https://git.example.com/api/pull/214" });
    useArt(art, "t7");
    const b = C.put("t7", { title: "Mine", url: "https://git.example.com/api/pull/214" });
    assert.notEqual(b.id, a.id);
    assert.equal(b.existing, undefined);
    assert.equal(art.index().length, 2);
  });

  test("a link has no versions", () => {
    fresh();
    const a = C.put("t1", { title: "PR", url: "https://example.com/1" });
    fails(() => C.put("t1", { id: a.id, url: "https://example.com/2" }), "bad_input", /no versions/);
    fails(() => C.put("t1", { id: a.id, text: "x" }), "bad_input", /no versions/);
    const r = C.put("t1", { id: a.id, title: "PR 1, reviewed", note: "ready" });
    assert.equal(r.title, "PR 1, reviewed");
    assert.equal(r.version, 1);
  });
});

describe("put: more versions", () => {
  test("the author adds a version and the old one stays", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "v1 text", kind: "markdown" });
    const b = C.put("t1", { id: a.id, text: "v2 text longer", kind: "markdown", note: "added tips" });
    assert.equal(b.id, a.id);
    assert.equal(b.version, 2);
    assert.deepEqual(art.files(a.id), ["v1", "v1/limits-page.md", "v2", "v2/limits-page.md"]);
    assert.equal(art.read(`${a.id}/v1/limits-page.md`).toString(), "v1 text");
    assert.equal(art.doc(a.id).versions[1].note, "added tips");
    assert.equal(art.index()[0].v, 2);
    assert.equal(art.index()[0].size, 21);
  });

  test("only the author, never a teammate, adds a version", () => {
    fresh();
    const a = C.put("t1", { title: "Limits page", text: "v1" });
    useArt(artifactCoreOf(a), "t2");
    fails(() => C.put("t2", { id: a.id, text: "hijack" }), "not_author", /Put a new artifact of your own/);
  });

  test("someone who cannot see it is told it does not exist, the same as for an id that never was", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "v1" });
    useArt(art, "t7");
    const real = (() => { try { C.put("t7", { id: a.id, text: "x" }); } catch (e) { return e; } })();
    const none = (() => { try { C.put("t7", { id: "ar-nothere1", text: "x" }); } catch (e) { return e; } })();
    assert.equal(real.code, "unknown_artifact");
    assert.equal(none.code, "unknown_artifact");
    assert.equal(real.message.replace(a.id, "ID"), none.message.replace("ar-nothere1", "ID"));
  });

  test("a stale base is an error with the current version", () => {
    fresh();
    const a = C.put("t1", { title: "Limits", text: "v1" });
    C.put("t1", { id: a.id, text: "v2" });
    assert.throws(() => C.put("t1", { id: a.id, text: "v3", base: 1 }), (e) => e.code === "stale_base" && e.extra.current === 2);
    assert.equal(C.put("t1", { id: a.id, text: "v3", base: 2 }).version, 3);
  });

  test("a version that another one beat to the document is stale, and its file is removed", () => {
    // Someone else puts v2 between this put's first read and its write
    // (the second read of the artifact's document, inside its write).
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "v1" });
    const base = inProcessTransport(WRAPPER);
    let gets = 0;
    const racing = (args, opts = {}) => {
      if (args[0] === "connect" && String(opts.input || "").includes('"doc.get"') && String(opts.input).includes(A.artifactDoc(a.id))) {
        gets += 1;
        if (gets === 2) {
          setTransport(base);
          C.put("t1", { id: a.id, text: "theirs" });
          setTransport(racing);
        }
      }
      return base(args, opts);
    };
    setTransport(racing);
    try {
      assert.throws(() => C.put("t1", { id: a.id, text: "mine" }), (e) => e.code === "stale_base" && e.extra.current === 2 && /someone else changed this artifact/.test(e.message));
    } finally {
      setTransport(base);
    }
    assert.deepEqual(art.doc(a.id).versions.map((v) => v.n), [1, 2]);
    assert.ok(!art.files(a.id).some((f) => f.startsWith("v3")), "the file put for v3 is gone");
  });

  test("a new version must be the same kind", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "v1", kind: "markdown" });
    fails(() => C.put("t1", { id: a.id, path: art.work.file("c.png", PNG) }), "bad_kind", /is markdown/);
  });

  test("the twenty-first version removes the oldest file and keeps its place in the list", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "v1" });
    for (let n = 2; n <= 21; n += 1) C.put("t1", { id: a.id, text: `v${n}` });
    const doc = art.doc(a.id);
    assert.equal(doc.versions.length, 21);
    assert.equal(doc.versions.filter((v) => !v.pruned).length, 20);
    assert.equal(doc.versions[0].pruned, true);
    assert.equal(doc.versions[0].file, undefined);
    assert.ok(!existsSync(join(art.store, a.id, "v1")));
    assert.ok(existsSync(join(art.store, a.id, "v21", "limits.txt")));
    fails(() => C.get("t1", { id: a.id, version: 1 }), "gone", /was removed/);
    assert.equal(C.get("t1", { id: a.id, version: 2 }).text, "v2");
  });

  test("with no new content, title, note and ttl change and add no version", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "v1", note: "first" });
    const r = C.put("t1", { id: a.id, title: "Limits page", note: "reworded", ttl: "1h" });
    assert.equal(r.version, 1);
    assert.equal(art.doc(a.id).title, "Limits page");
    assert.equal(art.doc(a.id).versions[0].note, "reworded");
    assert.ok(art.doc(a.id).exp > Date.now());
    assert.equal(art.index()[0].title, "Limits page");
    fails(() => C.put("t1", { id: a.id }), "bad_input", /nothing to change/);
  });

  test("the time of a change in title or ttl does not count as an update", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "v1" });
    const before = art.index()[0].updated;
    C.put("t1", { id: a.id, title: "Renamed", ttl: "1d" });
    assert.equal(art.index()[0].updated, before);
    C.put("t1", { id: a.id, text: "v2" });
    assert.ok(art.index()[0].updated >= before);
  });
});

describe("time to live", () => {
  test("nothing expires unless a ttl was set, and ttl none clears it", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Keep", text: "x" });
    assert.equal(art.doc(a.id).exp, undefined);
    assert.equal(a.expires_at, undefined);
    const b = C.put("t1", { title: "Short", text: "x", ttl: "30m" });
    assert.ok(Math.abs(Date.parse(b.expires_at) - (Date.now() + 1800000)) < 5000);
    C.put("t1", { id: b.id, ttl: "none" });
    assert.equal(art.doc(b.id).exp, undefined);
    assert.equal(art.index().find((e) => e.id === b.id).exp, undefined);
    assert.deepEqual(C.sweep(Date.now() + 365 * 86400000), { expired: [], dropped: [] });
  });

  test("a bad ttl is an error", () => {
    fresh();
    fails(() => C.put("t1", { title: "x", text: "x", ttl: "soon" }), "bad_ttl", /not a time/);
    fails(() => C.put("t1", { title: "x", text: "x", ttl: "9999d" }), "bad_ttl", /longest/);
  });

  test("an expired artifact loses its files and leaves a tombstone, and only it", () => {
    const art = fresh();
    const keep = C.put("t1", { title: "Keep", text: "stays" });
    const gone = C.put("t1", { title: "Short lived", text: "bye", ttl: 60 });
    const link = C.put("t1", { title: "A link", url: "https://example.com/x", ttl: 60 });
    const r = C.sweep(Date.now() + 61000);
    assert.deepEqual(r.expired.sort(), [gone.id, link.id].sort());
    assert.ok(!existsSync(join(art.store, gone.id)));
    assert.ok(existsSync(join(art.store, keep.id)));
    const t = art.doc(gone.id);
    assert.equal(t.gone, "expired");
    assert.equal(t.title, "Short lived");
    assert.deepEqual(t.versions.map((v) => [v.n, v.name, v.pruned]), [[1, "short-lived.txt", true]]);
    assert.equal(art.index().find((e) => e.id === gone.id).gone, "expired");
    assert.equal(art.index().find((e) => e.id === keep.id).gone, undefined);
    assert.deepEqual(C.list("t1", {}).artifacts.map((a) => a.id), [keep.id]);
    fails(() => C.get("t1", { id: gone.id }), "gone", /expired/);
  });

  test("the tombstone is dropped after thirty days", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Short lived", text: "bye", ttl: 60 });
    C.sweep(Date.now() + 61000);
    assert.equal(C.sweep(Date.now() + 29 * 86400000).dropped.length, 0);
    const r = C.sweep(Date.now() + 31 * 86400000);
    assert.deepEqual(r.dropped, [a.id]);
    assert.equal(art.index().length, 0);
    assert.equal(art.doc(a.id), null);
    fails(() => C.get("t1", { id: a.id }), "unknown_artifact");
  });

  test("every tool call sweeps first, so an expired artifact is gone from the next list", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Short lived", text: "bye", ttl: 60 });
    const doc = art.doc(a.id);
    art.core.setDoc(`office.artifact.${a.id}`, { ...doc, exp: Date.now() - 1000 });
    art.core.setDoc("office.artifacts", { entries: art.index().map((e) => ({ ...e, exp: Date.now() - 1000 })) });
    assert.deepEqual(C.list("t1", {}).artifacts, []);
    assert.ok(!existsSync(join(art.store, a.id)));
  });

  test("a link's ttl, and the same link shared again, keep working after a sweep with nothing due", () => {
    fresh();
    const a = C.put("t1", { title: "L", url: "https://example.com/x", ttl: "1d" });
    assert.deepEqual(C.sweep().expired, []);
    assert.equal(C.put("t1", { title: "L", url: "https://example.com/x" }).id, a.id);
  });
});

describe("who sees what", () => {
  test("the author's tree sees it, a stranger does not, the person always does", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x" });
    for (const [me, via] of [["t1", "author"], ["t2", "family"], ["t3", "family"], ["t4", "family"]]) {
      useArt(art, me);
      assert.equal(C.get(me, { id: a.id }).visible_via, via, me);
      assert.deepEqual(C.list(me, {}).artifacts.map((x) => x.id), [a.id], me);
    }
    for (const me of ["t5", "t6", "t7", "t8"]) {
      useArt(art, me);
      fails(() => C.get(me, { id: a.id }), "unknown_artifact");
      assert.deepEqual(C.list(me, {}).artifacts, [], me);
    }
    assert.equal(C.get("you", { id: a.id }).visible_via, "you");
  });

  test("a list is newest first, pages with a cursor, and filters by kind, mine and thread", () => {
    const art = fresh();
    for (let i = 1; i <= 5; i += 1) {
      const r = C.put("t1", { title: `Doc ${i}`, text: `n${i}` });
      art.core.setDoc("office.artifacts", { entries: art.index().map((e) => (e.id === r.id ? { ...e, updated: 1000 + i } : e)) });
    }
    C.put("t1", { title: "A link", url: "https://example.com/x" });
    useArt(art, "t2");
    C.put("t2", { title: "Ada's", text: "mine" });
    useArt(art, "t1");
    const first = C.list("t1", { limit: 2 });
    assert.equal(first.count, 2);
    assert.equal(first.more, true);
    assert.ok(Number.isFinite(first.older_than));
    const page2 = C.list("t1", { limit: 2, older_than: first.older_than });
    assert.ok(page2.artifacts.every((a) => Date.parse(a.updated) < first.older_than));
    const docs = C.list("t1", { limit: 100 }).artifacts;
    assert.deepEqual(docs.map((a) => a.updated), [...docs.map((a) => a.updated)].sort().reverse());
    assert.equal(C.list("t1", { kind: "link" }).count, 1);
    assert.equal(C.list("t1", { mine: true }).artifacts.every((a) => a.author === "t1"), true);
    assert.equal(C.list("t1", { mine: true, limit: 100 }).count, 6);
    assert.equal(C.list("t1", { thread: "th-nothing" }).count, 0);
    fails(() => C.list("t1", { kind: "sheet" }), "bad_kind");
    fails(() => C.list("t1", { older_than: "x" }), "bad_input");
  });

  test("get on text gives the text, on a link the address, on an image the path only", () => {
    const art = fresh();
    const t = C.put("t1", { title: "Notes", text: "hello", kind: "text" });
    const g = C.get("t1", { id: t.id });
    assert.equal(g.text, "hello");
    assert.equal(g.truncated, undefined);
    assert.equal(g.path, join(art.store, t.id, "v1", "notes.txt"));
    assert.match(g.sha256, /^[a-f0-9]{64}$/);
    const l = C.put("t1", { title: "L", url: "https://example.com/x" });
    const gl = C.get("t1", { id: l.id });
    assert.equal(gl.url, "https://example.com/x");
    assert.equal(gl.path, undefined);
    assert.equal(gl.shared.length, 1);
    const i = C.put("t1", { title: "Chart", path: art.work.file("chart.png", PNG) });
    const gi = C.get("t1", { id: i.id });
    assert.equal(gi.text, undefined);
    assert.ok(gi.path.endsWith("chart.png"));
  });

  test("text longer than 256 KB is cut and says so, with the size and where the rest is", () => {
    fresh();
    const t = C.put("t1", { title: "Long", text: "line\n".repeat(80 * 1024), kind: "text" });
    const g = C.get("t1", { id: t.id });
    assert.equal(g.truncated, true);
    assert.equal(g.text.length, A.LIMITS.inline);
    assert.equal(g.total_bytes, 5 * 80 * 1024);
    assert.match(g.hint, /read the rest from path/);
    const exact = C.put("t1", { title: "Exact", text: "a".repeat(A.LIMITS.inline), kind: "text" });
    assert.equal(C.get("t1", { id: exact.id }).truncated, undefined);
  });

  test("get names the version asked for, and an unknown one", () => {
    fresh();
    const a = C.put("t1", { title: "Limits", text: "one" });
    C.put("t1", { id: a.id, text: "two" });
    assert.equal(C.get("t1", { id: a.id }).text, "two");
    assert.equal(C.get("t1", { id: a.id, version: 1 }).text, "one");
    fails(() => C.get("t1", { id: a.id, version: 9 }), "unknown_artifact", /no version 9/);
    fails(() => C.get("t1", { id: "nonsense" }), "unknown_artifact", /not an artifact id/);
  });
});

describe("share", () => {
  test("sharing gives access, and the sharer is told when it is outside their Talk", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x" });
    useArt(art, "t5");
    fails(() => C.get("t5", { id: a.id }), "unknown_artifact");
    useArt(art, "t1");
    const r = C.share("t1", { id: a.id, add: ["dev"] });
    assert.deepEqual(r.members, ["t5"]);
    assert.deepEqual(r.flags, ["dev: outside office.talk=family"]);
    assert.match(r.warning, /outside your Talk/);
    useArt(art, "t5");
    assert.equal(C.get("t5", { id: a.id }).visible_via, "member");
    assert.deepEqual(C.list("t5", {}).artifacts.map((x) => x.id), [a.id]);
    assert.deepEqual(art.index()[0].members, ["t5"]);
    assert.deepEqual(art.doc(a.id).flags, ["dev: outside office.talk=family"]);
  });


  test("inside the Talk there is no flag, and a share at put time works too", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x", share: ["ede"] });
    assert.deepEqual(a.members, ["t6"]);
    assert.ok(a.flags);
    useArt(art, "t3");
    const b = C.put("t3", { title: "Bo's", text: "x" });
    const r = C.share("t3", { id: b.id, add: ["lead"] });
    assert.deepEqual(r.flags, [], "sharing with your own parent is always allowed");
  });

  test("a member can read but not change who it is shared with; the author's tree can", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x", share: ["dev"] });
    useArt(art, "t5");
    fails(() => C.share("t5", { id: a.id, add: ["gus"] }), "not_author");
    useArt(art, "t3");
    assert.deepEqual(C.share("t3", { id: a.id, add: ["fen"] }).members.sort(), ["t5", "t8"]);
  });

  test("removing someone ends their access", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x", share: ["dev"] });
    assert.deepEqual(C.share("t1", { id: a.id, remove: ["dev"] }).members, []);
    useArt(art, "t5");
    fails(() => C.get("t5", { id: a.id }), "unknown_artifact");
  });

  test("a name that is no live terminal changes nothing", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x" });
    assert.throws(() => C.share("t1", { id: a.id, add: ["dev", "nobody"] }), (e) => e.code === "unknown_mention" && e.extra.missing[0] === "nobody");
    assert.deepEqual(art.doc(a.id).members, []);
    fails(() => C.share("t1", { id: a.id }), "bad_input", /nothing to change/);
    fails(() => C.put("t1", { title: "x", text: "y", share: ["nobody"] }), "unknown_mention");
    assert.equal(art.index().length, 1, "a put with an unknown name stores nothing");
  });

  test("an artifact is shared with at most twenty agents", () => {
    const terminals = Object.fromEntries(Array.from({ length: 22 }, (_, i) => [`t${i + 1}`, { name: `agent${i + 1}`, labels: { "office.root": `t${i + 1}` }, created: i + 1 }]));
    const art = fresh("t1", { terminals });
    const a = C.put("t1", { title: "Wide", text: "x" });
    assert.throws(() => C.share("t1", { id: a.id, add: Array.from({ length: 21 }, (_, i) => `t${i + 2}`) }), (e) => e.code === "too_many" && e.extra.limit === 20);
    assert.deepEqual(art.doc(a.id).members, []);
  });
});

describe("attach", () => {
  test("posts a thread message that carries the artifact, adds the thread, and delivers", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2", "t5"]));
    const a = C.put("t1", { title: "Limits page", text: "x", kind: "markdown" });
    const r = C.attach("t1", { id: a.id, thread: "th-test0001" });
    assert.equal(r.version, 1);
    assert.equal(r.thread, "th-test0001");
    const msgs = art.core.thread("th-test0001").messages;
    const last = msgs[msgs.length - 1];
    assert.equal(last.from, "t1");
    assert.equal(last.kind, "note");
    assert.equal(last.text, "Attached: Limits page (markdown, v1)");
    assert.deepEqual(last.artifacts, [{ id: a.id, v: 1 }]);
    assert.deepEqual(art.doc(a.id).threads, ["th-test0001"]);
    assert.deepEqual(art.index()[0].threads, ["th-test0001"]);
    assert.deepEqual(r.flags, []);
    const sent = await art.core.settle(0);
    assert.ok(Array.isArray(sent));
  });

  test("everyone in the thread sees the artifact, also someone who joins later", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t5"]));
    const a = C.put("t1", { title: "Limits page", text: "x" });
    C.attach("t1", { id: a.id, thread: "th-test0001" });
    useArt(art, "t5");
    assert.equal(C.get("t5", { id: a.id }).visible_via, "thread");
    assert.deepEqual(C.list("t5", { thread: "th-test0001" }).artifacts.map((x) => x.id), [a.id]);
    useArt(art, "t7");
    fails(() => C.get("t7", { id: a.id }), "unknown_artifact");
    const thread = art.core.thread("th-test0001");
    art.core.setDoc("office.thread.th-test0001", { ...thread, members: [...thread.members, "t7"] });
    assert.equal(C.get("t7", { id: a.id }).visible_via, "thread");
  });

  test("a version, a text and a kind are used as given; mentions work as in a thread message", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"]));
    const a = C.put("t1", { title: "Limits page", text: "one" });
    C.put("t1", { id: a.id, text: "two" });
    const r = C.attach("t1", { id: a.id, thread: "th-test0001", version: 1, text: "The first draft, @dev please look", kind: "status" });
    assert.equal(r.version, 1);
    const last = art.core.thread("th-test0001").messages.at(-1);
    assert.equal(last.kind, "status");
    assert.deepEqual(last.artifacts, [{ id: a.id, v: 1 }]);
    assert.ok(art.core.thread("th-test0001").members.includes("t5"), "a mentioned terminal joins the thread");
    assert.deepEqual(r.flags, ["@dev: outside office.talk=family"]);
    fails(() => C.attach("t1", { id: a.id, thread: "th-test0001", text: "hi @nobody" }), "unknown_mention");
  });

  test("an unknown thread, a missing thread and a pruned version are errors", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1"]));
    const a = C.put("t1", { title: "Limits page", text: "x" });
    fails(() => C.attach("t1", { id: a.id, thread: "th-nothing1" }), "unknown_thread");
    fails(() => C.attach("t1", { id: a.id }), "unknown_thread", /no thread/);
    fails(() => C.attach("t1", { id: a.id, thread: "th-test0001", version: 4 }), "unknown_artifact", /no version 4/);
    for (let n = 2; n <= 21; n += 1) C.put("t1", { id: a.id, text: `v${n}` });
    fails(() => C.attach("t1", { id: a.id, thread: "th-test0001", version: 1 }), "gone");
    assert.deepEqual(art.doc(a.id).threads, [], "nothing was attached by a failed attach");
  });

  test("you cannot attach what you cannot see", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t7"]));
    const a = C.put("t1", { title: "Limits page", text: "x" });
    useArt(art, "t7");
    fails(() => C.attach("t7", { id: a.id, thread: "th-test0001" }), "unknown_artifact");
  });

  test("put with a thread attaches at once, and a missing thread stops it before anything is stored", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"]));
    const r = C.put("t1", { title: "Limits page", text: "x", thread: "th-test0001" });
    assert.equal(r.attached.thread, "th-test0001");
    assert.deepEqual(r.threads, ["th-test0001"]);
    assert.deepEqual(art.core.thread("th-test0001").messages.at(-1).artifacts, [{ id: r.id, v: 1 }]);
    fails(() => C.put("t1", { title: "Second", text: "y", thread: "th-nothing1" }), "unknown_thread");
    assert.equal(art.index().length, 1);
  });

  test("a thread on another machine takes only that machine's artifacts for now", () => {
    const art = fresh("t1", { terminals: undefined });
    art.core.setDoc("studio:office.thread.th-studio01", threadWith(["studio/t1", "office:t1"], "th-studio01"));
    process.env.FAKE_HC_MACHINES = JSON.stringify(["studio"]);
    try {
      const a = C.put("t1", { title: "Limits page", text: "x" });
      fails(() => C.attach("t1", { id: a.id, thread: "th-studio01" }), "other_machine", /studio/);
      assert.deepEqual(art.doc(a.id).threads, []);
    } finally {
      delete process.env.FAKE_HC_MACHINES;
    }
  });
});

describe("a refused put leaves a note", () => {
  test("in the thread named, from the agent, with no mention in it", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    const noted = C.noteRefusal("t1", "th-test0001", "@lead export.zip", "too_large", "export.zip is 11 MiB; the limit is 8.0 MiB per version.");
    assert.equal(noted, "th-test0001");
    const m = art.core.thread("th-test0001").messages.at(-1);
    assert.equal(m.from, "t1");
    assert.equal(m.kind, "note");
    assert.match(m.text, /^Tried to share \(at\)lead export\.zip\. Refused \(too_large\): export\.zip is 11 MiB/);
    assert.equal(art.core.thread("th-test0001").members.includes("t1"), true);
    await art.core.settle(1);
  });

  test("only for refusals about the file, and quietly when there is no thread", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"]));
    assert.equal(C.noteRefusal("t1", "th-test0001", "x", "not_author", "no"), null);
    assert.equal(C.noteRefusal("t1", undefined, "x", "too_large", "no"), null);
    assert.equal(C.noteRefusal("t1", "th-nothing1", "x", "too_large", "no"), null);
    assert.equal(art.core.thread("th-test0001").messages.length, 1);
  });
});

describe("delete", () => {
  test("the author deletes it: files gone, a tombstone, out of the list", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x" });
    const r = C.remove("t1", { id: a.id });
    assert.equal(r.removed, "the artifact");
    assert.ok(!existsSync(join(art.store, a.id)));
    assert.equal(art.doc(a.id).gone, "deleted");
    assert.equal(art.index()[0].gone, "deleted");
    assert.deepEqual(C.list("t1", {}).artifacts, []);
    fails(() => C.get("t1", { id: a.id }), "gone", /deleted/);
  });

  test("one version is removed and the others stay; the last one takes the artifact with it", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "one" });
    C.put("t1", { id: a.id, text: "two" });
    const r = C.remove("t1", { id: a.id, version: 1 });
    assert.equal(r.versions_left, 1);
    assert.ok(!existsSync(join(art.store, a.id, "v1")));
    assert.equal(art.doc(a.id).versions[0].pruned, true);
    fails(() => C.remove("t1", { id: a.id, version: 1 }), "gone", /already removed/);
    fails(() => C.remove("t1", { id: a.id, version: 7 }), "unknown_artifact");
    assert.equal(C.remove("t1", { id: a.id, version: 2 }).removed, "the artifact");
  });

  test("only the author, even for a teammate", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits page", text: "x" });
    useArt(art, "t2");
    fails(() => C.remove("t2", { id: a.id }), "not_author");
    assert.ok(art.doc(a.id).versions[0].file);
  });
});

describe("the store's limits", () => {
  const seed = (art, n, size = 0) => {
    const entries = Array.from({ length: n }, (_, i) => ({ id: `ar-seed${String(i).padStart(4, "0")}`.slice(0, 11), title: `seed ${i}`, kind: "text", by: "t5", root: "t5", v: 1, size, created: 1, updated: 1, members: [], threads: [] }));
    art.core.setDoc("office.artifacts", { entries });
    return entries;
  };

  test("2,000 artifacts is the most, and a link counts", () => {
    const art = fresh();
    seed(art, 2000);
    assert.throws(() => C.put("t1", { title: "One too many", text: "x" }), (e) => e.code === "too_many" && e.extra.limit === 2000 && e.extra.count === 2000);
    fails(() => C.put("t1", { title: "A link", url: "https://example.com/x" }), "too_many");
    assert.deepEqual(art.files(""), [], "nothing was written");
  });

  test("a tombstone does not count against the ceiling", () => {
    const art = fresh();
    const entries = seed(art, 2000);
    art.core.setDoc("office.artifacts", { entries: entries.map((e, i) => (i === 0 ? { ...e, gone: "expired", goneAt: Date.now() } : e)) });
    assert.equal(C.put("t1", { title: "Fits", text: "x" }).version, 1);
  });

  test("1 GiB in total is the most; nothing else is deleted to make room", () => {
    const art = fresh();
    seed(art, 2, 512 * 1024 * 1024 - 2);
    assert.throws(() => C.put("t1", { title: "Over", text: "123456" }), (e) => e.code === "store_full" && e.extra.limit === 1024 ** 3 && e.extra.used === 1024 ** 3 - 4 && e.extra.size === 6 && /nothing else was deleted/.test(e.message));
    assert.equal(art.index().length, 2, "both stay");
    assert.equal(C.put("t1", { title: "Fits", text: "1234" }).size, 4);
  });

  test("a new version counts against the total too", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "x" });
    art.core.setDoc("office.artifacts", { entries: [...art.index(), ...seed(art, 1, 1024 ** 3 - 3)] });
    art.core.setDoc("office.artifacts", { entries: [...art.index().filter((e) => e.id === a.id), { id: "ar-seedbig1", title: "big", kind: "text", by: "t5", root: "t5", v: 1, size: 1024 ** 3 - 3, created: 1, updated: 1, members: [], threads: [] }] });
    fails(() => C.put("t1", { id: a.id, text: "123456789" }), "store_full");
    assert.equal(art.doc(a.id).versions.length, 1);
  });
});

describe("where the bytes go", () => {
  test("the Herdr home's data folder when there is a home, else a folder under the user's data directory", () => {
    const art = fresh();
    assert.equal(C.artifactsDir(art.core.env()), art.store);
    assert.equal(C.artifactsDir({ HERDR_APP_HOME: join(art.core.dir, "no-such-home"), XDG_DATA_HOME: "/home/you/.data" }), "/home/you/.data/herdr-office/artifacts");
    assert.equal(C.artifactsDir({ OFFICE_ARTIFACTS_DIR: "/tmp/somewhere/else", HERDR_APP_HOME: art.core.env().HERDR_APP_HOME }), "/tmp/somewhere/else");
  });

  test("the default core, named or not, keeps the store in the app home as before", () => {
    const art = fresh();
    for (const HC_SESSION of [undefined, "", "  ", "default"]) assert.equal(C.artifactsDir({ HC_SESSION, HERDR_APP_HOME: art.core.env().HERDR_APP_HOME }), art.store, String(HC_SESSION));
    const home = join(art.core.dir, "home");
    assert.equal(C.artifactsDir({ HC_SESSION: "default", HOME: home, HERDR_APP_HOME: art.core.env().HERDR_APP_HOME }), art.store);
  });

  test("a private core without an app home gets its own store beside its state, never the real app home", () => {
    const state = "/home/you/.local/state";
    assert.equal(C.artifactsDir({ HC_SESSION: "rehearsal", XDG_STATE_HOME: state }), "/home/you/.local/state/herdr-core/rehearsal/office-artifacts");
    assert.ok(C.artifactsDir({ HC_SESSION: "a_b-1" }).endsWith("/.local/state/herdr-core/a_b-1/office-artifacts"));
    assert.ok(!C.artifactsDir({ HC_SESSION: "rehearsal", XDG_STATE_HOME: state }).includes("herdr-app"));
  });

  test("an app home that is named wins, and so does an explicit store", () => {
    const art = fresh();
    assert.equal(C.artifactsDir({ HC_SESSION: "rehearsal", HERDR_APP_HOME: art.core.env().HERDR_APP_HOME }), art.store);
    assert.equal(C.artifactsDir({ HC_SESSION: "rehearsal", OFFICE_ARTIFACTS_DIR: "/tmp/elsewhere" }), "/tmp/elsewhere");
  });

  test("a session name that cannot be a folder name is an error, not a guess", () => {
    for (const HC_SESSION of ["../etc", "a/b", "a b", "x".repeat(65), ".hidden", "a;rm"]) {
      assert.throws(() => C.artifactsDir({ HC_SESSION }), (e) => e.code === "bad_input" && /cannot name a folder/.test(e.message) && /OFFICE_ARTIFACTS_DIR/.test(e.message), HC_SESSION);
    }
  });

  test("a put in a private core, with no app home, writes the bytes under that core's state and the documents to the core", () => {
    const art = fresh();
    const state = join(art.core.dir, "state");
    const saved = { H: process.env.HERDR_APP_HOME, S: process.env.HC_SESSION, X: process.env.XDG_STATE_HOME };
    delete process.env.HERDR_APP_HOME;
    process.env.HC_SESSION = "rehearsal";
    process.env.XDG_STATE_HOME = state;
    try {
      const r = C.put("t1", { title: "Limits", text: "kept with its core" });
      const bytes = join(state, "herdr-core", "rehearsal", "office-artifacts", r.id, "v1", "limits.txt");
      assert.equal(readFileSync(bytes, "utf8"), "kept with its core");
      assert.ok(!existsSync(art.store), "nothing in the app home's folder");
      assert.equal(art.index()[0].id, r.id, "the metadata went to the core");
      assert.equal(C.get("t1", { id: r.id }).path, bytes);
    } finally {
      for (const [k, v] of [["HERDR_APP_HOME", saved.H], ["HC_SESSION", saved.S], ["XDG_STATE_HOME", saved.X]]) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  test("a leftover temporary file from a crash does not stop the next put", () => {
    const art = fresh();
    const a = C.put("t1", { title: "Limits", text: "one" });
    writeFileSync(join(art.store, a.id, "v2-orphan.tmp"), "x");
    assert.equal(C.put("t1", { id: a.id, text: "two" }).version, 2);
    assert.ok(readdirSync(join(art.store, a.id)).includes("v2"));
  });
});

// The art helper of an artifact returned by a put: the same core, for tests that switch agents.
function artifactCoreOf() {
  return cores[cores.length - 1];
}
