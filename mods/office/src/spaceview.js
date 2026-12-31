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

// The terminals under desks that are not drawn (desks of other spaces), at
// any depth, so the graph does not show those helpers as desk-less orphans.
// `hiddenDesks`: a Set of desk addresses. Parents are walked in a loop, at most
// 16 steps, as in needsYou.
export function underHidden(terminals = [], hiddenDesks = new Set()) {
  const out = new Set();
  if (!hiddenDesks || !hiddenDesks.size) return out;
  const byAddress = new Map((terminals || []).filter((t) => t && t.address).map((t) => [t.address, t]));
  for (const t of byAddress.values()) {
    if (hiddenDesks.has(t.address)) continue;
    let up = parentAddress(t);
    for (let i = 0; up && i < 16; i += 1) {
      if (hiddenDesks.has(up) || out.has(up)) { out.add(t.address); break; }
      up = parentAddress(byAddress.get(up));
    }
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

// ---- The space menu's width ---------------------------------------------------
// Herdr gives a popup the width it is opened with, and the mod API cannot measure
// text, so the width is worked out from the names: an advance per character, in
// ems, close to the UI's sans at these sizes (a little generous, so a name that
// fits here fits on screen), or the frame's monospace (Cyberpunk, Retro) at 0.6.
const advance = (ch) => (/[iljtf.,:;|!'1I ]/.test(ch) ? 0.3 : /[mwMW]/.test(ch) ? 0.86 : /[A-Z]/.test(ch) ? 0.68 : /[0-9]/.test(ch) ? 0.6 : /[-_]/.test(ch) ? 0.4 : 0.56);

export function textPx(text, size, { mono = false, bold = false } = {}) {
  const s = String(text ?? "");
  if (mono) return Math.ceil([...s].length * 0.6 * size);
  let em = 0;
  for (const ch of s) em += advance(ch);
  return Math.ceil(em * size * (bold ? 1.07 : 1));
}

export const MENU_MIN = 260;
export const MENU_CAP = 480;

// A row: card and row padding, the status dot, the gaps, the gear, the archive
// key (a framed, monospace key in Cyberpunk and Retro), the shortcut, and the
// "N needs you" mark when any row has one. The name gets what the widest name
// needs; past `cap` the names are cut with … (and get their full name as a tooltip).
export function menuChrome({ mono = false, mark = "" } = {}) {
  const key = (label) => 10 + textPx(label, 11, { mono }) + (mono ? 10 : 0);
  return 12 + 20 + 7 + 8 + 8 + 20 + 8 + key("archive") + 8 + 18 + (mark ? key(mark) + 8 : 0) + 8;
}

export function menuWidth({ names = [], mono = false, mark = "", cap = MENU_CAP } = {}) {
  const widest = Math.max(0, ...names.map((n) => textPx(n, 13, { bold: true })));
  const want = menuChrome({ mono, mark }) + widest;
  return Math.max(MENU_MIN, Math.min(Math.max(MENU_MIN, cap), want));
}

// The room a name has in a menu of `width`.
export const nameRoom = (width, opts) => Math.max(40, width - menuChrome(opts));
