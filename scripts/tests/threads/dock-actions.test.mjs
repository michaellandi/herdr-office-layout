// The docked Threads column's actions (main.js): the ⋯ menu's open and close,
// and Mark done, which closes the thread with the person's result. No drawing
// (dock.draw.test.mjs draws the column). Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: { spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})" } });
const { default: Office } = await import("../../../mods/office/main.js");

const thread = () => ({ id: "th-dock01", topic: "Document the rate limits page", from: "t1", members: ["t1", "t5"], created: 1, messages: [] });

test("toggleDockMenu: open for one thread, the same id again or null closes it and disarms Delete", () => {
  const view = Object.create(Office.prototype);
  Object.assign(view, { dockMenu: null, deleteArmed: null });
  let notified = 0;
  const cx = { notify: () => { notified += 1; } };
  view.toggleDockMenu("th-dock01", cx);
  assert.equal(view.dockMenu, "th-dock01");
  view.deleteArmed = "th-dock01";
  view.toggleDockMenu("th-dock01", cx);
  assert.deepEqual([view.dockMenu, view.deleteArmed, notified], [null, null, 2]);
  view.toggleDockMenu("th-dock01", null);
  view.toggleDockMenu("th-other", null);
  assert.equal(view.dockMenu, "th-other", "another thread's id moves it");
});

test("markThreadDone: the person's result of done, through office-say; a failure says why", async () => {
  const real = Object.create(Office.prototype);
  const said = [];
  Object.assign(real, { currentThread: () => thread(), officeSay: async (a) => { said.push(a); }, pollThreads() {}, threadNote: "x" });
  let task = null;
  real.markThreadDone({ spawn: (f) => { task = f({ notify() {} }); } });
  await task;
  assert.deepEqual(said, [["say", "th-dock01", "result", "Marked done.", "--state", "done", "--from", "you", "--quiet"]]);
  assert.equal(real.threadNote, "");
  real.officeSay = async () => { throw new Error("no core"); };
  real.markThreadDone({ spawn: (f) => { task = f({ notify() {} }); } });
  await task;
  assert.equal(real.threadNote, "Failed: no core");
  Object.assign(real, { currentThread: () => null });
  real.markThreadDone({ spawn: () => assert.fail("nothing to mark") });
});
