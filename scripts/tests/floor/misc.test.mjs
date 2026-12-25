import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { lookSuffix, tokenId } from "../../../mods/office/src/lookkey.js";
import { DEMO_STEP_COUNT, demoStep, parseStepCommand } from "../../../mods/office/src/demo-steps.js";

// view.js imports Herdr's own "herdr" module, which only exists inside the app.
// A tiny resolver stands in for it: shared(name) reads globalThis.__sharedDocs.
register(
  "data:text/javascript," +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (specifier === "herdr") return { url: "data:text/javascript," + encodeURIComponent("export const shared = (n) => (globalThis.__sharedDocs || {})[n];"), shortCircuit: true };
  return next(specifier, context);
}`),
);
const { VIEW_DOC, viewNow } = await import("../../../mods/office/src/view.js");

test("lookSuffix: a dash and the theme id, safe for an element name", () => {
  assert.equal(lookSuffix("dark"), "-dark");
  assert.equal(lookSuffix("Starship"), "-starship");
  assert.equal(lookSuffix("my theme!"), "-mytheme");
  assert.equal(lookSuffix("a_b-c9"), "-a_b-c9");
  assert.equal(lookSuffix("日本"), "");
  for (const v of ["", null, undefined, 0, "   "]) assert.equal(lookSuffix(v), "", String(v));
});

test("tokenId: the base with the look; switching themes makes a different id, moving within a theme does not", () => {
  assert.equal(tokenId("desk-t1", "night"), "desk-t1-night");
  assert.equal(tokenId("who-t3", ""), "who-t3");
  assert.equal(tokenId("who-t3", undefined), "who-t3");
  assert.notEqual(tokenId("desk-t1", "dark"), tokenId("desk-t1", "retro"));
  assert.equal(tokenId("desk-t1", "dark"), tokenId("desk-t1", "dark"));
  assert.equal(tokenId("desk-t1", "Dark"), tokenId("desk-t1", "dark"), "case does not matter");
});

test("demo steps: a fixed number, and each step is a complete state", () => {
  assert.equal(DEMO_STEP_COUNT, 9);
  for (let n = 0; n < DEMO_STEP_COUNT; n += 1) {
    const s = demoStep(n);
    assert.deepEqual(Object.keys(s).sort(), ["card", "dock", "hidden", "status", "theme"], `step ${n}`);
    assert.ok(Array.isArray(s.hidden));
    assert.equal(typeof s.status, "object");
  }
});

test("demo steps: not a step is null", () => {
  for (const n of [-1, DEMO_STEP_COUNT, 9, 100, 1.5, NaN, "1", null, undefined, Infinity]) assert.equal(demoStep(n), null, String(n));
});

test("demo steps: step 0 is the opening state; later steps build on earlier ones", () => {
  const s0 = demoStep(0);
  assert.equal(s0.theme, "cyberpunk");
  assert.deepEqual(s0.hidden, ["d6"]);
  assert.deepEqual(s0.status, { d4: "idle", d3: "working" });
  assert.equal(s0.card, null);
  assert.equal(s0.dock, "demo-docs-limits");
  const s1 = demoStep(1);
  assert.equal(s1.status.d4, "working");
  assert.equal(s1.status.d3, "working", "unchanged people keep their status");
  assert.equal(s1.theme, "cyberpunk");
  assert.equal(s1.dock, "demo-docs-limits");
});

test("demo steps: the tour's story: helper hired, approval asked, card opened, cleared", () => {
  assert.equal(demoStep(2).theme, "dark");
  assert.deepEqual(demoStep(2).hidden, ["d6"]);
  assert.deepEqual(demoStep(3).hidden, [], "the helper takes a desk");
  assert.equal(demoStep(3).status.d6, "working");
  assert.equal(demoStep(4).theme, "night");
  assert.equal(demoStep(4).status.d3, "blocked");
  assert.equal(demoStep(5).card, "d3");
  assert.equal(demoStep(5).status.d3, "blocked", "the approval is still waiting while the card is open");
  assert.equal(demoStep(6).theme, "starship");
  assert.equal(demoStep(7).status.d3, "working");
  assert.equal(demoStep(7).status.d4, "idle");
  assert.equal(demoStep(7).card, null);
  assert.deepEqual(demoStep(8), demoStep(7), "step 8 is a hold");
});

test("demo steps: only known themes, and only people who exist", () => {
  const themes = new Set(["cyberpunk", "dark", "night", "starship"]);
  for (let n = 0; n < DEMO_STEP_COUNT; n += 1) {
    const s = demoStep(n);
    assert.ok(themes.has(s.theme), s.theme);
    for (const id of [...Object.keys(s.status), ...s.hidden, ...(s.card ? [s.card] : [])]) assert.match(id, /^d\d$/);
  }
});

test("demo steps: a returned state can be changed without changing the script", () => {
  const a = demoStep(3);
  a.hidden.push("d9");
  a.status.d9 = "x";
  const b = demoStep(3);
  assert.deepEqual(b.hidden, []);
  assert.equal(b.status.d9, undefined);
});

test("parseStepCommand: demo-step-N, demo-step-off, and nothing else", () => {
  assert.equal(parseStepCommand("demo-step-0"), 0);
  assert.equal(parseStepCommand("demo-step-8"), 8);
  assert.equal(parseStepCommand("demo-step-42"), 42, "it parses; demoStep rejects what is out of range");
  assert.equal(parseStepCommand("demo-step-off"), null);
  for (const bad of ["demo-step-", "demo-step--1", "demo-step-1.5", "demo-step-x", "demo-step-1 ", " demo-step-1", "Demo-step-1", "demo-step-off2", "", null, undefined, 3, "step-1"]) assert.equal(parseStepCommand(bad), undefined, String(bad));
});

test("view: the office unless the shared document says graph", () => {
  assert.equal(VIEW_DOC, "office.view");
  globalThis.__sharedDocs = {};
  assert.equal(viewNow(), "office");
  globalThis.__sharedDocs = { [VIEW_DOC]: "graph" };
  assert.equal(viewNow(), "graph");
  for (const v of ["office", "Graph", "", null, 5, {}, "threads"]) {
    globalThis.__sharedDocs = { [VIEW_DOC]: v };
    assert.equal(viewNow(), "office", String(v));
  }
  delete globalThis.__sharedDocs;
  assert.equal(viewNow(), "office");
});
