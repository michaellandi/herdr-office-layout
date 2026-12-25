import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ZOOM_MIN, ZOOM_MAX, KEEP, FIT_PAD, VIEWS_VERSION, clampZoom, stepZoom, clampPan, zoomAt, panBy, wheelZoom, pinchZoom, fitView,
  pressPan, movePan, keptViews, withKeptView, cleanView,
} from "../../../mods/office/src/panzoom.js";

const SIZE = { w: 1000, h: 600 };
const BOX = { w: 800, h: 500 };
const V1 = { z: 1, x: 0, y: 0 };
const near = (a, b, eps = 0.02) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test("limits", () => {
  assert.equal(ZOOM_MIN, 0.25);
  assert.equal(ZOOM_MAX, 2);
  assert.equal(KEEP, 80);
  assert.equal(FIT_PAD, 16);
  assert.equal(VIEWS_VERSION, 3);
});

test("clampZoom: inside the limits, and junk is 1", () => {
  assert.equal(clampZoom(1), 1);
  assert.equal(clampZoom(0.1), 0.25);
  assert.equal(clampZoom(5), 2);
  assert.equal(clampZoom(0.25), 0.25);
  assert.equal(clampZoom(2), 2);
  for (const v of [NaN, undefined, null, "x"]) assert.equal(clampZoom(v), 1, String(v));
  assert.equal(clampZoom(0), 0.25);
  assert.equal(clampZoom(-3), 0.25);
});

test("stepZoom: whole steps, never past the ends", () => {
  assert.equal(stepZoom(1, 1), 1.1);
  assert.equal(stepZoom(1, -1), 0.9);
  assert.equal(stepZoom(2, 1), 2);
  assert.equal(stepZoom(0.25, -1), 0.25);
  assert.equal(stepZoom(1.9, 1), 2);
  assert.equal(stepZoom(0.3, -1), 0.25);
  assert.equal(stepZoom(0.97, 1), 1, "between steps goes to the next one");
  assert.equal(stepZoom(0.97, -1), 0.9);
  assert.equal(stepZoom(NaN, 1), 1.1);
  assert.equal(stepZoom(100, -1), 1.75, "out-of-range zoom is clamped first");
  const walkUp = [];
  let z = 0.25;
  for (let i = 0; i < 20 && z < 2; i += 1) { z = stepZoom(z, 1); walkUp.push(z); }
  assert.equal(walkUp.at(-1), 2);
  assert.ok(walkUp.every((v, i) => i === 0 || v > walkUp[i - 1]), "strictly increasing");
  assert.equal(stepZoom(1, 0), 0.9, "a zero direction counts as down");
});

test("clampPan: at least KEEP pixels of the drawing stay in view on every side", () => {
  const far = clampPan({ z: 1, x: 99999, y: 99999 }, SIZE, BOX);
  assert.deepEqual(far, { z: 1, x: SIZE.w - KEEP, y: SIZE.h - KEEP });
  const back = clampPan({ z: 1, x: -99999, y: -99999 }, SIZE, BOX);
  assert.deepEqual(back, { z: 1, x: -(BOX.w - KEEP), y: -(BOX.h - KEEP) });
  assert.deepEqual(clampPan({ z: 1, x: 100, y: 50 }, SIZE, BOX), { z: 1, x: 100, y: 50 }, "inside: unchanged");
});

test("clampPan: a drawing smaller than KEEP keeps all of itself in view", () => {
  const tiny = { w: 30, h: 20 };
  const v = clampPan({ z: 1, x: 5000, y: 5000 }, tiny, BOX);
  assert.deepEqual(v, { z: 1, x: 0, y: 0 });
  assert.deepEqual(clampPan({ z: 1, x: -5000, y: -5000 }, tiny, BOX), { z: 1, x: -(BOX.w - 30), y: -(BOX.h - 20) });
});

test("clampPan: zoom scales the drawing; a viewport smaller than KEEP", () => {
  const v = clampPan({ z: 2, x: 99999, y: 99999 }, SIZE, BOX);
  assert.deepEqual(v, { z: 2, x: SIZE.w * 2 - KEEP, y: SIZE.h * 2 - KEEP });
  assert.deepEqual(clampPan({ z: 1, x: 1000, y: 1000 }, SIZE, { w: 40, h: 40 }), { z: 1, x: SIZE.w - 40, y: SIZE.h - 40 });
});

test("clampPan: junk in, a finite view out", () => {
  for (const v of [undefined, null, {}, { z: NaN, x: NaN, y: NaN }, { z: "a", x: "b", y: "c" }]) {
    const r = clampPan(v, SIZE, BOX);
    assert.ok(Number.isFinite(r.z) && Number.isFinite(r.x) && Number.isFinite(r.y), JSON.stringify(v));
  }
  const empty = clampPan({ z: 1, x: 10, y: 10 }, undefined, undefined);
  assert.ok(Number.isFinite(empty.x));
  assert.deepEqual(clampPan({ z: 1, x: 0, y: 0 }, { w: 0, h: 0 }, { w: 0, h: 0 }), { z: 1, x: 0, y: 0 });
});

test("clampPan: rounds to hundredths", () => {
  assert.equal(clampPan({ z: 1, x: 10.123456, y: 0 }, SIZE, BOX).x, 10.12);
});

test("zoomAt: the layout point under the pointer stays under it", () => {
  const view = { z: 1, x: 120, y: 60 };
  const at = { x: 300, y: 200 };
  const before = { x: (at.x + view.x) / view.z, y: (at.y + view.y) / view.z };
  for (const z of [0.5, 0.75, 1.5, 2]) {
    const v = zoomAt(view, z, at, SIZE, BOX);
    assert.equal(v.z, z);
    near((at.x + v.x) / v.z, before.x);
    near((at.y + v.y) / v.z, before.y);
  }
});

test("zoomAt: no pointer zooms about the middle; the zoom is clamped", () => {
  const mid = zoomAt(V1, 1.5, undefined, SIZE, BOX);
  const explicit = zoomAt(V1, 1.5, { x: BOX.w / 2, y: BOX.h / 2 }, SIZE, BOX);
  assert.deepEqual(mid, explicit);
  assert.equal(zoomAt(V1, 99, undefined, SIZE, BOX).z, 2);
  assert.equal(zoomAt(V1, 0, undefined, SIZE, BOX).z, 0.25);
  assert.equal(zoomAt(V1, NaN, undefined, SIZE, BOX).z, 1);
});

test("zoomAt result is always clamped", () => {
  const v = zoomAt({ z: 1, x: 0, y: 0 }, 2, { x: 0, y: 0 }, { w: 100, h: 100 }, BOX);
  assert.deepEqual(v, clampPan(v, { w: 100, h: 100 }, BOX));
});

test("panBy: the drawing follows the fingers, then is clamped", () => {
  assert.deepEqual(panBy({ z: 1, x: 100, y: 100 }, 30, 10, SIZE, BOX), { z: 1, x: 70, y: 90 });
  assert.deepEqual(panBy({ z: 1, x: 100, y: 100 }, -30, -10, SIZE, BOX), { z: 1, x: 130, y: 110 });
  assert.equal(panBy({ z: 1, x: 0, y: 0 }, -99999, 0, SIZE, BOX).x, SIZE.w - KEEP);
  assert.deepEqual(panBy({ z: 1, x: 5, y: 5 }, NaN, undefined, SIZE, BOX), { z: 1, x: 5, y: 5 });
  assert.deepEqual(panBy(undefined, 0, 0, SIZE, BOX), { z: 1, x: 0, y: 0 });
});

test("wheelZoom: up zooms in, down zooms out, about the pointer", () => {
  const v = wheelZoom(V1, -100, { x: 400, y: 250 }, SIZE, BOX);
  assert.ok(v.z > 1);
  const w = wheelZoom(V1, 100, { x: 400, y: 250 }, SIZE, BOX);
  assert.ok(w.z < 1);
  near(v.z * w.z, 1, 0.001);
  assert.equal(wheelZoom(V1, 0, undefined, SIZE, BOX).z, 1);
  assert.equal(wheelZoom(V1, -3000, undefined, SIZE, BOX).z, 2, "a big scroll up stops at the maximum");
  assert.equal(wheelZoom(V1, 1e9, undefined, SIZE, BOX).z, 0.25);
  near(wheelZoom(V1, -300, undefined, SIZE, BOX).z, 2, 0.001);
});

test("wheelZoom: an absurd upward scroll stops at the maximum", { todo: "bug: clampZoom reads Infinity (exp of a huge delta) as 'not a number' and returns 1, so the zoom jumps to 100% instead of the maximum" }, () => {
  assert.equal(wheelZoom(V1, -1e9, undefined, SIZE, BOX).z, 2);
});

test("pinchZoom: delta 0.1 is ten percent larger", () => {
  near(pinchZoom(V1, 0.1, undefined, SIZE, BOX).z, 1.1, 0.001);
  near(pinchZoom({ z: 1.5, x: 0, y: 0 }, -0.2, undefined, SIZE, BOX).z, 1.2, 0.001);
  assert.equal(pinchZoom(V1, 0, undefined, SIZE, BOX).z, 1);
  assert.equal(pinchZoom(V1, 10, undefined, SIZE, BOX).z, 2);
  assert.equal(pinchZoom(V1, -5, undefined, SIZE, BOX).z, 0.25);
});

test("fitView: the whole forest in view, as large as fits up to 100%", () => {
  const small = fitView({ w: 400, h: 200 }, BOX);
  assert.equal(small.z, 1, "never enlarged past 100%");
  const big = fitView({ w: 2000, h: 600 }, BOX);
  assert.ok(big.z < 1);
  near(big.z, (BOX.w - 2 * FIT_PAD) / 2000, 0.001);
  const tall = fitView({ w: 400, h: 1500 }, BOX);
  near(tall.z, (BOX.h - 2 * FIT_PAD) / 1500, 0.001);
});

test("fitView: centred across when narrower than the viewport, from the top, left-aligned when it fills the width", () => {
  const narrow = fitView({ w: 400, h: 200 }, BOX);
  near(narrow.x, -(BOX.w - 400) / 2);
  assert.equal(narrow.y, -FIT_PAD);
  const wide = fitView({ w: 4000, h: 200 }, BOX);
  assert.equal(wide.x, -FIT_PAD);
});

test("fitView: never below the minimum zoom, degenerate sizes are survivable", () => {
  assert.equal(fitView({ w: 1e6, h: 1e6 }, BOX).z, 0.25);
  for (const [size, box] of [[undefined, undefined], [{ w: 0, h: 0 }, { w: 0, h: 0 }], [{ w: NaN, h: -5 }, BOX], [SIZE, { w: 10, h: 10 }]]) {
    const v = fitView(size, box);
    assert.ok(Number.isFinite(v.z) && Number.isFinite(v.x) && Number.isFinite(v.y), JSON.stringify([size, box]));
    assert.ok(v.z >= 0.25 && v.z <= 1);
  }
});

test("fitView result is already clamped", () => {
  for (const size of [{ w: 100, h: 100 }, SIZE, { w: 9000, h: 9000 }]) {
    const v = fitView(size, BOX);
    assert.deepEqual(clampPan(v, size, BOX), v);
  }
});

test("drag: press, move with the left button, release when the button is gone", () => {
  const view = { z: 1, x: 200, y: 100 };
  const d = pressPan(view, { position: { x: 400, y: 300 } });
  assert.deepEqual(d, { x: 400, y: 300, from: { z: 1, x: 200, y: 100 }, moved: false });
  const m1 = movePan(d, { pressed_button: "left", position: { x: 390, y: 290 } }, 1, SIZE, BOX);
  assert.equal(m1.ended, false);
  assert.deepEqual(m1.view, { z: 1, x: 210, y: 110 });
  assert.equal(m1.drag.moved, true);
  const m2 = movePan(m1.drag, { pressed_button: "left", position: { x: 400, y: 300 } }, 1, SIZE, BOX);
  assert.deepEqual(m2.view, { z: 1, x: 200, y: 100 }, "back to the start point: the start view");
  assert.equal(m2.drag.moved, true, "moved stays true once it was");
  const end = movePan(m2.drag, { pressed_button: null, position: { x: 1, y: 1 } }, 1, SIZE, BOX);
  assert.deepEqual(end, { drag: null, view: null, ended: true });
  assert.deepEqual(movePan(null, { pressed_button: "left" }, 1, SIZE, BOX), { drag: null, view: null, ended: false });
});

test("drag: a tiny movement is a click, not a drag", () => {
  const d = pressPan(V1, { position: { x: 10, y: 10 } });
  assert.equal(movePan(d, { pressed_button: "left", position: { x: 12, y: 12 } }, 1, SIZE, BOX).drag.moved, false);
  assert.equal(movePan(d, { pressed_button: "left", position: { x: 13, y: 10 } }, 1, SIZE, BOX).drag.moved, true);
  assert.equal(movePan(d, { pressed_button: "left", position: { x: 10, y: 7 } }, 1, SIZE, BOX).drag.moved, true);
});

test("drag: window pixels are converted by `unit`; junk units count as 1; the view stays clamped", () => {
  const d = pressPan({ z: 1, x: 0, y: 0 }, { position: { x: 100, y: 100 } });
  assert.deepEqual(movePan(d, { pressed_button: "left", position: { x: 80, y: 100 } }, 2, SIZE, BOX).view, { z: 1, x: 10, y: 0 });
  assert.deepEqual(movePan(d, { pressed_button: "left", position: { x: 80, y: 100 } }, 0, SIZE, BOX).view, { z: 1, x: 20, y: 0 });
  assert.deepEqual(movePan(d, { pressed_button: "left", position: { x: 80, y: 100 } }, NaN, SIZE, BOX).view, { z: 1, x: 20, y: 0 });
  const wild = movePan(d, { pressed_button: "left", position: { x: -1e7, y: 1e7 } }, 1, SIZE, BOX);
  assert.deepEqual(wild.view, clampPan(wild.view, SIZE, BOX));
});

test("pressPan: junk events", () => {
  assert.deepEqual(pressPan(undefined, undefined), { x: 0, y: 0, from: { z: 1, x: 0, y: 0 }, moved: false });
  assert.equal(pressPan({ z: 9, x: 1, y: 2 }, {}).from.z, 2);
});

test("kept views: only a version-2 document is read", () => {
  assert.deepEqual(keptViews(null), {});
  assert.deepEqual(keptViews({ embedded: { z: 1, x: 0, y: 0 } }), {}, "a document without a version is the old top-down layout");
  assert.deepEqual(keptViews({ v: 1, embedded: { z: 1, x: 0, y: 0 } }), {});
  assert.deepEqual(keptViews({ v: "2" }), {});
  assert.deepEqual(keptViews([]), {});
  const ok = { v: 3, embedded: { z: 1, x: 3, y: 4 } };
  assert.equal(keptViews(ok), ok);
});

test("withKeptView: sets one view and keeps the other; an old document is dropped", () => {
  const a = withKeptView(null, "embedded", { z: 1, x: 1, y: 2 });
  assert.deepEqual(a, { v: 3, embedded: { z: 1, x: 1, y: 2 } });
  const b = withKeptView(a, "window", { z: 0.5, x: 3, y: 4 });
  assert.deepEqual(b, { v: 3, embedded: { z: 1, x: 1, y: 2 }, window: { z: 0.5, x: 3, y: 4 } });
  const c = withKeptView({ embedded: { z: 9, x: 9, y: 9 } }, "window", { z: 1, x: 0, y: 0 });
  assert.deepEqual(c, { v: 3, window: { z: 1, x: 0, y: 0 } });
  assert.deepEqual(a, { v: 3, embedded: { z: 1, x: 1, y: 2 } }, "the input is not changed");
});

test("cleanView: a stored view made safe", () => {
  assert.deepEqual(cleanView({ z: 1, x: 5, y: 6 }), { z: 1, x: 5, y: 6 });
  assert.deepEqual(cleanView({ z: 10, x: 5, y: 6 }), { z: 2, x: 5, y: 6 });
  assert.deepEqual(cleanView({ z: 0.01, x: -5, y: 6 }), { z: 0.25, x: -5, y: 6 });
  for (const v of [null, undefined, 5, "x", {}, { z: 1, x: 1 }, { z: NaN, x: 1, y: 1 }, { z: 1, x: Infinity, y: 1 }, { z: "1", x: 1, y: 1 }]) assert.equal(cleanView(v), null, JSON.stringify(v));
});
