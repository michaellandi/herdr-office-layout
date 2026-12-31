// Where a dropdown opens (main.js openTeam): directly below its button, the
// left edges aligned and a small gap under the button, so the button stays in
// view. With no room below in the window, above the button instead, the same
// gap away. Pure, so the tests can check it.
//
// anchor: the button's box in window pixels, { x, y, h } (y its top).
// height: the menu's height. room: the window's height, null when unknown
//   (then it opens below). Returns { x, y } for openOverlay's `at`, or null
//   with no usable anchor.

export const GAP = 4;

export function dropdownAt(anchor, height, room, gap = GAP) {
  if (!anchor || ![anchor.x, anchor.y, anchor.h].every(Number.isFinite)) return null;
  const h = Number.isFinite(height) && height > 0 ? height : 0;
  const x = Math.max(0, Math.round(anchor.x));
  const below = anchor.y + anchor.h + gap;
  const fits = !Number.isFinite(room) || below + h <= room;
  const above = anchor.y - gap - h;
  // Above only when it fits there; else below, where Herdr keeps it inside.
  const y = fits || above < 0 ? below : above;
  return { x, y: Math.round(y) };
}

// The Team menu's height in window pixels, for where it opens: the popup
// itself is as big as its content (openTeam gives no height), so a theme's
// font or the app's zoom can never cut a row off. Each row is a label (sm)
// over a hint (xs) at the type scale's line height, padded by the office's
// zoom `k`; the whole menu grows with the app's `zoom`.
export const LINE = 1.6;
export function menuHeight(rows, k = 1, zoom = 1, sm = 13, xs = 11) {
  const n = Math.max(1, Math.round(rows) || 1);
  const pad = k * (6 * 2 + 2 * (n - 1) + n * (5 * 2 + 1));
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return Math.ceil((pad + n * (sm + xs) * LINE + 2) * z);
}

// A dialog's width or height: what it wants, but no more than the window has
// room for (a margin each side), and never under `least`. `room` is in the
// dialog's own (zoomed) points; unknown room leaves `want` as it is.
export function fitSize(want, room, margin = 24, least = 280) {
  if (!Number.isFinite(room) || room <= 0) return want;
  return Math.max(Math.min(want, least), Math.min(want, Math.floor(room - 2 * margin)));
}
