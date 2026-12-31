// The Agent Graph: every live agent as a tree. Desks at the top, their
// helpers below, helpers of helpers below those, joined by elbow lines;
// grouped by machine, then space. The layout is graph-layout.js (pure,
// tested); this file only reads Herdr's lists and draws.
//
// Shown two ways: in the floor block's place, when the header's Graph button
// switches the view (shared "office.view"), and in a Herdr window (role
// "graph") from the pop-out in the graph's bar. One window at a time: the
// same key reopens it in place.

import { div, image, svg, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { shared, openOverlay, closeOverlay, props, machines, settings } from "herdr";
import { K } from "./scale.js";
import { agents, spaces, panes, terminals, demoOn, setShared, run } from "./source.js";
import { C, statusOf, officeStatus, art } from "./theme.js";
import { truncate, formatDuration, safeId } from "./text.js";
import { castByIndex, castIndex } from "./identity.js";
import { withShells, personName } from "./people.js";
import { archivedIds } from "./archive.js";
import { violations } from "./permissions.js";
import { buildForest, layoutForest, capNodes } from "./graph-layout.js";
import { parentAddress } from "./subtree.js";
import { readLabels } from "./labels.js";
import { ts, threadsFrameView, iconButton, headButton, frameOf, bar, alpha, MONO, resizable } from "./draw.js";
import { clampGraph } from "./winsize.js";
import { VIEW_DOC } from "./view.js";
import { SPACE_VIEW_DOC, ONE as ONE_SPACE, shownSpace, inView, needsYou, underHidden } from "./spaceview.js";
import { ZOOM_MIN, ZOOM_MAX, clampZoom, clampPan, zoomAt, panBy, wheelZoom, pinchZoom, fitView, stepZoom, pressPan, movePan, cleanView, keptViews, withKeptView } from "./panzoom.js";

const COLLAPSED_DOC = "office.graph.collapsed";
// Zoom and pan, kept per view ("embedded" for the floor block's Graph view,
// "window" for the pop-out) so each reopens where it was left.
const VIEWS_DOC = "office.graph.views";

const FLAG = "#f06a6a";
// The row under a node's status for its #labels (reserved on every node once
// any drawn node has labels), and the room its chips have in a capsule.
export const LABEL_H = 18;
const CHIP_ROOM = 136;
const CHIP_CHARS = 9;
// The layout is flowed as wide as the window would be at this zoom, in steps.
const FLOW_ZOOM = 0.45;
const FLOW_STEP = 120;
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
export function initGraphState(view, cx = null) {
  const saved = shared(COLLAPSED_DOC);
  view.graphCollapsed = new Set(Array.isArray(saved) ? saved.filter((a) => typeof a === "string") : []);
  view.graphSeen = {};
  // Zoom and pan (panzoom.js): the kept view, else none yet, which makes the
  // first draw fit the forest.
  view.graphWhich = view.role === "graph" ? "window" : "embedded";
  view.graphView = cleanView(keptViews(shared(VIEWS_DOC))[view.graphWhich]);
  view.graphPan = null;
  view.graphDirty = false;
  try {
    view.zoomSlider = SliderState.new({ min: ZOOM_MIN * 100, max: ZOOM_MAX * 100, step: 1, value: Math.round((view.graphView?.z || 1) * 100) });
    view.zoomSlider.on("change", (value, cx) => setZoom(view, Number(value) / 100, null, cx, false));
    view.zoomSlider.on("release", (_v, cx) => saveView(view, cx));
  } catch {
    view.zoomSlider = null;
  }
  // A wheel or pinch is kept a moment after it stops.
  if (cx && cx.timer) cx.timer.every(600, (cx2) => graphTick(view, cx2));
}

// Kept in the shared document, at the end of a gesture (a drag's release, a
// slider's release, a button) and a moment after a wheel stops.
function saveView(view, cx) {
  view.graphDirty = false;
  if (!view.graphView) return;
  setShared(VIEWS_DOC, withKeptView(shared(VIEWS_DOC), view.graphWhich, { z: view.graphView.z, x: Math.round(view.graphView.x), y: Math.round(view.graphView.y) }));
  if (cx) cx.notify();
}

// Window pixels per unit of the view: the app's zoom times the office's scale.
function unitOf() {
  let zoom = 1;
  try {
    const z = Number(settings()?.zoom);
    if (Number.isFinite(z) && z > 0.3 && z < 4) zoom = z;
  } catch {
    /* no settings: assume 1 */
  }
  return zoom * K;
}

// The viewport's size in view units, and the forest's at zoom 1.
const boxOf = (view) => ({ w: (view.graphBox?.w || 900) / K, h: (view.graphBox?.h || 500) / K });
const sizeOf = (view) => view.graphSize || { w: 1, h: 1 };

function setView(view, next, cx, save = true) {
  view.graphView = next;
  if (view.zoomSlider) {
    const pct = Math.round(next.z * 100);
    try { if (Math.round(Number(view.zoomSlider.value())) !== pct) view.zoomSlider.set_value(pct); } catch { /* no slider */ }
  }
  if (save) saveView(view, null);
  else view.graphDirty = true;
  if (cx) cx.notify();
}

// To zoom `z`, toward `at` (a viewport point in view units), else its middle.
function setZoom(view, z, at, cx, save = true) {
  const v = view.graphView || { z: 1, x: 0, y: 0 };
  if (Math.abs(clampZoom(z) - v.z) < 0.001) return;
  setView(view, zoomAt(v, z, at, sizeOf(view), boxOf(view)), cx, save);
}

export function fitGraph(view, cx) {
  setView(view, fitView(sizeOf(view), boxOf(view)), cx);
}

// The background: a drag pans (window-level move and release, so it always
// ends, as edgedrag.js does), a double-click fits. Presses on a node stop
// before they get here, so a drag never starts on one.
function pressBackground(view, e, cx) {
  cx.stop_propagation();
  if ((e?.click_count || 1) >= 2) {
    view.graphPan = null;
    fitGraph(view, cx);
    return;
  }
  view.graphPan = pressPan(view.graphView, e);
  cx.notify();
}

function moveBackground(view, e, cx) {
  if (!view.graphPan) return;
  const step = movePan(view.graphPan, e, unitOf(), sizeOf(view), boxOf(view));
  view.graphPan = step.drag;
  if (step.ended) {
    saveView(view, cx);
    return;
  }
  if (step.view) setView(view, step.view, cx, false);
}

// A press on empty graph that did not pan is the graph's "empty floor" click:
// in the floor's place it puts the desk card away, as a click on empty floor does.
function releaseBackground(view, cx) {
  if (!view.graphPan) return;
  const still = !view.graphPan.moved;
  view.graphPan = null;
  saveView(view, cx);
  if (still && view.role === "floor" && view.selected && typeof view.clear === "function") view.clear(cx);
}

// The wheel and the trackpad scroll the view both ways; with Cmd or Ctrl held
// they zoom toward the pointer. A pinch zooms too.
function wheel(view, e, cx) {
  if (!view.graphView) return;
  const u = unitOf();
  const at = e?.local_position ? { x: e.local_position.x / u, y: e.local_position.y / u } : null;
  const m = e?.modifiers || {};
  const next = m.platform || m.control
    ? wheelZoom(view.graphView, (e?.delta?.y || 0) / u, at, sizeOf(view), boxOf(view))
    : panBy(view.graphView, (e?.delta?.x || 0) / u, (e?.delta?.y || 0) / u, sizeOf(view), boxOf(view));
  setView(view, next, cx, false);
}

function pinch(view, e, cx) {
  if (!view.graphView) return;
  const u = unitOf();
  const at = e?.local_position ? { x: e.local_position.x / u, y: e.local_position.y / u } : null;
  setView(view, pinchZoom(view.graphView, e?.delta || 0, at, sizeOf(view), boxOf(view)), cx, false);
}

// The zoom control in the graph's bar: -, a slider, + and the percentage,
// then Fit. In the frame's colours.
function zoomControl(view, lk) {
  const z = view.graphView?.z || 1;
  const pct = `${Math.round(z * 100)}%`;
  const groove = lk.f ? alpha(bar(0), "44") : C.chip;
  const fill = lk.f ? bar(0) : C.soft;
  const knob = lk.f === "console" ? bar(1) : lk.f ? bar(0) : C.ink;
  const slider = view.zoomSlider
    ? stopDown(div().id("graph-zoom-slider").w(96).flex_none().child(Slider.new(view.zoomSlider).child(
      SliderTrack.new(view.zoomSlider).flex().items_center().h(18).w_full().cursor_pointer().child(
        SliderIndicator.new(view.zoomSlider).relative().w_full().h(4).rounded(2).bg(groove)
          .range_style((r) => r.rounded(2).bg(fill))
          .child(SliderThumb.new(view.zoomSlider).size(12).rounded(lk.f === "neon" ? 0 : 6).bg(knob).ml(-6).mt(-4))))))
    : null;
  return h_flex().id("graph-zoom").flex_none().gap(4).items_center()
    .child(headButton("graph-zoom-out", "−", "Zoom out", (cx) => setZoom(view, stepZoom(z, -1), null, cx)))
    .when(!!slider, (el) => el.child(slider))
    .child(headButton("graph-zoom-in", "+", "Zoom in", (cx) => setZoom(view, stepZoom(z, 1), null, cx)))
    .child(div().flex_none().w(40).text_size(ts("xs")).text_color(C.dim).when(lk.mono, (el) => el.font_family(MONO)).child(pct))
    .child(headButton("graph-fit", "Fit", "Fit the whole graph (or double-click the background)", (cx) => fitGraph(view, cx)));
}

const stopDown = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function initGraph(view, cx) {
  initGraphState(view, cx);
  // The window's size, for the resize handles (main.js startSizing).
  const size = shared("office.graphSize");
  view.winSize = clampGraph(size?.w, size?.h);
  view.sizing = null;
  if (cx && cx.timer) cx.timer.every(1000, (cx2) => cx2.notify());
}

// Saves a view changed by the wheel once it has been still for a tick.
function graphTick(view, cx) {
  if (view.graphDirty && !view.graphPan) {
    if (view.graphStill) {
      view.graphStill = false;
      saveView(view, cx);
    } else view.graphStill = true;
  } else view.graphStill = false;
}

function toggleFold(view, address, cx) {
  if (view.graphCollapsed.has(address)) view.graphCollapsed.delete(address);
  else view.graphCollapsed.add(address);
  setShared(COLLAPSED_DOC, [...view.graphCollapsed]);
  if (cx) cx.notify();
}

// Unfolds every folded ancestor of `address` (the rail's chip for an agent
// that is folded away), so it is drawn.
function revealAgent(view, byAddress, address, cx) {
  let at = byAddress.get(address);
  let changed = false;
  for (let i = 0; at && i < 12; i += 1) {
    const up = parentAddress(at);
    if (!up) break;
    if (view.graphCollapsed.delete(up)) changed = true;
    at = byAddress.get(up);
  }
  if (changed) setShared(COLLAPSED_DOC, [...view.graphCollapsed]);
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
  // The same spaces as the floor: the selected one, or all (spaceview.js).
  const shownId = shownSpace(spaceList, shared(SPACE_VIEW_DOC), hidden);
  const everyDesk = withShells(agents(), paneList, spaceList).filter((a) => a && a.address && !hidden.has(a.space));
  const deskList = everyDesk
    .filter((a) => inView(shownId, a.space))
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
  // With one space shown, the helpers of the other spaces' desks are left out
  // too: without their desk they would be drawn as desk-less orphans, and the
  // graph would show every space after all. They still count in the rail (away).
  const offDesks = new Set(everyDesk.filter((a) => !inView(shownId, a.space)).map((a) => a.address));
  const hiddenTerms = underHidden(terms, offDesks);
  const forest = buildForest({ desks, terminals: hiddenTerms.size ? terms.filter((t) => t && !hiddenTerms.has(t.address) && !offDesks.has(t.address)) : terms, panes: paneList, machines: order, collapsed: view.graphCollapsed });
  // The labels each terminal carries (what the floor shows under a name). When
  // a drawn node has any, every node gets a row for them, so rows stay level.
  const labelsOf = new Map(terms.filter((t) => t && t.address).map((t) => [t.address, readLabels(t.labels)]));
  const drawn = [];
  const walkTree = (n) => { drawn.push(n.address); n.children.forEach(walkTree); };
  for (const b of forest) for (const sp of b.spaces) sp.roots.forEach(walkTree);
  const withLabels = drawn.some((a) => (labelsOf.get(a) || []).length > 0);
  const sizes = withLabels ? { labelH: LABEL_H } : undefined;
  // Desks, spaces and machines flow into a strip as wide as the window would
  // be at FLOW_ZOOM (in steps, so a small resize re-flows nothing). Only the
  // window's width decides, never a status or the number of agents, so a new
  // helper moves no tree before it.
  const avail = availOf(view);
  const fitOf = (l) => Math.min(1, avail.w / Math.max(1, l.width), avail.h / Math.max(1, l.height));
  const width = Math.max(FLOW_STEP * 4, Math.round(avail.w / FLOW_ZOOM / FLOW_STEP) * FLOW_STEP);
  const layout = layoutForest(forest, { sizes, width });

  // Hire rules, exactly as the floor reads them (main.js watchHelpers):
  // permissions.js violations for the flags, with the same inputs (the
  // card's records, and every terminal with a pane as a desk), so the graph
  // and the floor agree. The budget line lives on the card, not on a node.
  const grants = demoOn() ? null : shared("office.grants");
  const g = grants && typeof grants === "object" ? grants : null;
  const deskSet = new Set(paneList.map((p) => p && p.terminal).filter(Boolean));
  let flagged = new Map();
  try {
    // The floor's own result when this is the floor's view (worked out once a
    // tick), else worked out here and kept a moment (main.js treeNow).
    // The demo floor has no card records, so every made-up helper would read "not allowed".
    flagged = demoOn() ? new Map() : typeof view.treeNow === "function" ? view.treeNow().violations : violations(terms, g || undefined, { desks: deskSet });
  } catch {
    flagged = new Map();
  }
  const byAddress = new Map(terms.filter((t) => t && t.address).map((t) => [t.address, t]));

  const nodes = layout.nodes.map((n) => {
    if (n.desk) {
      const d = n.info;
      return { ...n, name: d.name, cast: d.cast, status: d.status, command: null, ms: d.ms, labels: labelsOf.get(n.address) || [] };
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
  // Agents folded away (not drawn): their status still counts in a desk's
  // strip and the rail lists them when they need you.
  const shownAt = new Set(nodes.map((n) => n.address));
  const folded = new Map();
  for (const t of terms) {
    if (!t || !t.address || shownAt.has(t.address)) continue;
    const status = t.status ? officeStatus(t.status) : "shell";
    const info = helpers[t.address] || {};
    folded.set(t.address, { address: t.address, desk: false, status, command: info.command || null, name: info.name || t.name || t.program?.name || t.address });
  }
  // What needs you in the spaces not drawn: the rail lists every space either way.
  const away = shownId == null ? [] : needsYou(everyDesk.map((a) => {
    const cast = castByIndex(Number.isInteger(casts[a.address]) ? casts[a.address] : castIndex(a.address));
    return { address: a.address, space: a.space, status: a.status === "shell" ? "shell" : officeStatus(a.status), name: personName(a, paneOf.get(a.address), cast) };
  }), terms).filter((n) => n.space !== shownId).map((n) => ({ ...n, name: (helpers[n.address] || {}).name || n.name, away: spaceAt.get(n.space)?.s.name || "space" }));
  // Everyone live, folded or not.
  const total = layout.nodes.reduce((n, x) => n + 1 + (x.hidden || 0), 0);
  return { layout, nodes, folded, byAddress, away, desks: desks.length, total, fitZ: Math.max(0.3, fitOf(layout)) };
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
  if (f === "console") return { f, mono: false, upper: true, line, desk: { bg: "#000000", border: bar(0), width: 2 }, helper: { bg: "#000000", border: alpha(bar(1), "cc"), width: 1 } };
  if (f === "neon") return { f, mono: true, upper: true, line, desk: { bg: C.card, border: bar(1), width: 2 }, helper: { bg: C.card, border: alpha(bar(0), "99"), width: 1 } };
  if (f === "crt") return { f, mono: true, upper: true, line, desk: { bg: "#0c0903", border: bar(0), width: 2 }, helper: { bg: "#0c0903", border: alpha(bar(0), "77"), width: 1 } };
  return { f, mono: false, upper: false, line, desk: { bg: C.card, border: C.soft, width: 2 }, helper: { bg: C.card, border: C.line, width: 1 } };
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
  return h_flex().absolute().left(0).top(s(n.pillH + 3)).w(s(n.w)).justify_center().items_center().gap(s(3))
    .children(fit.words.map((w) => chip(w)))
    .when(fit.more > 0, (r) => r.child(chip(`+${fit.more}`, rest)));
}

// A hire flag that is about the budget (permissions.js reasons: "over its
// parent's limit of 3", "over the tree's limit of 3", "more than 6 levels
// below its desk"), not about hiring being off.
const overBudget = (reason) => /limit|levels below/.test(String(reason || ""));

// One agent, a capsule: its floor sprite in a ring of its status colour, its
// name, and the status word with how long. A desk is a little taller and wider
// and has the heavier frame. A node over the budget, or started against the
// hire rules, gets a red frame and a tag. A node that needs you has a soft glow
// round its ring that pulses (natively: the loop runs without a render).
function nodeEl(view, n, z, lk) {
  const s = (v) => v * z;
  const st = stateOf(n.status, n.command);
  const hot = st.word === "NEEDS YOU";
  // Status-first paint: NEEDS YOU is loud (tinted fill, status frame), done,
  // idle and shell are quiet (dimmed face). Paint only: nothing moves.
  const quiet = st.word === "DONE" || st.word === "IDLE" || st.word === "SHELL";
  const frame0 = n.desk ? lk.desk : lk.helper;
  const frame = hot ? { ...frame0, bg: alpha(st.color, "26"), border: st.color, width: 2 } : frame0;
  const ph = n.pillH;
  const r = lk.f === "neon" ? 0 : lk.f === "crt" ? 5 : ph / 2;
  const d = n.desk ? 28 : 24;
  const k = d / 24;
  const ringR = lk.f === "neon" ? 0 : d / 2;
  const ringL = n.desk ? 6 : 5;
  const ringT = (ph - d) / 2;
  const textL = ringL + d + 7;
  const tip = `${n.name} · ${st.word.toLowerCase()} for ${formatDuration(n.ms) || "0s"}${n.flag ? ` · not allowed: ${n.flag}` : ""}`;
  let el = div().id(`gn-${safeId(n.address)}`).absolute().left(s(n.x)).top(s(n.y)).w(s(n.w)).h(s(ph)).cursor_pointer()
    .rounded(s(r)).bg(frame.bg).border(n.flag ? 2 : frame.width).border_color(n.flag ? FLAG : frame.border)
    .when(!lk.f || lk.f === "console", (x) => (n.desk ? x.shadow_md() : x.shadow_sm()))
    .hover((x) => x.bg(lk.f ? alpha(bar(0), "22") : C.hover))
    .tooltip(tip)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => clickNode(view, n, e, cx));
  if (hot) {
    const g = 4;
    el = el.child(div().absolute().left(s(ringL - g)).top(s(ringT - g)).w(s(d + g * 2)).h(s(d + g * 2)).rounded(s(lk.f === "neon" ? 0 : (d + g * 2) / 2))
      .bg(alpha(st.color, "33")).loop("opacity", { from: 1, to: 0.3, period: 2200 }));
  }
  el = el.child(div().absolute().left(s(ringL)).top(s(ringT)).w(s(d)).h(s(d)).rounded(s(ringR)).border(2).border_color(st.color).bg(alpha(st.color, "1a")))
    .child(image(art(`${n.cast}-${st.pose}`)).absolute().left(s(ringL + d / 2 - 8 * k)).top(s(ringT + d / 2 - 9.2 * k)).w(s(16 * k)).h(s(18.5 * k))
      .opacity(quiet ? 0.5 : 1))
    .child(v_flex().absolute().left(s(textL)).top(0).h(s(ph - (n.flag ? 4 : n.desk ? 4 : 2))).justify_center().when(quiet, (x) => x.opacity(0.6))
      .child(text(lk, truncate(n.name, n.desk ? 16 : 15), "xs", z, 800, lk.f ? bar(0) : C.ink))
      .child(h_flex().items_center().gap(s(3))
        .child(text(lk, st.word, "xs", z * 0.85, 800, st.color))
        .child(text(lk, shortFor(n.ms), "xs", z * 0.85, 400, C.dim))));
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

// The fold toggle on a node with helpers, just right of the capsule (in the
// gap before the curves, never over the node's text, in every frame; GPUI
// paints a filled console pill over whatever it overlaps): a left chevron folds
// the subtree away; folded, a right chevron and how many are under it.
function foldKey(view, n, z, lk) {
  const s = (v) => v * z;
  const folded = n.collapsed || n.hidden > 0;
  const w = folded ? 34 : 22;
  const ink = lk.f === "console" ? "#000000" : lk.f ? bar(0) : C.ink;
  const bg = lk.f === "console" ? bar(0) : lk.f ? C.bg : C.chip;
  return div().id(`gfold-${safeId(n.address)}`).absolute().left(s(n.w + 4)).top(s(n.pillH / 2 - 7)).w(s(w)).h(s(14))
    .flex().items_center().justify_center().gap(s(2)).rounded(s(lk.f === "neon" ? 0 : 7)).bg(bg).border(1).border_color(lk.f ? bar(0) : C.line).cursor_pointer()
    .hover((x) => x.bg(lk.f ? alpha(bar(0), "44") : C.hover))
    .tooltip(n.collapsed ? `Show the ${n.hidden} below` : n.hidden > 0 ? `${n.hidden} more levels below, not drawn` : "Fold this subtree")
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); if (n.collapsed || !n.hidden) toggleFold(view, n.address, cx); })
    .child(svg(folded ? "mods/office/assets/icons/chevron-right.svg" : "mods/office/assets/icons/chevron-left.svg").size(s(10)).text_color(ink))
    .when(folded, (x) => x.child(div().flex_none().font_family(MONO).text_size(ts("xs") * z * 0.85).font_weight(800).text_color(ink).child(String(n.hidden))));
}

// The edges: straight lines. A comb's bus and drops in one neutral colour, the
// stub into each child in the child's status colour (dimmer for done, idle
// and shell). One native path element per colour for the whole forest, so the
// cost is the number of status colours (at most seven), not the number of
// edges. Path coordinates are window pixels, so they take
// K as well as the zoom; a box's are in the office's units (K each).
function edgeLayer(layout, nodes, shownSet, z) {
  const zp = z * K;
  const at = new Map(nodes.map((n) => [n.address, n]));
  const groups = new Map();
  const put = (color, path) => {
    if (!groups.has(color)) groups.set(color, []);
    groups.get(color).push(path);
  };
  for (const e of layout.edges) {
    if (!shownSet.has(e.to)) continue;
    // A comb's shared runs (the bus and its drops): one neutral colour.
    if (e.kind === "bus") {
      put(alpha(C.dim, "88"), e.path);
      continue;
    }
    const child = at.get(e.to);
    if (!child) continue;
    const quiet = child.status === "done" || child.status === "idle" || child.status === "shell";
    put(alpha(statusOf(child.status).fg, quiet ? "66" : "dd"), e.path);
  }
  const W = layout.width * z;
  const H = layout.height * z;
  return [...groups].map(([color, paths]) => {
    const pb = PathBuilder.stroke(Math.max(1, 1.6 * zp));
    for (const [[x0, y0], [x1, y1]] of paths) pb.move_to(x0 * zp, y0 * zp).line_to(x1 * zp, y1 * zp);
    return window.paint_path(pb.build(), color).absolute().left(0).top(0).w(W).h(H);
  });
}

const COUNT_WORDS = [["blocked", "need you"], ["working", "busy"], ["done", "done"], ["idle", "idle"], ["shell", "shell"]];
const bucket = (st) => (st.word === "NEEDS YOU" ? "blocked" : st.word === "BUSY" ? "working" : st.word === "DONE" ? "done" : st.word === "SHELL" ? "shell" : "idle");

// A desk's status strip, under its capsule: a dot per agent under it in tree
// order (folded ones too) and the counts, which cover everyone. The slots are
// the layout's; only the paint follows status. Its tooltip says it in words.
function stripEl(strip, statusAt, z, lk) {
  const s = (v) => v * z;
  const counts = {};
  for (const a of strip.addresses) {
    const k = bucket(statusAt.get(a) || stateOf("idle"));
    counts[k] = (counts[k] || 0) + 1;
  }
  const dots = strip.addresses.map((a, i) => {
    const st = statusAt.get(a) || stateOf("idle");
    const k = bucket(st);
    const r = k === "blocked" ? 9 : 6;
    const col = i % strip.dotsPerRow;
    const row = Math.floor(i / strip.dotsPerRow);
    return div().absolute().left(s(col * strip.dot + (strip.dot - r) / 2)).top(s(row * strip.dot + (strip.dot - r) / 2)).w(s(r)).h(s(r)).rounded(s(r / 2))
      .bg(st.color).opacity(k === "blocked" || k === "working" ? 1 : 0.45);
  });
  const rows = Math.ceil(strip.addresses.length / strip.dotsPerRow);
  const parts = COUNT_WORDS.filter(([k]) => counts[k]).map(([k, w]) => ({ k, label: `${counts[k]} ${w}` }));
  const tip = parts.length ? `${parts.map((p) => p.label).join(", ")} under this desk` : "";
  return div().id(`gstrip-${safeId(strip.desk)}`).absolute().left(s(strip.x)).top(s(strip.y)).w(s(strip.w)).h(s(strip.h)).tooltip(tip)
    .children(dots)
    .child(h_flex().absolute().left(0).top(s(rows * strip.dot + 2)).w(s(strip.w)).h(s(24)).overflow_hidden().flex_wrap()
      .children(parts.map(({ k, label }) => text(lk, label, "xs", z * 0.85, k === "blocked" ? 800 : 500, k === "blocked" ? stateOf("blocked").color : alpha(statusOf(k).fg, k === "working" ? "ff" : "bb")).mr(s(6)))));
}

// The needs-you rail: every agent that needs you, in tree (start) order, as a
// chip; a click does what a click on the agent does (one that is folded away
// is unfolded first). Its height is fixed, so nothing moves when one turns up.
function railEl(view, rail, list, byAddress, z, lk) {
  const s = (v) => v * z;
  const amber = stateOf("blocked").color;
  const room = rail.w - 140;
  let used = 0;
  const shown = [];
  for (const n of list) {
    const label = truncate(n.away ? `${n.name} · ${n.away}` : n.desk || !n.deskName ? n.name : `${n.name} · ${n.deskName}`, 28);
    const w = 30 + label.length * 6.4;
    if (used + w > room) break;
    used += w + 6;
    shown.push({ n, label });
  }
  const more = list.length - shown.length;
  const press = (n, e, cx) => {
    cx.stop_propagation();
    // In a space not drawn: show that space (the floor follows), then it is on the graph.
    if (n.away) {
      setShared(SPACE_VIEW_DOC, ONE_SPACE);
      run("space.select", { id: n.space });
      if (cx) cx.notify();
      return;
    }
    if (n.folded) revealAgent(view, byAddress, n.address, cx);
    else clickNode(view, n, e, cx);
  };
  return h_flex().absolute().left(s(rail.x)).top(s(rail.y)).w(s(rail.w)).h(s(rail.h)).px(s(12)).gap(s(6)).items_center()
    .rounded(s(lk.f === "neon" ? 0 : rail.h / 2)).bg(lk.f ? C.bg : C.card).border(1).border_color(list.length ? alpha(amber, "99") : C.line)
    .child(div().flex_none().w(s(96)).child(text(lk, list.length ? `${list.length} need${list.length === 1 ? "s" : ""} you` : "Nothing needs you", "xs", z, 800, list.length ? amber : C.dim)))
    .children(shown.map(({ n, label }) => h_flex().id(`grail-${safeId(n.address)}`).flex_none().h(s(rail.h - 10)).px(s(8)).gap(s(5)).items_center().rounded(s(lk.f === "neon" ? 0 : (rail.h - 10) / 2))
      .bg(alpha(amber, "26")).border(1).border_color(amber).cursor_pointer()
      .tooltip(n.away ? `${n.name} needs you in ${n.away}: show that space` : n.folded ? `${n.name} is folded away: show it` : `${n.name} needs you`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((e, cx) => press(n, e, cx))
      .child(div().flex_none().w(s(7)).h(s(7)).rounded(s(3.5)).bg(amber))
      .child(text(lk, label, "xs", z * 0.9, 700, lk.f ? bar(0) : C.ink))))
    .when(more > 0, (el) => el.child(text(lk, `+${more}`, "xs", z * 0.9, 800, amber)));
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

// The pop-out moves the graph into its window: the window opens and the floor
// block goes back to the office. A desk card open over the graph is put away
// with it. Closing the window leaves the floor as it is; the header's Graph
// button still shows the graph there too, when asked.
function popOutGraph(view, cx) {
  openGraphWindow();
  setShared(VIEW_DOC, "office");
  if (view.selected && typeof view.clear === "function") view.clear(cx);
  else if (cx) cx.notify();
}

export function drawGraph(view, opts = {}) {
  const embedded = opts.embedded === true;
  const d = graphData(view);
  const lk = look();
  const { layout } = d;
  // Zoom and pan (panzoom.js). The first draw with a measured viewport fits
  // the forest; after that the view is only kept inside the forest's bounds
  // as it grows or shrinks, so a new agent never moves it.
  view.graphSize = { w: layout.width, h: layout.height };
  if (!view.graphView && view.graphBox) view.graphView = fitView(view.graphSize, boxOf(view));
  if (view.graphView) view.graphView = clampPan(view.graphView, view.graphSize, boxOf(view));
  const vw = view.graphView || { z: 1, x: 0, y: 0 };
  const z = vw.z;
  const { shown, more } = capNodes(d.nodes);
  const shownSet = new Set(shown.map((n) => n.address));
  const lines = edgeLayer(layout, d.nodes, shownSet, z);
  // Status per agent (drawn or folded away) for the strips and the rail; the
  // rail lists, in tree order, every desk and helper that needs you.
  const statusAt = new Map(d.nodes.map((n) => [n.address, stateOf(n.status, n.command)]));
  for (const [a, f] of d.folded) statusAt.set(a, stateOf(f.status, f.command));
  const nodeAt = new Map(d.nodes.map((n) => [n.address, n]));
  const hotList = [];
  for (const dn of d.nodes.filter((n) => n.depth === 0)) {
    const strip = layout.strips.find((x) => x.desk === dn.address);
    for (const a of [dn.address, ...(strip ? strip.addresses : [])]) {
      if (statusAt.get(a)?.word !== "NEEDS YOU") continue;
      const n = nodeAt.get(a);
      if (n) hotList.push({ ...n, deskName: a === dn.address ? null : dn.name });
      else if (d.folded.has(a)) hotList.push({ ...d.folded.get(a), folded: true, deskName: dn.name });
    }
  }
  for (const n of d.away) hotList.push(n);
  const canvas = div().absolute().left(-vw.x).top(-vw.y).w(layout.width * z).h(layout.height * z)
    .children(lines)
    .children(layout.strips.map((st) => stripEl(st, statusAt, z, lk)))
    .when(!!layout.rail, (el) => el.child(railEl(view, layout.rail, hotList, d.byAddress, z, lk)))
    .children(layout.labels.map((l) => labelEl(l, z, lk)))
    .children(shown.map((n) => nodeEl(view, n, z, lk)));
  const empty = !d.nodes.length;
  // The viewport: no scroll container (its content would scroll only inside
  // GPUI and the pan could not be kept, fitted or zoomed toward a point); the
  // drawing is placed at -pan and everything else is the handlers below.
  const body = div().id("graph-viewport").relative().flex_1().min_h(0).w_full().overflow_hidden()
    .when(!!view.graphPan, (el) => el.cursor_grabbing())
    .when(!view.graphPan, (el) => el.cursor_grab())
    .on_mouse_down("left", (e, cx) => pressBackground(view, e, cx))
    .on_window_mouse_move((e, cx) => moveBackground(view, e, cx))
    .on_window_mouse_up("left", (_e, cx) => releaseBackground(view, cx))
    .on_scroll_wheel((e, cx) => wheel(view, e, cx))
    .on_pinch((e, cx) => pinch(view, e, cx))
    .on_size_change((size, cx) => measured(view, size, cx))
    .child(empty
      ? v_flex().p(20).child(div().text_size(ts("sm")).text_color(C.dim).child("No agents yet."))
      : canvas)
    .when(more > 0, (el) => el.child(div().absolute().left(12).bottom(8).text_size(ts("xs")).text_color(C.dim).child(`${more} more agents not drawn`)));
  const count = `${d.total} agent${d.total === 1 ? "" : "s"} · ${d.desks} desk${d.desks === 1 ? "" : "s"}`;
  const left = [div().flex_none().text_size(ts("xs")).text_color(C.dim).when(!!lk.f, (el) => el.font_family(MONO)).child(lk.upper ? count.toUpperCase() : count)];
  const fitKey = zoomControl(view, lk);
  if (embedded) {
    // The floor's Graph view: the same body on the floor's colour, under a
    // slim bar. Pop out opens the window; the switch in the header leaves.
    const bar2 = h_flex().flex_none().h(30).px(12).gap(8).items_center().bg(C.header).border_b(1).border_color(lk.f ? lk.line : C.line)
      .children(left).child(div().flex_1()).child(fitKey)
      .child(iconButton("graph-popout", "mods/office/assets/icons/popout.svg", "Move to a window", (cx) => popOutGraph(view, cx)));
    return (opts.keys ? opts.keys(v_flex().id("office-graph-view")) : v_flex().id("office-graph-view")).relative().size_full().bg(C.floor)
      .on_size_change((size, cx) => view.resized(size, cx))
      .child(bar2).child(body)
      // The floor's card for the selected desk, floating over the graph.
      .when(!!opts.card, (el) => el.child(opts.card));
  }
  const right = [
    fitKey,
    iconButton("graph-close", "mods/office/assets/icons/close.svg", "Close", () => view.closeHire()),
  ];
  // Every edge and corner resizes it, as the Threads window does; the
  // viewport and Fit follow the new size (measured, on_size_change).
  return resizable(view, div().id("office-graph-root").relative().size_full().rounded(10).border(lk.f === "console" ? 0 : 1).border_color(C.line).overflow_hidden()
    .child(threadsFrameView({ id: "office-graph", title: "Agent graph", left, right, body })));
}
