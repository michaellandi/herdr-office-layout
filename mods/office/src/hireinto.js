// Which space a hire or a re-hire goes into, said before it happens and shown
// after. With the floor drawing every space (space view All, the default), a
// hire used to land in Herdr's selected space, which the floor does not mark,
// and a re-hire went back to its old space: the person could not tell where.
//
// Hire's New tab and every Re-hire row say "Into: SPACE" with a picker of the
// spaces (and their machine). After a hire or re-hire, the new desk is
// highlighted in its room for a few seconds (all spaces shown), or, with one
// space shown and the agent in another, a note says where it went and shows
// that space when clicked. The office never switches spaces on its own.
// helper_hire is unchanged: a helper goes where its parent is.
// Pure: the callers pass Herdr's spaces, the archived ids and the time.

import { spaceMachine } from "./startpath.js";

export const LANDED_MS = 6000;
// Shared: what the dialog just started, for the floor to find (space, its tabs before, when).
export const LANDED_DOC = "office.landed";
// office.spaceView: "one" when one space is shown (space-view), else all of them.
export const SPACE_VIEW_DOC = "office.spaceView";

const usable = (sp, hidden) => !!sp && !!sp.id && !(hidden && hidden.has(sp.id));
const machineOf = (sp) => spaceMachine(sp?.id) || sp?.machine || null;

// Where Hire's New tab starts: the space it was opened from (a room, a desk's
// card), else Herdr's selected one, else the first. An archived or gone space
// is passed over.
export function hireTarget({ from = null, spaces = [], hidden = new Set() } = {}) {
  const list = (spaces || []).filter((sp) => usable(sp, hidden));
  const want = from ? list.find((sp) => sp.id === from) : null;
  return (want || list.find((sp) => sp.active) || list[0] || null)?.id ?? null;
}

// Where a re-hire goes: the one picked in its row, else its old space, else
// (gone or archived) the selected space on the same machine. `moved` says the
// old one is not there, for the row to say so.
export function rehireTarget(entry, { picked = null, spaces = [], hidden = new Set() } = {}) {
  const list = (spaces || []).filter((sp) => usable(sp, hidden));
  const sameMachine = (sp) => (machineOf(sp) || null) === (entry?.machine || null);
  const chosen = picked ? list.find((sp) => sp.id === picked) : null;
  if (chosen) return { space: chosen.id, moved: false, picked: true };
  const old = list.find((sp) => sp.id === entry?.space);
  if (old) return { space: old.id, moved: false, picked: false };
  const fallback = list.find((sp) => sp.active && sameMachine(sp)) || list.find(sameMachine) || null;
  return { space: fallback ? fallback.id : null, moved: true, picked: false };
}

// "harbor", or "reef · on studio" for a space on another machine.
export function spaceLabel(sp) {
  if (!sp) return "no space";
  const m = machineOf(sp);
  return `${sp.name || "space"}${m ? ` · on ${m}` : ""}`;
}

// A re-hire row's destination: "into harbor › release-notes" (its old tab's
// name goes with it when it goes back to its own space).
export function intoText(entry, target, spaces) {
  const sp = (spaces || []).find((s) => s.id === target.space) || null;
  if (!sp) return "No space to go into on its machine";
  const tab = !target.picked && !target.moved && entry?.tabName && !/^\d+$/.test(entry.tabName) ? ` › ${entry.tabName}` : "";
  const why = target.moved ? ` (${entry?.spaceName || "its space"} is gone)` : "";
  return `into ${spaceLabel(sp)}${tab}${why}`;
}

// The spaces a picker offers, in Herdr's order, archived ones left out; with
// `machine` only those on that machine (a re-hire runs where it ran before).
export function pickable(spaces, hidden = new Set(), machine) {
  return (spaces || []).filter((sp) => usable(sp, hidden) && (machine === undefined || (machineOf(sp) || null) === (machine || null)));
}

// After a hire lands: highlight it (every space shown, or it is in the shown
// one) or say where it went ({ note, space }). `view` is office.spaceView,
// `shown` the shown space's id.
export function afterLanding(space, { view = "all", shown = null, spaces = [] } = {}) {
  if (view !== "one" || !shown || space === shown) return { highlight: true, note: null };
  const sp = (spaces || []).find((s) => s.id === space);
  return { highlight: false, note: { title: `Hired into ${sp ? sp.name || "a space" : "another space"}`, body: "Click to show that space", space } };
}

// Is this desk the one that just landed?
export const landedNow = (landed, address, now) => !!landed && landed.address === address && now < landed.until;
