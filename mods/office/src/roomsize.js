// Room widths on the floor. Pure.
//
// Spaces sit side by side in rows of up to two (place.js). By default a row
// shares its width by how many desks each room has. The person can drag the
// edge between two neighbours; the widths are then kept as fractions of the
// row, by space id, so a window resize, a new space or a closed one still
// gives something sensible.

// Widths (integers summing to `avail`) for a row. `auto` is the default split;
// `stored` is [fraction | null] per room. With nothing stored the row is the
// default. A room without a stored fraction keeps its default share, then all
// shares are scaled to fill the row, and no room is narrower than `minW`.
export function rowWidths(avail, auto, stored, minW) {
  const n = auto.length;
  if (!n) return [];
  if (!stored || !stored.some((f) => Number.isFinite(f) && f > 0)) return auto.slice();
  // minW is one number for the row, or one per room (a bridge room with two or
  // more desks needs more width than a room with one).
  const mins = auto.map((_, i) => (Array.isArray(minW) ? minW[i] : minW));
  if (mins.reduce((a, b) => a + b, 0) >= avail) return auto.slice();
  const autoSum = auto.reduce((a, b) => a + b, 0) || 1;
  const frac = auto.map((w, i) => (Number.isFinite(stored[i]) && stored[i] > 0 ? stored[i] : w / autoSum));
  const sum = frac.reduce((a, b) => a + b, 0) || 1;
  let widths = frac.map((f) => (f / sum) * avail);
  // Rooms under their minimum are held at it; the rest give up what that takes.
  for (let pass = 0; pass < n; pass += 1) {
    const held = widths.map((w, i) => w < mins[i]);
    if (!held.some(Boolean)) break;
    const free = widths.reduce((a, w, i) => a + (held[i] ? 0 : w), 0);
    const room = avail - mins.reduce((a, m, i) => a + (held[i] ? m : 0), 0);
    widths = widths.map((w, i) => (held[i] ? mins[i] : (w / free) * room));
  }
  const out = widths.map(Math.floor);
  out[n - 1] += avail - out.reduce((a, b) => a + b, 0);
  return out;
}

// Drag the edge after room i by dx: room i grows by dx and room i+1 shrinks by
// the same, never below minW. The rest of the row is unchanged.
export function dragRoomEdge(widths, i, dx, minW) {
  if (i < 0 || i >= widths.length - 1) return widths.slice();
  const minOf = (k) => (Array.isArray(minW) ? minW[k] : minW);
  const pair = widths[i] + widths[i + 1];
  const lo = minOf(i);
  const hi = pair - minOf(i + 1);
  if (hi < lo) return widths.slice();
  const left = Math.round(Math.min(hi, Math.max(lo, widths[i] + dx)));
  const out = widths.slice();
  out[i] = left;
  out[i + 1] = pair - left;
  return out;
}

// Drag the edge under row r of a stack by dy (down is positive). Stacked rows
// keep their spare height in the bottom row by default, so the neighbours alone
// often have nothing to trade: the rows push instead. Down, row r grows and the
// rows below give, nearest first, each only what it has above its own minimum.
// Up, row r+1 grows and the rows above give the same way. The total never
// changes and no row goes under its minimum.
export function dragRowEdge(heights, r, dy, minH) {
  const n = heights.length;
  if (r < 0 || r >= n - 1 || !Number.isFinite(dy) || dy === 0) return heights.slice();
  const minOf = (k) => (Array.isArray(minH) ? minH[k] : minH);
  const out = heights.slice();
  const down = dy > 0;
  // Who gives: the rows on the far side of the edge, nearest first.
  const givers = down ? Array.from({ length: n - r - 1 }, (_, k) => r + 1 + k) : Array.from({ length: r + 1 }, (_, k) => r - k);
  let want = Math.round(Math.abs(dy));
  let got = 0;
  for (const k of givers) {
    if (want <= 0) break;
    const take = Math.max(0, Math.min(want, out[k] - minOf(k)));
    out[k] -= take;
    want -= take;
    got += take;
  }
  out[down ? r : r + 1] += got;
  return out;
}

// The fractions to remember for a row, by space id.
export function sharesOf(ids, widths) {
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const out = {};
  ids.forEach((id, i) => { if (id) out[id] = Math.round((widths[i] / total) * 10000) / 10000; });
  return out;
}

// What is read back from storage: an object of id -> fraction in (0, 1].
export function cleanShares(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, f] of Object.entries(raw)) {
    if (typeof id === "string" && id && id.length < 100 && Number.isFinite(f) && f > 0 && f <= 1) out[id] = f;
  }
  return out;
}

// Shares for a row of space ids out of everything stored: null where unknown.
export const storedFor = (shares, ids) => ids.map((id) => (shares && Number.isFinite(shares[id]) ? shares[id] : null));

// Forget a row's sizes (a double-click on its edge).
export function forgetRow(shares, ids) {
  const out = { ...(shares || {}) };
  for (const id of ids) delete out[id];
  return out;
}

// At most `limit` remembered spaces; the newest entries (last keys) stay.
export function pruneShares(shares, limit = 60) {
  const keys = Object.keys(shares || {});
  if (keys.length <= limit) return { ...(shares || {}) };
  const out = {};
  for (const k of keys.slice(keys.length - limit)) out[k] = shares[k];
  return out;
}
