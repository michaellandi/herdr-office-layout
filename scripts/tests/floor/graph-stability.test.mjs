import { test } from "node:test";
import assert from "node:assert/strict";
import { buildForest, layoutForest } from "../../../mods/office/graph-layout.js";
import { term as T, deskNode as D, overlapping } from "./fixtures.mjs";

const graph = (args, opts) => layoutForest(buildForest(args), opts);
const at = (g) => Object.fromEntries(g.nodes.map((n) => [n.address, n]));
const pos = (g) => g.nodes.map((n) => [n.address, n.x, n.y, n.w, n.h]);

const base = () => ({
  desks: [D("t1", "harbor"), D("t2", "harbor"), D("t3", "web")],
  terminals: [
    T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4), T("b1", "b", 5),
    T("c", "t2", 6), T("d", "t3", 7),
  ],
});

test("a node changing status moves nobody", () => {
  const before = graph(base());
  for (const status of ["working", "blocked", "done", "unsure", "shell"]) {
    const args = base();
    args.terminals = args.terminals.map((t) => (["a1", "c", "d"].includes(t.address) ? { ...t, status } : t));
    const after = graph(args);
    assert.deepEqual(pos(after), pos(before), status);
    assert.equal(after.width, before.width);
    assert.equal(after.height, before.height);
  }
});

test("a desk changing status or name moves nobody", () => {
  const before = graph(base());
  const args = base();
  args.desks = args.desks.map((d) => ({ ...d, status: "blocked", name: "Ada" }));
  assert.deepEqual(pos(graph(args)), pos(before));
});

test("input order of the lists does not move anyone (children go by start order)", () => {
  const before = graph(base());
  const args = base();
  args.terminals.reverse();
  assert.deepEqual(pos(graph(args)), pos(before));
});

test("a new helper under the last desk's tree: everything else stays where it was", () => {
  const before = at(graph(base()));
  const args = base();
  args.terminals.push(T("d2", "d", 20));
  const after = at(graph(args));
  for (const a of Object.keys(before)) {
    assert.equal(after[a].x, before[a].x, `${a} keeps its column`);
    if (a !== "d" && a !== "t3") assert.equal(after[a].y, before[a].y, `${a} keeps its row`);
  }
  assert.ok(after.d2, "the new helper is drawn");
});

test("a new helper in an early tree moves only that tree's lower rows and the trees after; earlier trees and all columns stay", () => {
  const before = at(graph(base()));
  const args = base();
  args.terminals.push(T("b2", "b", 30)); // under b, in t1's tree
  const g = graph(args);
  assert.deepEqual(overlapping(g.nodes), []);
  const after = at(g);
  for (const a of Object.keys(before)) assert.equal(after[a].x, before[a].x, `${a} keeps its column`);
  // t1's tree grows downward; t2 and t3 are after it, so they move down or not at all.
  for (const a of ["t2", "c", "t3", "d"]) assert.ok(after[a].y >= before[a].y, `${a} does not move up`);
  // Nothing in t1's tree above the new helper's parent moves up.
  assert.equal(after.a1.y, before.a1.y, "a first sibling subtree with several rows keeps its row");
});

test("a new youngest sibling leaves older siblings' rows alone when the parent already has several children", () => {
  const args = base();
  args.terminals = args.terminals.filter((t) => t.address !== "b1").concat([T("a3", "a", 8)]);
  const before = at(graph(args));
  args.terminals.push(T("a4", "a", 99));
  const after = at(graph(args));
  for (const a of ["a1", "a2", "a3"]) assert.equal(after[a].y, before[a].y, `${a} did not move`);
  assert.ok(after.a4.y > after.a3.y);
});

test("trees before the changed one are untouched, to the pixel", () => {
  const first = graph(base());
  const args = base();
  args.terminals.push(T("c2", "c", 40), T("c3", "c", 41)); // t2's tree
  const second = graph(args);
  const keep = ["t1", "a", "b", "a1", "a2", "b1"];
  for (const a of keep) {
    const p = at(first)[a];
    const q = at(second)[a];
    assert.deepEqual([q.x, q.y], [p.x, p.y], a);
  }
});

test("a helper leaving moves only what was below it", () => {
  const before = at(graph(base()));
  const args = base();
  args.terminals = args.terminals.filter((t) => t.address !== "d");
  const after = at(graph(args));
  assert.equal(after.d, undefined);
  for (const a of ["t1", "a", "b", "a1", "a2", "b1", "t2", "c"]) assert.deepEqual([after[a].x, after[a].y], [before[a].x, before[a].y], a);
});

test("folding one node leaves earlier trees where they were and never moves a column", () => {
  const before = at(graph(base()));
  const f = at(graph({ ...base(), collapsed: new Set(["c"]) }));
  for (const a of ["t1", "a", "b", "a1", "a2", "b1", "t2"]) assert.deepEqual([f[a].x, f[a].y], [before[a].x, before[a].y], a);
  const g = at(graph({ ...base(), collapsed: new Set(["t1"]) }));
  for (const a of ["t2", "c", "t3", "d"]) assert.ok(g[a].y <= before[a].y, `${a} moves up, not down, when a tree folds`);
  assert.equal(g.t2.x, before.t2.x);
});

test("a second machine joining does not move the first machine's band", () => {
  const solo = at(graph({ ...base(), machines: [null] }));
  const args = base();
  args.desks.push(D("studio/t1", "lab", "studio"));
  args.terminals.push(T("studio/h", "studio/t1", 1));
  args.machines = [null, "studio"];
  const both = at(graph(args));
  for (const a of Object.keys(solo)) assert.deepEqual([both[a].x, both[a].y], [solo[a].x, solo[a].y], a);
});

test("promoting a helper to a desk (it gets a pane) re-roots its subtree and nothing overlaps", () => {
  const args = base();
  const before = graph(args);
  const promoted = graph({ ...args, desks: [...args.desks.slice(0, 1), D("b", "harbor"), ...args.desks.slice(1)], panes: [{ terminal: "b" }] });
  assert.deepEqual(overlapping(promoted.nodes), []);
  assert.equal(at(promoted).b.depth, 0);
  assert.equal(at(promoted).b1.depth, 1);
  assert.equal(promoted.nodes.length, before.nodes.length);
});
