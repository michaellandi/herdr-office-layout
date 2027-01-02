// The docked Threads column (draw.js drawThreadsDocked), drawn against the
// host stand-in: one header row (back, the title, a state dot, ⋯ and close),
// a meta line of people and age with no thread id, the ⋯ menu's rows, and
// flat messages (no bubble, avatar or kind tag). In Dark and in Cyberpunk's
// neon frame. Every name is invented.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: {
  spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
} });
const D = await import("../../../mods/office/src/draw.js");
const TH = await import("../../../mods/office/src/theme.js");
const { default: Office } = await import("../../../mods/office/main.js");

const HOUR = 3600000;
const now = Date.now();
const thread = (over = {}) => ({
  id: "th-dock01", topic: "Document the rate limits page", from: "t1", members: ["t1", "t5"], created: now - 47 * HOUR,
  names: { t1: { name: "lead" }, t5: { name: "Bo" } },
  messages: [
    { from: "t1", kind: "note", text: "The rate limits are merged.", at: now - 46 * HOUR, name: "lead" },
    { from: "t1", kind: "ask", text: "Can you write the page?", at: now - 14 * HOUR, name: "lead" },
    { from: "t5", kind: "answer", text: "On it.", at: now - 13 * HOUR, name: "Bo" },
  ],
  ...over,
});

function dockView(t) {
  const view = Object.create(Office.prototype);
  Object.assign(view, {
    role: "threads", pending: [], mention: null, deleteArmed: null, dockMenu: null, renaming: null,
    withPending: (x) => x, currentThread: () => t, followNewest() {}, workingNow: () => [],
    messageWindow: (x) => ({ start: 0, end: x.messages.length, hidden: 0, newer: 0 }),
    popOutThreads() { this.popped = (this.popped || 0) + 1; },
    startRename(x) { this.renamed = x.id; },
    markThreadDone() { this.marked = (this.marked || 0) + 1; },
  });
  return view;
}

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
const texts = (root) => walk(root).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const tipOf = (n) => n.calls.find((c) => c.m === "tooltip")?.a[0];
const click = (root, id) => {
  const n = byId(root, id);
  assert.ok(n, `${id} is drawn`);
  const h = n.calls.find((c) => c.m === "on_click");
  assert.ok(h, `${id} takes clicks`);
  h.a[h.a.length - 1]({ click_count: 1 }, { notify() {}, stop_propagation() {} });
};

function useTheme(id) {
  if (id === "dark") { TH.registerThemes([]); TH.applyTheme("dark"); return; }
  const raw = JSON.parse(readFileSync(new URL(`../../../mods/office/themes/${id}/theme.json`, import.meta.url), "utf8"));
  TH.registerThemes([TH.cleanTheme(raw, id, `mods/office/themes/${id}`)]);
  TH.applyTheme(id);
}

for (const theme of ["dark", "cyberpunk"]) {
  describe(`the docked thread, ${theme}`, () => {
    beforeEach(() => useTheme(theme));

    test("one header row: back, the title, a state dot, ⋯ and close; no pencil, no OPEN, no pop-out or trash in it", () => {
      const root = D.drawThreadsDocked(dockView(thread()));
      const titleId = theme === "dark" ? "thread-title" : "office-threads-docked-title";
      for (const id of ["threads-back", titleId, "thread-state", "thread-more", "threads-dock-close"]) assert.ok(byId(root, id), id);
      for (const id of ["thread-rename", "threads-popout", "thread-delete", "thread-menu"]) assert.equal(byId(root, id), undefined, `${id} is not in the header`);
      assert.ok(!texts(root).some((s) => /\bOPEN\b/.test(s)), "the state is a dot");
      assert.equal(tipOf(byId(root, "thread-state")), "Open");
      if (theme === "dark") {
        assert.match(tipOf(byId(root, "thread-title")), /^Document the rate limits page · double-click to rename$/);
      } else {
        // A framed look: the thread's title is the frame's title, one bar; "Threads" is gone.
        // The whole title, cut only by the room it has: it shrinks and ends in "…" (truncate), not at a fixed length.
        assert.ok(texts(root).some((s) => s === "// DOCUMENT THE RATE LIMITS PAGE"), texts(root).slice(0, 6).join(" | "));
        const bar = walk({ __node: byId(root, "office-threads-docked-title") }).filter((n) => n.children.includes("// DOCUMENT THE RATE LIMITS PAGE"));
        assert.ok(bar.length && bar.every((n) => n.calls.some((c) => c.m === "truncate")) && bar.some((n) => n.calls.some((c) => c.m === "min_w" && c.a[0] === 0)), "it gives way with an ellipsis");
        assert.ok(!texts(root).some((s) => /THREADS/.test(s)));
        assert.equal(tipOf(byId(root, "office-threads-docked-title")), "Document the rate limits page · Rename is in ⋯");
        assert.equal(byId(root, "thread-title"), undefined, "no second title row");
      }
    });

    test("the meta line: the people and the age, no thread id (it is in the tooltip)", () => {
      const root = D.drawThreadsDocked(dockView(thread()));
      const meta = byId(root, "thread-meta");
      const line = texts({ __node: meta }).join("");
      assert.ok(/· 47h$/.test(line) && !line.includes("th-dock01") && !line.includes("started"), line);
      assert.ok(tipOf(meta).includes("th-dock01"));
    });

    test("⋯ opens the menu under the header: Rename, Pop out, Mark done, Delete pressed twice", () => {
      const view = dockView(thread());
      click(D.drawThreadsDocked(view), "thread-more");
      assert.equal(view.dockMenu, "th-dock01");
      let root = D.drawThreadsDocked(view);
      for (const id of ["thread-menu-rename", "thread-menu-popout", "thread-menu-done", "thread-delete"]) assert.ok(byId(root, id), id);
      // A dropdown over the messages: an absolute layer, compact rows, Delete last.
      const layer = byId(root, "thread-menu-layer");
      assert.ok(layer.calls.some((c) => c.m === "absolute"));
      const rows = walk({ __node: byId(root, "thread-menu") }).map(idOf).filter((x) => x && x !== "thread-menu");
      assert.deepEqual(rows, ["thread-menu-rename", "thread-menu-popout", "thread-menu-done", "thread-delete"]);
      assert.ok(["thread-menu-rename", "thread-delete"].every((id) => byId(root, id).calls.some((c) => c.m === "h" && c.a[0] === 26)));
      // A press anywhere else (on the layer) closes it.
      click(root, "thread-menu-layer");
      assert.equal(view.dockMenu, null);
      view.toggleDockMenu("th-dock01", null);
      root = D.drawThreadsDocked(view);
      click(root, "thread-menu-popout");
      assert.deepEqual([view.popped, view.dockMenu], [1, null], "a row runs and closes the menu");
      view.toggleDockMenu("th-dock01", null);
      click(D.drawThreadsDocked(view), "thread-menu-rename");
      assert.equal(view.renamed, "th-dock01");
      view.toggleDockMenu("th-dock01", null);
      click(D.drawThreadsDocked(view), "thread-menu-done");
      assert.equal(view.marked, 1);
      // Delete: the first press arms it and keeps the menu, naming the thread.
      view.toggleDockMenu("th-dock01", null);
      view.deleteThread = Office.prototype.deleteThread;
      view.threadAction = async () => {};
      click(D.drawThreadsDocked(view), "thread-delete");
      assert.equal(view.deleteArmed, "th-dock01");
      root = D.drawThreadsDocked(view);
      assert.ok(texts(byId(root, "thread-delete") ? { __node: byId(root, "thread-delete") } : root).some((s) => /^Delete "Document the rate/.test(s) && /Press again$/.test(s)));
      // Closing the menu disarms it.
      view.toggleDockMenu(null, null);
      assert.equal(view.deleteArmed, null);
    });

    test("a closed thread's menu has no Mark done", () => {
      const t = thread();
      t.messages = [...t.messages, { from: "t5", kind: "result", state: "done", text: "Done", at: now - HOUR, name: "Bo" }];
      const view = dockView(t);
      view.toggleDockMenu(t.id, null);
      const root = D.drawThreadsDocked(view);
      assert.equal(byId(root, "thread-menu-done"), undefined);
      assert.equal(tipOf(byId(root, "thread-state")), "Done");
    });

    test("the messages are main's: the docked list draws the same rows as the Threads window", () => {
      const root = D.drawThreadsDocked(dockView(thread()));
      const rows = [0, 1, 2].map((i) => byId(root, `msg-${i}`));
      assert.ok(rows.every(Boolean));
      const t = texts(root);
      const list = byId(root, "thread-messages");
      assert.ok(["pt", 12, "px", 7, "gap", 10].every((x, k, all) => k % 2 || list.calls.some((c) => c.m === x && c.a[0] === all[k + 1])), "main's padding and gap");
      if (theme === "dark") {
        // Bubbles with avatars and kind tags, as main draws them.
        assert.ok(t.includes("NOTE") && t.includes("ASK") && t.includes("ANSWER"), t.join(" | "));
        assert.ok(rows.every((r) => walk({ __node: r }).some((n) => n.calls.some((c) => c.m === "rounded" && c.a[0] === 10) && n.calls.some((c) => c.m === "border"))), "each in its bubble");
      } else {
        // Cyberpunk's neon frame: a 1 px border in the speaker's colour, its glow and the cut corner.
        assert.ok(t.includes("[NOTE]") && t.includes("[ASK]") && t.includes("[ANSWER]"), t.join(" | "));
        for (const r of rows) {
          const box = walk({ __node: r }).find((n) => n.calls.some((c) => c.m === "border" && c.a[0] === 1) && n.calls.some((c) => c.m === "border_color"));
          assert.ok(box, `${idOf(r)} has its frame`);
          assert.ok(walk({ __node: r }).some((n) => n.kind === "svg" && String(n.args[0]).endsWith("corner-line.svg")), `${idOf(r)} has its cut corner`);
        }
        assert.ok(t.some((x) => /^\/\/ LEAD$/.test(x)), "the name after //, as main");
      }
    });
  });
}

test("the note under the reply box while sending is off, in the person's words", () => {
  useTheme("dark");
  const root = D.drawThreadsDocked(dockView(thread()));
  assert.ok(texts(root).includes("Saved. Agents are not typed to while sending is off."));
  assert.ok(!texts(root).some((s) => /prop/.test(s)));
});
