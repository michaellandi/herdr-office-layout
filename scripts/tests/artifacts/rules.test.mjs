// src/artifacts.js: the pure rules for artifacts (ids, kinds, limits, versions,
// visibility, expiry, the unseen count), and the artifact reference a thread
// message carries (src/threads.js).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as A from "../../../mods/office/src/artifacts.js";
import { makeMessage, cleanArtifactRefs, MAX_ARTIFACTS, deliveryText, artifactLine, readThread } from "../../../mods/office/src/threads.js";
import { PNG, PATCH } from "./fixtures.mjs";

describe("ids and names", () => {
  test("a new id has the ar- shape and validId accepts only that shape", () => {
    const id = A.newId(1_700_000_000_000, () => 0.5);
    assert.match(id, /^ar-[a-z0-9]+$/);
    assert.ok(A.validId(id));
    for (const bad of ["", "th-abc123", "ar-", "ar-ab", "AR-abc123", "ar-abc/123", "ar-abcdefghijklm", null, 5, undefined]) assert.equal(A.validId(bad), false, String(bad));
    assert.equal(A.artifactDoc("ar-abc123"), "office.artifact.ar-abc123");
    // The core accepts document names of up to 32 characters.
    assert.ok(A.artifactDoc("ar-abcdefghijkl").length <= 32);
  });

  test("titles and notes lose control characters and are cut to their limits", () => {
    assert.equal(A.cleanTitle("  Limits \u0007 page\n  "), "Limits page");
    assert.equal(A.cleanTitle("x".repeat(500)).length, A.LIMITS.title);
    assert.equal(A.cleanNote("a\u0000b".repeat(400)).length, A.LIMITS.note);
    assert.equal(A.cleanTitle(undefined), "");
  });

  test("a file name is kept to its last part, without dots in front or bad characters", () => {
    assert.equal(A.safeName("/etc/../home/you/notes.md"), "notes.md");
    assert.equal(A.safeName("..\\..\\x.txt"), "x.txt");
    assert.equal(A.safeName(".env"), "env");
    assert.equal(A.safeName("a<b>c:d|e?.md"), "a_b_c_d_e_.md");
    assert.equal(A.safeName("", "fallback"), "fallback");
    assert.equal(A.safeName("///"), "artifact");
  });

  test("sizes read the way the errors quote them", () => {
    assert.equal(A.fmtBytes(0), "0 B");
    assert.equal(A.fmtBytes(1023), "1023 B");
    assert.equal(A.fmtBytes(1536), "1.5 KiB");
    assert.equal(A.fmtBytes(8 * 1024 * 1024), "8.0 MiB");
    assert.equal(A.fmtBytes(11.3 * 1024 * 1024), "11 MiB");
    assert.equal(A.fmtBytes(1024 ** 3), "1.00 GiB");
  });
});

describe("kinds", () => {
  const text = (s) => Buffer.from(s, "utf8");
  test("the kind comes from the file name and the first bytes", () => {
    assert.deepEqual(A.guessKind({ name: "limits.md", buf: text("# Limits") }), { kind: "markdown" });
    assert.deepEqual(A.guessKind({ name: "limit.js", buf: text("export {}") }), { kind: "code", lang: "javascript" });
    assert.deepEqual(A.guessKind({ name: "notes.txt", buf: text("hello") }), { kind: "text" });
    assert.deepEqual(A.guessKind({ name: "rate-limit.patch", buf: text(PATCH) }), { kind: "diff" });
    assert.deepEqual(A.guessKind({ name: "changes", buf: text(PATCH) }), { kind: "diff" }, "a patch without the extension is found by its first line");
    assert.deepEqual(A.guessKind({ name: "chart.png", buf: PNG }), { kind: "image", mime: "image/png" });
    assert.deepEqual(A.guessKind({ name: "x.zip", buf: Buffer.from([0x50, 0x4b, 0, 3, 4, 0, 0, 0]) }), { kind: "file" });
    assert.deepEqual(A.guessKind({ name: "README", buf: text("plain") }), { kind: "text" });
  });

  test("a file named .png that is not one is not an image", () => {
    assert.deepEqual(A.guessKind({ name: "chart.png", buf: text("this is text") }), { kind: "text" });
    assert.deepEqual(A.guessKind({ name: "chart.png", buf: Buffer.from([1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) }), { kind: "file" });
  });

  test("a named kind must fit the bytes, and a link is made with url", () => {
    assert.deepEqual(A.guessKind({ name: "a.bin", buf: PNG, kind: "image" }), { kind: "image", mime: "image/png" });
    assert.match(A.guessKind({ name: "a.txt", buf: text("hi"), kind: "image" }).error, /PNG, JPEG, GIF or WebP/);
    assert.match(A.guessKind({ name: "a.png", buf: PNG, kind: "markdown" }).error, /needs text/);
    assert.match(A.guessKind({ name: "a", buf: text("x"), kind: "link" }).error, /made with url/);
    assert.match(A.guessKind({ name: "a", buf: text("x"), kind: "sheet" }).error, /kind must be one of/);
    assert.deepEqual(A.guessKind({ name: "run", buf: text("echo"), kind: "code", lang: "shell" }), { kind: "code", lang: "shell" });
  });

  test("the image check reads the signature of each format", () => {
    const pad = Buffer.alloc(16);
    assert.equal(A.sniffImage(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad])), "image/jpeg");
    assert.equal(A.sniffImage(Buffer.concat([Buffer.from("GIF89a"), pad])), "image/gif");
    assert.equal(A.sniffImage(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), pad])), "image/webp");
    assert.equal(A.sniffImage(Buffer.from("short")), null);
    assert.equal(A.sniffImage(null), null);
  });

  test("a patch is counted by files and lines", () => {
    assert.deepEqual(A.diffStats(PATCH), { files: 1, add: 2, del: 1 });
    assert.deepEqual(A.diffStats("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n"), { files: 1, add: 1, del: 1 });
    assert.deepEqual(A.diffStats(""), { files: 0, add: 0, del: 0 });
  });
});

describe("links", () => {
  test("http and https are kept, as the browser names them", () => {
    assert.deepEqual(A.normalizeUrl("https://Example.com/api/pull/214"), { href: "https://example.com/api/pull/214" });
    assert.deepEqual(A.normalizeUrl("  http://example.com  "), { href: "http://example.com/" });
    assert.equal(A.hostOf("https://git.example.com/x"), "git.example.com");
    assert.equal(A.hostOf("not a url"), "");
  });

  test("everything else is refused, with the reason", () => {
    for (const bad of ["file:///etc/hosts", "javascript:alert(1)", "ssh://host/x", "ftp://example.com/x", "data:text/html,hi", "mailto:someone@example.com"]) assert.match(A.normalizeUrl(bad).error, /only http and https/, bad);
    assert.match(A.normalizeUrl("https://user:secret@example.com/").error, /user name or password/);
    assert.match(A.normalizeUrl("").error, /empty/);
    assert.match(A.normalizeUrl("not a url").error, /not a web address/);
    assert.match(A.normalizeUrl(`https://example.com/${"a".repeat(2100)}`).error, /the limit is 2000/);
    assert.match(A.normalizeUrl(null).error, /empty/);
  });
});

describe("time to live", () => {
  test("seconds and short forms", () => {
    assert.deepEqual(A.parseTtl(90), { seconds: 90 });
    assert.deepEqual(A.parseTtl("90"), { seconds: 90 });
    assert.deepEqual(A.parseTtl("30m"), { seconds: 1800 });
    assert.deepEqual(A.parseTtl("12h"), { seconds: 43200 });
    assert.deepEqual(A.parseTtl("7d"), { seconds: 604800 });
    assert.deepEqual(A.parseTtl("45s"), { seconds: 45 });
  });

  test("none, 0 and null clear it", () => {
    for (const v of ["none", "None", 0, "0", null]) assert.deepEqual(A.parseTtl(v), { seconds: 0 }, String(v));
  });

  test("anything else is an error that says what is accepted", () => {
    for (const bad of ["soon", "-5", -5, 1.5, "7w", "", NaN, {}, "1h30m"]) assert.match(A.parseTtl(bad).error || "", /not a time/, String(bad));
    assert.match(A.parseTtl(366 * 86400).error, /longest is 31536000/);
    assert.deepEqual(A.parseTtl(365 * 86400), { seconds: 365 * 86400 });
  });

  test("an entry has expired from its time on, never without one", () => {
    assert.equal(A.isExpired({ exp: 1000 }, 999), false);
    assert.equal(A.isExpired({ exp: 1000 }, 1000), true);
    assert.equal(A.isExpired({}, 1e15), false);
    assert.equal(A.isExpired({ exp: 0 }, 1e15), false);
    assert.equal(A.isExpired(null, 5), false);
  });
});

const ver = (n, extra = {}) => ({ n, at: 1000 + n, by: "t1", name: `v${n}.md`, size: 10, file: `ar-test0001/v${n}/v${n}.md`, sha: "a".repeat(64), ...extra });
const art = (extra = {}) => ({ id: "ar-test0001", kind: "markdown", title: "Limits page", author: "t1", root: "t1", created: 1000, updated: 1001, versions: [ver(1)], members: [], threads: [], flags: [], ...extra });

describe("an artifact document", () => {
  test("a good document reads back as it is", () => {
    const a = A.readArtifact(art({ authorName: "lead", exp: 5000, members: ["t2"], threads: ["th-test0001"], flags: ["Ede: outside office.talk=off"] }));
    assert.equal(a.id, "ar-test0001");
    assert.equal(a.authorName, "lead");
    assert.equal(a.exp, 5000);
    assert.deepEqual(a.members, ["t2"]);
    assert.deepEqual(A.latest(a), a.versions[0]);
    assert.equal(A.sizeOf(a), 10);
  });

  test("malformed documents are dropped, bad parts are cleaned", () => {
    for (const bad of [null, 5, "x", [], {}, { id: "th-abc123", kind: "markdown" }, { id: "ar-test0001", kind: "sheet" }]) assert.equal(A.readArtifact(bad), null, JSON.stringify(bad));
    const a = A.readArtifact(art({ title: "  \u0007 ", versions: [ver(1), { n: "x" }, null, ver(2, { sha: "nothex" })], members: ["t2", "t2", "", 5], exp: -3 }));
    assert.equal(a.title, "ar-test0001", "an empty title falls back to the id");
    assert.deepEqual(a.versions.map((v) => v.n), [1, 2]);
    assert.equal(a.versions[1].sha, undefined);
    assert.deepEqual(a.members, ["t2", "5"]);
    assert.equal(a.exp, undefined);
  });

  test("a link keeps its address and its shared lines, and drops a bad address", () => {
    const l = A.readArtifact(art({ kind: "link", url: "https://example.com/x", shared: [{ by: "t1", at: 5, thread: "th-test0001" }, { by: "", at: 6 }, { by: "t2", at: 7, thread: "not a thread" }] }));
    assert.equal(l.url, "https://example.com/x");
    assert.deepEqual(l.shared, [{ by: "t1", at: 5, thread: "th-test0001" }, { by: "t2", at: 7 }]);
    assert.equal(A.readArtifact(art({ kind: "link", url: "javascript:alert(1)" })).url, undefined);
  });

  test("a tombstone keeps who, what and when", () => {
    const g = A.readArtifact(art({ gone: "expired", goneAt: 9000 }));
    assert.equal(g.gone, "expired");
    assert.equal(g.goneAt, 9000);
    assert.equal(A.readArtifact(art({ gone: "lost" })).gone, undefined);
  });

  test("the index entry carries what listing and the visibility test need", () => {
    const e = A.indexEntry(A.readArtifact(art({ authorName: "lead", exp: 7000, members: ["t2"], threads: ["th-test0001"] })));
    assert.deepEqual(e, { id: "ar-test0001", title: "Limits page", kind: "markdown", by: "t1", name: "lead", root: "t1", v: 1, size: 10, created: 1000, updated: 1001, members: ["t2"], threads: ["th-test0001"], exp: 7000, name_v: "v1.md" });
    // name_v, the newest file's name (artifactui.js isPage), survives a lenient read; not text is dropped.
    assert.equal(A.readIndex({ entries: [e] })[0].name_v, "v1.md");
    assert.equal(A.readIndex({ entries: [{ ...e, name_v: 5 }] })[0].name_v, undefined);
  });

  test("an index read leniently keeps good entries once, in order", () => {
    const good = A.indexEntry(A.readArtifact(art()));
    const out = A.readIndex({ entries: [good, good, { id: "bad" }, null, { ...good, id: "ar-test0002", kind: "sheet" }, { ...good, id: "ar-test0003", gone: "expired", goneAt: 4 }] });
    assert.deepEqual(out.map((e) => e.id), ["ar-test0001", "ar-test0003"]);
    assert.deepEqual(A.readIndex(null), []);
    assert.deepEqual(A.readIndex({ entries: "x" }), []);
    assert.equal(A.liveEntries(out).length, 1);
    assert.equal(A.storeBytes(out), 10, "a tombstone holds no bytes");
  });
});

describe("versions", () => {
  test("a version is added and the artifact's time moves on", () => {
    const { art: next, drop } = A.addVersion(A.readArtifact(art()), A.cleanVersion(ver(2, { at: 5000 })));
    assert.deepEqual(next.versions.map((v) => v.n), [1, 2]);
    assert.equal(next.updated, 5000);
    assert.deepEqual(drop, []);
  });

  test("the twenty-first version prunes the oldest and says which file to remove", () => {
    let a = A.readArtifact(art());
    const dropped = [];
    for (let n = 2; n <= 22; n += 1) {
      const r = A.addVersion(a, A.cleanVersion(ver(n)));
      a = r.art;
      dropped.push(...r.drop);
    }
    assert.equal(a.versions.length, 22);
    assert.equal(a.versions.filter((v) => !v.pruned).length, A.LIMITS.versions);
    assert.deepEqual(a.versions.filter((v) => v.pruned).map((v) => v.n), [1, 2]);
    assert.deepEqual(dropped, ["ar-test0001/v1/v1.md", "ar-test0001/v2/v2.md"]);
    assert.equal(A.latest(a).n, 22);
    assert.equal(A.versionOf(a, 1).pruned, true);
    assert.equal(A.versionOf(a, 1).size, 0, "a pruned version holds no bytes");
    assert.equal(A.sizeOf(a), 200);
  });

  test("a pruned version never is the latest", () => {
    const a = A.readArtifact(art({ versions: [ver(1), { n: 2, at: 1, by: "t1", name: "x", size: 0, pruned: true }] }));
    assert.equal(A.latest(a).n, 1);
  });
});

describe("who can see an artifact", () => {
  const entry = A.indexEntry(A.readArtifact(art({ members: ["t9"], threads: ["th-test0001"] })));
  const inThread = (t, address) => t === "th-test0001" && address === "t4";
  test("the person, the author, the author's tree, the members and the thread's members", () => {
    assert.equal(A.visibleVia(entry, "you"), "you");
    assert.equal(A.visibleVia(entry, { address: "you" }), "you");
    assert.equal(A.visibleVia(entry, { address: "t1", root: "t1" }), "author");
    assert.equal(A.visibleVia(entry, { address: "t3", root: "t1" }), "family", "a helper at any depth shares the desk's root");
    assert.equal(A.visibleVia(entry, { address: "t9", root: "t9" }), "member");
    assert.equal(A.visibleVia(entry, { address: "t4", root: "t1" }), "family");
    assert.equal(A.visibleVia(entry, { address: "t5", root: "t5" }, inThread), null, "an agent outside everything sees nothing");
    assert.equal(A.visibleVia(entry, { address: "t4", root: "t4" }, inThread), "thread", "a member of an attached thread sees it");
  });

  test("nobody without an address sees it, and the same bare desk on two machines is two desks", () => {
    assert.equal(A.visibleVia(entry, null), null);
    assert.equal(A.visibleVia(entry, {}), null);
    assert.equal(A.visibleVia(entry, { address: "studio/t1", root: "studio/t1" }), null, "studio's t1 is not this computer's t1");
    assert.equal(A.visibleVia(entry, { address: "studio/t2", root: "t1" }), "family");
    const remote = A.indexEntry(A.readArtifact(art({ root: "studio/t1", author: "studio/t1" })));
    assert.equal(A.visibleVia(remote, { address: "studio/t2", root: "studio/t1" }), "family");
    assert.equal(A.visibleVia(remote, { address: "t2", root: "t1" }), null);
  });

  test("the author and the author's tree may change who it is shared with; a member may not", () => {
    assert.equal(A.maySharer(entry, { address: "t1", root: "t1" }), true);
    assert.equal(A.maySharer(entry, { address: "t3", root: "t1" }), true);
    assert.equal(A.maySharer(entry, { address: "you" }), true);
    assert.equal(A.maySharer(entry, { address: "t9", root: "t9" }), false);
    assert.equal(A.maySharer(entry, { address: "t4", root: "t4" }, () => true), false);
  });
});

describe("the count for the person", () => {
  const e = (id, updated, extra = {}) => ({ ...A.indexEntry(A.readArtifact(art({ id, updated }))), ...extra });
  test("new or updated since the person last opened the view", () => {
    const list = [e("ar-aaaa1", 100), e("ar-aaaa2", 200), e("ar-aaaa3", 300)];
    assert.equal(A.unseenCount(list, { at: 150 }), 2);
    assert.equal(A.unseenCount(list, { at: 300 }), 0, "opened at the very time: nothing is newer");
    assert.equal(A.unseenCount(list, { at: 0 }), 3);
  });

  test("with no record of a last look nothing is counted, so artifacts that exist do not light it", () => {
    const list = [e("ar-aaaa1", 100)];
    for (const seen of [null, undefined, {}, { at: "x" }]) assert.equal(A.unseenCount(list, seen), 0);
  });

  test("a removed or expired one is not counted", () => {
    assert.equal(A.unseenCount([e("ar-aaaa1", 500, { gone: "expired", goneAt: 600 })], { at: 100 }), 0);
  });
});

describe("a refusal note", () => {
  test("says what was refused and why, with nothing that mentions anyone", () => {
    const n = A.refusalNote("limits-export.zip", "too_large", "limits-export.zip is 11 MiB; the limit is 8.0 MiB per version.");
    assert.match(n, /^Tried to share limits-export\.zip\. Refused \(too_large\): /);
    const tricky = A.refusalNote("@all notes.md", "bad_url", "@lead said no\u0007\nagain");
    assert.ok(!/@/.test(tricky), tricky);
    assert.ok(!/\n/.test(tricky));
    assert.ok(A.refusalNote("x", "too_large", "y".repeat(900)).length <= 400);
  });

  test("only refusals about the file leave a note", () => {
    assert.deepEqual(A.REFUSED, ["too_large", "bad_url", "outside_cwd", "store_full", "too_many", "unreadable", "bad_store"]);
  });
});

describe("the artifact reference on a message", () => {
  test("a good reference is kept, at most four, once each", () => {
    const refs = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `ar-abc${n}`, v: n }));
    assert.equal(MAX_ARTIFACTS, 4);
    assert.equal(cleanArtifactRefs([...refs, refs[0]]).length, 4);
    assert.deepEqual(cleanArtifactRefs([{ id: "ar-abc1", v: 2 }, { id: "ar-abc1", v: 2 }, { id: "ar-abc1", v: 3 }]), [{ id: "ar-abc1", v: 2 }, { id: "ar-abc1", v: 3 }]);
  });

  test("anything malformed is dropped", () => {
    for (const bad of [null, "x", [null], [{ id: "th-abc123", v: 1 }], [{ id: "ar-abc1" }], [{ id: "ar-abc1", v: 0 }], [{ id: "ar-abc1", v: 1.5 }], [{ id: 5, v: 1 }]]) assert.deepEqual(cleanArtifactRefs(bad), [], JSON.stringify(bad));
  });

  test("a message carries it and reads it back; older messages have none", () => {
    const m = makeMessage({ from: "t1", kind: "note", text: "Attached", at: 5, artifacts: [{ id: "ar-abc123", v: 3 }] });
    assert.deepEqual(m.artifacts, [{ id: "ar-abc123", v: 3 }]);
    assert.equal(makeMessage({ from: "t1", kind: "note", text: "x" }).artifacts, undefined);
    const t = readThread({ id: "th-test0001", topic: "x", from: "t1", members: ["t1"], created: 1, messages: [m, { from: "t2", kind: "note", text: "old", at: 1 }] });
    assert.deepEqual(t.messages[0].artifacts, [{ id: "ar-abc123", v: 3 }]);
    assert.equal(t.messages[1].artifacts, undefined);
  });

  test("a delivered message says how to read what it carries, with or without the tools", () => {
    const m = makeMessage({ from: "t1", kind: "note", text: "Attached", artifacts: [{ id: "ar-abc123", v: 3 }, { id: "ar-abc124", v: 1 }] });
    assert.equal(artifactLine({ text: "x" }, "/x/office-say"), "");
    const line = artifactLine(m, "/x/office-say");
    assert.match(line, /Artifacts: ar-abc123 v3, ar-abc124 v1\./);
    assert.match(line, /artifact_get/);
    assert.match(line, /\/x\/office-say artifact show ID/);
    const text = deliveryText({ id: "th-test0001", topic: "Limits" }, m, "/x/office-say");
    assert.ok(text.indexOf("Artifacts:") > text.indexOf("Attached") && text.indexOf("Artifacts:") < text.indexOf("Reply with:"));
    assert.ok(!deliveryText({ id: "th-test0001", topic: "Limits" }, { kind: "note", from: "t1", text: "plain" }, "/x/office-say").includes("Artifacts:"));
  });
});
