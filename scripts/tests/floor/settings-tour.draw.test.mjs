// Settings → Help → Show the tour (draw.js tourRow, main.js tourFromSettings),
// drawn for real against the host stand-in. A press on the Show chip at the
// row's right is a press on the row: nothing inside the row stops it (a
// skinned key did, and clicking Show did nothing), and the row's click opens
// the tour and closes Settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__ov = { opened: [], closed: [] };
registerHostStub({ herdr: {
  spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
  props: "() => ({ role: 'settings', overlay: 'ov-settings' })",
  openOverlay: "(o) => { globalThis.__ov.opened.push(o); return 'ov-' + globalThis.__ov.opened.length; }",
  closeOverlay: "(id) => { globalThis.__ov.closed.push(id); return null; }",
} });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
// Everything under a recorded node (walk starts from an element, a node's children are elements).
const under = (node) => node.children.flatMap((c) => walk(c));
const handlers = (n, m) => n.calls.filter((c) => c.m === m).map((c) => c.a[c.a.length - 1]);
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() {} });

function settingsView() {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "settings", catalog: [], updateNotice: () => ({ available: false }) });
  return view;
}

test("Show the tour: a press on the Show chip reaches the row, which opens the tour and closes Settings", () => {
  const view = settingsView();
  const root = D.drawSettings(view);
  const row = byId(root, "settings-tour");
  const chip = under(row).find((n) => idOf(n) === "settings-tour-show");
  assert.ok(row && chip, "the row and its Show chip are drawn, the chip inside the row");
  // Between the row and the chip nothing stops a press (GPUI: a child that
  // stops mouse-down keeps the row from ever seeing the click).
  for (const n of under(row)) {
    for (const f of handlers(n, "on_mouse_down")) {
      const c = cx();
      f({}, c);
      assert.equal(c.stopped, false, `${idOf(n) || n.kind} stops the press`);
    }
    assert.deepEqual(handlers(n, "on_click"), [], `${idOf(n) || n.kind} has a click of its own`);
  }
  const click = handlers(row, "on_click");
  assert.equal(click.length, 1);
  globalThis.__ov.opened = [];
  globalThis.__ov.closed = [];
  click[0]({}, cx());
  assert.deepEqual(globalThis.__ov.opened.map((o) => o.props && o.props.role), ["tour"], "the tour opens");
  assert.deepEqual(globalThis.__ov.closed, ["ov-settings"], "Settings closes");
});
