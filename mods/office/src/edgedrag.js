// Dragging an edge on the floor: the lounge's right edge, or the edge between
// two rooms. Pure, so the whole life of a drag is tested in check-logic.
//
// A drag must always end. The press lands on the edge, but the release can
// land anywhere: on the floor, over a terminal, over Herdr's own divider or
// outside the window. So the floor watches the whole window (Herdr's
// on_window_mouse_move / on_window_mouse_up) and a drag ends on
//   - a left release anywhere in the window, or
//   - the next move that no longer reports the left button held (the release
//     happened somewhere no event reached us).
//
// state: null, or { kind: "lounge" | "room", x, ...what the kind needs, moved }.
// x is the window x of the press; only the difference matters.

// A press on an edge. `edge` is { kind: "lounge", w } or
// { kind: "room", row, i }. A double-click on a room edge resets its row
// instead of starting a drag.
export function pressEdge(edge, e) {
  if (!edge || (edge.kind !== "lounge" && edge.kind !== "room")) return { state: null, reset: false };
  if (edge.kind === "room" && (e?.click_count || 1) >= 2) return { state: null, reset: true };
  const x = Number.isFinite(e?.position?.x) ? e.position.x : 0;
  return { state: { ...edge, x, moved: false }, reset: false };
}

// A pointer move anywhere in the window. Returns the new state, the distance
// from the press in window pixels (null when nothing should change) and
// whether the drag ended because the button is no longer held.
export function moveEdge(state, e) {
  if (!state) return { state: null, dx: null, ended: false };
  if (e?.pressed_button !== "left") return { state: null, dx: null, ended: true, moved: state.moved };
  const x = e?.position?.x;
  if (!Number.isFinite(x)) return { state, dx: null, ended: false };
  const dx = x - state.x;
  return { state: dx !== 0 && !state.moved ? { ...state, moved: true } : state, dx, ended: false };
}

// A left release anywhere in the window. Safe to call more than once: the
// second call sees no drag and changes nothing.
export function releaseEdge(state) {
  if (!state) return { state: null, ended: false, moved: false, kind: null };
  return { state: null, ended: true, moved: !!state.moved, kind: state.kind };
}

// The floor's click that follows a press on an edge is not a click on empty
// floor (it must not put the card away). GPUI may deliver that click before
// or after the window-level release, so the click is swallowed while the
// edge press is still open, or within `windowMs` of its release. A press
// released elsewhere (no click follows) does not swallow a later click.
export function swallowsEdgeClick(pressed, releasedAt, now, windowMs = 300) {
  if (pressed) return true;
  return Number.isFinite(releasedAt) && now - releasedAt >= 0 && now - releasedAt <= windowMs;
}
