// The Agent Graph's layout: every live agent as a tree, left to right. A desk
// is the root at the left; its helpers stand in a grid right of it (1 to 4
// columns by how many there are), and a helper's own helpers hang below it,
// indented. Edges are a comb: one neutral bus along the top of the grid, a
// drop per column, and a short stub in the child's status colour into each
// child.
//
// Pure logic, no drawing (graph.js draws). Two steps:
//   buildForest  Herdr's lists -> groups (machine, then space) of trees.
//   layoutForest trees -> boxes, edges, strips and a rail, in unscaled pixels.
//
// Desks of a space sit side by side, spaces and machines flow after them, all
// packed into a strip as wide as the window (opts.width), so a wide fan-out
// makes a block, not a column. Nothing in it depends on status. Children are
// in the order they started (created_ms, then address), so a node that turns
// busy or needs you never moves anyone. A new helper changes only its own
// tree's block and what flows after it; with a fixed width no earlier tree
// moves. Each desk with anyone under it reserves a status strip (a slot per
// agent and two lines of counts, sized by how many agents, never by status),
// and a rail of fixed height at the top is where graph.js lists what needs you.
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
  gapX: 58, // between columns (the bus drops run in it, and the fold key)
  indent: 28, // a helper's helpers hang below it, this far right of it
  drop: 16, // a grid column's drop line, this far left of the column
  busGap: 22, // from the bus down to a multi-column grid's first row (the over budget tag sits in it)
  flowGapX: 44, // between trees and spaces side by side
  flowGapY: 26, // between rows of them
  stripGap: 8, // a desk's capsule to its status strip
  stripW: 168, // the strip is as wide as the desk
  dot: 10, // one status dot's slot
  dotsPerRow: 16,
  stripDots: 64, // dots drawn per desk (the counts cover everyone)
  stripTextH: 26, // two lines of counts
  railH: 30, // the needs-you rail at the top
  railGap: 14,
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

// One drawn node of buildForest and what is below it. Functions of the module
// handed what they need (`ctx`: kids, seen, collapsed, cap), not inner ones
// that call themselves: Herdr's script engine never frees reference cycles,
// and a recursive inner function is one (subtree.js descendants says more).
function grow(ctx, address, info, depth, desk) {
  const { kids, seen, collapsed, cap } = ctx;
  seen.add(address);
  // `all` keeps folded children too (a budget counts them); `children` is what is drawn.
  const node = { address, info, depth, desk, children: [], all: [], below: 0, hidden: 0, collapsed: collapsed.has(address) };
  const list = (kids.get(address) || []).filter((h) => !seen.has(h.address));
  for (const h of list) seen.add(h.address);
  for (const h of list) {
    if (depth + 1 > cap) {
      // Past the cap: counted, not drawn.
      const n = 1 + countBelow(ctx, h.address);
      node.below += n;
      node.hidden += n;
      continue;
    }
    const child = grow(ctx, h.address, h, depth + 1, false);
    node.below += 1 + child.below;
    node.all.push(child);
    if (node.collapsed) node.hidden += 1 + child.below;
    else node.children.push(child);
  }
  return node;
}

// What is below a cut-off node, marked seen so nothing shows twice.
function countBelow(ctx, address) {
  let n = 0;
  for (const h of ctx.kids.get(address) || []) {
    if (ctx.seen.has(h.address)) continue;
    ctx.seen.add(h.address);
    n += 1 + countBelow(ctx, h.address);
  }
  return n;
}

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
  const ctx = { kids, seen, collapsed, cap };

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
    const tree = grow(ctx, d.address, d, 0, true);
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
    const tree = grow(ctx, top.address, top, 0, false);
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

// The width of a node, the height of its capsule, and its whole box (the
// capsule and, when labels are shown, the row under it).
const widthOf = (depth, o) => (depth === 0 ? o.deskW : o.helperW);
const pillOf = (depth, o) => (depth === 0 ? o.deskH : o.helperH);
const boxOf = (depth, o) => pillOf(depth, o) + o.labelH;

// How many grid columns a fan-out of n helpers gets: 1 to 3 one column, up to
// 6 two, up to 10 three, more four. Only the count decides, so a new helper
// changes its own parent's grid and nobody else's.
export function fixedCols(n) {
  if (n <= 3) return 1;
  if (n <= 6) return 2;
  if (n <= 10) return 3;
  return 4;
}

// Every agent under a node in tree order, folded ones included (`all`), so a
// desk's strip is the same slots whether or not anything is folded.
export function agentsUnder(node, out = []) {
  for (const c of node.all) {
    out.push(c.address);
    agentsUnder(c, out);
  }
  return out;
}

// A node's block: its size and put(x, y, out), which places it and everything
// under it. A desk puts its helpers in a grid to its right (a comb: one bus
// along the top, a drop per column, a stub into each child); a helper's own
// helpers hang below it, indented.
function block(node, o, ctx) {
  const w0 = widthOf(node.depth, o);
  const p0 = pillOf(node.depth, o);
  const h0 = boxOf(node.depth, o);
  const kids = node.children.map((c) => block(c, o, ctx));
  const root = ctx.root;
  const box = (x, y) => ({
    address: node.address, x, y, w: w0, h: h0, pillH: p0, depth: node.depth, desk: node.desk, root, info: node.info,
    below: node.below, hidden: node.hidden, collapsed: node.collapsed, orphan: !!node.orphan,
  });
  // A desk with anyone under it (folded too) gets a status strip under its
  // capsule: a slot per agent and two lines of counts. Its size follows the
  // number of agents only, never a status.
  const addresses = node.desk ? agentsUnder(node).slice(0, o.stripDots) : [];
  const strip = addresses.length
    ? { w: o.stripW, h: Math.ceil(addresses.length / o.dotsPerRow) * o.dot + o.stripTextH, dotsPerRow: o.dotsPerRow, dot: o.dot, addresses }
    : null;
  const stripBelow = strip ? o.stripGap + strip.h : 0;
  const putStrip = (x, y, out) => {
    if (strip) out.strips.push({ desk: node.address, x, y: y + h0 + o.stripGap, ...strip });
  };
  if (!kids.length) {
    return { w: Math.max(w0, strip ? strip.w : 0), h: h0 + stripBelow, put: (x, y, out) => { out.nodes.push(box(x, y)); putStrip(x, y, out); } };
  }

  if (node.depth > 0) {
    let h = h0;
    let w = w0;
    for (const k of kids) { h += o.gapY + k.h; w = Math.max(w, o.indent + k.w); }
    return {
      w, h,
      put(x, y, out) {
        out.nodes.push(box(x, y));
        const dx = x + 14;
        let cy = y + h0 + o.gapY;
        let last = y + p0;
        for (const k of kids) {
          const at = out.nodes.length;
          k.put(x + o.indent, cy, out);
          const kid = out.nodes[at];
          const m = cy + pillOf(kid.depth, o) / 2;
          out.edges.push({ from: node.address, to: kid.address, kind: "tree", path: [[dx, m], [kid.x, m]] });
          last = m;
          cy += k.h + o.gapY;
        }
        out.edges.push({ from: node.address, to: node.address, kind: "bus", path: [[dx, y + p0], [dx, last]] });
      },
    };
  }

  // The desk's grid: child i goes in column i % cols (start order, row by
  // row), and each column stacks on its own, so a tall cell only pushes down
  // its own column.
  const cols = fixedCols(kids.length);
  const colW = Array(cols).fill(0);
  const colH = Array(cols).fill(-o.gapY);
  const cellY = [];
  kids.forEach((k, i) => {
    const c = i % cols;
    colH[c] += o.gapY;
    cellY.push(colH[c]);
    colH[c] += k.h;
    colW[c] = Math.max(colW[c], k.w);
  });
  const kp = pillOf(1, o);
  // One column: the first child level with the desk. More: below the bus.
  const top = cols === 1 ? p0 / 2 - kp / 2 : p0 / 2 + o.busGap;
  const gw = colW.reduce((a, b) => a + b, 0) + o.gapX * (cols - 1);
  const gh = Math.max(...colH);
  const lift = Math.min(0, top); // a desk is taller than a helper
  const gridTop = top - lift;
  return {
    w: Math.max(w0 + o.gapX + gw, strip ? strip.w : 0),
    h: Math.max(h0 - lift + stripBelow, gridTop + gh),
    put(x, y, out) {
      const ny = y - lift;
      out.nodes.push(box(x, ny));
      putStrip(x, ny, out);
      const busY = ny + p0 / 2;
      const colX = [];
      let cx = x + w0 + o.gapX;
      for (const cw of colW) { colX.push(cx); cx += cw + o.gapX; }
      const dropX = (c) => colX[c] - (cols === 1 ? o.gapX / 2 : o.drop);
      const lastMid = Array(cols).fill(busY);
      kids.forEach((k, i) => {
        const c = i % cols;
        const at = out.nodes.length;
        k.put(colX[c], y + gridTop + cellY[i], out);
        const kid = out.nodes[at];
        const m = kid.y + kp / 2;
        out.edges.push({ from: node.address, to: kid.address, kind: "tree", path: [[dropX(c), m], [kid.x, m]] });
        lastMid[c] = Math.max(lastMid[c], m);
      });
      const used = Math.min(cols, kids.length);
      out.edges.push({ from: node.address, to: node.address, kind: "bus", path: [[x + w0, busY], [dropX(used - 1), busY]] });
      for (let c = 0; c < used; c += 1) {
        if (lastMid[c] > busY) out.edges.push({ from: node.address, to: node.address, kind: "bus", path: [[dropX(c), busY], [dropX(c), lastMid[c]]] });
      }
    },
  };
}

// Packs items [{ w, h, put }] in order into a strip `width` wide: each goes at
// the highest spot it fits (then the leftmost), never above an earlier item it
// would overlap, so a small item fills the hole beside a big one.
function flow(items, width, gx, gy) {
  const placed = [];
  const at = [];
  let w = 0;
  let h = 0;
  for (const it of items) {
    const xs = [0, ...placed.map((p) => p.x + p.w + gx)].filter((x) => x === 0 || x + it.w <= width);
    let best = null;
    for (const x of xs) {
      let y = 0;
      for (const p of placed) if (x < p.x + p.w + gx && p.x < x + it.w + gx) y = Math.max(y, p.y + p.h + gy);
      if (!best || y < best.y || (y === best.y && x < best.x)) best = { x, y };
    }
    placed.push({ x: best.x, y: best.y, w: it.w, h: it.h });
    at.push({ it, x: best.x, y: best.y });
    w = Math.max(w, best.x + it.w);
    h = Math.max(h, best.y + it.h);
  }
  return { w, h, at };
}

// Rough width of a label, so a group is never narrower than its name.
const labelW = (text, px = 7) => 24 + String(text || "").length * px;

// forest: buildForest's output. names(machine) gives a machine's label
// (default "This computer" / its name). opts.sizes overrides GRAPH (graph.js
// passes labelH). opts.width is the strip, in layout pixels, that desks,
// spaces and machines flow into: graph.js gives the window's width, so only a
// resize can re-flow anything. Without it the strip is the narrowest whose
// shape is nearest opts.aspect (wide:tall, default 1.6): a content-driven
// width, so for fixtures and tools, not for the window.
// Returns { nodes, edges, labels, strips, rail, width, height }, in unscaled
// pixels from the top left: nodes [{ address, x, y, w, h, pillH, depth, desk,
// root, info, below, hidden, collapsed, orphan }], edges [{ from, to, kind,
// path }] (kind "tree": the short stub into a child; kind "bus": a shared
// run of a comb, drawn in one neutral colour), labels [{ kind: "machine" |
// "space", text, x, y, w }], strips [{ desk, x, y, w, h, dot, dotsPerRow,
// addresses }] (one per desk with anyone under it) and the needs-you rail
// { x, y, w, h } (null with no desks).
export function layoutForest(forest, opts = {}) {
  const o = { ...GRAPH, ...(opts.sizes || {}) };
  const name = opts.names || ((m) => (m ? m : "This computer"));
  const aspect = Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : 1.6;
  // Blocks, inside out: trees, then spaces (a label and its trees flowing),
  // then machines.
  const trees = new Map();
  let widest = 0;
  let total = 0;
  for (const band of forest || []) for (const sp of band.spaces) for (const root of sp.roots) {
    const b = block(root, o, { root: root.address });
    trees.set(root, b);
    widest = Math.max(widest, b.w);
    total += b.w + o.flowGapX + o.bandGap * 2;
  }
  const pack = (fullWidth) => {
    const width = fullWidth - 2 * o.pad;
    const machineBlocks = [];
    for (const band of forest || []) {
      const spaces = [];
      for (const sp of band.spaces) {
        const mine = sp.roots.map((r) => trees.get(r));
        if (!mine.length) continue;
        const f = flow(mine, width, o.flowGapX, o.flowGapY);
        const lw = Math.max(f.w, labelW(sp.name));
        spaces.push({
          w: lw, h: o.spaceLabelH + f.h,
          put(x, y, out) {
            out.labels.push({ kind: "space", text: sp.name, space: sp.id, x, y, w: lw });
            for (const p of f.at) p.it.put(x + p.x, y + o.spaceLabelH + p.y, out);
          },
        });
      }
      if (!spaces.length) continue;
      const f = flow(spaces, width, o.flowGapX, o.spaceGap);
      const mw = labelW(name(band.machine), 8);
      machineBlocks.push({
        w: Math.max(f.w, mw), h: o.machineLabelH + f.h,
        put(x, y, out) {
          out.labels.push({ kind: "machine", text: name(band.machine), machine: band.machine, x, y, w: mw });
          for (const p of f.at) p.it.put(x + p.x, y + o.machineLabelH + p.y, out);
        },
      });
    }
    return flow(machineBlocks, width, o.bandGap * 2, o.bandGap);
  };
  const build = (fullWidth) => {
    const out = { nodes: [], edges: [], labels: [], strips: [] };
    const f = pack(fullWidth);
    if (!out.nodes.length && !f.at.length) return { ...out, rail: null, width: 0, height: 0 };
    // The needs-you rail: a fixed-height row at the top, whatever it lists.
    const railTop = o.pad;
    const body = o.pad + o.railH + o.railGap;
    for (const p of f.at) p.it.put(o.pad + p.x, body + p.y, out);
    const width = Math.ceil(f.w + 2 * o.pad);
    return { ...out, rail: { x: o.pad, y: railTop, w: f.w, h: o.railH }, width, height: Math.ceil(body + f.h + o.pad) };
  };
  if (Number.isFinite(opts.width) && opts.width > 0) return build(Math.max(opts.width, widest + 2 * o.pad));
  let best = null;
  for (let w = widest + 2 * o.pad; ; w += 120) {
    const l = build(w);
    const score = l.height ? Math.abs(Math.log(l.width / l.height / aspect)) : 0;
    if (!best || score < best.score - 1e-9) best = { score, l };
    if (w >= total + 2 * o.pad) break;
  }
  return best.l;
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
