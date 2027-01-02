// src/artifactui.js: what the Artifacts view and the message chips show, as
// plain data (filters, paging, words, changes between versions, patches, long
// text in windows, stored paths and the commands that copy, open and save).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as U from "../../../mods/office/src/artifactui.js";

const entry = (over = {}) => ({ id: "ar-aaaaaaaa", title: "T", kind: "markdown", by: "t1", v: 1, size: 10, created: 1, updated: 1000, members: [], threads: [], root: null, ...over });

describe("the list", () => {
  const all = [
    entry({ id: "ar-a", updated: 1000, by: "t1" }),
    entry({ id: "ar-b", kind: "image", updated: 3000, by: "t2", threads: ["th-x"] }),
    entry({ id: "ar-c", kind: "link", updated: 2000, by: "t1", machine: "studio" }),
    entry({ id: "ar-d", kind: "code", updated: 4000, gone: "deleted" }),
  ];
  test("newest first, tombstones hidden", () => {
    assert.deepEqual(U.listRows(all).map((e) => e.id), ["ar-b", "ar-c", "ar-a"]);
  });
  test("filters by kind group, author, thread and machine", () => {
    assert.deepEqual(U.listRows(all, { kind: "docs" }).map((e) => e.id), ["ar-a"]);
    assert.deepEqual(U.listRows(all, { kind: "links" }).map((e) => e.id), ["ar-c"]);
    assert.deepEqual(U.listRows(all, { author: "t2" }).map((e) => e.id), ["ar-b"]);
    assert.deepEqual(U.listRows(all, { thread: "th-x" }).map((e) => e.id), ["ar-b"]);
    assert.deepEqual(U.listRows(all, { machine: "studio" }).map((e) => e.id), ["ar-c"]);
    assert.deepEqual(U.listRows(all, { machine: "" }).map((e) => e.id), ["ar-b", "ar-a"]);
    assert.deepEqual(U.listRows(all, { kind: "nonsense" }).length, 3);
  });
  test("authors and machines are listed once", () => {
    assert.deepEqual(U.authorsOf(all).map((a) => a.by), ["t1", "t2"]);
    assert.deepEqual(U.machinesOf(all), ["", "studio"]);
  });
  test("paging shows a page at a time and says what is left", () => {
    const many = Array.from({ length: 45 }, (_, i) => entry({ id: `ar-${i}`, updated: i }));
    const rows = U.listRows(many);
    assert.equal(U.pageRows(rows, 1).shown.length, U.PAGE);
    assert.equal(U.pageRows(rows, 1).hidden, 25);
    assert.equal(U.pageRows(rows, 3).hidden, 0);
    assert.equal(U.pageRows(rows, 0).shown.length, U.PAGE);
  });
});

describe("words", () => {
  test("age", () => {
    const now = 10_000_000;
    assert.equal(U.ageWord(now - 5_000, now), "just now");
    assert.equal(U.ageWord(now - 5 * 60_000, now), "5m");
    assert.equal(U.ageWord(now - 3 * 3_600_000, now), "3h");
    assert.equal(U.ageWord(now - 2 * 86_400_000, now), "2d");
  });
  test("author falls back from the name to the address", () => {
    assert.equal(U.authorWord({ name: "Ada", by: "t1" }), "Ada");
    assert.equal(U.authorWord({ by: "t1" }), "t1");
    assert.equal(U.authorWord({}), "someone");
  });
  test("a chip says what the artifact is, or that it is gone or unknown", () => {
    const ok = U.chipOf({ id: "ar-a", v: 2 }, entry({ name: "Ada", size: 2048 }));
    assert.equal(ok.state, "ok");
    assert.match(ok.meta, /markdown · v2 · Ada · 2.0 KiB/);
    assert.equal(U.chipOf({ id: "ar-a", v: 1 }, entry({ machine: "studio" })).line, "opens from studio");
    const link = U.chipOf({ id: "ar-a", v: 1 }, entry({ kind: "link", url: "https://example.com/x" }));
    assert.equal(link.line, "example.com");
    assert.doesNotMatch(link.meta, /v1/);
    assert.equal(U.chipOf({ id: "ar-a", v: 1 }, entry({ gone: "expired" })).line, "expired");
    assert.equal(U.chipOf({ id: "ar-a", v: 1 }, entry({ gone: "deleted" })).line, "deleted");
    assert.equal(U.chipOf({ id: "ar-z", v: 1 }, null).state, "missing");
  });
});

describe("changes between two versions", () => {
  test("lines added and removed", () => {
    const ops = U.lineDiff("a\nb\nc", "a\nc\nd");
    assert.deepEqual(ops.map((o) => `${o.t}:${o.s}`), ["same:a", "del:b", "same:c", "add:d"]);
  });
  test("no change is nothing to fold", () => {
    assert.deepEqual(U.foldChanges(U.lineDiff("a\nb", "a\nb")), []);
  });
  test("long unchanged stretches fold into a skip", () => {
    const a = Array.from({ length: 20 }, (_, i) => `l${i}`).join("\n");
    const b = `${a}\nnew`;
    const rows = U.foldChanges(U.lineDiff(a, b), 2);
    assert.equal(rows[0].t, "skip");
    assert.equal(rows[0].n, 18);
    assert.equal(rows.at(-1).t, "add");
  });
  test("texts over the limit are a whole replacement, not worked out", () => {
    const big = Array.from({ length: 5 }, (_, i) => `x${i}`).join("\n");
    const ops = U.lineDiff(big, `${big}\ny`, 3);
    assert.equal(ops.filter((o) => o.t === "same").length, 0);
  });
});

describe("a patch", () => {
  const patch = "diff --git a/api.js b/api.js\n--- a/api.js\n+++ b/api.js\n@@ -1,3 +1,4 @@\n const a = 1;\n-const b = 2;\n+const b = 3;\n+const c = 4;\n";
  test("rows by kind", () => {
    const rows = U.patchRows(patch);
    assert.deepEqual(rows.map((r) => r.t), ["file", "meta", "meta", "hunk", "ctx", "del", "add", "add"]);
    assert.equal(rows[0].s, "api.js");
  });
  test("files with their counts", () => {
    assert.deepEqual(U.patchFiles(patch), [{ name: "api.js", add: 2, del: 1 }]);
    const plain = "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n";
    assert.deepEqual(U.patchFiles(plain), [{ name: "x", add: 1, del: 1 }]);
  });
});

describe("long text in windows", () => {
  test("a window of lines and what is left", () => {
    const text = Array.from({ length: 700 }, (_, i) => `l${i}`).join("\n");
    const w = U.codeWindow(text, 1);
    assert.equal(w.lines.length, U.LINES_PAGE);
    assert.equal(w.total, 700);
    assert.equal(w.more, 400);
    assert.equal(U.codeWindow(text, 3).more, 0);
    assert.equal(U.codeWindow("", 1).lines.length, 1);
  });
});

describe("where a file is and what runs on it", () => {
  test("the recorded absolute path wins, else the app home's store", () => {
    assert.equal(U.storedPath({ abs: "/x/y.png", file: "ar/v1/y.png" }, "/Users/you"), "/x/y.png");
    assert.equal(U.storedPath({ file: "ar/v1/y.png" }, "/Users/you/"), "/Users/you/data/office-artifacts/ar/v1/y.png");
    assert.equal(U.storedPath({}, "/Users/you"), null);
    assert.equal(U.storedPath({ file: "a" }, null), null);
  });
  test("copy, open and reveal per platform", () => {
    assert.equal(U.copyFileCommand("/a b", "macos")[1][1], 'pbcopy < "$1"');
    assert.match(U.copyFileCommand("/a", "linux")[1][1], /xclip/);
    assert.match(U.copyFileCommand("/a", "windows")[1][1], /clip/);
    assert.match(U.copyTextCommand("hi", "macos")[1][1], /pbcopy/);
    assert.match(U.copyTextCommand("hi", "linux")[1][1], /wl-copy/);
    assert.equal(U.openFileCommand("/a", "macos")[0], "open");
    assert.equal(U.openFileCommand("/a", "linux")[0], "xdg-open");
    assert.deepEqual(U.revealCommand("/a/b.txt", "macos"), ["open", ["-R", "/a/b.txt"]]);
    assert.deepEqual(U.revealCommand("/a/b.txt", "linux"), ["xdg-open", ["/a"]]);
    assert.equal(U.revealCommand("/a/b.txt", "windows")[0], "explorer");
  });
  test("a download name that is not taken", () => {
    assert.equal(U.downloadName("a.txt", ["b.txt"]), "a.txt");
    assert.equal(U.downloadName("a.txt", ["a.txt"]), "a (2).txt");
    assert.equal(U.downloadName("a.txt", ["a.txt", "a (2).txt"]), "a (3).txt");
    assert.equal(U.downloadName("README", ["README"]), "README (2)");
  });
});

describe("the badge", () => {
  test("counts what changed since the view was last open, nothing before there is a record", () => {
    const list = [entry({ updated: 100 }), entry({ id: "ar-b", updated: 300 }), entry({ id: "ar-c", updated: 400, gone: "deleted" })];
    assert.equal(U.badgeCount(list, null), 0);
    assert.equal(U.badgeCount(list, { at: 200 }), 1);
    assert.equal(U.badgeCount(list, U.seenNow(500)), 0);
    assert.equal(U.badgeCount(undefined, { at: 1 }), 0);
  });
});

describe("kind icons", () => {
  test("every kind has an icon file, and unknown kinds get the plain file icon", async () => {
    const { existsSync } = await import("node:fs");
    for (const kind of ["markdown", "text", "code", "diff", "image", "link", "file"]) {
      assert.ok(existsSync(U.iconOf(kind)), `${kind}: ${U.iconOf(kind)}`);
    }
    assert.equal(U.iconOf("nonsense"), U.FALLBACK_ICON);
    assert.ok(existsSync(U.FALLBACK_ICON));
  });
});

describe("the Artifacts window's size", async () => {
  const W = await import("../../../mods/office/src/winsize.js");
  test("limits and the default", () => {
    assert.deepEqual(W.clampArtifacts(undefined, undefined), W.ARTIFACTS_DEFAULT);
    assert.deepEqual(W.clampArtifacts(10, 10), W.ARTIFACTS_MIN);
    assert.deepEqual(W.clampArtifacts(99999, 99999), W.ARTIFACTS_MAX);
    assert.deepEqual(W.clampArtifacts(500.4, 600.6), { w: 500, h: 601 });
  });
  test("a resize from the left or top keeps the far corner and clamps like the other windows", () => {
    const s = { dir: "tl", x: 0, y: 0, w: 520, h: 640, ox: 100, oy: 100 };
    const r = W.sizedFrom(s, -80, -60, W.clampArtifacts);
    assert.deepEqual(r, { w: 600, h: 700, x: 20, y: 40 });
    const small = W.sizedFrom({ ...s, dir: "br" }, -1000, -1000, W.clampArtifacts);
    assert.deepEqual([small.w, small.h], [W.ARTIFACTS_MIN.w, W.ARTIFACTS_MIN.h]);
  });
});

describe("being asked to open an artifact", () => {
  const want = (id, v = null, stamp = "s1") => ({ id, v, machine: null, stamp });
  test("open it unless this view already shows it (or that version), or its last try failed", () => {
    assert.equal(U.askedOpen(null, null), false);
    assert.equal(U.askedOpen({ stamp: "x" }, null), false);
    assert.equal(U.askedOpen(want("ar-a"), null), true);
    assert.equal(U.askedOpen(want("ar-a"), { id: "ar-b", v: 1, state: "ok" }), true);
    assert.equal(U.askedOpen(want("ar-a"), { id: "ar-a", v: 2, state: "loading" }), false);
    assert.equal(U.askedOpen(want("ar-a", 1), { id: "ar-a", v: 2, state: "ok" }), true);
    assert.equal(U.askedOpen(want("ar-a", 2), { id: "ar-a", v: 2, state: "ok" }), false);
    assert.equal(U.askedOpen(want("ar-a"), { id: "ar-a", v: 2, state: "failed" }), true);
  });

  test("two live views, one asked by a click, settle after one open each and stop asking", () => {
    // The shared request and two views, as main.js runs them every 250 ms.
    let shared = null;
    let published = 0;
    const view = (name) => ({ name, asked: null, open: null, opens: 0 });
    const a = view("tab");
    const b = view("window");
    const click = (v, id) => {
      v.opens += 1;
      v.open = { id, v: 1, state: "loading" };
      v.asked = `own-${published += 1}`;
      shared = want(id, null, v.asked);
    };
    const tick = (v) => {
      if (shared && shared.stamp !== v.asked) {
        v.asked = shared.stamp;
        if (U.askedOpen(shared, v.open)) {
          v.opens += 1;
          v.open = { id: shared.id, v: 1, state: "loading" }; // asked: it does not publish again
        }
      }
    };
    click(a, "ar-a");
    for (let i = 0; i < 20; i += 1) {
      tick(a);
      tick(b);
    }
    assert.equal(published, 1, "nobody handed the request back");
    assert.deepEqual([a.opens, b.opens], [1, 1]);
    // a different artifact asked from the window: the tab follows once
    click(b, "ar-b");
    for (let i = 0; i < 20; i += 1) {
      tick(a);
      tick(b);
    }
    assert.equal(published, 2);
    assert.deepEqual([a.open.id, b.open.id], ["ar-b", "ar-b"]);
    assert.deepEqual([a.opens, b.opens], [2, 2]);
  });
});

describe("markdown with tables", () => {
  test("a table is taken out for the office to draw; the rest stays markdown", () => {
    const text = "# Limits\n\n| plan | limit |\n|---|:-:|\n| free | **60** |\n| `pro` | 100 |\n\nAfter the table.\n";
    const seg = U.splitTables(text);
    assert.deepEqual(seg.map((s) => s.t), ["md", "table", "md"]);
    assert.equal(seg[0].text.trim(), "# Limits");
    assert.deepEqual(seg[1], { t: "table", head: ["plan", "limit"], rows: [["free", "60"], ["pro", "100"]] });
    assert.equal(seg[2].text.trim(), "After the table.");
  });
  test("short rows are padded, long ones cut, and a pipe in a code fence is left alone", () => {
    const seg = U.splitTables("a | b | c\n--|--|--\n1 | 2\n1 | 2 | 3 | 4\n");
    assert.deepEqual(seg[0].rows, [["1", "2", ""], ["1", "2", "3"]]);
    const fenced = U.splitTables("```\n| a | b |\n|---|---|\n| 1 | 2 |\n```\n");
    assert.deepEqual(fenced.map((s) => s.t), ["md"]);
  });
  test("text with no table, an empty text, and a lone pipe line are one markdown piece or none", () => {
    assert.deepEqual(U.splitTables("just text").map((s) => s.t), ["md"]);
    assert.deepEqual(U.splitTables(""), []);
    assert.deepEqual(U.splitTables(null), []);
    assert.deepEqual(U.splitTables("a | b\nnot a rule\n").map((s) => s.t), ["md"]);
  });
});

describe("the Type, Desk and Space filters", () => {
  const E = [
    entry({ id: "ar-a", kind: "markdown", by: "t1", name: "Ada", root: "t1", space: "sp-h", updated: 3 }),
    entry({ id: "ar-b", kind: "image", by: "t2", name: "Kit", root: "t1", space: "sp-h", updated: 2 }),
    entry({ id: "ar-c", kind: "diff", by: "t5", name: "Bo", root: "t5", updated: 1 }),
    entry({ id: "ar-d", kind: "link", by: "t1", root: "t1", space: "sp-x", machine: "studio", updated: 4 }),
  ];
  const ctx = { spaceOf: (k) => (k === "t5" ? "sp-r" : null), spaceName: (id) => ({ "sp-h": "harbor", "sp-r": "reef" })[id] || null };

  test("kept per window, cleaned: the panel and the pop-out each their own; only a filter change is kept", () => {
    assert.equal(U.filtersKey(false), "office.artifactsFilters.panel");
    assert.equal(U.filtersKey(true), "office.artifactsFilters.window");
    assert.deepEqual(U.keptFilters({ type: "docs" }, { type: "docs", desk: null, author: null, space: "sp-h", pages: 3 }), { type: "docs", desk: null, author: null, space: "sp-h" });
    assert.equal(U.keptFilters({ pages: 2 }, {}), null);
    assert.equal(U.keptFilters(null, {}), null);
    assert.deepEqual(U.cleanFilters({ type: "nonsense", desk: 5, author: "x".repeat(200), space: "" }), { type: "all", desk: null, author: null, space: null });
    assert.deepEqual(U.cleanFilters(null), { type: "all", desk: null, author: null, space: null });
    assert.equal(U.filtersOn(U.NO_FILTERS), false);
    assert.equal(U.filtersOn({ ...U.NO_FILTERS, author: "t2" }), true);
  });

  test("an artifact from another machine is keyed as this floor names it", () => {
    assert.deepEqual([U.deskKeyOf(E[3]), U.authorKeyOf(E[3]), U.spaceIdOf(E[3])], ["studio/t1", "studio/t1", "studio/sp-x"]);
    assert.equal(U.spaceIdOf(E[2], ctx), "sp-r", "no space recorded: where its desk is now");
    assert.equal(U.spaceIdOf(E[2], {}), U.NO_SPACE);
    assert.equal(U.deskKeyOf(entry({ by: "t9", root: null })), "t9", "no desk recorded: its own");
  });

  test("the labels say what is picked", () => {
    const ch = U.filterChoices(E, {}, ctx);
    assert.equal(U.filterLabel("type", { type: "images" }, ch), "Type: Images");
    assert.equal(U.filterLabel("desk", { desk: "t1" }, ch), "Desk: Ada");
    assert.equal(U.filterLabel("desk", { author: "t2" }, ch), "Desk: Ada › Kit");
    assert.equal(U.filterLabel("desk", { author: "t99" }, ch), "Desk: a closed helper", "never an address");
    assert.equal(U.filterLabel("space", { space: "sp-r" }, ch), "Space: reef");
    assert.equal(U.filterLabel("space", {}, ch), "Space: All");
    assert.equal(U.filterLabel("type", { type: "all" }, ch), "Type: All");
  });

  test("a set key shows only its value, cut short, and the whole label as its tip, so the bar stays one row", () => {
    const ch = U.filterChoices(E, {}, ctx);
    assert.deepEqual(U.filterKey("type", { type: "all" }, ch), { label: "Type: All", tip: "Show artifacts by type" });
    assert.deepEqual(U.filterKey("desk", {}, ch), { label: "Desk: All", tip: "Show artifacts by desk" });
    assert.deepEqual(U.filterKey("space", {}, ch), { label: "Space: All", tip: "Show artifacts by space" });
    assert.deepEqual(U.filterKey("type", { type: "images" }, ch), { label: "Images", tip: "Type: Images" });
    assert.deepEqual(U.FILTERS.map((f) => f.label), ["All", "Docs", "Code", "Images", "Diffs", "Links", "Other"]);
    assert.deepEqual(U.filterOf("files"), { id: "files", label: "Other", kinds: ["file"] }, "the file kind reads Other; the id a kept filter uses is unchanged");
    assert.deepEqual(U.filterKey("desk", { author: "t2" }, ch), { label: "Kit", tip: "Desk: Ada › Kit" }, "a helper without its desk");
    assert.deepEqual(U.filterKey("space", { space: "sp-r" }, ch), { label: "reef", tip: "Space: reef" });
    const long = U.filterKey("desk", { desk: "a-very-long-desk-name" }, ch);
    assert.equal(long.tip, "Desk: a closed desk", "an unknown desk is not shown by its address");
    assert.ok(long.label.length <= U.KEY_CHARS, long.label);
    const longName = U.filterChoices([entry({ id: "ar-l", by: "t8", name: "A very long desk name indeed", root: "t8" })], { desk: "t8" }, {});
    const longKey = U.filterKey("desk", { desk: "t8" }, longName);
    assert.ok(longKey.label.length <= U.KEY_CHARS && longKey.label.startsWith("A very"), longKey.label);
    assert.equal(longKey.tip, "Desk: A very long desk name indeed");
  });

  test("a picked choice with nothing under the others stays listed with 0; names come from the floor when it has one", () => {
    const ch = U.filterChoices(E, { type: "images", desk: "t5", space: "sp-x" }, { ...ctx, deskName: (k) => (k === "t5" ? "Bo at the floor" : null) });
    assert.ok(ch.type.some((t) => t.id === "images" && t.count === 0));
    assert.ok(ch.desk.some((d) => d.key === "t5" && d.count === 0 && d.name === "Bo at the floor"));
    assert.ok(ch.space.some((s) => s.id === "sp-x" && s.count === 0));
    const helper = U.filterChoices(E, { author: "t77" }, ctx);
    assert.ok(helper.desk.some((d) => d.helpers.some((h) => h.key === "t77" && h.count === 0)));
    // A helper with artifacts, none under the other two: still its own name, under its desk's.
    const kit = U.filterChoices(E, { type: "diffs", author: "t2" }, ctx);
    assert.ok(kit.desk.some((d) => d.name === "Ada" && d.helpers.some((h) => h.key === "t2" && h.name === "Kit" && h.count === 0)));
    assert.deepEqual(U.filterKey("desk", { type: "diffs", author: "t2" }, kit), { label: "Kit", tip: "Desk: Ada › Kit" });
    const bo = U.filterChoices(E, { type: "images", desk: "t5" }, ctx);
    assert.ok(bo.desk.some((d) => d.key === "t5" && d.name === "Bo" && d.count === 0), "a desk by its saved name");
    assert.deepEqual(U.listRows(E, { type: "docs", space: "sp-h" }, ctx).map((e) => e.id), ["ar-a"]);
    assert.deepEqual(U.listRows(E, { kind: "diffs" }, ctx).map((e) => e.id), ["ar-c"], "the old name, kind, still works");
  });
});

describe("names in the Desk and Space menus", () => {
  // Desks that are gone (t53, t7w), one on another machine, and spaces on two dev servers.
  const E = [
    entry({ id: "ar-1", by: "t53", root: "t53", name: "Moss", space: "sp-h", updated: 6 }),
    entry({ id: "ar-2", by: "t7w", root: "t7w", updated: 5, space: "sp-h" }),
    entry({ id: "ar-3", by: "t7x", name: "Kit", root: "t7w", updated: 4, space: "sp-h" }),
    entry({ id: "ar-4", by: "t1", root: "t1", name: "Ada", machine: "studio", space: "w9", updated: 3 }),
    entry({ id: "ar-5", by: "t2", root: "t2", machine: "attic", space: "w1", updated: 2 }),
    entry({ id: "ar-6", by: "t3", root: "t3", name: "Bo", machine: "attic", updated: 1 }),
  ];
  const ctx = {
    spaceOf: (k) => (k === "attic/t3" ? "attic/w1" : null),
    spaceName: (id) => ({ "sp-h": "harbor", "studio/w9": "harbor", "attic/w1": "reef" })[id] || null,
    threadName: (k) => ({ t7w: "Rue" })[k] || null,
  };
  const names = (list) => list.map((x) => x.name);

  test("a gone desk is named by what was saved on its artifacts, then by a thread, then \"a closed desk\"; never its address", () => {
    const ch = U.filterChoices(E, {}, ctx);
    assert.deepEqual(ch.desk.map((d) => [d.key, d.name]).sort(), [["attic/t2", "a closed desk"], ["attic/t3", "Bo"], ["studio/t1", "Ada"], ["t53", "Moss"], ["t7w", "Rue"]]);
    const rue = ch.desk.find((d) => d.key === "t7w");
    assert.deepEqual(names(rue.helpers), ["Kit"]);
    for (const d of ch.desk) {
      assert.ok(!/^(\w+\/)?t\w+$/.test(d.name), `${d.name} is not an address`);
      for (const h of d.helpers) assert.ok(!/^(\w+\/)?t\w+$/.test(h.name), `${h.name} is not an address`);
    }
  });

  test("a helper nobody named is \"a closed helper\"; the key and tooltip never show an address", () => {
    const only = [entry({ id: "ar-h", by: "t9", root: "t8", updated: 1 })];
    const ch = U.filterChoices(only, { author: "t9" }, {});
    assert.equal(ch.desk[0].name, "a closed desk");
    assert.equal(ch.desk[0].helpers[0].name, "a closed helper");
    assert.equal(U.filterKey("desk", { author: "t9" }, ch).tip, "Desk: a closed desk › a closed helper");
    assert.equal(U.filterKey("desk", { desk: "t53" }, U.filterChoices([], {}, {})).tip, "Desk: a closed desk");
    assert.equal(U.filterKey("space", { space: "gone/w3" }, U.filterChoices([], {}, {})).tip, "Space: a closed space");
  });

  test("every space with artifacts is listed, the remote ones too, counted and named as the floor names them", () => {
    const ch = U.filterChoices(E, {}, ctx);
    const by = Object.fromEntries(ch.space.map((x) => [x.id, x]));
    assert.deepEqual(Object.keys(by).sort(), ["attic/w1", "sp-h", "studio/w9"]);
    assert.equal(by["attic/w1"].count, 2, "both of the attic's artifacts: one recorded, one placed by where its desk is");
    assert.equal(by["studio/w9"].count, 1);
    assert.equal(by["sp-h"].count, 3);
    assert.equal(U.filterChoices([entry({ id: "ar-n", by: "t4", root: "t4", updated: 1 })], {}, {}).space[0].name, "No space", "still named when there is no space at all");
    assert.equal(by["attic/w1"].name, "reef");
  });

  test("two spaces with one name: the remote one says which machine", () => {
    const ch = U.filterChoices(E, {}, ctx);
    const harbors = ch.space.filter((x) => x.name.startsWith("harbor")).map((x) => x.name).sort();
    assert.deepEqual(harbors, ["harbor", "harbor · studio"]);
    assert.equal(U.filterLabel("space", { space: "studio/w9" }, ch), "Space: harbor · studio");
  });

  test("a remote space the floor does not know is \"a closed space\", not its id", () => {
    const ch = U.filterChoices(E, {}, { ...ctx, spaceName: (id) => (id === "sp-h" ? "harbor" : null) });
    const remote = ch.space.filter((x) => x.id.includes("/")).map((x) => x.name);
    assert.ok(remote.every((n) => n.startsWith("a closed space")) && !remote.some((n) => n.includes("w1") || n.includes("w9")));
    assert.ok(remote.some((n) => n.endsWith("· attic")) && remote.some((n) => n.endsWith("· studio")), "two unknown spaces share a name, so the machine tells them apart");
  });

  test("desks nobody can name are one row, last; picking it shows them all; one alone is \"a closed desk\"", () => {
    const two = [
      entry({ id: "ar-x1", by: "t3", root: "t3", updated: 3 }),
      entry({ id: "ar-x2", by: "t4", root: "t4", updated: 2 }),
      entry({ id: "ar-x3", by: "t1", root: "t1", name: "Ada", updated: 1 }),
    ];
    const ch = U.filterChoices(two, {}, {});
    assert.deepEqual(ch.desk.map((d) => [d.name, d.count]), [["Ada", 1], ["closed desks", 2]]);
    const key = ch.desk[1].key;
    assert.deepEqual(U.listRows(two, { desk: key }, {}).map((e) => e.id), ["ar-x1", "ar-x2"]);
    assert.equal(U.filterLabel("desk", { desk: key }, ch), "Desk: closed desks");
    assert.equal(U.cleanFilters({ desk: key }).desk, key, "the key survives being kept");
    const one = U.filterChoices(two.slice(1), {}, {});
    assert.deepEqual(one.desk.map((d) => d.name), ["Ada", "a closed desk"]);
  });

  test("closed spaces come last in the Space menu", () => {
    const list = [entry({ id: "ar-s1", by: "t1", root: "t1", space: "sp-z", updated: 2 }), entry({ id: "ar-s2", by: "t2", root: "t2", space: "sp-a", updated: 1 })];
    const ch = U.filterChoices(list, {}, { spaceName: (id) => (id === "sp-z" ? "zoo" : null) });
    assert.deepEqual(names(ch.space), ["zoo", "a closed space"]);
  });
});

