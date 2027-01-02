// source.js on the demo floor: the demo script's steps change the made-up
// helper's status too (the tour's graph picture), and hide and show desks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// source.js imports Herdr's own "herdr" module, which only exists inside the
// app. A tiny resolver stands in for it: shared(name) reads globalThis.__sharedDocs.
register(
  "data:text/javascript," +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === "herdr") return { url: "data:text/javascript," + encodeURIComponent("export const shared = (n) => (globalThis.__sharedDocs || {})[n];"), shortCircuit: true };
  return next(specifier, context);
}`),
);
const S = await import("../../../mods/office/src/source.js");

const at = (step) => { globalThis.__sharedDocs = { "office.demo": true, "office.demo.step": step }; };

test("the demo helpers follow the script: Dev's three at step 12, tests needs you at 13, only eslint otherwise", () => {
  const row = () => S.demoTerminalsNow().map((t) => [t.address, t.parent, t.name, t.status]);
  at(12);
  assert.deepEqual(row(), [["d1s", "d1", "eslint", "working"], ["d1t", "d1", "tests", "working"], ["d1u", "d1", "docs", "done"]]);
  at(13);
  assert.deepEqual(row().map((r) => r[3]), ["working", "blocked", "done"]);
  at(0);
  assert.deepEqual(row(), [["d1s", "d1", "eslint", null]], "the README story has the one helper, as it is");
  globalThis.__sharedDocs = { "office.demo": true };
  assert.deepEqual(row(), [["d1s", "d1", "eslint", null]], "no script: the one helper, as it is");
});

test("DEMO_ADDRESSES: every made-up desk and helper, so a reset step forgets only them", () => {
  assert.deepEqual([...S.DEMO_ADDRESSES].sort(), ["d1", "d1s", "d1t", "d1u", "d3", "d3s", "d4", "d5", "d6", "d7", "d8"]);
});

test("demoPermsOf: the script's switches for a demo desk, only on the demo floor", () => {
  at(15);
  assert.deepEqual(S.demoPermsOf("d3"), { hire: "off", talk: "off" });
  assert.equal(S.demoPermsOf("d1"), null, "a desk the step does not name");
  at(17);
  assert.deepEqual(S.demoPermsOf("d3"), { hire: "helpers", talk: "family", max: 3 });
  globalThis.__sharedDocs = { "office.demo": false, "office.demo.step": 17 };
  assert.equal(S.demoPermsOf("d3"), null, "not on a real floor, whatever the step says");
  globalThis.__sharedDocs = { "office.demo": true };
  assert.equal(S.demoPermsOf("d3"), null, "no script");
});

test("Ada's helper fixtures is there only in the helpers picture's last step", () => {
  at(17);
  assert.equal(S.demoTerminalsNow().some((t) => t.address === "d3s"), false);
  at(18);
  const t = S.demoTerminalsNow().find((x) => x.address === "d3s");
  assert.deepEqual([t.parent, t.name, t.status], ["d3", "fixtures", "working"]);
});

test("demoOpen and demoMark: the step's window and ring, only on the demo floor", () => {
  at(20);
  assert.deepEqual([S.demoOpen(), S.demoMark()], ["team", "team-hire"]);
  at(22);
  assert.deepEqual([S.demoOpen(), S.demoMark()], [null, null]);
  globalThis.__sharedDocs = { "office.demo": false, "office.demo.step": 20 };
  assert.deepEqual([S.demoOpen(), S.demoMark()], [null, null], "not on a real floor");
  globalThis.__sharedDocs = { "office.demo": true };
  assert.deepEqual([S.demoOpen(), S.demoMark()], [null, null], "no script");
});
