import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildForest, layoutForest, capNodes, budgetWords, talkEdges, colX, machineOf, MAX_NODES, GRAPH,
} from "../../../mods/office/graph-layout.js";
import { DEPTH_CAP } from "../../../mods/office/subtree.js";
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

test("colX: the desk column is at 0, helper columns step by width and gap", () => {
  assert.equal(colX(0), 0);
  assert.equal(colX(1), GRAPH.deskW + GRAPH.gapX);
  assert.equal(colX(2), GRAPH.deskW + GRAPH.gapX + GRAPH.helperW + GRAPH.gapX);
  assert.equal(colX(3, { ...GRAPH, helperW: 100, gapX: 10 }), GRAPH.deskW + 10 + 2 * 110);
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
    assert.deepEqual(g, { nodes: [], edges: [], labels: [], width: 0, height: 0 });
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
  const ys = g.nodes.filter((n) => n.depth === 1).map((n) => [n.address, n.y]);
  for (let i = 1; i < ys.length; i += 1) assert.ok(ys[i][1] > ys[i - 1][1], "top to bottom in that order");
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

test("layout: a fan of helpers in one column, oldest at the top, the parent centred beside them", () => {
  const fan = Array.from({ length: 12 }, (_, i) => T(`h${i}`, "t1", 100 - i));
  const g = graph({ desks: [D("t1")], terminals: fan });
  assert.deepEqual(overlapping(g.nodes), []);
  const kids = g.nodes.filter((n) => n.depth === 1).sort((a, b) => a.y - b.y);
  assert.deepEqual(kids.map((n) => n.address), Array.from({ length: 12 }, (_, i) => `h${11 - i}`));
  assert.equal(new Set(kids.map((n) => n.x)).size, 1);
  assert.equal(kids[0].x, GRAPH.pad + colX(1));
  const t1 = at(g).t1;
  assert.ok(Math.abs(mid(t1) - (mid(kids[0]) + mid(kids[kids.length - 1])) / 2) < 0.01);
  for (let i = 1; i < kids.length; i += 1) assert.equal(kids[i].y - kids[i - 1].y, GRAPH.helperH + GRAPH.gapY, "even gaps");
});

test("layout: a desk is wider and taller than a helper; columns do not overlap in x", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "a", 2), T("c", "b", 3)] });
  const n = at(g);
  assert.ok(n.t1.w > n.a.w && n.t1.pillH > n.a.pillH);
  assert.equal(n.t1.w, GRAPH.deskW);
  assert.equal(n.a.w, GRAPH.helperW);
  assert.ok(n.t1.x + n.t1.w + GRAPH.gapX === n.a.x);
  assert.ok(n.a.x + n.a.w + GRAPH.gapX === n.b.x);
  assert.ok(n.b.x + n.b.w + GRAPH.gapX === n.c.x);
  assert.equal(g.width, Math.ceil(n.c.x + n.c.w + GRAPH.pad));
});

test("layout: edges leave the parent's right side and arrive at the child's left side", () => {
  const g = graph({ desks: [D("t1")], terminals: [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4)] });
  const n = at(g);
  assert.equal(g.edges.length, 4);
  for (const e of g.edges) {
    assert.equal(e.kind, "tree");
    assert.equal(e.path.length, 2);
    assert.deepEqual(e.path[0], [n[e.from].x + n[e.from].w, mid(n[e.from])]);
    assert.deepEqual(e.path[1], [n[e.to].x, mid(n[e.to])]);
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

test("layout: with a row for labels, boxes grow, capsules keep their size and centres, and nothing overlaps", () => {
  const terminals = [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4)];
  const plain = graph({ desks: [D("t1")], terminals });
  const lab = graph({ desks: [D("t1")], terminals }, { sizes: { labelH: 18 } });
  assert.ok(lab.nodes.every((n) => n.h === n.pillH + 18));
  assert.deepEqual(overlapping(lab.nodes), []);
  assert.ok(lab.height > plain.height);
  for (const n of lab.nodes) assert.equal(n.pillH, plain.nodes.find((p) => p.address === n.address).pillH);
  const m = at(lab);
  assert.ok(Math.abs(mid(m.a) - (mid(m.a1) + mid(m.a2)) / 2) < 0.01);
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

test("layout: trees of one space stack with a gap, spaces and machines stack below that", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("t2", "harbor"), D("t3", "web"), D("studio/t1", "lab", "studio")], machines: [null, "studio"] });
  const g = layoutForest(f);
  const n = at(g);
  assert.equal(n.t2.y - (n.t1.y + n.t1.h), GRAPH.treeGap);
  assert.ok(n.t3.y > n.t2.y + n.t2.h);
  assert.ok(n["studio/t1"].y > n.t3.y + n.t3.h);
  assert.deepEqual(overlapping(g.nodes), []);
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

test("layout: side-by-side puts the second machine to the right at the same height", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("studio/t1", "lab", "studio")], terminals: [T("h", "t1", 1)], machines: [null, "studio"] });
  const stacked = layoutForest(f);
  const across = layoutForest(f, { across: true });
  assert.deepEqual(overlapping(across.nodes), []);
  const a = at(across);
  assert.equal(a["studio/t1"].y, a.t1.y);
  assert.ok(a["studio/t1"].x > a.h.x + a.h.w);
  assert.ok(across.width > stacked.width);
  assert.ok(across.height < stacked.height);
  assert.equal(layoutForest(f, { across: "yes" }).width, stacked.width, "only true means across");
});

test("layout: no label sits over a node", () => {
  const f = buildForest({ desks: [D("t1", "harbor"), D("t2", "web"), D("studio/t1", "lab", "studio")], terminals: [T("a", "t1", 1), T("b", "t2", 2)], machines: [null, "studio"] });
  for (const opts of [{}, { across: true }]) {
    const g = layoutForest(f, opts);
    for (const l of g.labels) for (const n of g.nodes) assert.ok(l.x + l.w <= n.x || n.x + n.w <= l.x || l.y + 20 <= n.y || n.y + n.h <= l.y, `${l.text} over ${n.address}`);
  }
});

test("layout: a space with no trees is skipped without a label", () => {
  const f = [{ machine: null, spaces: [{ id: "empty", name: "empty", roots: [] }, { id: "s", name: "s", roots: buildForest({ desks: [D("t1", "s")] })[0].spaces[0].roots }] }];
  const g = layoutForest(f);
  assert.deepEqual(g.labels.filter((l) => l.kind === "space").map((l) => l.text), ["s"]);
});

test("layout: random forests never overlap, show each terminal once, keep edges rightward and children in order", () => {
  for (let seed = 1; seed <= 150; seed += 1) {
    const args = randomForest(seed);
    for (const opts of [{}, { across: true }, { sizes: { labelH: 14 } }]) {
      const f = buildForest(args);
      const g = layoutForest(f, opts);
      assert.deepEqual(overlapping(g.nodes), [], `seed ${seed}`);
      const addrs = g.nodes.map((n) => n.address);
      assert.equal(new Set(addrs).size, addrs.length, `seed ${seed}: each once`);
      const expected = new Set([...args.desks.map((d) => d.address), ...args.terminals.map((t) => t.address)]);
      for (const a of addrs) assert.ok(expected.has(a));
      assert.equal(g.edges.length, g.nodes.filter((n) => n.depth > 0).length, `seed ${seed}: one edge per helper`);
      const n = at(g);
      for (const e of g.edges) assert.ok(e.path[1][0] > e.path[0][0], `seed ${seed}: edges go right`);
      for (const node of g.nodes) {
        assert.ok(node.x >= GRAPH.pad && node.y >= GRAPH.pad, `seed ${seed}: inside the margin`);
        assert.ok(node.x + node.w + GRAPH.pad <= g.width + 1 && node.y + node.h + GRAPH.pad <= g.height + 1, `seed ${seed}: inside the size`);
      }
      void n;
    }
  }
});

test("layout: the same forest laid out twice is identical (no hidden state)", () => {
  const args = randomForest(42);
  const a = layoutForest(buildForest(args));
  const b = layoutForest(buildForest(args));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test("layout: a thousand helpers lay out without trouble", () => {
  const terminals = Array.from({ length: 1000 }, (_, i) => T(`h${i}`, i < 10 ? "t1" : `h${i % 10}`, i));
  const g = graph({ desks: [D("t1")], terminals });
  assert.equal(g.nodes.length, 1001);
  assert.deepEqual(overlapping(g.nodes.slice(0, 300)), []);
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
