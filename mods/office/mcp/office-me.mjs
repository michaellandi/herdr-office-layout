// office_me, and the tree the helper tools work on: an agent's own
// configuration in this office, as its card shows it. Read only: hc ls,
// hc get and doc.get. Used by the MCP server (office-mcp.mjs) and by
// office-helpers.mjs.
//
// The switches come from permissions.js, the same effectiveAll and treeBudget
// the floor runs, fed the same inputs: the live terminals of the caller's tree
// with their labels, the card records the office keeps in the shared document
// office.grants and the Settings values (helper limit, defaults), as the floor
// mirrors them into the core document office.settings (settingsdoc.js), and which
// terminals are desks. The floor knows desks from panes; here a desk is a
// terminal whose office.root label names itself, which the office writes on
// every terminal it tracks (a promoted helper is its own root).

import { spawnSync } from "node:child_process";
import { HC, OfficeError, getDoc, listIds, loadThread } from "./office-core.mjs";
import { effectiveAll, treeBudget, violations, setLimitSource, TALK_WORDS, LABEL } from "../src/permissions.js";
import { parentAddress } from "../src/subtree.js";
import { qualifyParent, threadState } from "../src/threads.js";
import { SETTINGS_DOC, fromSettings } from "../src/settingsdoc.js";
import { THREAD_LABEL, reportThreadOf } from "../src/steering.js";

export const hcJson = (args) => {
  const r = spawnSync(HC, args, { encoding: "utf8", timeout: 10000 });
  if (r.error) throw new Error(`cannot run ${HC}: ${r.error.message}`);
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
};

// The office's settings as the floor mirrors them into the core
// (settingsdoc.js), or null when the office is not running on this core.
export const NOT_OPEN = "the office isn't open (no office.settings document), so the card records and Settings are not known: showing labels and defaults only";
export function officeSettings() {
  try {
    return fromSettings(getDoc(SETTINGS_DOC).value);
  } catch {
    return null;
  }
}

const machineOf = (address) => {
  const i = String(address).lastIndexOf("/");
  return i > 0 ? String(address).slice(0, i) : null;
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

// Everything about the caller's tree that the floor would use, read once:
//   me       the caller's hc get record (with ls's where and status)
//   full     the live terminals of its hc parent tree, with labels
//   eff      effectiveAll(full, grants, { desks })
//   e        the caller's entry in eff (null when unknown)
//   unknown  a sentence when the caller has a parent but no office.root label:
//            a helper or a promoted desk cannot be told apart, so nothing is guessed
//   budget   treeBudget for the caller's desk, with `limit` and `left`
//   nameOf, label, grants, desks
export function treeState(address) {
  const ls = hcJson(["ls", "--json"]);
  const all = Array.isArray(ls?.terminals) ? ls.terminals.filter((t) => t && t.address && t.state === "live") : [];
  const byAddress = new Map(all.map((t) => [t.address, t]));
  const found = byAddress.get(address) || all.find((t) => t.name === address);
  if (!found) throw new OfficeError(`${address} is not a live terminal`, "no_identity");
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
  const root = top(found.address);
  // Labels, created_ms (the card records are keyed on it) and status_ms come from hc get.
  const full = all.filter((t) => top(t.address) === root).map((t) => ({ ...t, ...(hcJson(["get", t.address, "--json"]) || {}) })).filter((t) => t.state === "live");
  const label = (t, k) => ((t && t.labels) || {})[k];
  const desks = new Set(full.filter((t) => label(t, LABEL.root) && qualifyParent(t.address, label(t, LABEL.root)) === t.address).map((t) => t.address));
  const settings = officeSettings();
  setLimitSource(settings ? settings.get : () => undefined);
  const grants = settings ? settings.grants : null;
  const me = full.find((t) => t.address === found.address) || found;
  const nameOf = (a) => {
    const t = full.find((x) => x.address === a) || byAddress.get(a);
    return (t && t.name) || a;
  };
  const parent = parentAddress(me);
  // A helper the person promoted to a desk has a pane, which only the floor
  // sees; the office marks it with office.root. Without that label (an office
  // that has not run since it started, another Herdr client) this terminal may
  // be either: say so, and do not guess its switches from the parent.
  const unknown = parent && !label(me, LABEL.root)
    ? `Your terminal has no ${LABEL.root} label, so it is not known whether you are a helper of ${nameOf(parent)} or a desk of your own (a promoted helper). Your Hire, Talk and budget cannot be worked out until the office labels you; your card in the office shows them.`
    : null;
  const eff = effectiveAll(full, grants, { desks });
  const e = unknown ? null : eff.get(me.address) || null;
  let budget = null;
  if (e) {
    const b = treeBudget(full, grants, e.root, { desks });
    const limit = b.hire === "off" ? 0 : b.max;
    budget = { ...b, limit, left: Math.max(0, limit - b.used) };
  }
  return { me, full, eff, e, unknown, budget, grants, desks, nameOf, label, parent, settings };
}

// The caller's helpers at any depth (not itself, not desks below it), each with its depth.
export function subtreeOf(st) {
  const out = [];
  const visit = (address, depth) => {
    for (const t of st.full) {
      const e = st.eff.get(t.address);
      if (!e || e.depth === 0 || e.parent !== address) continue;
      out.push({ t, e, depth });
      visit(t.address, depth + 1);
    }
  };
  visit(st.me.address, 1);
  return out;
}

// How many live helpers the caller started itself (its direct helpers; not
// theirs, not finished or removed ones, not desks).
export const directCount = (st) => subtreeOf(st).filter((x) => x.depth === 1).length;

// Why each over-budget or not-allowed agent in the caller's tree is flagged (violations, as the floor).
export const flagsOf = (st) => violations(st.full, st.grants, { desks: st.desks });

// The caller's report thread (office.thread): { id, topic, from } or null.
// from: "a team thread you own", "given by NAME" (its parent, the coordinator
// that hired it), or "inherited from NAME" (owned further up its tree).
function reportThread(me, parent, nameOf) {
  const id = reportThreadOf(me.labels);
  const t = id ? loadThread(id) : null;
  if (!t) return null;
  const from = t.from === me.address ? "a team thread you own" : t.from === parent ? `given by ${nameOf(parent)}` : `inherited from ${nameOf(t.from)}`;
  return { id: t.id, topic: t.topic, from };
}

// Where its own helpers go, when that is a thread of its own (a sub-coordinator's
// team thread, or a coordinator's): { id, topic } or null.
function teamThread(me) {
  const id = (me.labels || {})[THREAD_LABEL];
  const t = id ? loadThread(id) : null;
  return t && t.from === me.address ? { id: t.id, topic: t.topic } : null;
}

export function officeMe(address) {
  const st = treeState(address);
  const { me, e, label, nameOf, grants } = st;
  const [space, tab] = String(me.where || "").split(" / ");
  const base = {
    address: me.address,
    name: me.name || null,
    // On another machine the office names it in office.settings (its own core sees bare addresses).
    machine: machineOf(me.address) || (st.settings && st.settings.machine) || "this machine",
    space: { id: label(me, "herdr.space") || null, name: space || null, tab: tab || null },
  };
  const tail = { report_thread: reportThread(me, st.parent, nameOf), team_thread: teamThread(me), labels: me.labels || {}, answer_for_me: st.settings ? st.settings.send : null, threads: threadsOf(me.address, nameOf), ...(st.settings ? {} : { office: NOT_OPEN }) };
  if (st.unknown) {
    return { ...base, parent: { address: st.parent, name: nameOf(st.parent) }, unknown: st.unknown, hire: null, talk: null, tree_budget: null, ...tail };
  }
  const isDesk = !e || e.depth === 0;
  const record = grants && me.created_ms != null && grants[me.address] && (grants[me.address].created == null || grants[me.address].created === me.created_ms) ? grants[me.address] : null;
  const source = isDesk
    ? (record && record.hire !== undefined ? "set on its own card" : "the office defaults (Settings: Default Hire, Default Talk, New cards allow)")
    : `inherited from ${nameOf(e.from || e.root)}`;
  const b = st.budget;
  return {
    ...base,
    desk: { address: e ? e.root : me.address, name: nameOf(e ? e.root : me.address), you: isDesk },
    parent: e && e.parent ? { address: e.parent, name: nameOf(e.parent) } : null,
    depth: e ? e.depth : 0,
    direct_helpers: directCount(st),
    hire: { switch: e ? e.perms.hire : "off", limit: e ? e.perms.max : 0, from: source },
    talk: { switch: e ? e.perms.talk : "off", means: TALK_WORDS[e ? e.perms.talk : "off"], from: source },
    tree_budget: b
      ? { desk: nameOf(e.root), used: b.used, limit: b.limit, left: b.left, over: b.over.length, you_are_over: b.over.includes(me.address) }
      : null,
    ...(e && e.extra && e.extra.length ? { not_counted: e.extra } : {}),
    ...tail,
  };
}
