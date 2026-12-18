// The Agent Graph: a Herdr window (role "graph") that draws every live agent
// as a tree. Desks at the top, their helpers below, helpers of helpers below
// those, joined by elbow lines; grouped by machine, then space. The layout is
// graph-layout.js (pure, tested); this file only reads Herdr's lists and draws.
//
// Opened from the rail's Graph button (main.js openGraph). One window at a
// time: the same key reopens it in place.

import { div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, shared, setShared, openOverlay, closeOverlay, props, machines, settings } from "herdr";
import { K } from "./scale.js";
import { agents, spaces, panes, terminals, demoOn } from "./source.js";
import { C, statusOf, officeStatus, art } from "./theme.js";
import { truncate, formatDuration, safeId } from "./text.js";
import { castByIndex, castIndex } from "./identity.js";
import { withShells, personName } from "./people.js";
import { archivedIds } from "./archive.js";
import { violations, treeBudget } from "./permissions.js";
import { buildForest, layoutForest, edgeBoxes, budgetWords, GRAPH } from "./graph-layout.js";
import { readLabels } from "./labels.js";
import { ts, threadsFrameView, iconButton, headButton, frameOf, bar, alpha, MONO, resizable } from "./draw.js";
import { clampGraph } from "./winsize.js";

const COLLAPSED_DOC = "office.graph.collapsed";
const FIT_DOC = "office.graph.fit";
// Past this many boxes the window would build too much per frame (QuickJS
// has a render budget); the rest are counted, not drawn.
const MAX_NODES = 160;
const FLAG = "#f06a6a";
// The row under a node's status for its #labels (reserved on every node once
// any drawn node has labels), and the room its chips have in the 140px box.
export const LABEL_H = 18;
const CHIP_ROOM = 128;
const CHIP_CHARS = 9;
const chipWidth = (text) => String(text).length * 5.2 + 8;

// At the size it was last given (office.graphSize, kept by the rail like the
// Threads window's), resized from any edge or corner the same way: on
// release it reopens at the new size. A move (left or top edge) closes it
// and opens under a fresh key, because a keyed window that has a place
// ignores `at` (main.js openThreads does the same).
export function openGraphWindow(size, at) {
  const saved = shared("office.graphSize");
  const { w, h } = size || clampGraph(saved?.w, saved?.h);
  if (at) {
    closeOverlay(props()?.overlay);
    setShared("office.graphKey", `office-graph-at-${Date.now()}`);
  }
  const key = shared("office.graphKey") || "office-graph";
  return openOverlay({ mod: "office", props: { role: "graph" }, kind: "window", key, width: w, height: h, frame: "none", ...(at ? { at } : {}) });
}

// The window's own state. Folded subtrees and the fit switch are shared, so
// the window reopens as it was left.
// What the graph keeps on a view, for the window and for the floor block's
// Graph view alike.
export function initGraphState(view) {
  const saved = shared(COLLAPSED_DOC);
  view.graphCollapsed = new Set(Array.isArray(saved) ? saved.filter((a) => typeof a === "string") : []);
  view.graphFit = shared(FIT_DOC) === true;
  view.graphSeen = {};
}

export function initGraph(view, cx) {
  initGraphState(view);
  // The window's size, for the resize handles (main.js startSizing).
  const size = shared("office.graphSize");
  view.winSize = clampGraph(size?.w, size?.h);
  view.sizing = null;
  if (cx && cx.timer) cx.timer.every(1000, (cx2) => cx2.notify());
}

function toggleFold(view, address, cx) {
  if (view.graphCollapsed.has(address)) view.graphCollapsed.delete(address);
  else view.graphCollapsed.add(address);
  setShared(COLLAPSED_DOC, [...view.graphCollapsed]);
  if (cx) cx.notify();
}

function toggleFit(view, cx) {
  view.graphFit = !view.graphFit;
  setShared(FIT_DOC, view.graphFit);
  if (cx) cx.notify();
}

// A click on a desk does what a click on the floor does: focus its terminal
// (and, with the card open, move the card to it). A double-click opens its
// card, over the graph: in the floor block's Graph view the card is the
// floor's own, drawn on top of the graph; from the window the floor is asked
// to open it. Nothing here ever changes the view. A helper opens its own
// window, the same one the floor opens.
function clickNode(view, n, e, cx) {
  cx.stop_propagation();
  if (demoOn()) return;
  if (!n.desk) {
    view.showHelper(n.address, cx);
    return;
  }
  const twice = !!e && e.click_count >= 2;
  if (view.role === "floor") {
    view.focusAgent(n.address, cx, twice);
    return;
  }
  run("agent.focus", { terminal: n.address });
  if (twice) setShared("office.openCard", { address: n.address, at: Date.now() });
}

// How long, short enough to sit beside NEEDS YOU in a node ("12m", not
// "12m37s"); the tooltip has the full time.
function shortFor(ms) {
  const sec = Math.max(0, Math.floor((ms || 0) / 1000));
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m`;
  const h = Math.floor(sec / 3600);
  return h < 24 ? `${h}h${Math.floor((sec % 3600) / 60) || ""}${sec % 3600 >= 60 ? "m" : ""}` : `${Math.floor(h / 24)}d`;
}

// The five states a node shows, in the floor's words and colours.
function stateOf(status, command) {
  if (status === "blocked") return { word: "NEEDS YOU", color: statusOf("blocked").fg, pose: "hand" };
  if (status === "working" || (command && status !== "done")) return { word: "BUSY", color: statusOf("working").fg, pose: "type" };
  if (status === "done") return { word: "DONE", color: statusOf("done").fg, pose: "sit" };
  if (status === "shell") return { word: "SHELL", color: statusOf("shell").fg, pose: "sit" };
  return { word: "IDLE", color: statusOf("idle").fg, pose: "doze" };
}

// How long it has been in this status: what the floor published (desks in
// office.meta, helpers in office.helpers), else since this window first saw it.
function sinceOf(view, address, status, published) {
  if (published && Number.isFinite(published.since) && published.status === status) return Date.now() - published.since;
  const seen = view.graphSeen[address];
  if (!seen || seen.status !== status) view.graphSeen[address] = { status, at: Date.now() };
  return Date.now() - view.graphSeen[address].at;
}

// Everything the window draws, from Herdr's lists and what the floor shares.
function graphData(view) {
  const hidden = archivedIds(shared("office.archive"));
  const spaceList = spaces() || [];
  const spaceAt = new Map(spaceList.map((s, i) => [s.id, { s, i }]));
  const paneList = panes() || [];
  const paneOf = new Map(paneList.filter((p) => p && p.terminal).map((p) => [p.terminal, p]));
  const casts = shared("office.cast") || {};
  const meta = shared("office.meta") || {};
  const helpers = shared("office.helpers") || {};
  const deskList = withShells(agents(), paneList, spaceList)
    .filter((a) => a && a.address && !hidden.has(a.space))
    .sort((a, b) => ((spaceAt.get(a.space)?.i ?? 999) - (spaceAt.get(b.space)?.i ?? 999))
      || ((a.tab_index ?? 999) - (b.tab_index ?? 999)) || String(a.address).localeCompare(String(b.address)));
  const desks = deskList.map((a) => {
    const cast = castByIndex(Number.isInteger(casts[a.address]) ? casts[a.address] : castIndex(a.address));
    const status = a.status === "shell" ? "shell" : officeStatus(a.status);
    const m = meta[a.address] || {};
    return {
      address: a.address,
      machine: spaceAt.get(a.space)?.s.machine ?? null,
      space: a.space,
      spaceName: a.space_name || spaceAt.get(a.space)?.s.name || "",
      name: personName(a, paneOf.get(a.address), cast),
      cast: cast.id,
      status,
      ms: sinceOf(view, a.address, status, { since: m.since, status: m.status }),
    };
  });
  const terms = terminals() || [];
  let order = [];
  try {
    order = (machines() || []).map((m) => m && m.name).filter(Boolean);
  } catch {
    order = [];
  }
  const forest = buildForest({ desks, terminals: terms, panes: paneList, machines: order, collapsed: view.graphCollapsed });
  // The labels each terminal carries (what the floor shows under a name). When
  // a drawn node has any, every node gets a row for them, so rows stay level.
  const labelsOf = new Map(terms.filter((t) => t && t.address).map((t) => [t.address, readLabels(t.labels)]));
  const withLabels = layoutForest(forest).nodes.some((n) => (labelsOf.get(n.address) || []).length > 0);
  const sizes = withLabels ? { deskH: GRAPH.deskH + LABEL_H, helperH: GRAPH.helperH + LABEL_H } : undefined;
  // Machines one under the other, or side by side when that fits the
  // window better (a wide window). Only the window's shape decides, never a
  // status, so nobody moves while you watch.
  const avail = availOf(view);
  const fitOf = (l) => Math.min(1, avail.w / Math.max(1, l.width), avail.h / Math.max(1, l.height));
  let layout = layoutForest(forest, { sizes });
  if (forest.length > 1) {
    const across = layoutForest(forest, { across: true, sizes });
    // Side by side when that shows more, or as much in a window wider than tall.
    if (fitOf(across) > fitOf(layout) + 0.02 || (fitOf(across) >= fitOf(layout) && avail.w > avail.h)) layout = across;
    else layout = layoutForest(forest, { sizes });
  }

  // Hire rules, exactly as the floor reads them (main.js watchHelpers and
  // budgetOf): permissions.js violations for the flags and treeBudget for
  // each desk's line, with the same inputs (the card's records, and every
  // terminal with a pane as a desk), so the graph and the floor agree.
  const grants = demoOn() ? null : shared("office.grants");
  const g = grants && typeof grants === "object" ? grants : null;
  const deskSet = new Set(paneList.map((p) => p && p.terminal).filter(Boolean));
  let flagged = new Map();
  try {
    flagged = violations(terms, g || undefined, { desks: deskSet });
  } catch {
    flagged = new Map();
  }
  const byAddress = new Map(terms.filter((t) => t && t.address).map((t) => [t.address, t]));
  const budgets = new Map();
  for (const band of forest) {
    for (const sp of band.spaces) {
      for (const root of sp.roots) {
        if (!root.desk) continue;
        try {
          budgets.set(root.address, treeBudget(terms, g, root.address, { desks: deskSet }));
        } catch {
          /* no line for this desk this time */
        }
      }
    }
  }

  const nodes = layout.nodes.map((n) => {
    if (n.desk) {
      const d = n.info;
      return { ...n, name: d.name, cast: d.cast, status: d.status, command: null, ms: d.ms, budget: budgets.get(n.address) || null, labels: labelsOf.get(n.address) || [] };
    }
    const t = byAddress.get(n.address);
    const info = helpers[n.address] || {};
    const status = t && t.status ? officeStatus(t.status) : "shell";
    return {
      ...n,
      name: info.name || (t && (t.name || t.program?.name)) || n.address,
      cast: info.cast || castByIndex(castIndex(n.address)).id,
      status,
      command: info.command || null,
      ms: sinceOf(view, n.address, status, { since: info.since, status: info.sinceStatus }),
      flag: flagged.get(n.address) || null,
      labels: labelsOf.get(n.address) || [],
    };
  });
  // Everyone live, folded or not.
  const total = layout.nodes.reduce((n, x) => n + 1 + (x.hidden || 0), 0);
  return { layout, nodes, desks: desks.length, total, fitZ: Math.max(0.3, fitOf(layout)) };
}

// The room the graph has: the scroll area's size (measured on every layout,
// in window points, so divided by the app's zoom), in the office's unscaled
// pixels (it draws at K), less a margin for the scroll bars.
function availOf(view) {
  const box = view.graphBox || { w: 900, h: 500 };
  return { w: Math.max(100, box.w / K - 12), h: Math.max(100, box.h / K - 12) };
}

function measured(view, size, cx) {
  let zoom = 1;
  try {
    const z = Number(settings()?.zoom);
    if (Number.isFinite(z) && z > 0.3 && z < 4) zoom = z;
  } catch {
    /* no settings: assume 1 */
  }
  const w = Math.round((size?.width || 0) / zoom);
  const h = Math.round((size?.height || 0) / zoom);
  if (!w || !h || (view.graphBox && view.graphBox.w === w && view.graphBox.h === h)) return;
  view.graphBox = { w, h };
  cx.notify();
}

// The frame's look for the pieces drawn here.
function look() {
  const f = frameOf()?.frame || null;
  const line = f ? alpha(bar(0), "99") : C.dim;
  if (f === "console") return { f, mono: false, upper: true, line, desk: { bg: "#000000", border: bar(0), width: 2 }, helper: { bg: "#000000", border: alpha(bar(1), "cc"), width: 1 }, radius: 12 };
  if (f === "neon") return { f, mono: true, upper: true, line, desk: { bg: C.card, border: bar(1), width: 2 }, helper: { bg: C.card, border: alpha(bar(0), "99"), width: 1 }, radius: 0 };
  if (f === "crt") return { f, mono: true, upper: true, line, desk: { bg: "#0c0903", border: bar(0), width: 2 }, helper: { bg: "#0c0903", border: alpha(bar(0), "77"), width: 1 }, radius: 4 };
  return { f, mono: false, upper: false, line, desk: { bg: C.card, border: C.soft, width: 2 }, helper: { bg: C.card, border: C.line, width: 1 }, radius: 8 };
}

const text = (lk, s, size, z, weight, color) => div().flex_none().whitespace_nowrap().text_size(ts(size) * z).font_weight(weight).text_color(color)
  .when(lk.mono, (el) => el.font_family(MONO)).child(lk.upper ? String(s).toUpperCase() : String(s));

// How many of a node's labels fit one line, the rest counted in a "+N" chip.
function chipsFit(labels) {
  const words = labels.map((l) => `#${truncate(l, CHIP_CHARS)}`);
  for (let shown = words.length; shown > 0; shown -= 1) {
    const more = words.length - shown;
    const need = words.slice(0, shown).reduce((sum, w) => sum + chipWidth(w) + 3, 0) + (more ? chipWidth(`+${more}`) + 3 : 0);
    if (need - 3 <= CHIP_ROOM) return { words: words.slice(0, shown), more };
  }
  return { words: [], more: words.length };
}

// The labels as small chips in the frame's style, centred under the status.
function chipRow(n, z, lk) {
  const s = (v) => v * z;
  const fit = chipsFit(n.labels);
  const chip = (label, tip) => {
    const el = h_flex().flex_none().h(s(13)).px(s(4)).items_center().rounded(s(lk.f === "neon" ? 0 : lk.f === "crt" ? 3 : 6))
      .bg(lk.f === "console" ? bar(2) : lk.f ? alpha(bar(0), "1a") : C.chip)
      .when(lk.f === "neon" || lk.f === "crt", (x) => x.border(1).border_color(alpha(bar(0), "77")))
      .child(text(lk, label, "xs", z * 0.8, 600, lk.f === "console" ? "#000000" : lk.f ? bar(0) : C.soft));
    return tip ? el.tooltip(tip) : el;
  };
  const rest = n.labels.slice(fit.words.length).map((l) => `#${l}`).join(" ");
  return h_flex().absolute().left(0).top(s(n.h - LABEL_H)).w(s(n.w)).justify_center().items_center().gap(s(3))
    .children(fit.words.map((w) => chip(w)))
    .when(fit.more > 0, (r) => r.child(chip(`+${fit.more}`, rest)));
}

// A hire flag that is about the budget (permissions.js reasons: "over its
// parent's limit of 3", "over the tree's limit of 3", "more than 6 levels
// below its desk"), not about hiring being off.
const overBudget = (reason) => /limit|levels below/.test(String(reason || ""));

// One agent: its floor sprite in a ring of its status colour, its name, and
// the status word with how long. A desk sits on a small desk, has a heavier
// frame and carries its tree's budget. A node over the budget, or started
// against the hire rules, gets a red frame and a tag.
function nodeEl(view, n, z, lk) {
  const s = (v) => v * z;
  const st = stateOf(n.status, n.command);
  const id = safeId(n.address);
  const frame = n.desk ? lk.desk : lk.helper;
  const forText = formatDuration(n.ms) || "0s";
  const tip = `${n.name} · ${st.word.toLowerCase()} for ${forText}${n.flag ? ` · not allowed: ${n.flag}` : ""}`;
  const spriteTop = n.desk ? 6 : 8;
  const ringD = 38;
  const cx0 = n.w / 2;
  let el = div().id(`gn-${id}`).absolute().left(s(n.x)).top(s(n.y)).w(s(n.w)).h(s(n.h)).cursor_pointer()
    .rounded(s(lk.radius)).bg(frame.bg).border(n.flag ? 2 : frame.width).border_color(n.flag ? FLAG : frame.border)
    .when(lk.f === "console" && n.desk, (x) => x.border_l(6))
    .hover((x) => x.bg(lk.f ? alpha(bar(0), "22") : C.hover))
    .tooltip(tip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => clickNode(view, n, e, cx))
    // The status ring around the sprite.
    .child(div().absolute().left(s(cx0 - ringD / 2)).top(s(spriteTop - 4)).w(s(ringD)).h(s(ringD)).rounded(s(ringD / 2))
      .border(2).border_color(st.color).bg(alpha(st.color, "1a")))
    .child(image(art(`${n.cast}-${st.pose}`)).absolute().left(s(cx0 - 13)).top(s(spriteTop)).w(s(26)).h(s(30))
      .opacity(st.word === "IDLE" ? 0.75 : 1));
  if (n.desk) {
    // A small desk under the sprite, like the floor's.
    el = el.child(div().absolute().left(s(cx0 - 30)).top(s(spriteTop + 28)).w(s(60)).h(s(4)).rounded(s(1)).bg(C.desk))
      .child(div().absolute().left(s(cx0 - 26)).top(s(spriteTop + 32)).w(s(52)).h(s(5)).rounded(s(1)).bg(C.deskFront));
  }
  const nameTop = n.desk ? 46 : 44;
  el = el.child(h_flex().absolute().left(0).top(s(nameTop)).w(s(n.w)).justify_center()
    .child(text(lk, truncate(n.name, 14), "xs", z, 800, lk.f ? bar(0) : C.ink)));
  el = el.child(h_flex().absolute().left(0).top(s(nameTop + 14)).w(s(n.w)).justify_center().items_center().gap(s(4))
    .child(div().flex_none().w(s(6)).h(s(6)).rounded(s(3)).bg(st.color))
    .child(text(lk, st.word, "xs", z, 800, st.color))
    .child(text(lk, shortFor(n.ms), "xs", z, 400, C.dim)));
  if (n.desk && n.budget) {
    const b = n.budget;
    const bad = b.hire === "off" ? b.used > 0 : (b.over || []).length > 0;
    const words = budgetWords(b);
    el = el.child(h_flex().absolute().left(0).top(s(nameTop + 30)).w(s(n.w)).justify_center()
      .child(text(lk, words, "xs", z, bad ? 800 : 500, bad ? FLAG : C.dim)));
  }
  // The tag sits just above the frame: GPUI paints a box's border over its
  // children, so a tag on the border line would be crossed by it.
  if (n.flag) {
    el = el.child(h_flex().absolute().left(0).top(s(-16)).w(s(n.w)).justify_center()
      .child(div().px(s(5)).py(s(1)).rounded(s(lk.f === "neon" ? 0 : 4)).bg(FLAG)
        .child(text(lk, overBudget(n.flag) ? "over budget" : "not allowed", "xs", z * 0.85, 800, "#1a0b0b"))));
  }
  if (n.labels && n.labels.length) el = el.child(chipRow(n, z, lk));
  if (n.below > 0) el = el.child(foldKey(view, n, z, lk));
  return el;
}

// The fold toggle on a node with helpers, just below the node's frame (in
// the gap above the elbows, never over the node's text, in every frame;
// GPUI paints a filled console pill over whatever it overlaps): an up chevron
// folds the subtree away; folded, a down chevron and how many are under it.
function foldKey(view, n, z, lk) {
  const s = (v) => v * z;
  const folded = n.collapsed || n.hidden > 0;
  const w = folded ? 34 : 22;
  const ink = lk.f === "console" ? "#000000" : lk.f ? bar(0) : C.ink;
  const bg = lk.f === "console" ? bar(0) : lk.f ? C.bg : C.chip;
  return div().id(`gfold-${safeId(n.address)}`).absolute().left(s(n.w / 2 - w / 2)).top(s(n.h + 2)).w(s(w)).h(s(14))
    .flex().items_center().justify_center().gap(s(2)).rounded(s(7)).bg(bg).border(1).border_color(lk.f ? bar(0) : C.line).cursor_pointer()
    .hover((x) => x.bg(lk.f ? alpha(bar(0), "44") : C.hover))
    .tooltip(n.collapsed ? `Show the ${n.hidden} below` : n.hidden > 0 ? `${n.hidden} more levels below, not drawn` : "Fold this subtree")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); if (n.collapsed || !n.hidden) toggleFold(view, n.address, cx); })
    .child(svg(folded ? "mods/office/chevron-down.svg" : "mods/office/chevron-up.svg").size(s(10)).text_color(ink))
    .when(folded, (x) => x.child(div().flex_none().font_family(MONO).text_size(ts("xs") * z * 0.85).font_weight(800).text_color(ink).child(String(n.hidden))));
}

function labelEl(l, z, lk) {
  const s = (v) => v * z;
  if (l.kind === "machine") {
    return h_flex().absolute().left(s(l.x)).top(s(l.y)).h(s(24)).items_center().gap(s(6))
      .child(div().flex_none().w(s(8)).h(s(8)).rounded(s(lk.f === "neon" ? 0 : 4)).bg(lk.f ? bar(1) : C.soft))
      .child(text(lk, l.text, "md", z, 800, lk.f ? bar(1) : C.ink));
  }
  const bg = lk.f === "console" ? bar(2) : lk.f ? alpha(bar(0), "22") : C.chip;
  const ink = lk.f === "console" ? "#000000" : lk.f ? bar(0) : C.soft;
  return h_flex().absolute().left(s(l.x)).top(s(l.y)).h(s(18)).px(s(8)).items_center().rounded(s(lk.f === "neon" ? 0 : 9)).bg(bg)
    .when(lk.f === "neon" || lk.f === "crt", (x) => x.border(1).border_color(alpha(bar(0), "77")))
    .child(text(lk, truncate(l.text || "space", 24), "xs", z, 700, ink));
}

export function drawGraph(view, opts = {}) {
  const embedded = opts.embedded === true;
  const d = graphData(view);
  const lk = look();
  const { layout } = d;
  // Fit: the whole graph in the window, never larger than 1:1.
  const z = view.graphFit ? d.fitZ : 1;
  const shown = d.nodes.slice(0, MAX_NODES);
  const shownSet = new Set(shown.map((n) => n.address));
  const lines = edgeBoxes(layout.edges.filter((e) => shownSet.has(e.to)), 1)
    .map((b) => div().absolute().left(b.x * z).top(b.y * z).w(Math.max(1, b.w * z)).h(Math.max(1, b.h * z)).bg(lk.line));
  const canvas = div().relative().flex_none().w(layout.width * z).h(layout.height * z)
    .children(lines)
    .children(layout.labels.map((l) => labelEl(l, z, lk)))
    .children(shown.map((n) => nodeEl(view, n, z, lk)));
  const empty = !d.nodes.length;
  const body = div().id(view.graphFit ? "graph-scroll-fit" : "graph-scroll").flex_1().min_h(0).w_full().overflow_scrollbar()
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_size_change((size, cx) => measured(view, size, cx))
    .child(empty
      ? v_flex().p(20).child(div().text_size(ts("sm")).text_color(C.dim).child("No agents yet."))
      : canvas)
    .when(d.nodes.length > shown.length, (el) => el.child(div().p(12).text_size(ts("xs")).text_color(C.dim).child(`${d.nodes.length - shown.length} more agents not drawn`)));
  const count = `${d.total} agent${d.total === 1 ? "" : "s"} · ${d.desks} desk${d.desks === 1 ? "" : "s"}`;
  const left = [div().flex_none().text_size(ts("xs")).text_color(C.dim).when(!!lk.f, (el) => el.font_family(MONO)).child(lk.upper ? count.toUpperCase() : count)];
  const fitKey = headButton("graph-fit", view.graphFit ? "1:1" : "Fit", view.graphFit ? "Back to full size" : "Fit the whole graph in the window", (cx) => toggleFit(view, cx));
  if (embedded) {
    // The floor's Graph view: the same body on the floor's colour, under a
    // slim bar. Pop out opens the window; the switch in the header leaves.
    const bar2 = h_flex().flex_none().h(30).px(12).gap(8).items_center().bg(C.header).border_b(1).border_color(lk.f ? lk.line : C.line)
      .children(left).child(div().flex_1()).child(fitKey)
      .child(iconButton("graph-popout", "mods/office/popout.svg", "Open in a window", () => openGraphWindow()));
    return v_flex().id("office-graph-view").relative().size_full().bg(C.floor)
      .on_size_change((size, cx) => view.resized(size, cx))
      .child(bar2).child(body)
      // The floor's card for the selected desk, floating over the graph.
      .when(!!opts.card, (el) => el.child(opts.card));
  }
  const right = [
    fitKey,
    iconButton("graph-close", "mods/office/close.svg", "Close", () => view.closeHire()),
  ];
  // Every edge and corner resizes it, as the Threads window does; the scroll
  // area and Fit follow the new size (measured, on_size_change).
  return resizable(view, div().id("office-graph-root").relative().size_full().rounded(10).border(lk.f === "console" ? 0 : 1).border_color(C.line).overflow_hidden()
    .child(threadsFrameView({ id: "office-graph", title: "Agent graph", left, right, body })));
}
