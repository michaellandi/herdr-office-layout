// Pan and zoom for the Agent Graph (graph.js). Pure, so check-logic tests it.
//
// A view is { z, x, y }: the zoom (1 = the layout's own size) and the pan, the
// point of the zoomed drawing at the viewport's top left, in the office's
// unscaled pixels (the units graph.js hands to left/top). So the drawing sits
// at (-x, -y), and a point p of the viewport shows the layout point
// ((p.x + x) / z, (p.y + y) / z).
//
// Nothing here depends on what the graph shows, only on its size, so a new
// agent (which only adds to the right or below, graph-layout.js) never moves
// the view: the pan is kept as it was and only clamped.

export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 2;
// How much of the drawing stays in view at the far ends of a pan.
export const KEEP = 80;
// The room left around the forest by Fit.
export const FIT_PAD = 16;

const num = (v, d) => (Number.isFinite(v) ? v : d);

export const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, num(z, 1)));

// Zoom steps for the - and + keys: whole tens of percent, never past the ends.
export function stepZoom(z, dir) {
  const pct = Math.round(clampZoom(z) * 100);
  const steps = [25, 33, 50, 67, 75, 90, 100, 110, 125, 150, 175, 200];
  if (dir > 0) return (steps.find((s) => s > pct) ?? 200) / 100;
  return ([...steps].reverse().find((s) => s < pct) ?? 25) / 100;
}

// The pan kept inside the drawing: at least KEEP pixels of it (or all of it,
// when smaller) stay in the viewport on every side. `size` is the layout's
// { w, h } at zoom 1, `box` the viewport's { w, h }.
export function clampPan(view, size, box, keep = KEEP) {
  const z = clampZoom(view?.z);
  const cw = num(size?.w, 0) * z;
  const ch = num(size?.h, 0) * z;
  const bw = num(box?.w, 0);
  const bh = num(box?.h, 0);
  const axis = (p, c, b) => {
    const k = Math.min(keep, c, b);
    const lo = -(b - k);
    const hi = c - k;
    return Math.round(Math.min(hi, Math.max(lo, num(p, 0))) * 100) / 100;
  };
  return { z, x: axis(view?.x, cw, bw), y: axis(view?.y, ch, bh) };
}

// Zoom to `z` around the viewport point `at` ({ x, y }): what is under it
// stays under it.
export function zoomAt(view, z, at, size, box) {
  const from = clampZoom(view?.z);
  const to = clampZoom(z);
  const px = num(at?.x, num(box?.w, 0) / 2);
  const py = num(at?.y, num(box?.h, 0) / 2);
  const lx = (px + num(view?.x, 0)) / from;
  const ly = (py + num(view?.y, 0)) / from;
  return clampPan({ z: to, x: lx * to - px, y: ly * to - py }, size, box);
}

// A wheel or trackpad scroll: the drawing follows the fingers, as a scroll
// area's content does (a positive delta moves it down and right).
export function panBy(view, dx, dy, size, box) {
  return clampPan({ z: view?.z, x: num(view?.x, 0) - num(dx, 0), y: num(view?.y, 0) - num(dy, 0) }, size, box);
}

// Cmd or Ctrl and the wheel: a zoom step per wheel distance, toward the
// pointer. Up (a negative delta) zooms in.
export function wheelZoom(view, dy, at, size, box) {
  const z = clampZoom(view?.z) * Math.exp(-num(dy, 0) / 300);
  return zoomAt(view, z, at, size, box);
}

// A pinch step: `delta` 0.1 is 10% larger.
export function pinchZoom(view, delta, at, size, box) {
  return zoomAt(view, clampZoom(view?.z) * (1 + num(delta, 0)), at, size, box);
}

// The whole forest in the viewport, as large as fits up to 100%, centred
// across and from the top.
export function fitView(size, box, pad = FIT_PAD) {
  const w = Math.max(1, num(size?.w, 1));
  const h = Math.max(1, num(size?.h, 1));
  const bw = num(box?.w, 0);
  const bh = num(box?.h, 0);
  const z = clampZoom(Math.min(1, (bw - 2 * pad) / w, (bh - 2 * pad) / h));
  const x = w * z < bw - 2 * pad ? -(bw - w * z) / 2 : -pad;
  return clampPan({ z, x: Math.round(x * 100) / 100, y: -pad }, size, box);
}

// A drag of the background. The press is { x, y } in window pixels with the
// view it started from; a move with the left button no longer held ends it
// (the release happened where no event reached us), as edgedrag.js does.
// `unit` turns window pixels into the view's (the app's zoom times the
// office's scale).
export function pressPan(view, e) {
  const x = num(e?.position?.x, 0);
  const y = num(e?.position?.y, 0);
  return { x, y, from: { z: clampZoom(view?.z), x: num(view?.x, 0), y: num(view?.y, 0) }, moved: false };
}

export function movePan(drag, e, unit, size, box) {
  if (!drag) return { drag: null, view: null, ended: false };
  if (e?.pressed_button !== "left") return { drag: null, view: null, ended: true };
  const u = num(unit, 1) || 1;
  const dx = (num(e?.position?.x, drag.x) - drag.x) / u;
  const dy = (num(e?.position?.y, drag.y) - drag.y) / u;
  const moved = drag.moved || Math.abs(dx) > 2 || Math.abs(dy) > 2;
  const view = clampPan({ z: drag.from.z, x: drag.from.x - dx, y: drag.from.y - dy }, size, box);
  return { drag: { ...drag, moved }, view, ended: false };
}

// The views kept in the shared document office.graph.views carry the layout
// they were made for: { v: 3, embedded: {z, x, y}, window: {z, x, y} }. Version
// 3 is the wrapped layout (2 was the one-column left-to-right tree, 1 the
// top-down one); a document without it has places that mean something else,
// so it reads as empty and the first open fits the forest.
export const VIEWS_VERSION = 3;
export const keptViews = (doc) => (doc && typeof doc === "object" && doc.v === VIEWS_VERSION ? doc : {});
export const withKeptView = (doc, which, view) => ({ ...keptViews(doc), v: VIEWS_VERSION, [which]: view });

// The kept view, made safe: { z, x, y } or null.
export function cleanView(v) {
  if (!v || typeof v !== "object") return null;
  if (![v.z, v.x, v.y].every(Number.isFinite)) return null;
  return { z: clampZoom(v.z), x: v.x, y: v.y };
}
