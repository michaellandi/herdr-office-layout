// The rail (draw.js drawRail, railLevel), drawn for real against the host
// stand-in at each width step. It has no space / tab name (the header's space
// menu and Herdr's tab bar show both), and what gives way, step by step, is
// the same as before, except that the filter box stays a box down to 520
// points (it became an icon under 670, when the name took that room). Every
// name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

const SPACE = { id: "sp-harbor", name: "harbor", active: true, tabs: [{ id: "tb1", name: "api", active: true }], machine: null };
registerHostStub({ herdr: {
  spaces: `() => [${JSON.stringify(SPACE)}]`, terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})", props: "() => ({ role: 'rail' })",
} });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const ids = (root) => walk(root).map(idOf).filter(Boolean);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));

function rail(width) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "rail", railW: width, filterInput: {}, themeId: () => "dark" });
  return D.drawRail(view);
}

test("the steps: each width gives its level, widest first", () => {
  assert.deepEqual([1200, 780, 779, 520, 519, 450, 449, 345, 344, 305, 304, 235, 234, 190, 189, 10].map(D.railLevel), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
  assert.equal(D.railLevel(0), 0, "not measured yet: everything");
  assert.deepEqual(D.RAIL_STEPS.map((s) => s.level), [0, 1, 2, 3, 4, 5, 6, 7]);
});

test("no space / tab name at any width", () => {
  for (const w of [1200, 700, 600, 400, 320, 250, 200, 100]) {
    const t = texts(rail(w)).join("\n");
    assert.ok(!t.includes("harbor") && !t.includes("  /  "), `${w}: ${t}`);
  }
});

test("what is drawn at each step", () => {
  const has = (w, id) => ids(rail(w)).includes(id);
  // The filter box while it fits, then its icon, then nothing.
  assert.ok(has(1200, "office-filter") && has(700, "office-filter") && has(530, "office-filter"), "the box has the room the name had");
  assert.ok(!has(510, "office-filter") && has(510, "filter-btn") && has(320, "filter-btn"));
  assert.ok(!has(240, "filter-btn"));
  // Team and Threads, then Threads alone, then neither; the arrows go last.
  assert.ok(has(320, "team-btn") && !has(240, "team-btn"));
  assert.ok(has(240, "threads-btn") && !has(189, "threads-btn"));
  assert.ok(has(200, "rail-up") && !has(189, "rail-up"));
  for (const w of [1200, 320, 100]) assert.ok(has(w, "artifacts-btn"), `${w}: Artifacts stays`);
  // Team and Threads are named only at the widest step.
  assert.ok(texts(rail(1200)).includes("Team ▾"));
  assert.ok(!texts(rail(700)).includes("Team ▾"));
});
