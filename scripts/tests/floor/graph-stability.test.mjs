import { test } from "node:test";
import assert from "node:assert/strict";
import { buildForest, layoutForest } from "../../../mods/office/src/graph-layout.js";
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

// Trees before a changed one keep their place to the pixel at a fixed width
// (what graph.js passes: only the window's width, never the content).
const W = 2400;
const same = (before, after, list, msg) => {
  for (const a of list) assert.deepEqual([after[a].x, after[a].y], [before[a].x, before[a].y], `${msg || ""} ${a}`);
};
const fan = (n, parent, from = 100) => Array.from({ length: n }, (_, i) => T(`${parent}-f${i}`, parent, from + i));

test("a new helper under the last desk's tree: every other tree stays where it was", () => {
  const before = at(graph(base(), { width: W }));
  const args = base();
  args.terminals.push(T("d2", "d", 20));
  const after = at(graph(args, { width: W }));
  same(before, after, Object.keys(before).filter((a) => !["d", "t3"].includes(a)));
  assert.ok(after.d2, "the new helper is drawn");
});

test("a new helper in an early tree: every earlier tree keeps its place, only its own tree grows", () => {
  const args = base();
  args.terminals.push(...fan(11, "t2", 50)); // t2's tree
  const before = at(graph(args, { width: W }));
  const more = base();
  more.terminals.push(...fan(11, "t2", 50), T("c-new", "c", 99)); // one more under t2's helper c
  const g = graph(more, { width: W });
  assert.deepEqual(overlapping(g.nodes), []);
  const after = at(g);
  same(before, after, ["t1", "a", "b", "a1", "a2", "b1"], "earlier tree");
  assert.ok(after["c-new"]);
});

test("a new helper never changes another desk's grid: the columns come from its own parent's count", () => {
  const args = base();
  args.terminals.push(...fan(5, "t1", 50)); // 5 + a, b = 7 under t1: three columns
  const before = at(graph(args, { width: W }));
  const more = base();
  more.terminals.push(...fan(5, "t1", 50), ...fan(11, "t3", 70));
  const after = at(graph(more, { width: W }));
  same(before, after, ["t1", "a", "b", "a1", "a2", "b1", "t2", "c"]);
});

test("a new youngest sibling leaves older siblings alone when the parent already has several children", () => {
  const args = base();
  args.terminals = args.terminals.filter((t) => t.address !== "b1").concat([T("a3", "a", 8)]);
  const before = at(graph(args, { width: W }));
  args.terminals.push(T("a4", "a", 99));
  const after = at(graph(args, { width: W }));
  same(before, after, ["a1", "a2", "a3"]);
  assert.ok(after.a4.y > after.a3.y);
});

test("a helper leaving moves only what was below it, not the trees before it", () => {
  const before = at(graph(base(), { width: W }));
  const args = base();
  args.terminals = args.terminals.filter((t) => t.address !== "d");
  const after = at(graph(args, { width: W }));
  assert.equal(after.d, undefined);
  same(before, after, ["t1", "a", "b", "a1", "a2", "b1", "t2", "c"]);
});

test("folding one node leaves earlier trees where they were", () => {
  const before = at(graph(base(), { width: W }));
  const f = at(graph({ ...base(), collapsed: new Set(["c"]) }, { width: W }));
  same(before, f, ["t1", "a", "b", "a1", "a2", "b1", "t2"]);
  const g = at(graph({ ...base(), collapsed: new Set(["t1"]) }, { width: W }));
  assert.ok(g.t1 && !g.a, "the folded desk keeps its capsule and loses its helpers");
});

test("a second machine joining does not move the first machine's band", () => {
  const solo = at(graph({ ...base(), machines: [null] }, { width: W }));
  const args = base();
  args.desks.push(D("studio/t1", "lab", "studio"));
  args.terminals.push(T("studio/h", "studio/t1", 1));
  args.machines = [null, "studio"];
  const both = at(graph(args, { width: W }));
  same(solo, both, Object.keys(solo));
});

test("only the width re-flows: the same forest at two widths differs, at the same width it does not", () => {
  const a = pos(graph(base(), { width: 3000 }));
  assert.deepEqual(pos(graph(base(), { width: 3000 })), a);
  assert.notDeepEqual(pos(graph(base(), { width: 200 })), a);
});

test("status never moves a strip or the rail either", () => {
  const before = graph(base(), { width: W });
  const args = base();
  args.terminals = args.terminals.map((t) => ({ ...t, status: "blocked" }));
  const after = graph(args, { width: W });
  assert.deepEqual(after.strips, before.strips);
  assert.deepEqual(after.rail, before.rail);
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
