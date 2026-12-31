// A helper stands for its whole subtree. Only desks (top-level agents) get a
// place on the floor, so a helper's own helpers have none: the helper in front
// of the desk is shown as working if anything below it works, wears a "+N"
// badge for how many agents are below it, and its window lists them.
//
// Pure logic, no drawing. The data is `terminals()` from the core: a terminal
// started with `hc run` has a `parent`, an address on this computer ("t7") or
// qualified by a machine ("studio/t7d", its parent "studio/t7").

import { helperRank } from "./helperorder.js";

// How deep the walk goes below a helper. Hire limits keep a real tree to two
// or three levels (a desk hires a coordinator, which hires workers); 6 leaves
// room for a worker that hires its own, and anything deeper is a runaway
// loop that nobody can read in a 3-row card anyway. The walk also remembers
// every address it has seen, so a cycle ends at once, whatever the cap.
export const DEPTH_CAP = 6;

// A parent written without the machine of its child ("t1" on a "studio/t1d"
// terminal) is on that child's machine.
export function parentAddress(t) {
  if (!t || !t.parent) return null;
  const parent = String(t.parent);
  const address = String(t.address || "");
  const slash = address.lastIndexOf("/");
  if (slash > 0 && !parent.includes("/")) return `${address.slice(0, slash)}/${parent}`;
  return parent;
}

// Live helper terminals (no pane of their own: a promoted one is a desk and
// not a helper) grouped by parent address. Finished terminals are left out.
export function childrenOf(terminals, panes) {
  const paned = new Set((panes || []).map((p) => p && p.terminal).filter(Boolean));
  const out = new Map();
  for (const t of terminals || []) {
    if (!t || !t.parent || !t.address || paned.has(t.address)) continue;
    if (t.state && t.state !== "live") continue;
    const parent = parentAddress(t);
    if (!out.has(parent)) out.set(parent, []);
    out.get(parent).push({
      address: t.address,
      parent,
      name: t.name || null,
      status: t.status || null,
      program: t.program || null,
      created: Number.isFinite(t.created_ms) ? t.created_ms : null,
    });
  }
  return out;
}

// Everything below `root`, depth first, in the order `children` lists them:
// [{ node, depth }] with depth 1 for a direct child. Each address once.
// A loop over an explicit stack, not a recursive inner function: Herdr's
// script engine never frees reference cycles, and an inner function that calls
// itself is one (it holds its own binding), so each call leaked the function
// and everything it captured. Called many times a tick, that filled the mod's
// memory in a few hours and every view then failed with `Null"null"`.
export function descendants(children, root, cap = DEPTH_CAP) {
  const out = [];
  const seen = new Set([root]);
  const stack = [{ list: children.get(root) || [], i: 0, depth: 1 }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top.depth > cap || top.i >= top.list.length) {
      stack.pop();
      continue;
    }
    const node = top.list[top.i++];
    if (seen.has(node.address)) continue;
    seen.add(node.address);
    out.push({ node, depth: top.depth });
    stack.push({ list: children.get(node.address) || [], i: 0, depth: top.depth + 1 });
  }
  return out;
}

// The rank (helperorder.js: 0 needs you ... 3 nothing) a helper shows as: the
// most active of itself and everything below it. `commandOf(address)` says
// what a terminal runs, if known.
export function subtreeRank(helper, children, commandOf = null, cap = DEPTH_CAP) {
  const rankOf = (h) => helperRank(h, commandOf ? commandOf(h.address) : h.command || null);
  let best = rankOf(helper);
  if (best === 0) return 0;
  for (const { node } of descendants(children, helper.address, cap)) {
    best = Math.min(best, rankOf(node));
    if (best === 0) break;
  }
  return best;
}

// Connector lines for a depth-first list of [{ address, depth, parent }]
// (descendants() order, depth 1 = a direct child of the root). For each entry:
//   guides: one item per level 1..depth. Levels above the last say whether a
//           line passes through ("pass": an ancestor at that level has a later
//           sibling) or not ("none"). The last level is "tee" when the entry
//           has a later sibling, else "elbow".
//   of:     the parent's address when the row above is not that parent and the
//           entry is deeper than 1, so a reader can tell whose helper it is.
export function layoutTree(entries) {
  const list = entries || [];
  const laterSibling = (i) => {
    for (let j = i + 1; j < list.length; j++) {
      if (list[j].depth < list[i].depth) return false;
      if (list[j].depth === list[i].depth) return true;
    }
    return false;
  };
  const latest = [];
  return list.map((e, i) => {
    latest[e.depth] = i;
    const guides = [];
    for (let level = 1; level < e.depth; level++) {
      guides.push(latest[level] !== undefined && laterSibling(latest[level]) ? "pass" : "none");
    }
    guides.push(laterSibling(i) ? "tee" : "elbow");
    const above = i > 0 ? list[i - 1].address : null;
    return { ...e, guides, of: e.depth > 1 && e.parent && above !== e.parent ? e.parent : null };
  });
}

// Idle direct helpers (kept here, not in a module of their own, so the copy on
// another machine, REMOTE_FILES in remote.js, needs no new file): the ones free for a new job, for the wide-team nudge
// (helper_hire's note, helper_list, and the floor's notice for hc run hires).
// Pure: callers pass the terminals as hc or Herdr report them.
//
// Free means live, a direct helper of `parent`, its agent not working and not
// blocked, and its last job finished: status done or idle, and started at
// least HIRE_GRACE_MS ago, since a helper that was just hired is idle only
// until its task is typed in (hire-wait.mjs waits up to 90 seconds).

export const HIRE_GRACE_MS = 90 * 1000;

// A status as one word: hc gives an object ({ state }) for agents, Herdr a string.
export const statusWord = (t) => {
  const s = t && t.status && typeof t.status === "object" ? t.status.state : t && t.status;
  return typeof s === "string" ? s : null;
};

export function isFree(t, now) {
  if (!t || (t.state && t.state !== "live")) return false;
  const s = statusWord(t);
  if (s !== "done" && s !== "idle") return false;
  const created = Number(t.created_ms);
  return !Number.isFinite(created) || now - created >= HIRE_GRACE_MS;
}

// How long it has been free, in ms (since its status last changed), or null.
export const idleFor = (t, now) => (Number.isFinite(Number(t && t.status_ms)) ? Math.max(0, now - Number(t.status_ms)) : null);

// The free direct helpers of `parent`, longest idle first (unknown last, then by address).
export function freeHelpers(terminals, parent, now) {
  return (terminals || [])
    .filter((t) => t && t.address && parentAddress(t) === parent && isFree(t, now))
    .map((t) => ({ address: t.address, name: t.name || null, idle_ms: idleFor(t, now) }))
    .sort((a, b) => (b.idle_ms ?? -1) - (a.idle_ms ?? -1) || String(a.address).localeCompare(String(b.address)));
}
