// Which helpers stand in front of a desk, in what order. The floor shows at
// most three per parent, so the most active come first and the ones left off
// (the "+N") are the least active.
//
// Ranks, from the status the office already draws (officeStatus, helperBusy):
//   0 blocked: needs you. Never hidden behind anyone, since someone must act.
//   1 busy: its agent says working, or it runs a command we could read (a
//     plain command reports no status; the floor bobs it all the same).
//   2 done: finished while you were not looking; it has a result to read.
//   3 everything else: idle, unsure, a shell with nothing running.
// Within a rank the order is when they started (created_ms from the core),
// then the order they came in, so nobody swaps places on a tick unless their
// status changed.

import { officeStatus } from "./theme.js";

export function helperRank(helper, command = null) {
  const st = officeStatus(helper && helper.status);
  if (st === "blocked") return 0;
  if (st === "working") return 1;
  if (st === "done") return 2;
  if (command) return 1;
  return 3;
}

// `commandOf(address)` gives what a helper runs, if known. Returns a new list.
// `rankOf(helper)`, if given, replaces the helper's own rank (subtree.js ranks
// a helper by the most active agent below it).
export function orderHelpers(list, commandOf = null, rankOf = null) {
  return (list || [])
    .map((h, i) => ({ h, i, rank: rankOf ? rankOf(h) : helperRank(h, commandOf ? commandOf(h.address) : h && h.command) }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      const ca = Number.isFinite(a.h.created) ? a.h.created : null;
      const cb = Number.isFinite(b.h.created) ? b.h.created : null;
      if (ca !== null && cb !== null && ca !== cb) return ca - cb;
      return a.i - b.i;
    })
    .map((x) => x.h);
}
