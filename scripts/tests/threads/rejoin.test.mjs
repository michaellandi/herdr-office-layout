// office-core rejoinThreads and `office-say rejoin`: re-hired agents (Team ▾ ›
// Re-hire) take their old places in every thread, with one note in each.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fakeCore, inProcess, use, say } from "./fixtures.mjs";

inProcess();
const C = await import("../../../mods/office/mcp/office-core.mjs");
const { rejoinNote } = await import("../../../mods/office/src/rehire.js");
const { rejoinThread } = await import("../../../mods/office/src/threads.js");

const cores = [];
const core = (o) => { const c = fakeCore(o); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); });

test("rejoinThreads swaps old addresses for new ones, owner included, and leaves one note per thread", () => {
  use(core());
  const team = C.createThread({ topic: "lead's team", from: "t1", to: ["t2", "t3"] });
  const other = C.createThread({ topic: "Side", from: "t5", to: ["t2"] });
  const none = C.createThread({ topic: "Unrelated", from: "t5", to: ["t6"] });
  const pairs = [{ old: "t1", address: "t41", name: "lead" }, { old: "t2", address: "t42", name: "ada", helper: true }];
  const changed = C.rejoinThreads({ pairs, text: (back) => rejoinNote(back, "its tab was closed") });
  assert.deepEqual(changed.sort(), [team.id, other.id].sort());
  const t = C.getThread(team.id);
  assert.equal(t.from, "t41", "the owner is the new address");
  assert.deepEqual(t.members.sort(), ["t3", "t41", "t42"]);
  const notes = t.messages.filter((m) => m.kind === "note");
  assert.equal(notes.length, 1);
  assert.equal(notes[0].text, "Re-hired after its tab was closed: lead (was t1, now t41), ada (was t2, now t42).");
  assert.equal(notes[0].from, "t41");
  assert.equal(t.names.t42.name, "ada");
  assert.equal(t.names.t42.helper, true);
  const o = C.getThread(other.id);
  assert.deepEqual(o.members.sort(), ["t42", "t5"]);
  assert.equal(o.messages.at(-1).text, "Re-hired after its tab was closed: ada (was t2, now t42).");
  assert.equal(C.getThread(none.id).messages.length, 0);
  // A thread still in the index whose document is gone is passed over.
  const gone = C.createThread({ topic: "Gone", from: "t1", to: [] });
  C.setDoc(`office.thread.${gone.id}`, null, C.getDoc(`office.thread.${gone.id}`).version);
  assert.deepEqual(C.rejoinThreads({ pairs: [{ old: "t1", address: "t61" }], text: () => "back" }).includes(gone.id), false);
  assert.deepEqual(C.rejoinThreads({ pairs: [], text: () => "" }), []);
  assert.deepEqual(C.rejoinThreads({ pairs: [null, { old: "t9" }], text: () => "" }), []);
});

test("office-say rejoin: pairs on the command line, --why in the note", () => {
  const c = core();
  use(c);
  const team = C.createThread({ topic: "Port the parser", from: "t1", to: ["t2"] });
  const run = (args) => say(c, "", args);
  const r = run(["rejoin", "t1=t51:lead", "t2=t52:ada:helper", "--why", "Herdr stopped"]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`rejoined ${team.id}`));
  const t = C.getThread(team.id);
  assert.deepEqual(t.members.sort(), ["t51", "t52"]);
  assert.equal(t.messages.at(-1).text, "Re-hired after Herdr stopped: lead (was t1, now t51), ada (was t2, now t52).");
  const j = run(["rejoin", "t9=t99", "--json"]);
  assert.deepEqual(JSON.parse(j.stdout), { threads: [] });
  assert.match(run(["rejoin", "t9=t99"]).stdout, /no thread names them/);
  const bad = run(["rejoin", "nonsense"]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /usage: office-say rejoin/);
  assert.equal(run(["rejoin"]).status, 1);
});

test("office-say kiro-claim: a terminal that is no live Kiro gets none; no terminal is a usage error", () => {
  const c = core();
  const r = say(c, "", ["kiro-claim", "t1"], { env: { OFFICE_KIRO_BIN: "/bin/false" } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).none, true);
  const u = say(c, "", ["kiro-claim"]);
  assert.equal(u.status, 1);
  assert.match(u.stderr, /usage: office-say kiro-claim/);
});

test("rejoinThread: a gone thread is null; members without a list are none", () => {
  const map = new Map([["t1", { address: "t9", name: "lead" }]]);
  assert.equal(rejoinThread(null, map), null);
  const t = rejoinThread({ from: "t5" }, map);
  assert.deepEqual(t.members, []);
  assert.equal(t.from, "t5");
});

test("office-say remote-copy: one JSON line; a machine that can't be asked is an error, exit 1", () => {
  const c = core();
  const r = say(c, "", ["remote-copy", "nowhere", process.execPath, "/tmp/hol-no-such-root"]);
  assert.equal(r.status, 1);
  const got = JSON.parse(r.stdout.trim().split("\n").pop());
  assert.equal(got.state, "error");
  assert.match(got.error, /could not ask the machine/);
  const u = say(c, "", ["remote-copy", "studio"]);
  assert.equal(u.status, 1);
  assert.match(u.stderr, /usage: office-say remote-copy/);
});
