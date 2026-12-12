// The Threads window's size: its limits, and a resize from any edge or corner.
// Pure, so the checks can run it.

export const THREADS_MIN = { w: 560, h: 360 };
export const THREADS_MAX = { w: 1800, h: 1200 };
export const THREADS_DEFAULT = { w: 1000, h: 620 };
export const clampThreads = (w, h) => ({
  w: Math.round(Math.min(THREADS_MAX.w, Math.max(THREADS_MIN.w, Number.isFinite(w) ? w : THREADS_DEFAULT.w))),
  h: Math.round(Math.min(THREADS_MAX.h, Math.max(THREADS_MIN.h, Number.isFinite(h) ? h : THREADS_DEFAULT.h))),
});
// A resize from `dir` (sides t, b, l, r) dragged by dx, dy: the new size,
// clamped, and the top-left that keeps the opposite sides where they were.
export function sizedFrom(s, dx, dy) {
  const dir = s.dir || "br";
  const want = {
    w: s.w + (dir.includes("r") ? dx : dir.includes("l") ? -dx : 0),
    h: s.h + (dir.includes("b") ? dy : dir.includes("t") ? -dy : 0),
  };
  const { w, h } = clampThreads(want.w, want.h);
  return { w, h, x: dir.includes("l") ? s.ox + s.w - w : s.ox, y: dir.includes("t") ? s.oy + s.h - h : s.oy };
}
