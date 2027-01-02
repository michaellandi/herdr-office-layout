// Stacked rows of rooms can be resized (to-do td-v7yzxdek0): the floor is drawn
// for real (draw.js) against the host stand-in, and the row grips' recorded
// handlers are called the way the app would: a press, window moves, a release.
// The layout and the push are tested without drawing in room-rows.test.mjs.
// Every name is made up.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: { spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})", props: "() => ({})" } });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const person = (address, name, space) => ({ address, name, castName: name, cast: "a", status: "working", programName: "kiro", labels: [], space });
// Two spaces side by side, a third under them, then a fourth.
const group = (id, name, names) => ({ id, name, tint: null, people: names.map((n, i) => person(`${id}-${i}`, n, id)) });
const LOCAL = group("sp-local", "local", ["ada", "bo", "cass"]);
const STUDIO = group("sp-studio", "studio", ["dev", "ede"]);
const BUILD = group("sp-build", "build", ["fen", "gus"]);
const FOURTH = group("sp-reef", "reef", ["hal"]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---- The grips, drawn and dragged ----

function floorView(width, height) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "floor", selected: null, floorFocus: { name: "floor" }, cardFocus: { name: "card" }, labelFor: null, width, height, roomShares: {}, rowShares: {}, scaleNow: 1 });
  return view;
}
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() { this.notified = (this.notified || 0) + 1; }, timer: { after() {} }, spawn() {} });
const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const handlers = (n, m) => n.calls.filter((c) => c.m === m).map((c) => c.a[c.a.length - 1]);
const allHandlers = (root, m) => walk(root).flatMap((n) => handlers(n, m));
const grips = (root) => walk(root).filter((n) => String(idOf(n) || "").startsWith("row-grip-"));

function drawn(groups, width, height, view = floorView(width, height)) {
  const people = groups.flatMap((g) => g.people);
  const model = { ...view.floorModel(), groups, all: people, selected: null };
  return { view, root: D.drawFloor(model, view) };
}
const press = (grip, y, clicks = 1) => handlers(grip, "on_mouse_down")[0]({ position: { x: 400, y }, click_count: clicks }, cx());
const move = (root, y, button = "left") => { for (const f of allHandlers(root, "on_window_mouse_move")) f({ position: { x: 400, y }, pressed_button: button }, cx()); };
const release = (root, y) => { for (const f of allHandlers(root, "on_window_mouse_up")) f({ position: { x: 400, y } }, cx()); };

describe("dragging a row edge", () => {
  test("two side by side over one: one grip between the rows, with a row-resize cursor", () => {
    const { root } = drawn([LOCAL, STUDIO, BUILD], 1400, 900);
    const gs = grips(root);
    assert.equal(gs.length, 1);
    assert.ok(gs[0].calls.some((c) => c.m === "cursor_row_resize"));
    assert.equal(handlers(gs[0], "on_mouse_down").length, 1);
  });

  test("a press and a move down make the row above taller and the one below shorter; the release saves them", () => {
    const { view, root } = drawn([LOCAL, STUDIO, BUILD], 720, 1400);
    const [first] = grips(root);
    press(first, 500);
    assert.equal(view.drag.kind, "row");
    move(root, 560);
    const keys = view.drag.rows.keys;
    const before = view.drag.rows.heights;
    const after = keys.map((k) => view.rowShares[k]);
    assert.ok(after.every((f) => f > 0 && f < 1), JSON.stringify(view.rowShares));
    const total = sum(before);
    // The pointer moves in window pixels; the floor is drawn at view.scaleNow.
    const dy = 60 / view.scaleNow;
    assert.ok(Math.abs(after[0] * total - (before[0] + dy)) < 2, "row 0 grew by the move");
    // Row 1 is as tall as its desks (the spare height is in the bottom row), so the bottom row gives.
    assert.ok(Math.abs(after[1] * total - before[1]) < 2, "row 1 keeps its desks");
    assert.ok(Math.abs(after[2] * total - (before[2] - dy)) < 2, "the bottom row gave it up");
    release(root, 560);
    assert.equal(view.drag, null, "the release ends it");
    assert.ok(view.edgeReleasedAt > 0);
    // Drawn again, the floor uses what was dragged.
    const again = drawn([LOCAL, STUDIO, BUILD], 720, 1400, view);
    assert.ok(grips(again.root).length === 2);
  });

  test("four stacked rows: the middle grip trades height between rows 1 and 2 only, never under their desks", () => {
    const { view, root } = drawn([LOCAL, STUDIO, BUILD, FOURTH], 720, 1800);
    const gs = grips(root);
    assert.equal(gs.length, 3);
    press(gs[1], 900);
    move(root, 980); // down: row 1 grows, row 2 is at its desks, so the bottom row gives
    const { heights, mins, keys } = view.drag.rows;
    const total = sum(heights);
    const at = () => keys.map((k) => Math.round(view.rowShares[k] * total));
    const dy = Math.round(80 / view.scaleNow);
    let now = at();
    assert.ok(Math.abs(now[1] - (heights[1] + dy)) <= 1, `row 1 grew: ${now[1]} vs ${heights[1]} + ${dy}`);
    assert.ok(Math.abs(now[2] - heights[2]) <= 1 && Math.abs(now[0] - heights[0]) <= 1, "rows 0 and 2 keep their height");
    assert.ok(Math.abs(now[3] - (heights[3] - dy)) <= 1, "the bottom row gave it");
    move(root, 300); // far up: row 1 is back to its desks and cannot go under them; row 0 has nothing spare
    now = at();
    now.forEach((h, i) => assert.ok(h >= mins[i] - 1, `row ${i} never under its desks: ${h} vs ${mins[i]}`));
    assert.ok(Math.abs(sum(now) - total) <= 3, "the total stays the same");
    release(root, 300);
  });

  test("a double-click on a grip puts the rows back to their default heights", () => {
    const view = floorView(720, 1400);
    const { root } = drawn([LOCAL, STUDIO, BUILD], 720, 1400, view);
    const [first] = grips(root);
    press(first, 500);
    move(root, 540);
    release(root, 540);
    assert.ok(Object.keys(view.rowShares).length >= 2);
    const redrawn = drawn([LOCAL, STUDIO, BUILD], 720, 1400, view);
    press(grips(redrawn.root)[0], 540, 2);
    assert.equal(view.drag, null, "a double-click starts no drag");
    for (const k of ["sp-local", "sp-studio", "sp-build"]) assert.equal(view.rowShares[k], undefined, k);
  });

  test("a release lost outside the window: the next move without the button ends the drag", () => {
    const { view, root } = drawn([LOCAL, STUDIO, BUILD], 720, 1400);
    press(grips(root)[0], 500);
    move(root, 520, null);
    assert.equal(view.drag, null);
  });
});

describe("rooms side by side are drawn as tall as their row", () => {
  // The room panels: each drawn with a 16 px radius and the room's outline, at its top and height.
  const panels = (root) => walk(root).filter((n) => n.calls.some((c) => c.m === "rounded" && c.a[0] === 16) && n.calls.some((c) => c.m === "border_color"))
    .map((n) => ({ top: n.calls.find((c) => c.m === "top")?.a[0], h: n.calls.find((c) => c.m === "h")?.a[0], bottom: n.calls.some((c) => c.m === "bottom") }));
  const BUSY = group("sp-busy", "busy", ["ada", "bo", "cass", "dev"]);
  const ONE = group("sp-one", "one", ["ede"]);
  const UNDER = group("sp-under", "under", ["fen"]);
  test("a narrow floor (the dock open): the busy room and its one-desk neighbour have the same top and height, default and resized", () => {
    for (const shares of [null, "resized"]) {
      const view = floorView(1100, 900);
      let { root } = drawn([BUSY, ONE, UNDER], 1100, 900, view);
      if (shares) {
        press(grips(root)[0], 400);
        move(root, 470);
        release(root, 470);
        root = drawn([BUSY, ONE, UNDER], 1100, 900, view).root;
      }
      const top = panels(root).filter((p) => !p.bottom && Number.isFinite(p.h));
      assert.equal(top.length, 2, `${shares || "default"}: the top row's two rooms`);
      assert.equal(top[0].top, top[1].top);
      assert.equal(top[0].h, top[1].h, `${shares || "default"}: ${top[0].h} and ${top[1].h}`);
    }
  });
});
