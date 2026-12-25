// What the Threads view draws of a long thread: the window sized by what it
// draws (working.js sizedChunk, capWindow) and long messages folded by lines
// and characters (text.js foldLines). Pure; made-up text.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { sizedChunk, capWindow, drawCost, DRAW_BUDGET, DRAW_MAX, BUBBLE_COST, MESSAGE_WINDOW } from "../../../mods/office/src/working.js";
import { foldLines, CHARS_SHOWN } from "../../../mods/office/src/text.js";

const msgs = (n, size) => Array.from({ length: n }, (_, i) => ({ text: "x".repeat(size), at: i }));

describe("sizedChunk", () => {
  test("short notes: MESSAGE_WINDOW of them; long reports: as many as fit the budget", () => {
    assert.equal(sizedChunk(msgs(100, 50), 100, CHARS_SHOWN), MESSAGE_WINDOW);
    const each = Math.min(2000, CHARS_SHOWN) + BUBBLE_COST;
    assert.equal(sizedChunk(msgs(100, 2000), 100, CHARS_SHOWN), Math.floor(DRAW_BUDGET / each));
    assert.equal(drawCost({ text: "abc" }, CHARS_SHOWN), 3 + BUBBLE_COST);
    assert.equal(drawCost(null, CHARS_SHOWN), BUBBLE_COST);
  });

  test("at least one, even when one is over the budget; none when there is nothing", () => {
    assert.equal(sizedChunk(msgs(3, 50_000), 3, 100_000), 1);
    assert.equal(sizedChunk([], 0, CHARS_SHOWN), 0);
    assert.equal(sizedChunk(msgs(5, 10), 0, CHARS_SHOWN), 0, "nothing before the first");
    assert.equal(sizedChunk(null, 3, CHARS_SHOWN), 0);
  });

  test("back from `end`, or forward from it with ahead", () => {
    const list = [...msgs(10, 2000), ...msgs(10, 10)];
    assert.equal(sizedChunk(list, 20, CHARS_SHOWN), 20 - 10 + Math.floor((DRAW_BUDGET - 10 * (10 + BUBBLE_COST)) / (CHARS_SHOWN + BUBBLE_COST)));
    assert.equal(sizedChunk(list, 10, CHARS_SHOWN, DRAW_BUDGET, true), 10, "the ten short ones ahead");
    assert.equal(sizedChunk(list, 20, CHARS_SHOWN, DRAW_BUDGET, true), 0, "nothing ahead of the end");
  });
});

describe("capWindow", () => {
  const list = msgs(100, 2000);
  const each = CHARS_SHOWN + BUBBLE_COST;
  test("after Show older the start is kept and the newest end let go", () => {
    const w = capWindow(list, 10, 100, CHARS_SHOWN, "start");
    assert.equal(w.start, 10);
    assert.equal(w.end, 10 + Math.floor(DRAW_MAX / each));
  });
  test("after Show newer the end is kept and the oldest start let go", () => {
    const w = capWindow(list, 0, 90, CHARS_SHOWN, "end");
    assert.equal(w.end, 90);
    assert.equal(w.start, 90 - Math.floor(DRAW_MAX / each));
  });
  test("a window that fits is left; one message always stays", () => {
    assert.deepEqual(capWindow(list, 95, 100, CHARS_SHOWN, "start"), { start: 95, end: 100 });
    assert.deepEqual(capWindow(msgs(5, 90_000), 0, 5, 100_000, "start", 10), { start: 0, end: 1 });
    assert.deepEqual(capWindow(msgs(5, 90_000), 0, 5, 100_000, "end", 10), { start: 4, end: 5 });
  });
});

describe("foldLines", () => {
  const text = (body) => ({ kind: "text", body, links: false });
  test("a short message is shown whole", () => {
    const lines = [text("one\ntwo"), { kind: "gap" }, { kind: "item", marker: "•", body: "three", links: false }];
    assert.deepEqual(foldLines(lines, 24, 700), { shown: lines, lines: 4, chars: 12, cut: false });
  });

  test("cut by lines: the first maxLines", () => {
    const lines = [text(Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n"))];
    const f = foldLines(lines, 24, 10_000);
    assert.equal(f.cut, true);
    assert.equal(f.lines, 30);
    assert.equal(f.shown[0].body.split("\n").length, 24);
  });

  test("cut by characters: one long line ends at a word, with an ellipsis", () => {
    const long = "the harbor build is green and the docs are next ".repeat(50);
    const f = foldLines([text(long)], 24);
    assert.equal(f.cut, true);
    assert.ok(f.shown[0].body.length <= CHARS_SHOWN + 1);
    assert.ok(f.shown[0].body.endsWith("…"));
    assert.ok(!/\s…$/.test(f.shown[0].body), "no space before the ellipsis");
    const noSpace = foldLines([text("y".repeat(2000))], 24, 100);
    assert.equal(noSpace.shown[0].body, `${"y".repeat(100)}…`, "no word to end at: cut where the room ends");
  });

  test("items count as one line; gaps cost nothing; nothing after the room is used", () => {
    const lines = [{ kind: "item", marker: "1.", body: "z".repeat(50), links: false }, { kind: "gap" }, text("a".repeat(50)), text("b".repeat(50))];
    const f = foldLines(lines, 24, 80);
    assert.equal(f.cut, true);
    assert.deepEqual(f.shown.map((l) => l.kind), ["item", "gap", "text"]);
    assert.equal(f.shown[2].body.endsWith("…"), true);
    assert.deepEqual(foldLines(null, 24, 80), { shown: [], lines: 0, chars: 0, cut: false });
    assert.equal(foldLines([text("one"), text("two")], 1, 1000).shown.length, 1, "no lines left: stop");
  });
});
