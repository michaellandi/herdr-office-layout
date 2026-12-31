// Space settings' Save (main.js saveSpaceSettings), run for real against a
// stand-in for the app: shared documents in memory, spaces() as given, and
// exec answering per machine (`on`, the way the office asks another machine),
// with a small folder tree for this computer and one for "devbox".
//
// The bug this pins (v1.6.0, a space on another machine): every Save said
// "Could not save. Try again." and kept nothing. saveSpaceSettings used
// artOnly and artGot, which only createSpace defined, so it threw a
// ReferenceError into its catch. Every name is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { hostNames } from "../artifacts/hoststub.mjs";

// The host modules, as in hoststub.mjs, but with a real View class and the
// herdr calls this path needs backed by globalThis.__app.
const names = hostNames();
const live = {
  shared: "(k) => globalThis.__app.docs.get(k) ?? null",
  setShared: "(k, v) => { globalThis.__app.docs.set(k, v); return null; }",
  spaces: "() => globalThis.__app.spaces",
  props: "() => globalThis.__app.props",
  home: "() => globalThis.__app.home",
  run: "(name, args) => { globalThis.__app.ran.push({ name, args }); return null; }",
  closeOverlay: "(id) => { globalThis.__app.closed.push(id); return null; }",
  exec: "(cmd, args, opts) => globalThis.__app.exec(cmd, args, opts || {})",
};
const sources = {};
for (const h of ["gpui-kit", "gpui-base", "herdr"]) {
  const lines = [...names[h]].map((n) => {
    if (h === "herdr") return `export const ${n} = ${live[n] || "() => null"};`;
    if (n === "View") return "export class View {}";
    if (/^[A-Z]/.test(n)) return `export const ${n} = new Proxy(function () {}, { get: () => () => ({ on() {}, value: () => "", set_value() {}, focus() {} }) });`;
    return `export const ${n} = () => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => globalThis.__el0) });`;
  });
  for (const n of Object.keys(live)) if (h === "herdr" && !names.herdr.has(n)) lines.push(`export const ${n} = ${live[n]};`);
  sources[h] = `${lines.join("\n")}\nexport default {};\n`;
}
const hooks = `
const S = ${JSON.stringify(sources)};
export async function resolve(spec, ctx, next) { if (spec in S) return { url: "stub:" + spec, shortCircuit: true }; return next(spec, ctx); }
export async function load(url, ctx, next) { if (url.startsWith("stub:")) return { format: "module", source: S[url.slice(5)], shortCircuit: true }; return next(url, ctx); }
`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`, import.meta.url);
globalThis.__el0 = new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => globalThis.__el0) });

// Folders per machine ("" is this computer): a path that is a folder, or "file".
const FS = {
  "": { home: "/Users/you", dirs: ["/Users/you", "/Users/you/code", "/Users/you/notes"], files: ["/Users/you/todo.txt"] },
  devbox: { home: "/home/you", dirs: ["/home/you", "/home/you/src", "/home/you/out"], files: [] },
};
const SPACES = [
  { id: "sp-here", name: "here", machine: null, tabs: [] },
  { id: "devbox/sp-far", name: "far", machine: "devbox", tabs: [] },
];

function freshApp(props) {
  const app = {
    docs: new Map(),
    spaces: SPACES,
    props,
    home: FS[""].home,
    ran: [],
    closed: [],
    asked: [],
    async exec(cmd, args, opts) {
      const m = FS[opts.on || ""];
      app.asked.push({ cmd, args, on: opts.on ?? null });
      if (!m) throw new Error("machine_unknown");
      if (cmd === "sh") return { code: 0, stdout: m.home };
      if (cmd === "test" && args[0] === "-d") return { code: m.dirs.includes(args[1]) ? 0 : 1 };
      if (cmd === "test" && args[0] === "-e") return { code: m.dirs.includes(args[1]) || m.files.includes(args[1]) ? 0 : 1 };
      return { code: 1 };
    },
  };
  globalThis.__app = app;
  return app;
}

const { default: Office } = await import("../../../mods/office/main.js");
const { START_DOC } = await import("../../../mods/office/src/startpath.js");
const { ART_FOLDER_DOC } = await import("../../../mods/office/src/artifactui.js");

const box = (v) => ({ value: () => v, on() {}, set_value() {}, focus() {} });

// The form as startSpaceSettings leaves it, with what was typed; Save, then
// wait for its task. Returns the view and the app.
async function save({ space = null, kind = null, start = "", art = "", name = null, shown = null, docs = {} }) {
  const app = freshApp({ space, overlay: "ov-1", ...(kind ? { kind } : {}) });
  for (const [k, v] of Object.entries(docs)) app.docs.set(k, v);
  const view = Object.create(Office.prototype);
  Object.assign(view, {
    role: "spacesettings",
    settingsFor: space,
    settingsKind: kind === "artifacts" && !space ? "artifacts" : null,
    settingsBusy: false,
    settingsNote: null,
    artNote: null,
    startFolderInput: box(start),
    artFolderInput: box(art),
    spaceNameInput: space ? box(name ?? "") : null,
    spaceNameShown: shown ?? name ?? "",
  });
  let task = null;
  const cx = { spawn: (fn) => { task = fn({ notify() {} }); }, notify() {} };
  view.saveSpaceSettings(cx);
  assert.ok(task, "Save started its task");
  await task;
  return { view, app };
}

const starts = (app) => app.docs.get(START_DOC) ?? null;
const arts = (app) => app.docs.get(ART_FOLDER_DOC) ?? null;
const spaceOf = (doc, id) => (doc && doc.spaces ? doc.spaces[id] ?? null : null);

for (const [label, space, machine, start, art] of [
  ["a space on this computer", "sp-here", "", "~/code", "~/notes"],
  ["a space on another machine", "devbox/sp-far", "devbox", "~/src", "~/out"],
]) {
  describe(`Space settings: ${label}`, () => {
    const home = FS[machine].home;
    test("a start folder and an artifacts folder: both kept, checked on that machine, the form closes", async () => {
      const { view, app } = await save({ space, start, art });
      assert.equal(view.settingsNote, null);
      assert.equal(view.artNote, null);
      assert.equal(spaceOf(starts(app), space), home + start.slice(1));
      assert.equal(spaceOf(arts(app), space), home + art.slice(1));
      assert.deepEqual(app.closed, ["ov-1"]);
      if (machine) assert.ok(app.asked.length && app.asked.every((a) => a.on === machine), "every check ran on the space's machine");
      else assert.ok(app.asked.every((a) => a.on === null), "checked on this computer");
    });
    test("only a start folder", async () => {
      const { app } = await save({ space, start });
      assert.equal(spaceOf(starts(app), space), home + start.slice(1));
      assert.equal(spaceOf(arts(app), space), null);
      assert.deepEqual(app.closed, ["ov-1"]);
    });
    test("only an artifacts folder", async () => {
      const { app } = await save({ space, art });
      assert.equal(spaceOf(starts(app), space), null);
      assert.equal(spaceOf(arts(app), space), home + art.slice(1));
      assert.deepEqual(app.closed, ["ov-1"]);
    });
    test("neither: both cleared for the space, other spaces' folders kept", async () => {
      const other = machine ? "sp-here" : "devbox/sp-far";
      const docs = { [START_DOC]: { spaces: { [space]: "/old", [other]: "/keep" } }, [ART_FOLDER_DOC]: { spaces: { [space]: "/old-art", [other]: "/keep-art" } } };
      const { app } = await save({ space, docs });
      assert.equal(spaceOf(starts(app), space), null);
      assert.equal(spaceOf(arts(app), space), null);
      assert.equal(spaceOf(starts(app), other), "/keep");
      assert.equal(spaceOf(arts(app), other), "/keep-art");
      assert.deepEqual(app.closed, ["ov-1"]);
    });
    test("a refused artifacts folder: its note, nothing saved, the form stays open", async () => {
      const { view, app } = await save({ space, start, art: "~/nowhere" });
      assert.equal(view.settingsNote, null);
      assert.ok(view.artNote, "the artifacts box says why");
      assert.equal(starts(app), null);
      assert.equal(arts(app), null);
      assert.deepEqual(app.closed, []);
    });
    test("a refused start folder: its note, nothing saved", async () => {
      const { view, app } = await save({ space, start: "~/nowhere", art });
      assert.ok(view.settingsNote);
      assert.equal(view.artNote, null);
      assert.equal(starts(app), null);
      assert.equal(arts(app), null);
      assert.deepEqual(app.closed, []);
    });
  });
}

describe("Settings' default folders (no space)", () => {
  test("Default start folder form: the start default and the artifacts default", async () => {
    const { app } = await save({ start: "~/code", art: "~/notes" });
    assert.equal(starts(app).default, "/Users/you/code");
    assert.equal(arts(app).default, "/Users/you/notes");
    assert.deepEqual(app.closed, ["ov-1"]);
  });
  test("Artifacts folder form: only the artifacts default; the start default is left alone", async () => {
    const { view, app } = await save({ kind: "artifacts", art: "~/notes", docs: { [START_DOC]: { default: "/Users/you/code" } } });
    assert.equal(view.artNote, null);
    assert.equal(arts(app).default, "/Users/you/notes");
    assert.equal(starts(app).default, "/Users/you/code");
    assert.deepEqual(app.closed, ["ov-1"]);
  });
  test("a changed name goes to Herdr with the save, an unchanged one does not", async () => {
    const renamed = await save({ space: "sp-here", name: "renamed", shown: "here", start: "~/code" });
    assert.deepEqual(renamed.app.ran.filter((r) => r.name === "space.rename"), [{ name: "space.rename", args: { id: "sp-here", name: "renamed" } }]);
    assert.equal(spaceOf(starts(renamed.app), "sp-here"), "/Users/you/code");
    const same = await save({ space: "sp-here", name: "here", shown: "here" });
    assert.ok(!same.app.ran.some((r) => r.name === "space.rename"));
  });
});
