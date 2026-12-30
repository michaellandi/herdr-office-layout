// The delete keys and the confirm card of the Artifacts view (artifactview.js),
// drawn in node against a stand-in for the app (hoststub.mjs): the trash key in
// the viewer header and on a hovered row, and what the card shows while it
// waits for the document, with one version or several, while it deletes and
// when it failed. Every name is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk } from "./hoststub.mjs";

registerHostStub();
const V = await import("../../../mods/office/src/artifactview.js");
const U = await import("../../../mods/office/src/artifactui.js");

const ids = (view) => walk(V.drawArtifacts(view)).flatMap((n) => n.calls.filter((c) => c.m === "id").map((c) => c.a[0]));
const texts = (view) => walk(V.drawArtifacts(view)).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const doc = (versions, kind = "text") => ({ id: "ar-d1", kind, title: "Limits", author: "t1", versions: versions.map((n) => ({ n, name: "limits.txt", size: 3, at: 1, by: "t1" })) });
const viewer = (d, extra = {}) => ({ art: { filter: "all", pages: 1, open: { id: d.id, v: 1, machine: null, state: "ok", pages: 1, path: "/h/x", text: "abc", doc: d }, ...extra }, popped: false });
const list = (extra = {}) => ({ art: { filter: "all", pages: 1, open: null, ...extra }, popped: false });
const entry = { id: "ar-d1", title: "Limits", kind: "text", by: "t1", v: 1, size: 3, created: 1, updated: 1, members: [], threads: [], root: null };

describe("the trash keys", () => {
  test("the viewer's header has one", () => {
    assert.ok(ids(viewer(doc([1]))).includes("art-delete"));
  });
  test("a list row has one only while it is hovered, in place of its age", () => {
    globalThis.__shared["office.artifacts"] = [entry];
    assert.ok(!ids(list()).includes("art-row-del-ar-d1"));
    assert.ok(!ids(list({ hover: "/ar-other" })).includes("art-row-del-ar-d1"));
    assert.ok(ids(list({ hover: "/ar-d1" })).includes("art-row-del-ar-d1"));
    globalThis.__shared["office.artifacts"] = [{ ...entry, machine: "studio" }];
    assert.ok(ids(list({ hover: "studio/ar-d1" })).includes("art-row-del-ar-d1"), "a remote row is told apart by its machine");
    delete globalThis.__shared["office.artifacts"];
  });
});

describe("the confirm card", () => {
  const confirm = (d, over = {}) => ({ id: "ar-d1", machine: null, title: "Limits", doc: d, shown: 2, busy: false, error: null, ...over });
  test("several versions: this one or all of them, and Cancel", () => {
    const view = viewer(doc([1, 2]), { confirm: confirm(doc([1, 2])) });
    const got = ids(view);
    for (const id of ["art-confirm", "art-del-version", "art-del-all", "art-del-cancel"]) assert.ok(got.includes(id), id);
    assert.ok(!got.includes("art-del-delete"));
    const t = texts(view);
    assert.ok(t.includes("Delete Limits?"));
    assert.ok(t.includes("This version (v2)"));
    assert.ok(t.includes("All versions"));
  });
  test("one version, or a link: Delete and Cancel", () => {
    for (const d of [doc([1]), doc([1, 2], "link")]) {
      const got = ids(list({ confirm: confirm(d) }));
      assert.ok(got.includes("art-del-delete") && got.includes("art-del-cancel"));
      assert.ok(!got.includes("art-del-version") && !got.includes("art-del-all"));
    }
  });
  test("a remote artifact says where it is deleted", () => {
    const t = texts(list({ confirm: confirm(doc([1]), { machine: "studio" }) }));
    assert.ok(t.some((s) => /deleted on studio and its copy here is removed/.test(s)));
  });
  test("while the document is read, it waits; while deleting, it says so; after a failure, the reason", () => {
    const wait = list({ confirm: confirm(null, { doc: null }) });
    assert.ok(texts(wait).includes("Checking…"));
    assert.ok(!ids(wait).some((id) => /^art-del-(delete|version|all)$/.test(id)));
    assert.ok(ids(wait).includes("art-del-cancel"));
    const remoteWait = texts(list({ confirm: confirm(null, { doc: null, machine: "studio" }) }));
    assert.ok(remoteWait.includes("Checking on studio…"));
    const busy = list({ confirm: confirm(doc([1]), { busy: true }) });
    assert.ok(texts(busy).includes("Deleting…"));
    assert.ok(!ids(busy).includes("art-del-delete"));
    const failed = texts(list({ confirm: confirm(doc([1]), { error: "Can't reach studio right now, so nothing was deleted." }) }));
    assert.ok(failed.some((s) => /Can't reach studio/.test(s)));
  });
  test("with no confirm there is no card", () => {
    assert.ok(!ids(viewer(doc([1]))).includes("art-confirm"));
  });
});

describe("the close key", () => {
  test("the header has one on the list page and on the viewer, in the tab and in the window", () => {
    assert.ok(ids(list()).includes("artifacts-close"));
    assert.ok(ids(viewer(doc([1]))).includes("artifacts-close"));
    assert.ok(ids({ ...list(), popped: true }).includes("artifacts-close"));
    assert.ok(ids({ ...viewer(doc([1])), popped: true }).includes("artifacts-close"));
  });
  test("it is the last key, after pop out or dock, as in the Threads view", () => {
    const order = (view) => ids(view).filter((id) => /^artifacts-(popout|dock|close)$/.test(id));
    assert.deepEqual(order(list()), ["artifacts-popout", "artifacts-close"]);
    assert.deepEqual(order({ ...list(), popped: true }), ["artifacts-dock", "artifacts-close"]);
  });
  test("the window closes; in the tab the panel is hidden, like the rail key", () => {
    assert.equal(U.closeAction(true), "window");
    assert.equal(U.closeAction(false), "panel");
    assert.equal(U.closeAction(undefined), "panel");
    assert.equal(U.closeTip(true), "Close the window");
    assert.equal(U.closeTip(false), "Close the panel");
  });
});
