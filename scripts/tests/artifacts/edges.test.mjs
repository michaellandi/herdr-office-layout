// artifact-core's less usual paths: a share that is not a name, sharing outside
// the sender's Talk (a sender whose Talk is off, a target with no name), and
// attaching with words of its own. Every name is invented.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { artifactCore, useArt, inProcess, threadWith, workFolder, TERMINALS } from "./fixtures.mjs";

await inProcess();
const C = await import("../../../mods/office/mcp/artifact-core.mjs");

const cores = [];
const made = [];
const fresh = (extra = {}, me = "t1") => {
  const w = workFolder();
  made.push(w);
  const terminals = Object.fromEntries(Object.entries({ ...TERMINALS, ...extra }).map(([k, t]) => [k, { ...t, cwd: w.dir }]));
  const art = artifactCore({ terminals });
  cores.push(art);
  return useArt(art, me);
};
after(async () => { for (const c of cores) await c.cleanup(); for (const w of made) w.cleanup(); });
const fails = (fn, code) => assert.throws(fn, (e) => { assert.equal(e.code, code, `${e.code}: ${e.message}`); return true; });

describe("names that are not names", () => {
  test("a share that is not a string, or names no live terminal, changes nothing", () => {
    const art = fresh();
    fails(() => C.put("t1", { title: "Limits", text: "x", share: [42] }), "unknown_mention");
    fails(() => C.put("t1", { title: "Limits", text: "x", share: ["nobody-here"] }), "unknown_mention");
    assert.deepEqual(art.index(), []);
  });
});

describe("sharing outside the sender's Talk", () => {
  test("a sender whose Talk is off is flagged as off", () => {
    const art = fresh({}, "t7");
    const r = C.put("t7", { title: "Limits", text: "x", share: ["t1"] });
    assert.equal(r.flags.length, 1);
    assert.match(r.flags[0], /outside office\.talk=off$/);
    assert.deepEqual(art.doc(r.id).flags, r.flags);
  });
  test("a target with no name is flagged by its address", () => {
    const art = fresh({ t20: { name: "", labels: { "office.root": "t20", "herdr.space": "elsewhere" }, created: 20, where: "elsewhere / main" } });
    const r = C.put("t1", { title: "Limits", text: "x", share: ["t20"] });
    assert.equal(r.flags.length, 1);
    assert.match(r.flags[0], /^t20: outside office\.talk=/);
    const again = C.share("t1", { id: r.id, add: ["t20"] });
    assert.ok(again.flags.some((f) => /^t20: /.test(f)), "the same for a share made afterwards");
    assert.ok(art.doc(r.id).members.includes("t20"));
  });
});

describe("attaching with words of its own", () => {
  test("put with a thread and attach_text posts that text with the artifact", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t5"]));
    const r = C.put("t1", { title: "Limits", text: "x", thread: "th-test0001", attach_text: "The page is ready" });
    assert.equal(r.attached.thread, "th-test0001");
    const msgs = art.core.thread("th-test0001").messages;
    assert.equal(msgs.at(-1).text, "The page is ready");
    assert.deepEqual(msgs.at(-1).artifacts, [{ id: r.id, v: 1 }]);
  });
});

describe("the flag for sharing outside the sender's Talk", () => {
  test("none inside it; outside, the sender's Talk, and a Talk the office does not know reads as off", () => {
    const lead = { address: "t1", root: "t1", talk: "family" };
    assert.equal(C.flagFor(lead, { address: "t2", root: "t1" }, "ada"), null, "the same desk's tree");
    assert.equal(C.flagFor(lead, { address: "t5", root: "t5" }, "dev"), "dev: outside office.talk=family");
    assert.equal(C.flagFor({ ...lead, talk: "loud" }, { address: "t5", root: null }, "dev"), "dev: outside office.talk=off", "no root, and an unknown Talk");
    assert.equal(C.flagFor({ address: "you", root: null }, { address: "t5", root: "t5" }, "dev"), null, "the person may share with anyone");
  });
});

describe("a version added while another is being put", () => {
  test("it is told from the artifact's last version and the number the new one expects", () => {
    assert.equal(C.versionRaced({ versions: [{ n: 1 }, { n: 2 }] }, { n: 3 }), false);
    assert.equal(C.versionRaced({ versions: [{ n: 1 }, { n: 2 }, { n: 3 }] }, { n: 3 }), true, "someone put v3 first");
    assert.equal(C.versionRaced({ versions: [{ n: 1 }] }, { n: 3 }), true);
    assert.equal(C.versionRaced({ versions: [] }, { n: 1 }), false, "nothing yet, the first one");
  });
});
