import { test } from "node:test";
import assert from "node:assert/strict";
import {
  THREADS_MIN, THREADS_MAX, THREADS_DEFAULT, clampThreads, GRAPH_MIN, GRAPH_MAX, GRAPH_DEFAULT, clampGraph, sizedFrom,
} from "../../../mods/office/src/winsize.js";

test("limits and defaults sit inside each other", () => {
  for (const [min, def, max] of [[THREADS_MIN, THREADS_DEFAULT, THREADS_MAX], [GRAPH_MIN, GRAPH_DEFAULT, GRAPH_MAX]]) {
    assert.ok(min.w < def.w && def.w < max.w);
    assert.ok(min.h < def.h && def.h < max.h);
  }
  assert.deepEqual(THREADS_MIN, { w: 560, h: 360 });
  assert.deepEqual(THREADS_MAX, { w: 1800, h: 1200 });
  assert.deepEqual(THREADS_DEFAULT, { w: 1000, h: 620 });
  assert.deepEqual(GRAPH_MIN, { w: 600, h: 400 });
  assert.deepEqual(GRAPH_MAX, { w: 2400, h: 1400 });
  assert.deepEqual(GRAPH_DEFAULT, { w: 1200, h: 760 });
});

for (const [name, clamp, min, max, def] of [["clampThreads", clampThreads, THREADS_MIN, THREADS_MAX, THREADS_DEFAULT], ["clampGraph", clampGraph, GRAPH_MIN, GRAPH_MAX, GRAPH_DEFAULT]]) {
  test(`${name}: inside is kept, outside is pulled to the limit, to whole pixels`, () => {
    assert.deepEqual(clamp(def.w, def.h), def);
    assert.deepEqual(clamp(min.w, min.h), min);
    assert.deepEqual(clamp(max.w, max.h), max);
    assert.deepEqual(clamp(min.w - 1, min.h - 1), min);
    assert.deepEqual(clamp(max.w + 1, max.h + 1), max);
    assert.deepEqual(clamp(-100, -100), min);
    assert.deepEqual(clamp(1e9, 1e9), max);
    assert.deepEqual(clamp(def.w + 0.4, def.h + 0.6), { w: def.w, h: def.h + 1 });
    assert.deepEqual(clamp(min.w, 1e9), { w: min.w, h: max.h }, "each side on its own");
  });

  test(`${name}: a missing or broken side is the default for that side`, () => {
    for (const bad of [NaN, undefined, null, "800", Infinity - Infinity]) assert.deepEqual(clamp(bad, bad), def, String(bad));
    assert.deepEqual(clamp(undefined, min.h), { w: def.w, h: min.h });
    assert.deepEqual(clamp(min.w, NaN), { w: min.w, h: def.h });
    assert.deepEqual(clamp(Infinity, -Infinity), def, "infinity is not a size either");
  });
}

test("sizedFrom: dragging the bottom-right corner grows the window and keeps the top-left", () => {
  const s = { dir: "br", w: 1000, h: 600, ox: 50, oy: 40 };
  assert.deepEqual(sizedFrom(s, 100, 50), { w: 1100, h: 650, x: 50, y: 40 });
  assert.deepEqual(sizedFrom(s, -100, -50), { w: 900, h: 550, x: 50, y: 40 });
});

test("sizedFrom: the default direction is bottom-right", () => {
  assert.deepEqual(sizedFrom({ w: 1000, h: 600, ox: 0, oy: 0 }, 10, 10), { w: 1010, h: 610, x: 0, y: 0 });
});

test("sizedFrom: left and top edges keep the opposite side where it was", () => {
  const s = { dir: "tl", w: 1000, h: 600, ox: 200, oy: 100 };
  const r = sizedFrom(s, -100, -50); // drag up-left: bigger
  assert.deepEqual(r, { w: 1100, h: 650, x: 100, y: 50 });
  assert.equal(r.x + r.w, s.ox + s.w, "right edge unchanged");
  assert.equal(r.y + r.h, s.oy + s.h, "bottom edge unchanged");
  const smaller = sizedFrom(s, 100, 50);
  assert.deepEqual(smaller, { w: 900, h: 550, x: 300, y: 150 });
});

test("sizedFrom: a single edge moves only its axis", () => {
  const s = { w: 1000, h: 600, ox: 10, oy: 20 };
  assert.deepEqual(sizedFrom({ ...s, dir: "r" }, 40, 99), { w: 1040, h: 600, x: 10, y: 20 });
  assert.deepEqual(sizedFrom({ ...s, dir: "b" }, 99, 40), { w: 1000, h: 640, x: 10, y: 20 });
  assert.deepEqual(sizedFrom({ ...s, dir: "l" }, -40, 99), { w: 1040, h: 600, x: -30, y: 20 });
  assert.deepEqual(sizedFrom({ ...s, dir: "t" }, 99, -40), { w: 1000, h: 640, x: 10, y: -20 });
  assert.deepEqual(sizedFrom({ ...s, dir: "tr" }, 40, -40), { w: 1040, h: 640, x: 10, y: -20 });
  assert.deepEqual(sizedFrom({ ...s, dir: "bl" }, -40, 40), { w: 1040, h: 640, x: -30, y: 20 });
});

test("sizedFrom: hitting the limit stops the window and keeps the opposite edge exactly where it was", () => {
  const s = { dir: "l", w: THREADS_MIN.w + 10, h: 600, ox: 500, oy: 0 };
  const r = sizedFrom(s, 500, 0); // drag the left edge far to the right
  assert.equal(r.w, THREADS_MIN.w);
  assert.equal(r.x + r.w, s.ox + s.w, "the right edge stayed put");
  const big = sizedFrom({ dir: "t", w: 1000, h: 1100, ox: 0, oy: 300 }, 0, -900);
  assert.equal(big.h, THREADS_MAX.h);
  assert.equal(big.y + big.h, 300 + 1100);
});

test("sizedFrom: a different clamp (the graph window)", () => {
  const r = sizedFrom({ dir: "br", w: 1200, h: 760, ox: 0, oy: 0 }, 5000, 5000, clampGraph);
  assert.deepEqual(r, { w: 2400, h: 1400, x: 0, y: 0 });
  assert.deepEqual(sizedFrom({ dir: "br", w: 1200, h: 760, ox: 0, oy: 0 }, -5000, -5000, clampGraph), { w: 600, h: 400, x: 0, y: 0 });
});

test("sizedFrom: a zero drag changes nothing", () => {
  for (const dir of ["t", "b", "l", "r", "tl", "tr", "bl", "br"]) {
    assert.deepEqual(sizedFrom({ dir, w: 800, h: 500, ox: 7, oy: 9 }, 0, 0), { w: 800, h: 500, x: 7, y: 9 }, dir);
  }
});
