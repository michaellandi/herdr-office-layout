// Hire's New tab (draw.js drawHire, main.js pickTerminal and pickAgent), drawn
// for real against the host stand-in. Its optional fields are the agent's
// name and labels; there is no tab name (a label covers what it was for), so
// the new tab gets Herdr's own name: tab.new is sent without one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__app = { ran: [], closed: [] };
const SPACE = { id: "sp-harbor", name: "harbor", active: true, tabs: [{ id: "tb1" }], machine: null };
registerHostStub({ herdr: {
  spaces: `() => [${JSON.stringify(SPACE)}]`, terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
  props: "() => ({ role: 'hire', overlay: 'ov-hire' })",
  run: "(name, args) => { globalThis.__app.ran.push({ name, args }); return null; }",
  closeOverlay: "(id) => { globalThis.__app.closed.push(id); return null; }",
} });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const ids = (root) => walk(root).map(idOf).filter(Boolean);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const field = (value = "") => ({ value: () => value });

function hireView(name = "", labels = "") {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "hire", spaceId: SPACE.id, catalog: [], themeId: () => "dark", agentNameInput: field(name), hireLabelsInput: field(labels) });
  return view;
}

test("the New tab's fields: the agent's name and its labels, and no tab name", () => {
  const root = D.drawHire(hireView());
  const all = ids(root);
  assert.ok(all.includes("hire-agent-name"));
  assert.ok(all.includes("hire-labels"));
  assert.ok(!all.includes("hire-name"), "no Tab field");
  const t = texts(root);
  assert.ok(t.includes("Agent name") && t.includes("Labels"));
  assert.ok(!t.includes("Tab"), "no Tab label");
});

test("a Terminal and an agent start a tab without a name: Herdr names it", () => {
  globalThis.__app.ran.length = 0;
  hireView().pickTerminal();
  hireView().pickAgent({ key: "kiro", run: ["kiro-cli", "chat"] });
  const made = globalThis.__app.ran.filter((r) => r.name === "tab.new");
  assert.equal(made.length, 2);
  for (const r of made) {
    assert.equal(r.args.space, SPACE.id);
    assert.ok(!("name" in r.args), "no tab name is sent");
  }
  assert.deepEqual(made[1].args.argv.slice(-2), ["kiro-cli", "chat"]);
  assert.deepEqual(globalThis.__app.closed, ["ov-hire", "ov-hire"], "Hire closes after each");
});
