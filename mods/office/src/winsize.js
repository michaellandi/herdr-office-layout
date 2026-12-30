// The Threads window's size: its limits, and a resize from any edge or corner.
// Pure, so the checks can run it.

export const THREADS_MIN = { w: 560, h: 360 };
export const THREADS_MAX = { w: 1800, h: 1200 };
export const THREADS_DEFAULT = { w: 1000, h: 620 };
export const clampThreads = (w, h) => ({
  w: Math.round(Math.min(THREADS_MAX.w, Math.max(THREADS_MIN.w, Number.isFinite(w) ? w : THREADS_DEFAULT.w))),
  h: Math.round(Math.min(THREADS_MAX.h, Math.max(THREADS_MIN.h, Number.isFinite(h) ? h : THREADS_DEFAULT.h))),
});
// The Agent Graph window (graph.js): the same kind of limits, a little wider.
export const GRAPH_MIN = { w: 600, h: 400 };
export const GRAPH_MAX = { w: 2400, h: 1400 };
export const GRAPH_DEFAULT = { w: 1200, h: 760 };
export const clampGraph = (w, h) => ({
  w: Math.round(Math.min(GRAPH_MAX.w, Math.max(GRAPH_MIN.w, Number.isFinite(w) ? w : GRAPH_DEFAULT.w))),
  h: Math.round(Math.min(GRAPH_MAX.h, Math.max(GRAPH_MIN.h, Number.isFinite(h) ? h : GRAPH_DEFAULT.h))),
});

// The Artifacts window (the panel view popped out): smaller, narrower limits.
export const ARTIFACTS_MIN = { w: 360, h: 360 };
export const ARTIFACTS_MAX = { w: 1400, h: 1400 };
export const ARTIFACTS_DEFAULT = { w: 520, h: 640 };
export const clampArtifacts = (w, h) => ({
  w: Math.round(Math.min(ARTIFACTS_MAX.w, Math.max(ARTIFACTS_MIN.w, Number.isFinite(w) ? w : ARTIFACTS_DEFAULT.w))),
  h: Math.round(Math.min(ARTIFACTS_MAX.h, Math.max(ARTIFACTS_MIN.h, Number.isFinite(h) ? h : ARTIFACTS_DEFAULT.h))),
});

// A resize from `dir` (sides t, b, l, r) dragged by dx, dy: the new size,
// clamped (by `clamp`, the Threads limits unless given), and the top-left
// that keeps the opposite sides where they were.
export function sizedFrom(s, dx, dy, clamp = clampThreads) {
  const dir = s.dir || "br";
  const want = {
    w: s.w + (dir.includes("r") ? dx : dir.includes("l") ? -dx : 0),
    h: s.h + (dir.includes("b") ? dy : dir.includes("t") ? -dy : 0),
  };
  const { w, h } = clamp(want.w, want.h);
  return { w, h, x: dir.includes("l") ? s.ox + s.w - w : s.ox, y: dir.includes("t") ? s.oy + s.h - h : s.oy };
}
