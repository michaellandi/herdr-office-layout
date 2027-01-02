// Hire's New tab, option A (draw.js drawHire, hireHeader, catalogBody;
// main.js pickTerminal, pickAgent, hire, nameHires, setHireTab), drawn for
// real against the host stand-in. One header row, "Hire into SPACE ▾",
// Closed and ×; the Name and Labels fields, one row each; one row of big
// tiles, with the agents that are not installed folded behind "N more
// agents ▾". A hire sends tab.new with no tab name; a name and labels typed
// are set on the new agent once its pane shows up (the card changes them).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__app = { ran: [], closed: [], opened: [], hc: [] };
const SPACE = { id: "sp-harbor", name: "harbor", active: true, tabs: [{ id: "tb1" }], machine: null };
const REEF = { id: "sp-reef", name: "reef", active: false, tabs: [], machine: null };
registerHostStub({ herdr: {
  spaces: `() => globalThis.__spaces || [${JSON.stringify(SPACE)}, ${JSON.stringify(REEF)}]`, terminals: "() => []", agents: "() => []", panes: "() => globalThis.__panes || []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
  hc: "async (args) => { globalThis.__app.hc.push(args); return { code: 0, stdout: '' }; }",
  setShared: "(k, v) => { globalThis.__shared[k] = v; return null; }",
  props: "() => ({ role: 'hire', overlay: 'ov-hire' })",
  run: "(name, args) => { globalThis.__app.ran.push({ name, args }); return null; }",
  closeOverlay: "(id) => { globalThis.__app.closed.push(id); return null; }",
  openOverlay: "(o) => { globalThis.__app.opened.push(o); return 'ov-' + globalThis.__app.opened.length; }",
} });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
const ids = (root) => walk(root).map(idOf).filter(Boolean);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const clicks = (n) => n.calls.filter((c) => c.m === "on_click").map((c) => c.a[c.a.length - 1]);
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() {} });
const CATALOG = [
  { key: "kiro", name: "Kiro", installed: true, run: ["kiro-cli", "chat"] },
  { key: "claude", name: "Claude Code", installed: true, run: ["claude"] },
  { key: "codex", name: "Codex", installed: false },
  { key: "gemini", name: "Gemini", installed: false },
];

const field = (value = "") => ({ value: () => value });
function hireView(extra = {}) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "hire", hireTab: "new", spaceId: SPACE.id, catalog: CATALOG, themeId: () => "dark", agentNameInput: field(), hireLabelsInput: field(), ...extra });
  return view;
}

describe("the New tab", () => {
  test("one header row: Hire into SPACE ▾, Closed and ×; no title; the Name and Labels fields above the tiles", () => {
    const root = D.drawHire(hireView());
    const t = texts(root);
    assert.ok(t.includes("Hire into") && t.includes("harbor") && t.includes("Closed"), JSON.stringify(t));
    for (const id of ["hire-tab-new", "hire-into-btn", "hire-tab-closed", "hire-close", "hire-agent-name", "hire-labels"]) assert.ok(byId(root, id), id);
    assert.ok(t.includes("Name") && t.includes("Labels"));
    for (const gone of ["Hire", "Open with", "Not installed", "Into:", "Name and labels: after it starts, on its card."]) assert.ok(!t.includes(gone), gone);
    const order = ids(root);
    assert.ok(order.indexOf("hire-agent-name") < order.indexOf("hire-labels") && order.indexOf("hire-labels") < order.indexOf("hire-terminal"), "name, labels, then the tiles");
  });

  test("the labels' rule is a tooltip; what is typed that breaks it turns the box red with a short message inside it, and no row is added", () => {
    const rowsOf = (root) => ids(root).filter((i) => /^hire-(agent-name|labels)(-box)?$/.test(i)).length;
    const borderOf = (root) => byId(root, "hire-labels-box").calls.filter((c) => c.m === "border_color").map((c) => c.a[0]);
    const ok = D.drawHire(hireView({ hireLabelsInput: field("auth, ui") }));
    assert.ok(!byId(ok, "hire-labels-error"), "no message while it is fine");
    assert.match(byId(ok, "hire-labels-box").calls.find((c) => c.m === "tooltip").a[0], /commas for several, at most 8/);
    const bad = D.drawHire(hireView({ hireLabelsInput: field("auth, bad label!") }));
    const err = byId(bad, "hire-labels-error");
    assert.ok(err, "the message sits inside the box");
    assert.ok(texts(bad).includes("bad label"));
    assert.match(byId(bad, "hire-labels-box").calls.find((c) => c.m === "tooltip").a[0], /^Left out: bad label!/);
    assert.notDeepEqual(borderOf(bad), borderOf(ok), "the border turns red");
    assert.equal(rowsOf(bad), rowsOf(ok), "no extra row");
    assert.ok(!texts(bad).some((x) => /^Only /.test(x)), "no line under the field");
    const many = D.drawHire(hireView({ hireLabelsInput: field("a, b, c, d, e, f, g, h, i") }));
    assert.ok(texts(many).includes("8 at most"), "too many has its own word");
  });

  test("hireLabelsError: which rule broke, or null", () => {
    assert.equal(D.hireLabelsError({ labels: ["auth"], bad: [] }), null);
    assert.deepEqual(D.hireLabelsError({ labels: [], bad: ["x y", "z!"] }), { text: "bad label", tip: "Left out: x y and 1 more" });
    assert.deepEqual(D.hireLabelsError({ labels: "abcdefghi".split(""), bad: [] }), { text: "8 at most", tip: "Only the first 8 are kept" });
    assert.equal(D.hireLabelsError({ labels: ["A", "a", "b"], bad: [] }), null, "the same label twice counts once");
    assert.equal(D.hireLabelsError(null), null);
  });

  test("the tiles: Terminal and each installed agent; the rest folded behind 2 more agents ▾", () => {
    const view = hireView();
    let root = D.drawHire(view);
    assert.ok(byId(root, "hire-terminal") && byId(root, "hire-kiro") && byId(root, "hire-claude"));
    assert.ok(texts(root).includes("2 more agents ▾"));
    assert.ok(!byId(root, "hire-missing-codex"), "folded");
    for (const h of clicks(byId(root, "hire-missing-toggle"))) h({}, cx());
    root = D.drawHire(view);
    assert.ok(byId(root, "hire-missing-codex") && byId(root, "hire-missing-gemini"), "open: listed");
    assert.ok(texts(root).includes("2 more agents ▴"));
  });

  test("the Into dropdown lists the spaces and picks one", () => {
    const view = hireView();
    for (const h of clicks(byId(D.drawHire(view), "hire-into-btn"))) h({}, cx());
    const root = D.drawHire(view);
    assert.ok(byId(root, "hire-into-list"));
    for (const h of clicks(byId(root, "hire-into-sp-reef"))) h({}, cx());
    assert.equal(view.spaceId, "sp-reef");
    assert.equal(view.hireIntoOpen, false);
  });
});

describe("a hire", () => {
  test("nothing typed: tab.new with no tab name, nothing renamed or labelled, and Hire closes", () => {
    globalThis.__app.ran.length = 0;
    globalThis.__app.closed.length = 0;
    globalThis.__shared["office.hireNames"] = [];
    hireView().pickTerminal();
    hireView().pickAgent(CATALOG[0]);
    const made = globalThis.__app.ran.filter((r) => r.name === "tab.new");
    assert.equal(made.length, 2);
    for (const r of made) {
      assert.equal(r.args.space, SPACE.id);
      assert.ok(!("name" in r.args), "no tab name is sent");
    }
    assert.deepEqual(made[1].args.argv.slice(-2), ["kiro-cli", "chat"]);
    assert.deepEqual(globalThis.__shared["office.hireNames"], [], "nothing to name");
    assert.deepEqual(globalThis.__app.closed, ["ov-hire", "ov-hire"]);
  });

  test("a name and labels typed: both are set on the new agent once its pane shows up", async () => {
    globalThis.__app.ran.length = 0;
    globalThis.__app.hc.length = 0;
    globalThis.__shared["office.hireNames"] = [];
    hireView({ agentNameInput: field("  Scout "), hireLabelsInput: field("auth, ui") }).pickAgent(CATALOG[0]);
    const tabNew = globalThis.__app.ran.find((r) => r.name === "tab.new");
    assert.ok(tabNew && !("name" in tabNew.args), "the tab keeps Herdr's name");
    const [pending] = globalThis.__shared["office.hireNames"];
    assert.deepEqual([pending.name, pending.labels, pending.space, pending.tabs], ["Scout", ["auth", "ui"], SPACE.id, ["tb1"]], "waiting for its pane");
    // The pane shows up in a new tab; the floor's tick names and labels it.
    globalThis.__spaces = [{ ...SPACE, tabs: [{ id: "tb1" }, { id: "tb2" }] }];
    globalThis.__panes = [{ pane: "p9", tab: "tb2", terminal: "t9" }];
    await new Promise((r) => setTimeout(r, 0)); // the next turn: the lists are read again
    try {
      const floor = Object.create(Office.prototype);
      floor.nameHires();
      await new Promise((r) => setTimeout(r, 5));
      assert.deepEqual(globalThis.__app.ran.find((r) => r.name === "pane.rename")?.args, { pane: "p9", name: "Scout" });
      const label = globalThis.__app.hc.find((a) => a[0] === "label");
      assert.equal(label[1], "t9");
      assert.match(label[2], /auth/);
      assert.match(label[2], /ui/);
      assert.deepEqual(globalThis.__shared["office.hireNames"], [], "done");
    } finally {
      delete globalThis.__spaces;
      delete globalThis.__panes;
    }
  });
});

describe("the tabs", () => {
  test("Closed opens Hire again at the Closed tab's size, on that tab", () => {
    globalThis.__app.closed.length = 0;
    globalThis.__app.opened.length = 0;
    const view = hireView();
    for (const h of clicks(byId(D.drawHire(view), "hire-tab-closed"))) h({}, cx());
    assert.deepEqual(globalThis.__app.closed, ["ov-hire"]);
    const o = globalThis.__app.opened[0];
    assert.equal(o.props.tab, "closed");
    assert.equal(o.props.space, SPACE.id);
    assert.ok(o.height > 500, "the Closed list's height");
  });

  test("New opens at its own, shorter height; a click on the tab already open does nothing", async () => {
    globalThis.__app.opened.length = 0;
    const view = hireView({ hireTab: "closed" });
    view.setHireTab("new", cx());
    assert.equal(globalThis.__app.opened[0].height, 248, "no agent list cached here: Terminal's one row, no not-installed line");
    const { hireNewHeight } = await import("../../../mods/office/main.js");
    assert.equal(hireNewHeight(4, true), 278, "the N more agents line when some are not installed");
    assert.deepEqual([1, 4, 5, 9].map((n) => hireNewHeight(n)), [248, 248, 302, 356], "as tall as its content: two field rows, and a row of tiles per four");
    globalThis.__app.opened.length = 0;
    hireView().setHireTab("new", cx());
    assert.equal(globalThis.__app.opened.length, 0);
  });
});
