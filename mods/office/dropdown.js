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
