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
  assert.equal(DEMO_STEP_COUNT, 27);
  for (let n = 0; n < DEMO_STEP_COUNT; n += 1) {
    const s = demoStep(n);
    assert.deepEqual(Object.keys(s).sort(), ["card", "dock", "helpers", "hidden", "mark", "open", "perms", "reset", "status", "theme"], `step ${n}`);
    assert.ok(Array.isArray(s.hidden));
    assert.equal(typeof s.status, "object");
  }
});

test("demo steps: not a step is null", () => {
  for (const n of [-1, DEMO_STEP_COUNT, 100, 1.5, NaN, "1", null, undefined, Infinity]) assert.equal(demoStep(n), null, String(n));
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
    // People are d1...d8; d1s, d1t and d1u are Dev's helpers (the tour's graph).
    for (const id of [...s.hidden, ...(s.card ? [s.card] : [])]) assert.match(id, /^d\d$/);
    for (const id of Object.keys(s.status)) assert.match(id, /^d\d([stu])?$/);
    for (const id of s.helpers) assert.match(id, /^d(1[tu]|3s)$/);
    for (const id of Object.keys(s.perms)) assert.match(id, /^d\d$/, "perms name demo desks only");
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

test("demo steps: the tour's pictures start from nothing (reset), not from the README story", () => {
  // Harbor only, with three desks, so the new one lands right of Bo and left of the card.
  assert.deepEqual(demoStep(9), { hidden: ["d5", "d6", "d7", "d8"], helpers: [], status: { d3: "working", d4: "idle" }, perms: {}, card: null, dock: null, theme: "cyberpunk", open: null, mark: null, reset: true });
  assert.deepEqual(demoStep(10).hidden, ["d5", "d7", "d8"], "the new desk appears; the rest stay away");
  assert.equal(demoStep(10).reset, false, "only the step that starts over resets");
  assert.equal(demoStep(11).card, "d6", "then its card opens");
  assert.equal(demoStep(11).status.d3, "working", "nothing of step 4's approval carries over");
  assert.deepEqual(demoStep(12).hidden, ["d3", "d4", "d5", "d6", "d7", "d8"], "the graph picture: Dev alone, with its helpers");
  assert.deepEqual(demoStep(12).helpers, ["d1t", "d1u"], "Dev's two extra helpers");
  assert.deepEqual([demoStep(12).status.d1s, demoStep(12).status.d1t, demoStep(12).status.d1u], ["working", "working", "done"]);
  assert.equal(demoStep(12).theme, "cyberpunk");
  assert.deepEqual(demoStep(0).helpers, [], "the README story has no extra helpers");
  assert.equal(demoStep(12).reset, true, "the graph picture starts with fresh status times too");
  assert.equal(demoStep(12).card, null);
  assert.equal(demoStep(13).status.d1t, "blocked", "the helper tests needs you");
  assert.equal(demoStep(13).status.d1s, "working", "eslint stays busy");
  assert.equal(demoStep(14).card, "d1");
  assert.equal(demoStep(8).theme, "starship", "the README story is unchanged");
});

test("demo steps: the hire picture opens the Team menu, then Hire, each with its mark, then the desk appears", () => {
  assert.deepEqual(demoStep(19).hidden, ["d5", "d6", "d7", "d8"]);
  assert.deepEqual([demoStep(19).open, demoStep(19).mark], [null, null]);
  assert.deepEqual([demoStep(20).open, demoStep(20).mark], ["team", "team-hire"]);
  assert.deepEqual([demoStep(21).open, demoStep(21).mark], ["hire", "hire-kiro"], "open and mark are the step's own, not carried");
  assert.deepEqual([demoStep(22).open, demoStep(22).mark, demoStep(22).hidden], [null, null, ["d5", "d6", "d7", "d8"]], "the window goes, no desk yet");
  assert.deepEqual([demoStep(23).hidden, demoStep(23).status.d6], [["d5", "d7", "d8"], "working"], "Ede's desk appears");
  assert.equal(demoStep(24).mark, "view-switch", "the graph picture starts on the header's Graph button");
  assert.deepEqual(demoStep(24).helpers, ["d1t", "d1u"]);
  for (let n = 0; n < DEMO_STEP_COUNT; n += 1) {
    const s = demoStep(n);
    assert.ok([null, "team", "hire"].includes(s.open), `step ${n} open`);
    assert.ok([null, "team-hire", "hire-kiro", "view-switch"].includes(s.mark), `step ${n} mark`);
  }
});

test("demo steps: the helpers picture flips Ada's switches, then a helper joins", () => {
  assert.deepEqual(demoStep(15).hidden, ["d1", "d4", "d5", "d6", "d7", "d8"], "Ada alone");
  assert.deepEqual(demoStep(15).perms, { d3: { hire: "off", talk: "off" } });
  assert.equal(demoStep(15).reset, true);
  assert.equal(demoStep(16).card, "d3", "her card opens");
  assert.deepEqual(demoStep(17).perms, { d3: { hire: "helpers", talk: "family", max: 3 } }, "each field is merged over the one before");
  assert.deepEqual(demoStep(18).helpers, ["d3s"]);
  assert.equal(demoStep(18).status.d3s, "working");
  assert.deepEqual(demoStep(14).perms, {}, "other steps set no switches");
  const a = demoStep(17);
  a.perms.d3.hire = "x";
  assert.equal(demoStep(17).perms.d3.hire, "helpers", "a returned state is a copy");
});

test("demo steps: the cover picture is all of Harbor at work in two rows, then Cass needs you", () => {
  const s = demoStep(25);
  assert.equal(s.reset, true, "it starts over");
  assert.deepEqual(s.hidden, [], "everyone: Lighthouse beside Harbor keeps Harbor at four desks to a row");
  assert.deepEqual(s.helpers, ["d3s"], "Ada's fixtures helper beside Dev's eslint");
  assert.deepEqual(s.status, { d1: "working", d1s: "working", d3: "working", d3s: "working", d4: "working", d5: "working", d6: "working", d7: "working", d8: "working" });
  assert.equal(s.theme, "cyberpunk");
  assert.deepEqual([s.card, s.dock, s.open, s.mark], [null, null, null, null]);
  const t = demoStep(26);
  assert.equal(t.status.d5, "blocked", "Cass needs you, and walks up to the front");
  assert.equal(t.status.d4, "working", "the rest keep working");
  assert.equal(t.reset, false);
});
