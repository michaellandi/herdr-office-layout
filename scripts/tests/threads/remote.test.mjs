// Threads kept on another machine's core (threads.js "Threads on another
// machine", office-core.mjs `on`): the address mapping, where a new thread
// goes, finding an id on a machine, the refusals, the reply line for an agent
// there, and what this computer passes on. In this process, against the fake
// core, whose documents for a machine are kept as "MACHINE:name"
// (FAKE_HC_MACHINES). Every name is invented.
import { test, describe, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { fakeCore, inProcess, use, TERMINALS } from "./fixtures.mjs";

await inProcess();
const C = await import("../../../mods/office/mcp/office-core.mjs");
const T = await import("../../../mods/office/src/threads.js");

const STUDIO_SAY = "/home/you/.local/share/herdr-office/1.4.0/mods/office/office-say";
const tree = { ...TERMINALS, "studio/t1": { name: "bo-far", created: 21 }, "studio/t2": { name: "cy-far", parent: "studio/t1", created: 22 }, "loft/t1": { name: "dee-far", created: 31 } };
const cores = [];
const core = (o) => { const c = fakeCore({ terminals: tree, ...o }); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); delete process.env.FAKE_HC_MACHINES; delete process.env.FAKE_HC_DOWN; });
beforeEach(() => { C.setOn(null); process.env.FAKE_HC_MACHINES = JSON.stringify(["studio", "loft"]); delete process.env.FAKE_HC_DOWN; });

describe("the address mapping (threads.js)", () => {
  test("view and store are inverse for every kind of member", () => {
    const stored = { id: "th-a1", topic: "x", from: "office:t5", members: ["t1", "office:t5", "you", "docs", ""], created: 1, messages: [{ from: "t1", kind: "note", text: "a", at: 1 }] };
    const view = T.viewThread("studio", stored);
    assert.deepEqual(view.members, ["studio/t1", "t5", "you", "docs", ""]);
    assert.equal(view.names, undefined, "no names: none added");
    assert.deepEqual(T.storeThread("studio", view), stored);
    assert.equal(T.storeThread(null, view), view);
    assert.equal(T.viewThread("studio", null), null);
    assert.equal(T.viewAddress("studio", null), "");
    assert.equal(T.storeAddress("studio", undefined), "");
    assert.equal(T.storeAddress("studio", "office:t5"), "office:t5", "already stored");
    assert.equal(T.viewAddress("studio", "loft/t1"), "loft/t1", "a machine already named is left");
    const e = (() => { try { T.storeAddress("studio", "loft/t1"); } catch (x) { return x; } })();
    assert.ok(e instanceof T.CrossMachine);
    assert.equal(e.address, "loft/t1");
    assert.equal(T.threadMachine(undefined), null);
  });

  test("relayTargets: only from that machine, recent, not yet relayed, to terminals here", () => {
    const t = { id: "th-a1", topic: "x", from: "t5", members: ["t5", "t6", "studio/t1", "you", "docs"], messages: [] };
    const m = (o) => ({ from: "studio/t1", kind: "note", text: "", at: 10, ...o });
    assert.deepEqual(T.relayTargets(null, m({})), []);
    assert.deepEqual(T.relayTargets(t, null), []);
    assert.deepEqual(T.relayTargets(t, m({ at: undefined })), [], "no time: not recent");
    assert.deepEqual(T.relayTargets(t, m({ text: "@t6 look" })), ["t5", "t6"], "by address");
    assert.deepEqual(T.relayTargets(t, m({ text: "ping" }), () => undefined), ["t5"], "a name that is not known");
    assert.deepEqual(T.relayTargets({ ...t, members: undefined }, m({})), []);
    assert.deepEqual(T.relayTargets(t, m({ from: "docs" })), ["t5"], "a member given by name, not a terminal here");
  });
});

describe("office-core with `on`", () => {
  test("a new thread goes where its members are, in that machine's addresses; this computer's stays here", () => {
    const c = use(core({ docs: { "studio:office.settings": { value: { v: 1, say: STUDIO_SAY }, version: 1 } } }), "t5");
    const far = C.createThread({ topic: "Port it", from: "t5", to: ["studio/t1"] });
    assert.equal(C.onMachine(), "studio");
    const docs = c.docs();
    assert.equal(docs[`studio:office.thread.${far.id}`].value.from, "office:t5");
    assert.deepEqual(docs[`studio:office.thread.${far.id}`].value.members, ["office:t5", "t1"]);
    assert.equal(docs[`office.thread.${far.id}`], undefined);
    assert.deepEqual(C.loadThread(far.id).members, ["t5", "studio/t1"], "read back in this computer's view");
    C.setOn(null);
    const here = C.createThread({ topic: "Notes", from: "t5", to: ["t6"] });
    assert.equal(C.onMachine(), null);
    assert.ok(c.docs()[`office.thread.${here.id}`]);
  });

  test("two other machines in one new thread are refused, nothing written", () => {
    const c = use(core(), "t5");
    const before = JSON.stringify(c.docs());
    assert.throws(() => C.createThread({ topic: "x", from: "t5", to: ["studio/t1", "loft/t1"] }), (e) => e.code === "cross_machine" && /not supported yet/.test(e.message) && e.extra.address === "loft/t1");
    assert.equal(JSON.stringify(c.docs()), before);
  });

  test("useThread finds an id on its machine; here, nowhere, or a bad id leave it here", () => {
    use(core(), "t5");
    const far = C.createThread({ topic: "Port it", from: "t5", to: ["studio/t1"] });
    C.setOn(null);
    assert.equal(C.useThread(far.id), "studio");
    assert.equal(C.onMachine(), "studio");
    assert.equal(C.useThread("th-other"), "studio", "already on a machine: kept");
    C.setOn(null);
    const here = C.createThread({ topic: "Notes", from: "t5", to: [] });
    assert.equal(C.useThread(here.id), null);
    assert.equal(C.useThread("th-nowhere1"), null);
    assert.equal(C.useThread("NOT AN ID"), null);
    assert.equal(C.onMachine(), null);
  });

  test("useThread with no machines (the remote core itself) looks only here", () => {
    process.env.FAKE_HC_MACHINES = "[]";
    use(core(), "t5");
    assert.deepEqual(C.machinesHere(), []);
    assert.equal(C.useThread("th-nowhere1"), null);
  });

  test("mentions: a name is looked up on the thread's machine first; one on a third machine is refused", () => {
    const c = use(core({ docs: { "studio:office.settings": { value: { v: 1, say: STUDIO_SAY }, version: 1 } } }), "t5");
    const far = C.createThread({ topic: "Port it", from: "t5", to: ["studio/t1"] });
    const r = C.postMessage({ id: far.id, kind: "ask", text: "please @cy-far", from: "t5" });
    assert.deepEqual(r.found, ["studio/t2"]);
    const sent = C.deliver(r.thread, r.msg, { wait: true }, r.found);
    assert.ok(sent.some((s) => s.startsWith("studio/t2")), JSON.stringify(sent));
    const toFar = c.sent().find((x) => x.to === "studio/t2");
    assert.ok(toFar.text.includes(`Reply with: ${STUDIO_SAY} say ${far.id} `), "the reply line names the copy on studio");
    assert.throws(() => C.postMessage({ id: far.id, kind: "note", text: "and @dee-far", from: "t5" }), (e) => e.code === "other_machine" && /two other machines/.test(e.message));
  });

  test("a thread here refuses a mention of an agent on another machine, with what to do instead", () => {
    use(core(), "t5");
    const here = C.createThread({ topic: "Notes", from: "t5", to: [] });
    assert.throws(() => C.postMessage({ id: here.id, kind: "note", text: "see @bo-far", from: "t5" }), (e) => e.code === "other_machine" && /lives on studio/.test(e.message) && e.extra.machine === "studio");
  });

  test("sayPathFor: this computer's launcher here; a machine's copy, else a bare office-say", () => {
    use(core({ docs: { "studio:office.settings": { value: { v: 1, say: STUDIO_SAY }, version: 1 } } }), "t5");
    assert.equal(C.sayPathFor("t6"), C.SAY_PATH);
    assert.equal(C.sayPathFor("studio/t1"), STUDIO_SAY);
    assert.equal(C.sayPathFor("loft/t1"), "office-say", "no copy named there yet");
    assert.equal(C.footer({ id: "th-a1" }, "studio/t1").includes(STUDIO_SAY), true);
    assert.equal(C.footer({ id: "th-a1" }).includes(C.SAY_PATH), true);
  });

  test("a machine that cannot be asked is passed over, and a machine list that is not JSON is none", () => {
    use(core(), "t5");
    const far = C.createThread({ topic: "Port it", from: "t5", to: ["studio/t1"] });
    C.setOn(null);
    process.env.FAKE_HC_DOWN = JSON.stringify(["attic"]);
    process.env.FAKE_HC_MACHINES = JSON.stringify(["attic", "studio"]);
    assert.equal(C.useThread(far.id), "studio", "attic is down: studio still found");
    C.setOn(null);
    assert.equal(C.sayPathFor("attic/t9"), "office-say", "no answer from attic: a bare office-say");
    process.env.FAKE_HC_MACHINES = "garbage";
    assert.deepEqual(C.machinesHere(), []);
  });
});
