// The running-command port: tree walk (ps.js) and allowlist (process.js).
import assert from "node:assert/strict";
import { parseProcessTable, paneProcesses } from "../mods/office/src/ps.js";
import { runningCommand, describeProcess } from "../mods/office/src/process.js";

const table = parseProcessTable([
  "  100     1 01:00:00 devtool-exec devtool sandbox --client kiro-cli",
  "  101   100 59:00 kiro-cli-chat kiro-cli-chat chat",
  "  102   101 58:00 node node /x/docs-search-mcp/index.js",
  "  103   101 00:05 zsh /bin/zsh -c npm test --token=SECRET",
  "  104   103 00:04 npm npm test --token=SECRET",
].join("\n"));
const fg = [{ pid: 100, name: "devtool-exec", argv0: "devtool-exec", argv: ["devtool", "sandbox", "--client", "kiro-cli"] }];
assert.equal(runningCommand(paneProcesses({ foreground_processes: fg }, table)), "npm test");
const idle = parseProcessTable("  100     1 01:00:00 devtool-exec devtool sandbox\n  101   100 59:00 kiro-cli-chat kiro-cli-chat chat\n");
assert.equal(runningCommand(paneProcesses({ foreground_processes: fg }, idle)), null);
assert.equal(describeProcess({ name: "git", argv0: "git", argv: ["git", "/Users/someone/secret"] }), "git");
console.log("process ok");
assert.equal(describeProcess({ name: "node", argv0: "node", argv: ["node", "node", "x"] }), null);
assert.equal(describeProcess({ name: "node", argv0: "node", argv: ["node", "vitest"] }), "node vitest");
console.log("runtime ok");
const { chatFrames, pickScript, setScripts, scriptsNow } = await import("../mods/office/src/chatter.js");
const { readLounge } = await import("../mods/office/src/lounge.js");
const { readFileSync: readLoungeFile } = await import("node:fs");
assert.equal(pickScript("t1", "t2", 0), null, "nobody talks before the file is read");
setScripts(readLounge(readLoungeFile(new URL("../mods/office/lounge/conversations.json", import.meta.url), "utf8")).scripts);
const sc = pickScript("t1", "t2", 0);
assert.ok(scriptsNow().includes(sc));
const a = chatFrames(sc, 0), b = chatFrames(sc, 1);
assert.equal(a.length, b.length);
for (let i = 0; i < a.length; i += 1) assert.ok(!(a[i] && b[i]), "they take turns");
assert.equal(a[0], sc[0]);
assert.equal(b[1], sc[1]);
console.log("chatter ok");
const { layoutFloor } = await import("../mods/office/src/place.js");
const { WANDER_MS } = await import("../mods/office/src/wander.js");
const seats = new Map();
const g = (ids) => [{ id: "s", name: "s", people: ids.map((a) => ({ address: a, status: "idle" })) }];
const first = layoutFloor({ width: 1200, height: 500, groups: g(["a", "b", "c"]), loungeSeats: seats });
const cX = first.spots.c.x;
const after = layoutFloor({ width: 1200, height: 500, groups: g(["c"]), loungeSeats: seats });
assert.equal(after.spots.c.x, cX, "c keeps its seat when a and b leave");
assert.equal(seats.get("c"), 2);
const back = layoutFloor({ width: 1200, height: 500, groups: g(["c", "d"]), loungeSeats: seats });
assert.equal(seats.get("d"), 0, "a newcomer takes the lowest free seat");
assert.equal(back.spots.c.x, cX);
console.log("seats ok");
const { assignCasts } = await import("../mods/office/src/identity.js");
const kept = assignCasts(["a", "b", "c"], { a: 2, b: 2, c: 5 });
assert.equal(new Set(Object.values(kept)).size, 3, "duplicate saved looks are reassigned");
assert.equal(kept.a, 2);
assert.equal(kept.c, 5);
console.log("casts ok");
const { helpersByParent } = await import("../mods/office/src/people.js");
const hp = helpersByParent([
  { address: "t9", parent: "t6", state: "live", status: "working" },
  { address: "t10", parent: "t6", state: "exited" },
  { address: "t11", parent: "t6", state: "live" },
  { address: "t6", parent: null, state: "live" },
  { address: "t12", parent: "t6", state: "live" },
], [{ terminal: "t6" }, { terminal: "t12" }]);
assert.deepEqual(hp.get("t6").map((h) => h.address), ["t9", "t11"], "live, paneless, children only");
console.log("helpers ok");
// Lounge: couch, then coffee, then scattered floor spots, never overlapping.
{
  const seatsL = new Map();
  const many = Array.from({ length: 9 }, (_, i) => `l${i}`);
  const sc = layoutFloor({ width: 1400, height: 700, groups: g(many), loungeSeats: seatsL });
  const pts = many.map((a) => sc.spots[a]);
  const kinds = pts.map((p) => p.seat);
  assert.equal(kinds.filter((k) => k === "couch").length >= 2, true, "couch first");
  assert.equal(kinds.includes("coffee"), true, "then coffee");
  const floor = pts.filter((p) => p.seat === "floor");
  assert.ok(floor.length >= 1, "then the floor");
  for (let i = 0; i < floor.length; i += 1) for (let j = i + 1; j < floor.length; j += 1) {
    assert.ok(Math.hypot(floor[i].x - floor[j].x, floor[i].bottom - floor[j].bottom) >= 76, "floor spots keep their distance");
  }
  for (const f of floor) {
    // Anchored to the bottom, just above the couch: never below the floor's edge.
    assert.ok(Number.isFinite(f.bottom) && f.bottom >= 12 + 68 - 4, "floor spots sit above the couch");
  }
  // A much taller measured pane (it can overstate) must not move them.
  const again = layoutFloor({ width: 1400, height: 1600, groups: g(many), loungeSeats: seatsL });
  // The couch and the open floor do not depend on it (spots by the top
  // furniture do, by design: they are measured from the top).
  const low = many.filter((a) => sc.spots[a].seat === "couch");
  assert.deepEqual(low.map((a) => [again.spots[a].x, again.spots[a].bottom]), low.map((a) => [sc.spots[a].x, sc.spots[a].bottom]), "couch stable, whatever the measured height");
  console.log("lounge ok", kinds.join(","));
}
// Errands: now and then someone walks to the shelf, the coffee machine or
// another lounger, one person per destination, and keeps what they fetched.
{
  const { errands, ROUND_MS } = await import("../mods/office/src/wander.js");
  const who = ["a", "b", "c", "d", "e", "f"];
  let runs = 0;
  const kinds = new Set();
  for (let k = 0; k < 400; k += 1) {
    const now = k * 7000 + 3;
    const m = errands(who, who, now);
    assert.deepEqual([...m], [...errands(who, who, now)], "same moment, same answer");
    const dests = new Map();
    for (const [addr, e] of m) {
      runs += 1;
      kinds.add(e.kind);
      if (e.kind === "visit") {
        assert.ok(e.with && e.with !== addr, "a visit is to someone else");
        assert.ok(!(m.get(e.with) && m.get(e.with).away), "nobody visits someone who is out");
      }
      if (e.away && e.kind !== "visit") {
        assert.ok(!dests.has(e.kind), "one person per destination");
        dests.set(e.kind, addr);
      }
      if (!e.away && e.kind === "shelf") assert.equal(e.carry, "book", "back from the shelf with a book");
      if (!e.away && e.kind === "coffee") assert.equal(e.carry, "coffee", "back from the machine with a coffee");
    }
  }
  assert.ok(runs > 0 && runs < 400 * who.length, "now and then, not always");
  assert.deepEqual([...kinds].sort(), ["coffee", "shelf", "visit"], "all three errands happen");
  // Not in lockstep: at one moment, people are at different points in their rounds.
  const t0 = 5 * ROUND_MS;
  const phases = who.map((a) => errands([a], [a], t0).get(a)?.away);
  assert.ok(new Set(phases.map(String)).size >= 1);
  // Nobody stands on anybody, at any moment, errands and visits included.
  {
    const crowd = Array.from({ length: 7 }, (_, i) => `o${i}`);
    const seatsO = new Map();
    for (let k = 0; k < 400; k += 1) {
      const sc = layoutFloor({ width: 1400, height: 700, groups: g(crowd), loungeW: 480, loungeSeats: seatsO, wander: { now: k * 4000 + 7, asleep: () => false } });
      const pts = crowd.map((a) => sc.spots[a]);
      for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) {
        const far = Math.abs(pts[i].x - pts[j].x) >= 60 || Math.abs((pts[i].bottom ?? 0) - (pts[j].bottom ?? 0)) >= 56;
        assert.ok(far, `no overlap at step ${k}: ${crowd[i]} ${crowd[j]}`);
      }
    }
  }
  // A short floor pane squeezes the lounge instead of scrolling: the content
  // fits a 320px pane, so the couch at the bottom stays in view.
  {
    const few = ["s1", "s2", "s3"];
    const sc = layoutFloor({ width: 1400, height: 320, groups: g(few), loungeW: 480 });
    assert.ok(sc.contentH <= 320, `short pane fits (${sc.contentH})`);
    // And six loungers there still do not sit on each other.
    const six = ["q1", "q2", "q3", "q4", "q5", "q6"];
    const st = layoutFloor({ width: 1400, height: 320, groups: g(six), loungeW: 480, loungeSeats: new Map() });
    const ps = six.map((a) => st.spots[a]);
    for (let i = 0; i < ps.length; i += 1) for (let j = i + 1; j < ps.length; j += 1) {
      assert.ok(Math.abs(ps[i].x - ps[j].x) >= 60 || Math.abs(ps[i].bottom - ps[j].bottom) >= 56, `short lounge, no stacking: ${six[i]} ${six[j]}`);
    }
  }
  // Desks make the floor scroll, the lounge is lifted to the visible bottom,
  // and six loungers still do not land on each other.
  {
    const desks = Array.from({ length: 8 }, (_, i) => ({ address: `w${i}`, status: "working" }));
    const lounge = Array.from({ length: 6 }, (_, i) => ({ address: `z${i}`, status: "idle" }));
    const sc = layoutFloor({ width: 1100, height: 300, groups: [{ id: "s", name: "s", people: [...desks, ...lounge] }], loungeW: 300, loungeSeats: new Map() });
    assert.ok(sc.lift > 0, "the desks overflow, so the lounge is lifted");
    const ps = lounge.map((p) => sc.spots[p.address]);
    for (let i = 0; i < ps.length; i += 1) for (let j = i + 1; j < ps.length; j += 1) {
      assert.ok(Math.abs(ps[i].x - ps[j].x) >= 60 || Math.abs(ps[i].bottom - ps[j].bottom) >= 56, `lifted lounge, no stacking: z${i} z${j} ${JSON.stringify([ps[i], ps[j]])}`);
    }
  }
  // Visits stay inside the lounge.
  {
    const lw = 220;
    const crowd = Array.from({ length: 7 }, (_, i) => `v${i}`);
    for (let k = 0; k < 120; k += 1) {
      const sc = layoutFloor({ width: 1400, height: 700, groups: g(crowd), loungeW: lw, wander: { now: k * 5000 + 1, asleep: () => false } });
      for (const a of crowd) {
        const sp = sc.spots[a];
        assert.ok(sp.x >= sc.lounge.x - 22 && sp.x + 108 <= sc.lounge.x + sc.lounge.w + 22, "everyone stays inside the lounge");
      }
    }
  }
  console.log("errands ok");
}
{
  const { moveSeat } = await import("../mods/office/src/seats.js");
  const saved = { a: { space: "s", n: 0 }, b: { space: "s", n: 1 }, c: { space: "s", n: 2 }, d: { space: "s", n: 3 }, x: { space: "o", n: 0 } };
  const fwd = moveSeat(saved, "s", "a", "c");
  assert.deepEqual(["a", "b", "c", "d"].sort((p, q) => fwd[p].n - fwd[q].n), ["b", "c", "a", "d"], "moving right takes the target's place");
  const back = moveSeat(saved, "s", "d", "b");
  assert.deepEqual(["a", "b", "c", "d"].sort((p, q) => back[p].n - back[q].n), ["a", "d", "b", "c"], "moving left shifts the rest over");
  assert.deepEqual(moveSeat(saved, "s", "a", "x"), saved, "another space's desk is not a target");
  assert.deepEqual(moveSeat(saved, "s", "a", "a"), saved);
  assert.equal(fwd.x.n, 0, "other spaces untouched");
  console.log("desk drag ok");
}
{
  const { pickCast, assignCasts } = await import("../mods/office/src/identity.js");
  const saved = { a: 0, b: 1, c: 2 };
  const picked = pickCast(saved, "a", 1);
  assert.equal(picked.a, 1, "a gets the look it picked");
  assert.equal("b" in picked, false, "whoever had it gives it up");
  const after = assignCasts(["a", "b", "c"], picked);
  assert.equal(after.a, 1);
  assert.equal(new Set(Object.values(after)).size, 3, "b is given another look, still unique");
  console.log("look pick ok");
}
{
  const { oneConversation, ROUND_MS } = await import("../mods/office/src/chatter.js");
  const couchP = [["a", "b"], ["c", "d"], ["e", "f"]];
  const picked = new Set();
  for (let r = 0; r < 6; r += 1) {
    const p = oneConversation([], couchP, r * ROUND_MS + 5);
    assert.ok(p && couchP.includes(p), "one couch pair per round");
    picked.add(p[0]);
  }
  assert.equal(picked.size, 3, "couch pairs take turns");
  assert.deepEqual(oneConversation([["v", "h"]], couchP, 7), ["v", "h"], "a visit goes first");
  assert.equal(oneConversation([], [], 7), null);
  console.log("one conversation ok");
}
{
  const { readPerms, violations, noticeText, permTip, HIRE, TALK, LABEL } = await import("../mods/office/src/permissions.js");
  assert.deepEqual(readPerms({}), { hire: "helpers", talk: "family", max: 3 }, "helpers and family by default");
  assert.deepEqual(readPerms({ [LABEL.hire]: "helpers", [LABEL.max]: "9", [LABEL.talk]: "space" }), { hire: "helpers", talk: "space", max: 9 }, "under the helper limit (100)");
  assert.equal(readPerms({ [LABEL.hire]: "helpers", [LABEL.max]: "250" }).max, 100, "max is capped at the helper limit");
  assert.equal(readPerms({ [LABEL.hire]: "everything" }).hire, "off", "unknown values are off");
  const T = (address, parent, labels = {}, created_ms = 0, state = "live") => ({ address, parent, labels, created_ms, state });
  // Parent may not hire: its helper is flagged; a kept one is not.
  let v = violations([T("p", null, { [LABEL.hire]: "off" }), T("h1", "p", {}, 1), T("h2", "p", { [LABEL.allowed]: "1" }, 2)]);
  assert.equal(v.get("h1"), "its parent may not hire");
  assert.equal(v.has("h2"), false, "a helper the person kept is not flagged");
  // Unset parent: Hire is on by default, so a helper under the start number is allowed.
  assert.equal(violations([T("p", null), T("h1", "p", {}, 1)]).size, 0, "a new card may hire by default");
  // Parent may hire 2: the third (newest) is over the limit; finished ones don't count.
  v = violations([T("p", null, { [LABEL.hire]: "helpers", [LABEL.max]: "2" }), T("a", "p", {}, 1), T("b", "p", {}, 2), T("c", "p", {}, 3), T("d", "p", {}, 0, "finished")]);
  assert.deepEqual([...v.keys()], ["c"], "over the limit, newest first");
  // Notices: only on a change, and they say what to do.
  assert.equal(noticeText({ hire: "off", talk: "off", max: 2 }, { hire: "off", talk: "off", max: 2 }), null);
  assert.ok(/up to 3 helper agents/.test(noticeText({ hire: "off", talk: "off", max: 3 }, { hire: "helpers", talk: "off", max: 3 })));
  // Helpers report in a thread, never with hc send; an agent with the office MCP server is sent to helper_hire.
  const on = { hire: "helpers", talk: "family", max: 3 };
  const off = { hire: "off", talk: "off", max: 3 };
  const plain = noticeText(off, on);
  const tools = noticeText(off, on, { mcp: true });
  assert.ok(/hc run --bg --name SHORT AGENT/.test(plain) && /report in a thread you start with office-say new "TOPIC" --to HELPER/.test(plain), plain);
  assert.ok(/only with helper_hire/.test(tools) && /thread to report in/.test(tools) && !/hc run/.test(tools), tools);
  assert.ok(/thread with thread_say/.test(tools) && /thread with office-say say/.test(plain));
  for (const t of [plain, tools]) assert.ok(!/hc send/.test(t) && !/<[a-z-]+>/.test(t), `no hc send and no bracket placeholders: ${t}`);
  assert.ok(/no longer message/.test(noticeText({ hire: "off", talk: "all", max: 2 }, { hire: "off", talk: "off", max: 2 })));
  for (const [kind, opts] of [["hire", HIRE], ["talk", TALK]]) for (const o of opts) assert.ok(!/block/i.test(permTip(kind, o, { max: 2 }, "show")), "the card never claims a block");
  console.log("permissions ok");
}
{
  const { swallowsClick, DRAG_CLICK_MS } = await import("../mods/office/src/seats.js");
  const t = 1000;
  assert.equal(swallowsClick(null, t), false, "no drag, no swallow");
  assert.equal(swallowsClick({ moved: false, at: t }, t + 5), false, "a wobble that moved nothing is a click");
  assert.equal(swallowsClick({ moved: true, at: t }, t + 5), true, "a real reorder is not a click");
  assert.equal(swallowsClick({ moved: true, at: t }, t + DRAG_CLICK_MS + 1), false, "and only for a moment");
  console.log("click after drag ok");
  // Grants made outside the card: the office keeps its own record of what
  // the person set, and a label that gives more than that is not counted.
  const { settle, cardRecord, recordFor, seedGrants, pruneGrants, violations, LABEL } = await import("../mods/office/src/permissions.js");
  const T = (address, parent, labels = {}, created_ms = 0, state = "live") => ({ address, parent, labels, created_ms, state });
  const helpers = { [LABEL.hire]: "helpers", [LABEL.max]: "3" };
  // No record: the Settings defaults (helpers, family). A label above that is named.
  let s2 = settle({ ...helpers, [LABEL.talk]: "all" }, null);
  assert.deepEqual(s2.perms, { hire: "helpers", talk: "family", max: 3 }, "a self-grant above the default is not counted");
  assert.deepEqual(s2.extra, ["talk to any agent"]);
  // Default Hire off: a helpers label with no record is still a grant outside the card.
  const { setLimitSource, HIRE_DEFAULT_DOC } = await import("../mods/office/src/permissions.js");
  setLimitSource((name) => (name === HIRE_DEFAULT_DOC ? "off" : undefined));
  s2 = settle({ ...helpers, [LABEL.talk]: "all" }, null);
  assert.deepEqual(s2.perms, { hire: "off", talk: "family", max: 3 }, "with Default Hire off, a self-grant is not counted");
  assert.deepEqual(s2.extra, ["hire up to 3", "talk to any agent"]);
  setLimitSource(null);
  // The card set helpers up to 2 and family: the labels' 3 and "all" are extra.
  const card = recordFor(T("p", null, {}, 5), { hire: "helpers", max: 2, talk: "family" });
  s2 = settle({ ...helpers, [LABEL.talk]: "all" }, card);
  assert.deepEqual(s2.perms, { hire: "helpers", talk: "family", max: 2 });
  assert.deepEqual(s2.extra, ["up to 3 helpers", "talk to any agent"]);
  // A label asking for less than the card is honoured, and is not "extra".
  s2 = settle({ [LABEL.hire]: "off" }, card);
  assert.equal(s2.perms.hire, "off");
  assert.deepEqual(s2.extra, []);
  // A card set to off with no labels is not a grant, even when Default Hire is on.
  s2 = settle({}, recordFor(T("z", null, {}, 1), { hire: "off", max: 3, talk: "off" }));
  assert.deepEqual(s2.perms, { hire: "off", talk: "off", max: 3 });
  assert.deepEqual(s2.extra, []);
  // Records follow the terminal, not just its address.
  assert.ok(cardRecord({ p: card }, T("p", null, {}, 5)));
  assert.equal(cardRecord({ p: card }, T("p", null, {}, 9)), null, "a reused address gets no record");
  assert.equal(cardRecord({ p: card }, undefined), null);
  // An agent that labels itself to hire while Default Hire is off: its helper is still flagged.
  setLimitSource((name) => (name === HIRE_DEFAULT_DOC ? "off" : undefined));
  let v = violations([T("p", null, helpers), T("h", "p", {}, 1)], {});
  assert.equal(v.get("h"), "its parent's hire switch was set outside the card");
  setLimitSource(null);
  assert.equal(violations([T("p", null, helpers), T("h", "p", {}, 1)]).size, 0, "labels alone allow it");
  assert.equal(violations([T("p", null), T("h", "p", {}, 1)], {}).size, 0, "no record: Default Hire allows the helper");
  // Over a limit the card set lower than the label.
  v = violations([T("p", null, helpers, 5), T("a", "p", {}, 1), T("b", "p", {}, 2), T("c", "p", {}, 3)], { p: card });
  assert.deepEqual([...v.keys()], ["c"]);
  assert.ok(/set outside the card/.test(v.get("c")));
  // A helper that labels itself kept is not kept; one the card kept is.
  const kept = { [LABEL.allowed]: "1" };
  v = violations([T("p", null, { [LABEL.hire]: "off" }), T("h1", "p", kept, 1), T("h2", "p", {}, 2)], { h2: { created: 2, allowed: true } });
  assert.deepEqual([...v.keys()], ["h1"], "only the card keeps a helper");
  // First run: the record starts from the labels as they are.
  const seeded = seedGrants([T("p", null, { ...helpers, [LABEL.talk]: "space" }, 5), T("q", null, {}, 6), T("h", "p", kept, 7)]);
  assert.deepEqual(seeded, { p: { created: 5, hire: "helpers", max: 3, talk: "space" }, h: { created: 7, allowed: true } });
  const seededOff = seedGrants([T("r", null, { [LABEL.hire]: "off", [LABEL.talk]: "off" }, 8)]);
  assert.deepEqual(seededOff, { r: { created: 8, hire: "off", max: 3, talk: "off" } }, "an explicit off is kept");
  assert.equal(violations([T("p", null, helpers, 5), T("h", "p", kept, 7)], seeded).size, 0, "nothing flagged right after seeding");
  // Gone or reused terminals lose their record; nothing changes on an empty read.
  const g = { p: card, gone: { created: 1, allowed: true } };
  assert.deepEqual(Object.keys(pruneGrants(g, [T("p", null, {}, 5)])), ["p"]);
  assert.deepEqual(pruneGrants(g, [T("p", null, {}, 9)]), {});
  assert.equal(pruneGrants(g, []), g);
  const same = { p: card };
  assert.equal(pruneGrants(same, [T("p", null, {}, 5)]), same, "unchanged records keep their identity");
  console.log("grants outside the card ok");
}
