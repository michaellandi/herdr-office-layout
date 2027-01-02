// Hire's New tab, option A (draw.js drawHire, hireHeader, catalogBody;
// main.js pickTerminal, pickAgent, setHireTab), drawn for real against the
// host stand-in. One header row, "Hire into SPACE ▾", Closed and ×; one row
// of big tiles; a line saying the name and labels are set on the card, with
// the agents that are not installed folded behind "N more agents ▾". No
// fields: a hire sends tab.new with no name, and nothing is renamed after.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__app = { ran: [], closed: [], opened: [] };
const SPACE = { id: "sp-harbor", name: "harbor", active: true, tabs: [{ id: "tb1" }], machine: null };
const REEF = { id: "sp-reef", name: "reef", active: false, tabs: [], machine: null };
registerHostStub({ herdr: {
  spaces: `() => [${JSON.stringify(SPACE)}, ${JSON.stringify(REEF)}]`, terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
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

function hireView(extra = {}) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "hire", hireTab: "new", spaceId: SPACE.id, catalog: CATALOG, themeId: () => "dark", ...extra });
  return view;
}

describe("the New tab", () => {
  test("one header row: Hire into SPACE ▾, Closed and ×; no title and no fields", () => {
    const root = D.drawHire(hireView());
    const t = texts(root);
    assert.ok(t.includes("Hire into") && t.includes("harbor") && t.includes("Closed"), JSON.stringify(t));
    for (const id of ["hire-tab-new", "hire-into-btn", "hire-tab-closed", "hire-close"]) assert.ok(byId(root, id), id);
    for (const gone of ["Hire", "Agent name", "Labels", "Open with", "Not installed", "Into:"]) assert.ok(!t.includes(gone), gone);
    for (const gone of ["hire-agent-name", "hire-labels", "hire-name"]) assert.ok(!ids(root).includes(gone), gone);
  });

  test("the tiles: Terminal and each installed agent; the rest folded behind 2 more agents ▾", () => {
    const view = hireView();
    let root = D.drawHire(view);
    assert.ok(byId(root, "hire-terminal") && byId(root, "hire-kiro") && byId(root, "hire-claude"));
    assert.ok(texts(root).includes("Name and labels: after it starts, on its card."));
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
  test("a Terminal and an agent start a tab without a name, and Hire closes", () => {
    globalThis.__app.ran.length = 0;
    globalThis.__app.closed.length = 0;
    hireView().pickTerminal();
    hireView().pickAgent(CATALOG[0]);
    const made = globalThis.__app.ran.filter((r) => r.name === "tab.new");
    assert.equal(made.length, 2);
    for (const r of made) {
      assert.equal(r.args.space, SPACE.id);
      assert.ok(!("name" in r.args), "no tab name is sent");
    }
    assert.deepEqual(made[1].args.argv.slice(-2), ["kiro-cli", "chat"]);
    assert.equal(globalThis.__app.ran.filter((r) => r.name === "pane.rename").length, 0, "nothing renamed afterwards");
    assert.deepEqual(globalThis.__app.closed, ["ov-hire", "ov-hire"]);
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
    assert.ok(globalThis.__app.opened[0].height < 300, "header, tiles and one line");
    const { hireNewHeight } = await import("../../../mods/office/main.js");
    assert.deepEqual([1, 4, 5, 9].map(hireNewHeight), [170, 170, 224, 278], "a row of tiles per four");
    globalThis.__app.opened.length = 0;
    hireView().setHireTab("new", cx());
    assert.equal(globalThis.__app.opened.length, 0);
  });
});
