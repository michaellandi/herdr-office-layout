import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../../mods/office/src/permissions.js";
import { DEPTH_CAP } from "../../../mods/office/src/subtree.js";
import { useSettings, noSettings, term, chain, fan, L } from "./fixtures.mjs";

beforeEach(() => noSettings());

const grantFor = (t, hire, max, talk, extra = {}) => ({ created: t.created_ms, hire, max, talk, ...extra });

test("a desk with a record: its own switches; a helper follows live and may only narrow", () => {
  const ts = chain(3);
  const grants = { t1: grantFor(ts[0], "helpers", 5, "all"), t2: { created: 2, talk: "space", max: 2 } };
  const eff = P.effectiveAll(ts, grants);
  assert.deepEqual(eff.get("t1").perms, { hire: "helpers", max: 5, talk: "all" });
  assert.equal(eff.get("t1").depth, 0);
  assert.equal(eff.get("t1").root, "t1");
  assert.deepEqual(eff.get("t2").perms, { hire: "helpers", max: 2, talk: "space" }, "its card narrowed max and talk");
  assert.equal(eff.get("t2").from, "t1");
  // t3 inherits from t2, live, and has no record of its own.
  assert.deepEqual(eff.get("t3").perms, { hire: "helpers", max: 2, talk: "space" });
  assert.equal(eff.get("t3").from, "t2", "the nearest ancestor whose card narrowed");
  assert.equal(eff.get("t3").root, "t1");
  assert.equal(eff.get("t3").depth, 2);
  assert.equal(eff.get("t3").parent, "t2");
});

test("a helper's card can never widen what the tree above gives", () => {
  const ts = fan(1);
  const grants = { t1: grantFor(ts[0], "off", 1, "off"), t2: { created: 2, hire: "helpers", max: 50, talk: "all" } };
  const e = P.effectiveAll(ts, grants).get("t2");
  assert.deepEqual(e.perms, { hire: "off", max: 1, talk: "off" });
});

test("narrowing the desk later narrows every helper at once, and widening it back restores them", () => {
  const ts = chain(4);
  const wide = { t1: grantFor(ts[0], "helpers", 6, "all") };
  const narrow = { t1: grantFor(ts[0], "off", 6, "family") };
  for (const id of ["t2", "t3", "t4"]) assert.equal(P.effectiveAll(ts, wide).get(id).perms.hire, "helpers");
  for (const id of ["t2", "t3", "t4"]) assert.equal(P.effectiveAll(ts, narrow).get(id).perms.hire, "off");
  assert.equal(P.effectiveAll(ts, narrow).get("t4").perms.talk, "family");
  assert.equal(P.effectiveAll(ts, wide).get("t4").perms.talk, "all");
});

test("a helper's own labels are an output: stale ones neither widen nor shrink what it may do", () => {
  const ts = fan(1, {}, { [L.hire]: "off", [L.talk]: "off", [L.max]: "1" });
  const grants = { t1: grantFor(ts[0], "helpers", 4, "all") };
  const e = P.effectiveAll(ts, grants).get("t2");
  assert.deepEqual(e.perms, { hire: "helpers", max: 4, talk: "all" }, "stale narrower labels are ignored, to be rewritten");
  const wide = fan(1, {}, { [L.hire]: "helpers", [L.talk]: "all", [L.max]: "99" });
  const e2 = P.effectiveAll(wide, { t1: grantFor(wide[0], "helpers", 2, "family") }).get("t2");
  assert.deepEqual(e2.perms, { hire: "helpers", max: 2, talk: "family" });
  assert.deepEqual(e2.extra, ["up to 99 helpers", "talk to any agent"], "a self-granted label is named, not counted");
});

test("without grants the labels are taken at their word and an absent label means 'same as the parent'", () => {
  const ts = chain(3, (i) => (i === 0 ? { [L.hire]: "helpers", [L.max]: "2", [L.talk]: "space" } : i === 1 ? { [L.talk]: "off" } : {}));
  const eff = P.effectiveAll(ts, null);
  assert.deepEqual(eff.get("t1").perms, { hire: "helpers", max: 2, talk: "space" });
  assert.deepEqual(eff.get("t2").perms, { hire: "helpers", max: 2, talk: "off" });
  assert.deepEqual(eff.get("t3").perms, { hire: "helpers", max: 2, talk: "off" });
  assert.deepEqual(eff.get("t3").extra, []);
  assert.deepEqual(P.effectiveAll(ts, undefined).get("t2").perms, eff.get("t2").perms);
});

test("a missing or finished parent counts as all off, and marks the helper an orphan", () => {
  const ts = [term("t5", { name: "ede", parent: "t4" })];
  const e = P.effectiveAll(ts, {}).get("t5");
  assert.deepEqual(e.perms, { hire: "off", max: 1, talk: "off" });
  assert.equal(e.orphan, true);
  assert.equal(e.root, "t4");
  const fin = [term("t1", { name: "ada" }), term("t2", { parent: "t1", state: "finished" }), term("t3", { parent: "t2" })];
  const e3 = P.effectiveAll(fin, {}).get("t3");
  assert.equal(e3.orphan, true, "finished terminals are not in the tree");
  assert.equal(P.effectiveAll(fin, {}).has("t2"), false);
});

test("a parent cycle ends as off instead of looping", () => {
  const ts = [term("t1", { parent: "t2" }), term("t2", { parent: "t1" })];
  const eff = P.effectiveAll(ts, {});
  assert.equal(eff.size, 2);
  for (const e of eff.values()) assert.equal(e.perms.hire, "off");
  const self = P.effectiveAll([term("t1", { parent: "t1" })], {});
  assert.equal(self.get("t1").perms.hire, "off");
});

test("junk input is skipped: null entries, no address, a non-array", () => {
  assert.equal(P.effectiveAll(null, {}).size, 0);
  assert.equal(P.effectiveAll(undefined).size, 0);
  const eff = P.effectiveAll([null, {}, term("t1"), { address: "" }], {});
  assert.deepEqual([...eff.keys()], ["t1"]);
});

test("desks (an agent with a pane) are their own root even with a parent", () => {
  const ts = chain(3);
  const grants = { t1: grantFor(ts[0], "off", 1, "off"), t2: grantFor(ts[1], "helpers", 5, "all") };
  const eff = P.effectiveAll(ts, grants, { desks: new Set(["t2"]) });
  assert.equal(eff.get("t2").depth, 0);
  assert.equal(eff.get("t2").root, "t2");
  assert.deepEqual(eff.get("t2").perms, { hire: "helpers", max: 5, talk: "all" }, "a promoted helper has its own record");
  assert.equal(eff.get("t3").root, "t2");
  assert.equal(P.rootOf("t3", ts, { desks: new Set(["t2"]) }), "t2");
  assert.equal(P.rootOf("t3", ts), "t1");
  assert.equal(P.rootOf("t9", ts), null);
});

test("effectivePerms is one entry of effectiveAll, or null", () => {
  const ts = fan(1);
  assert.deepEqual(P.effectivePerms("t2", ts, {}).perms, P.effectiveAll(ts, {}).get("t2").perms);
  assert.equal(P.effectivePerms("t99", ts, {}), null);
});

test("remote addresses: a parent without its machine is on the child's machine", () => {
  const ts = [term("studio/t1", { name: "ada" }), term("studio/t2", { name: "bo", parent: "t1" })];
  const grants = { "studio/t1": { created: 1, hire: "helpers", max: 2, talk: "all" } };
  const e = P.effectiveAll(ts, grants).get("studio/t2");
  assert.equal(e.parent, "studio/t1");
  assert.equal(e.root, "studio/t1");
  assert.equal(e.perms.talk, "all");
});

test("the Settings limit cuts a desk's number and the tree's budget in force", () => {
  const ts = fan(5);
  const grants = { t1: grantFor(ts[0], "helpers", 40, "family") };
  useSettings({ [P.LIMIT_DOC]: 3 });
  assert.equal(P.effectiveAll(ts, grants).get("t1").perms.max, 3);
  const v = P.violations(ts, grants);
  assert.deepEqual([...v.keys()], ["t5", "t6"], "the newest two are over the lowered limit");
  assert.equal(grants.t1.max, 40, "the card keeps its record");
});

// ---- violations ----

test("violations: hire off flags every helper below it, direct or deeper, with direct wording", () => {
  const ts = chain(3, (i) => (i === 0 ? { [L.hire]: "off", [L.max]: "3" } : {}));
  const grants = { t1: grantFor(ts[0], "off", 3, "family") };
  const v = P.violations(ts, grants);
  assert.equal(v.get("t2"), "its parent may not hire");
  assert.match(v.get("t3"), /parent may not hire \(hiring is off above it\)|hiring is off for the agent above it/);
  assert.equal(v.size, 2);
});

test("violations: the desk's limit counts its whole subtree, oldest first, newest over", () => {
  // ada allows 3 in total: bo, cass under ada and dev under bo are 3. A fourth anywhere is over.
  const ts = [
    term("t1", { name: "ada" }),
    term("t2", { name: "bo", parent: "t1", created: 20 }),
    term("t3", { name: "cass", parent: "t1", created: 30 }),
    term("t4", { name: "dev", parent: "t2", created: 40 }),
    term("t5", { name: "ede", parent: "t3", created: 50 }),
  ];
  const grants = { t1: grantFor(ts[0], "helpers", 3, "family") };
  const v = P.violations(ts, grants);
  assert.deepEqual([...v.keys()], ["t5"]);
  assert.equal(v.get("t5"), "over the tree's limit of 3");
  const b = P.treeBudget(ts, grants, "t1");
  assert.deepEqual(b, { hire: "helpers", max: 3, used: 4, over: ["t5"] });
});

test("violations: ties in creation time break by address, so the result is stable", () => {
  const ts = [term("t1", { name: "ada" }), term("t3", { parent: "t1", created: 5 }), term("t2", { parent: "t1", created: 5 })];
  const grants = { t1: grantFor(ts[0], "helpers", 1, "family") };
  assert.deepEqual([...P.violations(ts, grants).keys()], ["t3"]);
  assert.deepEqual([...P.violations([...ts].reverse(), grants).keys()], ["t3"], "input order does not matter");
});

test("violations: a direct helper over its parent's limit gets the direct wording; a higher label is named", () => {
  const ts = fan(3, { [L.hire]: "helpers", [L.max]: "2" });
  const grants = { t1: grantFor(ts[0], "helpers", 2, "family") };
  assert.equal(P.violations(ts, grants).get("t4"), "over its parent's limit of 2");
  // The desk's label says 5 (set outside the card): its card says 2.
  const lab = fan(3, { [L.hire]: "helpers", [L.max]: "5" });
  const v = P.violations(lab, { t1: grantFor(lab[0], "helpers", 2, "family") });
  assert.equal(v.get("t4"), "over its parent's limit of 2 (a higher limit was set outside the card)");
});

// settle() says "missing labels claim nothing", but violations() words its reasons from readPerms,
// which fills a missing label with the default: a desk whose card says off or 2, with no labels
// written yet, is reported as having had its switch "set outside the card".
test("violations: a desk with a record and no labels is not blamed for a grant it never made", { todo: "bug: reason says 'set outside the card' when the desk has no office.* label at all (violations uses readPerms defaults, settle uses claimsOf)" }, () => {
  const ts = fan(1);
  assert.equal(P.violations(ts, { t1: grantFor(ts[0], "off", 3, "family") }).get("t2"), "its parent may not hire");
  const many = fan(3);
  assert.equal(P.violations(many, { t1: grantFor(many[0], "helpers", 2, "family") }).get("t4"), "over its parent's limit of 2");
});

test("violations: hire switch set outside the card is flagged with its own wording", () => {
  const ts = fan(1, { [L.hire]: "helpers" });
  const v = P.violations(ts, { t1: grantFor(ts[0], "off", 3, "family") });
  assert.equal(v.get("t2"), "its parent's hire switch was set outside the card");
});

test("violations: helpers kept by the card are not counted or flagged, but still need not exceed", () => {
  const ts = fan(3);
  const grants = { t1: grantFor(ts[0], "helpers", 1, "family"), t3: { created: 3, allowed: true } };
  const v = P.violations(ts, grants);
  assert.deepEqual([...v.keys()], ["t4"], "t2 uses the one place; t3 is kept; t4 is over");
  const off = P.violations(ts, { t1: grantFor(ts[0], "off", 1, "family"), t2: { created: 2, allowed: true } });
  assert.equal(off.has("t2"), false, "kept even though hiring is off");
});

test("violations without grants: office.allowed=1 keeps a helper", () => {
  const ts = [term("t1", { labels: { [L.hire]: "helpers", [L.max]: "1" } }), term("t2", { parent: "t1" }), term("t3", { parent: "t1", labels: { [L.allowed]: "1" } }), term("t4", { parent: "t1" })];
  assert.deepEqual([...P.violations(ts, null).keys()], ["t4"]);
  assert.deepEqual([...P.violations(ts, undefined).keys()], ["t4"]);
  // An allowed label is not a record: with grants (even empty) it keeps nothing.
  assert.equal(P.violations(ts, {}).has("t3"), true);
});

test("violations: agents deeper than the depth cap are over whatever the limit", () => {
  const n = DEPTH_CAP + 3;
  const ts = chain(n);
  const grants = { t1: grantFor(ts[0], "helpers", 100, "family") };
  const v = P.violations(ts, grants);
  const deep = [...v.entries()].filter(([, r]) => /levels below/.test(r)).map(([a]) => a);
  assert.deepEqual(deep, [`t${DEPTH_CAP + 2}`, `t${DEPTH_CAP + 3}`], "levels 7 and 8 are over (the desk is level 0)");
  assert.equal(v.get(`t${DEPTH_CAP + 2}`), `more than ${DEPTH_CAP} levels below its desk`);
  assert.equal(v.size, 2);
  assert.deepEqual([...P.violations(ts, grants, { cap: 2 }).keys()], ["t4", "t5", "t6", "t7", "t8", "t9"].slice(0, n - 3), "a cap option moves the line");
  const b = P.treeBudget(ts, grants, "t1");
  assert.deepEqual(b.over, deep, "treeBudget lists the same deep ones");
  assert.equal(b.used, DEPTH_CAP, "deep agents are not counted as used");
});

test("violations: a boundary exactly at the limit is fine, one more is over", () => {
  for (const k of [1, 2, 3, 10]) {
    const ts = fan(k);
    const g = { t1: grantFor(ts[0], "helpers", k, "family") };
    assert.equal(P.violations(ts, g).size, 0, `${k} of ${k}`);
    const more = fan(k + 1);
    assert.equal(P.violations(more, g).size, 1, `${k + 1} of ${k}`);
  }
});

test("violations: huge trees stay linear enough to finish", () => {
  const ts = fan(2000);
  const g = { t1: grantFor(ts[0], "helpers", 100, "family") };
  const t0 = Date.now();
  const v = P.violations(ts, g);
  assert.equal(v.size, 1900);
  assert.ok(Date.now() - t0 < 3000, "2000 helpers resolve in a few seconds at most");
});

test("violations: empty and odd inputs", () => {
  assert.equal(P.violations([], {}).size, 0);
  assert.equal(P.violations(null, null).size, 0);
  assert.equal(P.violations([term("t1")], {}).size, 0);
  // A helper whose parent is unknown is off: flagged as not allowed to hire.
  const orphan = [term("t5", { parent: "t4" }), term("t6", { parent: "t5" })];
  assert.ok(P.violations(orphan, {}).has("t6"));
});

test("violations: a nested desk with hire off does not stop its parent's other helpers", () => {
  const ts = chain(3);
  const grants = { t1: grantFor(ts[0], "helpers", 5, "family"), t2: { created: 2, hire: "off" } };
  const v = P.violations(ts, grants);
  assert.deepEqual([...v.keys()], ["t3"], "only what hangs below the helper that may not hire");
  assert.equal(v.get("t3"), "its parent may not hire (hiring is off above it)");
});

// ---- treeBudget ----

test("treeBudget: hire off means everything is over; used counts every live agent below", () => {
  const ts = fan(2);
  const b = P.treeBudget(ts, { t1: grantFor(ts[0], "off", 3, "family") }, "t1");
  assert.deepEqual([b.hire, b.used, b.over], ["off", 2, ["t2", "t3"]]);
  assert.deepEqual(P.treeBudget(ts, {}, "t1").over, [], "no record: Settings defaults give 3");
  assert.equal(P.treeBudget(ts, {}, "t1").used, 2);
});

test("treeBudget: an unknown root has no perms: hire off and nothing used", () => {
  const b = P.treeBudget(fan(1), {}, "t77");
  assert.equal(b.hire, "off");
  assert.equal(b.used, 0);
  assert.deepEqual(b.over, []);
});

test("treeBudget: finished terminals do not count", () => {
  const ts = [...fan(2), term("t9", { parent: "t1", state: "finished" })];
  assert.equal(P.treeBudget(ts, {}, "t1").used, 2);
});

test("treeBudget: a kept helper is not used", () => {
  const ts = fan(2);
  assert.equal(P.treeBudget(ts, { t3: { created: 3, allowed: true } }, "t1").used, 1);
  const lab = [term("t1", { labels: { [L.hire]: "helpers" } }), term("t2", { parent: "t1", labels: { [L.allowed]: "1" } })];
  assert.equal(P.treeBudget(lab, null, "t1").used, 0);
});

// ---- labelPlan ----

test("labelPlan writes a helper's effective switches and every terminal's root", () => {
  const ts = chain(3);
  const grants = { t1: grantFor(ts[0], "helpers", 4, "space") };
  const plan = P.labelPlan(ts, grants);
  const by = Object.fromEntries(plan.map((p) => [p.address, p.args]));
  assert.deepEqual(by.t1.sort(), [`${L.hire}=helpers`, `${L.talk}=space`, `${L.root}=t1`].sort(), "a desk with a record gets its switches and its root");
  assert.deepEqual(by.t2.sort(), [`${L.hire}=helpers`, `${L.max}=4`, `${L.talk}=space`, `${L.root}=t1`].sort());
  assert.deepEqual(by.t3.sort(), by.t2.sort());
});

test("labelPlan is empty once the labels already match, and a desk with no record writes only its root", () => {
  const ts = fan(1, { [L.root]: "t1" }, { [L.root]: "t1", [L.hire]: "helpers", [L.max]: "3", [L.talk]: "family" });
  assert.deepEqual(P.labelPlan(ts, {}), []);
  assert.deepEqual(P.labelPlan(ts, null), []);
  const bare = [term("t1")];
  assert.deepEqual(P.labelPlan(bare, {}), [{ address: "t1", args: [`${L.root}=t1`] }]);
});

test("labelPlan leaves a tree alone while its desk's labels give more than its card (Keep or Undo is pending)", () => {
  const ts = fan(1, { [L.hire]: "helpers", [L.max]: "9" });
  const plan = P.labelPlan(ts, { t1: grantFor(ts[0], "helpers", 2, "family") });
  const t2 = plan.find((p) => p.address === "t2");
  assert.deepEqual(t2.args, [`${L.root}=t1`], "only the root label: switches wait for the person");
  assert.equal(plan.find((p) => p.address === "t1").args.some((a) => a.startsWith(L.hire)), false);
});

test("labelPlan: a promoted helper (desk) and an orphan are their own root; others take the desk's", () => {
  const ts = chain(4);
  const plan = P.labelPlan(ts, {}, { desks: new Set(["t2"]) });
  const root = (a) => (plan.find((p) => p.address === a)?.args.find((x) => x.startsWith(L.root)) || "").split("=")[1];
  assert.equal(root("t1"), "t1");
  assert.equal(root("t2"), "t2");
  assert.equal(root("t3"), "t2");
  assert.equal(root("t4"), "t2");
  const orphan = P.labelPlan([term("t8", { parent: "t7" })], {});
  assert.deepEqual(orphan, [{ address: "t8", args: [`${L.root}=t8`] }]);
});

test("labelPlan writes the root in the terminal's own core form", () => {
  const ts = [term("studio/t1"), term("studio/t2", { parent: "t1" })];
  const plan = P.labelPlan(ts, {});
  assert.deepEqual(plan.find((p) => p.address === "studio/t2").args.filter((a) => a.startsWith(L.root)), [`${L.root}=t1`]);
});

test("labelPlan handles a cycle and junk without throwing", () => {
  const cyc = [term("t1", { parent: "t2" }), term("t2", { parent: "t1" })];
  assert.doesNotThrow(() => P.labelPlan(cyc, {}));
  assert.deepEqual(P.labelPlan(null, null), []);
  assert.deepEqual(P.labelPlan([null, {}], {}), []);
});

// ---- notices ----

test("noticeText: nothing changed, nothing to say", () => {
  const a = { hire: "helpers", max: 3, talk: "family" };
  assert.equal(P.noticeText(a, { ...a }), null);
  assert.equal(P.noticeText({ ...a, max: 3 }, { ...a, max: 3 }, { mcp: true }), null);
  // With hire off, a changed number says nothing.
  assert.equal(P.noticeText({ hire: "off", max: 1, talk: "family" }, { hire: "off", max: 9, talk: "family" }), null);
});

test("noticeText: hire off, never mentions a way to start helpers", () => {
  const t = P.noticeText({ hire: "helpers", max: 3, talk: "family" }, { hire: "off", max: 3, talk: "family" });
  assert.match(t, /may no longer start helper agents/);
  assert.ok(t.startsWith('<hc from="office">') && t.endsWith("</hc>"));
  assert.match(t, /hc get \$HC_TERMINAL_ID/);
});

test("noticeText: the mcp and non-mcp variants point at different tools, neither at hc send", () => {
  const before = { hire: "off", max: 1, talk: "off" };
  const after = { hire: "helpers", max: 4, talk: "family" };
  const mcp = P.noticeText(before, after, { mcp: true });
  const plain = P.noticeText(before, after, { mcp: false });
  assert.match(mcp, /up to 4 helper agents\. Start them only with helper_hire/);
  assert.match(mcp, /with thread_say/);
  assert.doesNotMatch(mcp, /hc run|office-say/);
  assert.match(plain, /hc run --bg --name SHORT AGENT "TASK"/);
  assert.match(plain, /office-say new "TOPIC" --to HELPER/);
  assert.match(plain, /with office-say say/);
  assert.doesNotMatch(plain, /helper_hire|thread_say/);
  for (const t of [mcp, plain]) assert.doesNotMatch(t, /hc send/);
  assert.equal(P.noticeText(before, after), plain, "the default is the non-mcp text");
});

test("noticeText: a changed limit while hire stays on is announced, a talk change gets its own line", () => {
  const t = P.noticeText({ hire: "helpers", max: 2, talk: "family" }, { hire: "helpers", max: 5, talk: "off" });
  assert.match(t, /start up to 5 helper agents/);
  assert.match(t, /no longer message other agents, except to report to your parent/);
  const g = P.noticeText({ hire: "helpers", max: 2, talk: "off" }, { hire: "helpers", max: 2, talk: "space" }, { mcp: true });
  assert.match(g, /now message agents in its space: @mention them in a thread with thread_say/);
  assert.doesNotMatch(g, /start up to/);
});

test("treeNotices: first look announces nothing, later changes announce only the helpers whose switches changed", () => {
  const ts = chain(3);
  const wide = P.effectiveAll(ts, { t1: grantFor(ts[0], "helpers", 5, "all") });
  const first = P.treeNotices(new Map(), wide);
  assert.deepEqual(first.list, []);
  assert.deepEqual([...first.next.keys()], ["t2", "t3"], "desks are not tracked");
  const narrow = P.effectiveAll(ts, { t1: grantFor(ts[0], "off", 5, "all") });
  const second = P.treeNotices(first.next, narrow);
  assert.deepEqual(second.list.map((n) => n.address), ["t2", "t3"]);
  assert.match(second.list[0].text, /no longer start helper agents/);
  const again = P.treeNotices(second.next, narrow);
  assert.deepEqual(again.list, [], "told once");
  // skip: the helper whose own card changed was told already.
  const skipped = P.treeNotices(first.next, narrow, new Set(["t2"]));
  assert.deepEqual(skipped.list.map((n) => n.address), ["t3"]);
  assert.ok(skipped.next.has("t2"), "a skipped helper is still tracked");
  // A new helper has no 'before' and is not announced.
  const grown = P.treeNotices(first.next, P.effectiveAll([...ts, term("t4", { parent: "t3" })], { t1: grantFor(ts[0], "helpers", 5, "all") }));
  assert.deepEqual(grown.list, []);
  // hasMcp picks the variant.
  const mcp = P.treeNotices(first.next, P.effectiveAll(ts, { t1: grantFor(ts[0], "helpers", 5, "family") }), new Set(), (a) => a === "t3");
  assert.doesNotMatch(mcp.list.find((n) => n.address === "t2").text, /thread_say/);
  assert.match(mcp.list.find((n) => n.address === "t3").text, /thread_say/);
  assert.deepEqual(P.treeNotices(null, wide).list, [], "no previous map at all");
});

// ---------- the floor's wide-team nudge (hires made with hc run) ----------

test("wideNotices: once when a desk's live direct helpers reach the threshold, not at the first look, not for grandchildren", () => {
  const text = (n) => `wide ${n}`;
  let r = P.wideNotices(null, P.effectiveAll(fan(7)), 6, text);
  assert.deepEqual(r.list, [], "what was already so at the first look is not announced");
  assert.equal(r.next.get("t1"), 7);
  r = P.wideNotices(P.wideNotices(null, P.effectiveAll(fan(5)), 6, text).next, P.effectiveAll(fan(6)), 6, text);
  assert.deepEqual(r.list, [{ address: "t1", text: "wide 6" }], "the 6th live direct helper");
  assert.deepEqual(P.wideNotices(r.next, P.effectiveAll(fan(7)), 6, text).list, [], "once per crossing, not again at 7");
  assert.deepEqual(P.wideNotices(P.wideNotices(null, P.effectiveAll(fan(4)), 6, text).next, P.effectiveAll(fan(5)), 6, text).list, [], "below: nothing");
  // Back under and up again is a new crossing.
  const down = P.wideNotices(r.next, P.effectiveAll(fan(5)), 6, text).next;
  assert.equal(P.wideNotices(down, P.effectiveAll(fan(6)), 6, text).list.length, 1);
  // Grandchildren count for their own parent, not for the desk.
  const deep = [...fan(5), ...Array.from({ length: 3 }, (_, i) => term(`t${20 + i}`, { name: `g${i}`, parent: "t2" }))];
  const before = P.wideNotices(null, P.effectiveAll(fan(5)), 6, text).next;
  const d = P.wideNotices(before, P.effectiveAll(deep), 6, text);
  assert.deepEqual(d.list, []);
  assert.deepEqual([d.next.get("t1"), d.next.get("t2")], [5, 3]);
  // Finished helpers are not live, so not counted.
  const gone = fan(6).map((t) => (t.address === "t7" ? { ...t, state: "finished" } : t)).filter((t) => t.state === "live");
  assert.deepEqual(P.wideNotices(before, P.effectiveAll(gone), 6, text).list, []);
  // The text is asked per address, so it can name that agent's own idle helper.
  const seen = [];
  P.wideNotices(before, P.effectiveAll(fan(6)), 6, (n, a) => { seen.push([n, a]); return "x"; });
  assert.deepEqual(seen, [[6, "t1"]]);
  // An agent with the office MCP server is told by helper_hire instead.
  assert.deepEqual(P.wideNotices(before, P.effectiveAll(fan(6)), 6, text, (a) => a === "t1").list, []);
});
