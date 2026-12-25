// Home desks stick. A new agent takes the next free number in their space.
// Walking off to the couch does not give the desk away, and a later arrival
// does not slide everyone down the row.
//
// An agent that is not listed right now keeps its seat: at start, or while
// the layout loads, the agent list can be empty for a moment, and dropping
// seats then would undo every reorder. A seat is let go only after KEEP_MS
// without its agent (`seen` is when it was last listed).
export const SEAT_KEEP_MS = 14 * 86400000;

export function assignSeats(addressesBySpace, saved = {}, now = Date.now()) {
  const next = {};
  const order = [];
  const listed = new Set();
  for (const [, addresses] of addressesBySpace) for (const a of addresses) listed.add(a);
  const valid = (e) => e && typeof e === "object" && Number.isInteger(e.n);
  // Unlisted seats that are still kept hold their numbers.
  for (const [addr, e] of Object.entries(saved || {})) {
    if (listed.has(addr) || !valid(e)) continue;
    const seen = Number.isFinite(e.seen) ? e.seen : now;
    if (now - seen < SEAT_KEEP_MS) next[addr] = { space: e.space, n: e.n, seen };
  }
  for (const [space, addresses] of addressesBySpace) {
    const known = addresses
      .filter((a) => valid(saved[a]) && saved[a].space === space)
      .sort((a, b) => saved[a].n - saved[b].n || String(a).localeCompare(String(b)));
    const held = Object.values(next).filter((e) => e.space === space).map((e) => e.n);
    let n = [...held, ...known.map((a) => saved[a].n)].reduce((m, v) => Math.max(m, v), -1) + 1;
    for (const addr of known) {
      next[addr] = { space, n: saved[addr].n, seen: now };
      order.push(addr);
    }
    const fresh = addresses.filter((a) => !known.includes(a)).sort();
    for (const addr of fresh) {
      next[addr] = { space, n, seen: now };
      n += 1;
      order.push(addr);
    }
  }
  return { saved: next, order };
}

// Move one desk to where another one is, in the same space, and close up the
// rest: the moved desk takes the target's place and everyone between shifts
// one over. Returns a new saved map; numbers in that space become 0..n-1.
export function moveSeat(saved, space, address, toAddress) {
  const next = { ...(saved || {}) };
  if (!address || !toAddress || address === toAddress) return next;
  const inSpace = Object.keys(next)
    .filter((a) => next[a] && next[a].space === space && Number.isInteger(next[a].n))
    .sort((a, b) => next[a].n - next[b].n || String(a).localeCompare(String(b)));
  const from = inSpace.indexOf(address);
  const to = inSpace.indexOf(toAddress);
  if (from < 0 || to < 0) return next;
  inSpace.splice(from, 1);
  inSpace.splice(to, 0, address);
  inSpace.forEach((a, n) => { next[a] = { ...next[a], space, n }; });
  return next;
}

// Whether the click that follows the end of a desk drag should be ignored.
// Only a drag that actually moved a desk is not a click, and only for a
// moment: a sloppy click that wandered past the drag threshold, or a drop
// that never produced a click, must not eat a real click later.
export const DRAG_CLICK_MS = 400;
export function swallowsClick(drag, now = Date.now()) {
  return !!drag && drag.moved === true && now - drag.at <= DRAG_CLICK_MS;
}
