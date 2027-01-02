// What an agent is allowed to do: hire helpers, talk to other agents.
//
// Stored as labels on the agent's own terminal (hc label), so the agent can
// read them (hc get $HC_TERMINAL_ID), every Herdr client sees the same values,
// and they survive a window restart. Herdr has no permission system for
// `hc run` or `hc send`, so these labels do not block anything by themselves:
// the office tells the agent (instructions, a notice on change) and watches
// what it does (helpers started against the rules are flagged, or ended).
// Since anything can write those labels, the office also keeps its own
// record of what the person set on the card, and never counts more than that.
// See docs/plans/agent-hire-and-talk.md.
//
// Inheritance: switches belong to a tree. A desk (an agent with a pane, or
// one with no parent) has its own record; a helper's switches come from its
// nearest ancestor, live, and its own card can only narrow them (no hiring,
// less talk, a lower limit), never widen. The desk's "up to N" counts every
// live agent below it at any depth. See effectiveAll and violations.

import { DEPTH_CAP, parentAddress } from "./subtree.js";

export const LABEL = {
  hire: "office.hire",
  max: "office.hire_max",
  talk: "office.talk",
  // On a helper: the person kept it although its parent may not hire.
  allowed: "office.allowed",
  // On every terminal the office tracks: the desk at the top of its tree (itself for a desk, a promoted helper, or an orphan).
  root: "office.root",
};

export const HIRE = ["off", "helpers"];
export const TALK = ["off", "family", "space", "all"];
export const MAX_DEFAULT = 3;
// New cards: Hire on, Talk family, unless Settings says otherwise.
export const HIRE_START = "helpers";
export const TALK_START = "family";

// The helper limit: the most any card may allow (a desk's "up to N", and so
// every helper under it). The person sets it in Settings (the header's gear); it is kept in the
// shared document LIMIT_DOC, unset meaning LIMIT_DEFAULT. Lowering it is a
// narrowing like any other: cards keep their records, the numbers in force
// are cut to the limit, and the tree budget flags the extras (main.js pauses
// ending them until the person's next change on a card).
export const LIMIT_DOC = "office.hireLimit";
export const LIMIT_DEFAULT = 100;
export const LIMIT_TOP = 999;

// A stored or typed limit as a whole number from 1 to LIMIT_TOP, else the default.
export function cleanLimit(value) {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isInteger(n) && n >= 1 ? Math.min(LIMIT_TOP, n) : LIMIT_DEFAULT;
}

// What a new card allows (Settings, "New cards allow"): the shared
// document START_MAX_DOC, unset meaning MAX_DEFAULT, never above the limit.
export const START_MAX_DOC = "office.hireStart";

// Default Hire and Default Talk (Settings): shared documents, unset meaning
// HIRE_START / TALK_START. A card with a record keeps its own switches when
// these change; a new or unset card (no record, no hire/talk label) picks
// up the values in force, the same way New cards allow works for the count.
export const HIRE_DEFAULT_DOC = "office.hireDefault";
export const TALK_DEFAULT_DOC = "office.talkDefault";

// Where both are read from: main.js points this at the shared documents
// (fn(docName)). Without a source (office-say, the checks) they are the defaults.
let limitSource = () => undefined;
export function setLimitSource(fn) {
  limitSource = typeof fn === "function" ? fn : () => undefined;
}
const readDoc = (name) => {
  try { return limitSource(name); } catch { return undefined; }
};

// The Settings values, read once for a whole pass over the terminals
// (effectiveAll, violations, treeState, labelPlan): readPerms asks for them
// per terminal, several times each.
let snap = null;
export function withSettings(fn) {
  if (snap) return fn();
  const limit = cleanLimit(readDoc(LIMIT_DOC));
  snap = { limit, start: cleanStart(readDoc(START_MAX_DOC), limit), hire: cleanHireDefault(readDoc(HIRE_DEFAULT_DOC)), talk: cleanTalkDefault(readDoc(TALK_DEFAULT_DOC)) };
  try {
    return fn();
  } finally {
    snap = null;
  }
}

export function maxLimit() {
  return snap ? snap.limit : cleanLimit(readDoc(LIMIT_DOC));
}

// A stored or typed start number, 1 through the limit; unset or bad: 3 (cut to the limit).
export function cleanStart(value, limit = maxLimit()) {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10);
  const v = Number.isInteger(n) && n >= 1 ? n : MAX_DEFAULT;
  return Math.max(1, Math.min(limit, v));
}

export function startMax() {
  return snap ? snap.start : cleanStart(readDoc(START_MAX_DOC));
}

export function cleanHireDefault(value) {
  return HIRE.includes(value) ? value : HIRE_START;
}

export function cleanTalkDefault(value) {
  return TALK.includes(value) ? value : TALK_START;
}

export function hireDefault() {
  return snap ? snap.hire : cleanHireDefault(readDoc(HIRE_DEFAULT_DOC));
}

export function talkDefault() {
  return snap ? snap.talk : cleanTalkDefault(readDoc(TALK_DEFAULT_DOC));
}

// A card's helper count, typed or stepped: 1 to the helper limit (and to
// `top`, a helper's inherited limit, when given). Not a number: null.
export function clampMax(value, top) {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10);
  if (!Number.isFinite(n)) return null;
  const hi = Math.min(maxLimit(), Number.isInteger(top) && top >= 1 ? top : Infinity);
  return Math.max(1, Math.min(hi, Math.trunc(n)));
}

export const TALK_WORDS = {
  off: "Nobody (reports to its parent only)",
  family: "Its whole tree (the desk and every helper)",
  space: "Agents in its space",
  all: "Any agent",
};

const hasMaxLabel = (labels) => {
  const n = Number.parseInt((labels || {})[LABEL.max], 10);
  return Number.isInteger(n) && n >= 1;
};
const hasHireLabel = (labels) => HIRE.includes((labels || {})[LABEL.hire]);
const hasTalkLabel = (labels) => TALK.includes((labels || {})[LABEL.talk]);

// Missing hire/talk: the Settings defaults. An unknown value is off.
const hireFrom = (labels) => {
  const v = (labels || {})[LABEL.hire];
  if (HIRE.includes(v)) return v;
  return v == null || v === "" ? hireDefault() : "off";
};
const talkFrom = (labels) => {
  const v = (labels || {})[LABEL.talk];
  if (TALK.includes(v)) return v;
  return v == null || v === "" ? talkDefault() : "off";
};

// The permissions in a terminal's labels, with defaults: Default Hire,
// Default Talk, and the start number (startMax, 3 unless the person changed it).
export function readPerms(labels) {
  const l = labels || {};
  const hire = hireFrom(l);
  const talk = talkFrom(l);
  const n = Number.parseInt(l[LABEL.max], 10);
  const max = Number.isInteger(n) && n >= 1 ? Math.min(maxLimit(), n) : startMax();
  return { hire, talk, max };
}

// What the person set on the card, per terminal. The office keeps its own
// record (local storage, keyed by address and the terminal's created_ms),
// because any program can write the labels with hc label, including an
// agent granting itself more. A record is { created, hire, max, talk } for
// an agent, and { created, allowed: true } for a helper the person kept.
// Returns the record for terminal `t`, or null when the card never set one
// (or the address now belongs to a newer terminal).
export function cardRecord(grants, t) {
  const g = grants && t && grants[t.address];
  if (!g || typeof g !== "object") return null;
  if (g.created != null && t.created_ms != null && g.created !== t.created_ms) return null;
  return g;
}

// A record for the card's choice `perms` on terminal `t`.
export function recordFor(t, perms, extra) {
  return { created: t && t.created_ms != null ? t.created_ms : null, hire: perms.hire, max: perms.max, talk: perms.talk, ...(extra || {}) };
}

const lower = (list, a, b) => (list.indexOf(a) <= list.indexOf(b) ? a : b);

// The permissions in force for a terminal: its labels, but never more than
// the card set (no record means the Settings defaults). A label that asks
// for less than the card is honoured. `extra` lists, in words, what the
// labels give beyond the card: a grant made outside the card, which the
// office does not count until the person keeps it.
export function settle(labels, record) {
  const said = readPerms(labels);
  const hasRecord = !!(record && record.hire !== undefined);
  const set = hasRecord ? readPerms({ [LABEL.hire]: record.hire, [LABEL.max]: String(record.max), [LABEL.talk]: record.talk }) : readPerms({});
  const perms = {
    // No hire/talk label (a card left at the default writes none): the
    // record's switches, so changing Default Hire or Default Talk never moves it.
    hire: hasRecord && !hasHireLabel(labels) ? set.hire : lower(HIRE, said.hire, set.hire),
    talk: hasRecord && !hasTalkLabel(labels) ? set.talk : lower(TALK, said.talk, set.talk),
    // No hire_max label (a card left at its start number writes none): the
    // record's number, so changing "New cards allow" never moves it.
    max: hasMaxLabel(labels) ? Math.min(said.max, set.max) : set.max,
  };
  const extra = [];
  // Missing labels claim nothing: filling them with the Settings defaults
  // would look like a grant when the card (or the default) is narrower.
  const claims = claimsOf(labels);
  if (claims.hire !== null && HIRE.indexOf(claims.hire) > HIRE.indexOf(set.hire)) extra.push(`hire up to ${claims.max ?? said.max}`);
  else if ((claims.hire !== null ? claims.hire : set.hire) !== "off" && claims.max !== null && claims.max > set.max) extra.push(`up to ${claims.max} helpers`);
  if (claims.talk !== null && TALK.indexOf(claims.talk) > TALK.indexOf(set.talk)) extra.push(`talk to ${TALK_WORDS[claims.talk].toLowerCase()}`);
  return { perms, said, extra };
}

const FULL = () => ({ hire: "helpers", max: maxLimit(), talk: "all" });
const OFF = { hire: "off", max: 1, talk: "off" };

// The narrower of two sets of switches, field by field.
export function narrow(a, b) {
  return { hire: lower(HIRE, a.hire, b.hire), talk: lower(TALK, a.talk, b.talk), max: Math.min(a.max, b.max) };
}

// Switches clamped to a ceiling: a helper's card never gives more than the
// tree above it.
export const clampPerms = narrow;

// The labels as claims: null where a label is absent or not a known value
// (readPerms fills those with defaults, which would read as the Settings values).
export function claimsOf(labels) {
  const l = labels || {};
  const n = Number.parseInt(l[LABEL.max], 10);
  return {
    hire: HIRE.includes(l[LABEL.hire]) ? l[LABEL.hire] : null,
    talk: TALK.includes(l[LABEL.talk]) ? l[LABEL.talk] : null,
    max: Number.isInteger(n) && n >= 1 ? Math.min(maxLimit(), n) : null,
  };
}

// What a card record limits, per field (null where it says nothing). A helper's
// record holds only what its card narrowed; a desk's holds all three.
export function limitsOf(record) {
  const r = record || {};
  const n = Number.parseInt(r.max, 10);
  return {
    hire: HIRE.includes(r.hire) ? r.hire : null,
    talk: TALK.includes(r.talk) ? r.talk : null,
    max: Number.isInteger(n) && n >= 1 ? Math.min(maxLimit(), n) : null,
  };
}
const hasLimits = (record) => {
  const l = limitsOf(record);
  return l.hire !== null || l.talk !== null || l.max !== null;
};

// A helper's own record after its card narrowed `change` (only those fields
// are kept, so the rest keeps following the tree above it).
export function recordLimits(t, old, change) {
  const base = old && typeof old === "object" ? old : {};
  const out = { ...base, created: t && t.created_ms != null ? t.created_ms : null };
  // A field set to null is no longer narrowed (the card chose what the tree gives).
  for (const k of ["hire", "max", "talk"]) {
    if (change[k] === null) delete out[k];
    else if (change[k] !== undefined) out[k] = change[k];
  }
  return out;
}

const words = (claims, ceiling) => {
  const extra = [];
  const hire = claims.hire !== null ? claims.hire : ceiling.hire;
  if (claims.hire !== null && HIRE.indexOf(claims.hire) > HIRE.indexOf(ceiling.hire)) extra.push(`hire up to ${claims.max ?? startMax()}`);
  else if (hire !== "off" && claims.max !== null && claims.max > ceiling.max) extra.push(`up to ${claims.max} helpers`);
  if (claims.talk !== null && TALK.indexOf(claims.talk) > TALK.indexOf(ceiling.talk)) extra.push(`talk to ${TALK_WORDS[claims.talk].toLowerCase()}`);
  return extra;
};

// The switches in force for every live terminal, as a Map address -> {
//   perms    what it may do now (hire, max, talk)
//   said     what its labels say, with defaults (readPerms)
//   extra    what its labels give beyond what it may have, in words
//   ceiling  the most its card may choose (everything for a desk)
//   root     the desk at the top of its tree
//   from     the nearest ancestor whose card narrowed or set switches (else the root)
//   depth    levels below the desk (0 for a desk)
//   parent   its parent's address (null for a desk)
//   orphan   its parent is missing or finished
// }.
//
// A desk is a terminal with no parent, or one in `opts.desks` (a Set of
// addresses with a pane: a promoted helper is its own desk). A desk's
// switches are its labels settled against its card record (settle). A
// helper's come from its parent's, live: its own card record and its labels
// can only narrow them, so a label claiming more is named in `extra` and not
// counted, and a label claiming less is ignored (the office writes them). A label that is absent claims nothing. Without `grants` (null or
// undefined) the labels are taken at their word and an absent label means
// "same as the parent". A parent that is missing or finished counts as all
// off; a cycle ends the same way.
export const effectiveAll = (...args) => withSettings(() => effectiveAllPass(...args));
function effectiveAllPass(terminals, grants, opts = {}) {
  const desks = opts.desks || new Set();
  const strict = grants !== undefined && grants !== null;
  const list = (terminals || []).filter((t) => t && t.address && (!t.state || t.state === "live"));
  const byAddress = new Map(list.map((t) => [t.address, t]));
  const memo = new Map();
  const ctx = { memo, byAddress, desks, strict, grants };
  for (const t of list) resolvePerms(ctx, t, new Set());
  return memo;
}

// One terminal's switches for effectiveAll, worked out from its parent's.
// A function of the module that is handed what it needs, not an inner one
// that calls itself: Herdr's script engine never frees reference cycles, and a
// recursive inner function is one, so each pass leaked it with the whole memo
// it captured (subtree.js descendants says more).
function resolvePerms(ctx, t, trail) {
  const { memo, byAddress, desks, strict, grants } = ctx;
  if (memo.has(t.address)) return memo.get(t.address);
  const said = readPerms(t.labels);
  const claims = claimsOf(t.labels);
  const record = strict ? cardRecord(grants, t) : null;
  const parentAddr = desks.has(t.address) ? null : parentAddress(t);
  let out;
  if (!parentAddr) {
    if (strict) {
      const st = settle(t.labels, record);
      out = { address: t.address, perms: st.perms, said, extra: st.extra, ceiling: FULL(), root: t.address, from: null, depth: 0 };
    } else {
      out = { address: t.address, perms: said, said, extra: [], ceiling: FULL(), root: t.address, from: null, depth: 0 };
    }
  } else {
    const parent = byAddress.get(parentAddr);
    const next = new Set(trail).add(t.address);
    const up = parent && !next.has(parentAddr) ? resolvePerms(ctx, parent, next) : { perms: OFF, root: parentAddr, from: null, depth: 0, missing: true };
    const own = limitsOf(record);
    let ceiling = { ...up.perms };
    if (strict) {
      if (own.hire !== null) ceiling.hire = lower(HIRE, own.hire, ceiling.hire);
      if (own.talk !== null) ceiling.talk = lower(TALK, own.talk, ceiling.talk);
      if (own.max !== null) ceiling.max = Math.min(own.max, ceiling.max);
    }
    let perms;
    if (strict) {
      // A helper's labels are what the office wrote for it, an output and
      // not an input: one that says less than the tree allows is stale (the
      // tree was narrowed, then widened again) and is rewritten, not obeyed.
      // A helper is narrowed on its card, in its record.
      perms = { ...ceiling };
    } else {
      perms = {
        hire: claims.hire !== null ? claims.hire : up.perms.hire,
        talk: claims.talk !== null ? claims.talk : up.perms.talk,
        max: claims.max !== null ? claims.max : up.perms.max,
      };
      ceiling = perms;
    }
    const from = up.missing ? null : hasLimits(cardRecord(strict ? grants : null, parent)) && strict ? parentAddr : up.from || (up.depth === 0 ? up.root : null);
    out = { address: t.address, perms, said, extra: strict ? words(claims, ceiling) : [], ceiling, root: up.root, from: from || up.root, depth: up.depth + 1, orphan: !!up.missing, parent: parentAddr };
  }
  memo.set(t.address, out);
  return out;
}

// The switches in force for one terminal (see effectiveAll), or null.
export function effectivePerms(address, terminals, grants, opts) {
  return effectiveAll(terminals, grants, opts).get(address) || null;
}

// The live agents below `root`, depth first with their depth (1 = direct),
// each once; those deeper than `cap` are returned apart.
function below(kids, root, cap) {
  const seen = new Set([root]);
  const within = [];
  const deep = [];
  // An explicit stack, not a recursive inner function (a cycle Herdr's engine
  // never frees; see subtree.js descendants).
  const stack = [{ list: kids.get(root) || [], i: 0, depth: 1 }];
  while (stack.length) {
    const top = stack[stack.length - 1];
    if (top.i >= top.list.length) {
      stack.pop();
      continue;
    }
    const c = top.list[top.i++];
    if (seen.has(c.address)) continue;
    seen.add(c.address);
    (top.depth > cap ? deep : within).push({ t: c, depth: top.depth });
    stack.push({ list: kids.get(c.address) || [], i: 0, depth: top.depth + 1 });
  }
  return { within, deep };
}

const byAge = (a, b) => (a.t.created_ms || 0) - (b.t.created_ms || 0) || String(a.t.address).localeCompare(String(b.t.address));

// The tree's budget. Every agent with hire on may have up to its limit of
// live agents in its whole subtree, at any depth (not that many per level);
// one with hire off may have none. Agents the person kept (the card's
// "Allow this one") are not counted. The budget is spent oldest first, so
// the ones over it are the newest. Agents deeper than the depth cap
// (subtree.js) are over it whatever the limit.
//
// Returns Map agent -> reason for each agent over. Reasons keep the
// wording used for direct helpers; deeper ones say the tree's limit.
//
// With `grants` (the card's records) the switches are the settled ones and a
// helper counts as kept only if the card kept it. Without, the labels are
// taken at their word (office.allowed=1 means kept).
export const violations = (...args) => withSettings(() => violationsPass(...args));
function violationsPass(terminals, grants, opts = {}) {
  const strict = grants !== undefined && grants !== null;
  const cap = opts.cap || DEPTH_CAP;
  const desks = opts.desks || new Set();
  const list = (terminals || []).filter((t) => t && t.address && (!t.state || t.state === "live"));
  // opts.eff: effectiveAll's result for the same terminals, grants and desks,
  // when the caller has it already (the floor's tick computes it once).
  const eff = opts.eff || effectiveAll(list, grants, { desks });
  const kids = new Map();
  for (const t of list) {
    const parent = desks.has(t.address) ? null : parentAddress(t);
    if (!parent) continue;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(t);
  }
  const kept = (c) => (strict ? !!(cardRecord(grants, c) || {}).allowed : (c.labels || {})[LABEL.allowed] === "1");
  const out = new Map();
  const note = (address, reason) => { if (!out.has(address)) out.set(address, reason); };
  // Nearest parents first, so a direct helper gets the direct wording.
  const parents = [...kids.keys()].sort((a, b) => ((eff.get(a) || {}).depth || 0) - ((eff.get(b) || {}).depth || 0));
  for (const parent of parents) {
    const e = eff.get(parent);
    const perms = e ? e.perms : OFF;
    const said = e ? e.said : readPerms(null);
    const { within, deep } = below(kids, parent, cap);
    const counted = within.filter((x) => !kept(x.t)).sort(byAge);
    for (const x of deep) if (!kept(x.t)) note(x.t.address, `more than ${cap} levels below its desk`);
    counted.forEach((x, i) => {
      const direct = x.depth === 1;
      if (perms.hire === "off") {
        note(x.t.address, direct
          ? (e && e.depth > 0 ? "its parent may not hire (hiring is off above it)"
            : said.hire === "off" ? "its parent may not hire"
            : "its parent's hire switch was set outside the card")
          : "hiring is off for the agent above it");
      } else if (i >= perms.max) {
        note(x.t.address, direct
          ? (i < said.max ? `over its parent's limit of ${perms.max} (a higher limit was set outside the card)` : `over its parent's limit of ${perms.max}`)
          : `over the tree's limit of ${perms.max}`);
      }
    });
  }
  return out;
}

// Each terminal's children (a desk is nobody's child), by parent address.
function kidsOf(list, desks) {
  const kids = new Map();
  for (const t of list) {
    const parent = desks.has(t.address) ? null : parentAddress(t);
    if (!parent) continue;
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(t);
  }
  return kids;
}

// Everything the cards, the graph and the label writes read about the tree,
// worked out once (the floor's tick): { eff, violations, budgetOf(root) }.
// budgetOf is worked out per desk on first use and kept. Pure.
export const treeState = (...args) => withSettings(() => treeStatePass(...args));
function treeStatePass(terminals, grants, opts = {}) {
  const desks = opts.desks || new Set();
  const list = (terminals || []).filter((t) => t && t.address && (!t.state || t.state === "live"));
  const eff = effectiveAll(list, grants, { desks });
  const kids = kidsOf(list, desks);
  const flags = violations(list, grants, { ...opts, desks, eff });
  const budgets = new Map();
  return {
    eff,
    violations: flags,
    budgetOf(root) {
      if (!budgets.has(root)) budgets.set(root, treeBudget(list, grants, root, { ...opts, desks, eff, kids }));
      return budgets.get(root);
    },
  };
}

// One desk's budget, for its card: how many live agents are in use below it
// of the limit, and which are over (newest first spent last).
export const treeBudget = (...args) => withSettings(() => treeBudgetPass(...args));
function treeBudgetPass(terminals, grants, root, opts = {}) {
  const strict = grants !== undefined && grants !== null;
  const cap = opts.cap || DEPTH_CAP;
  const desks = opts.desks || new Set();
  const list = (terminals || []).filter((t) => t && t.address && (!t.state || t.state === "live"));
  // opts.eff and opts.kids, as treeState shares them: worked out once for
  // every desk instead of once per card.
  const e = (opts.eff || effectiveAll(list, grants, { desks })).get(root);
  const kids = opts.kids || kidsOf(list, desks);
  const kept = (c) => (strict ? !!(cardRecord(grants, c) || {}).allowed : (c.labels || {})[LABEL.allowed] === "1");
  const { within, deep } = below(kids, root, cap);
  const counted = within.filter((x) => !kept(x.t)).sort(byAge);
  const perms = e ? e.perms : OFF;
  const over = perms.hire === "off" ? counted.map((x) => x.t.address) : counted.slice(perms.max).map((x) => x.t.address);
  return { hire: perms.hire, max: perms.max, used: counted.length, over: [...over, ...deep.filter((x) => !kept(x.t)).map((x) => x.t.address)] };
}

// An address as the terminal `address`'s own core names it: "studio/t1" is "t1" there. `other` is
// returned without its machine prefix when it is on the same machine as `address`, else unchanged.
// office.root is written this way, because the tools that read it (office-say, run on that machine's core)
// only see local addresses; they put the machine back (qualifyParent) when they compare.
export function ownForm(address, other) {
  const a = String(address || "");
  const o = String(other || "");
  const i = a.lastIndexOf("/");
  return i > 0 && o.startsWith(a.slice(0, i + 1)) ? o.slice(i + 1) : o;
}

// The labels the office writes, so that an agent reading `hc get
// $HC_TERMINAL_ID` sees the truth, and so that other tools (office-say) need
// not work it out: on each helper, its effective switches (office.hire,
// office.hire_max, office.talk); on every terminal, office.root, the desk at
// the top of its tree (in the form the terminal's own core uses: ownForm). A desk, a promoted helper (it has a pane) and a
// helper whose parent is gone are their own root; anything else has its
// parent's. Returns [{ address, args: ["office.hire=off", ...] }] for the
// terminals whose labels differ (or are missing). A desk's switches are not
// here: they are written when its card changes.
export const labelPlan = (...args) => withSettings(() => labelPlanPass(...args));
function labelPlanPass(terminals, grants, opts = {}) {
  // opts.eff as in violations.
  const eff = opts.eff || effectiveAll(terminals, grants, opts);
  const roots = new Map();
  const rootFor = (address, trail = new Set()) => {
    if (roots.has(address)) return roots.get(address);
    const e = eff.get(address);
    const r = !e || e.depth === 0 || e.orphan || trail.has(address) ? address : rootFor(e.parent, new Set(trail).add(address));
    roots.set(address, r);
    return r;
  };
  const out = [];
  for (const t of terminals || []) {
    const e = t && eff.get(t.address);
    if (!e) continue;
    const args = [];
    // A desk whose labels give more than its card is waiting for the person's
    // Keep or Undo (maybe set from another Herdr client): its tree's switches
    // are left alone until then, so two clients never rewrite each other's.
    const top = eff.get(e.root);
    if (e.depth > 0 && !e.orphan && !(top && top.extra.length)) {
      const c = claimsOf(t.labels);
      if (c.hire !== e.perms.hire) args.push(`${LABEL.hire}=${e.perms.hire}`);
      if (c.max !== e.perms.max) args.push(`${LABEL.max}=${e.perms.max}`);
      if (c.talk !== e.perms.talk) args.push(`${LABEL.talk}=${e.perms.talk}`);
    } else if (e.depth === 0 && grants !== undefined && grants !== null && !(top && top.extra.length)) {
      // A desk left at the default writes no hire/talk labels. Once the card
      // has a record, write those switches so `hc get` matches the card, and
      // so changing the Settings default cannot look like a grant. Unset
      // desks keep missing labels, which read as the defaults in force.
      const record = cardRecord(grants, t);
      if (record && record.hire !== undefined) {
        const c = claimsOf(t.labels);
        if (c.hire !== e.perms.hire) args.push(`${LABEL.hire}=${e.perms.hire}`);
        if (c.talk !== e.perms.talk) args.push(`${LABEL.talk}=${e.perms.talk}`);
      }
    }
    const root = ownForm(t.address, rootFor(t.address));
    if (((t.labels || {})[LABEL.root] || "") !== root) args.push(`${LABEL.root}=${root}`);
    if (args.length) out.push({ address: t.address, args });
  }
  return out;
}

// What to tell helpers whose effective switches changed because the tree
// above them changed. `prev` is the Map address -> perms from the last look
// (empty the first time: nothing is announced for what was already there);
// `eff` is effectiveAll's result; `skip` holds helpers whose own card just
// changed (they were told already). Returns { list: [{ address, text }],
// next } where `next` is the Map to pass in next time.
export function treeNotices(prev, eff, skip = new Set(), hasMcp = () => false) {
  const list = [];
  const next = new Map();
  for (const [address, e] of eff) {
    if (e.depth === 0) continue;
    next.set(address, e.perms);
    const before = prev && prev.get(address);
    if (!before || skip.has(address)) continue;
    // Most ticks nothing changed: no words to work out, and no label to look at.
    if (before.hire === e.perms.hire && before.max === e.perms.max && before.talk === e.perms.talk) continue;
    const text = noticeText(before, e.perms, { mcp: !!hasMcp(address) });
    if (text) list.push({ address, text });
  }
  return { list, next };
}

// The floor's side of the wide-team nudge, for hires it sees made with hc run
// (helper_hire says it in its own result): an agent whose live direct helpers
// reach `threshold` gets one notice, once per crossing. Not at the first look,
// and not for an agent with the office MCP server (`hasMcp`), told by
// helper_hire. `prev` is the last tick's { address: count }.
export function wideNotices(prev, eff, threshold, text, hasMcp = () => false) {
  // text(n, address): the notice for `address` at n direct helpers.
  const next = new Map();
  for (const [, e] of eff) if (e.depth > 0 && e.parent && !e.orphan) next.set(e.parent, (next.get(e.parent) || 0) + 1);
  const list = [];
  if (prev) {
    for (const [address, n] of next) {
      if (n >= threshold && (prev.get(address) || 0) < threshold && !hasMcp(address)) list.push({ address, text: text(n, address) });
    }
  }
  return { list, next };
}

// The desk at the top of a terminal's tree (itself when it has no parent or
// has a pane). Two terminals are in the same family when this matches.
export function rootOf(address, terminals, opts = {}) {
  const e = effectiveAll(terminals, undefined, opts).get(address);
  return e ? e.root : null;
}

// First run with this record: what the card would have set, read from the
// labels as they are now, so agents set up before the record existed keep
// their permissions. Only terminals with office.* labels get a record.
export function seedGrants(terminals) {
  const out = {};
  for (const t of terminals || []) {
    if (!t || !t.address) continue;
    const l = t.labels || {};
    if (l[LABEL.allowed] === "1") out[t.address] = { created: t.created_ms != null ? t.created_ms : null, allowed: true };
    if (l[LABEL.hire] != null || l[LABEL.talk] != null || l[LABEL.max] != null) {
      out[t.address] = recordFor(t, readPerms(l), out[t.address] ? { allowed: true } : null);
    }
  }
  return out;
}

// Records for terminals that are gone (or whose address was reused) are
// dropped. Returns the same object when nothing changed.
export function pruneGrants(grants, terminals) {
  const list = (terminals || []).filter((t) => t && t.address);
  if (!grants || !list.length) return grants;
  const byAddress = new Map(list.map((t) => [t.address, t]));
  let changed = false;
  const out = {};
  for (const [address, g] of Object.entries(grants)) {
    if (cardRecord(grants, byAddress.get(address))) out[address] = g;
    else changed = true;
  }
  return changed ? out : grants;
}

// The one-off notice an agent gets when a switch changes, or null when
// nothing worth telling it changed.
// `mcp`: the agent has the office MCP server (its terminal has office.mcp),
// so it is pointed at helper_hire and thread_say; else at hc run and
// office-say. Either way helpers report in a thread, never with hc send.
export function noticeText(before, after, { mcp = false } = {}) {
  const lines = [];
  if (before.hire !== after.hire || (after.hire !== "off" && before.max !== after.max)) {
    lines.push(after.hire === "off"
      ? "You may no longer start helper agents. Do not start new ones; finish or end the ones you have."
      : mcp
        ? `You may now start up to ${after.max} helper agents. Start them only with helper_hire, which checks your budget and gives each a thread to report in.`
        : `You may now start up to ${after.max} helper agents with: hc run --bg --name SHORT AGENT "TASK". Have each report in a thread you start with office-say new "TOPIC" --to HELPER.`);
  }
  if (before.talk !== after.talk) {
    lines.push(after.talk === "off"
      ? "You may no longer message other agents, except to report to your parent."
      : `You may now message ${TALK_WORDS[after.talk].toLowerCase()}: @mention them in a thread${mcp ? " with thread_say" : " with office-say say"}.`);
  }
  if (!lines.length) return null;
  return `<hc from="office">${lines.join(" ")} Your permissions are the office.* labels in: hc get $HC_TERMINAL_ID</hc>`;
}

// The card's tooltips on each permission choice: what it does to the agent,
// never more than is true. Hiring is asked of the agent and watched by the
// office; talking is only asked (messages cannot be watched).
export function permTip(kind, opt, perms, enforce) {
  const extra = enforce === "end" ? "ended" : "flagged";
  if (kind === "hire") {
    return opt === "off"
      ? `Off: asked not to start helpers; any it starts are ${extra}`
      : `Helpers: may start up to ${perms.max} helpers over its whole tree; extras are ${extra}`;
  }
  const who = { off: "Off: reports to its parent only", family: "Family: the desk and every helper", space: "Space: everyone in this space", all: "Anyone: any agent" }[opt] || String(opt);
  return `${who}. Asked, not enforced: messages cannot be watched`;
}

// The mark after an agent's name on the floor: " ?" when its labels give it
// more than its card set (`outside`, the grants from permsOutside), else
// nothing. Hire and Talk are on for almost every agent by default, so they
// are shown only in the card's permissions section, not by the name.
export function nameMark(outside) {
  return Array.isArray(outside) && outside.length > 0 ? " ?" : "";
}
