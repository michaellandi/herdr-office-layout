// office_me: an agent's own configuration in this office, as its card shows
// it. Read only: hc ls, hc get and doc.get, nothing written. Used by the MCP
// server (office-mcp.mjs).
//
// The switches come from permissions.js, the same effectiveAll and treeBudget
// the floor runs, fed the same inputs: the live terminals of the caller's tree
// with their labels, the card records the office keeps in the shared document
// office.grants, the Settings documents (helper limit, defaults), and which
// terminals are desks. The floor knows desks from panes; here a desk is a
// terminal whose office.root label names itself, which the office writes on
// every terminal it tracks (a promoted helper is its own root).

import { spawnSync } from "node:child_process";
import { HC, OfficeError, getDoc, listIds, loadThread } from "./office-core.mjs";
import { effectiveAll, treeBudget, setLimitSource, TALK_WORDS, LABEL } from "./permissions.js";
import { parentAddress } from "./subtree.js";
import { qualifyParent, threadState } from "./threads.js";

const json = (args) => {
  const r = spawnSync(HC, args, { encoding: "utf8", timeout: 10000 });
  if (r.error) throw new Error(`cannot run ${HC}: ${r.error.message}`);
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
};

// A shared document's value, or undefined when it cannot be read.
function doc(name) {
  try {
    return getDoc(name).value ?? undefined;
  } catch {
    return undefined;
  }
}

const machineOf = (address) => {
  const i = String(address).lastIndexOf("/");
  return i > 0 ? String(address).slice(0, i) : null;
};

const nameOf0 = (full, byAddress, a) => {
  const t = full.find((x) => x.address === a) || byAddress.get(a);
  return (t && t.name) || a;
};

// The threads `address` is a member of, owners by name.
function threadsOf(address, nameOf) {
  const out = [];
  for (const id of listIds()) {
    const t = loadThread(id);
    if (t && t.members.includes(address)) out.push({ id: t.id, topic: t.topic, state: threadState(t), owner: t.from === address ? "you" : nameOf(t.from) });
  }
  return out;
}

// `address` (the caller, from HC_TERMINAL_ID) and its tree, or an OfficeError.
export function officeMe(address) {
  const ls = json(["ls", "--json"]);
  const all = Array.isArray(ls?.terminals) ? ls.terminals.filter((t) => t && t.address && t.state === "live") : [];
  const byAddress = new Map(all.map((t) => [t.address, t]));
  const me = byAddress.get(address) || all.find((t) => t.name === address);
  if (!me) throw new OfficeError(`${address} is not a live terminal`, "no_identity");
  // The hc parent tree around the caller: its topmost ancestor and everything below.
  const top = (a) => {
    let cur = a;
    for (let i = 0; i < 16; i += 1) {
      const p = parentAddress(byAddress.get(cur));
      if (!p || !byAddress.has(p) || p === a) return cur;
      cur = p;
    }
    return cur;
  };
  const root = top(me.address);
  const tree = all.filter((t) => top(t.address) === root);
  // Labels and created_ms (the card records are keyed on it) come from hc get.
  const full = tree.map((t) => ({ ...t, ...(json(["get", t.address, "--json"]) || {}) })).filter((t) => t.state === "live");
  const label = (t, k) => (t.labels || {})[k];
  const desks = new Set(full.filter((t) => label(t, LABEL.root) && qualifyParent(t.address, label(t, LABEL.root)) === t.address).map((t) => t.address));
  const cache = new Map();
  setLimitSource((name) => {
    if (!cache.has(name)) cache.set(name, doc(name));
    return cache.get(name);
  });
  const self0 = full.find((t) => t.address === me.address) || me;
  const parent0 = parentAddress(self0);
  // A helper the person promoted to a desk has a pane, which only the floor
  // sees; the office marks it with office.root. Without that label (an office
  // that has not run since it started, another Herdr client) this terminal may
  // be either: say so, and do not guess its switches from the parent.
  if (parent0 && !label(self0, LABEL.root)) {
    const [space0, tab0] = String(me.where || "").split(" / ");
    return {
      address: me.address,
      name: me.name || null,
      machine: machineOf(me.address) || "this machine",
      space: { id: label(self0, "herdr.space") || null, name: space0 || null, tab: tab0 || null },
      parent: { address: parent0, name: nameOf0(full, byAddress, parent0) },
      unknown: `Your terminal has no ${LABEL.root} label, so it is not known whether you are a helper of ${nameOf0(full, byAddress, parent0)} or a desk of your own (a promoted helper). Your Hire, Talk and budget cannot be worked out until the office labels you; your card in the office shows them.`,
      hire: null,
      talk: null,
      tree_budget: null,
      labels: self0.labels || {},
      answer_for_me: doc("office.send") === true,
      threads: threadsOf(me.address, (a) => nameOf0(full, byAddress, a)),
    };
  }
  const g = doc("office.grants");
  const grants = g && typeof g === "object" ? g : null;
  const eff = effectiveAll(full, grants, { desks });
  const e = eff.get(me.address);
  const nameOf = (a) => {
    const t = full.find((x) => x.address === a) || byAddress.get(a);
    return (t && t.name) || a;
  };
  const self = full.find((t) => t.address === me.address) || me;
  const isDesk = !e || e.depth === 0;
  const record = grants && self.created_ms != null && grants[me.address] && (grants[me.address].created == null || grants[me.address].created === self.created_ms) ? grants[me.address] : null;
  const source = isDesk
    ? (record && record.hire !== undefined ? "set on its own card" : "the office defaults (Settings: Default Hire, Default Talk, New cards allow)")
    : `inherited from ${nameOf(e.from || e.root)}`;
  const budget = treeBudget(full, grants, e ? e.root : me.address, { desks });
  const limit = budget.hire === "off" ? 0 : budget.max;
  const [space, tab] = String(me.where || "").split(" / ");
  const threads = threadsOf(me.address, nameOf);
  return {
    address: me.address,
    name: me.name || null,
    machine: machineOf(me.address) || "this machine",
    space: { id: label(self, "herdr.space") || null, name: space || null, tab: tab || null },
    desk: { address: e ? e.root : me.address, name: nameOf(e ? e.root : me.address), you: isDesk },
    parent: e && e.parent ? { address: e.parent, name: nameOf(e.parent) } : null,
    depth: e ? e.depth : 0,
    hire: { switch: e ? e.perms.hire : "off", limit: e ? e.perms.max : 0, from: source },
    talk: { switch: e ? e.perms.talk : "off", means: TALK_WORDS[e ? e.perms.talk : "off"], from: source },
    tree_budget: {
      desk: nameOf(e ? e.root : me.address),
      used: budget.used,
      limit,
      left: Math.max(0, limit - budget.used),
      over: budget.over.length,
      you_are_over: budget.over.includes(me.address),
    },
    ...(e && e.extra && e.extra.length ? { not_counted: e.extra } : {}),
    labels: self.labels || {},
    answer_for_me: doc("office.send") === true,
    threads,
  };
}
