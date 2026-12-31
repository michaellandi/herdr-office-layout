// The kind pills over the Artifacts list (All, Docs, Images, Diffs, Links,
// Files), clicked the way GPUI does it: the list is drawn in node against the
// stand-in for the app (hoststub.mjs), the pill's own on_click handler is
// called, and the list is drawn again from the state the click left. A view
// redraws on the 250 ms timer (main.js) or on cx.notify, so both are checked.
//
// The bug this pins (v1.6.x, Mike): the pill lit up and the rows never
// changed. The view keeps its pick in `art.filter`; listRows read `kind`, so
// it always got All. Every name is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "./hoststub.mjs";

registerHostStub();
const V = await import("../../../mods/office/src/artifactview.js");

const at = (n) => 1000 + n;
const ENTRIES = [
  { id: "ar-md01", kind: "markdown", title: "Plan", by: "t1", v: 1, size: 3, created: at(1), updated: at(1), threads: [] },
  { id: "ar-tx01", kind: "text", title: "Notes", by: "t1", v: 1, size: 3, created: at(2), updated: at(2), threads: [] },
  { id: "ar-cd01", kind: "code", title: "Script", by: "t1", v: 1, size: 3, created: at(3), updated: at(3), threads: [] },
  { id: "ar-pg01", kind: "file", title: "Report", name_v: "report.html", by: "t1", v: 1, size: 3, created: at(4), updated: at(4), threads: [] },
  { id: "ar-im01", kind: "image", title: "Shot", by: "t1", v: 1, size: 3, created: at(5), updated: at(5), threads: [] },
  { id: "ar-df01", kind: "diff", title: "Patch", by: "t1", v: 1, size: 3, created: at(6), updated: at(6), threads: [] },
  { id: "ar-ln01", kind: "link", title: "Docs site", url: "https://example.com/x", by: "t1", v: 1, size: 0, created: at(7), updated: at(7), threads: [] },
  { id: "ar-bn01", kind: "file", title: "Build", name_v: "build.zip", by: "t1", v: 1, size: 3, created: at(8), updated: at(8), threads: [] },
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

const nodeById = (root, id) => walk(root).find((n) => n.calls.some((c) => c.m === "id" && c.a[0] === id));
const rowIds = (root) => walk(root).flatMap((n) => n.calls.filter((c) => c.m === "id" && /^art-row-ar-/.test(c.a[0])).map((c) => c.a[0].slice("art-row-".length))).sort();

function click(view, id) {
  const pill = nodeById(V.drawArtifacts(view), id);
  assert.ok(pill, `the pill ${id} is drawn`);
  const handler = pill.calls.find((c) => c.m === "on_click");
  assert.ok(handler, `the pill ${id} takes clicks`);
  const cx = { notify: () => { view.notified += 1; }, stop_propagation: () => {} };
  handler.a[0]({ button: "left" }, cx);
}

const EXPECT = {
  "art-filter-all": ["ar-bn01", "ar-cd01", "ar-df01", "ar-im01", "ar-ln01", "ar-md01", "ar-pg01", "ar-tx01"],
  "art-filter-docs": ["ar-cd01", "ar-md01", "ar-pg01", "ar-tx01"],
  "art-filter-images": ["ar-im01"],
  "art-filter-diffs": ["ar-df01"],
  "art-filter-links": ["ar-ln01"],
  "art-filter-files": ["ar-bn01"],
};

test("each kind pill, clicked, leaves only its kinds in the list (Docs takes markdown, text, code and pages)", () => {
  globalThis.__shared["office.artifacts"] = ENTRIES;
  try {
    const view = makeView();
    assert.deepEqual(rowIds(V.drawArtifacts(view)), EXPECT["art-filter-all"]);
    for (const id of ["art-filter-images", "art-filter-docs", "art-filter-diffs", "art-filter-links", "art-filter-files", "art-filter-all"]) {
      click(view, id);
      assert.deepEqual(rowIds(V.drawArtifacts(view)), EXPECT[id], id);
    }
  } finally {
    delete globalThis.__shared["office.artifacts"];
  }
});

test("a pill click redraws at once (cx.notify), not only on the next 250 ms tick", () => {
  globalThis.__shared["office.artifacts"] = ENTRIES;
  try {
    const view = makeView();
    click(view, "art-filter-links");
    assert.equal(view.notified, 1);
  } finally {
    delete globalThis.__shared["office.artifacts"];
  }
});

test("the picked pill is the lit one, and a filter with no rows offers Clear filters, which brings them back", () => {
  globalThis.__shared["office.artifacts"] = ENTRIES.filter((e) => e.kind !== "diff");
  try {
    const view = makeView();
    click(view, "art-filter-diffs");
    assert.equal(view.art.filter, "diffs");
    assert.deepEqual(rowIds(V.drawArtifacts(view)), []);
    click(view, "art-clear");
    assert.equal(rowIds(V.drawArtifacts(view)).length, 7);
  } finally {
    delete globalThis.__shared["office.artifacts"];
  }
});
