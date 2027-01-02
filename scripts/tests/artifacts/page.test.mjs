// A web page among the artifacts (artifactui.js isPage, pagehtml.js, the page
// branch of artifactview.js): what counts as one, how it is cleaned before the
// text view draws it (no script ever runs, nothing is fetched), how a big page
// is drawn a piece at a time, how its copy opens in the browser, the note that
// wraps and the author of an artifact on another machine. The view is drawn in
// node against a stand-in for the app (hoststub.mjs). Every name is invented.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { registerHostStub, walk, has } from "./hoststub.mjs";

registerHostStub();
const U = await import("../../../mods/office/src/artifactui.js");
const P = await import("../../../mods/office/src/pagehtml.js");
const F = await import("../../../mods/office/src/artifactfetch.js");
const V = await import("../../../mods/office/src/artifactview.js");
const D = await import("../../../mods/office/src/draw.js");

const dashboard = `<!doctype html><html><head><title>Load dashboard</title><style>body{}</style><script>fetch("/x")</script></head><body onload="go()"><div id="app">${Array.from({ length: 6000 }, (_, i) => `<div class="card"><h3>Panel ${i}</h3><table><tr><td>load</td><td>${i}</td></tr></table></div>`).join("")}</div></body></html>`;

describe("what is a page", () => {
  test("a version named .html or .htm, with mime text/html, or code in HTML; an entry by its title", () => {
    const art = (kind, title = "Dashboard") => ({ id: "ar-pg1", kind, title });
    assert.equal(U.isPage(art("file"), { name: "dash.html" }), true, "stored as a file (a dashboard the owner opened)");
    assert.equal(U.isPage(art("code"), { name: "dash.HTM" }), true);
    assert.equal(U.isPage(art("text"), { name: "snap", mime: "text/html; charset=utf-8" }), true);
    assert.equal(U.isPage(art("code"), { name: "x", lang: "HTML" }), true);
    assert.equal(U.isPage(art("file", "report.html")), true, "an index entry has only its title");
    assert.equal(U.isPage({ kind: "code", title: "Dashboard", name_v: "dash.html" }), true, "the index keeps the newest file's name");
    for (const [kind, ver] of [["markdown", { name: "a.html" }], ["diff", { name: "a.html" }], ["image", { name: "a.html" }], ["link", null], ["code", { name: "a.js", lang: "js" }], ["file", { name: "a.zip" }]]) {
      assert.equal(U.isPage(art(kind), ver), false, `${kind} ${ver?.name}`);
    }
    assert.equal(U.isPage(null), false);
    assert.equal(U.viewKind(art("file", "a.html")), "page");
    assert.equal(U.viewKind(art("file", "a.zip")), "file");
    assert.equal(U.viewKind(null), undefined);
  });

  test("counted under Docs, with its own icon and word; the chip says page", () => {
    const rows = [{ id: "ar-p1", kind: "file", title: "dash.html", by: "t1", updated: 2, threads: [] }, { id: "ar-f1", kind: "file", title: "a.zip", by: "t1", updated: 1, threads: [] }];
    assert.deepEqual(U.listRows(rows, { kind: "docs" }).map((e) => e.id), ["ar-p1"]);
    assert.deepEqual(U.listRows(rows, { kind: "files" }).map((e) => e.id), ["ar-f1"]);
    assert.deepEqual(U.listRows(rows, { kind: "all" }).map((e) => e.id), ["ar-p1", "ar-f1"], "and under All");
    assert.match(U.iconOf("page"), /kind-page\.svg$/);
    assert.equal(U.KIND_WORD.page, "page");
    assert.equal(U.KIND_WORD.file, "other", "a file reads as other; its kind stays file");
    assert.equal(U.FILTERS.find((f) => f.id === "docs").kinds.includes("page"), true);
  });
});

describe("cleaning a page: nothing runs", () => {
  const clean = P.sanitizeHtml;
  test("scripts, styles, frames, objects and the head go with everything in them", () => {
    const out = clean("<html><head><title>T</title><style>p{}</style><script>alert(1)</script></head><body><p>a</p><script>x()</script><noscript>n</noscript><iframe src=x></iframe><object data=y></object><embed src=z><svg><script>1</script></svg><p>b</p></body></html>");
    assert.equal(out, "<p>a</p><p>b</p>");
  });
  test("event attributes, style and src are dropped; the rest stays", () => {
    const out = clean('<body onload="x()"><h1 onclick="bad()" class="t" style="color:red">Hi</h1><td colspan=2 ONMOUSEOVER=evil()>1</td><a href="https://example.com/x" onfocus="y()">ok</a></body>');
    assert.equal(out, '<h1 class="t">Hi</h1><td colspan="2">1</td><a href="https://example.com/x">ok</a>');
  });
  test("javascript:, data:, vbscript: and file: links are refused, however they are spelled", () => {
    for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "javascript&#58;alert(1)", "javascript&#x3A;x", "javascript&colon;x", "&#106;avascript:x", "java&Tab;script:x"]) {
      assert.equal(P.safeHref(bad), false, bad);
      assert.doesNotMatch(clean(`<a href="${bad}">x</a>`), /href/, bad);
    }
    for (const ok of ["https://example.com/a", "http://example.com", "mailto:ada@example.com", "#top", "page.html", "../up"]) assert.equal(P.safeHref(ok), true, ok);
    assert.equal(P.safeHref(""), false);
    assert.equal(P.safeHref(null), false);
  });
  test("a link with nowhere safe to go is just its text", () => {
    assert.equal(clean('<p><a href="javascript:x()">bad</a> and <a>none</a> and <a href="https://example.com">ok</a></p>'), '<p>bad and none and <a href="https://example.com">ok</a></p>');
  });
  test("a tag rebuilt when another is removed fails closed; an element never closed takes the rest", () => {
    assert.doesNotMatch(clean("<body><p>a</p><scr<script>ipt>alert(2)</scr</script>ipt><p>never</p></body>"), /script|alert/i);
    assert.equal(clean("<body><p>a</p><script>alert(1)<p>b</p></body>"), "<p>a</p>");
    assert.equal(clean("<body><p>a</p><style>p{}<p>b</p>"), "<p>a</p>");
  });
  test("pictures become their alt text; comments and the doctype go; a fragment works too", () => {
    assert.equal(clean('<!doctype html><!-- hi --><p>a</p><img src="http://x/y.png" alt="a chart"><img src=y>'), "<p>a</p><em>[a chart]</em>");
    assert.equal(clean("<p>just a fragment</p>"), "<p>just a fragment</p>");
    assert.equal(clean(""), "");
    assert.equal(clean(null), "");
    assert.equal(clean("1 < 2 and 3 > 2"), "1 < 2 and 3 > 2");
    assert.equal(P.htmlTitle("<head><title> A  dash\nboard </title></head>"), "A dash board");
    assert.equal(P.htmlTitle("<p>none</p>"), "");
  });
});

describe("a big page is drawn a part at a time", () => {
  test("the fixture is dashboard-sized (384 KiB and more); a part is a small, cleaned, closed window of it", () => {
    assert.ok(dashboard.length > 384 * 1024, String(dashboard.length));
    assert.doesNotMatch(P.sanitizeHtml(dashboard), /script|style|onload|fetch/i);
    const parts = P.partCount(dashboard);
    assert.equal(parts, Math.ceil(dashboard.length / P.RAW_PIECE));
    const first = P.pagePart(dashboard, 1);
    assert.equal(first.part, 1);
    assert.equal(first.parts, parts);
    assert.ok(first.html.length <= P.PAGE_PIECE + 200, "never more than a piece is drawn");
    assert.doesNotMatch(first.html, /<script|<style|fetch|Load dashboard/i, "no script text, no head");
    assert.ok(P.htmlSegments(first.html).length <= P.MAX_SEGMENTS);
  });

  test("every part together holds every card once the page is walked; no part starts inside a script", () => {
    const seen = new Set();
    for (let k = 1; k <= P.partCount(dashboard); k += 1) {
      const p = P.pagePart(dashboard, k);
      assert.doesNotMatch(p.html, /fetch\(|<\/?script/i, `part ${k}`);
      for (const m of p.html.matchAll(/Panel (\d+)/g)) seen.add(m[1]);
    }
    assert.ok(seen.size >= 5990, String(seen.size));
    // A window that would start inside a script moves past it.
    const tricky = `<body><p>a</p><script>${"x".repeat(P.RAW_PIECE)}</script><p>after</p></body>`;
    assert.doesNotMatch(P.pagePart(tricky, 2).html, /x{20}/);
    assert.equal(P.pagePart(tricky, 99).part, P.partCount(tricky), "past the end: the last part");
    assert.equal(P.pagePart("", 1).html, "");
  });

  test("capHtml closes what is open and never cuts inside a tag", () => {
    const html = `<p>${"x".repeat(40)}</p><a href="https://example.com/${"y".repeat(60)}">link</a><p>end</p>`;
    for (const limit of [10, 45, 60, 80, 100]) assert.doesNotMatch(P.capHtml(html, limit).html.replace(/<\/?[a-z][^>]*>/g, ""), /[<>]/, String(limit));
    assert.match(P.capHtml("<div><ul><li>one</li><li>two</li><li>three</li></ul></div>", 30).html, /<\/ul><\/div>$/);
    assert.deepEqual(P.capHtml("<p>a</p>", 100), { html: "<p>a</p>", more: 0 });
    assert.ok(P.PAGE_READ >= 1024 * 1024, "a page file is read well past the dashboard's size");
  });

  test("tables come apart, as text cells, with or without a header row", () => {
    const segs = P.htmlSegments("<p>a</p><table><tr><th>Queue</th><th>Load</th></tr><tr><td>build &amp; <b>test</b></td><td>37%</td></tr></table><table><tr><td>x</td><td>y</td><td>z</td></tr><tr><td>1</td></tr></table><p>b</p>");
    assert.deepEqual(segs.map((x) => x.t), ["html", "table", "table", "html"]);
    assert.deepEqual(segs[1].head, ["Queue", "Load"]);
    assert.deepEqual(segs[1].rows, [["build & test", "37%"]]);
    assert.equal(segs[2].head, null);
    assert.deepEqual(segs[2].rows, [["x", "y", "z"], ["1", "", ""]]);
    const many = P.htmlSegments(Array.from({ length: 200 }, () => "<p>x</p><table><tr><td>1</td></tr></table>").join(""));
    assert.equal(many.length, P.MAX_SEGMENTS);
    assert.ok(many.dropped > 0);
  });
});

describe("opening the copy in the browser", () => {
  test("a cached copy of a page from another machine opens from its own .html file", () => {
    const home = "/Users/you/.config/herdr-app";
    const cached = `${home}/${F.cachePaths("studio", "ar-pg1", 1, "snapshot.html").file}`;
    assert.equal(cached, `${home}/data/office-remote/studio/ar-pg1-v1/snapshot.html`);
    assert.deepEqual(U.pageFile(cached, "ar-pg1", 1, home), { path: cached, copy: null });
    assert.deepEqual(U.openFileCommand(cached, "macos"), ["open", [cached]]);
  });
  test("a copy without .html is copied under data/office-view/ with it, so the system picks the browser", () => {
    assert.deepEqual(U.pageFile("/Users/you/.config/herdr-app/data/office-remote/studio/ar-pg1-v2/snapshot", "ar-pg1", 2, "/Users/you/.config/herdr-app/"), { path: "/Users/you/.config/herdr-app/data/office-view/ar-pg1-v2.html", copy: "data/office-view/ar-pg1-v2.html" });
    assert.equal(U.pageFile(null, "ar-pg1", 1, "/h"), null);
    assert.deepEqual(U.openFileCommand("/home/you/x.html", "linux"), ["xdg-open", ["/home/you/x.html"]]);
  });
});

// A view in the state the viewer draws: one artifact open, loaded.
const viewOn = (doc, open) => ({ art: { filter: "all", pages: 1, open: { id: doc.id, v: 1, machine: null, state: "ok", pages: 1, path: "/h/x", ...open, doc } }, popped: false });
// The part as main.js preparePage leaves it, for a page whose text is `text`.
const prepared = (text, part = 1) => {
  const got = P.pagePart(text, part);
  return { text, part: got.part, partView: { ...got, text, segs: P.htmlSegments(got.html) } };
};
const pageDoc = { id: "ar-pg1", kind: "file", title: "Load dashboard", author: "t1", versions: [{ n: 1, name: "dash.html", size: dashboard.length, at: 1, by: "t1", note: "Open in a browser; refreshed every minute from the build server, with the load of every worker and the queue behind them" }] };

describe("the page view (drawn in node)", () => {
  test("the cleaned page goes to the text view, with Show more, Open in browser and View source; never the script", () => {
    const tree = walk(V.drawArtifacts(viewOn(pageDoc, prepared(dashboard))));
    const html = tree.find((n) => n.kind === "TextView.html");
    assert.ok(html, "drawn by TextView.html");
    assert.doesNotMatch(html.args[1], /<script|fetch|onload|<style/i);
    assert.ok(tree.filter((n) => n.kind === "TextView.html").every((n) => n.args[1].length <= P.PAGE_PIECE + 200), "one part");
    assert.ok(has(html, "on_link_click"), "links go through the office's opener");
    const ids = tree.flatMap((n) => n.calls.filter((c) => c.m === "id").map((c) => c.a[0]));
    for (const id of ["art-page-browser", "art-page-source", "art-page-next", "art-copy", "art-save", "art-reveal"]) assert.ok(ids.includes(id), id);
    assert.ok(!ids.includes("art-page-prev"), "no previous part on the first");
    assert.ok(ids.some((id) => String(id).startsWith("art-ptbl-")), "its tables drawn in the theme's colours");
    assert.ok(!ids.includes("art-open"), "Open in browser takes the place of Open");
    assert.ok(!tree.some((n) => n.children.some((c) => typeof c === "string" && /No preview/.test(c))), "not the empty file panel");
  });

  test("until its part is ready the page says so, and never cleans it in the render", () => {
    const tree = walk(V.drawArtifacts(viewOn(pageDoc, { text: dashboard })));
    assert.equal(tree.some((n) => n.kind === "TextView.html"), false);
    assert.ok(tree.some((n) => n.children.includes("Getting the page ready…")));
    const stale = walk(V.drawArtifacts(viewOn(pageDoc, { ...prepared(dashboard, 2), part: 3 })));
    assert.ok(stale.some((n) => n.children.includes("Getting the page ready…")), "another part asked for: not the old one");
  });

  test("on a later part, Previous and Next; on the last, only Previous", () => {
    const ids = (t) => walk(V.drawArtifacts(viewOn(pageDoc, t))).flatMap((n) => n.calls.filter((c) => c.m === "id").map((c) => c.a[0]));
    const mid = ids(prepared(dashboard, 2));
    assert.ok(mid.includes("art-page-prev") && mid.includes("art-page-next"));
    const last = ids(prepared(dashboard, P.partCount(dashboard)));
    assert.ok(last.includes("art-page-prev") && !last.includes("art-page-next"));
  });

  test("View source shows the page's text in the code view", () => {
    const tree = walk(V.drawArtifacts(viewOn(pageDoc, { text: "<p>hi</p>\n<p>there</p>", source: true })));
    assert.equal(tree.some((n) => n.kind === "TextView.html"), false);
    assert.ok(tree.some((n) => n.children.includes("<p>hi</p>")), "a code line");
  });

  test("the note wraps: it fills its row and may shrink, so long text breaks instead of running off", () => {
    const tree = walk(V.drawArtifacts(viewOn(pageDoc, prepared("<p>x</p>"))));
    const note = tree.find((n) => n.children.includes(pageDoc.versions[0].note));
    assert.ok(note, "the note is drawn");
    assert.ok(has(note, "flex_1") && has(note, "min_w", (a) => a[0] === 0), "flex_1 and min_w(0)");
    const row = tree.find((n) => n.children.some((c) => c && c.__node === note));
    assert.ok(has(row, "w_full"), "its row is as wide as the view");
  });
});

describe("the author of an artifact on another machine", () => {
  test("the name it was saved with, else that machine's floor name for the address, else the address", () => {
    globalThis.__shared["office.artifactNames"] = { studio: { t1: "Fen" } };
    assert.equal(D.artifactWho("t1", "Bo", "studio"), "Bo", "saved name first");
    assert.equal(D.artifactWho("t1", null, "studio"), "Fen", "studio's floor name");
    assert.equal(D.artifactWho("t2", null, "studio"), "t2", "nothing known: the address");
    assert.equal(D.artifactWho("t1", null, "loft"), "t1");
    globalThis.__shared["office.artifactNames"] = { studio: { t1: 7 } };
    assert.equal(D.artifactWho("t1", null, "studio"), "t1", "a name that is not text is not used");
    delete globalThis.__shared["office.artifactNames"];
    assert.equal(D.artifactWho(null, null, "studio"), "someone");
  });
});
