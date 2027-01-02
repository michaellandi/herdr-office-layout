// Stacked rows of rooms can be resized (to-do td-v7yzxdek0): the layout gives a
// grip under every row but the last (place.js), the rows push when one is dragged
// (roomsize.js dragRowEdge), and a row edge follows the pointer up and down
// (edgedrag.js). Pure; the drawn floor and its handlers are in
// room-rows.draw.test.mjs. Every name is made up.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { layoutFloor } from "../../../mods/office/src/place.js";
import { pressEdge, moveEdge, releaseEdge } from "../../../mods/office/src/edgedrag.js";

const person = (address, name, space) => ({ address, name, castName: name, cast: "a", status: "working", programName: "kiro", labels: [], space });
// Two spaces side by side, a third under them, then a fourth.
const group = (id, name, names) => ({ id, name, tint: null, people: names.map((n, i) => person(`${id}-${i}`, n, id)) });
const LOCAL = group("sp-local", "local", ["ada", "bo", "cass"]);
const STUDIO = group("sp-studio", "studio", ["dev", "ede"]);
const BUILD = group("sp-build", "build", ["fen", "gus"]);
const FOURTH = group("sp-reef", "reef", ["hal"]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

describe("the layout: a grip under every row but the last", () => {
  test("two side by side over one: one row edge, across the work area, in the gap under the first row", () => {
    const sc = layoutFloor({ width: 1400, height: 900, groups: [LOCAL, STUDIO, BUILD] });
    assert.equal(sc.rowEdges.length, 1);
    const [edge] = sc.rowEdges;
    const top = sc.rugs.filter((g) => g.id === "sp-local" || g.id === "sp-studio");
    assert.equal(edge.y, Math.max(...top.map((g) => g.y + g.h)), "at the bottom of the first row");
    assert.equal(edge.y + edge.h, sc.rugs.find((g) => g.id === "sp-build").y, "the gap up to the next row");
    assert.deepEqual(edge.rows.keys, ["sp-local|sp-studio", "sp-build"]);
    assert.equal(sc.edges.length, 1, "the edge between local and studio is still there");
  });

  test("three and four stacked rows (a narrow floor: one room a row) have two and three row edges", () => {
    const three = layoutFloor({ width: 720, height: 1400, groups: [LOCAL, STUDIO, BUILD] });
    assert.equal(three.rugs.every((g) => g.last), true, "one room a row");
    assert.equal(three.rowEdges.length, 2);
    const four = layoutFloor({ width: 720, height: 1800, groups: [LOCAL, STUDIO, BUILD, FOURTH] });
    assert.equal(four.rowEdges.length, 3);
    assert.deepEqual(four.rowEdges.map((e) => e.r), [0, 1, 2]);
    // Two side by side over two: two rows, one row edge, a room edge in each row.
    const mix = layoutFloor({ width: 1400, height: 900, groups: [LOCAL, STUDIO, BUILD, FOURTH] });
    assert.deepEqual([mix.rowEdges.length, mix.edges.length], [1, 2]);
    assert.equal(layoutFloor({ width: 1400, height: 900, groups: [LOCAL, STUDIO] }).rowEdges.length, 0, "one row: no row edge");
  });

  test("with nothing stored the floor is exactly as before", () => {
    const groups = [LOCAL, STUDIO, BUILD, FOURTH];
    const plain = layoutFloor({ width: 720, height: 1800, groups });
    for (const rowShares of [{}, null, { "sp-nowhere": 0.5 }]) {
      const same = layoutFloor({ width: 720, height: 1800, groups, rowShares });
      assert.deepEqual(same.rugs.map((g) => [g.id, g.x, g.y, g.w, g.h]), plain.rugs.map((g) => [g.id, g.x, g.y, g.w, g.h]));
    }
    // Each room as tall as its own desks, the rows one after another.
    const [a, b] = plain.rugs;
    assert.equal(b.y, a.y + a.h + 10);
  });

  test("stored heights fill the floor, and no row goes under its own desks", () => {
    const groups = [LOCAL, STUDIO, BUILD];
    const plain = layoutFloor({ width: 720, height: 1400, groups });
    const { keys, mins } = plain.rowEdges[0].rows;
    const sized = layoutFloor({ width: 720, height: 1400, groups, rowShares: { [keys[0]]: 0.6, [keys[1]]: 0.2, [keys[2]]: 0.2 } });
    const hs = sized.rowEdges[0].rows.heights;
    hs.forEach((h, i) => assert.ok(h >= mins[i], `row ${i}: ${h} >= ${mins[i]}`));
    assert.ok(hs[0] > mins[0], "the first row got taller");
    const free = 1400 - 12 - 12 - 10 * 2;
    assert.equal(sum(hs), free, "the rows share the floor's free height");
    assert.equal(sized.rugs[0].h, hs[0], "the room is as tall as its row");
    assert.equal(sized.rugs[1].y, sized.rugs[0].y + hs[0] + 10);
    // Asking for less than the desks need keeps the desks.
    const tiny = layoutFloor({ width: 720, height: 1400, groups, rowShares: { [keys[0]]: 0.01 } });
    assert.ok(tiny.rowEdges[0].rows.heights[0] >= mins[0]);
    // A floor too short for the desks keeps the default (it scrolls, as before),
    // and has no row grips: there is no height to share, so one could not move.
    const short = layoutFloor({ width: 720, height: 320, groups, rowShares: { [keys[0]]: 0.6 } });
    assert.deepEqual(short.rugs.map((g) => g.y), layoutFloor({ width: 720, height: 320, groups }).rugs.map((g) => g.y));
    assert.deepEqual(short.rowEdges, []);
  });
});

describe("dragRowEdge: rows push, never under their minimum, the total kept", () => {
  test("down: the row grows and the rows below give, nearest first", async () => {
    const { dragRowEdge } = await import("../../../mods/office/src/roomsize.js");
    assert.deepEqual(dragRowEdge([100, 100, 300], 0, 50, [100, 100, 100]), [150, 100, 250], "row 1 has nothing spare: the bottom row gives");
    assert.deepEqual(dragRowEdge([100, 150, 300], 0, 80, [100, 100, 100]), [180, 100, 270], "row 1 gives its 50, then the bottom row the rest");
    assert.deepEqual(dragRowEdge([100, 100, 120], 0, 80, [100, 100, 100]), [120, 100, 100], "only as much as is spare");
  });
  test("up: the row below grows and the rows above give, nearest first", async () => {
    const { dragRowEdge } = await import("../../../mods/office/src/roomsize.js");
    assert.deepEqual(dragRowEdge([200, 150, 300], 1, -60, [100, 100, 100]), [190, 100, 360], "row 1 gives its 50 first, then row 0 the other 10");
    assert.deepEqual(dragRowEdge([200, 150, 300], 1, -120, [100, 100, 100]), [130, 100, 420], "...then row 0");
    assert.deepEqual(dragRowEdge([100, 100, 300], 1, -50, [100, 100, 100]), [100, 100, 300], "nothing spare above: nothing moves");
  });
  test("edges out of range or no move change nothing; one number is every row's minimum", async () => {
    const { dragRowEdge } = await import("../../../mods/office/src/roomsize.js");
    const hs = [120, 100, 300];
    for (const [r, dy] of [[-1, 10], [2, 10], [0, 0], [0, NaN]]) assert.deepEqual(dragRowEdge(hs, r, dy, 100), hs, `${r} ${dy}`);
    assert.deepEqual(dragRowEdge(hs, 0, 30, 100), [150, 100, 270]);
  });
});

describe("edgedrag: a row edge follows the pointer up and down", () => {
  const down = (y, x = 10, clicks = 1) => ({ position: { x, y }, click_count: clicks });
  const held = (y, x = 10) => ({ position: { x, y }, pressed_button: "left" });
  test("a press keeps the y; a move gives the distance down; a release ends it", () => {
    const rows = { keys: ["a", "b"], heights: [200, 300], mins: [150, 150] };
    const p = pressEdge({ kind: "row", rows, r: 0 }, down(100, 999));
    assert.deepEqual([p.reset, p.state.x, p.state.kind, p.state.r], [false, 100, "row", 0], "the y, not the x");
    const m = moveEdge(p.state, held(160, 5));
    assert.deepEqual([m.dx, m.state.moved, m.ended], [60, true, false], "sideways moves do not count");
    assert.equal(moveEdge(m.state, { position: { x: 5 }, pressed_button: "left" }).dx, null, "no y: nothing to change");
    const r = releaseEdge(m.state);
    assert.deepEqual([r.ended, r.moved, r.kind], [true, true, "row"]);
  });
  test("a double-click resets instead of dragging; a press with no position starts at 0; unknown kinds do nothing", () => {
    assert.deepEqual(pressEdge({ kind: "row", rows: {}, r: 0 }, down(50, 10, 2)), { state: null, reset: true });
    assert.equal(pressEdge({ kind: "row", rows: {}, r: 0 }, {}).state.x, 0);
    assert.deepEqual(pressEdge({ kind: "column" }, down(1)), { state: null, reset: false });
    assert.deepEqual(pressEdge(null, down(1)), { state: null, reset: false });
    assert.equal(pressEdge({ kind: "lounge", w: 200 }, down(0, 30, 2)).state.x, 30, "the lounge edge ignores double-clicks, and keeps x");
  });
});

describe("rooms side by side are as tall as their row", () => {
  // A narrow floor (the Threads dock open): the busy room wraps to two rows of desks.
  const BUSY = group("sp-busy", "busy", ["ada", "bo", "cass", "dev"]);
  const ONE = group("sp-one", "one", ["ede"]);
  const UNDER = group("sp-under", "under", ["fen"]);
  test("by default: a room with one desk is as tall as its busier neighbour", () => {
    for (const arrange of ["grid", "arc"]) {
      const sc = layoutFloor({ width: 1100, height: 900, groups: [BUSY, ONE, UNDER], arrange });
      const [busy, one] = sc.rugs;
      assert.ok(busy.h > 250, `${arrange}: the busy room has two rows of desks (${busy.h})`);
      assert.equal(one.h, busy.h, `${arrange}: the one-desk room fills the row`);
      assert.equal(one.y, busy.y);
      assert.equal(sc.rugs[2].y, busy.y + busy.h + 10, "the next row starts under the row, not under the shorter room");
    }
  });
  test("resized: both rooms take the dragged height", () => {
    const plain = layoutFloor({ width: 1100, height: 900, groups: [BUSY, ONE, UNDER] });
    const { keys } = plain.rowEdges[0].rows;
    const sc = layoutFloor({ width: 1100, height: 900, groups: [BUSY, ONE, UNDER], rowShares: { [keys[0]]: 0.7, [keys[1]]: 0.3 } });
    const [busy, one] = sc.rugs;
    assert.ok(busy.h > plain.rugs[0].h, "taller than the default");
    assert.equal(one.h, busy.h);
    assert.equal(busy.h, sc.rowEdges[0].rows.heights[0]);
  });
});
