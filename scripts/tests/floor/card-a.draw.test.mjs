// The desk card, option A (draw.js detailCard), drawn for real against the
// host stand-in: the header says the name, program, status and how long (and
// the shift clock while one runs); the rows below are only what is set or can
// be changed; Rename and the looks are behind the header's pencil. Every name
// is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: { spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})", props: "() => ({})" } });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const person = (extra = {}) => ({ address: "t2", name: "Ada", castName: "Ada", cast: "a", status: "working", statusMs: 768_000, programName: "Kiro", programKey: "kiro", spaceName: "harbor", labels: [], ...extra });
const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
const ids = (root) => walk(root).map(idOf).filter(Boolean);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const clicks = (n) => n.calls.filter((c) => c.m === "on_click").map((c) => c.a[c.a.length - 1]);
const tipOf = (n) => n.calls.find((c) => c.m === "tooltip")?.a[0];
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() {} });

function card(who = {}, setup = {}) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "floor", selected: "t2", floorFocus: { name: "floor" }, cardFocus: { name: "card" }, labelFor: null, ...setup });
  const model = { ...view.floorModel(), selected: person(who), ...(setup.shift ? { shift: setup.shift } : {}) };
  return { view, root: D.drawFloor(model, view) };
}

describe("the header says it", () => {
  test("name, program, status and how long, once each", () => {
    const t = texts(card().root);
    assert.ok(t.includes("Ada") && t.includes("Kiro") && t.includes("Working") && t.includes("12m48s"), JSON.stringify(t));
    assert.ok(!t.includes("WORKING") && !t.some((x) => /for ~?\d/.test(x)), "no status row");
    for (const row of ["name", "space", "status", "clock", "look"]) assert.ok(!t.includes(row), `no ${row} row`);
    assert.ok(!t.includes("permissions"), "no permissions heading");
  });

  test("the shift clock rides in the header while one runs", () => {
    const t = texts(card({}, { shift: { onShift: 209_000 } }).root);
    assert.ok(t.includes("· 3m29s"), JSON.stringify(t));
    assert.ok(!t.some((x) => /on shift/.test(x)), "the time alone, its tooltip names it");
  });
});

describe("rows only for what is set", () => {
  test("no branch, changes, context or model rows until they have a value", () => {
    const t = texts(card().root);
    for (const row of ["branch", "changes", "context", "model", "not read yet", "—"]) assert.ok(!t.includes(row), row);
  });

  test("each appears with its value", () => {
    const t = texts(card({ branch: "feat/rate-limits", dirt: { files: 4, conflicts: 0 }, model: "sonnet" }).root);
    assert.ok(t.includes("branch") && t.includes("feat/rate-limits"));
    assert.ok(t.includes("changes"));
    assert.ok(t.includes("Kiro · sonnet") && !t.includes("model"), "the model rides with the program in the header");
  });

  test("hire, talk and labels stay: they are what you change here", () => {
    const all = ids(card().root);
    for (const id of ["hire-t2-off", "hire-t2-helpers", "talk-t2-family", "label-add-t2"]) assert.ok(all.includes(id), id);
  });
});

describe("the pencil: Rename and the looks", () => {
  test("folded away until the pencil is pressed", () => {
    const { view, root } = card();
    assert.ok(!ids(root).includes("rename-agent-t2"));
    assert.ok(!ids(root).some((i) => i.startsWith("look-t2-")));
    const key = byId(root, "card-edit-key-t2");
    assert.equal(tipOf(key), "Rename or change look");
    const c = cx();
    for (const h of clicks(key)) h({}, c);
    assert.equal(view.cardEdit, "t2");
    assert.equal(c.stopped, true);
  });

  test("open: Rename and the seven looks, and the pencil closes it", () => {
    const { view, root } = card({}, { cardEdit: "t2" });
    assert.ok(byId(root, "card-edit-t2"));
    assert.ok(ids(root).includes("rename-agent-t2"));
    assert.equal(ids(root).filter((i) => i.startsWith("look-t2-")).length, 7);
    assert.equal(tipOf(byId(root, "card-edit-key-t2")), "Done");
    view.toggleCardEdit("t2");
    assert.equal(view.cardEdit, null);
  });

  test("open for another desk is closed for this one", () => {
    const { root } = card({}, { cardEdit: "t9" });
    assert.ok(!byId(root, "card-edit-t2"));
  });
});

describe("the helpers line: only when something is wrong, never against the switch", () => {
  test("budgetTrouble, in the card's terms", () => {
    const on = { hire: "helpers", max: 6 };
    assert.equal(D.budgetTrouble({ used: 7, max: 6, over: ["x"] }, on), "7 helpers, 1 over the limit");
    assert.equal(D.budgetTrouble({ used: 3, max: 6, over: [] }, on), null, "within the limit: nothing to say");
    assert.equal(D.budgetTrouble({ used: 4, max: 6, over: [] }, { hire: "helpers", max: 3 }), "4 helpers, 1 over the limit", "the card's count wins");
    assert.equal(D.budgetTrouble({ hire: "off", used: 3, max: 3, over: [] }, on), null, "the tree says off, the card says Helpers 3: the card's switch is what is shown");
    assert.equal(D.budgetTrouble({ used: 1, max: 3, over: [] }, { hire: "off", max: 3 }), "1 helper running, hire is Off");
    assert.equal(D.budgetTrouble({ used: 0, max: 3, over: [] }, { hire: "off", max: 3 }), null);
    assert.equal(D.budgetTrouble(null, on), null);
  });

  test("drawn red under the switch when over, not at all when fine", () => {
    const { root } = card({}, { budgetOf: () => ({ hire: "helpers", used: 7, max: 3, over: ["x"] }) });
    assert.ok(byId(root, "budget-t2"));
    assert.ok(texts(root).some((x) => /over the limit/.test(x)));
    assert.ok(!byId(card({}, { budgetOf: () => ({ hire: "helpers", used: 2, max: 3, over: [] }) }).root, "budget-t2"));
  });
});

describe("the helpers list heading has no count", () => {
  test("helpers of Ada, not helpers of Ada · 2", () => {
    const view = Object.create(Office.prototype);
    Object.assign(view, { role: "floor", selected: "t2", floorFocus: { name: "floor" }, cardFocus: { name: "card" }, labelFor: null });
    const model = { ...view.floorModel(), selected: person() };
    model.helpers = new Map([["t2", [{ address: "t2s", name: "lint", castName: "lint", cast: "b", status: "working", statusMs: 1000, programName: "eslint", labels: [] }, { address: "t2t", name: "tests", castName: "tests", cast: "c", status: "idle", statusMs: 1000, programName: "vitest", labels: [] }]]]);
    const t = texts(D.drawFloor(model, view));
    assert.ok(t.includes("helpers of Ada"), JSON.stringify(t.filter((x) => /helpers/.test(x))));
    assert.ok(!t.some((x) => /helpers of Ada ·/.test(x)));
  });
});
