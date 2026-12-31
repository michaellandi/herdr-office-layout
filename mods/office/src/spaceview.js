// Which spaces the floor and the Agent Graph draw: every space ("All spaces",
// the default, so an office from before this choice draws as it always did),
// or the selected one alone after a space is picked in the header's space menu
// (Herdr's active space, so in that mode a pick in Herdr's own tab bar or a new
// tab is followed; in All mode such a pick only changes which space is active). Kept in the shared
// document SPACE_VIEW_DOC, so the header, the floor, the graph window and a
// reload all agree. Pure: the callers pass shared values and Herdr's lists.
//
// Nothing that needs the person may hide: with one space shown, the agents
// that need you in the others are counted (needsElsewhere) for the space
// button, and listed by space for the menu and the graph's needs-you rail.

import { parentAddress } from "./subtree.js";

export const SPACE_VIEW_DOC = "office.spaceView";
export const ALL = "all";
export const ONE = "one";

// Only "one" is one space; anything else (unset, an office from before this
// choice, odd values) is all of them.
export const cleanSpaceView = (v) => (v === ONE ? ONE : ALL);

// The space drawn alone, or null for all of them. `hidden` holds archived
// ids: an archived space is never the one shown, so with Herdr still on it the
// first space that is not archived is shown instead.
export function shownSpace(spaces, view, hidden = new Set()) {
  if (cleanSpaceView(view) === ALL) return null;
  const list = (spaces || []).filter((s) => s && s.id && !hidden.has(s.id));
  const active = list.find((s) => s.active);
  return (active || list[0] || null)?.id ?? null;
}

// Whether something in `space` is drawn when `shown` is the shown space (null: all).
export const inView = (shown, space) => shown == null || space === shown;

const blocked = (status) => (status && typeof status === "object" ? status.state : status) === "blocked";

// Every agent that needs you, desks and helpers, with its space. `desks`:
// [{ address, space, status, name }]; `terminals`: hc/Herdr terminals (helpers
// carry `parent`). A helper's space is its desk's, found by walking parents
// (a loop, not a function that calls itself, and at most 16 steps). A helper
// whose desk is unknown has no space and is not counted.
export function needsYou(desks = [], terminals = []) {
  const spaceOf = new Map();
  const out = [];
  for (const d of desks || []) {
    if (!d || !d.address) continue;
    spaceOf.set(d.address, d.space);
    if (blocked(d.status)) out.push({ address: d.address, name: d.name || d.address, space: d.space, desk: true });
  }
  const byAddress = new Map((terminals || []).filter((t) => t && t.address).map((t) => [t.address, t]));
  for (const t of byAddress.values()) {
    if (spaceOf.has(t.address) || !blocked(t.status) || (t.state && t.state !== "live")) continue;
    let up = parentAddress(t);
    let space;
    for (let i = 0; up && i < 16; i += 1) {
      if (spaceOf.has(up)) { space = spaceOf.get(up); break; }
      up = parentAddress(byAddress.get(up));
    }
    if (space !== undefined) out.push({ address: t.address, name: t.name || t.address, space, desk: false });
  }
  return out;
}

// What needs you outside the shown space: how many, and which spaces in the
// order Herdr lists them (the first is where the space button's count goes).
// Nothing with all spaces shown, and nothing in an archived space (the archive
// brings such a space back on its own, archive.js wake).
export function needsElsewhere(list, shown, spaces = [], hidden = new Set()) {
  if (shown == null) return { count: 0, spaces: [] };
  const counts = new Map();
  for (const n of list || []) {
    if (!n || n.space == null || n.space === shown || hidden.has(n.space)) continue;
    counts.set(n.space, (counts.get(n.space) || 0) + 1);
  }
  const order = (spaces || []).map((s) => s && s.id).filter((id) => counts.has(id));
  for (const id of counts.keys()) if (!order.includes(id)) order.push(id);
  return { count: [...counts.values()].reduce((a, b) => a + b, 0), spaces: order.map((id) => ({ id, count: counts.get(id) })) };
}

// The space button's words: the shown space's name, or "All spaces".
export const spaceButtonText = (view, active) => (cleanSpaceView(view) === ALL ? "All spaces" : active?.name || "space");

// The count beside it: "2 need you elsewhere", shorter when the header is tight.
export const elsewhereText = (count, tight = false) => (count > 0 ? (tight ? `${count} elsewhere` : `${count} need${count === 1 ? "s" : ""} you elsewhere`) : "");
