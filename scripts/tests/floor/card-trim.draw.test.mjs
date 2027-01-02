// The desk card, shorter (draw.js permsBlock and threadsLine), drawn for real
// against the host stand-in. Under permissions there is no paragraph: each
// choice says what it does in its tooltip. The threads line shows only when
// the desk cannot use Threads yet, with a Fix key that types the check only
// into an idle desk with sending on. Every name is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__app = { sent: [] };
registerHostStub({ herdr: {
  spaces: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})", props: "() => ({})",
  terminals: "() => globalThis.__terms || []",
  hc: "async (args) => { globalThis.__app.sent.push(args); return { code: 0, stdout: '' }; }",
} });
const D = await import("../../../mods/office/src/draw.js");
const { default: Office } = await import("../../../mods/office/main.js");

const person = (status, extra = {}) => ({ address: "t2", name: "ada", castName: "ada", cast: "a", status, programName: "kiro", programKey: "kiro", labels: [], ...extra });
const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const tipOf = (n) => n.calls.find((c) => c.m === "tooltip")?.a[0];
const clicks = (n) => n.calls.filter((c) => c.m === "on_click").map((c) => c.a[c.a.length - 1]);
const cx = () => ({ stopped: false, stop_propagation() { this.stopped = true; }, notify() {} });

function card(status = "idle", { warning = null, allowSend = true, who = {} } = {}) {
  const view = Object.create(Office.prototype);
  Object.assign(view, { role: "floor", selected: "t2", floorFocus: { name: "floor" }, cardFocus: { name: "card" }, labelFor: null });
  view.threadsWarningOf = () => warning;
  view.fixed = [];
  view.fixThreads = (address) => view.fixed.push(address);
  const p = person(status, who);
  const model = { ...view.floorModel(), selected: p, allowSend };
  return { view, root: D.drawFloor(model, view) };
}

describe("permissions: tooltips instead of the paragraph", () => {
  test("no explanation paragraph under talk", () => {
    const t = texts(card().root).join("\n");
    assert.ok(!/Its whole tree|Hiring:|Talking:|messages cannot be watched/.test(t), t);
  });

  test("each hire and talk choice says what it does", () => {
    const { root } = card();
    const hire = ["off", "helpers"].map((o) => tipOf(byId(root, `hire-t2-${o}`)));
    const talk = ["off", "family", "space", "all"].map((o) => tipOf(byId(root, `talk-t2-${o}`)));
    assert.match(hire[0], /^Off: asked not to start helpers/);
    assert.match(hire[1], /^Helpers: may start up to \d+ helpers over its whole tree/);
    assert.deepEqual(talk.map((x) => x.split(".")[0]), ["Off: reports to its parent only", "Family: the desk and every helper", "Space: everyone in this space", "Anyone: any agent"]);
    for (const x of talk) assert.match(x, /messages cannot be watched/);
  });
});

describe("the threads line", () => {
  test("hidden when the desk can use Threads", () => {
    const { root } = card("idle", { warning: null });
    assert.equal(byId(root, "threads-warn-t2"), undefined);
    assert.ok(!texts(root).includes("threads"));
  });

  test("a failed check: red reason and Fix, which asks the floor to type the check", () => {
    const { view, root } = card("idle", { warning: { state: "failed", text: "office-say check failed: no hc" } });
    assert.ok(texts(root).includes("office-say check failed: no hc"));
    const fix = byId(root, "threads-fix-t2");
    assert.equal(tipOf(fix), "Type the check into it: office-say check, by its full path");
    const c = cx();
    for (const h of clicks(fix)) h({}, c);
    assert.deepEqual(view.fixed, ["t2"]);
    assert.equal(c.stopped, true, "the click stays on the card");
  });

  test("a busy, blocked or unsure desk, or sending off: the key says so and types nothing", () => {
    const w = { state: "told", text: "Threads not checked yet" };
    for (const [status, allowSend, label, tip] of [["working", true, "Busy", /working/], ["blocked", true, "Needs you", /waiting on you/], ["unsure", true, "Fix", /unsure/], ["idle", false, "Fix", /Sending is off/]]) {
      const { view, root } = card(status, { warning: w, allowSend });
      const fix = byId(root, "threads-fix-t2");
      assert.ok(walk(root).some((n) => idOf(n) === "threads-fix-t2"), `${status}: key drawn`);
      assert.ok(JSON.stringify(texts(root)).includes(label), `${status}: ${label}`);
      assert.match(tipOf(fix), tip);
      for (const h of clicks(fix)) h({}, cx());
      assert.deepEqual(view.fixed, [], `${status}/${allowSend}: nothing typed`);
    }
  });

  test("a plain terminal gets the line but no Fix (nothing to ask)", () => {
    const { root } = card("idle", { warning: { state: "unknown", text: "Threads not checked yet" }, who: { programKey: "shell", programName: "zsh" } });
    assert.ok(byId(root, "threads-warn-t2"));
    assert.equal(byId(root, "threads-fix-t2"), undefined);
  });
});

describe("fixThreads asks again before it types", () => {
  const office = (status) => {
    const view = Object.create(Office.prototype);
    view.personOf = () => (status ? person(status) : null);
    return view;
  };
  const run = async (status, allowSend) => {
    globalThis.__shared["office.allowSend"] = allowSend;
    globalThis.__app.sent.length = 0;
    const view = office(status);
    view.fixThreads("t2", cx());
    await new Promise((r) => setTimeout(r, 10));
    delete globalThis.__shared["office.allowSend"];
    return { view, sent: globalThis.__app.sent.filter((a) => a[0] === "send") };
  };

  test("an idle desk with sending on: the check is typed, with office-say's full path", async () => {
    const { view, sent } = await run("idle", true);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][1], "t2");
    assert.match(sent[0][2], /^Check that Threads work from your shell: .*\/mods\/office\/office-say check\./);
    assert.equal(view.note, "Asked it to check Threads.");
  });

  test("never into a blocked, working or unsure desk, nor with sending off", async () => {
    for (const [status, allowSend] of [["blocked", true], ["working", true], ["unsure", true], [null, true], ["idle", false]]) {
      const { view, sent } = await run(status, allowSend);
      assert.deepEqual(sent, [], `${status}/${allowSend}`);
      if (status) assert.ok(view.note, "it says why");
    }
  });
});
