// The desk card stays open while you work elsewhere (issue #110): only ×, Esc
// on the floor and a click on empty floor put it away. The floor, the card and
// the graph in the floor's place are drawn for real (draw.js, graph.js) against
// the host stand-in, and their recorded handlers are called the way the app
// would. Every name is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: { spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})", props: "() => ({})" } });
const D = await import("../../../mods/office/src/draw.js");
const { drawGraph } = await import("../../../mods/office/src/graph.js");
const { default: Office } = await import("../../../mods/office/main.js");

const person = (address, name) => ({ address, name, castName: name, cast: "a", status: "idle", programName: "kiro", labels: [] });
const ADA = person("t2", "ada");
const BO = person("t3", "bo");

function floorView(selected = "t2") {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "floor", selected, floorFocus: { name: "floor" }, cardFocus: { name: "card" }, labelFor: null });
  return view;
}
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() {}, timer: { after() {} }, spawn() {} });
const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
const handlers = (n, m) => n.calls.filter((c) => c.m === m).map((c) => c.a[c.a.length - 1]);
const allHandlers = (root, m) => walk(root).flatMap((n) => handlers(n, m));
const tracked = (n) => n.calls.find((c) => c.m === "track_focus")?.a[0];

function drawn(view = floorView()) {
  const model = { ...view.floorModel(), selected: view.selected === "t2" ? ADA : view.selected === "t3" ? BO : null };
  return { view, root: D.drawFloor(model, view) };
}

describe("a press outside the card leaves it open", () => {
  test("resizing the floor/terminal split or a pane: nothing on the floor closes on a press outside, a window move or release, or a resize", () => {
    const { view, root } = drawn();
    assert.ok(byId(root, "office-detail"), "the card is drawn");
    assert.deepEqual(allHandlers(root, "on_mouse_down_out"), [], "no handler runs on a press outside its element");
    const c = cx();
    for (const f of allHandlers(root, "on_window_mouse_move")) f({ position: { x: 5, y: 5 }, pressed_button: "left" }, c);
    for (const f of allHandlers(root, "on_window_mouse_up")) f({ position: { x: 5, y: 5 } }, c);
    for (const f of handlers(byId(root, "office-floor"), "on_size_change")) f({ width: 640, height: 300 }, c);
    assert.equal(view.selected, "t2");
  });

  test("clicking or typing in a terminal: the floor's keys are only those of the floor and the card, and only Esc closes", () => {
    const { view, root } = drawn();
    // Keys reach a handler only through the focus its element tracks; a
    // terminal with the keyboard reaches none of them.
    const keyed = walk(root).filter((n) => handlers(n, "on_key_down").length);
    assert.deepEqual(keyed.map((n) => tracked(n)?.name).sort(), ["card", "floor"]);
    for (const n of keyed) for (const f of handlers(n, "on_key_down")) for (const key of ["a", "enter", "space", "up", "cmd-v"]) f({ key }, cx());
    assert.equal(view.selected, "t2", "typing leaves it open");
  });

  test("a press on the card goes no further, so the floor under it does not drag", () => {
    const { root } = drawn();
    const card = byId(root, "office-detail");
    const down = card.calls.find((c) => c.m === "on_mouse_down");
    assert.equal(down.a[0], "left");
    const c = cx();
    down.a[1]({}, c);
    assert.equal(c.stopped, true);
  });
});

describe("what closes it", () => {
  test("× closes it", () => {
    const { view, root } = drawn();
    const close = byId(root, "detail-close");
    handlers(close, "on_click")[0]({}, cx());
    assert.equal(view.selected, null);
  });

  test("Esc on the floor closes it; Esc on the card too", () => {
    for (const which of ["floor", "card"]) {
      const { view, root } = drawn();
      const el = walk(root).find((n) => tracked(n)?.name === which);
      const c = cx();
      handlers(el, "on_key_down")[0]({ key: "escape" }, c);
      assert.equal(view.selected, null, which);
      assert.equal(c.stopped, true, `${which}: Esc goes no further`);
    }
  });

  test("Esc while a label is being typed closes the box, not the card", () => {
    const view = floorView();
    view.labelFor = "t2";
    view.floorKey({ key: "escape" }, cx());
    assert.equal(view.labelFor, null);
    assert.equal(view.selected, "t2");
  });

  test("the floor takes no keys while no card is open", () => {
    const { root } = drawn(floorView(null));
    assert.equal(tracked(byId(root, "office-floor")), undefined);
    const view = floorView(null);
    const c = cx();
    view.floorKey({ key: "escape" }, c);
    assert.equal(c.stopped, false, "Esc passes on");
  });

  test("a click on empty floor still closes it", () => {
    const { view, root } = drawn();
    handlers(byId(root, "office-floor"), "on_click")[0]({}, cx());
    assert.equal(view.selected, null);
  });
});

test("clicking another person switches the card to them", () => {
  const view = floorView("t2");
  view.personOf = (a) => (a === "t3" ? BO : a === "t2" ? ADA : null);
  view.focusAgent("t3", cx());
  assert.equal(view.selected, "t3");
  // With no card open, a click focuses and opens nothing.
  const closed = floorView(null);
  closed.personOf = () => BO;
  closed.focusAgent("t3", cx());
  assert.equal(closed.selected, null);
});

describe("the graph in the floor's place", () => {
  const graph = (view) => {
    const model = { ...view.floorModel(), selected: ADA };
    return drawGraph(view, { embedded: true, card: D.cardOverlay(model, view, 40), keys: (el) => D.withFloorKeys(el, model, view) });
  };
  test("Esc there closes the card", () => {
    const view = floorView();
    const root = graph(view);
    const top = byId(root, "office-graph-view");
    assert.equal(tracked(top)?.name, "floor");
    handlers(top, "on_key_down")[0]({ key: "escape" }, cx());
    assert.equal(view.selected, null);
  });
  test("a press on empty graph that pans leaves it open; one that does not closes it", () => {
    for (const [moves, open] of [[true, true], [false, false]]) {
      const view = floorView();
      const body = byId(graph(view), "graph-viewport");
      const c = cx();
      handlers(body, "on_mouse_down")[0]({ position: { x: 10, y: 10 }, click_count: 1 }, c);
      if (moves) for (const f of handlers(body, "on_window_mouse_move")) f({ position: { x: 60, y: 40 }, pressed_button: "left" }, c);
      for (const f of handlers(body, "on_window_mouse_up")) f({}, c);
      assert.equal(view.selected === "t2", open, moves ? "panned" : "a plain click");
    }
  });
});
