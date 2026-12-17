// The Agent Graph's layout: every live agent as a tree, desks at the top,
// their helpers below them, helpers of helpers below those.
//
// Pure logic, no drawing (graph.js draws). Two steps:
//   buildForest  Herdr's lists -> groups (machine, then space) of trees.
//   layoutForest trees -> boxes and elbow edges, in unscaled pixels.
//
// The layout is a tidy layered tree: each node's subtree gets its own
// column range (as wide as its children side by side, at least one node),
// a parent is centred over its first and last child, and every depth has its
// own row. Ranges never overlap, so neither do nodes. Nothing in it depends
// on status: children are in the order they started (created_ms, then
// address), so a node that turns busy or needs you never moves anyone, and a
// new helper lands to the right of its siblings, moving only what is right of
// it in its own tree (and the trees after it).
//
// Later: dashed edges for who talks to whom in Threads. Those would come from
// the thread messages (sender -> each recipient), drawn over the tree without
// moving it: talkEdges() below routes a pair between two placed nodes, and
// graph.js would draw its path as short dashes in the speaker's colour. The
// tree layout stays the only thing that decides positions.

import { childrenOf, DEPTH_CAP } from "./subtree.js";

export const GRAPH = {
  nodeW: 140, // every node's box (wide enough for "HIRING OFF · 2 HELPERS" in mono)
  deskH: 96, // a desk row: sprite on a desk, name, status, budget line
  helperH: 74, // a helper row: sprite, name, status
  gapX: 14, // between siblings
  gapY: 36, // between rows (the elbows run in it)
  treeGap: 30, // between two desks' trees
  spaceGap: 44, // between spaces of one machine
  bandGap: 28, // between machines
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

// The top of row `depth`, from the top of its tree.
export function rowTop(depth, o = GRAPH) {
  return depth === 0 ? 0 : o.deskH + o.gapY + (depth - 1) * (o.helperH + o.gapY);
}
const rowHeight = (depth, o) => (depth === 0 ? o.deskH : o.helperH);

function measure(node, o) {
  let span = 0;
  for (const c of node.children) span += measure(c, o);
  if (node.children.length) span += o.gapX * (node.children.length - 1);
  node._span = span;
  node._w = Math.max(o.nodeW, span);
  return node._w;
}

function deepest(node) {
  let d = node.depth;
  for (const c of node.children) d = Math.max(d, deepest(c));
  return d;
}

// Places one tree with its range starting at `left`, its top at `top`.
function place(node, left, top, o, out, rootAddress) {
  const y = top + rowTop(node.depth, o);
  let x;
  if (node.children.length) {
    let cx = left + (node._w - node._span) / 2;
    const placed = [];
    for (const c of node.children) {
      placed.push(place(c, cx, top, o, out, rootAddress));
      cx += c._w + o.gapX;
    }
    const first = placed[0];
    const last = placed[placed.length - 1];
    x = (first.x + last.x) / 2;
    const h = rowHeight(node.depth, o);
    const busY = y + h + o.gapY / 2;
    for (const c of placed) {
      out.edges.push({
        from: node.address,
        to: c.address,
        kind: "tree",
        // Down from the parent, across, down into the child: an elbow.
        path: [[x + o.nodeW / 2, y + h], [x + o.nodeW / 2, busY], [c.x + o.nodeW / 2, busY], [c.x + o.nodeW / 2, c.y]],
      });
    }
  } else {
    x = left + (node._w - o.nodeW) / 2;
  }
  const box = {
    address: node.address,
    x, y, w: o.nodeW, h: rowHeight(node.depth, o),
    depth: node.depth, desk: node.desk, root: rootAddress, info: node.info,
    below: node.below, hidden: node.hidden, collapsed: node.collapsed, orphan: !!node.orphan,
  };
  out.nodes.push(box);
  return box;
}

// Rough width of a label, so a group is never narrower than its name.
const labelW = (text, px = 7) => 24 + String(text || "").length * px;

// forest: buildForest's output. names(machine) gives a machine's label
// (default "This computer" / its name). Returns { nodes, edges, labels,
// width, height }: nodes [{ address, x, y, w, h, depth, desk, root, info,
// below, hidden, collapsed }], edges [{ from, to, kind: "tree", path }] with
// path the elbow's corner points, labels [{ kind: "machine" | "space", text,
// x, y, w }]. All in unscaled pixels from the top left.
export function layoutForest(forest, opts = {}) {
  const o = { ...GRAPH, ...(opts.sizes || {}) };
  const name = opts.names || ((m) => (m ? m : "This computer"));
  // `across`: machines side by side (a wide window) instead of one under
  // the other. Either way a machine's spaces are side by side.
  const across = opts.across === true;
  const out = { nodes: [], edges: [], labels: [] };
  let y = o.pad;
  let left = o.pad;
  let width = 0;
  let height = 0;
  for (const band of forest || []) {
    const bandTop = y;
    const mw = labelW(name(band.machine), 8);
    out.labels.push({ kind: "machine", text: name(band.machine), machine: band.machine, x: left, y: bandTop, w: mw });
    const treesTop = bandTop + o.machineLabelH + o.spaceLabelH;
    let x = left;
    let bottom = treesTop;
    for (const sp of band.spaces) {
      if (!sp.roots.length) continue;
      const spaceLeft = x;
      let tx = x;
      for (const root of sp.roots) {
        measure(root, o);
        place(root, tx, treesTop, o, out, root.address);
        tx += root._w + o.treeGap;
        const d = deepest(root);
        bottom = Math.max(bottom, treesTop + rowTop(d, o) + rowHeight(d, o));
      }
      const used = tx - o.treeGap - spaceLeft;
      const w = Math.max(used, labelW(sp.name));
      out.labels.push({ kind: "space", text: sp.name, space: sp.id, x: spaceLeft, y: bandTop + o.machineLabelH, w });
      x = spaceLeft + w + o.spaceGap;
    }
    const right = Math.max(x - o.spaceGap, left + mw);
    width = Math.max(width, right + o.pad);
    height = Math.max(height, bottom + o.pad);
    if (across) left = right + o.bandGap * 2;
    else y = bottom + o.bandGap;
  }
  return { ...out, width: Math.ceil(width), height: Math.ceil(height) };
}

// The elbows as thin boxes to draw (the helper tree's connector lines are
// boxes too): one per straight piece, each piece once. A parent's stub down
// to the bar is shared by all its children.
export function edgeBoxes(edges, t = 1) {
  const out = [];
  const seen = new Set();
  for (const e of edges || []) {
    const p = e.path || [];
    for (let i = 1; i < p.length; i++) {
      const [x1, y1] = p[i - 1];
      const [x2, y2] = p[i];
      const box = x1 === x2
        ? { x: x1 - t / 2, y: Math.min(y1, y2), w: t, h: Math.abs(y2 - y1) }
        : { x: Math.min(x1, x2), y: y1 - t / 2, w: Math.abs(x2 - x1) + t, h: t };
      if (box.w <= 0 || box.h <= 0) continue;
      const key = `${box.x},${box.y},${box.w},${box.h}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...box, from: e.from, to: e.to, kind: e.kind });
    }
  }
  return out;
}

// Not drawn yet (see the top): a talk edge between two placed nodes, from
// the side of one to the side of the other, routed across the gap between
// rows so it never runs through a box. pairs [{ from, to }]; pairs with a
// node not on screen (folded away, gone) are left out.
export function talkEdges(layout, pairs) {
  const at = new Map((layout?.nodes || []).map((n) => [n.address, n]));
  const out = [];
  for (const { from, to } of pairs || []) {
    const a = at.get(from);
    const b = at.get(to);
    if (!a || !b || a === b) continue;
    const left = a.x <= b.x ? a : b;
    const right = left === a ? b : a;
    const y1 = left.y + left.h / 2;
    const y2 = right.y + right.h / 2;
    const lane = Math.max(left.y + left.h, right.y + right.h) + GRAPH.gapY / 4;
    out.push({ from, to, kind: "talk", path: [[left.x + left.w / 2, y1], [left.x + left.w / 2, lane], [right.x + right.w / 2, lane], [right.x + right.w / 2, y2]] });
  }
  return out;
}

// A desk's budget line, the one wording everywhere it is drawn: "N of M
// helpers" while hiring is on; with hiring off "hiring off", and how many
// helpers it has anyway when it has some.
export function budgetWords(b) {
  if (!b) return "";
  const n = (k) => `${k} helper${k === 1 ? "" : "s"}`;
  if (b.hire === "off") return b.used ? `hiring off · ${n(b.used)}` : "hiring off";
  return `${b.used} of ${n(b.max)}`;
}

// A desk's budget when permissions.js has no tree budget of its own (one
// limit per desk, for every agent below it at any depth, spent oldest first):
// { used, max, hire, over: [addresses] }. `perms` is the desk's settled
// switches; `kept(address)` says the person allowed one.
export function budgetOf(tree, perms, kept = () => false) {
  const all = [];
  const walk = (n) => {
    for (const c of n.all || n.children) {
      all.push(c);
      walk(c);
    }
  };
  walk(tree);
  const counted = all.filter((n) => !kept(n.address)).sort((a, b) => byStart(a.info || a, b.info || b));
  const hire = perms && perms.hire === "helpers" ? "helpers" : "off";
  const max = hire === "off" ? 0 : perms.max;
  // Folded-away agents count too (and can be over); only those cut off past
  // the depth cap have no node here.
  const used = counted.length + Math.max(0, tree.below - all.length);
  return { hire, max, used, over: counted.slice(max).map((n) => n.address) };
}
