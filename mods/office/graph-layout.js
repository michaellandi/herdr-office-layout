// The Agent Graph's layout: every live agent as a tree, left to right. A desk
// is the root at the left, its helpers in the next column, helpers of helpers
// in the one after.
//
// Pure logic, no drawing (graph.js draws). Two steps:
//   buildForest  Herdr's lists -> groups (machine, then space) of trees.
//   layoutForest trees -> boxes and edges, in unscaled pixels.
//
// The layout is a tidy layered tree turned on its side: each node's subtree
// gets its own range of rows (as tall as its children one under the other, at
// least one node), a parent is centred beside its first and last child, and
// every depth has its own column. Ranges never overlap, so neither do nodes.
// Nothing in it depends on status: children are in the order they started
// (created_ms, then address), so a node that turns busy or needs you never
// moves anyone, and a new helper lands under its siblings, moving only what is
// below it in its own tree (a parent re-centres) and the trees after it.
//
// Later: dashed edges for who talks to whom in Threads. Those would come from
// the thread messages (sender -> each recipient), drawn over the tree without
// moving it: talkEdges() below routes a pair between two placed nodes, and
// graph.js would draw its path as short dashes in the speaker's colour. The
// tree layout stays the only thing that decides positions.

import { childrenOf, DEPTH_CAP } from "./subtree.js";

// Past this many boxes the window would build too much per frame (QuickJS
// has a render budget); the rest are counted, not drawn.
export const MAX_NODES = 160;

// The nodes to draw, and how many are left out (the tail of the list, which is
// parent first, so whole trees from the top stay).
export function capNodes(nodes, max = MAX_NODES) {
  return { shown: nodes.slice(0, max), more: Math.max(0, nodes.length - max) };
}

export const GRAPH = {
  deskW: 168, // a desk's capsule (room for a name, NEEDS YOU and its time)
  helperW: 150, // a helper's capsule
  deskH: 36, // the capsule itself, desks a little taller than helpers
  helperH: 32,
  labelH: 0, // an extra row under every capsule for its #labels (graph.js sets it when any node has labels)
  gapY: 18, // between siblings (the over budget tag sits in it)
  gapX: 58, // between columns (the curves run in it, and the fold key)
  treeGap: 22, // between two desks' trees
  spaceGap: 30, // between spaces of one machine
  bandGap: 36, // between machines
  spaceLabelH: 26,
  machineLabelH: 30,
  pad: 16,
};

const byStart = (a, b) => {
  const ca = Number.isFinite(a.created) ? a.created : Infinity;
  const cb = Number.isFinite(b.created) ? b.created : Infinity;
  if (ca !== cb) return ca - cb;
  return String(a.address).localeCompare(String(b.address));
};

// The machine part of an address ("peerbox/t3" -> "peerbox"), null on this computer.
export const machineOf = (address) => {
  const s = String(address || "");
  const i = s.lastIndexOf("/");
  return i > 0 ? s.slice(0, i) : null;
};

// desks:     [{ address, machine, space, spaceName }] in the order to draw
//            them (space order, then seat): the agents with a pane.
// terminals: terminals() (helpers carry `parent`).
// panes:     panes(), so a helper given its own pane counts as a desk.
// machines:  the machine names in Herdr's order (null = this computer); a
//            machine seen on a desk but not listed goes after them.
// collapsed: Set of addresses whose subtree is folded away.
//
// Returns [{ machine, spaces: [{ id, name, roots: [tree] }] }], this computer
// first. A tree is { address, info, depth, desk, children: [tree], below,
// hidden, collapsed }: `below` counts everything under it, `hidden` what is
// folded away (or cut off past the depth cap). Helpers whose parent is gone
// (started to outlive it) or that sit in a parent loop are roots of their own
// in a "no desk" space on their machine, so nobody live is left out; each
// terminal appears once.
export function buildForest({ desks = [], terminals = [], panes = [], machines = [], collapsed = new Set(), cap = DEPTH_CAP } = {}) {
  const kids = childrenOf(terminals, panes);
  for (const list of kids.values()) list.sort(byStart);
  const byAddress = new Map();
  for (const list of kids.values()) for (const h of list) byAddress.set(h.address, h);
  const seen = new Set();
  const grow = (address, info, depth, desk) => {
    seen.add(address);
    // `all` keeps folded children too (a budget counts them); `children` is what is drawn.
    const node = { address, info, depth, desk, children: [], all: [], below: 0, hidden: 0, collapsed: collapsed.has(address) };
    const list = (kids.get(address) || []).filter((h) => !seen.has(h.address));
    for (const h of list) seen.add(h.address);
    for (const h of list) {
      if (depth + 1 > cap) {
        // Past the cap: counted, not drawn.
        const n = 1 + countBelow(h.address);
        node.below += n;
        node.hidden += n;
        continue;
      }
      const child = grow(h.address, h, depth + 1, false);
      node.below += 1 + child.below;
      node.all.push(child);
      if (node.collapsed) node.hidden += 1 + child.below;
      else node.children.push(child);
    }
    return node;
  };
  // What is below a cut-off node, marked seen so nothing shows twice.
  const countBelow = (address) => {
    let n = 0;
    for (const h of kids.get(address) || []) {
      if (seen.has(h.address)) continue;
      seen.add(h.address);
      n += 1 + countBelow(h.address);
    }
    return n;
  };

  const groups = new Map();
  const group = (machine) => {
    const key = machine || "";
    if (!groups.has(key)) groups.set(key, { machine: machine || null, spaces: new Map() });
    return groups.get(key);
  };
  const spaceIn = (g, id, name) => {
    if (!g.spaces.has(id)) g.spaces.set(id, { id, name: name || "", roots: [] });
    return g.spaces.get(id);
  };

  for (const d of desks) {
    if (!d || !d.address || seen.has(d.address)) continue;
    const tree = grow(d.address, d, 0, true);
    spaceIn(group(d.machine ?? null), d.space || "", d.spaceName).roots.push(tree);
  }

  // Helpers nobody above reaches: a parent that ended, or a loop of parents.
  // Walk up from each to the top of what is live; in a loop, the first
  // started is the top.
  const orphans = [...byAddress.values()].filter((h) => !seen.has(h.address)).sort(byStart);
  for (const h of orphans) {
    if (seen.has(h.address)) continue;
    const path = [];
    const onPath = new Set();
    let cur = h;
    while (cur && !onPath.has(cur.address) && !seen.has(cur.address)) {
      path.push(cur);
      onPath.add(cur.address);
      cur = byAddress.get(cur.parent) || null;
    }
    let top = path[path.length - 1];
    if (cur && onPath.has(cur.address)) {
      const loop = path.slice(path.indexOf(cur));
      top = [...loop].sort(byStart)[0];
    }
    if (!top || seen.has(top.address)) continue;
    const tree = grow(top.address, top, 0, false);
    tree.orphan = true;
    spaceIn(group(machineOf(top.address)), "\u0000none", "no desk").roots.push(tree);
  }

  const order = [null, ...machines.filter((m) => m)];
  const out = [];
  const take = (key) => {
    const g = groups.get(key);
    if (!g) return;
    groups.delete(key);
    out.push({ machine: g.machine, spaces: [...g.spaces.values()] });
  };
  for (const m of order) take(m || "");
  for (const key of [...groups.keys()]) take(key);
  return out;
}

// The left of column `depth`, from the left of its tree.
export function colX(depth, o = GRAPH) {
  return depth === 0 ? 0 : o.deskW + o.gapX + (depth - 1) * (o.helperW + o.gapX);
}
const widthOf = (depth, o) => (depth === 0 ? o.deskW : o.helperW);
const capsuleH = (depth, o) => (depth === 0 ? o.deskH : o.helperH);
// The whole box: the capsule and, when labels are shown, the row under it.
const boxH = (depth, o) => capsuleH(depth, o) + o.labelH;

function measure(node, o) {
  let span = 0;
  for (const c of node.children) span += measure(c, o);
  if (node.children.length) span += o.gapY * (node.children.length - 1);
  node._span = span;
  node._h = Math.max(boxH(node.depth, o), span);
  return node._h;
}

function deepest(node) {
  let d = node.depth;
  for (const c of node.children) d = Math.max(d, deepest(c));
  return d;
}

// Places one tree with its range starting at `top`, its left at `left`.
// Nodes are listed parent first (depth first, in start order), so a cut at the
// first N keeps whole trees from the top and loses only the tail.
function place(node, left, top, o, out, rootAddress) {
  const h = capsuleH(node.depth, o);
  const box = {
    address: node.address,
    x: left + colX(node.depth, o), y: top, w: widthOf(node.depth, o), h: boxH(node.depth, o), pillH: h,
    depth: node.depth, desk: node.desk, root: rootAddress, info: node.info,
    below: node.below, hidden: node.hidden, collapsed: node.collapsed, orphan: !!node.orphan,
  };
  out.nodes.push(box);
  if (node.children.length) {
    let cy = top + (node._h - node._span) / 2;
    const placed = [];
    for (const c of node.children) {
      placed.push(place(c, left, cy, o, out, rootAddress));
      cy += c._h + o.gapY;
    }
    // Centred on the capsules (not the label rows) of the first and last child.
    const ch = capsuleH(placed[0].depth, o);
    box.y = (placed[0].y + placed[placed.length - 1].y + ch) / 2 - h / 2;
    const from = [box.x + box.w, box.y + h / 2];
    for (const c of placed) out.edges.push({ from: node.address, to: c.address, kind: "tree", path: [from, [c.x, c.y + ch / 2]] });
  }
  return box;
}

// Rough width of a label, so a group is never narrower than its name.
const labelW = (text, px = 7) => 24 + String(text || "").length * px;

// forest: buildForest's output. names(machine) gives a machine's label
// (default "This computer" / its name). opts.sizes overrides GRAPH (graph.js
// passes labelH). Returns { nodes, edges, labels, width, height }: nodes
// [{ address, x, y, w, h, pillH, depth, desk, root, info, below, hidden,
// collapsed }], edges [{ from, to, kind: "tree", path }] with path the two ends
// of a curve (the parent's right side, the child's left side), labels
// [{ kind: "machine" | "space", text, x, y, w }]. All in unscaled pixels from
// the top left. A machine is a column of its spaces, each space its trees
// one under the other.
export function layoutForest(forest, opts = {}) {
  const o = { ...GRAPH, ...(opts.sizes || {}) };
  const name = opts.names || ((m) => (m ? m : "This computer"));
  // `across`: machines side by side (a wide window) instead of one under
  // the other.
  const across = opts.across === true;
  const out = { nodes: [], edges: [], labels: [] };
  let x = o.pad;
  let y = o.pad;
  let width = 0;
  let height = 0;
  for (const band of forest || []) {
    const bandLeft = x;
    const bandTop = y;
    const mw = labelW(name(band.machine), 8);
    out.labels.push({ kind: "machine", text: name(band.machine), machine: band.machine, x: bandLeft, y: bandTop, w: mw });
    let cy = bandTop + o.machineLabelH;
    let right = bandLeft + mw;
    for (const sp of band.spaces) {
      if (!sp.roots.length) continue;
      const labelTop = cy;
      let ty = cy + o.spaceLabelH;
      let used = 0;
      for (const root of sp.roots) {
        measure(root, o);
        place(root, bandLeft, ty, o, out, root.address);
        ty += root._h + o.treeGap;
        const d = deepest(root);
        used = Math.max(used, colX(d, o) + widthOf(d, o));
      }
      out.labels.push({ kind: "space", text: sp.name, space: sp.id, x: bandLeft, y: labelTop, w: Math.max(used, labelW(sp.name)) });
      right = Math.max(right, bandLeft + Math.max(used, labelW(sp.name)));
      cy = ty - o.treeGap + o.spaceGap;
    }
    const bottom = cy - o.spaceGap;
    width = Math.max(width, right + o.pad);
    height = Math.max(height, bottom + o.pad);
    if (across) x = right + o.bandGap * 2;
    else y = bottom + o.bandGap;
  }
  return { ...out, width: Math.ceil(width), height: Math.ceil(height) };
}

// Not drawn yet (see the top): a talk edge between two placed nodes, from
// the right of one around to the right of the other through the gutter
// between columns, so it never runs through a box. pairs [{ from, to }];
// pairs with a node not on screen (folded away, gone) are left out.
export function talkEdges(layout, pairs) {
  const at = new Map((layout?.nodes || []).map((n) => [n.address, n]));
  const out = [];
  for (const { from, to } of pairs || []) {
    const a = at.get(from);
    const b = at.get(to);
    if (!a || !b || a === b) continue;
    const ya = a.y + a.pillH / 2;
    const yb = b.y + b.pillH / 2;
    const lane = Math.max(a.x + a.w, b.x + b.w) + GRAPH.gapX / 4;
    out.push({ from, to, kind: "talk", path: [[a.x + a.w, ya], [lane, ya], [lane, yb], [b.x + b.w, yb]] });
  }
  return out;
}

// A desk's budget line (permissions.js treeBudget), the one wording used
// wherever it is drawn (the desk card; the graph's nodes carry no budget
// line, only the over budget tag): "N of M helpers", and
// how many are over when some are; with hiring off "hiring off", and how
// many helpers it has anyway when it has some (all of them are over then).
export function budgetWords(b) {
  if (!b) return "";
  const n = (k) => `${k} helper${k === 1 ? "" : "s"}`;
  if (b.hire === "off") return b.used ? `hiring off · ${n(b.used)}` : "hiring off";
  const over = Array.isArray(b.over) ? b.over.length : 0;
  return `${b.used} of ${n(b.max)}${over ? `, ${over} over` : ""}`;
}
