import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildForest, layoutForest, capNodes, budgetWords, talkEdges, fixedCols, machineOf, MAX_NODES, GRAPH,
} from "../../../mods/office/src/graph-layout.js";
import { DEPTH_CAP } from "../../../mods/office/src/subtree.js";
import { term as T, deskNode as D, overlapping } from "./fixtures.mjs";

const graph = (args, opts) => layoutForest(buildForest(args), opts);
const at = (g) => Object.fromEntries(g.nodes.map((n) => [n.address, n]));
const mid = (n) => n.y + n.pillH / 2;
const walk = (forest) => {
  const out = [];
  const go = (n) => { out.push(n); n.children.forEach(go); };
  forest.forEach((b) => b.spaces.forEach((s) => s.roots.forEach(go)));
  return out;
};

// A small seeded generator so the random forests are the same every run.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomForest(seed) {
  const r = rng(seed);
  const desks = [];
  const terminals = [];
  const nd = 1 + Math.floor(r() * 4);
  const machines = [null, "studio"];
  const addrs = [];
  for (let i = 0; i < nd; i += 1) {
    const m = machines[Math.floor(r() * 2)];
    const a = `${m ? `${m}/` : ""}d${i}`;
    desks.push(D(a, ["harbor", "web", "api"][Math.floor(r() * 3)], m));
    addrs.push(a);
  }
  const nh = Math.floor(r() * 25);
  for (let i = 0; i < nh; i += 1) {
    const parent = addrs[Math.floor(r() * addrs.length)];
    const m = machineOf(parent);
    const a = `${m ? `${m}/` : ""}h${i}`;
    terminals.push(T(a, parent, Math.floor(r() * 50), { status: ["working", "idle", "blocked"][Math.floor(r() * 3)] }));
    addrs.push(a);
  }
  return { desks, terminals, machines };
}

test("machineOf: the machine part of an address", () => {
  assert.equal(machineOf("studio/t3"), "studio");
  assert.equal(machineOf("t3"), null);
  assert.equal(machineOf(""), null);
  assert.equal(machineOf(null), null);
  assert.equal(machineOf("/t3"), null);
  assert.equal(machineOf("a/b/t3"), "a/b");
});

test("capNodes: a cut at the limit, with a count of what was left out", () => {
  const nodes = Array.from({ length: MAX_NODES + 7 }, (_, i) => ({ address: `n${i}` }));
  const r = capNodes(nodes);
  assert.equal(MAX_NODES, 160);
  assert.equal(r.shown.length, MAX_NODES);
  assert.equal(r.more, 7);
  assert.equal(r.shown[0].address, "n0");
  assert.deepEqual(capNodes(nodes.slice(0, MAX_NODES)), { shown: nodes.slice(0, MAX_NODES), more: 0 });
  assert.deepEqual(capNodes([], 5), { shown: [], more: 0 });
  assert.deepEqual(capNodes(nodes, 0).more, nodes.length);
  assert.equal(capNodes(nodes, 3).shown.length, 3);
});

test("capNodes on a real layout keeps whole trees from the top: every shown helper's parent is shown", () => {
  const terminals = [];
  for (let d = 0; d < 6; d += 1) for (let i = 0; i < 40; i += 1) terminals.push(T(`h${d}-${i}`, i % 5 === 4 ? `h${d}-${i - 1}` : `d${d}`, d * 100 + i));
  const desks = Array.from({ length: 6 }, (_, d) => D(`d${d}`));
  const g = graph({ desks, terminals });
  assert.equal(g.nodes.length, 6 + 240);
  const { shown, more } = capNodes(g.nodes);
  assert.equal(shown.length, MAX_NODES);
  assert.equal(more, g.nodes.length - MAX_NODES);
  const have = new Set(shown.map((n) => n.address));
  const parentOf = new Map(g.edges.map((e) => [e.to, e.from]));
  for (const n of shown) if (n.depth > 0) assert.ok(have.has(parentOf.get(n.address)), `${n.address} has its parent`);
});

test("a single desk: one node, no edges, machine and space labels, sized to its capsule", () => {
  const g = graph({ desks: [D("t1")] });
  assert.equal(g.nodes.length, 1);
  assert.deepEqual(g.edges, []);
  assert.deepEqual(g.labels.map((l) => [l.kind, l.text]), [["machine", "This computer"], ["space", "harbor"]]);
  assert.equal(g.nodes[0].x, GRAPH.pad);
  assert.equal(g.nodes[0].w, GRAPH.deskW);
  assert.ok(g.width >= GRAPH.pad * 2 + GRAPH.deskW);
  assert.ok(g.height >= GRAPH.pad * 2 + GRAPH.deskH);
  assert.equal(g.width, Math.ceil(g.width));
});

test("an empty forest has no size and no boxes", () => {
  for (const f of [[], null, undefined]) {
    const g = layoutForest(f);
    assert.deepEqual(g, { nodes: [], edges: [], labels: [], strips: [], rail: null, width: 0, height: 0 });
  }
  assert.deepEqual(buildForest(), []);
  assert.deepEqual(buildForest({}), []);
  assert.deepEqual(buildForest({ desks: [null, {}, { address: "" }] }), []);
});

test("children stand in the order they started, then by address; a missing start time goes last", () => {
  const terminals = [T("hb", "t1", 5), T("ha", "t1", 5), T("hz", "t1", null), T("hy", "t1", undefined), T("hc", "t1", 1), T("hn", "t1", NaN)];
  const f = buildForest({ desks: [D("t1")], terminals });
  assert.deepEqual(f[0].spaces[0].roots[0].children.map((c) => c.address), ["hc", "ha", "hb", "hn", "hy", "hz"]);
  const g = layoutForest(f);
  // Six helpers: two columns, read row by row in that order.
  const kids = g.nodes.filter((n) => n.depth === 1);
  assert.deepEqual(kids.map((n) => n.address), ["hc", "ha", "hb", "hn", "hy", "hz"]);
  kids.forEach((n, i) => {
    assert.equal(n.x, kids[i % 2].x, `${n.address} column`);
    assert.equal(n.y, kids[i - (i % 2)].y, `${n.address} row`);
    if (i >= 2) assert.ok(n.y > kids[i - 2].y, `${n.address} below the one above`);
  });
});

test("a helper with a finished (not live) terminal is not drawn; one with a pane of its own is a desk", () => {
  const f = buildForest({
    desks: [D("t1"), D("t5")],
    terminals: [T("t5", "t1", 1), T("t6", "t5", 2), T("t7", "t1", 3, { state: "exited" }), T("t8", "t1", 4)],
    panes: [{ terminal: "t5" }, null, {}],
  });
  const roots = f[0].spaces[0].roots;
  assert.deepEqual(roots.map((r) => r.address), ["t1", "t5"]);
  assert.deepEqual(roots[0].children.map((c) => c.address), ["t8"]);
  assert.deepEqual(roots[1].children.map((c) => c.address), ["t6"]);
});

test("a desk listed twice is built once", () => {
  const f = buildForest({ desks: [D("t1"), D("t1")], terminals: [T("h", "t1", 1)] });
  assert.equal(walk(f).length, 2);
});

test("below, hidden and collapsed: folding a node hides its subtree but still counts it", () => {
  const terminals = [T("a", "t1", 1), T("a1", "a", 2), T("a2", "a", 3), T("a1x", "a1", 4), T("b", "t1", 5)];
  const open = buildForest({ desks: [D("t1")], terminals });
  const root = open[0].spaces[0].roots[0];
  assert.equal(root.below, 5);
  assert.equal(root.hidden, 0);
  assert.equal(root.children.length, 2);

  const folded = buildForest({ desks: [D("t1")], terminals, collapsed: new Set(["a"]) });
  const r2 = folded[0].spaces[0].roots[0];
  const a = r2.children.find((c) => c.address === "a");
  assert.equal(a.collapsed, true);
  assert.equal(a.children.length, 0, "nothing drawn below a folded node");
  assert.equal(a.all.length, 2, "but its children are kept for a budget");
  assert.equal(a.below, 3);
  assert.equal(a.hidden, 3);
  assert.equal(r2.below, 5, "an ancestor still counts what is folded below");
  assert.equal(r2.hidden, 0, "and only the folded node reports it hidden");

  const gOpen = layoutForest(open);
  const gFold = layoutForest(folded);
  assert.equal(gOpen.nodes.length, 6);
  assert.equal(gFold.nodes.length, 3, "t1, a and b");
  assert.ok(gFold.height < gOpen.height, "the folded tree is shorter");
  const fa = at(gFold).a;
  assert.equal(fa.collapsed, true);
  assert.equal(fa.hidden, 3);
  assert.equal(fa.below, 3);
  assert.deepEqual(overlapping(gFold.nodes), []);
});

test("folding the desk itself leaves just the desk", () => {
  const f = buildForest({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "t1", 2)], collapsed: new Set(["t1"]) });
  const g = layoutForest(f);
  assert.equal(g.nodes.length, 1);
  assert.equal(g.nodes[0].hidden, 2);
  assert.deepEqual(g.edges, []);
});

test("a collapsed set naming nobody changes nothing", () => {
  const args = { desks: [D("t1")], terminals: [T("a", "t1", 1)] };
  const plain = layoutForest(buildForest(args));
  const stray = layoutForest(buildForest({ ...args, collapsed: new Set(["nobody"]) }));
  assert.deepEqual(stray.nodes.map((n) => [n.address, n.x, n.y]), plain.nodes.map((n) => [n.address, n.x, n.y]));
});

test("the depth cap: deeper agents are counted on the last node drawn, not drawn", () => {
  const chain = Array.from({ length: 12 }, (_, i) => T(`c${i}`, i ? `c${i - 1}` : "t1", i));
  const f = buildForest({ desks: [D("t1")], terminals: chain, cap: 4 });
  const all = walk(f);
  assert.equal(Math.max(...all.map((n) => n.depth)), 4);
  const tip = all.find((n) => n.depth === 4);
  assert.equal(tip.hidden, 12 - 4);
  assert.equal(tip.below, 12 - 4);
  assert.equal(DEPTH_CAP, 6, "the default");
  const dflt = walk(buildForest({ desks: [D("t1")], terminals: chain }));
  assert.equal(Math.max(...dflt.map((n) => n.depth)), DEPTH_CAP);
});

test("a branching tree past the cap counts every cut-off agent once", () => {
  const terminals = [T("a", "t1", 1), T("b", "a", 2), T("c1", "b", 3), T("c2", "b", 4), T("d1", "c1", 5), T("d2", "c1", 6), T("e", "d1", 7)];
  const f = buildForest({ desks: [D("t1")], terminals, cap: 2 });
  const b = walk(f).find((n) => n.address === "b");
  assert.equal(b.hidden, 5, "c1, c2, d1, d2, e");
  assert.deepEqual(walk(f).map((n) => n.address).sort(), ["a", "b", "t1"]);
});

test("cycles: a loop of parents, a self-parent and a parent that is gone each appear once, as roots of 'no desk'", () => {
  const f = buildForest({
    desks: [D("t1")],
    terminals: [T("x", "y", 5), T("y", "x", 4), T("z", "z", 6), T("w", "gone", 7), T("w1", "w", 8)],
  });
  const all = walk(f).map((n) => n.address);
  assert.deepEqual([...all].sort(), ["t1", "w", "w1", "x", "y", "z"], "each terminal exactly once");
  const none = f[0].spaces.find((s) => s.name === "no desk");
  assert.deepEqual(none.roots.map((r) => r.address), ["y", "z", "w"], "a loop's first started is its top; the rest by start");
  assert.ok(none.roots.every((r) => r.orphan === true));
  assert.deepEqual(none.roots.find((r) => r.address === "y").children.map((c) => c.address), ["x"]);
  assert.equal(none.id, "\u0000none", "the 'no desk' space id cannot be a real space id");
  const g = layoutForest(f);
  assert.deepEqual(overlapping(g.nodes), []);
  assert.ok(g.nodes.filter((n) => n.orphan).length >= 3);
});

test("cycles: a long loop through three agents", () => {
  const f = buildForest({ desks: [], terminals: [T("a", "c", 3), T("b", "a", 1), T("c", "b", 2)] });
  const all = walk(f).map((n) => n.address).sort();
  assert.deepEqual(all, ["a", "b", "c"]);
  const root = f[0].spaces[0].roots[0];
  assert.equal(root.address, "b", "the first started is the top");
});

test("a desk whose own parent is set is still a desk, once", () => {
  const f = buildForest({ desks: [D("t1"), D("t2")], terminals: [T("t2", "t1", 1)], panes: [{ terminal: "t2" }] });
  assert.equal(walk(f).filter((n) => n.address === "t2").length, 1);
});

test("an orphan on another machine goes in that machine's 'no desk' space", () => {
  const f = buildForest({ desks: [], terminals: [T("studio/h1", "studio/gone", 1), T("h2", "gone", 2)], machines: [null, "studio"] });
  assert.deepEqual(f.map((b) => b.machine), [null, "studio"]);
  assert.equal(f[1].spaces[0].roots[0].address, "studio/h1");
});

test("machines: this computer first, then Herdr's order, then any seen but unlisted; listed but empty ones are left out", () => {
  const f = buildForest({
    desks: [D("lab/t1", "x", "lab"), D("studio/t1", "y", "studio"), D("t1", "s1"), D("far/t1", "z", "far")],
    machines: [null, "studio", "ghost", "lab"],
  });
  assert.deepEqual(f.map((b) => b.machine), [null, "studio", "lab", "far"]);
});

test("spaces within a machine keep the desk order; a desk with no space id goes under an empty id", () => {
  const f = buildForest({ desks: [D("t1", "web"), D("t2", "api"), D("t3", "web"), { address: "t4" }] });
  assert.deepEqual(f[0].spaces.map((s) => s.id), ["web", "api", ""]);
  assert.deepEqual(f[0].spaces[0].roots.map((r) => r.address), ["t1", "t3"]);
  const g = layoutForest(f);
  assert.deepEqual(g.labels.filter((l) => l.kind === "space").map((l) => l.text), ["web", "api", ""]);
});

test("layout: a fan of 12 helpers is a grid of 4 columns in start order, not one column", () => {
  const fan = Array.from({ length: 12 }, (_, i) => T(`h${i}`, "t1", 100 - i));
  const g = graph({ desks: [D("t1")], terminals: fan }, { width: 2400 });
  assert.deepEqual(overlapping(g.nodes), []);
  const kids = g.nodes.filter((n) => n.depth === 1);
  assert.equal(new Set(kids.map((n) => n.x)).size, 4);
  // Child i is in column i % 4, and reading the grid row by row is start order (h11 started first).
  const order = Array.from({ length: 12 }, (_, i) => `h${11 - i}`);
  assert.deepEqual(kids.map((n) => n.address), order);
  const xs = [...new Set(kids.map((n) => n.x))].sort((p, q) => p - q);
  kids.forEach((n, i) => assert.equal(n.x, xs[i % 4], n.address));
  assert.ok(g.height < 12 * (GRAPH.helperH + GRAPH.gapY), "shorter than one column");
});

test("fixedCols: one column up to 3, then 2, 3 and 4 as a fan-out grows", () => {
  const got = [0, 1, 3, 4, 6, 7, 10, 11, 40].map(fixedCols);
  assert.deepEqual(got, [1, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test("layout: a desk is wider and taller than a helper; helpers of helpers hang below their parent, indented", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "a", 2), T("c", "b", 3)] });
  const n = at(g);
  assert.ok(n.t1.w > n.a.w && n.t1.pillH > n.a.pillH);
  assert.equal(n.t1.w, GRAPH.deskW);
  assert.equal(n.a.w, GRAPH.helperW);
  assert.equal(n.a.x, n.t1.x + n.t1.w + GRAPH.gapX);
  assert.equal(n.b.x, n.a.x + GRAPH.indent);
  assert.equal(n.c.x, n.b.x + GRAPH.indent);
  assert.ok(n.b.y >= n.a.y + n.a.h + GRAPH.gapY && n.c.y >= n.b.y + n.b.h + GRAPH.gapY);
});

test("layout: edges are a comb: one neutral bus, a stub into every helper, straight segments only", () => {
  const fan = Array.from({ length: 5 }, (_, i) => T(`h${i}`, "t1", i));
  const g = graph({ desks: [D("t1")], terminals: [...fan, T("s", "h0", 9)] });
  const n = at(g);
  const stubs = g.edges.filter((e) => e.kind === "tree");
  assert.deepEqual(stubs.map((e) => e.to).sort(), ["h0", "h1", "h2", "h3", "h4", "s"]);
  for (const e of stubs) {
    assert.equal(e.path.length, 2);
    assert.equal(e.path[0][1], e.path[1][1], "a stub is level");
    assert.equal(e.path[1][0], n[e.to].x, "it ends at the child's left side");
    assert.equal(e.path[1][1], n[e.to].y + n[e.to].pillH / 2);
    assert.ok(e.path[0][0] < e.path[1][0]);
  }
  const bus = g.edges.filter((e) => e.kind === "bus");
  assert.ok(bus.length >= 3);
  for (const e of bus) assert.ok(e.path[0][0] === e.path[1][0] || e.path[0][1] === e.path[1][1], "level or upright");
  // The first bus leaves the desk's right side at its middle.
  assert.ok(bus.some((e) => e.path[0][0] === n.t1.x + n.t1.w && e.path[0][1] === n.t1.y + n.t1.pillH / 2));
  // No segment runs through a box.
  for (const e of g.edges) {
    const [[x0, y0], [x1, y1]] = e.path;
    for (const b of g.nodes) {
      if (b.address === e.to && e.kind === "tree") continue;
      const inX = Math.max(x0, x1) > b.x && Math.min(x0, x1) < b.x + b.w;
      const inY = Math.max(y0, y1) > b.y && Math.min(y0, y1) < b.y + b.pillH;
      assert.ok(!(inX && inY), `${e.kind} to ${e.to} runs through ${b.address}`);
    }
  }
});

test("layout: nodes are listed parent first, depth first", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("b1", "b", 4)] });
  assert.deepEqual(g.nodes.map((n) => n.address), ["t1", "a", "a1", "b", "b1"]);
});

test("layout: every node reports its root, depth, desk flag, and the info it was given", () => {
  const g = graph({ desks: [D("t1"), D("t2")], terminals: [T("a", "t1", 1, { name: "docs" }), T("b", "t2", 2)] });
  const n = at(g);
  assert.equal(n.a.root, "t1");
  assert.equal(n.b.root, "t2");
  assert.equal(n.a.info.name, "docs");
  assert.equal(n.t1.desk, true);
  assert.equal(n.a.desk, false);
  assert.equal(n.a.orphan, false);
});

test("layout: with a row for labels, boxes grow, capsules keep their size, and nothing overlaps", () => {
  const terminals = [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4)];
  const plain = graph({ desks: [D("t1")], terminals });
  const lab = graph({ desks: [D("t1")], terminals }, { sizes: { labelH: 18 } });
  assert.ok(lab.nodes.every((n) => n.h === n.pillH + 18));
  assert.deepEqual(overlapping(lab.nodes), []);
  assert.ok(lab.height > plain.height);
  for (const n of lab.nodes) assert.equal(n.pillH, plain.nodes.find((p) => p.address === n.address).pillH);
});

test("layout: GRAPH itself is never changed by passing sizes", () => {
  const before = JSON.stringify(GRAPH);
  graph({ desks: [D("t1")], terminals: [T("a", "t1", 1)] }, { sizes: { deskW: 999, labelH: 40 } });
  assert.equal(JSON.stringify(GRAPH), before);
});

test("layout: sizes change the boxes", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1)] }, { sizes: { deskW: 200, helperW: 120, gapX: 10 } });
  const n = at(g);
  assert.equal(n.t1.w, 200);
  assert.equal(n.a.w, 120);
  assert.equal(n.a.x - (n.t1.x + n.t1.w), 10);
});

test("layout: desks of one space sit side by side when the width allows, and stack when it does not", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("t2", "harbor"), D("t3", "web")] });
  const wide = at(layoutForest(f, { width: 3000 }));
  assert.equal(wide.t2.y, wide.t1.y);
  assert.equal(wide.t2.x, wide.t1.x + GRAPH.deskW + GRAPH.flowGapX);
  const narrow = layoutForest(f, { width: 200 });
  const n = at(narrow);
  assert.equal(n.t2.y - (n.t1.y + n.t1.h), GRAPH.flowGapY);
  assert.deepEqual(overlapping(narrow.nodes), []);
});

test("layout: machines sit side by side in a wide strip and one under the other in a narrow one", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("studio/t1", "lab", "studio")], terminals: [T("h", "t1", 1)], machines: [null, "studio"] });
  const wide = layoutForest(f, { width: 3000 });
  const a = at(wide);
  assert.equal(a["studio/t1"].y, a.t1.y);
  assert.ok(a["studio/t1"].x > a.h.x + a.h.w);
  const narrow = layoutForest(f, { width: 300 });
  const b = at(narrow);
  assert.ok(b["studio/t1"].y > b.h.y + b.h.h);
  assert.ok(wide.width > narrow.width && wide.height < narrow.height);
  assert.deepEqual(overlapping(narrow.nodes), []);
});

test("layout: labels name machines and spaces, with the default and a custom namer", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("studio/t1", "lab", "studio")], machines: [null, "studio"] });
  const g = layoutForest(f);
  assert.deepEqual(g.labels.filter((l) => l.kind === "machine").map((l) => l.text), ["This computer", "studio"]);
  assert.deepEqual(g.labels.filter((l) => l.kind === "machine").map((l) => l.machine), [null, "studio"]);
  assert.deepEqual(g.labels.filter((l) => l.kind === "space").map((l) => [l.text, l.space]), [["harbor", "harbor"], ["lab", "lab"]]);
  const named = layoutForest(f, { names: (m) => (m ? `Machine ${m}` : "Here") });
  assert.deepEqual(named.labels.filter((l) => l.kind === "machine").map((l) => l.text), ["Here", "Machine studio"]);
});

test("layout: a label is never narrower than its words, and sits above its trees", () => {
  const f = buildForest({ desks: [D("t1", "a-very-long-space-name-that-is-wider-than-a-desk-capsule-by-far")] });
  const g = layoutForest(f);
  const sp = g.labels.find((l) => l.kind === "space");
  assert.ok(sp.w > GRAPH.deskW);
  assert.ok(g.width >= sp.x + sp.w + GRAPH.pad);
  assert.ok(sp.y + GRAPH.spaceLabelH <= g.nodes[0].y);
});

test("layout: a very wide machine name widens the band", () => {
  const f = buildForest({ desks: [D("t1")] });
  const g = layoutForest(f, { names: () => "m".repeat(80) });
  assert.ok(g.width > GRAPH.pad * 2 + 80 * 8);
});

test("layout: no label sits over a node", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("t2", "web"), D("studio/t1", "lab", "studio")], terminals: [T("a", "t1", 1), T("b", "t2", 2)], machines: [null, "studio"] });
  for (const opts of [{}, { width: 3000 }, { width: 300 }]) {
    const g = layoutForest(f, opts);
    for (const l of g.labels) for (const n of g.nodes) assert.ok(l.x + l.w <= n.x || n.x + n.w <= l.x || l.y + 20 <= n.y || n.y + n.h <= l.y, `${l.text} over ${n.address}`);
  }
});

test("layout: a space with no trees is skipped without a label", () => {
  const f = [{ machine: null, spaces: [{ id: "empty", name: "empty", roots: [] }, { id: "s", name: "s", roots: buildForest({ desks: [D("t1", "s")] })[0].spaces[0].roots }] }];
  const g = layoutForest(f);
  assert.deepEqual(g.labels.filter((l) => l.kind === "space").map((l) => l.text), ["s"]);
});

test("layout: the strip in a width is never wider than the width, except for one tree wider than it", () => {
  const fan = Array.from({ length: 11 }, (_, i) => T(`h${i}`, "t1", i));
  const f = buildForest({ desks: [D("t1"), D("t2"), D("t3")], terminals: fan });
  const g = layoutForest(f, { width: 2000 });
  assert.ok(g.width <= 2000);
  const tiny = layoutForest(f, { width: 100 });
  assert.ok(tiny.width > 100, "a tree wider than the window still fits whole");
  assert.deepEqual(overlapping(tiny.nodes), []);
});

test("layout: random forests never overlap, show each terminal once, and keep every edge a straight stub or bus", () => {
  for (let seed = 1; seed <= 150; seed += 1) {
    const args = randomForest(seed);
    for (const opts of [{}, { width: 400 }, { width: 3000 }, { sizes: { labelH: 14 } }]) {
      const f = buildForest(args);
      const g = layoutForest(f, opts);
      assert.deepEqual(overlapping(g.nodes), [], `seed ${seed}`);
      const addrs = g.nodes.map((n) => n.address);
      assert.equal(new Set(addrs).size, addrs.length, `seed ${seed}: each once`);
      const expected = new Set([...args.desks.map((d) => d.address), ...args.terminals.map((t) => t.address)]);
      for (const a of addrs) assert.ok(expected.has(a));
      assert.equal(g.edges.filter((e) => e.kind === "tree").length, g.nodes.filter((n) => n.depth > 0).length, `seed ${seed}: one stub per helper`);
      for (const e of g.edges) assert.ok(e.path.length === 2 && (e.path[0][0] === e.path[1][0] || e.path[0][1] === e.path[1][1]), `seed ${seed}: straight`);
      for (const e of g.edges.filter((x) => x.kind === "tree")) assert.ok(e.path[1][0] > e.path[0][0], `seed ${seed}: stubs go right`);
      for (const node of g.nodes) {
        assert.ok(node.x >= GRAPH.pad && node.y >= GRAPH.pad, `seed ${seed}: inside the margin`);
        assert.ok(node.x + node.w + GRAPH.pad <= g.width + 1 && node.y + node.h + GRAPH.pad <= g.height + 1, `seed ${seed}: inside the size`);
      }
      for (const st of g.strips) assert.ok(st.y + st.h + GRAPH.pad <= g.height + 1 && st.x + st.w + GRAPH.pad <= g.width + 1, `seed ${seed}: strip inside`);
    }
  }
});

test("layout: the same forest laid out twice is identical (no hidden state)", () => {
  const args = randomForest(42);
  const a = layoutForest(buildForest(args), { width: 1500 });
  const b = layoutForest(buildForest(args), { width: 1500 });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("layout: a thousand helpers lay out without trouble", () => {
  const terminals = Array.from({ length: 1000 }, (_, i) => T(`h${i}`, i < 10 ? "t1" : `h${i % 10}`, i));
  const g = graph({ desks: [D("t1")], terminals }, { width: 2000 });
  assert.equal(g.nodes.length, 1001);
  assert.deepEqual(overlapping(g.nodes.slice(0, 300)), []);
});

test("strips: a desk with anyone under it, folded or not, gets one sized by how many, under its capsule, not over the grid", () => {
  const terminals = [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4)];
  const open = graph({ desks: [D("t1"), D("t2")], terminals });
  assert.equal(open.strips.length, 1, "t2 has nobody under it: no strip");
  const s = open.strips[0];
  assert.equal(s.desk, "t1");
  assert.deepEqual(s.addresses, ["a", "a1", "a2", "b"], "tree order");
  const t1 = at(open).t1;
  assert.equal(s.x, t1.x);
  assert.ok(s.y >= t1.y + t1.h, "under the capsule");
  assert.ok(s.x + s.w <= at(open).a.x - GRAPH.drop, "left of the grid's drop line");
  // Folded: the same strip, the same slots.
  const folded = graph({ desks: [D("t1"), D("t2")], terminals, collapsed: new Set(["t1"]) });
  assert.deepEqual(folded.strips[0].addresses, s.addresses);
  assert.equal(folded.nodes.filter((n) => n.depth > 0).length, 0);
  // The dots drawn per desk are capped; the strip's height follows the count.
  const many = graph({ desks: [D("t1")], terminals: Array.from({ length: 200 }, (_, i) => T(`h${i}`, "t1", i)) });
  assert.equal(many.strips[0].addresses.length, GRAPH.stripDots);
});

test("rail: a fixed-height row above everything, one per layout, none for an empty forest", () => {
  const g = graph({ desks: [D("t1"), D("t2", "web")], terminals: [T("a", "t1", 1)] });
  assert.equal(g.rail.h, GRAPH.railH);
  assert.equal(g.rail.y, GRAPH.pad);
  assert.ok(g.nodes.concat(g.labels).every((n) => n.y >= g.rail.y + g.rail.h));
  assert.ok(g.rail.x + g.rail.w + GRAPH.pad <= g.width);
  assert.equal(layoutForest([]).rail, null);
});

test("talkEdges: routes between placed nodes through the gutter on the right", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "t1", 2)] });
  const n = at(g);
  const [e] = talkEdges(g, [{ from: "a", to: "b" }]);
  assert.equal(e.kind, "talk");
  assert.equal(e.path.length, 4);
  assert.deepEqual(e.path[0], [n.a.x + n.a.w, mid(n.a)]);
  assert.deepEqual(e.path[3], [n.b.x + n.b.w, mid(n.b)]);
  assert.equal(e.path[1][0], e.path[2][0], "one vertical lane");
  assert.ok(e.path[1][0] > n.a.x + n.a.w);
});

test("talkEdges: pairs with a missing end, a self pair or no layout are left out", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1)] });
  assert.deepEqual(talkEdges(g, [{ from: "a", to: "ghost" }, { from: "ghost", to: "a" }, { from: "a", to: "a" }]), []);
  assert.deepEqual(talkEdges(g, null), []);
  assert.deepEqual(talkEdges(null, [{ from: "a", to: "b" }]), []);
  assert.deepEqual(talkEdges(undefined, undefined), []);
  assert.equal(talkEdges(g, [{ from: "t1", to: "a" }, { from: "a", to: "t1" }]).length, 2);
});

test("budgetWords: the one wording for a desk's helper budget", () => {
  assert.equal(budgetWords(null), "");
  assert.equal(budgetWords(undefined), "");
  assert.equal(budgetWords({ hire: "helpers", used: 2, max: 3, over: [] }), "2 of 3 helpers");
  assert.equal(budgetWords({ hire: "helpers", used: 0, max: 1 }), "0 of 1 helper");
  assert.equal(budgetWords({ hire: "helpers", used: 4, max: 3, over: ["a"] }), "4 of 3 helpers, 1 over");
  assert.equal(budgetWords({ hire: "helpers", used: 5, max: 3, over: ["a", "b"] }), "5 of 3 helpers, 2 over");
  assert.equal(budgetWords({ hire: "off", used: 0 }), "hiring off");
  assert.equal(budgetWords({ hire: "off", used: 1 }), "hiring off · 1 helper");
  assert.equal(budgetWords({ hire: "off", used: 4 }), "hiring off · 4 helpers");
  assert.equal(budgetWords({ hire: "helpers", used: 1, max: 1, over: "no" }), "1 of 1 helper", "a bad over list counts as none");
});

test("layout: without a width, the strip's shape follows opts.aspect (a bad aspect falls back to the default)", () => {
  const fan = Array.from({ length: 11 }, (_, i) => T(`h${i}`, "t1", i));
  const f = buildForest({ desks: [D("t1", "a"), D("t2", "b"), D("t3", "c")], terminals: fan });
  const wide = layoutForest(f, { aspect: 4 });
  const tall = layoutForest(f, { aspect: 0.5 });
  assert.ok(wide.width / wide.height > tall.width / tall.height);
  for (const bad of [0, -1, NaN, "x"]) assert.equal(JSON.stringify(layoutForest(f, { aspect: bad })), JSON.stringify(layoutForest(f)));
});

test("layout: a machine whose spaces all have no trees is left out", () => {
  const f = [{ machine: null, spaces: [{ id: "e", name: "e", roots: [] }] }, ...buildForest({ desks: [D("studio/t1", "lab", "studio")] })];
  const g = layoutForest(f);
  assert.deepEqual(g.labels.filter((l) => l.kind === "machine").map((l) => l.text), ["studio"]);
});

test("buildForest: a terminal listed twice below the depth cap is counted once", () => {
  const f = buildForest({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "a", 2), T("c", "b", 3), T("c", "b", 3)], cap: 1 });
  const a = f[0].spaces[0].roots[0].children[0];
  assert.equal(a.address, "a");
  assert.equal(a.hidden, 2, "b and c, each once");
});
