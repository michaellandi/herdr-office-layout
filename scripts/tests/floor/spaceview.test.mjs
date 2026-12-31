// spaceview.js: which spaces the floor and the graph draw, and what needs you in the others.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as V from "../../../mods/office/src/spaceview.js";

const SP = [{ id: "a", name: "harbor" }, { id: "b", name: "reef", active: true }, { id: "c", name: "studio-lab", machine: "studio" }];

test("the choice: All spaces is the default; only 'one' is one space", () => {
  assert.equal(V.SPACE_VIEW_DOC, "office.spaceView");
  assert.equal(V.cleanSpaceView("one"), "one");
  for (const v of [undefined, null, "all", "ONE", 1, {}, ""]) assert.equal(V.cleanSpaceView(v), "all", JSON.stringify(v));
});

test("an office from before this choice (no setting) draws every room, whatever Herdr has selected", () => {
  assert.equal(V.shownSpace(SP, undefined), null, "unset: all spaces");
  assert.equal(V.spaceButtonText(undefined, SP[1]), "All spaces");
  assert.deepEqual(V.needsElsewhere([{ space: "a" }, { space: "c" }], V.shownSpace(SP, undefined), SP), { count: 0, spaces: [] }, "no 'need you elsewhere' in All mode");
  // In All mode a pick in Herdr's own tab bar changes the active space, and every room is still drawn.
  assert.equal(V.shownSpace(SP.map((s) => ({ ...s, active: s.id === "a" })), undefined), null);
  assert.equal(V.shownSpace(SP.map((s) => ({ ...s, active: s.id === "a" })), "all"), null);
  // A space picked in the menu: one mode, and from then on Herdr's selection is followed.
  assert.equal(V.shownSpace(SP, "one"), "b");
  assert.equal(V.shownSpace(SP.map((s) => ({ ...s, active: s.id === "a" })), "one"), "a");
});

test("shownSpace: Herdr's active space, else the first not archived; null for all", () => {
  assert.equal(V.shownSpace(SP, "one"), "b", "the active space");
  assert.equal(V.shownSpace(SP, "all"), null);
  assert.equal(V.shownSpace(SP, "one", new Set(["b"])), "a", "an archived active space is never the one shown");
  assert.equal(V.shownSpace(SP.map((s) => ({ ...s, active: false })), "one"), "a", "no active space: the first");
  assert.equal(V.shownSpace([], "one"), null, "no spaces: nothing to pick, so everything (nothing) is drawn");
  assert.equal(V.shownSpace(undefined, "one"), null);
  assert.equal(V.shownSpace(SP, "one", new Set(["a", "b", "c"])), null);
  // A space on another machine is a space like any other.
  assert.equal(V.shownSpace(SP.map((s) => ({ ...s, active: s.id === "c" })), "one"), "c");
  assert.equal(V.inView(null, "a"), true);
  assert.equal(V.inView("a", "a"), true);
  assert.equal(V.inView("a", "b"), false);
});

test("needsYou: desks and helpers that need you, a helper in its desk's space", () => {
  const desks = [
    { address: "t1", space: "a", status: "blocked", name: "Ada" },
    { address: "t2", space: "b", status: "working", name: "Bo" },
    { address: "t3", space: "c", status: "idle" },
  ];
  const terms = [
    { address: "t1", status: "blocked" },
    { address: "t9", parent: "t2", status: { state: "blocked", kind: "permission" }, name: "fixer" },
    { address: "t10", parent: "t9", status: "blocked", name: "deep" },
    { address: "t11", parent: "t3", status: "working" },
    { address: "t12", parent: "t3", status: "blocked", state: "finished" },
    { address: "t13", parent: "t77", status: "blocked", name: "orphan" },
    { address: "t14", status: "blocked", name: "no parent" },
  ];
  assert.deepEqual(V.needsYou(desks, terms), [
    { address: "t1", name: "Ada", space: "a", desk: true },
    { address: "t9", name: "fixer", space: "b", desk: false },
    { address: "t10", name: "deep", space: "b", desk: false },
  ], "a desk once, helpers at any depth, not a finished one, not one whose desk is unknown");
  assert.deepEqual(V.needsYou(), []);
  assert.deepEqual(V.needsYou([{ address: "t1", space: "a", status: "blocked" }]), [{ address: "t1", name: "t1", space: "a", desk: true }]);
  // A loop of parents ends.
  assert.deepEqual(V.needsYou(desks, [{ address: "x", parent: "y", status: "blocked" }, { address: "y", parent: "x", status: "idle" }]), [{ address: "t1", name: "Ada", space: "a", desk: true }]);
});

test("needsElsewhere: counted outside the shown space, by space in Herdr's order; nothing with all shown or archived", () => {
  const list = [{ space: "c" }, { space: "a" }, { space: "a" }, { space: "b" }, { space: "zz" }, { space: null }, null];
  assert.deepEqual(V.needsElsewhere(list, "b", SP), { count: 4, spaces: [{ id: "a", count: 2 }, { id: "c", count: 1 }, { id: "zz", count: 1 }] });
  assert.deepEqual(V.needsElsewhere(list, null, SP), { count: 0, spaces: [] }, "all shown: nothing is elsewhere");
  assert.deepEqual(V.needsElsewhere(list, "b", SP, new Set(["a"])), { count: 2, spaces: [{ id: "c", count: 1 }, { id: "zz", count: 1 }] });
  assert.deepEqual(V.needsElsewhere([], "b", SP), { count: 0, spaces: [] });
  assert.deepEqual(V.needsElsewhere(undefined, "b"), { count: 0, spaces: [] });
});

test("the button's words", () => {
  assert.equal(V.spaceButtonText("all", SP[1]), "All spaces");
  assert.equal(V.spaceButtonText("one", SP[1]), "reef");
  assert.equal(V.spaceButtonText("one", null), "space");
  assert.equal(V.spaceButtonText(undefined, null), "All spaces", "unset is All");
  assert.equal(V.elsewhereText(0), "");
  assert.equal(V.elsewhereText(1), "1 needs you elsewhere");
  assert.equal(V.elsewhereText(2), "2 need you elsewhere");
  assert.equal(V.elsewhereText(3, true), "3 elsewhere");
});

test("the space menu is as wide as its longest name needs, up to the cap; only past it is a name cut", () => {
  const short = ["harbor", "reef"];
  const long = ["studio-build-agents", "studio-review-agents", "harbor"];
  assert.equal(V.menuWidth({ names: short }), V.MENU_MIN, "short names keep the old 260");
  const w = V.menuWidth({ names: long });
  assert.ok(w > V.MENU_MIN && w <= V.MENU_CAP, `${w}`);
  assert.ok(V.nameRoom(w, {}) >= V.textPx("studio-review-agents", 13, { bold: true }), "the longest name fits whole, bold as the shown space is");
  // The mono keys of Cyberpunk and Retro are wider, and so is a row with "N needs you": the menu grows, the name still fits.
  const m = V.menuWidth({ names: long, mono: true, mark: "2 need you" });
  assert.ok(m > w, `${m} > ${w}`);
  assert.ok(V.nameRoom(m, { mono: true, mark: "2 need you" }) >= V.textPx("studio-review-agents", 13, { bold: true }));
  // A cap that fits the window: past it the width stops and the name is what gets cut.
  const huge = ["studio-build-agents-for-the-whole-review-and-release-pipeline-of-everything"];
  assert.equal(V.menuWidth({ names: huge }), V.MENU_CAP);
  assert.equal(V.menuWidth({ names: huge, cap: 320 }), 320, "a narrow window caps it lower");
  assert.equal(V.menuWidth({ names: huge, cap: 100 }), V.MENU_MIN, "never under the old width");
  assert.ok(V.nameRoom(V.MENU_CAP, {}) < V.textPx(huge[0], 13, { bold: true }), "so that name gets the … and its tooltip");
  assert.equal(V.menuWidth({}), V.MENU_MIN);
});

test("textPx: wider for capitals and m/w, narrower for i/l and dashes, a flat 0.6 em in mono, more in bold", () => {
  assert.equal(V.textPx("", 13), 0);
  assert.ok(V.textPx("MMMM", 13) > V.textPx("aaaa", 13));
  assert.ok(V.textPx("aaaa", 13) > V.textPx("iiii", 13));
  assert.ok(V.textPx("a-b_c", 13) < V.textPx("abxyc", 13));
  assert.ok(V.textPx("A1", 13) > V.textPx("a.", 13));
  assert.equal(V.textPx("abcd", 10, { mono: true }), 24);
  assert.ok(V.textPx("harbor", 13, { bold: true }) > V.textPx("harbor", 13));
  assert.equal(V.textPx(null, 13), 0);
});

test("with one space shown, another space's desk takes its helpers with it: none become 'no desk' orphans in the graph", async () => {
  const { buildForest } = await import("../../../mods/office/src/graph-layout.js");
  const term = (address, parent, created) => ({ address, parent, state: "live", status: "idle", created_ms: created });
  // harbor: desk t1 with helper t11. reef: desk t2 with helpers t21 > t22, and t23.
  const terminals = [term("t1", null, 1), term("t2", null, 2), term("t11", "t1", 11), term("t21", "t2", 21), term("t22", "t21", 22), term("t23", "t2", 23), term("t9", "t99", 9)];
  const panes = [{ terminal: "t1" }, { terminal: "t2" }];
  const off = new Set(["t2"]);
  const hidden = V.underHidden(terminals, off);
  assert.deepEqual([...hidden].sort(), ["t21", "t22", "t23"], "reef's helpers at any depth; not harbor's, not a real orphan");
  // The graph's filter (graph.js graphData): only harbor's desk, and the terminals not under reef's desk.
  const kept = terminals.filter((t) => !hidden.has(t.address) && !off.has(t.address));
  const forest = buildForest({ desks: [{ address: "t1", space: "a", spaceName: "harbor" }], terminals: kept, panes });
  const spaces = forest.flatMap((b) => b.spaces);
  const drawn = [];
  const walk = (n) => { drawn.push(n.address); n.children.forEach(walk); };
  spaces.forEach((sp) => sp.roots.forEach(walk));
  assert.ok(!drawn.some((a) => ["t2", "t21", "t22", "t23"].includes(a)), `reef's tree is not drawn: ${drawn}`);
  assert.ok(drawn.includes("t11"), "harbor's helper is");
  assert.ok(drawn.includes("t9"), "a real orphan (its parent is gone) is still drawn, under 'no desk'");
  // Without the filter, reef's helpers would have been drawn as orphans: the bug this guards.
  const unfiltered = buildForest({ desks: [{ address: "t1", space: "a", spaceName: "harbor" }], terminals: terminals.filter((t) => t.address !== "t2"), panes });
  const orphans = unfiltered.flatMap((b) => b.spaces).filter((sp) => sp.id === "\u0000none").flatMap((sp) => sp.roots.map((r) => r.address));
  assert.ok(orphans.includes("t21"), "the old way drew reef's helper as an orphan");
  assert.deepEqual([...V.underHidden(terminals, new Set())], [], "nothing hidden: nothing left out");
  assert.deepEqual([...V.underHidden([{ address: "x", parent: "y" }, { address: "y", parent: "x" }], off)], [], "a loop of parents ends");
});
