// The filters over the Artifacts list: Type, Desk and Space, three dropdowns
// side by side, clicked the way GPUI does it: the list is drawn in node against
// the stand-in for the app (hoststub.mjs), a key's or a choice's own on_click
// handler is called, and the list is drawn again from the state the click
// left. A view redraws on the 250 ms timer (main.js) or on cx.notify, so both
// are checked.
//
// An older bug this still pins (v1.6.x): the pick lit up and the rows never
// changed. Every name is invented.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "./hoststub.mjs";

registerHostStub({ herdr: { agents: "() => globalThis.__agents || []", spaces: "() => globalThis.__spaces || []", terminals: "() => globalThis.__terminals || []" } });
const V = await import("../../../mods/office/src/artifactview.js");
const D = await import("../../../mods/office/src/draw.js");

const at = (n) => 1000 + n;
const base = { v: 1, size: 3, threads: [] };
// Ada's desk t1 (with her helper Kit, t2) in harbor; Bo's desk t5 in reef; one from a desk
// that recorded no space, whose desk (t7) is in reef now; one from another machine.
const ENTRIES = [
  { ...base, id: "ar-md01", kind: "markdown", title: "Plan", by: "t1", name: "Ada", root: "t1", space: "sp-harbor", created: at(1), updated: at(1) },
  { ...base, id: "ar-tx01", kind: "text", title: "Notes", by: "t2", name: "Kit", root: "t1", space: "sp-harbor", created: at(2), updated: at(2) },
  { ...base, id: "ar-cd01", kind: "code", title: "Script", by: "t5", name: "Bo", root: "t5", space: "sp-reef", created: at(3), updated: at(3) },
  { ...base, id: "ar-pg01", kind: "file", title: "Report", name_v: "report.html", by: "t1", name: "Ada", root: "t1", space: "sp-harbor", created: at(4), updated: at(4) },
  { ...base, id: "ar-im01", kind: "image", title: "Shot", by: "t2", name: "Kit", root: "t1", space: "sp-harbor", created: at(5), updated: at(5) },
  { ...base, id: "ar-df01", kind: "diff", title: "Patch", by: "t5", name: "Bo", root: "t5", space: "sp-reef", created: at(6), updated: at(6) },
  { ...base, id: "ar-ln01", kind: "link", title: "Docs site", url: "https://example.com/x", by: "t7", name: "Cass", root: "t7", created: at(7), updated: at(7) },
  { ...base, id: "ar-bn01", kind: "file", title: "Build", name_v: "build.zip", by: "t1", name: "Dev", root: "t1", space: "sp-far", machine: "studio", created: at(8), updated: at(8) },
];

// A view like the office's: artSet replaces art (main.js), notify is counted.
function makeView() {
  return {
    art: V.artState(),
    popped: false,
    notified: 0,
    artSet(patch, cx) {
      this.art = { ...this.art, ...patch };
      if (cx && typeof cx.notify === "function") cx.notify();
    },
  };
}

const ids = (root) => walk(root).flatMap((n) => n.calls.filter((c) => c.m === "id").map((c) => c.a[0]));
const nodeById = (root, id) => walk(root).find((n) => n.calls.some((c) => c.m === "id" && c.a[0] === id));
const rowIds = (root) => ids(root).filter((id) => /^art-row-ar-/.test(id)).map((id) => id.slice("art-row-".length)).sort();
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));

function click(view, id) {
  const el = nodeById(V.drawArtifacts(view), id);
  assert.ok(el, `${id} is drawn`);
  const handler = el.calls.find((c) => c.m === "on_click");
  assert.ok(handler, `${id} takes clicks`);
  const cx = { notify: () => { view.notified += 1; }, stop_propagation: () => {} };
  handler.a[0]({ button: "left" }, cx);
}
const pick = (view, key, choice) => { click(view, `art-filter-${key}`); click(view, choice); };
// The choices an open list shows, as [id, count] (the count is the row's last text).
function choices(view, key) {
  click(view, `art-filter-${key}`);
  const menu = nodeById(V.drawArtifacts(view), `art-menu-${key}`);
  const out = walk({ __node: menu }).filter((n) => n !== menu && n.calls.some((c) => c.m === "id")).map((n) => { const t = texts({ __node: n }); return [n.calls.find((c) => c.m === "id").a[0], t[t.length - 1]]; });
  click(view, `art-filter-${key}`);
  return out;
}

beforeEach(() => {
  globalThis.__shared["office.artifacts"] = ENTRIES;
  globalThis.__agents = [{ address: "t7", space: "sp-reef" }];
  globalThis.__spaces = [{ id: "sp-harbor", name: "harbor" }, { id: "sp-reef", name: "reef" }];
});

describe("three dropdowns: Type, Desk and Space", () => {
  test("side by side, each reading All; no clear while none is set", () => {
    const view = makeView();
    const root = V.drawArtifacts(view);
    for (const id of ["art-filter-type", "art-filter-desk", "art-filter-space"]) assert.ok(nodeById(root, id), id);
    const t = texts(root);
    for (const s of ["Type: All ▾", "Desk: All ▾", "Space: All ▾"]) assert.ok(t.includes(s), s);
    assert.ok(!nodeById(root, "art-filters-clear"));
    assert.equal(rowIds(root).length, 8);
  });

  test("Type keeps the kinds (Docs takes markdown, text and pages; Code is its own), with counts", () => {
    const view = makeView();
    assert.deepEqual(choices(view, "type"), [["art-type-all", "8"], ["art-type-docs", "3"], ["art-type-code", "1"], ["art-type-images", "1"], ["art-type-diffs", "1"], ["art-type-links", "1"], ["art-type-files", "1"]]);
    pick(view, "type", "art-type-docs");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-md01", "ar-pg01", "ar-tx01"]);
    assert.equal(view.art.menu, null, "a pick closes the list");
    const key = nodeById(V.drawArtifacts(view), "art-filter-type");
    assert.ok(texts({ __node: key }).includes("Docs ▾"), "a set key shows its value");
    assert.ok(key.calls.some((c) => c.m === "tooltip" && c.a[0] === "Type: Docs"), "and the whole label as its tip");
    pick(view, "type", "art-type-code");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-cd01"]);
  });

  test("Desk lists the desks that put one, their helpers under them; a desk takes its helpers' too", () => {
    const view = makeView();
    assert.deepEqual(choices(view, "desk"), [
      // t7 is live on the floor, so it goes by the floor's name for it (its cast, Ada), sorted with Ada's t1.
      ["art-desk-all", "8"], ["art-desk-t1", "4"], ["art-author-t2", "2"], ["art-desk-t7", "1"], ["art-desk-t5", "2"], ["art-desk-studio_t1", "1"],
    ]);
    pick(view, "desk", "art-desk-t1");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-im01", "ar-md01", "ar-pg01", "ar-tx01"], "Ada's and Kit's, not the other machine's t1");
    pick(view, "desk", "art-author-t2");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-im01", "ar-tx01"], "only Kit's");
    assert.ok(texts(V.drawArtifacts(view)).includes("Kit ▾"), "a helper's key shows the helper");
  });

  test("a desk that is gone is named by its artifacts or a thread, never by its address; the Space list has the remote spaces too", () => {
    const more = [
      { ...base, id: "ar-g1", kind: "text", title: "Old notes", by: "t53", root: "t53", space: "sp-harbor", created: at(9), updated: at(9) },
      { ...base, id: "ar-g2", kind: "text", title: "Older notes", by: "t7w", root: "t7w", space: "sp-harbor", created: at(10), updated: at(10) },
      { ...base, id: "ar-g3", kind: "text", title: "Far notes", by: "t4", root: "t4", space: "sp-two", machine: "attic", created: at(11), updated: at(11) },
      { ...base, id: "ar-g4", kind: "text", title: "Far notes 2", by: "t5", name: "Fen", root: "t5", space: "sp-harbor", machine: "attic", created: at(12), updated: at(12) },
    ];
    globalThis.__shared["office.artifacts"] = [...ENTRIES, ...more];
    globalThis.__shared["office.threads"] = [{ id: "th-1", names: { t7w: { name: "Rue" } } }];
    // The floor lists a space on studio and one on attic; attic's is also called harbor.
    globalThis.__spaces = [{ id: "sp-harbor", name: "harbor" }, { id: "sp-reef", name: "reef" }, { id: "sp-far", name: "dock", machine: "studio" }, { id: "sp-harbor", name: "harbor", machine: "attic" }];
    try {
      const view = makeView();
      click(view, "art-filter-desk");
      const t = texts(V.drawArtifacts(view));
      assert.ok(t.includes("Rue"), "the thread's name for t7w");
      assert.ok(t.includes("closed desks") && !t.includes("a closed desk"), "two desks nobody named cannot be told apart: one row");
      assert.equal(t.filter((x) => x === "closed desks").length, 1);
      assert.equal(t.at(-1) === "closed desks" || t.lastIndexOf("closed desks") > t.indexOf("Rue"), true, "listed after the named desks");
      for (const address of ["t53", "t7w", "t4", "attic/t4"]) assert.ok(!t.includes(address), `${address} is not a name`);
      click(view, "art-filter-desk");
      click(view, "art-filter-space");
      const s = texts(V.drawArtifacts(view));
      assert.ok(s.includes("dock"), "studio's space, named as the floor names it");
      assert.ok(s.includes("harbor") && s.includes("harbor · attic"), "two spaces called harbor: the remote one says its machine");
      assert.ok(s.includes("a closed space"), "attic's sp-two is not on the floor");
      assert.ok(s.lastIndexOf("a closed space") > s.lastIndexOf("harbor · attic"), "closed entries come last in the Space menu too");
      assert.ok(!s.some((x) => /sp-far|sp-two|studio\/|attic\//.test(x)), "no internal id");
      // The rows' own meta line names the author the same way.
      const rows = texts(V.drawArtifacts(makeView())).filter((x) => / · v\d/.test(x));
      assert.ok(rows.some((x) => /· Rue$/.test(x)) && rows.some((x) => /· a closed desk/.test(x)), "the list names a gone desk too");
      assert.ok(!rows.some((x) => /· t53|· t7w|· t4\b/.test(x)), "and never by its address");
      click(view, "art-filter-space");
    } finally {
      delete globalThis.__shared["office.threads"];
    }
  });

  test("a desk on another machine goes by that machine's floor name for it, else the name it was saved with", () => {
    const view = makeView();
    const menuTexts = () => { click(view, "art-filter-desk"); const t = texts(V.drawArtifacts(view)); click(view, "art-filter-desk"); return t; };
    assert.ok(menuTexts().includes("Dev"), "the saved name");
    globalThis.__shared["office.artifactNames"] = { studio: { t1: "Wren" } };
    try {
      const t = menuTexts();
      assert.ok(t.includes("Wren") && !t.includes("Dev"), "that machine's name for t1");
    } finally {
      delete globalThis.__shared["office.artifactNames"];
    }
  });

  test("a desk's name in the list: the floor's for a live desk, helper or shell, else the saved one", async () => {
    const turn = () => new Promise((r) => setTimeout(r, 0)); // the lists are read once per turn
    globalThis.__agents = [{ address: "t7", space: "sp-reef", pane_name: "Quill" }, { address: "studio/t3", space: "sp-far", pane_name: "Moss" }];
    globalThis.__terminals = [{ address: "t8", parent: "t7", name: "lint" }, { address: "t9", name: "t9" }];
    globalThis.__shared["office.cast"] = { t9: 2 };
    try {
      await turn();
      assert.equal(D.artifactWho("t7"), "Quill", "a live desk: its pane's name");
      assert.equal(D.artifactWho("t8"), "lint", "a helper: the name it was given");
      assert.notEqual(D.artifactWho("t9"), "t9", "a shell named by its address: its cast");
      assert.equal(D.artifactWho("t3", null, "studio"), "Moss", "a desk of another machine on this floor");
      assert.equal(D.artifactWho("you"), "you");
    } finally {
      delete globalThis.__terminals;
      delete globalThis.__shared["office.cast"];
      await turn();
    }
  });

  test("Space lists the spaces: recorded, else where the desk is now, else none", () => {
    const view = makeView();
    assert.deepEqual(choices(view, "space"), [["art-space-all", "8"], ["art-space-sp-harbor", "4"], ["art-space-sp-reef", "3"], ["art-space-studio_sp-far", "1"]], "the remote space the floor does not know is \"a closed space\", listed last");
    pick(view, "space", "art-space-sp-reef");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-cd01", "ar-df01", "ar-ln01"], "the link's desk is in reef now");
    globalThis.__agents = [];
    const none = makeView();
    assert.ok(choices(none, "space").some(([id]) => id === "art-space--"), "a desk that is gone: No space");
  });

  test("they combine, and a choice with nothing under the other two is left out", () => {
    const view = makeView();
    pick(view, "type", "art-type-images");
    assert.deepEqual(choices(view, "desk").map(([id, n]) => `${id} ${n}`), ["art-desk-all 1", "art-desk-t1 1", "art-author-t2 1"], "only desks with an image");
    assert.deepEqual(choices(view, "space").map(([id]) => id), ["art-space-all", "art-space-sp-harbor"]);
    pick(view, "space", "art-space-sp-harbor");
    const t = choices(view, "type").map(([id]) => id);
    assert.ok(t.includes("art-type-images") && !t.includes("art-type-diffs") && !t.includes("art-type-links"), "no diffs or links in harbor");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-im01"]);
  });

  test("the × key appears when any is set and puts all three back to All", () => {
    const view = makeView();
    pick(view, "type", "art-type-docs");
    pick(view, "space", "art-space-sp-harbor");
    const clear = nodeById(V.drawArtifacts(view), "art-filters-clear");
    assert.ok(clear && texts({ __node: clear }).includes("×"), "a small × key");
    assert.ok(clear.calls.some((c) => c.m === "tooltip" && c.a[0] === "Clear filters"));
    click(view, "art-filters-clear");
    assert.deepEqual([view.art.type, view.art.desk, view.art.author, view.art.space], ["all", null, null, null]);
    assert.equal(rowIds(V.drawArtifacts(view)).length, 8);
  });

  test("a pick redraws at once (cx.notify), not only on the next 250 ms tick", () => {
    const view = makeView();
    click(view, "art-filter-type");
    assert.equal(view.notified, 1);
    click(view, "art-type-links");
    assert.equal(view.notified, 2);
    assert.deepEqual(rowIds(V.drawArtifacts(view)), ["ar-ln01"]);
  });

  test("filters with no rows offer Clear filters, which brings them back", () => {
    globalThis.__shared["office.artifacts"] = ENTRIES.filter((e) => e.kind !== "diff");
    const view = makeView();
    view.art = { ...view.art, type: "diffs" };
    assert.deepEqual(rowIds(V.drawArtifacts(view)), []);
    assert.ok(choices(view, "type").some(([id, n]) => id === "art-type-diffs" && n === "0"), "the picked one stays listed, with 0");
    click(view, "art-clear");
    assert.equal(rowIds(V.drawArtifacts(view)).length, 7);
  });
});
