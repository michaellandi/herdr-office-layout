import assert from "node:assert/strict";
import { countDirt, dirtArgs, dirtWords, pile } from "../mods/office/dirt.js";
import { parseGauge, headWords, pressure } from "../mods/office/head.js";
import { askFingerprint } from "../mods/office/ask.js";
import { notices } from "../mods/office/notices.js";
import { Clocks } from "../mods/office/punch.js";
import { assignCasts, CAST } from "../mods/office/identity.js";
import { assignSeats, moveSeat, SEAT_KEEP_MS } from "../mods/office/seats.js";
import { assignRooms } from "../mods/office/rooms.js";
import { layoutFloor, bridgeLayout, wallDrop } from "../mods/office/place.js";
import { deliver, deliverKeys, answerText, keyList, stillSameMenu } from "../mods/office/send.js";
import { dirBase, keepDashSpaces } from "../mods/office/text.js";
import { matches } from "../mods/office/filter.js";
import { STATUS } from "../mods/office/theme.js";

const dirt = countDirt("M  src/secret/token.js\nA  other\nUU both\n?? dir/\n");
assert.deepEqual(dirt, { files: 4, conflicts: 1 });
assert.equal(JSON.stringify(dirt).includes("secret"), false);
assert.equal(pile(4), 2);
assert.equal(dirtWords({ files: 7, conflicts: 0 }), "7 uncommitted");
const args = dirtArgs("/tmp/repo");
assert.ok(args.includes("--no-optional-locks"));
assert.ok(args.includes("core.fsmonitor=false"));
assert.ok(args.includes("--porcelain=v1"));
assert.equal(args.filter((part) => part === "status").length, 1);

const gauge = parseGauge("screen-line-PRIVATE-TEXT | claude-opus-4.6 | Context: 81% | ~/Users/hidden\n");
assert.equal(gauge.used, 81);
assert.equal(gauge.model, "opus-4.6");
assert.equal(JSON.stringify(gauge).includes("PRIVATE"), false);
assert.equal(JSON.stringify(gauge).includes("hidden"), false);
assert.equal(pressure(81), "hot");
assert.equal(headWords(gauge), "81% full · not much room left");
assert.equal(parseGauge("tests passed 94%\n"), null);
assert.equal(parseGauge("model | ◑ 58%\n").used, 58);

const secretAsk = "Do you want me to read /Users/secret-name/tokens?";
const fp = askFingerprint(secretAsk + "\n");
assert.equal(typeof fp, "number");
assert.equal(JSON.stringify(fp).includes("secret"), false);
assert.equal(askFingerprint("Do you want me to read /Users/secret-name/tokens?\n"), fp);
assert.equal(askFingerprint("nothing here\n"), null);

const planted = "/Users/secret-name/clients/hidden-merger/api";
const list = notices({
  people: [
    { id: "a", name: "Ada", status: "working", cwd: planted },
    { id: "b", name: "Bo", status: "blocked", cwd: planted },
  ],
});
assert.equal(list[0].text, "Ada and Bo are both in api");
assert.equal(list[0].text.includes("secret"), false);
assert.equal(list[0].text.includes("hidden"), false);
assert.equal(dirBase(planted), "api");

const same = notices({
  people: [
    { id: "a", name: "Ada", status: "blocked", askFp: 7, cwd: "/w/one" },
    { id: "b", name: "Bo", status: "blocked", askFp: 7, cwd: "/w/two" },
  ],
});
assert.equal(same[0].text, "Ada and Bo are stuck on the same thing");
assert.equal(JSON.stringify(same).includes("password"), false);

const clocks = new Clocks(() => 10_000);
clocks.observe([{ id: "a", status: "working", since: 10_000 }], 10_000);
clocks.observe([{ id: "a", status: "blocked", since: 70_000 }], 70_000);
const office = clocks.office(70_000);
assert.equal(office.spent.working, 60_000);
assert.ok(office.waiting >= 0);

const casts = assignCasts(["t1", "t2"], {});
const again = assignCasts(["t2", "t1", "t3"], casts);
assert.equal(again.t1, casts.t1);
assert.equal(again.t2, casts.t2);
assert.ok(CAST[again.t1]);
for (const cast of CAST) {
  for (const status of Object.values(STATUS)) assert.notEqual(cast.body.toLowerCase(), status.fg.toLowerCase());
}

const first = assignSeats(new Map([["s", ["b", "a"]]]), {});
const second = assignSeats(new Map([["s", ["a", "b", "c"]]]), first.saved);
assert.deepEqual(second.order.slice(0, 2), ["a", "b"]);
assert.equal(second.order[2], "c");
assert.equal(second.saved.a.n, first.saved.a.n);
assert.equal(second.saved.b.n, first.saved.b.n);
assert.ok(second.saved.c.n > first.saved.a.n && second.saved.c.n > first.saved.b.n);

// A reorder survives the agent list being empty for a moment (start, layout
// load): seats of agents not listed are kept, and come back in the same order.
{
  const t = 1_000_000;
  let seats = assignSeats(new Map([["s", ["t1", "t3", "t11"]]]), {}, t).saved;
  seats = moveSeat(seats, "s", "t11", "t1");
  const order = (m) => Object.keys(m).filter((a) => m[a].space === "s").sort((a, b) => m[a].n - m[b].n);
  assert.deepEqual(order(seats), ["t11", "t1", "t3"]);
  const empty = assignSeats(new Map(), seats, t + 1000).saved;
  assert.deepEqual(order(empty), ["t11", "t1", "t3"]);
  const back = assignSeats(new Map([["s", ["t1", "t3", "t11"]]]), empty, t + 2000);
  assert.deepEqual(back.order, ["t11", "t1", "t3"]);
  // One agent gone for a while keeps its place; a newcomer goes after everyone.
  const partly = assignSeats(new Map([["s", ["t1", "t3", "t20"]]]), back.saved, t + 3000);
  assert.deepEqual(partly.order, ["t1", "t3", "t20"]);
  const again = assignSeats(new Map([["s", ["t1", "t3", "t11", "t20"]]]), partly.saved, t + 4000);
  assert.deepEqual(again.order, ["t11", "t1", "t3", "t20"]);
  // Moving among the listed desks with an unlisted one held in between.
  const moved = moveSeat(partly.saved, "s", "t20", "t1");
  assert.deepEqual(order(moved), ["t11", "t20", "t1", "t3"]);
  // Let go after SEAT_KEEP_MS unseen; an old entry without `seen` gets the full wait.
  assert.ok(!assignSeats(new Map(), back.saved, t + 2000 + SEAT_KEEP_MS).saved.t11);
  assert.ok(assignSeats(new Map(), { x: { space: "s", n: 0 } }, t).saved.x);
  // An agent moved to another space takes a new seat there.
  const elsewhere = assignSeats(new Map([["s", ["t1", "t3"]], ["s2", ["t11"]]]), back.saved, t + 5000).saved;
  assert.deepEqual(elsewhere.t11, { space: "s2", n: 0, seen: t + 5000 });
}

const rooms = assignRooms([{ id: "one", name: "One" }]);
assert.equal(rooms.size, 0);
const two = assignRooms([{ id: "one", name: "One" }, { id: "two", name: "Two" }]);
assert.equal(two.size, 2);
assert.notEqual(two.get("one").fill, two.get("two").fill);

const scene = layoutFloor({
  width: 1200,
  height: 480,
  groups: [{
    id: "s",
    name: "harbor",
    tint: two.get("one"),
    people: [
      { address: "w", status: "working" },
      { address: "b", status: "blocked" },
      { address: "i", status: "idle" },
      { address: "d", status: "done" },
      { address: "u", status: "unsure" },
    ],
  }],
});
const desk = scene.rugs[0].desks.find((item) => item.address === "w");
assert.equal(scene.spots.w.where, "desk");
assert.ok(scene.spots.w.x < desk.x && scene.spots.w.y <= desk.y);
assert.ok(scene.spots.b.y > desk.y);
assert.ok(scene.spots.i.x < scene.lounge.x + scene.lounge.w);
assert.equal(scene.spots.b.pose, "hand");
assert.equal(scene.spots.i.pose, "doze");
assert.equal(scene.spots.u.where, "shelf");
assert.equal(scene.spots.d.where, "lounge");
assert.equal(scene.rugs[0].seat.space, "s");

assert.deepEqual(keyList(["down", "down", "enter"]), ["down", "down", "enter"]);
assert.deepEqual(keyList(["1"]), ["1"]);
assert.equal(keyList(["ctrl+c"]), null);
assert.equal(keyList([]), null);
assert.equal(keyList(["y", "rm -rf"]), null);
assert.equal(answerText("  please rerun the login spec  "), "please rerun the login spec\n");
assert.equal(answerText("\u001b[A"), null);

let calls = 0;
const hc = async (argv) => {
  calls += 1;
  assert.deepEqual(argv.slice(0, 2), ["send", "t3"]);
  return { code: 0, stdout: "", stderr: "" };
};
const skipped = await deliver(hc, "t3", "y", false);
assert.equal(skipped.skipped, true);
assert.equal(calls, 0);
const sent = await deliver(hc, "t3", "y", true);
assert.equal(sent.ok, true);
assert.equal(calls, 1);

const keyed = [];
const hcKeys = async (argv) => { keyed.push(argv); return { code: 0 }; };
assert.equal((await deliverKeys(hcKeys, "t4", ["1"], false)).skipped, true);
assert.equal((await deliverKeys(hcKeys, "t4", ["ctrl+c"], true)).skipped, true);
assert.equal((await deliverKeys(hcKeys, "t4", ["down", "enter"], true)).ok, true);
assert.deepEqual(keyed, [["keys", "t4", "down", "enter"]]);
assert.equal(stillSameMenu({ menu: ["Allow", "Deny"] }, { menu: ["Allow", "Deny"], approve: ["enter"] }).approve[0], "enter");
assert.equal(stillSameMenu({ menu: ["Allow", "Deny"] }, { menu: ["Deny", "Allow"] }), null);
assert.equal(stillSameMenu({ approve: ["y"] }, null).approve[0], "y");

const person = { name: "Ada", programName: "Codex", tabName: "flaky-login", spaceName: "harbor", status: "blocked", branch: "fix/flaky", dir: "harbor-web", model: "codex" };
assert.equal(matches(person, "flaky needs", "blocked"), true);
assert.equal(matches(person, "flaky", "idle"), false);

// Plain terminals get a desk as "shell"; an agent in the same terminal wins.
import("../mods/office/people.js").then(({ withShells }) => {
  const sp = [{ id: "s1", name: "harbor", tabs: [{ id: "tb1", index: 1, name: "api" }, { id: "tb2", index: 2, name: "web" }] }];
  const pn = [{ pane: "p1", terminal: "t1", tab: "tb1" }, { pane: "p2", terminal: "t2", tab: "tb2" }, { pane: "p3", terminal: null, tab: "tb2", mod: "x" }];
  const got = withShells([{ address: "t1", space: "s1", tab: "tb1", status: "working" }], pn, sp);
  assert.equal(got.length, 2);
  assert.equal(got[1].address, "t2");
  assert.equal(got[1].status, "shell");
  assert.equal(got[1].tab_name, "web");
  console.log("logic ok");
});

// A renamed agent (pane.rename) goes by that name; the cast name stays for
// looks and filtering, and a blank or control-character name falls back.
{
  const { buildPeople, personName } = await import("../mods/office/people.js");
  const cast = CAST[0];
  assert.equal(personName({}, { name: "Reviewer" }, cast), "Reviewer");
  assert.equal(personName({ pane_name: "Lint bot" }, null, cast), "Lint bot");
  assert.equal(personName({}, { name: "   " }, cast), cast.name);
  assert.equal(personName({}, null, cast), cast.name);
  const people = buildPeople({
    agents: [{ address: "t1", pane: "p1", space: "s1", tab: "x1", status: "working", program: { name: "Claude Code" } }],
    spaces: [{ id: "s1", index: 0, tabs: [] }],
    panes: [{ pane: "p1", terminal: "t1", name: "Reviewer", cwd: null }],
    casts: { t1: 0 }, seats: {}, since: {}, now: 0,
  });
  assert.equal(people[0].name, "Reviewer");
  assert.equal(people[0].castName, cast.name);
  assert.equal(people[0].pane, "p1");
  assert.ok(matches(people[0], cast.name.toLowerCase()));
  assert.ok(matches(people[0], "reviewer"));
}

// Hire names: the new tab's pane is found by the tabs that were there before.
{
  const { newHirePane } = await import("../mods/office/people.js");
  const pending = { space: "s1", tabs: ["x1"], name: "Reviewer", at: 0 };
  const before = [{ id: "s1", tabs: [{ id: "x1" }] }];
  const after = [{ id: "s1", tabs: [{ id: "x1" }, { id: "x2" }] }];
  const panes = [{ pane: "p1", tab: "x1", terminal: "t1" }, { pane: "p2", tab: "x2", terminal: "t2" }];
  assert.equal(newHirePane(before, panes, pending), null);
  assert.equal(newHirePane(after, panes, pending), "p2");
  assert.equal(newHirePane(after, [{ pane: "m", tab: "x2", terminal: null }], pending), null);
  assert.equal(newHirePane(after, panes, { ...pending, space: "nope" }), null);
}

// Helpers in front of a desk: needs-you, then busy, then done, then the rest;
// start time within a group; the three shown are the most active.
{
  const { orderHelpers, helperRank } = await import("../mods/office/helperorder.js");
  const { helpersByParent } = await import("../mods/office/people.js");
  assert.equal(helperRank({ status: "blocked" }), 0);
  assert.equal(helperRank({ status: "working" }), 1);
  assert.equal(helperRank({ status: null }, "npm test"), 1, "a plain command running is busy");
  assert.equal(helperRank({ status: "done" }, "npm test"), 2, "done stays done, as the floor draws it");
  assert.equal(helperRank({ status: "done" }), 2);
  assert.equal(helperRank({ status: "idle" }), 3);
  assert.equal(helperRank({ status: null }), 3);
  const t = (address, status, created) => ({ address, parent: "t1", state: "live", status, created_ms: created });
  const terms = [t("t2", "idle", 100), t("t3", "idle", 200), t("t4", "done", 300), t("t5", "working", 400), t("t6", "working", 350), t("t7", "blocked", 500)];
  const shown = helpersByParent(terms, [], 3).get("t1").map((h) => h.address);
  assert.deepEqual(shown, ["t7", "t6", "t5"], "needs-you first, then working by start time; idle ones are cut");
  const all = helpersByParent(terms, [], 12).get("t1").map((h) => h.address);
  assert.deepEqual(all, ["t7", "t6", "t5", "t4", "t2", "t3"]);
  // Stable: the same statuses give the same order, whatever order they come in.
  const shuffled = helpersByParent([terms[3], terms[0], terms[5], terms[2], terms[4], terms[1]], [], 12).get("t1").map((h) => h.address);
  assert.deepEqual(shuffled, all);
  // Without a start time, the order they came in.
  const plain = orderHelpers([{ address: "a", status: "idle" }, { address: "b", status: "idle" }, { address: "c", status: "working" }]).map((h) => h.address);
  assert.deepEqual(plain, ["c", "a", "b"]);
  // What a helper runs (read by the floor) counts.
  const cmds = { t2: "cargo build" };
  const withCmd = helpersByParent(terms.filter((x) => x.status === "idle"), [], 1, (a) => cmds[a] || null).get("t1").map((h) => h.address);
  assert.deepEqual(withCmd, ["t2"]);
  const withCmd3 = helpersByParent([t("t3", "idle", 200), t("t2", "idle", 100)], [], 1, (a) => (a === "t3" ? "npm test" : null)).get("t1").map((h) => h.address);
  assert.deepEqual(withCmd3, ["t3"], "a busy helper started later still beats an idle one");
  // Paned (promoted) and finished terminals are not helpers.
  const mixed = helpersByParent([t("t2", "working", 1), { ...t("t3", "working", 2), state: "exited" }, t("t4", "idle", 3)], [{ terminal: "t2" }], 3).get("t1").map((h) => h.address);
  assert.deepEqual(mixed, ["t4"]);
}

// A helper stands for its whole subtree (subtree.js): ranked by the most
// active agent below it, counted by how many are below it, any depth, with
// machine-qualified addresses; finished terminals and cycles are ignored.
{
  const { childrenOf, descendants, subtreeRank, parentAddress, DEPTH_CAP } = await import("../mods/office/subtree.js");
  const { helpersByParent } = await import("../mods/office/people.js");
  const t = (address, parent, status, created = 1, extra = {}) => ({ address, parent, state: "live", status, created_ms: created, ...extra });
  // t1 (desk) > coord > { trackg2 idle, h0 > h0a > h0aa working }
  const terms = [t("coord", "t1", "idle", 1), t("trackg2", "coord", "idle", 2), t("h0", "coord", "idle", 3), t("h0a", "h0", "idle", 4), t("h0aa", "h0a", "working", 5),
    t("lone", "t1", "idle", 6), t("busy", "t1", "working", 7), t("busy2", "t1", "working", 8), t("busy3", "t1", "working", 9)];
  const map = helpersByParent(terms, [], 3);
  assert.deepEqual(map.get("t1").map((h) => h.address), ["coord", "busy", "busy2"], "a working great-grandchild makes coord rank as working (started first, so first), and the idle lone helper and the third working one are cut");
  const coord = map.get("t1").find((h) => h.address === "coord");
  assert.equal(coord.lift, "working", "coord looks busy because h0aa works");
  assert.equal(map.get("t1").find((h) => h.address === "busy").lift, null);
  assert.equal(coord.below, 4, "coord has 4 agents below it, at depth 3 and 4");
  assert.equal(map.get("t1").find((h) => h.address === "busy").below, 0);
  assert.deepEqual(descendants(childrenOf(terms, []), "coord").map((d) => [d.node.address, d.depth]), [["trackg2", 1], ["h0", 1], ["h0a", 2], ["h0aa", 3]]);
  // Lifting changes the cut: without the working leaf, coord is idle and loses to the working ones.
  const idleLeaf = helpersByParent(terms.map((x) => (x.address === "h0aa" ? { ...x, status: "idle" } : x)), [], 4).get("t1").map((h) => h.address);
  assert.deepEqual(idleLeaf, ["busy", "busy2", "busy3", "coord"], "idle subtree ranks with the rest, in start order");
  const withLeaf = helpersByParent(terms, [], 4).get("t1").map((h) => h.address);
  assert.deepEqual(withLeaf, ["coord", "busy", "busy2", "busy3"]);
  // A blocked agent deep down makes its ancestor "needs you", first of all.
  const blockedDeep = helpersByParent([...terms, t("deep", "h0aa", "blocked", 10)], [], 3).get("t1").map((h) => h.address);
  assert.equal(blockedDeep[0], "coord");
  // Rank by command too (a plain command reports no status).
  const children = childrenOf([t("a", "t1", "idle"), t("b", "a", "idle")], []);
  assert.equal(subtreeRank(children.get("t1")[0], children, null), 3);
  assert.equal(subtreeRank(children.get("t1")[0], children, (x) => (x === "b" ? "npm test" : null)), 1);
  // Status of the top helper itself counts when nothing below is more active.
  assert.equal(subtreeRank({ address: "z", status: "done" }, new Map(), null), 2);
  // A cycle (a and b name each other, or a names itself) ends the walk.
  const cyc = childrenOf([t("a", "b", "idle"), t("b", "a", "working"), t("c", "c", "idle")], []);
  assert.deepEqual(descendants(cyc, "a").map((d) => d.node.address), ["b"]);
  assert.deepEqual(descendants(cyc, "c"), []);
  assert.equal(subtreeRank({ address: "a", status: "idle" }, cyc, null), 1);
  assert.equal(helpersByParent([t("a", "b", "idle"), t("b", "a", "idle")], [], 3).get("a")[0].below, 1);
  // The depth cap: a chain longer than DEPTH_CAP is cut there.
  const chain = [];
  for (let i = 1; i <= DEPTH_CAP + 4; i++) chain.push(t(`n${i}`, i === 1 ? "t1" : `n${i - 1}`, "idle"));
  assert.equal(descendants(childrenOf(chain, []), "n1").length, DEPTH_CAP);
  // Machine-qualified addresses group the same way; a bare parent on a qualified child is on its machine.
  const remote = [t("studio/t1d", "studio/t1", "idle"), t("studio/t1e", "studio/t1d", "working"), t("studio/t1f", "t1d", "idle"), t("t1d", "t1", "idle")];
  const rm = helpersByParent(remote, [], 3);
  assert.deepEqual([...rm.keys()].sort(), ["studio/t1", "studio/t1d", "t1"]);
  assert.equal(rm.get("studio/t1")[0].below, 2);
  assert.equal(rm.get("t1")[0].below, 0, "the local t1d is another terminal than studio/t1d");
  assert.equal(parentAddress({ address: "studio/t1d", parent: "t1" }), "studio/t1");
  assert.equal(parentAddress({ address: "t1d", parent: "t1" }), "t1");
  assert.equal(parentAddress({ address: "t1d" }), null);
  // Finished terminals are ignored, and so is what hangs only from them; a promoted one (it has a pane) is a desk.
  const gone = helpersByParent([t("c1", "t1", "idle"), t("c2", "c1", "working", 2, { state: "exited" }), t("c3", "c2", "working"), t("c4", "c1", "idle", 4)], [], 3);
  assert.equal(gone.get("t1")[0].below, 1);
  assert.equal(gone.get("t1")[0].address, "c1");
  assert.equal(subtreeRank(gone.get("t1")[0], childrenOf([t("c1", "t1", "idle"), t("c2", "c1", "working", 2, { state: "exited" })], []), null), 3);
  const promoted = helpersByParent([t("p1", "t1", "idle"), t("p2", "p1", "working")], [{ terminal: "p1" }], 3);
  assert.equal(promoted.has("t1"), false);
  assert.equal(promoted.get("p1")[0].address, "p2");
}

// Tree connectors and "whose helper" (subtree.js layoutTree).
{
  const { layoutTree } = await import("../mods/office/subtree.js");
  // root > a > { a1 > a1x, a2 }, b
  const rows = layoutTree([
    { address: "a", depth: 1, parent: "r" }, { address: "a1", depth: 2, parent: "a" }, { address: "a1x", depth: 3, parent: "a1" },
    { address: "a2", depth: 2, parent: "a" }, { address: "b", depth: 1, parent: "r" },
  ]);
  const g = Object.fromEntries(rows.map((x) => [x.address, x.guides]));
  assert.deepEqual(g.a, ["tee"]);
  assert.deepEqual(g.a1, ["pass", "tee"]);
  assert.deepEqual(g.a1x, ["pass", "pass", "elbow"], "a1 has a later sibling a2, so its line passes");
  assert.deepEqual(g.a2, ["pass", "elbow"]);
  assert.deepEqual(g.b, ["elbow"]);
  const of = Object.fromEntries(rows.map((x) => [x.address, x.of]));
  assert.equal(of.a1, null, "right under its parent");
  assert.equal(of.a1x, null);
  assert.equal(of.a2, "a", "a2 is a child of a but a1x is above it");
  assert.equal(of.a, null, "depth 1 is the root's own");
  assert.deepEqual(layoutTree([]), []);
}

// Lookups over Herdr's lists (lookup.js indexBy, used by source.js termOf,
// agentOf, paneOfTerminal and paneById): one Map instead of a find per member.
{
  const { indexBy } = await import("../mods/office/lookup.js");
  const list = [{ address: "t1", n: 1 }, null, { address: "t2" }, { address: "t1", n: 2 }, { address: "" }, { name: "no address" }];
  const m = indexBy(list, (x) => x.address);
  assert.deepEqual([...m.keys()], ["t1", "t2"], "missing, empty and null are skipped");
  assert.equal(m.get("t1").n, 1, "the first wins, as find does");
  assert.equal(indexBy(null, (x) => x.address).size, 0);
  assert.equal(indexBy([{ terminal: "t3", pane: "p1" }], (x) => x.terminal).get("t3").pane, "p1");
  // 300 terminals and 32 members: one pass, then lookups.
  const many = Array.from({ length: 300 }, (_, i) => ({ address: `t${i}` }));
  const idx = indexBy(many, (x) => x.address);
  for (let i = 0; i < 32; i++) assert.equal(idx.get(`t${i * 9}`), many.find((x) => x.address === `t${i * 9}`));
  console.log("lookups ok");
}

// ps.js: the arguments of a row are split on first use, and the children map
// is built once per table (the floor asks once per desk).
{
  const { parseProcessTable, descendantsOf } = await import("../mods/office/ps.js");
  const text = ["  100     1  01:00:00 zsh -zsh", "  200   100  00:30 node node build.js --watch", "  300   200  00:05 npm npm test -- --run", "  400     1  00:01 sleep"].join("\n");
  const t = parseProcessTable(text);
  assert.deepEqual(t.get(300).argv, ["npm", "test", "--", "--run"]);
  assert.deepEqual(t.get(400).argv, ["sleep"], "no arguments: the name");
  assert.deepEqual(Object.keys(t.get(200)), ["pid", "ppid", "age", "name", "argv0", "argv"], "argv is still an own field");
  const first = descendantsOf(t, [100]);
  assert.deepEqual(first.map((r) => [r.pid, r.depth, r.argv[0]]), [[300, 1, "npm"], [200, 0, "node"]]);
  assert.deepEqual(descendantsOf(t, [100]), first, "the same answer from the kept children map");
  assert.deepEqual(descendantsOf(t, [200]).map((r) => r.pid), [300]);
  console.log("process table ok");
}

// The once-per-turn cache (turncache.js): read once per turn, a new turn at
// the turn's end (its microtasks) or after TURN_MS, and writes the office
// makes itself never stale.
{
  const { makeTurnCache, TURN_MS } = await import("../mods/office/turncache.js");
  assert.equal(TURN_MS, 1000);
  let clock = 1000;
  const ends = [];
  const c = makeTurnCache({ now: () => clock, later: (fn) => ends.push(fn) });
  let reads = 0;
  const read = () => ++reads;
  assert.equal(c.once("list:terminals", read), 1);
  assert.equal(c.once("list:terminals", read), 1, "the same turn reads once");
  assert.equal(reads, 1);
  // The turn ends (its microtasks run): the next read asks again.
  ends.shift()();
  assert.equal(c.once("list:terminals", read), 2);
  // A turn whose microtasks never ran still ends after TURN_MS.
  clock += TURN_MS - 1;
  assert.equal(c.once("list:terminals", read), 2, "under the cap: still this turn");
  clock += 1;
  assert.equal(c.once("list:terminals", read), 3, "at the cap: a new turn");
  // An old turn's end does not end a newer turn.
  ends.shift()();
  assert.equal(c.once("list:terminals", read), 3);
  // Derived Maps are built once per turn, and go with the lists.
  let builds = 0;
  const build = () => { builds++; return new Map([["t1", { address: "t1" }]]); };
  c.keyed("termOf", build); c.keyed("termOf", build);
  assert.equal(builds, 1);
  // A write the office makes (source.js setShared) forgets that value only.
  let limit = 100, other = "x";
  assert.equal(c.once("shared:office.hireLimit", () => limit), 100);
  assert.equal(c.once("shared:office.other", () => other), "x");
  limit = 4; other = "y";
  c.forget("shared:office.hireLimit");
  assert.equal(c.once("shared:office.hireLimit", () => limit), 4, "a write is seen in the same turn");
  assert.equal(c.once("shared:office.other", () => other), "x", "other values stay this turn's");
  // A command or hc call (source.js run, hc) forgets the lists and their Maps, not the shared values.
  const n = reads;
  c.forgetLists((k) => k.startsWith("list:"));
  assert.equal(c.once("list:terminals", read), n + 1, "a terminal started or ended this turn is seen");
  c.keyed("termOf", build);
  assert.equal(builds, 2, "the Maps are rebuilt from the new lists");
  assert.equal(c.once("shared:office.other", () => "z"), "x");
  // A turn token (source.js turnToken) is one object per turn, and a new one
  // once the lists are forgotten, so what a view keeps under it goes too.
  const tok1 = c.once("list:turn", () => ({}));
  assert.equal(c.once("list:turn", () => ({})), tok1);
  c.forgetLists((k) => k.startsWith("list:"));
  assert.notEqual(c.once("list:turn", () => ({})), tok1);
  ends.splice(0).forEach((f) => f());
  const tok2 = c.once("list:turn", () => ({}));
  ends.splice(0).forEach((f) => f());
  assert.notEqual(c.once("list:turn", () => ({})), tok2, "a new turn, a new token");
  // Forgetting with no turn open is harmless.
  const d = makeTurnCache({ now: () => 0, later: () => {} });
  d.forget("x"); d.forgetLists();
  assert.equal(d.once("x", () => 7), 7);
  console.log("turn cache ok");
}

// violations and labelPlan take a precomputed effectiveAll (opts.eff), so the
// floor's tick works the switches out once: the same answers either way.
{
  const P = await import("../mods/office/permissions.js");
  const T = (address, parent, labels = {}, created_ms = 0) => ({ address, parent, labels, created_ms, state: "live" });
  const D = T("d", null, { [P.LABEL.hire]: "helpers", [P.LABEL.max]: "2", [P.LABEL.talk]: "family" }, 1);
  const list = [D, T("h1", "d", {}, 2), T("h2", "d", {}, 3), T("h3", "d", {}, 4), T("h4", "h1", {}, 5)];
  const grants = { d: P.recordFor(D, { hire: "helpers", max: 2, talk: "family" }) };
  const desks = new Set(["d"]);
  const eff = P.effectiveAll(list, grants, { desks });
  assert.deepEqual([...P.violations(list, grants, { desks, eff })], [...P.violations(list, grants, { desks })]);
  assert.deepEqual(P.labelPlan(list, grants, { desks, eff }), P.labelPlan(list, grants, { desks }));
  assert.ok(P.violations(list, grants, { desks, eff }).size > 0, "the extras are still flagged");
  // treeState: the same switches, flags and budgets, worked out once.
  const st = P.treeState(list, grants, { desks });
  assert.deepEqual([...st.eff.entries()].map(([k, v]) => [k, v.perms]), [...eff.entries()].map(([k, v]) => [k, v.perms]));
  assert.deepEqual([...st.violations], [...P.violations(list, grants, { desks })]);
  assert.deepEqual(st.budgetOf("d"), P.treeBudget(list, grants, "d", { desks }));
  assert.equal(st.budgetOf("d"), st.budgetOf("d"), "a desk's budget is worked out once and kept");
  assert.deepEqual(st.budgetOf("nobody"), P.treeBudget(list, grants, "nobody", { desks }));
  // Without card records the labels are taken at their word, as before.
  assert.deepEqual([...P.treeState(list, undefined, { desks }).violations], [...P.violations(list, undefined, { desks })]);
  assert.equal(P.treeState(null, grants).violations.size, 0);
  // treeNotices only looks at a helper whose switches changed.
  let asked = 0;
  const eff2 = P.effectiveAll(list, grants, { desks });
  const prev = P.treeNotices(new Map(), eff2).next;
  const same = P.treeNotices(prev, eff2, new Set(), () => { asked++; return false; });
  assert.deepEqual(same.list, []);
  assert.equal(asked, 0, "nothing changed: no label is looked at");
  const narrowed = { ...grants, d: P.recordFor(D, { hire: "off", max: 2, talk: "family" }) };
  const changed = P.treeNotices(prev, P.effectiveAll(list, narrowed, { desks }), new Set(), () => { asked++; return false; });
  assert.ok(changed.list.length > 0 && asked > 0, "a change is told, as before");
  console.log("shared switches ok");
}

// The working row a draw reads (working.js workingShown): the timer's result
// for the shown thread only.
{
  const { workingShown, workingMembers } = await import("../mods/office/working.js");
  const thread = { id: "th-1", from: "t1", members: ["t1", "t2", "t3"], messages: [{ from: "t1", kind: "ask", text: "go @t2", at: 5000 }] };
  const status = { t2: { status: "working", since: 6000 }, t3: { status: "idle", since: 1 } };
  const who = workingMembers(thread, (a) => status[a] || null);
  assert.deepEqual(who, ["t2"]);
  assert.deepEqual(workingShown({ id: "th-1", who }, thread), ["t2"]);
  assert.deepEqual(workingShown({ id: "th-2", who }, thread), [], "another thread's result is not drawn");
  assert.deepEqual(workingShown(null, thread), []);
  assert.deepEqual(workingShown({ id: "th-1", who }, null), []);
  assert.deepEqual(workingShown({ id: "th-1" }, thread), []);
  // The message window: the newest MESSAGE_WINDOW, more per Show older.
  const { windowStart, MESSAGE_WINDOW } = await import("../mods/office/working.js");
  assert.equal(MESSAGE_WINDOW, 30);
  assert.equal(windowStart(420), 390);
  assert.equal(windowStart(420, 60), 360);
  assert.equal(windowStart(10), 0, "a short thread is drawn whole");
  assert.equal(windowStart(420, 1000), 0);
  assert.equal(windowStart(0), 0);
  assert.equal(windowStart(null, null), 0);
  assert.equal(windowStart(420, 0), 390, "a bad count asks for the default");
  console.log("working row ok");
}

// Update notices (update.js): versions, when to ask, ETags, the notice and
// dot, and every reason the Update button refuses.
{
  const U = await import("../mods/office/update.js");
  // Versions.
  assert.equal(U.compareVersions("1.4.0", "v1.5.0"), -1);
  assert.equal(U.compareVersions("v1.10.0", "1.9.9"), 1, "numeric, not text");
  assert.equal(U.compareVersions("1.5.0", "1.5.0"), 0);
  assert.equal(U.compareVersions("1.5.0-rc.1", "1.5.0"), -1, "a prerelease is lower");
  assert.equal(U.compareVersions("1.5.0-rc.2", "1.5.0-rc.10"), -1);
  assert.equal(U.compareVersions("1.5.0-alpha", "1.5.0-alpha.1"), -1);
  assert.equal(U.compareVersions("1.5.0-1", "1.5.0-alpha"), -1, "numbers sort before words");
  assert.equal(U.compareVersions("1.5.0+build.9", "1.5.0"), 0, "build metadata is ignored");
  assert.equal(U.compareVersions("1.5", "1.4.0"), null);
  assert.equal(U.compareVersions("latest", "1.4.0"), null);
  assert.equal(U.parseVersion("01.2.3"), null, "no leading zeros");
  assert.ok(U.isNewer("1.5.0", "1.4.0"));
  assert.ok(!U.isNewer("1.4.0", "1.4.0"));
  assert.ok(!U.isNewer(undefined, "1.4.0"));
  // The switch: unset means on, only an explicit false is off.
  assert.equal(U.checkOn(undefined), true);
  assert.equal(U.checkOn(null), true);
  assert.equal(U.checkOn(true), true);
  assert.equal(U.checkOn("false"), true);
  assert.equal(U.checkOn(false), false);
  // When to ask.
  const now = 1_800_000_000_000;
  assert.ok(U.checkDue(undefined, now), "never asked");
  assert.ok(!U.checkDue({ checkedAt: now - U.DAY_MS + 1000 }, now), "asked today");
  assert.ok(U.checkDue({ checkedAt: now - U.DAY_MS }, now), "a day old");
  assert.ok(U.checkDue({ checkedAt: now + 2 * U.DAY_MS }, now), "a clock that went back counts as stale");
  assert.ok(!U.checkDue(undefined, now, { on: false }), "switch off: never");
  assert.ok(!U.checkDue(undefined, now, { demo: true }), "demo floor: never");
  assert.ok(!U.checkDue({ checkedAt: now - 2 * U.DAY_MS, triedAt: now - 60000 }, now), "a failed try waits an hour");
  assert.ok(U.checkDue({ checkedAt: now - 2 * U.DAY_MS, triedAt: now - U.RETRY_MS }, now));
  // curl's argv: the ETag goes along, a bad one does not.
  const a = U.curlArgs(U.RELEASES_URL, '"abc123"');
  assert.deepEqual(a.slice(0, 4), ["-sS", "-m", "10", "-D"]);
  assert.ok(a.includes('If-None-Match: "abc123"'));
  assert.equal(a.at(-1), U.RELEASES_URL);
  assert.ok(U.curlArgs(U.RELEASES_URL, 'W/"x"').includes('If-None-Match: W/"x"'));
  assert.ok(!U.curlArgs(U.RELEASES_URL, null).some((x) => x.startsWith("If-None-Match")));
  assert.ok(!U.curlArgs(U.RELEASES_URL, 'x"\r\nEvil: 1').some((x) => x.startsWith("If-None-Match")), "no header injection");
  // Responses.
  const body = JSON.stringify({ tag_name: "v1.5.0", html_url: "https://github.com/michaellandi/herdr-office-layout/releases/tag/v1.5.0", draft: false, prerelease: false });
  const ok = U.parseCurl(`HTTP/2 200 \r\nETag: W/"e1"\r\ncontent-type: application/json\r\n\r\n${body}`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.etag, 'W/"e1"');
  let doc = U.nextDoc(undefined, ok, now);
  assert.deepEqual(doc, { latest: "1.5.0", url: "https://github.com/michaellandi/herdr-office-layout/releases/tag/v1.5.0", etag: 'W/"e1"', checkedAt: now, triedAt: now });
  const nm = U.parseCurl('HTTP/2 304 \r\netag: W/"e1"\r\n\r\n');
  assert.equal(nm.status, 304);
  const later = U.nextDoc(doc, nm, now + U.DAY_MS);
  assert.equal(later.latest, "1.5.0", "a 304 keeps the release");
  assert.equal(later.etag, 'W/"e1"');
  assert.equal(later.checkedAt, now + U.DAY_MS);
  const failed = U.nextDoc(doc, null, now + 5);
  assert.equal(failed.checkedAt, now, "a failure does not count as an answer");
  assert.equal(failed.triedAt, now + 5);
  assert.equal(U.nextDoc(doc, U.parseCurl("HTTP/2 403 \r\n\r\n{}"), now + 5).latest, "1.5.0", "rate limited: kept");
  assert.equal(U.parseCurl("curl: (6) Could not resolve host"), null);
  // Drafts, prereleases and odd tags are ignored.
  assert.equal(U.releaseOf({ tag_name: "v1.6.0", draft: true }), null);
  assert.equal(U.releaseOf({ tag_name: "v1.6.0", prerelease: true }), null);
  assert.equal(U.releaseOf({ tag_name: "v1.6.0-rc.1" }), null);
  assert.equal(U.releaseOf({ tag_name: "nightly" }), null);
  assert.equal(U.releaseOf({ tag_name: "v1.6.0", html_url: "javascript:alert(1)" }).url, null, "only a github.com link");
  const pre = U.parseCurl(`HTTP/2 200 \r\netag: "e2"\r\n\r\n${JSON.stringify({ tag_name: "v1.6.0-rc.1", prerelease: true })}`);
  assert.equal(U.nextDoc(doc, pre, now + 9).latest, "1.5.0");
  // The notice and the dot: once seen, quiet until the next version.
  assert.deepEqual(U.noticeOf(doc, "1.4.0"), { available: true, version: "1.5.0", url: doc.url, dot: true });
  doc = U.seenDoc(doc);
  assert.equal(U.noticeOf(doc, "1.4.0").dot, false);
  assert.equal(U.noticeOf(doc, "1.4.0").available, true, "the row stays in Settings");
  assert.equal(U.noticeOf({ ...doc, latest: "1.6.0" }, "1.4.0").dot, true, "a newer one shows again");
  assert.equal(U.noticeOf(doc, "1.5.0").available, false, "up to date");
  assert.equal(U.noticeOf(doc, null).available, false, "version unknown: nothing");
  assert.equal(U.noticeOf(doc, "1.4.0", { on: false }).available, false, "switch off");
  assert.equal(U.noticeOf(doc, "1.4.0", { demo: true }).available, false, "demo floor");
  assert.equal(U.modVersion('{"version":"1.4.0"}'), "1.4.0");
  assert.equal(U.modVersion("not json"), null);
  // The origin.
  for (const url of ["https://github.com/michaellandi/herdr-office-layout", "https://github.com/michaellandi/herdr-office-layout.git", "git@github.com:michaellandi/herdr-office-layout.git", "ssh://git@github.com/michaellandi/herdr-office-layout.git"]) assert.ok(U.originMatches(url), url);
  for (const url of ["https://github.com/someone/herdr-office-layout.git", "https://github.com/michaellandi/herdr-office-layout-fork", "/tmp/x/origin.git", "", "https://evil.example/michaellandi/herdr-office-layout"]) assert.ok(!U.originMatches(url), url);
  // The plan, from fake git answers: each refusal, then ok.
  const T = "/tmp/clone";
  const good = { linked: true, top: T, origin: "https://github.com/michaellandi/herdr-office-layout.git", porcelain: "", branch: "main", head: "abc1234", upstream: "origin/main", fetched: true, ff: true, behind: "1" };
  const reason = (f) => U.updatePlan(f).reason;
  assert.equal(reason({ linked: false }), "not-linked");
  assert.equal(reason({ ...good, top: "" }), "not-checkout");
  assert.equal(reason({ ...good, origin: "https://github.com/someone/fork.git" }), "wrong-origin");
  assert.equal(reason({ ...good, porcelain: " M mods/office/main.js" }), "dirty");
  assert.equal(reason({ ...good, porcelain: "?? notes.txt" }), "dirty", "an untracked file counts");
  assert.equal(reason({ ...good, branch: "" }), "detached");
  assert.match(U.updatePlan({ ...good, branch: "" }).text, /abc1234/, "names the commit");
  assert.equal(reason({ ...good, branch: "space-settings" }), "not-main");
  assert.equal(reason({ ...good, upstream: "" }), "no-upstream");
  assert.equal(reason({ ...good, upstream: "fork/main" }), "no-upstream");
  assert.equal(reason({ ...good, fetched: false }), "no-fetch");
  assert.equal(reason({ ...good, ff: false }), "no-ff");
  const plan = U.updatePlan(good);
  assert.equal(plan.ok, true);
  assert.equal(plan.reason, null);
  assert.equal(plan.behind, 1);
  assert.deepEqual(plan.commands, [`git -C ${T} pull --ff-only`, `${T}/scripts/install.sh --reload`]);
  for (const f of [{ ...good, porcelain: "x" }, { ...good, branch: "" }, { ...good, ff: false }]) assert.ok(U.updatePlan(f).manual.length > 0, "a refusal says what to run by hand");
  assert.equal(U.updatePlan({ ...good, behind: "0" }).ok, true, "up to date still reinstalls");
  // The commands are argv, not a shell string.
  const [pull, install] = U.updateCommands(T, "/tmp/home");
  assert.deepEqual(pull, ["git", "-C", T, "pull", "--ff-only"]);
  assert.deepEqual(install, ["/usr/bin/env", "HERDR_APP_HOME=/tmp/home", "sh", `${T}/scripts/install.sh`, "--reload", T]);
  // gatherFacts asks git in order and stops at the first refusal.
  const fake = (answers) => {
    const asked = [];
    const exec = async (cmd, args) => {
      asked.push(args.slice(2).join(" "));
      const key = args.slice(2).join(" ");
      const a2 = answers[key];
      return a2 === undefined ? { code: 1, stdout: "" } : typeof a2 === "string" ? { code: 0, stdout: a2 } : a2;
    };
    return { exec, asked };
  };
  const base = { "rev-parse --show-toplevel": `${T}\n`, "config --get remote.origin.url": good.origin, "status --porcelain": "", "symbolic-ref -q --short HEAD": "main", "rev-parse --short HEAD": "abc1234", "rev-parse --abbrev-ref --symbolic-full-name @{u}": "origin/main", "fetch --quiet origin main": "", "merge-base --is-ancestor HEAD origin/main": "", "rev-list --count HEAD..origin/main": "1" };
  let g = fake(base);
  let f = await U.gatherFacts(g.exec, `${T}/mods/office`);
  assert.equal(U.updatePlan({ ...f, linked: true }).ok, true);
  assert.equal(f.top, T);
  g = fake({ ...base, "symbolic-ref -q --short HEAD": { code: 1, stdout: "" } });
  f = await U.gatherFacts(g.exec, T);
  assert.equal(U.updatePlan({ ...f, linked: true }).reason, "detached");
  assert.ok(!g.asked.includes("fetch --quiet origin main"), "nothing fetched for a detached checkout");
  g = fake({ ...base, "merge-base --is-ancestor HEAD origin/main": { code: 1, stdout: "" } });
  f = await U.gatherFacts(g.exec, T);
  assert.equal(U.updatePlan({ ...f, linked: true }).reason, "no-ff");
  g = fake({ ...base, "config --get remote.origin.url": "/tmp/somewhere.git" });
  f = await U.gatherFacts(g.exec, T);
  assert.equal(U.updatePlan({ ...f, linked: true }).reason, "wrong-origin");
  assert.equal(g.asked.length, 2, "stops after the origin");
  g = fake({});
  f = await U.gatherFacts(g.exec, T);
  assert.equal(U.updatePlan({ ...f, linked: true }).reason, "not-checkout");
  console.log("updates ok");
}

// The helper limit (permissions.js): a shared document, default 100, that caps
// every card's count. Lowering it cuts the numbers in force, never the records,
// and the tree budget flags the extras; raising it gives them back.
{
  const P = await import("../mods/office/permissions.js");
  const { LIMIT_DOC, LIMIT_DEFAULT, LIMIT_TOP, MAX_DEFAULT, cleanLimit, setLimitSource, maxLimit, clampMax, readPerms, recordFor, effectiveAll, treeBudget, violations, settle, LABEL } = P;
  assert.equal(LIMIT_DOC, "office.hireLimit");
  assert.equal(LIMIT_DEFAULT, 100);
  assert.equal(MAX_DEFAULT, 3, "new cards still start at 3");
  // The stored value: whole numbers from 1, else the default.
  assert.equal(cleanLimit(undefined), 100);
  assert.equal(cleanLimit(null), 100);
  assert.equal(cleanLimit(40), 40);
  assert.equal(cleanLimit("12"), 12);
  assert.equal(cleanLimit(0), 100);
  assert.equal(cleanLimit(-3), 100);
  assert.equal(cleanLimit("many"), 100);
  assert.equal(cleanLimit(2.5), 100);
  assert.equal(cleanLimit(5000), LIMIT_TOP);
  // No source (office-say, these checks): the default.
  setLimitSource(null);
  assert.equal(maxLimit(), 100);
  let doc;
  setLimitSource(() => doc);
  assert.equal(maxLimit(), 100, "unset document");
  doc = 8;
  assert.equal(maxLimit(), 8);
  setLimitSource(() => { throw new Error("no host"); });
  assert.equal(maxLimit(), 100, "a source that throws reads as the default");
  setLimitSource(() => doc);

  // The card's typed count: 1 through the limit (and a helper's inherited top).
  doc = undefined;
  assert.equal(clampMax("40"), 40, "typed, not 37 clicks");
  assert.equal(clampMax(" 7 "), 7);
  assert.equal(clampMax("0"), 1);
  assert.equal(clampMax("-5"), 1);
  assert.equal(clampMax("250"), 100);
  assert.equal(clampMax("12.9"), 12);
  assert.equal(clampMax(""), null, "empty leaves the count alone");
  assert.equal(clampMax("lots"), null);
  assert.equal(clampMax(9, 5), 5, "a helper's card stays under what it inherits");
  doc = 4;
  assert.equal(clampMax("40"), 4);

  // Labels and records above 6 are read as written now (no 6 cap); an old
  // record of 6 stays 6.
  doc = undefined;
  assert.equal(readPerms({ [LABEL.hire]: "helpers", [LABEL.max]: "40" }).max, 40);
  assert.equal(readPerms({ [LABEL.hire]: "helpers", [LABEL.max]: "6" }).max, 6);
  assert.equal(readPerms({}).max, 3);
  const T = (address, parent, labels = {}, created_ms = 0) => ({ address, parent, labels, created_ms, state: "live" });
  const deskLabels = (max) => ({ [LABEL.hire]: "helpers", [LABEL.max]: String(max), [LABEL.talk]: "family" });
  const D = T("d", null, deskLabels(6), 1);
  const kids = [1, 2, 3, 4, 5, 6].map((i) => T(`h${i}`, "d", {}, 10 + i));
  const tree = [D, ...kids];
  const old = { d: recordFor(D, { hire: "helpers", max: 6, talk: "family" }) };
  assert.equal(old.d.max, 6);
  let e = effectiveAll(tree, old);
  assert.equal(e.get("d").perms.max, 6, "an upgrade changes nobody's limit");
  assert.equal(e.get("d").ceiling.max, 100, "a desk may now go up to the limit");
  assert.equal(treeBudget(tree, old, "d").over.length, 0);

  // Lowering the limit to 4: the card's 6 is cut to 4 while it is set, the
  // two newest helpers are over, and nothing is written to the record.
  doc = 4;
  e = effectiveAll(tree, old);
  assert.equal(e.get("d").perms.max, 4);
  assert.deepEqual(e.get("d").extra, [], "the desk's label of 6 is not a grant outside the card");
  assert.deepEqual(e.get("h6").perms.max, 4, "helpers inherit the cut value");
  const b = treeBudget(tree, old, "d");
  assert.equal(b.max, 4);
  assert.deepEqual(b.over, ["h5", "h6"], "the newest extras, flagged");
  assert.deepEqual([...violations(tree, old).keys()].sort(), ["h5", "h6"]);
  assert.equal(old.d.max, 6, "the record keeps 6");
  assert.equal(settle(D.labels, old.d).perms.max, 4);
  // Raising it again gives the 6 back.
  doc = 100;
  assert.equal(effectiveAll(tree, old).get("d").perms.max, 6);
  assert.equal(treeBudget(tree, old, "d").over.length, 0);
  // A card set above the old 6 counts in full.
  const big = { d: recordFor(D, { hire: "helpers", max: 40, talk: "family" }) };
  const D40 = { ...D, labels: deskLabels(40) };
  const many = [D40, ...Array.from({ length: 12 }, (_, i) => T(`m${i}`, "d", {}, 20 + i))];
  assert.equal(treeBudget(many, big, "d").over.length, 0);
  assert.equal(treeBudget(many, big, "d").used, 12);
  // New cards allow (office.hireStart): default 3, 1 through the limit; a
  // card left at its start number (no hire_max label) keeps its record's number.
  const { START_MAX_DOC, cleanStart, startMax } = P;
  assert.equal(START_MAX_DOC, "office.hireStart");
  const docs = {};
  setLimitSource((name) => docs[name]);
  assert.equal(startMax(), 3);
  assert.equal(readPerms({}).max, 3);
  docs[START_MAX_DOC] = 10;
  assert.equal(startMax(), 10);
  assert.equal(readPerms({ [LABEL.hire]: "helpers" }).max, 10, "a new card starts with it");
  docs[LIMIT_DOC] = 5;
  assert.equal(startMax(), 5, "never above the limit");
  delete docs[LIMIT_DOC];
  assert.equal(cleanStart(0, 100), 3);
  assert.equal(cleanStart("x", 100), 3);
  assert.equal(cleanStart(7, 4), 4);
  assert.equal(cleanStart(3, 2), 2, "the default too is cut to the limit");
  const Q = T("q", null, { [LABEL.hire]: "helpers" }, 1);
  const qrec = { q: recordFor(Q, { hire: "helpers", max: 3, talk: "off" }) };
  docs[START_MAX_DOC] = 1;
  assert.equal(effectiveAll([Q], qrec).get("q").perms.max, 3, "lowering New cards allow does not narrow a card already set");
  docs[START_MAX_DOC] = 20;
  assert.equal(effectiveAll([Q], qrec).get("q").perms.max, 3, "nor widen it");
  setLimitSource(null);
  console.log("helper limit ok");
}

// Default Hire and Default Talk (office.hireDefault, office.talkDefault):
// helpers and family unless Settings says otherwise. A card with a record
// keeps its switches when the default changes; a new or unset card follows.
{
  const P = await import("../mods/office/permissions.js");
  const { HIRE_DEFAULT_DOC, TALK_DEFAULT_DOC, HIRE_START, TALK_START, cleanHireDefault, cleanTalkDefault, hireDefault, talkDefault, setLimitSource, readPerms, recordFor, effectiveAll, settle, labelPlan, seedGrants, LABEL } = P;
  assert.equal(HIRE_DEFAULT_DOC, "office.hireDefault");
  assert.equal(TALK_DEFAULT_DOC, "office.talkDefault");
  assert.equal(HIRE_START, "helpers");
  assert.equal(TALK_START, "family");
  assert.equal(cleanHireDefault(undefined), "helpers");
  assert.equal(cleanHireDefault("off"), "off");
  assert.equal(cleanHireDefault("all"), "helpers");
  assert.equal(cleanTalkDefault(undefined), "family");
  assert.equal(cleanTalkDefault("space"), "space");
  assert.equal(cleanTalkDefault("nope"), "family");
  const docs = {};
  setLimitSource((name) => docs[name]);
  assert.equal(hireDefault(), "helpers");
  assert.equal(talkDefault(), "family");
  assert.deepEqual(readPerms({}), { hire: "helpers", talk: "family", max: 3 });
  docs[HIRE_DEFAULT_DOC] = "off";
  docs[TALK_DEFAULT_DOC] = "all";
  assert.equal(hireDefault(), "off");
  assert.equal(talkDefault(), "all");
  assert.deepEqual(readPerms({}), { hire: "off", talk: "all", max: 3 }, "unset labels pick up the Settings defaults");
  assert.equal(readPerms({ [LABEL.hire]: "helpers" }).hire, "helpers", "an explicit label wins");
  docs[HIRE_DEFAULT_DOC] = "helpers";
  docs[TALK_DEFAULT_DOC] = "family";
  const T = (address, parent, labels = {}, created_ms = 0) => ({ address, parent, labels, created_ms, state: "live" });
  const U = T("u", null, {}, 1);
  assert.deepEqual(effectiveAll([U], {}).get("u").perms, { hire: "helpers", max: 3, talk: "family" }, "a new card with no record uses the defaults");
  const setOff = { u: recordFor(U, { hire: "off", max: 3, talk: "off" }) };
  docs[HIRE_DEFAULT_DOC] = "helpers";
  docs[TALK_DEFAULT_DOC] = "all";
  assert.equal(effectiveAll([U], setOff).get("u").perms.hire, "off", "changing Default Hire does not widen a card already set");
  assert.equal(effectiveAll([U], setOff).get("u").perms.talk, "off", "nor Default Talk");
  const Uon = T("u", null, { [LABEL.hire]: "helpers", [LABEL.talk]: "family" }, 1);
  const setOn = { u: recordFor(Uon, { hire: "helpers", max: 3, talk: "family" }) };
  docs[HIRE_DEFAULT_DOC] = "off";
  docs[TALK_DEFAULT_DOC] = "off";
  assert.equal(effectiveAll([Uon], setOn).get("u").perms.hire, "helpers", "nor narrow a card already set");
  assert.equal(effectiveAll([Uon], setOn).get("u").perms.talk, "family");
  // A card left at the old default wrote no labels: the record still holds.
  const Ubare = T("u", null, {}, 1);
  const held = { u: recordFor(Ubare, { hire: "helpers", max: 3, talk: "family" }) };
  assert.equal(settle(Ubare.labels, held.u).perms.hire, "helpers", "no hire label: the record, not the new default");
  assert.equal(settle(Ubare.labels, held.u).perms.talk, "family");
  assert.deepEqual(settle(Ubare.labels, setOff.u).extra, [], "missing labels are not a grant against a card set to off");
  assert.equal(settle(Ubare.labels, setOff.u).perms.hire, "off");
  docs[HIRE_DEFAULT_DOC] = "helpers";
  docs[TALK_DEFAULT_DOC] = "family";
  // Once the card has a record, missing hire/talk labels are written so hc get matches.
  const plan = labelPlan([Ubare], held);
  const hireTalk = (plan.find((x) => x.address === "u") || { args: [] }).args.filter((a) => a.startsWith("office.hire=") || a.startsWith("office.talk="));
  assert.deepEqual(hireTalk, [`${LABEL.hire}=helpers`, `${LABEL.talk}=family`]);
  assert.ok(!labelPlan([U], {}).some((x) => x.args.some((a) => a.startsWith("office.hire=") || a.startsWith("office.talk="))), "an unset card keeps missing labels");
  const seeded = seedGrants([T("s", null, { [LABEL.hire]: "off", [LABEL.talk]: "off" }, 2), T("n", null, {}, 3)]);
  assert.equal(seeded.s.hire, "off");
  assert.equal(seeded.n, undefined, "an unset card is not given a record on first seed");
  setLimitSource(null);
  console.log("hire and talk defaults ok");
}

// Permissions follow the tree (permissions.js): a helper's switches come from
// the nearest ancestor, live; its own card can only narrow; one budget per
// desk across every level; labels follow the effective values.
{
  const { effectiveAll, effectivePerms, violations, treeBudget, labelPlan, rootOf, recordFor, recordLimits, clampPerms, LABEL } = await import("../mods/office/permissions.js");
  const { DEPTH_CAP } = await import("../mods/office/subtree.js");
  const T = (address, parent, labels = {}, created_ms = 0, state = "live") => ({ address, parent, labels, created_ms, state });
  const desk = (t, perms) => recordFor(t, perms);
  // A desk's labels are written by its card; here they ask for everything, so its record decides.
  const fullLabels = { [LABEL.hire]: "helpers", [LABEL.max]: "6", [LABEL.talk]: "all" };
  const P = T("p", null, fullLabels, 1);
  const chain = [P, T("a", "p", {}, 2), T("b", "a", {}, 3), T("c", "b", {}, 4)];
  const grants = { p: desk(P, { hire: "helpers", max: 4, talk: "family" }) };
  // The same tree with the desk's labels matching its card (a desk whose labels give more is awaiting Keep or Undo, and its tree's labels are left alone).
  // The root label the office writes on every terminal it tracks (here: the desk "p").
  const rooted = (list, root = "p") => list.map((t) => ({ ...t, labels: { ...t.labels, [LABEL.root]: root } }));
  const clean = (list, rec) => list.map((t) => (t.parent ? t : { ...t, labels: { [LABEL.hire]: rec.hire, [LABEL.max]: String(rec.max), [LABEL.talk]: rec.talk } }));

  // Inheritance, three levels deep, live: nobody below has a record or labels.
  let e = effectiveAll(chain, grants);
  for (const a of ["a", "b", "c"]) assert.deepEqual(e.get(a).perms, { hire: "helpers", max: 4, talk: "family" }, `${a} inherits from the desk`);
  assert.equal(e.get("c").root, "p");
  assert.equal(e.get("c").depth, 3);
  assert.equal(e.get("c").from, "p");
  assert.equal(e.get("p").depth, 0);
  assert.equal(rootOf("c", chain), "p");
  // Revoking at the desk reaches all the way down at once.
  const revoked = { p: desk(P, { hire: "off", max: 4, talk: "off" }) };
  e = effectiveAll(chain, revoked);
  assert.equal(e.get("c").perms.hire, "off");
  assert.equal(e.get("c").perms.talk, "off");
  assert.deepEqual([...violations(chain, revoked).keys()].sort(), ["a", "b", "c"], "every level is flagged, not only the direct helper");

  // Narrowing: a helper's own card tightens; what is below follows the narrowed value.
  const A = chain[1];
  const narrowed = { ...grants, a: recordLimits(A, null, { talk: "off", max: 2 }) };
  e = effectiveAll(chain, narrowed);
  assert.deepEqual(e.get("a").perms, { hire: "helpers", max: 2, talk: "off" });
  assert.deepEqual(e.get("c").perms, { hire: "helpers", max: 2, talk: "off" });
  assert.equal(e.get("c").from, "a", "c inherits from the nearest ancestor that narrowed");
  // The desk widening later still reaches an untouched field.
  e = effectiveAll(chain, { p: desk(P, { hire: "helpers", max: 6, talk: "all" }), a: narrowed.a });
  assert.deepEqual(e.get("c").perms, { hire: "helpers", max: 2, talk: "off" }, "the narrowed fields stay narrowed");
  e = effectiveAll(chain, { p: desk(P, { hire: "helpers", max: 6, talk: "all" }), a: recordLimits(A, null, { talk: "off" }) });
  assert.equal(e.get("c").perms.max, 6, "the field a helper did not narrow keeps following the desk");

  // Choosing what the tree gives clears the narrowing, so the field follows the desk again.
  const cleared = recordLimits(A, narrowed.a, { talk: null });
  assert.equal(cleared.talk, undefined);
  assert.equal(cleared.max, 2, "the others stay narrowed");
  e = effectiveAll(chain, { p: desk(P, { hire: "helpers", max: 6, talk: "all" }), a: cleared });
  assert.equal(e.get("c").perms.talk, "all", "and talk follows the desk again");

  // No widening: a record or a label above the desk's value changes nothing.
  e = effectiveAll(chain, { ...grants, a: recordLimits(A, null, { talk: "all", max: 6 }) });
  assert.deepEqual(e.get("a").perms, { hire: "helpers", max: 4, talk: "family" });
  assert.deepEqual(clampPerms({ hire: "helpers", max: 6, talk: "all" }, e.get("a").ceiling), { hire: "helpers", max: 4, talk: "family" });
  const greedy = [P, T("a", "p", { [LABEL.hire]: "helpers", [LABEL.max]: "6", [LABEL.talk]: "all" }, 2)];
  e = effectiveAll(greedy, grants);
  assert.equal(e.get("a").perms.talk, "family");
  assert.equal(e.get("a").perms.max, 4);
  assert.deepEqual(e.get("a").extra, ["up to 6 helpers", "talk to any agent"], "labels that claim more than inherited are named, not counted");
  // Labels equal to the inherited values are not a self-grant; absent labels claim nothing.
  const same = [P, T("a", "p", { [LABEL.hire]: "helpers", [LABEL.max]: "4", [LABEL.talk]: "family" }, 2), T("b", "a", {}, 3)];
  assert.deepEqual(effectiveAll(same, grants).get("a").extra, []);
  assert.deepEqual(effectiveAll(same, grants).get("b").extra, []);
  // A helper's labels never narrow it (the office writes them, so a low one is stale); its card does, and its labels are rewritten to match.
  const less = [P, T("a", "p", { [LABEL.hire]: "off" }, 2), T("b", "a", {}, 3)];
  e = effectiveAll(less, grants);
  assert.equal(e.get("a").perms.hire, "helpers");
  assert.equal(e.get("b").perms.hire, "helpers");
  assert.deepEqual(labelPlan(rooted(clean(less, grants.p)), grants).find((x) => x.address === "a").args[0], `${LABEL.hire}=helpers`);
  // Narrowed, then widened again: labels the office wrote while it was narrow do not hold the helper back.
  const stale = chain.map((t) => (t.parent ? { ...t, labels: { [LABEL.hire]: "off", [LABEL.max]: "4", [LABEL.talk]: "off" } } : t));
  e = effectiveAll(stale, grants);
  assert.deepEqual(e.get("c").perms, { hire: "helpers", max: 4, talk: "family" });

  // One budget per tree, counted across levels. Desk allows 3: p > a > b > c, plus d under p.
  const g3 = { p: desk(P, { hire: "helpers", max: 2, talk: "off" }) };
  const tree = [P, T("a", "p", {}, 2), T("b", "a", {}, 3), T("c", "b", {}, 4), T("d", "p", {}, 5)];
  let v = violations(tree, g3);
  assert.deepEqual([...v.keys()], ["c", "d"], "four agents against a budget of 2, counted over every level: the two newest are over");
  assert.equal(v.get("c"), "over the tree's limit of 2", "a deeper agent says the tree's limit");
  assert.ok(/^over its parent's limit of 2/.test(v.get("d")), "a direct one keeps the direct wording");
  let bud = treeBudget(tree, g3, "p");
  assert.deepEqual({ hire: bud.hire, max: bud.max, used: bud.used }, { hire: "helpers", max: 2, used: 4 });
  assert.deepEqual(bud.over, ["c", "d"]);
  assert.equal(treeBudget(tree.slice(0, 3), g3, "p").over.length, 0, "two agents fit a budget of 2, whatever their depth");
  assert.equal(treeBudget(tree.slice(0, 3), g3, "p").used, 2);
  // Finished agents are not in use; a kept one is not counted.
  assert.equal(treeBudget([...tree.slice(0, 3), T("z", "b", {}, 9, "finished")], g3, "p").used, 2);
  const keptG = { ...g3, c: { created: 4, allowed: true } };
  assert.equal(treeBudget(tree, keptG, "p").used, 3);
  assert.deepEqual([...violations(tree, keptG).keys()], ["d"], "c is kept, so only the newest counted one goes");
  // A helper's own narrower limit is a budget of its subtree.
  const g4 = { p: desk(P, { hire: "helpers", max: 6, talk: "off" }), a: recordLimits(tree[1], null, { max: 1 }) };
  v = violations(tree, g4);
  assert.deepEqual([...v.keys()], ["c"], "a allows one agent below it: b, so c is over (d is under the desk, not a)");
  // Hire off for a helper: everything below it is flagged, not its siblings.
  const g5 = { p: desk(P, { hire: "helpers", max: 6, talk: "off" }), a: recordLimits(tree[1], null, { hire: "off" }) };
  v = violations(tree, g5);
  assert.deepEqual([...v.keys()].sort(), ["b", "c"]);
  assert.equal(v.get("b"), "its parent may not hire (hiring is off above it)");
  assert.equal(v.get("c"), "hiring is off for the agent above it");

  // Depth cap: agents deeper than the cap are over whatever the limit.
  const long = [P];
  for (let i = 1; i <= DEPTH_CAP + 2; i++) long.push(T(`n${i}`, i === 1 ? "p" : `n${i - 1}`, {}, i + 1));
  v = violations(long, { p: desk(P, { hire: "helpers", max: 6, talk: "off" }) });
  assert.deepEqual([...v.keys()].sort(), [`n${DEPTH_CAP + 1}`, `n${DEPTH_CAP + 2}`].sort());
  assert.ok(/levels below its desk/.test(v.get(`n${DEPTH_CAP + 1}`)));

  // Promote to desk: a pane makes it its own root, with its record as its own.
  const inherited = effectivePerms("a", chain, grants).perms;
  const written = { [LABEL.hire]: inherited.hire, [LABEL.max]: String(inherited.max), [LABEL.talk]: inherited.talk };
  const promotedRecord = { c1: desk(T("c1", "p", written, 2), inherited) };
  const mixed = [P, T("c1", "p", written, 2), T("c2", "c1", {}, 3)];
  e = effectiveAll(mixed, { ...grants, ...promotedRecord }, { desks: new Set(["c1"]) });
  assert.equal(e.get("c1").depth, 0);
  assert.equal(e.get("c1").root, "c1");
  assert.deepEqual(e.get("c1").perms, { hire: "helpers", max: 4, talk: "family" }, "it keeps what it inherited");
  assert.equal(e.get("c2").root, "c1");
  e = effectiveAll(mixed, { p: desk(P, { hire: "off", max: 4, talk: "off" }), ...promotedRecord }, { desks: new Set(["c1"]) });
  assert.equal(e.get("c2").perms.hire, "helpers", "the desk above no longer reaches it");
  assert.equal(rootOf("c2", mixed, { desks: new Set(["c1"]) }), "c1");
  assert.equal(treeBudget(mixed, { ...grants, ...promotedRecord }, "p", { desks: new Set(["c1"]) }).used, 0, "a promoted agent's tree is not the old desk's");

  // Remote-qualified addresses, and a bare parent on a qualified child.
  const R = T("studio/t1", null, fullLabels, 1);
  const remote = [R, T("studio/t1d", "studio/t1", {}, 2), T("studio/t1e", "t1d", {}, 3), T("t1d", "t1", {}, 4)];
  const gr = { "studio/t1": desk(R, { hire: "helpers", max: 3, talk: "space" }) };
  e = effectiveAll(remote, gr);
  assert.equal(e.get("studio/t1e").perms.talk, "space");
  assert.equal(e.get("studio/t1e").root, "studio/t1");
  assert.equal(e.get("studio/t1e").depth, 2);
  assert.equal(e.get("t1d").perms.hire, "off", "the local t1d is another tree");
  assert.equal(treeBudget(remote, gr, "studio/t1").used, 2);

  // Labels follow the effective switches.
  let plan = labelPlan(rooted(clean(chain, grants.p)), grants);
  assert.deepEqual(plan.map((x) => x.address), ["a", "b", "c"]);
  assert.deepEqual(plan[0].args, [`${LABEL.hire}=helpers`, `${LABEL.max}=4`, `${LABEL.talk}=family`]);
  const labelled = rooted(clean(chain, grants.p).map((t) => (t.parent ? { ...t, labels: { [LABEL.hire]: "helpers", [LABEL.max]: "4", [LABEL.talk]: "family" } } : t)));
  assert.deepEqual(labelPlan(labelled, grants), [], "nothing to write when the labels already tell the truth");
  assert.deepEqual(labelPlan(rooted(clean(labelled, revoked.p)), revoked).map((x) => x.args[0]), [`${LABEL.hire}=off`, `${LABEL.hire}=off`, `${LABEL.hire}=off`], "revoking rewrites them");
  assert.deepEqual(labelPlan(rooted(clean(greedy, grants.p)), grants)[0].args, [`${LABEL.max}=4`, `${LABEL.talk}=family`], "a self-grant is written back");

  // Helpers are told when the tree above them changes, once, and not at the first look.
  const { treeNotices } = await import("../mods/office/permissions.js");
  let first = treeNotices(undefined, effectiveAll(chain, grants));
  assert.deepEqual(first.list, [], "nothing is announced for what was already there");
  assert.equal(first.next.size, 3);
  let again = treeNotices(first.next, effectiveAll(chain, grants));
  assert.deepEqual(again.list, [], "no change, no notice");
  let revokedN = treeNotices(first.next, effectiveAll(chain, revoked));
  assert.deepEqual(revokedN.list.map((x) => x.address), ["a", "b", "c"], "revoking at the desk tells every level");
  assert.ok(/no longer start helper agents/.test(revokedN.list[0].text));
  assert.ok(/no longer message/.test(revokedN.list[0].text));
  const skipped = treeNotices(first.next, effectiveAll(chain, revoked), new Set(["a"]));
  assert.deepEqual(skipped.list.map((x) => x.address), ["b", "c"], "a helper whose own card changed was told already");
  assert.equal(treeNotices(revokedN.next, effectiveAll(chain, revoked)).list.length, 0, "told once");
  assert.equal(treeNotices(first.next, effectiveAll(chain, { p: desk(P, { hire: "helpers", max: 2, talk: "family" }) })).list.length, 3, "a lower limit is announced too");
  // Each helper's notice fits what it has: helper_hire with the office MCP server, else hc run and a thread.
  const lower = { p: desk(P, { hire: "helpers", max: 2, talk: "family" }) };
  const per = treeNotices(first.next, effectiveAll(chain, lower), new Set(), (a) => a === "b").list;
  const byA = Object.fromEntries(per.map((x) => [x.address, x.text]));
  assert.ok(/only with helper_hire/.test(byA.b) && !/hc run/.test(byA.b), byA.b);
  assert.ok(/hc run --bg/.test(byA.a) && /office-say new/.test(byA.a), byA.a);
  assert.ok(per.every((x) => !/hc send \$HC_TERMINAL_ID/.test(x.text)), "no hc send report path");

  // A desk whose labels give more than its card is awaiting Keep or Undo: nothing below it is rewritten meanwhile.
  const dispute = chain.map((t) => (t.parent ? t : { ...t, labels: { ...fullLabels } }));
  assert.equal(labelPlan(rooted(dispute), { p: desk(P, { hire: "off", max: 3, talk: "off" }) }).length, 0, "no rewrites while the desk has an outside grant");
  assert.equal(labelPlan(rooted(dispute), { p: desk(P, { hire: "helpers", max: 6, talk: "all" }) }).length, 3, "and they follow once it has none");


  // office.root: on every terminal the office tracks, the desk at the top of its tree.
  {
    const rootArgs = (plan, a) => (plan.find((x) => x.address === a) || { args: [] }).args.filter((x) => x.startsWith(`${LABEL.root}=`));
    const Pd = T("p", null, fullLabels, 1);
    const tree3 = [Pd, T("a", "p", {}, 2), T("b", "a", {}, 3), T("c", "b", {}, 4)];
    let rp = labelPlan(tree3, grants);
    for (const a of ["p", "a", "b", "c"]) assert.deepEqual(rootArgs(rp, a), [`${LABEL.root}=p`], `${a} is written root p (a desk is its own)`);
    // Already written: nothing to do. Switches are the helpers' business, the root label is on all.
    const written = tree3.map((t) => ({ ...t, labels: { ...t.labels, [LABEL.root]: "p" } }));
    assert.deepEqual(rootArgs(labelPlan(written, grants), "b"), []);
    assert.deepEqual(rootArgs(labelPlan(written, grants), "p"), []);
    // A promoted helper (it has a pane) is its own root and so is its subtree's; the old desk's tree is not.
    rp = labelPlan(written, grants, { desks: new Set(["a"]) });
    assert.deepEqual(rootArgs(rp, "a"), [`${LABEL.root}=a`], "the promoted helper is its own root");
    assert.deepEqual(rootArgs(rp, "b"), [`${LABEL.root}=a`], "its subtree follows it");
    assert.deepEqual(rootArgs(rp, "c"), [`${LABEL.root}=a`]);
    assert.deepEqual(rootArgs(rp, "p"), [], "the old desk keeps its own");
    // When a parent ends, its helper is its own root (its parent is gone, so nothing above it counts).
    const ended = written.filter((t) => t.address !== "b").map((t) => (t.address === "c" ? { ...t, parent: "b" } : t));
    rp = labelPlan(ended, grants);
    assert.deepEqual(rootArgs(rp, "c"), [`${LABEL.root}=c`], "an orphan is its own root");
    assert.deepEqual(rootArgs(rp, "a"), []);
    // Machine-qualified addresses, and a bare parent on a qualified child.
    const RD = T("studio/t1", null, fullLabels, 1);
    const rtree = [RD, T("studio/t1d", "studio/t1", {}, 2), T("studio/t1e", "t1d", {}, 3), T("t1d", "t1", {}, 4)];
    rp = labelPlan(rtree, gr);
    // Written the way the terminal's own core names it: a bare address on the remote machine.
    assert.deepEqual(rootArgs(rp, "studio/t1e"), [`${LABEL.root}=t1`]);
    assert.deepEqual(rootArgs(rp, "studio/t1d"), [`${LABEL.root}=t1`]);
    assert.deepEqual(rootArgs(rp, "studio/t1"), [`${LABEL.root}=t1`]);
    // Once written, nothing more to do (the plan reads its own form back).
    const rwritten = rtree.map((t) => ({ ...t, labels: { ...t.labels, [LABEL.root]: t.address.startsWith("studio/") ? "t1" : t.address } }));
    assert.deepEqual(rootArgs(labelPlan(rwritten, gr), "studio/t1e"), []);
    assert.deepEqual(rootArgs(labelPlan(rwritten, gr), "studio/t1"), []);
    const { ownForm } = await import("../mods/office/permissions.js");
    assert.equal(ownForm("studio/t1d", "studio/t1"), "t1");
    assert.equal(ownForm("studio/t1d", "t1"), "t1");
    assert.equal(ownForm("t5", "t1"), "t1");
    assert.equal(ownForm("t5", "studio/t1"), "studio/t1", "another machine is left as it is");
    assert.deepEqual(rootArgs(rp, "t1d"), [`${LABEL.root}=t1d`], "the local t1d, whose parent t1 is not live here, is its own root");
    // A cycle gives every member a root and ends.
    assert.equal(labelPlan([T("x", "y", {}, 1), T("y", "x", {}, 2)], {}).length, 2);
    // A plain terminal with no parent is its own root.
    assert.deepEqual(rootArgs(labelPlan([T("solo", null, {}, 1)], {}), "solo"), [`${LABEL.root}=solo`]);
  }

  // A cycle or a missing parent does not hang or give anything.
  const cyc = [T("a", "b", {}, 1), T("b", "a", {}, 2)];
  e = effectiveAll(cyc, {});
  assert.equal(e.get("a").perms.hire, "off");
  assert.equal(e.size, 2);
  assert.deepEqual([...violations(cyc, {}).keys()].sort(), ["a", "b"]);
  const orphan = effectiveAll([T("o", "gone", {}, 1)], {});
  assert.equal(orphan.get("o").perms.hire, "off");
  assert.deepEqual(labelPlan([T("o", "gone", { [LABEL.root]: "o" }, 1)], {}), [], "no switches are written for an agent whose parent is gone, and it is its own root");
  assert.deepEqual(labelPlan([T("o", "gone", {}, 1)], {}).map((x) => x.args), [[`${LABEL.root}=o`]]);
  // Labels at their word (no card records): an absent label means the same as the parent.
  const wide = [T("p", null, { [LABEL.hire]: "helpers", [LABEL.max]: "2" }, 1), T("a", "p", {}, 2), T("b", "a", {}, 3), T("c", "b", {}, 4)];
  assert.equal(effectiveAll(wide).get("c").perms.hire, "helpers");
  assert.deepEqual([...violations(wide).keys()], ["c"], "labels alone: budget of 2 across levels");
}

// The Agent Graph's layout (graph-layout.js): left to right, a desk at the
// left and its helpers in columns to the right, a forest grouped by machine
// then space, tidy and stable.
{
  const { buildForest, layoutForest, capNodes, budgetWords, talkEdges, colX, MAX_NODES, GRAPH } = await import("../mods/office/graph-layout.js");
  const T = (address, parent, created, extra = {}) => ({ address, parent, state: "live", status: "idle", created_ms: created, ...extra });
  const D = (address, space = "s1", machine = null) => ({ address, space, spaceName: space, machine });
  const graph = (args, opts) => layoutForest(buildForest(args), opts);
  const at = (g) => Object.fromEntries(g.nodes.map((n) => [n.address, n]));
  const noOverlap = (g) => {
    for (let i = 0; i < g.nodes.length; i++) {
      for (let j = i + 1; j < g.nodes.length; j++) {
        const a = g.nodes[i];
        const b = g.nodes[j];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        assert.ok(apart, `${a.address} overlaps ${b.address}`);
      }
    }
  };
  const mid = (n) => n.y + n.pillH / 2;
  const centred = (g, parent, kids) => {
    const n = at(g);
    const m = (mid(n[kids[0]]) + mid(n[kids[kids.length - 1]])) / 2;
    assert.ok(Math.abs(mid(n[parent]) - m) < 0.01, `${parent} is centred beside its children`);
  };

  // One root, nothing else.
  const one = graph({ desks: [D("t1")] });
  assert.equal(one.nodes.length, 1);
  assert.equal(one.edges.length, 0);
  assert.equal(one.nodes[0].desk, true);
  assert.equal(one.nodes[0].depth, 0);
  assert.ok(one.width >= GRAPH.deskW && one.height >= GRAPH.deskH);
  assert.deepEqual(one.labels.map((l) => l.kind), ["machine", "space"]);

  // Wide fan-out: ten helpers in one column, in the order they started, top to bottom.
  const fan = Array.from({ length: 10 }, (_, i) => T(`h${i}`, "t1", 100 - i));
  const wide = graph({ desks: [D("t1")], terminals: fan });
  noOverlap(wide);
  const kids = wide.nodes.filter((n) => n.depth === 1).sort((a, b) => a.y - b.y).map((n) => n.address);
  assert.deepEqual(kids, ["h9", "h8", "h7", "h6", "h5", "h4", "h3", "h2", "h1", "h0"], "oldest first, top to bottom");
  assert.equal(new Set(wide.nodes.filter((n) => n.depth === 1).map((n) => n.x)).size, 1, "one column");
  centred(wide, "t1", kids);
  assert.equal(wide.edges.length, 10);

  // Depth 4, with branches; every edge is a curve from the parent's right side to the child's left side.
  const deepT = [T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4), T("a1x", "a1", 5), T("a1y", "a1", 6), T("a1xz", "a1x", 7)];
  const deep = graph({ desks: [D("t1")], terminals: deepT });
  noOverlap(deep);
  const dn = at(deep);
  assert.equal(dn.a1xz.depth, 4);
  for (let d = 1; d <= 4; d++) assert.ok(deep.nodes.filter((n) => n.depth === d).every((n) => n.x === deep.nodes.find((m) => m.depth === 0).x + colX(d)), `column ${d}`);
  assert.ok(dn.t1.w > dn.a.w && dn.t1.pillH > dn.a.pillH, "a desk is wider and taller than a helper");
  centred(deep, "a", ["a1", "a2"]);
  centred(deep, "a1", ["a1x", "a1y"]);
  for (const e of deep.edges) {
    const [p0, p1] = e.path;
    assert.equal(e.path.length, 2);
    assert.equal(p0[0], dn[e.from].x + dn[e.from].w, "leaves the parent's right side");
    assert.equal(p1[0], dn[e.to].x, "arrives at the child's left side");
    assert.ok(p1[0] > p0[0], "rightward");
    assert.equal(p0[1], mid(dn[e.from]));
    assert.equal(p1[1], mid(dn[e.to]));
  }
  assert.deepEqual(deep.nodes.map((n) => n.address).slice(0, 3), ["t1", "a", "a1"], "parent first, depth first");

  // A row for labels under every capsule: still no overlaps, and the capsules keep their centres.
  const lab = graph({ desks: [D("t1")], terminals: deepT }, { sizes: { labelH: 18 } });
  noOverlap(lab);
  assert.ok(lab.nodes.every((n) => n.h === n.pillH + 18));
  centred(lab, "a1", ["a1x", "a1y"]);

  // Two machines: this computer first, then each machine in Herdr's order,
  // and spaces inside each with a label.
  const two = buildForest({
    desks: [D("studio/t1", "pa", "studio"), D("t1", "s1"), D("t2", "s2")],
    terminals: [T("t3", "t1", 1), T("studio/t2", "studio/t1", 2), T("studio/t4", "t2", 3)],
    machines: [null, "studio"],
  });
  assert.deepEqual(two.map((b) => b.machine), [null, "studio"]);
  assert.deepEqual(two[0].spaces.map((s) => s.id), ["s1", "s2"]);
  assert.equal(two[1].spaces[0].roots[0].children[0].address, "studio/t2");
  assert.equal(two[1].spaces[0].roots[0].children[0].children[0].address, "studio/t4", "a parent written without its machine is on the child's machine");
  assert.equal(two[0].spaces[1].roots[0].children.length, 0);
  const twoL = layoutForest(two);
  noOverlap(twoL);
  const tl = at(twoL);
  assert.ok(tl["studio/t1"].y > tl.t3.y + tl.t3.h, "the second machine's band is below the first");
  // Labels: a machine's name above its spaces, each space's name above its trees, never over a node.
  const mlab = twoL.labels.filter((l) => l.kind === "machine");
  assert.ok(mlab[0].y < twoL.labels.find((l) => l.text === "s1").y && twoL.labels.find((l) => l.text === "s1").y + GRAPH.spaceLabelH <= tl.t1.y, "machine, then space, then the tree");
  assert.ok(twoL.labels.find((l) => l.text === "s2").y > tl.t1.y + tl.t1.h, "the second space is under the first");
  assert.ok(twoL.labels.every((l) => twoL.nodes.every((n) => l.x + l.w <= n.x || n.x + n.w <= l.x || l.y + 20 <= n.y || n.y + n.h <= l.y)), "no label sits over a node");
  assert.deepEqual(twoL.labels.filter((l) => l.kind === "machine").map((l) => l.text), ["This computer", "studio"]);
  assert.deepEqual(twoL.labels.filter((l) => l.kind === "space").map((l) => l.text), ["s1", "s2", "pa"]);
  // Side by side for a wide window: the second machine is to the right, at the same height.
  const acrossL = layoutForest(two, { across: true });
  noOverlap(acrossL);
  const al = at(acrossL);
  assert.ok(al["studio/t1"].y === al.t1.y && al["studio/t1"].x > al.t2.x + al.t2.w, "the second machine is to the right");
  assert.ok(acrossL.labels.every((l) => acrossL.nodes.every((n) => l.x + l.w <= n.x || n.x + n.w <= l.x || l.y + 20 <= n.y || n.y + n.h <= l.y)), "no label over a node side by side either");
  assert.ok(acrossL.width > twoL.width && acrossL.height < twoL.height);

  // A promoted helper (it now has a pane) is a desk of its own, with its helpers.
  const promoted = buildForest({
    desks: [D("t1"), D("t5")],
    terminals: [T("t5", "t1", 1), T("t6", "t5", 2), T("t7", "t1", 3)],
    panes: [{ terminal: "t1" }, { terminal: "t5" }],
  });
  const roots = promoted[0].spaces[0].roots;
  assert.deepEqual(roots.map((r) => r.address), ["t1", "t5"]);
  assert.deepEqual(roots[0].children.map((c) => c.address), ["t7"]);
  assert.deepEqual(roots[1].children.map((c) => c.address), ["t6"]);

  // Cycle guard: a loop of parents and a self-parent end, each terminal once,
  // as roots of their own ("no desk"); a helper whose parent ended too.
  const loop = buildForest({
    desks: [D("t1")],
    terminals: [T("x", "y", 5), T("y", "x", 4), T("z", "z", 6), T("w", "gone", 7), T("w1", "w", 8)],
  });
  const all = [];
  const walk = (n) => { all.push(n.address); n.children.forEach(walk); };
  loop.forEach((b) => b.spaces.forEach((s) => s.roots.forEach(walk)));
  assert.deepEqual([...all].sort(), ["t1", "w", "w1", "x", "y", "z"]);
  const none = loop[0].spaces.find((s) => s.name === "no desk");
  assert.deepEqual(none.roots.map((r) => r.address), ["y", "z", "w"], "in a loop the first started is the top");
  assert.ok(none.roots.every((r) => r.orphan));
  noOverlap(layoutForest(loop));
  // A runaway chain stops at the depth cap and counts the rest.
  const chain = Array.from({ length: 12 }, (_, i) => T(`c${i}`, i ? `c${i - 1}` : "t1", i));
  const capped = buildForest({ desks: [D("t1")], terminals: chain, cap: 6 });
  let tip = capped[0].spaces[0].roots[0];
  while (tip.children.length) tip = tip.children[0];
  assert.equal(tip.depth, 6);
  assert.equal(tip.hidden, 6, "the rest is counted on the last one drawn");

  // Collapsing folds a subtree away and counts it; its box stays.
  const folded = graph({ desks: [D("t1")], terminals: deepT, collapsed: new Set(["a"]) });
  const fa = at(folded);
  assert.equal(fa.a.hidden, 5);
  assert.equal(fa.a1, undefined);
  assert.ok(fa.b);

  // Stable: a status change moves nobody; a new leaf moves only what is below
  // it in its own tree (its parents re-centre) and the trees after it.
  const base = { desks: [D("t0"), D("t1"), D("t2"), D("studio/t1", "pa", "studio")], terminals: [...deepT, T("q", "t0", 1), T("r", "t2", 1), T("studio/k", "studio/t1", 1)], machines: [null, "studio"] };
  const before = at(graph(base));
  const busy = at(graph({ ...base, terminals: base.terminals.map((t) => (t.address === "a1x" ? { ...t, status: "blocked" } : t)) }));
  for (const [a, n] of Object.entries(before)) assert.deepEqual([busy[a].x, busy[a].y], [n.x, n.y], `${a} kept its place on a status change`);
  const added = at(graph({ ...base, terminals: [...base.terminals, T("a1xn", "a1x", 99)] }));
  for (const a of ["t0", "q"]) assert.deepEqual([added[a].x, added[a].y], [before[a].x, before[a].y], `${a} (before it) kept its place when a leaf was added`);
  assert.ok(added.a1xn.x === added.a1xz.x && added.a1xn.y > added.a1xz.y, "the new leaf is under its sibling, in its column");
  for (const [a, n] of Object.entries(before)) {
    assert.equal(added[a].x, n.x, `${a} stayed in its column`);
    assert.ok(added[a].y >= n.y - 0.01, `${a} moved only down (parents re-centre, the rest makes room)`);
  }
  // The older sibling above the new leaf keeps its place.
  assert.equal(added.a1xz.y, before.a1xz.y, "the older sibling kept its place");
  assert.ok(added.t2.y > before.t2.y && added["studio/t1"].y >= before["studio/t1"].y, "the trees after it make room (down, or the next machine's band)");

  // Past MAX_NODES the rest are counted, not drawn; the cut keeps whole trees from the top.
  {
    const many = [];
    for (let i = 0; i < 40; i++) {
      many.push(T(`m${i}`, "t1", i));
      for (let j = 0; j < 3; j++) many.push(T(`m${i}-${j}`, `m${i}`, 1000 + i * 10 + j));
    }
    const big = graph({ desks: [D("t1"), D("t2")], terminals: many });
    assert.equal(big.nodes.length, 162);
    noOverlap(big);
    const capped = capNodes(big.nodes);
    assert.equal(capped.shown.length, MAX_NODES);
    assert.equal(capped.more, 2);
    assert.ok(capped.shown.some((n) => n.address === "t1") && capped.shown.some((n) => n.address === "m39-1"), "the first tree is drawn almost whole");
    assert.ok(!capped.shown.some((n) => n.address === "m39-2" || n.address === "t2"), "the cut is the tail");
    assert.deepEqual(capNodes([{}, {}], 5), { shown: [{}, {}], more: 0 });
  }

  // The graph's budget line and flags are permissions.js's own (treeBudget,
  // violations), the same the floor and the card use, in one wording.
  {
    const { treeBudget, violations: viol } = await import("../mods/office/permissions.js");
    const lab = (hire, max) => ({ "office.hire": hire, "office.hire_max": String(max) });
    const terms = [
      { ...T("t1", null, 0), labels: lab("helpers", 3) },
      T("a", "t1", 1), T("b", "t1", 2), T("a1", "a", 3), T("a2", "a", 4), T("b1", "b", 5),
    ];
    const desks = new Set(["t1"]);
    const forest = buildForest({ desks: [D("t1")], terminals: terms, panes: [{ terminal: "t1" }] });
    const drawn = [];
    const walkD = (n) => { drawn.push(n.address); n.children.forEach(walkD); };
    walkD(forest[0].spaces[0].roots[0]);
    const b = treeBudget(terms, null, "t1", { desks });
    assert.deepEqual([b.used, b.max, b.over], [5, 3, ["a2", "b1"]]);
    assert.ok(b.over.every((x) => drawn.includes(x)), "every agent over the budget has a node");
    assert.deepEqual([...viol(terms, undefined, { desks }).keys()].sort(), ["a2", "b1"], "the flags are the ones over");
    assert.equal(budgetWords(b), "5 of 3 helpers, 2 over");
    const off = terms.map((t) => (t.address === "t1" ? { ...t, labels: lab("off", 3) } : t));
    assert.equal(budgetWords(treeBudget(off, null, "t1", { desks })), "hiring off · 5 helpers");
  }

  // The budget line's words: never "2 of 0 helpers"; the same on the card.
  assert.equal(budgetWords({ hire: "off", used: 2, max: 3, over: ["x", "y"] }), "hiring off · 2 helpers");
  assert.equal(budgetWords({ hire: "off", used: 1, max: 3, over: ["x"] }), "hiring off · 1 helper");
  assert.equal(budgetWords({ hire: "off", used: 0, max: 3, over: [] }), "hiring off");
  assert.equal(budgetWords({ hire: "helpers", used: 7, max: 6, over: ["x"] }), "7 of 6 helpers, 1 over");
  assert.equal(budgetWords({ hire: "helpers", used: 3, max: 3, over: [] }), "3 of 3 helpers");
  assert.equal(budgetWords({ hire: "helpers", used: 0, max: 1, over: [] }), "0 of 1 helper");

  // Room for talk edges later: routed between placed nodes, nothing moves.
  const talk = talkEdges(deep, [{ from: "a1xz", to: "b" }, { from: "a1xz", to: "nobody" }]);
  assert.equal(talk.length, 1);
  assert.equal(talk[0].kind, "talk");
  assert.ok(talk[0].path.every(([x]) => x >= Math.min(dn.a1xz.x + dn.a1xz.w, dn.b.x + dn.b.w)), "it runs to the right of both nodes, in the gutter");
}

// A theme switch moves every desk and person at once, and tokens that keep their element id slide from the
// old theme's places (issue 59): ids carry the look they are drawn for, so a switch makes new elements.
{
  const { lookSuffix, tokenId } = await import("../mods/office/lookkey.js");
  assert.equal(tokenId("desk-t1", "starship"), "desk-t1-starship");
  assert.notEqual(tokenId("who-t3", "dark"), tokenId("who-t3", "starship"), "a switch gives new elements, which start in place instead of sliding");
  assert.equal(tokenId("who-t3", "dark"), tokenId("who-t3", "dark"), "within a look the same element slides on a move");
  assert.equal(lookSuffix("My Theme!"), "-mytheme", "only letters, digits, - and _");
  assert.equal(lookSuffix(""), "");
  assert.equal(lookSuffix(null), "");
  // The floor names its three sliding tokens this way and no other.
  const src = (await import("node:fs")).readFileSync(new URL("../mods/office/draw.js", import.meta.url), "utf8");
  assert.ok(!/\.id\(`desk-\$\{id\}`\)/.test(src), "a desk id without the look slides across a theme switch");
  assert.ok(!/\.id\(`who-\$\{id\}`\)/.test(src) && !/\.id\(`whoin-\$\{id\}`\)/.test(src), "a person's id without the look slides across a theme switch");
  assert.ok((src.match(/tokenId\(/g) || []).length >= 3, "desks and both kinds of person tokens use tokenId");
  console.log("look keys ok");
}

// The hire brief: one message, with the real office-say path, sent only once the new agent is idle.
{
  const { briefText, briefTarget, BRIEF_WAIT_MS, THREADS_BRIEF, HELPERS_BRIEF } = await import("../mods/office/brief.js");
  const text = briefText("/x/office-say.mjs");
  assert.ok(text.startsWith("<hc from=\"office\">") && text.endsWith("</hc>"));
  assert.ok(text.includes("/x/office-say.mjs") && !text.includes("{say}"), "the path is filled in");
  assert.ok(THREADS_BRIEF.length <= 8 && HELPERS_BRIEF.length <= 6, "the sections stay short");
  assert.ok(/office\.hire_max/.test(text) && /office\.hire/.test(text) && /hc rm/.test(text) && /@all/.test(text));
  const p0 = { at: 1000 };
  assert.equal(briefTarget(p0, 2000, null), "wait", "no pane yet");
  assert.equal(briefTarget(p0, 2000, { terminal: "t9", status: "working" }), "wait", "not idle yet");
  assert.equal(briefTarget(p0, 2000, { terminal: "t9", status: "idle" }), "t9");
  assert.equal(briefTarget(p0, 1000 + BRIEF_WAIT_MS + 1, { terminal: "t9", status: "idle" }), null, "too late: dropped");
  // Decided at send time: an agent with the office MCP server (office.mcp) is not typed the brief.
  const { briefAction, MCP_GRACE_MS } = await import("../mods/office/brief.js");
  const idle = { terminal: "t9", status: "idle", labels: {} };
  const withMcp = { terminal: "t9", status: "idle", labels: { "office.mcp": "5" } };
  assert.deepEqual(briefAction(p0, 2000, withMcp), { do: "skip", terminal: "t9" }, "the server's instructions carry it (Kiro's global entry, Claude, any CLI)");
  assert.deepEqual(briefAction(p0, 2000, idle), { do: "wait", idleAt: 2000 }, "first idle: wait a moment for the server to connect");
  assert.deepEqual(briefAction({ ...p0, idleAt: 2000 }, 2000 + MCP_GRACE_MS - 1, idle), { do: "wait", idleAt: 2000 });
  assert.deepEqual(briefAction({ ...p0, idleAt: 2000 }, 2500, withMcp), { do: "skip", terminal: "t9" }, "connected during the wait");
  assert.deepEqual(briefAction({ ...p0, idleAt: 2000 }, 2000 + MCP_GRACE_MS, idle), { do: "send", terminal: "t9" }, "no server: the brief is typed");
  assert.deepEqual(briefAction(p0, 2000, { terminal: "t9", status: "working", labels: {} }), { do: "wait" }, "not idle yet");
  assert.deepEqual(briefAction(p0, 2000, null), { do: "wait" });
  assert.deepEqual(briefAction(p0, 1000 + BRIEF_WAIT_MS + 1, withMcp), { do: "drop" });
  assert.ok(MCP_GRACE_MS < BRIEF_WAIT_MS);
}

// Office MCP for new hires (mcp.js): off by default; on, a local Claude hire gets the server for that launch
// and every hire's brief names the thread_ tools.
{
  const { MCP_DOC, mcpOn, hireArgv, isClaude, serverEntry, getsServer } = await import("../mods/office/mcp.js");
  const { MCP_STEERING, THREADS_STEERING } = await import("../mods/office/steering.js");
  const { briefText } = await import("../mods/office/brief.js");
  assert.equal(MCP_DOC, "office.mcpHires");
  assert.ok(mcpOn(undefined) && mcpOn(null) && mcpOn(true), "on by default: unset is on, and true");
  assert.ok(!mcpOn(false), "only an explicit false is off (the person turned it off)");
  const claude = { key: "claude", run: ["claude"] };
  const kiro = { key: "kiro", run: ["kiro-cli", "chat"] };
  const home = "/h/.config/herdr-app";
  assert.deepEqual(hireArgv(claude, { on: false, appHome: home }), ["claude"], "off: unchanged");
  assert.deepEqual(hireArgv(kiro, { on: true, appHome: home }), ["kiro-cli", "chat"], "Kiro has no per-launch option");
  assert.deepEqual(hireArgv(claude, { on: true, appHome: home, remote: true }), ["claude"], "a remote space: the path is not there");
  const on = hireArgv(claude, { on: true, appHome: home });
  assert.equal(on.length, 3);
  assert.ok(on[1].startsWith("--mcp-config=") && on[2] === "--allowedTools=mcp__herdr-office");
  assert.deepEqual(JSON.parse(on[1].slice("--mcp-config=".length)), { mcpServers: { "herdr-office": { command: "sh", args: [`${home}/mods/office/office-say`, "mcp"] } } });
  assert.deepEqual(serverEntry(home), { command: "sh", args: [`${home}/mods/office/office-say`, "mcp"] });
  assert.ok(isClaude({ run: ["/usr/local/bin/claude"] }) && !isClaude({ key: "codex", run: ["codex"] }) && !isClaude(null));
  assert.deepEqual(hireArgv(null, { on: true, appHome: home }), []);
  assert.ok(getsServer(claude, on), "a Claude hire with the server: its instructions replace the typed brief");
  assert.ok(!getsServer(claude, hireArgv(claude, { on: false, appHome: home })) && !getsServer(kiro, hireArgv(kiro, { on: true, appHome: home })), "everyone else still gets the typed brief");
  const plain = briefText("/x/office-say.mjs");
  const withMcp = briefText("/x/office-say.mjs", { mcp: true });
  assert.ok(!plain.includes("thread_say") && withMcp.includes("thread_say"), "the line only while the switch is on");
  assert.ok(withMcp.indexOf("thread_say") < withMcp.indexOf("Helpers"), "in the Threads section");
  assert.ok(withMcp.includes(MCP_STEERING) && !THREADS_STEERING.includes(MCP_STEERING), "from steering.js, and not in the skill or help");
}

// hire.js: what can be hired, which agent a program is, and the plan the floor and helper_hire share.
{
  const { launchable, agentFor, hirePlan } = await import("../mods/office/hire.js");
  const cat = [
    { key: "kiro", run: ["kiro-cli"], match: ["kiro-cli"], installed: true },
    { key: "claude", run: ["claude"], match: ["claude-code"], installed: true },
    { key: "codex", run: ["codex", "--no-daemon"], installed: false },
    { key: "odd", installed: true },
  ];
  assert.deepEqual(launchable(cat).map((a) => a.key), ["kiro", "claude"], "installed, with a command");
  assert.equal(agentFor(cat, ["aim", "sandbox", "--client", "kiro-cli", "chat"]).key, "kiro", "found in the foreground argv");
  assert.equal(agentFor(cat, ["/usr/local/bin/claude"]).key, "claude");
  assert.equal(agentFor(cat, ["codex"]), null, "not installed");
  assert.equal(agentFor(null, ["kiro-cli"]), null);
  const sp = { spaces: { sp1: "/work/harbor" }, default: "/work" };
  assert.equal(hirePlan(cat[0], { space: { id: "sp1", machine: null }, startPaths: sp }).folder, "/work/harbor", "the space's own folder first");
  assert.equal(hirePlan(cat[0], { space: { id: "sp2", machine: null }, startPaths: sp }).folder, "/work", "then this computer's default");
  assert.equal(hirePlan(cat[0], { space: { id: "studio/sp2", machine: "studio" }, startPaths: sp }).folder, null, "a remote space: not this computer's default");
  assert.deepEqual(hirePlan(cat[0], { mcp: true, appHome: "/h", space: { id: "sp1" } }).argv, ["kiro-cli"]);
  const c = hirePlan(cat[1], { mcp: true, appHome: "/h", space: { id: "sp1" } });
  assert.ok(c.gets, "gets is worked out before the claude-resume wrap");
  assert.deepEqual(c.argv.slice(0, 3), ["sh", "/h/mods/office/claude-resume", "claude"], "a Claude hire goes through claude-resume, for + Hire and helper_hire alike");
  assert.ok(c.argv[3].startsWith("--mcp-config=") && c.argv[4] === "--allowedTools=mcp__herdr-office" && c.argv.length === 5, "the server flags stay, after the program");
  assert.equal(c.program, 2, "where the agent's own command is");
  assert.equal(hirePlan(cat[0], { appHome: "/h", space: { id: "sp1" } }).program, 0);
  assert.deepEqual(hirePlan(cat[1], { appHome: "", space: { id: "sp1" } }).argv, ["claude"], "no app home (the demo floor): no wrap, no server");
  const far = hirePlan(cat[1], { mcp: true, appHome: "/h", space: { id: "studio/sp1" } });
  assert.ok(!far.gets && far.argv.length === 1 && far.argv[0] === "claude", "another machine: no server and no wrap");
  assert.deepEqual(hirePlan(cat[1], { mcp: true, appHome: "/h", space: { id: "sp9", machine: "studio" } }).argv, ["claude"], "a space whose machine is set: the same");
  // With the office's copy on that machine (remote.js): the server and the wrapper there.
  const there = hirePlan(cat[1], { mcp: true, appHome: "/h", space: { id: "studio/sp1" }, remoteHome: "/r/herdr-office/1.4.0" });
  assert.ok(there.gets);
  assert.deepEqual(there.argv.slice(0, 3), ["sh", "/r/herdr-office/1.4.0/mods/office/claude-resume", "claude"]);
  assert.ok(there.argv[3].includes("/r/herdr-office/1.4.0/mods/office/office-say") && !there.argv[3].includes("/h/"), "the copy there, never this computer's path");
  assert.deepEqual(hirePlan(cat[0], { mcp: true, appHome: "/h", space: { id: "studio/sp1" }, remoteHome: "/r/x" }).argv, ["kiro-cli"], "Kiro: its global entry there");
  assert.deepEqual(hirePlan(cat[1], { mcp: true, appHome: "/h", space: { id: "sp1" }, remoteHome: "/r/x" }).argv.slice(0, 2), ["sh", "/h/mods/office/claude-resume"], "a space here ignores remoteHome");
}

// settingsdoc.js: the floor mirrors what programs outside the app need into one core document.
{
  const { SETTINGS_DOC, DOC_NAME, settingsValue, fromSettings } = await import("../mods/office/settingsdoc.js");
  assert.ok(DOC_NAME.test(SETTINGS_DOC) && !DOC_NAME.test("office.mcpHires") && !DOC_NAME.test("office.hireLimit"), "a valid core name; the app's own names are not");
  const shared = {
    "office.mcpHires": true, "office.send": false, "office.hireLimit": 20, "office.hireStart": 4, "office.hireDefault": "off", "office.talkDefault": "space",
    "office.startPaths": { default: "/work", spaces: { sp1: "/work/a" } },
    "office.catalog": [{ key: "kiro", name: "Kiro", run: ["kiro-cli"], match: ["kiro-cli"], installed: true, icon: "x.svg", tile: "#000" }, { name: "no key" }],
    "office.secret": "not copied",
  };
  const v = settingsValue((n) => shared[n], { t1: { created: 1, hire: "helpers", max: 3, talk: "family", note: "dropped" }, t2: { created: 2, allowed: true } });
  assert.deepEqual(Object.keys(v).sort(), ["catalog", "grants", "hireDefault", "hireLimit", "hireStart", "mcpHires", "names", "send", "startPaths", "talkDefault", "v"]);
  assert.deepEqual(v.catalog, [{ key: "kiro", name: "Kiro", run: ["kiro-cli"], match: ["kiro-cli"], installed: true }], "only what a hire needs");
  assert.deepEqual(v.grants, { t1: { created: 1, hire: "helpers", talk: "family", max: 3 }, t2: { created: 2, allowed: true } });
  assert.ok(!JSON.stringify(v).includes("not copied"));
  assert.equal(JSON.stringify(settingsValue((n) => shared[n], null)), JSON.stringify(settingsValue((n) => shared[n], null)), "the same values give the same text, so nothing is rewritten");
  const back = fromSettings(v);
  assert.deepEqual([back.mcpHires, back.send, back.talkDefault, back.get("office.hireLimit"), back.get("office.hireStart"), back.get("office.hireDefault")], [true, false, "space", 20, 4, "off"]);
  assert.equal(fromSettings(null), null, "no document: the office is not running");
  assert.equal(fromSettings({ v: 99 }), null, "a newer layout of the document is not guessed at");
  const empty = settingsValue(() => undefined, null);
  assert.deepEqual([settingsValue(() => false, null).mcpHires, settingsValue((n) => (n === "office.mcpHires" ? false : undefined), null).mcpHires], [false, false], "off only when turned off");
  assert.deepEqual([empty.mcpHires, empty.hireLimit, empty.hireStart, empty.hireDefault, empty.talkDefault, empty.grants, empty.catalog.length], [true, 100, 3, "helpers", "family", null, 0], "the Settings defaults: Office MCP for new hires on");
}

// kiromcp.js: Kiro gets the office tools only from a global kiro-cli entry; the office asks kiro-cli and warns.
{
  const K = await import("../mods/office/kiromcp.js");
  // What kiro-cli 3.14 `mcp list` prints (global entries are listed under the default agent).
  const listed = "\n🤖 default:\n\n  kiro_default\n    • herdr-office sh\n    • other-srv    echo\n\n📄 workspace:\n\n  kiro_help\n    (empty)\n";
  const other = "\n🤖 default:\n\n  kiro_default\n    • herdr-office-old sh\n    • other-srv    echo\n";
  assert.equal(K.parseKiroList(listed, 0), "ok");
  assert.equal(K.parseKiroList(other, 0), "missing", "a longer name is another server");
  assert.equal(K.parseKiroList("No MCP server configurations found.\n", 0), "missing");
  assert.equal(K.parseKiroList("zsh:1: command not found: kiro-cli", 127), "no-kiro");
  assert.equal(K.kiroAddLine("/h/app"), "kiro-cli mcp add --scope global --name herdr-office --command sh --args /h/app/mods/office/office-say --args mcp");
  assert.equal(K.kiroAddLine("/h/My Home"), "kiro-cli mcp add --scope global --name herdr-office --command sh --args '/h/My Home/mods/office/office-say' --args mcp", "a path with a space is quoted");
  assert.equal(K.KIRO_REMOVE_LINE, "kiro-cli mcp remove --scope global --name herdr-office");
  // Asked again after a minute, or at once after Set up or Remove; not twice at the same time.
  assert.ok(K.kiroStale(null, 1000) && K.kiroStale({ state: "ok", at: 0 }, 61001) && !K.kiroStale({ state: "ok", at: 1000 }, 30000));
  assert.ok(K.kiroStale({ state: "ok", at: 1000 }, 2000, true), "force");
  assert.ok(!K.kiroStale({ state: "checking", at: 1000 }, 2000, true), "already asking");
  // The Hire screen's warning.
  const cat = [{ key: "kiro", installed: true, run: ["kiro-cli"] }];
  const missing = { state: "missing", at: 1 };
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: missing }), "Kiro won't get the office tools: not set up.");
  assert.equal(K.kiroHireWarning({ mcpOn: false, catalog: cat, remote: false, status: missing }), null, "switch off");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: true, status: missing }), null, "a machine without the office tools yet: its own warning");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: missing, machine: "studio" }), "Kiro on studio won't get the office tools: not set up there.");
  assert.equal(K.kiroDoc(null), K.KIRO_DOC);
  assert.equal(K.kiroDoc("studio"), `${K.KIRO_DOC}.studio`);
  const far = K.kiroConfirmText("add", "/h/app", "studio", "/r/herdr-office/office-say");
  assert.equal(far.line, "kiro-cli mcp add --scope global --name herdr-office --command sh --args /r/herdr-office/office-say --args mcp", "the stable launcher there");
  assert.match(far.title, /on studio$/);
  assert.deepEqual(K.kiroShellArgs("x", "studio").slice(2), ["office-kiro", "x"]);
  assert.match(K.kiroShellArgs("x", "studio")[1], /SHELL:-\/bin\/sh/, "another machine's own shell, which may not be zsh");
  assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: [{ key: "kiro", installed: false }], remote: false, status: missing }), null, "no Kiro");
  for (const st of ["ok", "checking", "no-kiro", "error"]) assert.equal(K.kiroHireWarning({ mcpOn: true, catalog: cat, remote: false, status: { state: st } }), null, st);
  // Settings: only "Kiro set up" in the Office MCP row's subtitle, and nothing otherwise.
  assert.equal(K.kiroSettingsNote({ state: "ok" }, cat), "Kiro set up");
  for (const st of [{ state: "missing" }, { state: "checking" }, { state: "no-kiro" }, { state: "error" }, null]) assert.equal(K.kiroSettingsNote(st, cat), null, JSON.stringify(st));
  assert.equal(K.kiroSettingsNote({ state: "ok" }, [{ key: "kiro", installed: false }]), null, "no Kiro installed: nothing");
  assert.equal(K.kiroSettingsNote({ state: "ok" }, null), null);
  assert.match(K.kiroStatusText({ state: "ok" }), /^Set up/);
  assert.match(K.kiroStatusText({ state: "missing" }), /^Not set up/);
  const add = K.kiroConfirmText("add", "/h/app");
  assert.equal(add.line, K.kiroAddLine("/h/app"), "the dialog shows the exact command it runs");
  assert.match(add.what, /global MCP config, so every kiro-cli session/);
  assert.equal(K.kiroConfirmText("remove", "/h/app").line, K.KIRO_REMOVE_LINE);
  assert.match(K.KIRO_ALLOW_NOTE, /Create allow rule/);
  assert.deepEqual(K.kiroLineParts(K.KIRO_REMOVE_LINE), ["kiro-cli mcp remove \\", "--scope global \\", "--name herdr-office"], "one option a line, still a shell command");
  assert.equal(K.kiroLineParts(K.kiroAddLine("/h/app")).join("\n").replace(/ \\\n/g, " "), K.kiroAddLine("/h/app"), "the lines join back to the exact command");
}

// Settings: send and enforce live in shared documents; an update seeds them from the last version, else the floor props.
{
  const { resolveSettings, sendAllowed } = await import("../mods/office/settings.js");
  // Nothing stored: the props are the defaults, and they seed the documents.
  let r = resolveSettings({}, { send: true, enforce: "end" });
  assert.deepEqual([r.send, r.enforce, r.seed], [true, "end", { send: true, enforce: "end" }], "an existing send: true carries over");
  r = resolveSettings({}, {});
  assert.deepEqual([r.send, r.enforce], [false, "show"], "no props: off, flag only");
  // Stored values win over the props, and nothing is re-seeded.
  r = resolveSettings({ send: false, enforce: "show" }, { send: true, enforce: "end" });
  assert.deepEqual([r.send, r.enforce, r.seed], [false, "show", {}], "the person's choice beats the layout's defaults");
  r = resolveSettings({ send: true, enforce: "end" }, {});
  assert.deepEqual([r.send, r.enforce, r.seed], [true, "end", {}], "and survives a layout that says nothing");
  // An update from 1.0.0 or 1.1.0: office.send is unset, but office.allowSend holds what the layout said.
  r = resolveSettings({ allowSend: true }, {});
  assert.deepEqual([r.send, r.seed.send], [true, true], "send: true from 1.1.0 survives a layout with no props");
  r = resolveSettings({ allowSend: false }, { send: true });
  assert.deepEqual([r.send, r.seed.send], [false, false], "what the last version had beats the layout's prop");
  r = resolveSettings({ allowSend: "yes" }, { send: true });
  assert.equal(r.send, true, "a junk allowSend is ignored and the props are used");
  r = resolveSettings({ send: false, allowSend: true }, {});
  assert.equal(r.send, false, "a set office.send beats allowSend");
  r = resolveSettings({ enforce: "end" }, {});
  assert.deepEqual([r.enforce, r.seed.enforce], ["end", undefined], "enforce written by 1.1.0 is kept");
  r = resolveSettings({ allowSend: true }, { demo: true });
  assert.deepEqual([r.send, r.seed.send], [false, undefined], "the demo floor never takes send from allowSend");
  // A junk document counts as unset.
  r = resolveSettings({ send: "yes", enforce: "kill" }, { enforce: "end" });
  assert.deepEqual([r.send, r.enforce], [false, "end"]);
  // The demo floor never stores send and never types.
  r = resolveSettings({}, { send: true, demo: true });
  assert.equal(r.seed.send, undefined);
  assert.equal(sendAllowed(true, true), false);
  assert.equal(sendAllowed(true, false), true);
  assert.equal(sendAllowed(undefined, false), false);
}

// Floor collapse: the top band pinned to the rail is collapsed; the open
// split is remembered and restored, and a collapsed height is never saved
// as the height to restore. Weights (a manual drag) are not "collapsed":
// only a short fixed px is, which is what the button writes.
{
  const {
    findNode, spanOf, floorCollapsed, rememberSplit, collapseArgs, expandPlan, floorToggleSpec, RAIL_PX, TOP_ID, WORK_ID,
  } = await import("../mods/office/collapse.js");
  const root = {
    id: "office-body",
    children: [
      {
        id: "office-top",
        size: { weight: 0.9 },
        children: [
          { id: "office-floor", size: { weight: 1 } },
          { id: "office-rail", size: { px: RAIL_PX } },
        ],
      },
      { id: "office-work-frame", size: { weight: 1 } },
    ],
  };
  assert.equal(floorCollapsed(root), false);
  assert.equal(floorCollapsed(null), false);
  assert.equal(floorCollapsed({ id: "office-top", size: { weight: 0.05 } }), false);
  assert.equal(floorCollapsed({ id: "office-top", size: { px: 24 } }), true);
  assert.equal(floorCollapsed({ id: "office-top", size: { px: RAIL_PX } }), true);
  assert.equal(spanOf({ size: { px: 0 } }), null);
  assert.equal(spanOf({ size: { weight: Number.NaN } }), null);
  const saved = rememberSplit(root);
  assert.deepEqual(saved, { top: { weight: 0.9 }, work: { weight: 1 } });
  const collapse = collapseArgs();
  assert.deepEqual(collapse, { id: TOP_ID, px: RAIL_PX });
  findNode(root, collapse.id).size = { px: collapse.px };
  assert.equal(floorCollapsed(root), true);
  assert.equal(rememberSplit(root), null);
  const plan = expandPlan(saved);
  assert.deepEqual(plan, [
    { id: TOP_ID, weight: 0.9 },
    { id: WORK_ID, weight: 1 },
  ]);
  for (const step of plan) {
    findNode(root, step.id).size = step.px != null ? { px: step.px } : { weight: step.weight };
  }
  assert.equal(floorCollapsed(root), false);
  assert.deepEqual(expandPlan(null), [
    { id: TOP_ID, weight: 0.9 },
    { id: WORK_ID, weight: 1 },
  ]);
  assert.deepEqual(expandPlan({ top: { px: RAIL_PX }, work: { px: 10 } }), [
    { id: TOP_ID, weight: 0.9 },
    { id: WORK_ID, px: 10 },
  ]);
  assert.deepEqual(expandPlan({ top: { px: 520 }, work: { weight: 1.4 } }), [
    { id: TOP_ID, px: 520 },
    { id: WORK_ID, weight: 1.4 },
  ]);
  assert.deepEqual(expandPlan({ top: { weight: 0.4 } }), [{ id: TOP_ID, weight: 0.4 }]);
  const dragged = {
    id: "office-body",
    children: [
      { id: "office-top", size: { weight: 0.35 } },
      { id: "office-work-frame", size: { weight: 1.55 } },
    ],
  };
  assert.deepEqual(rememberSplit(dragged), { top: { weight: 0.35 }, work: { weight: 1.55 } });
  assert.equal(rememberSplit({ id: "other" }), null);
  // The rail's arrows: three positions, one step at a time.
  {
    const { railPosition, movePlan, terminalCollapsed, WORK_PX } = await import("../mods/office/collapse.js");
    const mk = (top, work) => ({ id: "office-body", children: [{ id: "office-top", size: top }, { id: "office-work-frame", size: work }] });
    const open = mk({ weight: 0.9 }, { weight: 1 });
    assert.equal(railPosition(open), 1);
    assert.equal(railPosition(mk({ px: RAIL_PX }, { weight: 1 })), 0);
    assert.equal(railPosition(mk({ weight: 0.9 }, { px: WORK_PX })), 2);
    assert.equal(terminalCollapsed(mk({ weight: 0.9 }, { weight: 0.01 })), false, "a weight is not collapsed");
    assert.equal(movePlan(mk({ px: RAIL_PX }, { weight: 1 }), -1), null, "up at the top end does nothing");
    assert.equal(movePlan(mk({ weight: 0.9 }, { px: WORK_PX }), 1), null, "down at the bottom end does nothing");
    const up = movePlan(open, -1);
    assert.deepEqual(up.save, { top: { weight: 0.9 }, work: { weight: 1 } });
    assert.deepEqual(up.resizes, [{ id: "office-top", px: RAIL_PX }]);
    const down = movePlan(open, 1);
    assert.deepEqual(down.save, up.save);
    assert.deepEqual(down.resizes, [{ id: "office-work-frame", px: WORK_PX }]);
    const dragged2 = mk({ weight: 0.35 }, { weight: 1.55 });
    assert.deepEqual(movePlan(dragged2, 1).save, { top: { weight: 0.35 }, work: { weight: 1.55 } });
    const back = movePlan(mk({ weight: 0.9 }, { px: WORK_PX }), -1, down.save);
    assert.equal(back.save, null);
    assert.deepEqual(back.resizes, [{ id: "office-top", weight: 0.9 }, { id: "office-work-frame", weight: 1 }]);
    assert.deepEqual(movePlan(mk({ px: RAIL_PX }, { weight: 1 }), 1, { top: { weight: 0.4 }, work: { weight: 2 } }).resizes, [{ id: "office-top", weight: 0.4 }, { id: "office-work-frame", weight: 2 }]);
    assert.deepEqual(movePlan(mk({ weight: 0.9 }, { px: WORK_PX }), -1, null).resizes, [{ id: "office-top", weight: 0.9 }, { id: "office-work-frame", weight: 1 }], "no memory: the layout's weights");
    assert.equal(rememberSplit(mk({ weight: 0.9 }, { px: WORK_PX })), null, "a collapsed terminal is never saved as the open split");
  }
  assert.deepEqual(floorToggleSpec(false), { label: "Collapse office", icon: "mods/office/chevron-up.svg" });
  assert.deepEqual(floorToggleSpec(true), { label: "Show office", icon: "mods/office/chevron-down.svg" });
}

// Archived spaces: days left, expiry after 30 days, waking when an agent
// needs you, and gone spaces dropping out.
{
  const { withArchived, without, daysLeft, sweep, archivedIds, ARCHIVE_DAYS, RETRY_MS } = await import("../mods/office/archive.js");
  const DAY = 86400000;
  const t0 = 1_000_000_000_000;
  let list = withArchived([], { id: "s1", name: "old" }, t0);
  list = withArchived(list, { id: "s2", name: "busy" }, t0);
  list = withArchived(list, { id: "gone", name: "x" }, t0);
  assert.equal(list.length, 3);
  assert.ok(archivedIds(list).has("s1"));
  assert.equal(daysLeft(list[0], t0), ARCHIVE_DAYS);
  assert.equal(daysLeft(list[0], t0 + 29.5 * DAY), 1);
  const spacesNow = [{ id: "s1" }, { id: "s2" }];
  const early = sweep(list, spacesNow, [{ space: "s2", status: "blocked" }], t0 + DAY);
  assert.deepEqual(early.expire.map((e) => e.id), []);
  assert.deepEqual(early.wake.map((e) => e.id), ["s2"]);
  assert.deepEqual(early.keep.map((e) => e.id), ["s1"]);
  const late = sweep(list, spacesNow, [], t0 + ARCHIVE_DAYS * DAY);
  assert.deepEqual(late.expire.map((e) => e.id), ["s1", "s2"]);
  // Expired entries stay (marked closing) until the space is really gone.
  assert.deepEqual(late.keep.map((e) => e.id), ["s1", "s2"]);
  assert.ok(late.keep.every((e) => e.closing === t0 + ARCHIVE_DAYS * DAY));
  assert.deepEqual(late.deleted, []);
  // A close that failed: no retry before RETRY_MS, then tried again.
  const soon = sweep(late.keep, spacesNow, [], t0 + ARCHIVE_DAYS * DAY + RETRY_MS - 1);
  assert.deepEqual(soon.expire, []);
  assert.equal(soon.keep.length, 2);
  const retry = sweep(late.keep, spacesNow, [], t0 + ARCHIVE_DAYS * DAY + RETRY_MS);
  assert.deepEqual(retry.expire.map((e) => e.id), ["s1", "s2"]);
  // The close worked for s1: it is reported deleted only now.
  const gone = sweep(late.keep, [{ id: "s2" }], [], t0 + ARCHIVE_DAYS * DAY + 1);
  assert.deepEqual(gone.deleted.map((e) => e.id), ["s1"]);
  assert.deepEqual(gone.keep.map((e) => e.id), ["s2"]);
  // A space closed by hand (never closing) drops out quietly.
  assert.deepEqual(sweep(list, [{ id: "s2" }], [], t0 + DAY).deleted, []);
  // An agent waiting on you wins over expiry.
  const asked = sweep(list, spacesNow, [{ space: "s1", status: "blocked" }], t0 + ARCHIVE_DAYS * DAY);
  assert.deepEqual(asked.wake.map((e) => e.id), ["s1"]);
  assert.deepEqual(asked.expire.map((e) => e.id), ["s2"]);
  // A tab showing again: not archived any more, never closed.
  const shown = sweep(list, [{ id: "s1", tabs: [{ id: "t1", settled: 1 }, { id: "t2", settled: null }] }, { id: "s2", tabs: [{ id: "t3", settled: 1 }] }], [], t0 + ARCHIVE_DAYS * DAY);
  assert.deepEqual(shown.expire.map((e) => e.id), ["s2"]);
  assert.deepEqual(shown.keep.map((e) => e.id), ["s2"]);
  assert.equal(without(list, "s1").length, 2);
  assert.equal(withArchived(list, { id: "s1", name: "again" }, t0 + 5).filter((e) => e.id === "s1").length, 1);
  // The space menu's rows: each live space once, plus the ARCHIVED heading;
  // an archive entry for a gone space draws nothing. Past SPACE_ROWS it scrolls.
  const { spaceMenuRows, SPACE_ROWS } = await import("../mods/office/archive.js");
  assert.equal(spaceMenuRows(spacesNow, []), 2);
  assert.equal(spaceMenuRows(spacesNow, list), 3);
  assert.equal(spaceMenuRows([{ id: "s9" }], list), 1);
  assert.equal(spaceMenuRows(null, null), 0);
  const many = Array.from({ length: SPACE_ROWS + 1 }, (_, i) => ({ id: `m${i}` }));
  assert.ok(spaceMenuRows(many.slice(0, SPACE_ROWS), []) <= SPACE_ROWS);
  assert.ok(spaceMenuRows(many, []) > SPACE_ROWS);
}

// Archive, restore and expiry, including the floor's storage. The clock is a
// number the plans take, so nothing here waits. The sequence matches the
// floor: the picker updates the shared list, the floor tick writes storage,
// and a restart reads that string back with no shared state.
{
  const {
    ARCHIVE_DAYS, DAY_MS, RETRY_MS, archiveList, archivedIds, daysLeft,
    loadArchive, persistArchive, planArchive, planRestore, planSweep, withArchived,
  } = await import("../mods/office/archive.js");
  const deadlineOf = (at) => at + ARCHIVE_DAYS * DAY_MS;

  // Picker writes shared state. The floor tick persists it. A restart is a
  // fresh load of that text with no shared list.
  function boot(text, shared) {
    const restored = loadArchive(text, shared);
    return {
      text,
      snapshot: restored.snapshot,
      shared: restored.replace ? restored.list : (Array.isArray(shared) ? shared : undefined),
    };
  }
  function tick(state, spaces, agents, now) {
    const plan = planSweep(state.shared, spaces, agents, now);
    if (plan.changed) state.shared = plan.list;
    const stored = persistArchive(state.shared, state.snapshot);
    if (stored) {
      state.text = JSON.stringify(stored.value);
      state.snapshot = stored.snapshot;
    }
    return plan;
  }
  const ids = (list) => archiveList(list).map((e) => e.id);
  const names = (commands) => commands.map((c) => c.name);

  const at = Date.parse("2026-03-08T06:30:00.000Z");
  const deadline = deadlineOf(at);
  // 30 calendar days later in New York is an hour earlier: DST starts on
  // this date. Expiry is 30 * 24h, so that earlier instant is still kept.
  const nyWall = (ms) => {
    const parts = {};
    for (const part of new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ms))) parts[part.type] = part.value;
    return parts;
  };
  const utcFromNy = (year, month, day, hour, minute, second) => {
    const guess = Date.UTC(year, month - 1, day, hour, minute, second);
    const wall = nyWall(guess);
    const asUtc = Date.UTC(+wall.year, +wall.month - 1, +wall.day, +wall.hour, +wall.minute, +wall.second);
    return guess - (asUtc - guess);
  };
  const startWall = nyWall(at);
  const calendarDeadline = utcFromNy(+startWall.year, +startWall.month, +startWall.day + 30, +startWall.hour, +startWall.minute, +startWall.second);
  assert.equal(calendarDeadline, deadline - 3600000, "a New York calendar month of 30 days is an hour earlier here");

  const labA = {
    id: "spA", name: "lab", active: true,
    tabs: [{ id: "tab-a1", title: "api" }, { id: "tab-a2", title: "web" }],
  };
  const labB = {
    id: "spB", name: "lab", active: false,
    tabs: [{ id: "tab-b1", title: "other" }],
  };
  const home = {
    id: "spC", name: "home", active: false,
    tabs: [{ id: "tab-c1", title: "stay" }],
  };
  let spacesNow = [labA, labB, home];
  const before = JSON.parse(JSON.stringify(spacesNow));

  // Missing storage stays missing until something is archived.
  let state = boot(null, undefined);
  assert.equal(state.text, null);
  assert.equal(state.shared, undefined);
  assert.equal(tick(state, spacesNow, [], at).commands.length, 0);
  assert.equal(state.text, null, "an empty office does not write an archive file");

  // Archive the active space. Same name as another space: select that one by
  // id, settle only this space's tabs, and do not edit the space object.
  const archived = planArchive(state.shared, spacesNow, labA.id, at);
  assert.equal(archived.ok, true);
  assert.deepEqual(archived.commands, [
    { name: "space.select", args: { id: labB.id } },
    { name: "tab.settle", args: { id: "tab-a1" } },
    { name: "tab.settle", args: { id: "tab-a2" } },
  ]);
  assert.deepEqual(spacesNow, before, "archiving does not rewrite the space");
  assert.equal(archived.list.filter((e) => e.id === labA.id).length, 1);
  assert.equal(archived.list[0].name, "lab");
  assert.equal(archived.list[0].at, at);
  state.shared = archived.list;

  // Archiving the same id again replaces the entry; the clock moves forward.
  const again = planArchive(state.shared, spacesNow, labA.id, at + 50);
  assert.equal(again.list.filter((e) => e.id === labA.id).length, 1);
  assert.equal(again.list.find((e) => e.id === labA.id).at, at + 50);
  state.shared = planArchive(state.shared, spacesNow, labA.id, at).list;

  // The other "lab" is a different id. Archive it too, without selecting.
  const other = planArchive(state.shared, spacesNow, labB.id, at);
  assert.equal(other.ok, true);
  assert.deepEqual(names(other.commands), ["tab.settle"]);
  assert.equal(other.commands[0].args.id, "tab-b1");
  assert.deepEqual(ids(other.list), [labA.id, labB.id]);
  assert.deepEqual(other.list.map((e) => e.name), ["lab", "lab"]);
  state.shared = other.list;

  // The last space still on the floor cannot be archived, and nothing is settled.
  const last = planArchive(state.shared, spacesNow, home.id, at);
  assert.equal(last.ok, false);
  assert.equal(last.notice.title, "Can't archive the last space");
  assert.deepEqual(last.commands, []);
  assert.deepEqual(ids(last.list), [labA.id, labB.id]);
  assert.equal(planArchive(state.shared, spacesNow, "missing", at).ok, false);

  // Just under 30 days: both archived spaces stay, the open one is not closed.
  const early = tick(state, spacesNow, [], deadline - 1);
  assert.deepEqual(early.commands, []);
  assert.deepEqual(ids(state.shared), [labA.id, labB.id]);
  assert.equal(daysLeft(state.shared[0], deadline - 1), 1);
  assert.equal(archivedIds(state.shared).has(home.id), false);
  assert.ok(state.text, "the floor tick writes the list");

  // Restart reloads both entries intact, including the shared name.
  let restarted = boot(state.text, undefined);
  assert.equal(restarted.shared.length, 2);
  assert.equal(restarted.shared[0].id, labA.id);
  assert.equal(restarted.shared[0].at, at);
  assert.equal(restarted.shared[1].id, labB.id);
  assert.deepEqual(restarted.shared.map((e) => e.name), ["lab", "lab"]);
  state = restarted;

  // A New York calendar +30 days is still inside the 30 * 24h limit.
  assert.deepEqual(tick(state, spacesNow, [], calendarDeadline).commands, []);
  assert.equal(daysLeft(state.shared[0], calendarDeadline), 1);

  // Herdr has settled the archived tabs. The instant 30 days have elapsed is
  // purged. One millisecond before was kept.
  for (const space of [labA, labB]) for (const tab of space.tabs) tab.settled = 1;
  const due = tick(state, spacesNow, [], deadline);
  assert.deepEqual(due.commands, [
    { name: "space.close", args: { id: labA.id, confirmed: true } },
    { name: "space.close", args: { id: labB.id, confirmed: true } },
  ]);
  assert.deepEqual(due.notices, [], "no notice until the space is really gone");
  assert.equal(daysLeft(state.shared[0], deadline), 0);
  assert.equal(state.shared[0].closing, deadline);
  assert.ok(!("closing" in other.list[0]), "sweep does not mark the previous list in place");
  // A tick a moment later does not close them again.
  assert.deepEqual(tick(state, spacesNow, [], deadline + 1).commands, []);
  assert.deepEqual(tick(state, spacesNow, [], deadline + RETRY_MS - 1).commands, []);

  // The closing mark survives a restart, so the retry wait does too.
  state = boot(state.text, undefined);
  assert.equal(state.shared[0].closing, deadline);
  assert.deepEqual(tick(state, spacesNow, [], deadline + RETRY_MS - 1).commands, []);
  const retry = tick(state, spacesNow, [], deadline + RETRY_MS);
  assert.deepEqual(retry.commands, [
    { name: "space.close", args: { id: labA.id, confirmed: true } },
    { name: "space.close", args: { id: labB.id, confirmed: true } },
  ]);

  // Once the space is gone, one notice and no second close. The space that
  // was never archived is not in the command list.
  spacesNow = [labB, home];
  const gone = tick(state, spacesNow, [], deadline + RETRY_MS);
  assert.deepEqual(gone.commands, []);
  assert.deepEqual(gone.notices, [{ title: "Archived space deleted", body: "lab was archived 30 days ago." }]);
  assert.deepEqual(ids(state.shared), [labB.id]);
  const removed = tick(state, [home], [], deadline + RETRY_MS + DAY_MS);
  assert.deepEqual(removed.commands, []);
  assert.deepEqual(removed.notices, [{ title: "Archived space deleted", body: "lab was archived 30 days ago." }]);
  assert.deepEqual(ids(state.shared), []);
  assert.equal(tick(state, [home], [], deadline + 10 * DAY_MS).commands.length, 0);

  // Restore. A tab that appeared while it was archived is unsettled too,
  // because restore reads the live space. The other "lab" is untouched.
  state = boot(null, undefined);
  labA.tabs = [{ id: "tab-a1", title: "api" }, { id: "tab-a2", title: "web" }];
  labB.tabs = [{ id: "tab-b1", title: "other" }];
  spacesNow = [labA, labB, home];
  state.shared = planArchive(undefined, spacesNow, labA.id, at).list;
  state.shared = planArchive(state.shared, spacesNow, labB.id, at + 5).list;
  labA.tabs = [...labA.tabs, { id: "tab-a3", title: "added while archived" }];
  const copy = JSON.parse(JSON.stringify(labA));
  const restored = planRestore(state.shared, spacesNow, labA.id);
  assert.deepEqual(labA, copy, "restore does not rewrite the space");
  assert.deepEqual(restored.commands, [
    { name: "tab.unsettle", args: { id: "tab-a1" } },
    { name: "tab.unsettle", args: { id: "tab-a2" } },
    { name: "tab.unsettle", args: { id: "tab-a3" } },
    { name: "space.select", args: { id: labA.id } },
  ]);
  assert.equal(restored.commands.some((c) => c.args.id === labB.id || c.args.id === "tab-b1"), false);
  assert.deepEqual(ids(restored.list), [labB.id]);
  assert.equal(restored.list[0].at, at + 5, "the other space keeps its archive time");
  const twice = planRestore(restored.list, spacesNow, labA.id);
  assert.deepEqual(ids(twice.list), [labB.id], "restoring again does not duplicate or drop the other");
  state.shared = restored.list;
  tick(state, spacesNow, [], at + 5);
  state = boot(state.text, undefined);
  assert.deepEqual(ids(state.shared), [labB.id]);
  assert.equal(archivedIds(state.shared).has(labA.id), false);

  // A blocked agent in the other space named "lab" does not wake this one.
  // With every tab still settled, this archived id is closed instead.
  const wakeAt = deadlineOf(at + 5);
  const settled = spacesNow.map((s) => ({ ...s, tabs: (s.tabs || []).map((t) => ({ ...t, settled: 1 })) }));
  const asked = planSweep(state.shared, settled, [{ space: labA.id, status: "blocked" }, { space: labB.id, status: "working" }], wakeAt);
  assert.deepEqual(asked.commands, [{ name: "space.close", args: { id: labB.id, confirmed: true } }]);
  assert.equal(asked.commands.some((c) => c.args.id === labA.id || c.args.id === home.id), false);
  const askedB = planSweep(
    state.shared,
    spacesNow.map((s) => ({ ...s, tabs: (s.tabs || []).map((t) => ({ ...t, settled: 1 })) })),
    [{ space: labB.id, status: "blocked", name: "Ada" }],
    wakeAt,
  );
  assert.deepEqual(names(askedB.commands), ["tab.unsettle"]);
  assert.equal(askedB.commands[0].args.id, "tab-b1");
  assert.equal(askedB.notices[0].title, "Back from the archive");
  assert.deepEqual(ids(askedB.list), []);

  // An archived space just over its own limit is closed, and stays in the
  // list until it is really gone. A later archive of the other id, and every
  // space that was never archived, are left alone.
  const older = withArchived([], { id: home.id, name: "home" }, at);
  const newer = withArchived(older, { id: labA.id, name: "lab" }, at + 10 * DAY_MS);
  const mixed = planSweep(
    newer,
    [
      { ...home, tabs: [{ id: "tab-c1", settled: 1 }] },
      { ...labA, tabs: [{ id: "tab-a1", settled: 1 }] },
      { ...labB, active: true, tabs: [{ id: "tab-b1", settled: 1 }] },
    ],
    [],
    deadline + 1,
  );
  assert.deepEqual(mixed.commands, [{ name: "space.close", args: { id: home.id, confirmed: true } }]);
  assert.deepEqual(ids(mixed.list), [home.id, labA.id]);
  assert.equal(mixed.list[0].closing, deadline + 1);
  assert.equal(mixed.list[1].closing, undefined);
  assert.equal(mixed.list[1].at, at + 10 * DAY_MS);
  assert.equal(mixed.commands.some((c) => c.args.id === labB.id), false);

  // One millisecond past the limit is purged; the entry just inside it is not.
  const over = planSweep(
    [{ id: "old", name: "old", at }],
    [{ id: "old", tabs: [{ id: "t", settled: 1 }] }, { id: "open", active: true, tabs: [{ id: "u", settled: 1 }] }],
    [],
    deadline + 1,
  );
  assert.deepEqual(over.commands.map((c) => c.args.id), ["old"]);
  assert.equal(daysLeft({ at }, deadline + 1), 0);

  // Malformed or missing stored data.
  assert.deepEqual(loadArchive(null, undefined).list, []);
  assert.deepEqual(loadArchive("", undefined).list, []);
  assert.deepEqual(loadArchive("   ", undefined).list, []);
  assert.equal(loadArchive("{", undefined).replace, false);
  assert.deepEqual(loadArchive("{", undefined).list, []);
  assert.deepEqual(loadArchive("null", undefined).list, []);
  assert.deepEqual(loadArchive(JSON.stringify({ id: "s", at }), undefined).list, []);
  assert.equal(loadArchive(JSON.stringify({ id: "s", at }), undefined).replace, false);
  const partial = loadArchive(JSON.stringify([
    null, 1, { id: "bad", at: "20" }, { id: 4, at: 20 }, { at: 20, name: "x" },
    { id: "ok", name: "Yes", at: 20, closing: 21 },
  ]), undefined);
  assert.equal(partial.replace, true);
  assert.deepEqual(partial.list, [{ id: "ok", name: "Yes", at: 20, closing: 21 }]);
  assert.deepEqual(ids(archiveList([
    { id: "inf", at: Infinity }, { id: "nan", at: NaN }, { id: "ok", at: 20 },
  ])), ["ok"]);

  // Two stored entries for one id collapse to the newest archive. A tie keeps
  // the copy that still remembers a close in progress.
  const collapsed = loadArchive(JSON.stringify([
    { id: "s1", name: "old", at: 10 },
    { id: "s2", name: "other", at: 15 },
    { id: "s1", name: "stale", at: 5, closing: 99 },
    { id: "s1", name: "new", at: 20 },
  ]), undefined);
  assert.deepEqual(ids(collapsed.list), ["s1", "s2"]);
  assert.equal(collapsed.list[0].name, "new");
  assert.equal(collapsed.list[0].at, 20);
  assert.equal(collapsed.list[0].closing, undefined);
  const tied = archiveList([
    { id: "s", name: "plain", at: 20 },
    { id: "s", name: "closing", at: 20, closing: 50 },
  ]);
  assert.equal(tied.length, 1);
  assert.equal(tied[0].name, "closing");
  assert.equal(tied[0].closing, 50);
  const tiedFirst = archiveList([
    { id: "s", name: "closing", at: 20, closing: 50 },
    { id: "s", name: "plain", at: 20 },
  ]);
  assert.equal(tiedFirst[0].closing, 50);
  assert.equal(tiedFirst[0].name, "closing");
  const duped = [{ id: "s", name: "old", at: 1 }, { id: "s", name: "new", at: 2 }];
  const live = boot(null, duped);
  assert.equal(live.shared.length, 2, "shared state already in memory is not replaced on boot");
  assert.equal(archivedIds(live.shared).size, 1);
  tick(live, [{ id: "s", tabs: [{ id: "t", settled: 1 }] }], [], 2);
  assert.equal(JSON.parse(live.text).length, 1);
  assert.equal(JSON.parse(live.text)[0].name, "new");
  const fromDisk = boot(live.text, undefined);
  assert.deepEqual(ids(fromDisk.shared), ["s"]);

  // Shared state wins over a stored list. Garbage on disk does not replace it,
  // and the next tick writes the live list.
  const memory = withArchived([], { id: "live", name: "Live" }, at);
  const kept = boot("{{", memory);
  assert.equal(kept.shared, memory);
  tick(kept, [{ id: "live", name: "Live" }], [], at);
  assert.equal(boot(kept.text, undefined).shared[0].id, "live");
  const disk = JSON.stringify(withArchived([], { id: "disk", name: "Disk" }, at));
  assert.equal(loadArchive(disk, memory).replace, false);
  assert.equal(loadArchive(disk, memory).list[0].id, "live");
  assert.equal(boot(disk, memory).shared[0].id, "live");
}

// Themes: a theme.json is checked, art falls back to the stock files, and
// every shipped theme is well-formed with its pictures in place.
{
  const fs = await import("node:fs");
  const T = await import("../mods/office/theme.js");
  const bad = T.cleanTheme({ name: "  Odd  ", colors: { ink: "#abc", floor: "#112233", nope: "#000000", desk: 7 }, status: { working: "#00ff00", x: "#fff" }, assets: ["couch", "../x", "*-sit"] }, "odd", "office-themes/odd");
  assert.equal(bad.name, "Odd");
  assert.deepEqual(bad.c, { floor: "#112233" });
  assert.deepEqual(bad.s, { working: "#00ff00" });
  assert.deepEqual(bad.assets, ["couch", "*-sit"]);
  assert.equal(T.cleanTheme({}, "bad id!", null), null);
  // A swatch keeps up to four good colours and drops the rest.
  assert.deepEqual(T.cleanTheme({ swatch: ["#ff2e93", "pink", 7, "#00e5ff", "#fcee09", "#120826", "#ffffff"] }, "sw", null).swatch, ["#ff2e93", "#00e5ff", "#fcee09", "#120826"]);
  // The lounge machine serves coffee unless a theme says noodles.
  assert.equal(T.cleanTheme({}, "plain", null).serves, "coffee");
  assert.equal(T.cleanTheme({ scene: { serves: "noodles" } }, "ramen", null).serves, "noodles");
  assert.equal(T.cleanTheme({ scene: { serves: "cocoa" } }, "cocoa", null).serves, "cocoa");
  assert.equal(T.cleanTheme({ scene: { serves: "tea" } }, "tea", null).serves, "coffee");
  assert.deepEqual(T.cleanTheme({}, "nosw", null).swatch, []);
  assert.deepEqual(T.cleanTheme({}, "nt", null).threads, { frame: "plain", bars: [] }, "Threads frame defaults to plain");
  assert.deepEqual(T.cleanTheme({ threads: { frame: "console", bars: ["#ff9e3d", "x", "#9a86c8", "#1", "#cc6699", "#f2b866", "#ffffff"] } }, "co", null).threads, { frame: "console", bars: ["#ff9e3d", "#9a86c8", "#cc6699", "#f2b866"] });
  assert.equal(T.cleanTheme({ threads: { frame: "console" } }, "co2", null).threads.frame, "plain", "console needs at least one bar colour");
  assert.equal(T.cleanTheme({ threads: { frame: "wobbly", bars: ["#ffffff"] } }, "co3", null).threads.frame, "plain", "an unknown frame is plain");
  assert.equal(T.cleanTheme({ threads: { frame: "neon", bars: ["#ff2e93", "#00e5ff"] } }, "ne", null).threads.frame, "neon");
  assert.equal(T.cleanTheme({ threads: { frame: "crt", bars: ["#ffb000"] } }, "cr", null).threads.frame, "crt");

  const root = new URL("../mods/office/themes/", import.meta.url);
  const specs = [];
  for (const id of fs.readdirSync(root)) {
    const file = new URL(`${id}/theme.json`, root);
    if (!fs.existsSync(file)) continue;
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const spec = T.cleanTheme(raw, id, `mods/office/themes/${id}`);
    assert.ok(spec, id);
    // Nothing a theme wrote may have been dropped as invalid.
    assert.equal(Object.keys(spec.c).length, Object.keys(raw.colors || {}).length, `${id}: a color was dropped`);
    assert.equal(Object.keys(spec.s).length, Object.keys(raw.status || {}).length, `${id}: a status hue was dropped`);
    assert.equal(spec.assets.length, (raw.assets || []).length, `${id}: an asset pattern was dropped`);
    // Every picture a theme claims must exist: a pattern needs at least one file.
    for (const pattern of spec.assets) {
      const rule = new RegExp(`^${pattern.replace(/\*/g, "[a-z0-9-]*")}$`, "i");
      const files = fs.readdirSync(new URL(`${id}/`, root)).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
      assert.ok(files.some((f) => rule.test(f)), `${id}: nothing matches ${pattern}`);
    }
    specs.push(spec);
  }
  assert.ok(specs.length >= 4);
  T.registerThemes(specs);
  assert.deepEqual(T.themeIds().slice(0, 2), ["auto", "dark"]);

  T.applyTheme("starship", null);
  assert.equal(T.C.ink, "#ffe0b0");
  assert.equal(T.servesNow(), "coffee", "Starship's lounge serves coffee");
  T.applyTheme("cyberpunk", null);
  assert.equal(T.servesNow(), "noodles", "the Noodle Bar serves noodles");
  T.applyTheme("holiday", null);
  assert.equal(T.servesNow(), "cocoa", "the North Pole serves cocoa");
  T.applyTheme("starship", null);
  assert.equal(T.STATUS.working.fg, "#7be0c0");
  assert.equal(T.art("ada-sit"), "mods/office/themes/starship/ada-sit.svg");
  assert.equal(T.art("chevron-up"), "mods/office/chevron-up.svg");
  assert.ok(T.hasArt("desk") && T.hasArt("backdrop") && T.hasArt("viewscreen"));
  assert.equal(T.arrangement(), "bridge");
  {
    const people = ["a", "b", "c"].map((address) => ({ address, status: "working", space: "s" }));
    const groups = [{ id: "s", name: "bridge", tint: null, people }];
    const grid = layoutFloor({ width: 1400, height: 700, groups });
    const arc = layoutFloor({ width: 1400, height: 700, groups, arrange: "arc", topPad: 104 });
    const deep = layoutFloor({ width: 1400, height: 700, groups, arrange: "arc", topPad: 104, arcDepth: 70 });
    assert.ok(deep.rugs[0].desks[0].y - deep.rugs[0].desks[1].y > arc.rugs[0].desks[0].y - arc.rugs[0].desks[1].y, "arcDepth deepens the bow");
    assert.ok(deep.rugs[0].chair && deep.rugs[0].chair.y > deep.rugs[0].desks[1].y, "a command chair sits behind the middle desk");
    assert.equal(grid.rugs[0].chair, null);
    // The bridge, from the front back: the viewscreen, the front pair with the
    // chair between them, the tactical station behind, and the rest along the
    // back wall behind that. Everything faces the viewscreen at the front.
    const six = ["a", "b", "c", "d", "e", "f"].map((address) => ({ address, status: "working", space: "s" }));
    const bridge = (people) => layoutFloor({ width: 1400, height: 900, groups: [{ id: "s", name: "bridge", tint: null, people }], arrange: "bridge", arcDepth: 84 }).rugs[0];
    const rug = bridge(six);
    const d = rug.desks;
    const cardMid = (x) => x.x + 86;
    assert.deepEqual(d.slice(0, 3).map((x) => x.role), ["helm", "ops", "tactical"]);
    assert.equal(d[0].y, d[1].y, "the front pair is level");
    assert.ok(d[2].y < d[0].y, "tactical sits behind the front pair");
    for (const wall of d.slice(3)) assert.ok(wall.y <= d[2].y, "the rest are behind tactical or level with its sides");
    assert.ok(d.slice(3).some((x) => x.y < d[2].y - 30), "some stations are well behind tactical");
    assert.equal(cardMid(d[2]), (cardMid(d[0]) + cardMid(d[1])) / 2, "tactical is centered behind the front pair");
    assert.ok(new Set(d.map((x) => x.role)).size === 6, "the stations are different kinds");
    assert.ok(rug.chair && Math.abs(rug.chair.x + rug.chair.w / 2 - (cardMid(d[0]) + cardMid(d[1])) / 2) < 1, "the chair is between the front pair");
    assert.ok(rug.chair.x > cardMid(d[0]) + 82 && rug.chair.x + rug.chair.w < cardMid(d[1]) - 82, "the chair fits in the gap between them");
    assert.ok(rug.screen && rug.screen.y >= d[0].y + 128, "the viewscreen is at the front, below the front pair");
    for (const desk of d) assert.ok(desk.x >= rug.x && desk.x + 196 <= rug.x + rug.w, "every desk stays in its room");
    // Bank clearance: the wall stations never sit on the tactical console's wings.
    for (const wall of d.slice(3)) assert.ok(Math.abs(cardMid(wall) - cardMid(d[2])) >= 134 + 82 || wall.y + 128 <= d[2].y + 20, "the wall clears the tactical bank");
    // The back wall runs across the room whenever there is a back row.
    assert.ok(rug.aft && rug.aft.x1 - rug.aft.x0 > 300 && rug.aft.top === d[3].y + rug.y + 40 - d[3].y, "the back wall has a joined panel");
    assert.ok(bridge(six.slice(0, 4)).aft, "one back station still has the wall behind it");
    assert.equal(bridge(six.slice(0, 3)).aft, null, "no back row, no back wall");
    // Odd or even, the back row is level and centered on the room, its stations
    // never touch, and the wall's two ends mirror each other.
    for (const roomW of [740, 900, 1134]) {
      for (let n = 4; n <= 9; n += 1) {
        const b = bridgeLayout(n, roomW, 84);
        const back = b.desks.slice(3);
        const rows = new Map();
        for (const desk of back) rows.set(desk.y, [...(rows.get(desk.y) || []), desk]);
        for (const row of rows.values()) {
          const mids = row.map((desk) => desk.x + 86).sort((p, q) => p - q);
          mids.forEach((m, i) => assert.ok(Math.abs(m + mids[mids.length - 1 - i] - roomW) <= 1, `${n} at ${roomW}: the back row is centered`));
          for (let i = 1; i < mids.length; i += 1) assert.ok(mids[i] - mids[i - 1] >= 164, `${n} at ${roomW}: back stations do not overlap`);
        }
        for (const desk of back) assert.ok(desk.y + 128 <= b.desks[2].y, `${n} at ${roomW}: the back row clears tactical`);
        const pts = b.wall.points;
        pts.forEach(([x, y], i) => {
          const [mx, my] = pts[pts.length - 1 - i];
          assert.ok(x + mx === roomW && y === my, `${n} at ${roomW}: the wall's ends mirror`);
        });
        for (const desk of back) {
          for (const x of [desk.x + 4, desk.x + 168]) assert.equal(wallDrop(pts, x), wallDrop(pts, roomW - x), "the wall is the same height on both sides");
        }
        assert.ok(pts[0][1] > 0 && pts[Math.floor(pts.length / 2)][1] === 0, "the ends curve forward, the middle is straight");
      }
    }
    assert.equal(bridge(six.slice(0, 3)).desks.length, 3);
    assert.equal(bridge(six.slice(0, 2)).chair, null);
    assert.equal(bridge(six.slice(0, 1)).chair, null);
    const ys = (sc) => sc.rugs[0].desks.map((d) => d.y);
    assert.equal(new Set(ys(grid)).size, 1, "a grid row is level");
    const [left, mid, right] = ys(arc);
    assert.ok(mid < left && mid < right && left === right, "an arc row bows toward the front");
    assert.ok(arc.bridge && arc.bridge.h > 0 && grid.bridge === null);
    assert.ok(arc.rugs[0].y > grid.rugs[0].y, "the viewscreen pad pushes the rooms down");
  }
  assert.equal(T.rugFill("#222a38"), "#222a3873");
  // Dark brings only a backdrop (no desk art), with see-through rooms. The others bring their own.
  T.applyTheme("dark", null);
  assert.ok(!T.hasArt("desk") && T.hasArt("backdrop"));
  assert.equal(T.rugFill("#222a38"), "#222a3880");
  for (const id of ["light", "retro", "night", "starship", "cyberpunk"]) {
    T.applyTheme(id, null);
    assert.ok(T.hasArt("backdrop"), id + " has a backdrop");
  }
  // Room tints follow the theme: washed toward white in Light, untouched in Dark.
  T.applyTheme("dark", null);
  assert.equal(T.roomColor("#222a38"), "#222a38");
  T.applyTheme("light", null);
  const washed = T.roomColor("#222a38");
  assert.ok(parseInt(washed.slice(1, 3), 16) > 0xc0 && washed.length === 7, "light rooms are pale");
  assert.ok(T.cleanTheme({ scene: { roomMix: { to: "red", amount: 2 } } }, "x", null).roomMix === null, "a bad roomMix is dropped");
  T.applyTheme("light", null);
  assert.equal(T.art("ada-sit"), "mods/office/ada-sit.svg");
  assert.equal(T.isFlat("helm"), false);
  T.applyTheme("starship", null);
  assert.ok(T.isFlat("helm") && T.isFlat("ops") && T.isFlat("tactical") && !T.isFlat("science"), "the front and tactical stations are flat consoles");
  assert.equal(T.propsOn(), false);
  assert.equal(T.labelFor("lounge", "Lounge"), "Ready Room");
  assert.equal(T.aftOn(), true);
  T.applyTheme("cyberpunk", null);
  assert.equal(T.labelFor("lounge", "Lounge"), "Noodle Bar");
  T.applyTheme("dark", null);
  assert.equal(T.labelFor("lounge", "Lounge"), "Lounge");
  assert.equal(T.aftOn(), false);
  assert.equal(T.cleanTheme({ labels: { lounge: "<b>Bad!</b> Room" } }, "x", null).labels.lounge, "bBad/b Room".replace("/", ""));
  T.applyTheme("starship", null);
  assert.equal(T.applyTheme("no-such", null), "dark");
  assert.equal(T.C.ink, "#e7eef8");
  assert.equal(T.applyTheme("auto", { foreground: "#101010", canvas: "#fafafa" }), "auto");
  assert.equal(T.C.ink, "#101010");
  assert.equal(T.applyTheme("auto", null), "dark");
}
console.log("themes ok");

// Exit agent: close the pane; the space when it is its last pane (Herdr will
// not close a space from pane.close without confirming); hc for no pane.
// An empty or missing tab list is not "the last pane": never close the space
// on a count we do not have. The second press (exitCommit) may run a fresh
// plan only when it is no more destructive than the one the confirm showed.
{
  const { exitPlan, exitCommit } = await import("../mods/office/exit.js");
  const spacesNow = [
    { id: "s1", name: "work", tabs: [{ id: "t1", panes: 2 }] },
    { id: "s2", name: "solo", tabs: [{ id: "t2", panes: 1 }] },
    { id: "s3", name: "split", tabs: [{ id: "t3", panes: 1 }, { id: "t4", panes: 1 }] },
  ];
  assert.deepEqual(exitPlan({ address: "a", pane: "p1", space: "s1" }, spacesNow), { kind: "pane", pane: "p1" });
  assert.deepEqual(exitPlan({ address: "b", pane: "p2", space: "s2" }, spacesNow), { kind: "space", id: "s2", name: "solo" });
  assert.deepEqual(exitPlan({ address: "c", pane: "p3", space: "s3" }, spacesNow), { kind: "pane", pane: "p3" });
  assert.deepEqual(exitPlan({ address: "d", pane: null, space: "s1" }, spacesNow), { kind: "terminal", address: "d" });
  assert.deepEqual(exitPlan({ address: "e", pane: "p5", space: "gone" }, spacesNow), { kind: "pane", pane: "p5" });
  assert.equal(exitPlan(null, spacesNow), null);
  assert.deepEqual(exitPlan({ address: "f", pane: "p6", space: "s4" }, [{ id: "s4", name: "blank" }]), { kind: "pane", pane: "p6" });
  assert.deepEqual(exitPlan({ address: "g", pane: "p7", space: "s5" }, [{ id: "s5", name: "empty", tabs: [] }]), { kind: "pane", pane: "p7" });
  assert.deepEqual(exitPlan({ address: "h", pane: "p8", space: "s6" }, [{ id: "s6", name: "bad", tabs: null }]), { kind: "pane", pane: "p8" });
  assert.deepEqual(exitPlan({ address: "a", pane: "p1", space: "s1" }, null), { kind: "pane", pane: "p1" });
  // A tab that is present but omits `panes` still counts as one (a real tab).
  assert.deepEqual(exitPlan({ address: "i", pane: "p9", space: "s7" }, [{ id: "s7", name: "one", tabs: [{ id: "t" }] }]), { kind: "space", id: "s7", name: "one" });
  assert.deepEqual(exitPlan({ address: "j", pane: "p10", space: "s8" }, [{ name: "noid", tabs: [{ panes: 1 }] }]), { kind: "pane", pane: "p10" });

  const person = { address: "a", pane: "p1", space: "s1" };
  const shown = exitPlan(person, [{ id: "s1", name: "work", tabs: [{ panes: 2 }] }]);
  const escalated = exitPlan(person, [{ id: "s1", name: "work", tabs: [{ panes: 1 }] }]);
  assert.equal(shown.kind, "pane");
  assert.equal(escalated.kind, "space");
  assert.deepEqual(exitCommit(shown, escalated), { action: "rearm", plan: escalated });
  // No pane was known when the confirm appeared: still not a warning that the space closes.
  assert.deepEqual(
    exitCommit({ kind: "terminal", address: "a" }, escalated),
    { action: "rearm", plan: escalated },
  );
  // Nothing remembered counts as not having warned about the space.
  assert.deepEqual(exitCommit(null, escalated), { action: "rearm", plan: escalated });
  // A different space than the one named on the confirm.
  assert.deepEqual(
    exitCommit({ kind: "space", id: "s9", name: "other" }, escalated),
    { action: "rearm", plan: escalated },
  );

  const shownSpace = exitPlan({ address: "b", pane: "p2", space: "s2" }, [{ id: "s2", name: "solo", tabs: [{ panes: 1 }] }]);
  const freshPane = exitPlan({ address: "b", pane: "p2", space: "s2" }, [{ id: "s2", name: "solo", tabs: [{ panes: 2 }] }]);
  assert.equal(shownSpace.kind, "space");
  assert.equal(freshPane.kind, "pane");
  assert.deepEqual(exitCommit(shownSpace, freshPane), { action: "run", plan: freshPane });
  // The confirm already named this space, so the fresh space close may run.
  assert.deepEqual(exitCommit(shownSpace, shownSpace), { action: "run", plan: shownSpace });
  // Same step down from a space warning to "no pane known".
  assert.deepEqual(
    exitCommit(shownSpace, { kind: "terminal", address: "b" }),
    { action: "run", plan: { kind: "terminal", address: "b" } },
  );
  assert.deepEqual(exitCommit(shown, null), { action: "drop" });
  assert.deepEqual(exitCommit(shown, freshPane), { action: "run", plan: freshPane });
}
console.log("exit ok");

// Access: the folder Herdr's Files panel shows, and what reading it said.
{
  const { panelFolder, readVerdict } = await import("../mods/office/access.js");
  const spacesNow = [{ id: "s1", active: true, folder: "/home/you", machine: null }, { id: "s2", active: false, folder: "/x", machine: "box" }];
  const panesNow = [{ pane: "p1", cwd: "/home/you/Desktop/repo" }, { pane: "p2", cwd: null }];
  // The focused pane's folder first, then the focused terminal's, then the space's.
  assert.deepEqual(panelFolder(spacesNow, panesNow, { pane: "p1", terminal: "t1", cwd: "/elsewhere" }), { dir: "/home/you/Desktop/repo", on: null });
  assert.deepEqual(panelFolder(spacesNow, panesNow, { pane: "p2", terminal: "t2", cwd: "/elsewhere" }), { dir: "/elsewhere", on: null });
  assert.deepEqual(panelFolder(spacesNow, panesNow, null), { dir: "/home/you", on: null });
  // A terminal with no pane on another machine reads from that machine.
  assert.deepEqual(panelFolder(spacesNow, panesNow, { pane: null, terminal: "box/t9", cwd: "/srv" }), { dir: "/srv", on: "box" });
  assert.equal(panelFolder([], [], null), null);
  // macOS privacy is "blocked"; other failures are not.
  assert.equal(readVerdict({ code: 0, stdout: "", stderr: "" }), "ok");
  assert.equal(readVerdict({ code: 1, stdout: "", stderr: "ls: /Users/you/Desktop/repo: Operation not permitted\n" }), "blocked");
  assert.equal(readVerdict({ code: 1, stdout: "", stderr: "ls: /gone: No such file or directory\n" }), "unreadable");
  assert.equal(readVerdict(null), "unreadable");
  console.log("access ok");
}

// Threads: conversations between agents kept in shared documents.
{
  const T = await import("../mods/office/threads.js");
  const t = T.makeThread({ id: "th-1", topic: "Fix it", from: "lead", members: ["fix", "lead", ""], at: 1 });
  assert.deepEqual(t.members, ["lead", "fix"], "members: sender first, no repeats or blanks");
  assert.equal(T.threadState(t), "open");
  t.messages.push(T.makeMessage({ from: "fix", kind: "question", text: "Which one?", at: 2 }));
  assert.equal(T.threadState(t), "waiting", "an unanswered question waits");
  t.messages.push(T.makeMessage({ from: "lead", kind: "answer", text: "The form.", at: 3 }));
  assert.equal(T.threadState(t), "open");
  t.messages.push(T.makeMessage({ from: "fix", kind: "result", text: "Fixed", state: "nope", at: 4 }));
  assert.equal(t.messages[2].state, "done", "an unknown result state is done");
  assert.equal(T.threadState(t), "done");
  t.messages.push(T.makeMessage({ from: "fix", kind: "result", text: "Reverted", state: "failed", at: 5 }));
  assert.equal(T.threadState(t), "failed", "the last result decides");
  t.messages.push(T.makeMessage({ from: "lead", kind: "note", text: "One more thing", at: 6 }));
  assert.equal(T.threadState(t), "open", "a message after the result reopens it");
  t.messages.push(T.makeMessage({ from: "fix", kind: "question", text: "Still there?", at: 7 }));
  assert.equal(T.threadState(t), "waiting", "an unanswered question after a result waits");
  t.messages.push(T.makeMessage({ from: "fix", kind: "result", text: "Blocked", state: "blocked", at: 8 }));
  assert.equal(T.threadState(t), "blocked", "a result that is last decides again");
  t.messages.splice(-3);
  assert.equal(T.makeMessage({ kind: "shout", text: "x\u0007y" }).kind, "note");
  assert.equal(T.makeMessage({ kind: "note", text: "x\u0007y" }).text, "xy", "control characters are dropped");
  assert.deepEqual(T.recipients(t, "fix"), ["lead"]);
  assert.equal(T.readThread({ id: "BAD ID", messages: [] }), null);
  assert.equal(T.readThread({ id: "th-1" }), null);
  assert.deepEqual(T.readIndex({ ids: ["a-1", "a-1", "../x", 7, "b"] }), ["a-1", "b"]);
  assert.match(T.newId(1700000000000, () => 0.5), /^th-[a-z0-9]+$/);
  // Names kept with messages and members, so a removed helper keeps its name.
  {
    const m = T.makeMessage({ from: "t3b", kind: "note", text: "hi", name: "hire-limit", helper: true, at: 1 });
    assert.equal(m.name, "hire-limit");
    assert.equal(m.helper, true);
    assert.equal(T.makeMessage({ from: "t3b", kind: "note", text: "x", name: "a".repeat(100) }).name.length, 64, "name is cut at 64");
    assert.equal("name" in T.makeMessage({ from: "t3b", kind: "note", text: "x" }), false, "no name stored when none is given");
    assert.equal("helper" in T.makeMessage({ from: "t3b", kind: "note", text: "x", helper: true }), false, "helper needs a name");
    assert.equal(T.savedLabel(T.savedName(null, m), "t3b"), "Helper: hire-limit", "stored name keeps the helper prefix");
    assert.equal(T.savedLabel(T.savedName(null, T.makeMessage({ from: "t4", kind: "note", text: "x", name: "docs" })), "t4"), "docs", "a non-helper has no prefix");
    assert.equal(T.savedLabel(T.savedName(null, T.makeMessage({ from: "t3b", kind: "note", text: "x" })), "t3b"), "t3b", "a message with no stored name falls back to the address");
    const th = T.makeThread({ id: "th-n", topic: "n", from: "t1", members: ["t3b"], at: 1 });
    T.rememberName(th, "t3b", "hire-limit", true);
    T.rememberName(th, "t1", "Bo");
    T.rememberName(th, "you", "Mike");
    T.rememberName(th, "t9", "  ");
    th.messages.push(m);
    const back = T.readThread(JSON.parse(JSON.stringify(th)));
    assert.deepEqual(back.names, { t3b: { name: "hire-limit", helper: true }, t1: { name: "Bo" } }, "names round trip; you and blanks are not kept");
    assert.deepEqual(back.messages[0], m, "a message round trips with its name");
    assert.equal(T.savedLabel(T.savedName(back, "t3b"), "t3b"), "Helper: hire-limit", "member name used for the members line");
    assert.equal(T.savedName(back, "t7"), null, "an unknown member has no stored name");
    const old = T.readThread({ id: "th-o", topic: "o", from: "t1", members: ["t3b"], created: 1, messages: [{ from: "t3b", kind: "note", text: "x", at: 1 }] });
    assert.equal("names" in old, false, "an old thread reads without names");
    assert.equal(T.savedName(old, old.messages[0]), null);
    assert.deepEqual(T.readThread({ id: "th-b", messages: [], names: { t1: 5, t2: { name: "" }, t3: { name: "ok" } } }).names, { t3: { name: "ok" } }, "bad name entries are dropped");
    assert.equal("names" in T.readThread({ id: "th-c", messages: [], names: "x" }), false);
    assert.deepEqual(T.setOwner(back, "t1", "you", 5).names, back.names, "owner change keeps names");
    // #67: a gone member is named from the thread, then from a message they
    // sent, else "someone"; live desks and terminals still win.
    const gone = T.makeThread({ id: "th-g", topic: "g", from: "t1", members: ["t38", "t39", "t3b", "t7", "you"], at: 1 });
    gone.messages.push(T.makeMessage({ from: "t38", kind: "note", text: "hi", name: "Ada", at: 2 }));
    gone.messages.push(T.makeMessage({ from: "t3b", kind: "note", text: "ok", name: "hire-limit", helper: true, at: 3 }));
    T.rememberName(gone, "t39", "Cass");
    assert.deepEqual(T.savedName(gone, "t39"), { name: "Cass", helper: false }, "stored thread name");
    assert.deepEqual(T.savedName(gone, "t38"), { name: "Ada", helper: false }, "name from a message they sent");
    assert.deepEqual(T.savedName(gone, "t3b"), { name: "hire-limit", helper: true }, "helper name from a message");
    assert.equal(T.savedName(gone, "t7"), null, "no name anywhere");
    assert.deepEqual(T.memberName(gone, "t1", { name: "Bo", helper: false }), { plain: "Bo", helper: false, known: true }, "live desk");
    assert.deepEqual(T.memberName(gone, "t3b", { name: "hire-limit", helper: true }), { plain: "hire-limit", helper: true, known: true }, "live helper");
    assert.deepEqual(T.memberName(gone, "t39", null), { plain: "Cass", helper: false, known: true }, "gone member uses the stored name");
    assert.deepEqual(T.memberName(gone, "t38", null), { plain: "Ada", helper: false, known: true }, "gone member uses a message name");
    assert.deepEqual(T.memberName(gone, "t7", null), { plain: "someone", helper: false, known: false }, "gone member with no name is someone, not the address");
    assert.equal(T.memberName(gone, "you", null).plain, "you");
    // Members given by name are names already; only a gone terminal address is "someone".
    for (const a of ["t1", "t7", "t38", "t3b", "t1z9", "studio/t2", "peer-box.lan/t10b"]) assert.equal(T.isTerminalAddress(a), true, `terminal address: ${a}`);
    for (const a of ["lead", "api", "docs", "test", "tools", "t", "T1", "t-1", "studio/", "/t1", "a/b/t1", "", null, 7]) assert.equal(T.isTerminalAddress(a), false, `not a terminal address: ${a}`);
    assert.deepEqual(T.memberName(gone, "lead", null), { plain: "lead", helper: false, known: true }, "a named member shows as is");
    assert.deepEqual(T.memberName(gone, "test", null), { plain: "test", helper: false, known: true }, "a name that starts with t is still a name");
    assert.deepEqual(T.memberName(gone, "studio/t4", null), { plain: "someone", helper: false, known: false }, "a gone remote terminal is someone");
    assert.equal(T.memberName(gone, "studio/t4", { name: "Dev", helper: false }).plain, "Dev", "a live remote terminal shows its name");
    {
      const demo = T.makeThread({ id: "demo-rate-limits", topic: "Rate limits", from: "lead", members: ["api", "docs", "you"], at: 1 });
      const line = T.participantsLine(demo.members.map((m) => T.memberName(demo, m, null)));
      assert.equal(line.text, "lead, api, docs, you", "the demo thread's members by name, not someone");
      const mixed = T.makeThread({ id: "th-x", topic: "x", from: "lead", members: ["t9", "studio/t3", "you"], at: 1 });
      assert.equal(T.participantsLine(mixed.members.map((m) => T.memberName(mixed, m, null))).text, "lead, someone, someone, you");
    }
    const learned = T.readThread(JSON.parse(JSON.stringify({ ...gone, names: gone.names })));
    assert.deepEqual(learned.names.t38, { name: "Ada" }, "reading a thread stores a name learned from a message");
    assert.deepEqual(learned.names.t3b, { name: "hire-limit", helper: true }, "and a helper flag from that message");
    assert.equal(learned.names.t7, undefined, "an unknown member is not invented");
    const liveLearned = T.makeThread({ id: "th-l", topic: "l", from: "t1", members: ["t1", "t3b"], at: 1 });
    T.learnNames(liveLearned, (a) => (a === "t1" ? { name: "Bo", helper: false } : a === "t3b" ? { name: "docs", helper: true } : null));
    assert.deepEqual(liveLearned.names, { t1: { name: "Bo" }, t3b: { name: "docs", helper: true } }, "a live name is stored on the thread");
    T.learnNames(liveLearned, (a) => (a === "t1" ? { name: "Robert", helper: false } : null));
    assert.equal(liveLearned.names.t1.name, "Robert", "a live rename replaces the stored name");
    T.learnNames(liveLearned, () => null);
    assert.equal(liveLearned.names.t1.name, "Robert", "a stored name stays after the terminal is gone");
    // Compact participant line: helpers share one prefix, then +N. The thread
    // header and the list row both draw this line.
    const people = [
      { plain: "Ada", helper: false }, { plain: "Cass", helper: false }, { plain: "Bo", helper: false },
      { plain: "you", helper: false }, { plain: "hire-limit", helper: true },
      { plain: "threads-ui", helper: true }, { plain: "names", helper: true }, { plain: "remote", helper: true },
    ];
    const short = T.participantsLine(people.slice(0, 5));
    assert.equal(short.text, "Ada, Cass, Bo, you, helpers: hire-limit", "helpers share one prefix");
    assert.equal(short.more, 0);
    const many = T.participantsLine(people);
    assert.equal(many.text, "Ada, Cass, Bo, you, helpers: hire-limit, threads-ui +2", "many members end in +N");
    assert.equal(many.full, "Ada, Cass, Bo, you, helpers: hire-limit, threads-ui, names, remote", "the full list is kept for hover");
    assert.equal(many.more, 2);
    assert.equal(T.participantsLine([{ plain: "someone", helper: false }, { plain: "Bo", helper: false }]).text, "someone, Bo");
  }
  const older = T.makeThread({ id: "old", topic: "o", from: "x", at: 0 });
  assert.deepEqual(T.sortThreads([older, t]).map((x) => x.id), ["th-1", "old"], "newest activity first");
  assert.deepEqual(T.parseMentions("@t9 see @docs, and @t9 again; a@b.com no; (@x) no; x\n@api-2 ok @_no"), ["t9", "docs", "api-2"]);
  assert.deepEqual(T.parseMentions(null), []);
  {
    const par = { h1: "a", h2: "a", h3: "zz", g: "h1" };
    const po = (x) => par[x] || null;
    assert.deepEqual(T.helpersAfterParents(["a", "b", "h1", "c", "h2"], po), ["a", "h1", "h2", "b", "c"], "helpers follow their parent, others keep their place");
    assert.deepEqual(T.helpersAfterParents(["h3", "a", "g", "h1"], po), ["h3", "a", "h1", "g"], "a helper whose parent is absent stays put; nested helpers follow");
    assert.deepEqual(T.helpersAfterParents([], po), []);
  }
  assert.deepEqual(T.parseMentions('ask `@t9` or "@docs" or \'@api\' or \u201c@x\u201d, then @t7'), ["t7"], "quoted and backticked @words are text");
  assert.deepEqual(T.parseMentions("```\n@t9 in a block\n```\n@t8 outside"), ["t8"], "fenced code is skipped");
  assert.deepEqual(T.parseMentions("don't forget @t9, it's @t8's turn"), ["t9", "t8"], "apostrophes do not open a quote");
  assert.deepEqual(T.parseMentions('he said "hello @t9 and then @t8'), ["t9", "t8"], "an unclosed quote skips nothing");
  const lead = { address: "t6", parent: null, space: "s1" };
  const kid = { address: "t7", parent: "t6", space: "s1" };
  const sib = { address: "t8", parent: "t6", space: "s2" };
  const far = { address: "t9", parent: "t1", space: "s1" };
  const other = { address: "t10", parent: "t2", space: "s3" };
  assert.ok(T.mentionAllowed("off", { address: "you" }, other), "you may mention anyone");
  assert.ok(T.mentionAllowed(undefined, lead, kid), "own child, even when talk is missing");
  assert.ok(T.mentionAllowed("off", kid, lead), "own parent");
  assert.ok(!T.mentionAllowed("off", kid, sib) && !T.mentionAllowed(undefined, kid, sib), "siblings need family");
  assert.ok(T.mentionAllowed("family", kid, sib));
  assert.ok(!T.mentionAllowed("family", kid, far), "family does not reach the same space");
  assert.ok(T.mentionAllowed("space", { ...kid, parent: "t6" }, far), "space reaches the same space");
  assert.ok(!T.mentionAllowed("space", kid, other));
  assert.ok(T.mentionAllowed("all", kid, other));
  assert.ok(!T.mentionAllowed("bogus", kid, other), "an unknown talk value is off");
  // Roots from the office.root label (info() reads it first): a promoted helper's subtree is its own family.
  {
    const node = (address, parent, root) => ({ address, parent, space: "s", root });
    const d = node("d", null, "d");
    const c1 = node("c1", "d", "d");
    const c2 = node("c2", "c1", "d");
    const c3 = node("c3", "d", "d");
    const p1 = node("p1", "c1", "p1"); // c1's helper, promoted: its own root, though its parent is still c1
    const p2 = node("p2", "p1", "p1");
    const p3 = node("p3", "p1", "p1");
    assert.ok(T.mentionAllowed("family", c2, c3), "the same tree, two branches apart");
    assert.ok(T.mentionAllowed("family", p2, p3), "inside the promoted subtree (siblings)");
    assert.ok(T.mentionAllowed("family", p2, p1), "its own desk");
    assert.ok(!T.mentionAllowed("family", p2, c1), "the old tree is not family: p2 under the promoted p1 may not reach c1");
    assert.ok(!T.mentionAllowed("family", c3, p2), "nor the other way round");
    assert.ok(!T.mentionAllowed("family", p3, d));
    assert.ok(T.mentionAllowed("family", p1, c1), "a parent is always allowed");
    assert.ok(T.mentionAllowed("family", c1, p1), "and so is a child");
    assert.ok(!T.mentionAllowed("family", { ...p2, root: null }, c1), "an unknown root is not family");
    assert.ok(T.mentionAllowed("space", p2, c1), "space and all are unchanged (same space)");
  }
  // Roots across machines: a label holds the desk as the terminal's own core names it, so "t1" on a remote
  // machine and "t1" here are different desks, and a label compares the same way as a walk.
  {
    const node = (address, parent, root) => ({ address, parent, space: "s", root });
    const rd1 = node("studio/t2", "studio/t1", "t1"); // labels as the floor writes them on a remote machine
    const rd2 = node("studio/t3", "studio/t2", "t1");
    const rd3 = node("studio/t4", "studio/t1", "t1");
    const local = node("t7", "t1", "t1"); // this computer's own t1 tree
    assert.ok(T.mentionAllowed("family", rd2, rd3), "label vs label, both on a remote machine, seen from here");
    assert.ok(!T.mentionAllowed("family", rd2, local), "a remote t1 is not this computer's t1");
    assert.ok(!T.mentionAllowed("family", local, rd2));
    assert.ok(T.mentionAllowed("family", rd2, node("studio/t9", "studio/t8", "studio/t1")), "label vs walk: a walked root is qualified, a label's is made so");
    assert.ok(T.mentionAllowed("family", node("studio/t9", "studio/t8", "studio/t1"), rd2));
    assert.ok(!T.mentionAllowed("family", rd2, node("studio/t9", "studio/t8", "studio/t5")), "another desk on the same machine");
    // The same terminals as the remote machine's own core sees them: bare addresses everywhere.
    const own = (address, parent, root) => ({ address, parent, space: "s", root });
    assert.ok(T.mentionAllowed("family", own("t3", "t2", "t1"), own("t4", "t1", "t1")));
    assert.ok(!T.mentionAllowed("family", own("t3", "t2", "t1"), own("t9", "t8", "t8")));
    // findRoot and a label agree: findRoot qualifies a bare parent by the child's machine.
    assert.equal(T.findRoot("studio/t3", (a) => ({ "studio/t3": "t2", "studio/t2": "t1" })[a] || null), "studio/t1");
    assert.equal(T.qualifyParent("studio/t3", "t1"), "studio/t1");
    assert.equal(T.qualifyParent("t3", "t1"), "t1");
  }
  // Family is the whole helper tree: the same root, however far apart.
  {
    const parents = { t2: "t1", t3: "t1", t4: "t2", t5: "t4", t6: "t5", t7: "t3", x2: "x1", "studio/t1d": "t1", "studio/t1m": "studio/t1d", ca: "cb", cb: "ca", d1: "d0", d2: "d1", d3: "d2", d4: "d3", d5: "d4", d6: "d5", d7: "d6", d8: "d7", d9: "d8", g2: "gone" };
    const parentOf = (a) => parents[a] || null;
    const node = (address) => ({ address, parent: parents[address] || null, space: null, root: T.findRoot(address, parentOf) });
    assert.equal(T.findRoot("t1", parentOf), "t1", "no parent: its own root");
    assert.equal(T.findRoot("t6", parentOf), "t1", "four levels up");
    assert.equal(T.findRoot("t7", parentOf), "t1");
    assert.equal(T.findRoot("x2", parentOf), "x1");
    assert.equal(T.findRoot("studio/t1d", parentOf), "studio/t1", "an unqualified parent is on the child's machine");
    assert.equal(T.findRoot("studio/t1m", parentOf), "studio/t1");
    assert.equal(T.findRoot("ca", parentOf), "ca", "a cycle ends at its smallest address");
    assert.equal(T.findRoot("cb", parentOf), "ca", "the same from every member");
    assert.equal(T.findRoot("g2", parentOf), "gone", "a gone parent is where the walk ends");
    assert.equal(T.findRoot("d8", parentOf), "d0", "eight steps up is allowed");
    assert.equal(T.findRoot("d9", parentOf), null, "deeper than eight steps is unknown");
    assert.equal(T.qualifyParent("studio/t1d", "t1"), "studio/t1");
    assert.equal(T.qualifyParent("studio/t1d", "other/t1"), "other/t1");
    assert.equal(T.qualifyParent("t2", "t1"), "t1");
    const fam = (a, b) => T.mentionAllowed("family", node(a), node(b));
    assert.ok(fam("t2", "t3"), "siblings");
    assert.ok(fam("t4", "t7"), "cousins, three levels from the root");
    assert.ok(fam("t1", "t6") && fam("t6", "t1"), "a desk and its great-great-grandchild, both ways");
    assert.ok(fam("t5", "t3"));
    assert.ok(!fam("t2", "x2") && !fam("t1", "x1"), "two different trees");
    assert.ok(fam("studio/t1m", "studio/t1d") && fam("studio/t1m", "studio/t1"), "remote addresses");
    assert.ok(!fam("studio/t1m", "t2"), "the same short name on another machine is another tree");
    assert.ok(fam("ca", "cb"), "a cycle still groups its members");
    assert.ok(!fam("d9", "d7") && !fam("d9", "t1"), "an unknown root allows nothing");
    assert.ok(!T.mentionAllowed("off", node("t4"), node("t7")), "off stays off");
    assert.ok(T.mentionAllowed("space", node("t4"), node("t7")), "space includes family");
    assert.ok(!T.mentionAllowed("family", { address: "t4", parent: "t2", space: "s1" }, { address: "t9", parent: "t8", space: "s1" }), "without roots, only siblings count");
  }
  const fm = T.makeMessage({ from: "t7", kind: "note", text: "hi @t9", flags: ["@t9: outside office.talk=off", "", ...Array(10).fill("x")], at: 1 });
  assert.equal(fm.flags.length, 8, "at most 8 flags");
  assert.equal(fm.flags[0], "@t9: outside office.talk=off");
  assert.equal(T.makeMessage({ kind: "note", text: "x", flags: [] }).flags, undefined);
  t.messages.push(fm);
  assert.deepEqual(T.readThread(t).messages.at(-1).flags, fm.flags, "flags survive a read");
  const ch = T.makeThread({ id: "th-ch", topic: "Improvements", from: "t6", members: ["t7", "t8", "t9"], at: 1 });
  const dt = (from, text, men, all) => T.deliveryTargets(ch, { from, text }, men, all).sort();
  assert.deepEqual(dt("t7", "done with the card", []), ["t6"], "a helper's plain message goes to the owner only");
  assert.deepEqual(dt("t7", "@t8 can you review?", ["t8"]), ["t6", "t8"], "mentioned plus owner");
  assert.deepEqual(dt("t6", "stand up everyone", []), [], "an owner's plain note reaches no one: no implicit broadcast");
  const helpers = new Set(["t8", "t9"]);
  const dh = (from, text, men) => T.deliveryTargets(ch, { from, text }, men, false, helpers).sort();
  assert.deepEqual(dh("you", "stand up", []), ["t6", "t7"], "the person's plain note reaches the non-helpers");
  assert.deepEqual(dh("you", "@t9 look", ["t9"]), ["t6", "t7", "t9"], "the person with a mention: mentioned plus non-helpers");
  assert.deepEqual(dh("t7", "plain", []), ["t6"], "a coordinator's plain note still goes to the owner only");
  assert.deepEqual(dh("t6", "plain", []), [], "the owner's plain note still reaches no one");
  assert.deepEqual(T.deliveryTargets(ch, { from: "you", text: "@all x" }, [], false, helpers).sort(), ["t6", "t7", "t8", "t9"], "@all still reaches everyone");
  assert.deepEqual(dt("you", "stand up", []), ["t6", "t7", "t8", "t9"], "with no helper set, everyone is a non-helper");
  assert.deepEqual(dt("t6", "@t9 please look", ["t9"]), ["t9"], "owner with a mention goes to the mentioned only");
  assert.deepEqual(dt("t6", "@nobody hi", []), [], "an unresolved mention reaches no one");
  assert.deepEqual(dt("t7", "heads up", [], true), ["t6", "t8", "t9"], "--all reaches every member except the sender");
  assert.deepEqual(dt("you", "@all stand up", []), ["t6", "t7", "t8", "t9"], "@all in the text reaches every member");
  assert.deepEqual(dt("t6", "@all stand up", []), ["t7", "t8", "t9"], "the owner's @all skips the owner");
  assert.deepEqual(dt("t7", "@alligator hi", ["t8"]), ["t6", "t8"], "@alligator is not @all");
  {
    const { splitLinks, openableUrl, openCommand } = await import("../mods/office/links.js");
    const urls = (t) => splitLinks(t).filter((p) => p.url).map((p) => p.url);
    assert.deepEqual(urls("see https://example.com/a, then http://x.org/b."), ["https://example.com/a", "http://x.org/b"], "trailing . , are left out");
    assert.deepEqual(urls("(https://example.com/x) and https://en.wikipedia.org/wiki/Foo_(bar);"), ["https://example.com/x", "https://en.wikipedia.org/wiki/Foo_(bar)"], "an unbalanced ) is left out, a balanced one stays");
    assert.deepEqual(urls("no links, ftp://x.org and javascript:alert(1)"), [], "only http and https");
    assert.equal(splitLinks("a https://x.org b").map((p) => p.text).join(""), "a https://x.org b", "the parts cover the text");
    assert.equal(openableUrl("https://x.org/p?q=1"), "https://x.org/p?q=1");
    assert.equal(openableUrl("file:///etc/passwd"), null);
    assert.equal(openableUrl("https://x.org; rm -rf"), null, "whitespace is refused");
    assert.deepEqual(openCommand("https://x.org", "macos"), ["open", ["https://x.org"]]);
    assert.deepEqual(openCommand("https://x.org", "linux"), ["xdg-open", ["https://x.org"]]);
    assert.equal(openCommand("javascript:alert(1)", "macos"), null);
  }
  {
    const { shownThread } = await import("../mods/office/pick.js");
    const list = [{ id: "th-new" }, { id: "th-a" }, { id: "th-b" }];
    assert.equal(shownThread(list, { docked: true, dockedOn: "th-a", chosen: "th-b" }).id, "th-a", "the dock acts on the thread it shows, not the window's pick");
    assert.equal(shownThread(list, { docked: false, dockedOn: "th-a", chosen: "th-b" }).id, "th-b", "the window acts on its own pick");
    assert.equal(shownThread(list, { docked: true, dockedOn: null, chosen: "th-b" }), null, "a dock showing its list acts on no thread (not the newest)");
    assert.equal(shownThread(list, { docked: false, chosen: null }).id, "th-new", "the window falls back to the newest");
    assert.equal(shownThread(list, { docked: true, dockedOn: "th-gone" }), null, "a deleted docked thread is not replaced by another");
    assert.equal(shownThread(null, { docked: false }), null);
  }
  const rt = T.makeThread({ id: "th-r", topic: "old", from: "t6", members: ["t7"], at: 1 });
  const renamed = T.renameThread(rt, "  herdr-office   improvements \n", "you", 5);
  assert.equal(renamed.topic, "herdr-office improvements", "trimmed, spaces collapsed");
  assert.equal(renamed.id, "th-r");
  assert.equal(rt.topic, "old", "the thread given is not changed");
  assert.equal(rt.messages.length, 0);
  assert.equal(renamed.messages.at(-1).kind, "note");
  assert.equal(renamed.messages.at(-1).from, "you");
  assert.equal(renamed.messages.at(-1).text, "you renamed the thread to herdr-office improvements");
  assert.equal(T.renameThread(rt, "   ", "you"), null, "empty is rejected");
  assert.equal(T.renameThread(rt, undefined, "you"), null);
  assert.equal(T.renameThread(rt, "x".repeat(200), "t7").topic.length, 80, "at most 80 characters");
  // A rename is delivered like --all: every member except the sender, helpers included.
  const rn = T.makeThread({ id: "th-r2", topic: "old", from: "t6", members: ["t7", "t8"], at: 1 });
  const rnote = (by) => T.renameThread(rn, "new", by, 2).messages.at(-1);
  assert.deepEqual(T.deliveryTargets(rn, rnote("you"), [], true, new Set(["t8"])).sort(), ["t6", "t7", "t8"], "the person's rename reaches every member");
  assert.deepEqual(T.deliveryTargets(rn, rnote("t7"), [], true).sort(), ["t6", "t8"], "a member's rename reaches the others, not the sender");
  assert.deepEqual(T.deliveryTargets(rn, rnote("t7"), [], false).sort(), ["t6"], "without all, a note from a helper reaches the owner only");
  const ot = T.makeThread({ id: "th-o", topic: "t", from: "t38", members: ["t39"], at: 1 });
  const owned = T.setOwner(ot, "t6", "you", 3);
  assert.equal(owned.from, "t6", "the new owner");
  assert.deepEqual(owned.members, ["t38", "t39", "t6"], "added as a member when missing");
  assert.equal(ot.from, "t38", "the thread given is not changed");
  assert.equal(owned.messages.at(-1).text, "you made t6 the owner of the thread");
  assert.deepEqual(T.setOwner(ot, "t39", "you").members, ["t38", "t39"], "a member is not added twice");
  assert.equal(T.setOwner(ot, "  ", "you"), null);
  assert.deepEqual(T.deliveryTargets(owned, owned.messages.at(-1), [], true).sort(), ["t38", "t39", "t6"], "the owner note reaches everyone");
  assert.deepEqual(T.deliveryTargets(owned, { from: "t39", text: "hi" }, [], false), ["t6"], "later messages go to the new owner");
  assert.equal(T.recreatedOwner("t38", "t6"), "t6", "a helper's recreated thread is owned by its parent");
  assert.equal(T.recreatedOwner("t6", null), "t6");
  assert.equal(T.recreatedOwner("you", null), "you");
  assert.equal(T.recreatedOwner("t6", "t6"), "t6");
  const rec = T.makeThread({ id: "th-x", topic: "th-x", from: T.recreatedOwner("t38", "t6"), members: ["t38"] });
  assert.deepEqual([rec.from, rec.members], ["t6", ["t6", "t38"]], "recreated: parent owns, helper is a member");
  {
    const { workingMembers, workingLabel } = await import("../mods/office/working.js");
    const th = { id: "th-w", from: "t6", members: ["t6", "t7", "t8", "t9"], messages: [{ from: "t6", kind: "ask", text: "go", at: 10000 }] };
    const st = { t7: { status: "working", since: 10500 }, t8: { status: "working", since: 2000 }, t9: { status: "idle", since: 10500 }, t6: { status: "working", since: 10500 } };
    const look = (a) => st[a] || null;
    assert.deepEqual(workingMembers(th, look), ["t7"], "only recipients working since the message (not the sender, not long-running work, not idle)");
    st.t8.since = 9500;
    assert.deepEqual(workingMembers(th, look), ["t7", "t8"], "a second of clock slack");
    const posted = { ...th, messages: [...th.messages, { from: "t7", kind: "status", text: "on it", at: 20000 }] };
    st.t7.since = 21000;
    st.t6.since = 20500;
    st.t8.since = 9500;
    assert.deepEqual(workingMembers(posted, look), ["t6"], "posting clears the poster; the new message goes to the others");
    assert.deepEqual(workingMembers({ ...th, messages: [] }, look), [], "no messages, no row");
    assert.deepEqual(workingMembers(th, (a) => (a === "t7" ? { status: "working", since: null } : null)), [], "unknown since does not count");
    assert.equal(workingLabel([]), "");
    assert.equal(workingLabel(["Bo"]), "Bo is working");
    assert.equal(workingLabel(["Bo", "threads-ui"]), "Bo and threads-ui are working");
    assert.equal(workingLabel(["Bo", "mentions", "Fen"]), "Bo, mentions and Fen are working");
    assert.equal(workingLabel(["Bo", "mentions", "Fen", "Gus"]), "Bo, mentions and 2 others are working");
  }
  {
    const { defaultMachine, newSpaceArgs } = await import("../mods/office/spaces-machine.js");
    const two = [{ name: null, ready: true }, { name: "studio", ready: true }, { name: "lab", ready: false }];
    assert.equal(defaultMachine(two, "studio"), "studio", "starts on the shown space's machine");
    assert.equal(defaultMachine(two, null), null, "this computer when the shown space is here");
    assert.equal(defaultMachine(two, undefined), null);
    assert.equal(defaultMachine(two, "lab"), null, "a machine that cannot take a space falls back to this computer");
    assert.equal(defaultMachine(two, "gone"), null, "an unknown machine falls back to this computer");
    assert.equal(defaultMachine(null, "studio"), null);
    assert.deepEqual(newSpaceArgs({ name: "  api  ", machine: null, folder: "/Users/you/work" }), { machine: "", name: "api", folder: "/Users/you/work" }, "this computer: empty machine, the folder is sent");
    assert.deepEqual(newSpaceArgs({ name: "", machine: "studio", folder: "/Users/you/work" }), { machine: "studio" }, "a remote space never gets this computer's folder");
    assert.deepEqual(newSpaceArgs({ name: "x", machine: "studio" }), { machine: "studio", name: "x" });
    assert.deepEqual(newSpaceArgs({ name: undefined, machine: undefined, folder: null }), { machine: "" });
  }
  {
    const R = await import("../mods/office/roomsize.js");
    const { layoutFloor } = await import("../mods/office/place.js");
    // rowWidths: nothing stored is the default split; stored shares fill the row; the minimum holds.
    assert.deepEqual(R.rowWidths(1000, [600, 400], [null, null], 224), [600, 400], "nothing stored: the default split");
    assert.deepEqual(R.rowWidths(1000, [600, 400], [0.25, 0.75], 224), [250, 750], "stored shares fill the row");
    assert.equal(R.rowWidths(1001, [600, 401], [0.5, 0.5], 224).reduce((a, b) => a + b, 0), 1001, "always sums to the row");
    assert.deepEqual(R.rowWidths(1000, [500, 500], [0.05, 0.95], 224), [224, 776], "a room never goes under the minimum");
    const unk = R.rowWidths(1000, [500, 500], [0.6, null], 224);
    assert.equal(unk[0] + unk[1], 1000);
    assert.ok(unk[0] > unk[1], "the stored room is wider; the new one takes its share of what is left");
    assert.deepEqual(R.rowWidths(400, [200, 200], [0.9, 0.1], 224), [200, 200], "a row too narrow for two minimums is the default");
    // dragRoomEdge: the neighbours trade width, the minimum stops it, others are untouched.
    assert.deepEqual(R.dragRoomEdge([500, 500, 300], 0, 100, 224), [600, 400, 300]);
    assert.deepEqual(R.dragRoomEdge([500, 500, 300], 0, 900, 224), [776, 224, 300], "stops at the neighbour's minimum");
    assert.deepEqual(R.dragRoomEdge([500, 500], 0, -900, 224), [224, 776], "stops at its own minimum");
    assert.deepEqual(R.dragRoomEdge([500, 500], 1, 50, 224), [500, 500], "no edge after the last room");
    // storage
    assert.deepEqual(R.sharesOf(["a", "b"], [250, 750]), { a: 0.25, b: 0.75 });
    assert.deepEqual(R.cleanShares({ a: 0.5, b: "x", c: -1, d: 2, "": 0.3 }), { a: 0.5 }, "only fractions in (0, 1]");
    assert.deepEqual(R.cleanShares(null), {});
    assert.deepEqual(R.forgetRow({ a: 0.4, b: 0.6, c: 0.5 }, ["a", "b"]), { c: 0.5 }, "reset forgets the row only");
    assert.equal(Object.keys(R.pruneShares(Object.fromEntries(Array.from({ length: 70 }, (_, i) => ["s" + i, 0.5])), 60)).length, 60);
    assert.ok("s69" in R.pruneShares(Object.fromEntries(Array.from({ length: 70 }, (_, i) => ["s" + i, 0.5])), 60), "the newest stay");
    // layoutFloor: edges between neighbours, sizes by space id, reflow, no overlap.
    const person = (a) => ({ address: a, status: "working" });
    const groups = [
      { id: "s1", name: "one", tint: null, people: [person("a1"), person("a2"), person("a3"), person("a4")] },
      { id: "s2", name: "two", tint: null, people: [person("b1")] },
      { id: "s3", name: "three", tint: null, people: [person("c1"), person("c2")] },
    ];
    const lay = (roomShares, g = groups) => layoutFloor({ width: 1400, height: 700, groups: g, roomShares });
    const even = lay(null);
    assert.equal(even.edges.length, 1, "two rooms in a row have one edge (the third is alone in its row)");
    assert.equal(even.edges[0].row.ids.join(), "s1,s2");
    const uneven = lay({ s1: 0.3, s2: 0.7 });
    const w = (scene, id) => scene.rugs.find((r) => r.id === id).w;
    assert.ok(w(uneven, "s1") < w(even, "s1") && w(uneven, "s2") > w(even, "s2"), "dragged sizes apply by space id");
    assert.equal(w(uneven, "s1") + w(uneven, "s2") + 10, w(even, "s1") + w(even, "s2") + 10, "the row keeps its total width");
    // reordered: the same ids keep their sizes
    const swapped = lay({ s1: 0.3, s2: 0.7 }, [groups[1], groups[0], groups[2]]);
    assert.ok(Math.abs(w(swapped, "s1") - w(uneven, "s1")) <= 1, "a room keeps its size when the order changes (to the pixel the last room takes up)");
    // a closed space: the others keep their shares of the row, scaled
    const closed = lay({ s1: 0.3, s2: 0.7 }, [groups[0], groups[2]]);
    assert.equal(closed.rugs.length, 2);
    assert.ok(closed.rugs.every((r) => r.w >= 224), "no room under the minimum");
    // reflow: every desk stays inside its room, in every split
    for (const shares of [null, { s1: 0.02, s2: 0.98 }, { s1: 0.98, s2: 0.02 }, { s1: 0.5, s2: 0.5 }]) {
      const scene = lay(shares);
      for (const rug of scene.rugs) {
        assert.ok(rug.w >= 224, "minimum room width");
        for (const d of rug.desks) assert.ok(d.x >= rug.x && d.x + d.w <= rug.x + rug.w + 1, `desk ${d.address} inside ${rug.id} (${JSON.stringify(shares)})`);
      }
      const row = scene.rugs.filter((r) => r.id === "s1" || r.id === "s2").sort((a, b) => a.x - b.x);
      assert.ok(row[0].x + row[0].w <= row[1].x, "rooms do not overlap");
    }
    // per-room minimums: a bridge room with two or more desks keeps its front stations inside
    assert.deepEqual(R.rowWidths(1000, [500, 500], [0.05, 0.95], [440, 224]), [440, 560], "a room's own minimum holds");
    assert.deepEqual(R.dragRoomEdge([500, 500], 0, -900, [440, 224]), [440, 560]);
    assert.deepEqual(R.dragRoomEdge([500, 500], 0, 900, [440, 224]), [776, 224]);
    {
      const { BRIDGE_MIN_W } = await import("../mods/office/place.js");
      const four = [{ id: "s1", name: "one", tint: null, people: [person("a1"), person("a2"), person("a3"), person("a4")] }, { id: "s2", name: "two", tint: null, people: [person("b1")] }];
      const br = layoutFloor({ width: 1400, height: 700, groups: four, arrange: "bridge", roomShares: { s1: 0.05, s2: 0.95 } });
      const r1 = br.rugs.find((r) => r.id === "s1");
      assert.ok(r1.w >= BRIDGE_MIN_W, "a bridge room with four desks is at least the bridge minimum");
      for (const d of r1.desks) assert.ok(d.x >= r1.x && d.x + 164 <= r1.x + r1.w, `bridge desk ${d.address} stays in its room`);
      assert.equal(br.edges[0].row.minW[0], Math.max(BRIDGE_MIN_W, 224), "the edge carries the room's minimum");
    }
    // a narrow floor has one column, so no edges
    assert.equal(layoutFloor({ width: 760, height: 700, groups, roomShares: { s1: 0.3 } }).edges.length, 0);
  }
  console.log("threads ok");
}

// Edge drags (lounge edge, room edges): a drag always ends, wherever the
// button comes up, and one drag never leaves state behind for the next.
{
  const E = await import("../mods/office/edgedrag.js");
  const fs = await import("node:fs");
  const down = (x, clicks = 1) => ({ position: { x, y: 10 }, click_count: clicks, button: "left" });
  const held = (x) => ({ position: { x, y: 10 }, pressed_button: "left" });
  const free = (x) => ({ position: { x, y: 10 } });
  const row = { ids: ["s1", "s2"], widths: [500, 500], minW: 224 };

  // down, move, up inside
  let p = E.pressEdge({ kind: "room", row, i: 0 }, down(100));
  assert.equal(p.reset, false);
  assert.deepEqual([p.state.kind, p.state.x, p.state.moved], ["room", 100, false]);
  let m = E.moveEdge(p.state, held(140));
  assert.deepEqual([m.dx, m.ended, m.state.moved], [40, false, true], "a held move drags");
  let r = E.releaseEdge(m.state);
  assert.deepEqual([r.state, r.ended, r.moved, r.kind], [null, true, true, "room"], "the release ends it");
  assert.deepEqual(E.releaseEdge(r.state), { state: null, ended: false, moved: false, kind: null }, "a second release is harmless");

  // up outside the floor: no release event reached us, the next move has no button
  p = E.pressEdge({ kind: "lounge", w: 300 }, down(50));
  m = E.moveEdge(p.state, held(80));
  assert.equal(m.dx, 30);
  const lost = E.moveEdge(m.state, free(200));
  assert.deepEqual([lost.state, lost.ended, lost.dx, lost.moved], [null, true, null, true], "a move with the button up ends the drag");
  assert.deepEqual(E.moveEdge(lost.state, held(260)), { state: null, dx: null, ended: false }, "and nothing follows the pointer after");

  // up outside the floor, the window saw the release (on_window_mouse_up)
  p = E.pressEdge({ kind: "lounge", w: 300 }, down(50));
  assert.equal(E.releaseEdge(E.moveEdge(p.state, held(400)).state).ended, true);

  // down again after any of those starts fresh, from the new press
  p = E.pressEdge({ kind: "room", row, i: 0 }, down(700));
  assert.deepEqual([p.state.x, p.state.moved], [700, false], "a new press starts from its own position");
  assert.equal(E.moveEdge(p.state, held(690)).dx, -10);

  // a press and release with no move is not a drag
  p = E.pressEdge({ kind: "room", row, i: 0 }, down(10));
  assert.deepEqual([E.moveEdge(p.state, held(10)).state.moved, E.releaseEdge(p.state).moved], [false, false]);

  // double-click a room edge: reset, no drag; the lounge edge has no reset
  assert.deepEqual(E.pressEdge({ kind: "room", row, i: 0 }, down(10, 2)), { state: null, reset: true });
  assert.equal(E.pressEdge({ kind: "lounge", w: 300 }, down(10, 2)).reset, false);
  assert.deepEqual(E.pressEdge(null, down(1)), { state: null, reset: false });

  // a resize between drags (the block changed, Herdr's divider moved) is not
  // an edge drag: with no press there is no state, and moves do nothing
  assert.deepEqual(E.moveEdge(null, held(500)), { state: null, dx: null, ended: false });
  assert.equal(E.releaseEdge(null).ended, false);

  // the floor's click after an edge press, in either order with the release
  assert.equal(E.swallowsEdgeClick(true, null, 1000), true, "click before the window release");
  assert.equal(E.swallowsEdgeClick(false, 900, 1000), true, "click just after the window release");
  assert.equal(E.swallowsEdgeClick(false, 100, 5000), false, "a release long ago does not eat a later click");
  assert.equal(E.swallowsEdgeClick(false, null, 1000), false);

  // The floor wiring: edge grips must not stop the press (Herdr's layout sees
  // it as it sees any press on a desk), and the drag ends from the window.
  const draw = fs.readFileSync(new URL("../mods/office/draw.js", import.meta.url), "utf8");
  for (const marker of ['id("lounge-grip")', "id(`room-grip-"]) {
    const at = draw.indexOf(marker);
    assert.ok(at > 0, `${marker} is drawn`);
    // The grip's own builder chain, up to its line child.
    const grip = draw.slice(at, draw.indexOf(".child(div().w(2)", at));
    assert.ok(grip.includes("on_mouse_down") && !grip.includes("stop_propagation"), `${marker}: the press is handled and not stopped`);
  }
  assert.ok(/on_window_mouse_up\("left", \(_e, cx\) => view\.endLoungeDrag\(cx\)\)/.test(draw), "a release anywhere ends an edge drag");
  assert.ok(/on_window_mouse_move\(\(e, cx\) => view\.moveLoungeDrag\(e, cx\)\)/.test(draw), "an edge drag follows moves anywhere in the window");
  console.log("edge drags ok");
}

{
  const { demoStep, parseStepCommand, DEMO_STEP_COUNT } = await import("../mods/office/demo-steps.js");
  assert.equal(demoStep(-1), null);
  assert.equal(demoStep(DEMO_STEP_COUNT), null);
  assert.equal(demoStep("1"), null, "only whole numbers are steps");
  const s0 = demoStep(0);
  assert.deepEqual([s0.hidden, s0.card, s0.dock, s0.theme], [["d6"], null, "demo-docs-limits", "cyberpunk"]);
  assert.equal(s0.status.d4, "idle");
  assert.equal(demoStep(1).status.d4, "working", "Bo starts working");
  assert.equal(demoStep(1).theme, "cyberpunk", "a step keeps what earlier steps set");
  assert.deepEqual([demoStep(2).theme, demoStep(2).hidden], ["dark", ["d6"]], "the look changes before the helper is hired");
  assert.deepEqual([demoStep(3).hidden, demoStep(3).theme, demoStep(3).status.d6], [[], "dark", "working"], "the helper joins at a desk while Dark shows");
  assert.equal(demoStep(4).status.d3, "blocked");
  assert.equal(demoStep(4).theme, "night");
  assert.equal(demoStep(5).card, "d3");
  assert.equal(demoStep(6).theme, "starship");
  assert.deepEqual([demoStep(7).status.d3, demoStep(7).status.d4, demoStep(7).card, demoStep(7).theme], ["working", "idle", null, "starship"]);
  assert.equal(demoStep(8).theme, "starship");
  assert.equal(demoStep(8).dock, "demo-docs-limits");
  assert.equal(parseStepCommand("demo-step-3"), 3);
  assert.equal(parseStepCommand("demo-step-off"), null);
  assert.equal(parseStepCommand("demo-step-x"), undefined);
  assert.equal(parseStepCommand("theme-dark"), undefined);
  console.log("demo steps ok");
}

// Threads window resize from any side: the opposite sides stay put, the size
// is clamped, and only left/top handles move the top-left.
{
  const { sizedFrom, THREADS_MIN, THREADS_MAX } = await import("../mods/office/winsize.js");
  const s = (dir) => ({ dir, w: 1000, h: 620, ox: 100, oy: 50 });
  assert.deepEqual(sizedFrom(s("br"), 40, 30), { w: 1040, h: 650, x: 100, y: 50 });
  assert.deepEqual(sizedFrom(s("r"), 40, 30), { w: 1040, h: 620, x: 100, y: 50 });
  assert.deepEqual(sizedFrom(s("b"), 40, 30), { w: 1000, h: 650, x: 100, y: 50 });
  assert.deepEqual(sizedFrom(s("l"), -40, 30), { w: 1040, h: 620, x: 60, y: 50 });
  assert.deepEqual(sizedFrom(s("t"), 40, -30), { w: 1000, h: 650, x: 100, y: 20 });
  assert.deepEqual(sizedFrom(s("tl"), 40, 30), { w: 960, h: 590, x: 140, y: 80 });
  assert.deepEqual(sizedFrom(s("tr"), 40, 30), { w: 1040, h: 590, x: 100, y: 80 });
  assert.deepEqual(sizedFrom(s("bl"), 40, 30), { w: 960, h: 650, x: 140, y: 50 });
  // Clamped at the minimum: the right edge still stays where it was.
  const small = sizedFrom(s("l"), 900, 0);
  assert.equal(small.w, THREADS_MIN.w);
  assert.equal(small.x + small.w, 100 + 1000);
  const big = sizedFrom(s("t"), 0, -5000);
  assert.equal(big.h, THREADS_MAX.h);
  assert.equal(big.y + big.h, 50 + 620);
  // The Agent Graph window resizes the same way, within its own limits.
  const { clampGraph, GRAPH_MIN, GRAPH_MAX, GRAPH_DEFAULT } = await import("../mods/office/winsize.js");
  assert.deepEqual(clampGraph(undefined, undefined), GRAPH_DEFAULT);
  const gs = (dir) => ({ dir, w: 1200, h: 760, ox: 100, oy: 50 });
  assert.deepEqual(sizedFrom(gs("br"), 40, 30, clampGraph), { w: 1240, h: 790, x: 100, y: 50 });
  const gsmall = sizedFrom(gs("tl"), 2000, 2000, clampGraph);
  assert.deepEqual([gsmall.w, gsmall.h, gsmall.x + gsmall.w, gsmall.y + gsmall.h], [GRAPH_MIN.w, GRAPH_MIN.h, 1300, 810]);
  assert.equal(sizedFrom(gs("r"), 5000, 0, clampGraph).w, GRAPH_MAX.w);
  assert.equal(sizedFrom(gs("r"), 1000, 0).w, THREADS_MAX.w, "without a clamp it is the Threads limits");
}

// The couch spreads its sitters over its width: a wider lounge gives each
// name more room, and names never reach the neighbour's.
{
  const loungers = (n) => [{ id: "s", name: "s", tint: null, people: Array.from({ length: n }, (_, i) => ({ address: `p${i}`, status: "idle" })) }];
  const couchOf = (loungeW, n) => {
    const sc = layoutFloor({ width: 1600, height: 700, groups: loungers(n), loungeW });
    return Object.values(sc.spots).filter((sp) => sp.seat === "couch").sort((a, b) => a.x - b.x);
  };
  for (const [w, n] of [[230, 3], [400, 3], [640, 3], [640, 8], [150, 2]]) {
    const seats = couchOf(w, n);
    assert.ok(seats.length >= 1, `w=${w} n=${n}`);
    for (let i = 1; i < seats.length; i += 1) {
      const gap = seats[i].x - seats[i - 1].x;
      assert.ok(gap >= 76, `w=${w} n=${n} gap ${gap}`);
      assert.ok(seats[i].nameW <= gap - 4 && seats[i - 1].nameW <= gap - 4, `w=${w} n=${n} names fit ${gap}`);
    }
    for (const sp of seats) assert.ok(sp.nameW >= 48 && sp.nameW <= 104);
  }
  assert.ok(couchOf(400, 3)[0].nameW > couchOf(230, 3)[0].nameW, "a wider lounge gives names more room");
  assert.equal(couchOf(640, 3)[0].nameW, 104, "wide enough: the full 16 characters");

  // Sticky seats: when someone leaves, everyone else keeps their seat
  // (couch stays couch, coffee stays coffee), at every width.
  for (const w of [150, 230, 400, 640]) {
    for (const n of [2, 4, 6, 8]) {
      const seats = new Map();
      const before = layoutFloor({ width: 1600, height: 700, groups: loungers(n), loungeW: w, loungeSeats: seats });
      const kept = new Map(seats);
      const people = loungers(n)[0].people.slice(1);
      const after = layoutFloor({ width: 1600, height: 700, groups: [{ id: "s", name: "s", tint: null, people }], loungeW: w, loungeSeats: seats });
      for (const p of people) {
        assert.equal(seats.get(p.address), kept.get(p.address), `w=${w} n=${n} ${p.address} seat`);
        assert.equal(after.spots[p.address].seat, before.spots[p.address].seat, `w=${w} n=${n} ${p.address} stays ${before.spots[p.address].seat}`);
      }
    }
  }

  // Standing with nobody beside them, a name gets the full width.
  const alone = layoutFloor({ width: 1600, height: 700, groups: loungers(1), loungeW: 230 });
  assert.equal(alone.spots.p0.nameW, 104);
  // Names never reach a neighbour's at the same height, anywhere in the lounge.
  for (const w of [150, 230, 640]) {
    for (const n of [3, 8, 12]) {
      const sc = layoutFloor({ width: 1600, height: 700, groups: loungers(n), loungeW: w });
      const all = Object.values(sc.spots);
      for (const a of all) for (const b of all) {
        if (a === b || Math.abs((a.bottom ?? a.y) - (b.bottom ?? b.y)) >= 18) continue;
        assert.ok(Math.abs(a.x - b.x) >= Math.min(a.nameW, b.nameW) + 4 || a.nameW === 48, `w=${w} n=${n} names touch`);
      }
    }
  }
}

// Hire's install help: a checked page per known agent, else a web search; only https.
{
  const { installHelp, runLine } = await import("../mods/office/installs.js");
  assert.deepEqual(installHelp({ key: "codex", name: "Codex" }), { url: "https://github.com/openai/codex", page: true });
  const odd = installHelp({ key: "pig", name: "PiG" });
  assert.equal(odd.page, false);
  assert.ok(odd.url.startsWith("https://duckduckgo.com/?q=PiG%20"), odd.url);
  assert.equal(installHelp({ key: "toString", name: "x" }).page, false, "no prototype keys");
  assert.equal(runLine({ run: ["codex", "--no-daemon"] }), "codex --no-daemon");
  assert.equal(runLine({}), "");
  assert.equal(runLine({ run: ["agent", "--prompt", "be brief", "it's"] }), "agent --prompt 'be brief' 'it'\\''s'");
  const { agentId } = await import("../mods/office/installs.js");
  assert.equal(agentId({ key: "codex", name: "Codex" }), "codex");
  assert.equal(agentId({ name: "Mystery" }), "Mystery", "no key: the name");
}

// Labels: several per agent, saved as office.labels, and the filter's #words.
{
  const L = await import("../mods/office/labels.js");
  const { matches } = await import("../mods/office/filter.js");
  // Only letters, numbers, - and _; commas split several; a leading # is fine.
  assert.deepEqual(L.parseLabels("auth, #UI_2 ,side-project"), { labels: ["auth", "UI_2", "side-project"], bad: [] });
  assert.deepEqual(L.parseLabels("side project, ok, a.b, naïve"), { labels: ["ok"], bad: ["side project", "a.b", "naïve"] });
  assert.deepEqual(L.parseLabels(" , "), { labels: [], bad: [] });
  assert.ok(!L.validLabel("x".repeat(L.LABEL_CHARS + 1)));
  assert.deepEqual(L.addLabels(["auth"], ["ui", "Auth", "bad label"]), ["auth", "ui"]);
  assert.equal(L.addLabels([], Array.from({ length: 12 }, (_, i) => `l${i}`)).length, L.LABEL_MAX);
  // Stored labels are read leniently: older ones with spaces show as one word.
  assert.deepEqual(L.readLabels({ "office.labels": "auth, UI ,auth,,#infra,side project,a.b" }), ["auth", "UI", "infra", "side-project", "ab"]);
  assert.deepEqual(L.readLabels(null), []);
  assert.deepEqual(L.removeLabel(["auth", "UI"], "ui"), ["auth"]);
  assert.equal(L.labelArg(["a", "b"]), "office.labels=a,b");
  assert.equal(L.labelArg([]), "office.labels=");
  assert.equal(L.toggleLabelTerm("bo", "code-review"), "bo #code-review");
  assert.equal(L.toggleLabelTerm("bo #code-review", "Code-Review"), "bo");
  assert.deepEqual(L.labelTerms("#auth bo #ui #"), ["auth", "ui"]);
  const ada = { name: "Ada", status: "working", labels: ["auth", "code-review"] };
  const bo = { name: "Bo", status: "idle", labels: ["ui"] };
  assert.ok(matches(ada, "#auth", ""));
  assert.ok(!matches(bo, "#auth", ""));
  assert.ok(matches(ada, "#auth #code-review", ""));
  assert.ok(!matches(ada, "#auth #ui", ""));
  assert.ok(matches(ada, "#auth ada", ""));
  assert.ok(!matches(ada, "#auth bo", ""));
  assert.ok(matches(bo, "ui", ""), "plain words match labels too");
  assert.ok(matches({ name: "Cy" }, "", ""));
  assert.ok(matches(ada, "#", "") && matches(bo, "# ", ""), "a bare # (half typed) hides nobody");

  // Desk chips stay within three lines; the rest is a +N chip.
  const { deskLabelFit } = L;
  assert.deepEqual(deskLabelFit([]), { shown: 0, more: 0, rows: 0 });
  assert.deepEqual(deskLabelFit(["auth", "ui"]), { shown: 2, more: 0, rows: 1 });
  const long = Array.from({ length: 8 }, (_, i) => `a-very-long-label-${i}`);
  const fit = deskLabelFit(long);
  assert.ok(fit.rows <= 3 && fit.shown + fit.more === 8 && fit.more > 0, JSON.stringify(fit));
  const short = ["a", "b", "c", "d", "e", "f", "g", "h"];
  assert.equal(deskLabelFit(short).more, 0, "eight short labels all fit");
  for (let n = 0; n <= 8; n += 1) {
    const f = deskLabelFit(Array.from({ length: n }, (_, i) => `label${i}`));
    assert.ok(f.rows <= 3 && f.shown + f.more === n, `n=${n} ${JSON.stringify(f)}`);
  }
}

// Pan and zoom for the Agent Graph (panzoom.js).
{
  const P = await import("../mods/office/panzoom.js");
  const size = { w: 2000, h: 1000 };
  const box = { w: 800, h: 500 };
  assert.equal(P.clampZoom(5), P.ZOOM_MAX);
  assert.equal(P.clampZoom(0.01), P.ZOOM_MIN);
  assert.equal(P.clampZoom(NaN), 1);
  // Views kept for the old top-down layout (no version) read as empty, so the first open fits; a save writes version 2.
  const oldViews = { embedded: { z: 1, x: 400, y: 300 }, window: { z: 0.5, x: 10, y: 20 } };
  assert.deepEqual(P.keptViews(oldViews), {});
  assert.deepEqual(P.keptViews({ v: 1, embedded: { z: 1, x: 1, y: 1 } }), {});
  assert.deepEqual(P.keptViews(null), {});
  assert.equal(P.cleanView(P.keptViews(oldViews).embedded), null, "so nothing is restored");
  const saved = P.withKeptView(oldViews, "embedded", { z: 0.7, x: 5, y: 6 });
  assert.deepEqual(saved, { v: P.VIEWS_VERSION, embedded: { z: 0.7, x: 5, y: 6 } }, "the old window's place is dropped, not carried over");
  assert.deepEqual(P.keptViews(P.withKeptView(saved, "window", { z: 1, x: 0, y: 0 })), { v: P.VIEWS_VERSION, embedded: { z: 0.7, x: 5, y: 6 }, window: { z: 1, x: 0, y: 0 } });
  // Zoom toward a point keeps the layout point under it.
  const v0 = { z: 1, x: 300, y: 100 };
  const at = { x: 200, y: 150 };
  const under = (v) => [(at.x + v.x) / v.z, (at.y + v.y) / v.z];
  const v1 = P.zoomAt(v0, 1.5, at, size, box);
  assert.equal(v1.z, 1.5);
  assert.deepEqual(under(v1).map((n) => Math.round(n)), under(v0).map((n) => Math.round(n)), "the point under the pointer stays put");
  const v2 = P.zoomAt(v1, 0.5, at, size, box);
  assert.deepEqual(under(v2).map((n) => Math.round(n)), under(v0).map((n) => Math.round(n)));
  // Without a point: the middle of the viewport.
  const mid = P.zoomAt(v0, 2, null, size, box);
  assert.equal(Math.round((400 + mid.x) / 2), 700);
  // Pan stays inside the forest: at least KEEP px of it in view on each side.
  assert.deepEqual(P.clampPan({ z: 1, x: -5000, y: -5000 }, size, box), { z: 1, x: -(800 - P.KEEP), y: -(500 - P.KEEP) });
  assert.deepEqual(P.clampPan({ z: 1, x: 9000, y: 9000 }, size, box), { z: 1, x: 2000 - P.KEEP, y: 1000 - P.KEEP });
  assert.deepEqual(P.clampPan({ z: 1, x: 10, y: 20 }, size, box), { z: 1, x: 10, y: 20 });
  // A tiny forest can still be moved around but never lost.
  const tiny = P.clampPan({ z: 1, x: 5000, y: 0 }, { w: 30, h: 30 }, box);
  assert.equal(tiny.x, 0, "all of a small forest stays in view");
  // Wheel: content follows the fingers; Cmd/Ctrl wheel zooms toward the pointer.
  assert.deepEqual(P.panBy(v0, 40, -20, size, box), { z: 1, x: 260, y: 120 });
  assert.ok(P.wheelZoom(v0, -100, at, size, box).z > 1, "wheel up zooms in");
  assert.ok(P.wheelZoom(v0, 100, at, size, box).z < 1);
  assert.ok(P.pinchZoom(v0, 0.1, at, size, box).z > 1.09);
  // Steps for - and +.
  assert.equal(P.stepZoom(1, 1), 1.1);
  assert.equal(P.stepZoom(1, -1), 0.9);
  assert.equal(P.stepZoom(2, 1), 2);
  assert.equal(P.stepZoom(0.25, -1), 0.25);
  assert.equal(P.stepZoom(0.8, 1), 0.9);
  // Fit: the whole forest, never above 100%, centred across, from the top.
  const fit = P.fitView(size, box);
  assert.ok(fit.z <= 1 && size.w * fit.z <= box.w && size.h * fit.z <= box.h, JSON.stringify(fit));
  assert.equal(fit.y, -P.FIT_PAD);
  assert.ok(Math.abs(-fit.x * 2 + size.w * fit.z - box.w) < 1, "centred across");
  const small = P.fitView({ w: 300, h: 200 }, box);
  assert.equal(small.z, 1, "a small forest is not blown up");
  assert.equal(P.fitView({ w: 100000, h: 100000 }, box).z, P.ZOOM_MIN);
  // A background drag: moves follow the pointer in view units; a move with the
  // button up ends it.
  const press = P.pressPan(v0, { position: { x: 100, y: 100 } });
  const m1 = P.movePan(press, { position: { x: 160, y: 70 }, pressed_button: "left" }, 2, size, box);
  assert.deepEqual([m1.view.x, m1.view.y], [270, 115]);
  assert.ok(m1.drag.moved);
  const m2 = P.movePan(m1.drag, { position: { x: 170, y: 70 } }, 2, size, box);
  assert.ok(m2.ended && m2.drag === null);
  assert.deepEqual(P.movePan(null, {}, 1, size, box), { drag: null, view: null, ended: false });
  // A new agent (a bigger forest) does not move the view.
  const kept = P.clampPan(v0, { w: 2400, h: 1300 }, box);
  assert.deepEqual(kept, { z: 1, x: 300, y: 100 });
  // The kept view, made safe.
  assert.equal(P.cleanView({ z: 1, x: NaN, y: 0 }), null);
  assert.deepEqual(P.cleanView({ z: 9, x: 1, y: 2 }), { z: P.ZOOM_MAX, x: 1, y: 2 });
}

// Workspace settings: where new hires start (startpath.js).
{
  const S = await import("../mods/office/startpath.js");
  const H = "/Users/you";
  // parseStartPath
  assert.deepEqual(S.parseStartPath("", H), { empty: true });
  assert.deepEqual(S.parseStartPath("   ", H), { empty: true });
  assert.deepEqual(S.parseStartPath(null, H), { empty: true });
  assert.deepEqual(S.parseStartPath("~", H), { path: "/Users/you" });
  assert.deepEqual(S.parseStartPath("~/code/app", H), { path: "/Users/you/code/app" });
  assert.deepEqual(S.parseStartPath("  ~/code/app/  ", H), { path: "/Users/you/code/app" }, "trimmed, trailing slash dropped");
  assert.deepEqual(S.parseStartPath("~/", "/Users/you/"), { path: "/Users/you" });
  assert.deepEqual(S.parseStartPath("'/srv/api'", H), { path: "/srv/api" }, "quotes from a paste are dropped");
  assert.deepEqual(S.parseStartPath("/srv//api/./x/../y", H), { path: "/srv/api/y" });
  assert.deepEqual(S.parseStartPath("/../../etc", H), { path: "/etc" });
  assert.deepEqual(S.parseStartPath("/", H), { path: "/" });
  assert.ok(S.parseStartPath("code/app", H).error, "a relative path is an error");
  assert.ok(S.parseStartPath("~other/code", H).error, "~user is not expanded");
  assert.ok(S.parseStartPath("~/code", null).error, "no home known: ~ cannot expand");
  assert.deepEqual(S.parseStartPath("~/code", "/home/remote"), { path: "/home/remote/code" }, "~ uses the home of the machine it is for");
  // stored settings
  assert.deepEqual(S.cleanStartPaths(undefined), { default: null, spaces: {} });
  assert.deepEqual(S.cleanStartPaths({ default: "rel", spaces: { a: "/ok", b: "nope", c: 3 } }), { default: null, spaces: { a: "/ok" } }, "only absolute paths are kept");
  assert.deepEqual(S.cleanStartPaths({ spaces: ["/x"] }), { default: null, spaces: {} });
  let st = S.withStartPath(null, "default", "/work");
  st = S.withStartPath(st, "sp1", "/work/api");
  assert.deepEqual(S.storedStartPaths(st), { default: "/work", spaces: { sp1: "/work/api" } });
  assert.deepEqual(S.storedStartPaths(S.withStartPath(st, "sp1", null)), { default: "/work" }, "clearing a space drops it");
  assert.deepEqual(S.storedStartPaths(S.withStartPath(S.withStartPath(st, "sp1", ""), "default", null)), {});
  assert.deepEqual(S.pruneStartPaths(st, ["sp2"]), { default: "/work", spaces: {} }, "gone spaces are forgotten");
  assert.deepEqual(S.pruneStartPaths(st, ["sp1"]), { default: "/work", spaces: { sp1: "/work/api" } });
  const withRemote = S.withStartPath(st, "studio/sp9", "/srv/x");
  assert.deepEqual(S.pruneStartPaths(withRemote, ["sp1"], new Set()).spaces, { sp1: "/work/api", "studio/sp9": "/srv/x" }, "a machine that is not ready keeps its spaces' entries");
  assert.deepEqual(S.pruneStartPaths(withRemote, ["sp1"], new Set(["studio"])).spaces, { sp1: "/work/api" }, "a ready machine's gone space is dropped");
  assert.equal(S.spaceMachine("studio/sp9"), "studio");
  assert.equal(S.spaceMachine("sp1"), null);
  // newSpaceId: the space New space made, on its machine
  assert.equal(S.newSpaceId(["a"], [{ id: "a", machine: null }, { id: "b", machine: null }], null), "b");
  assert.equal(S.newSpaceId(["a"], [{ id: "a" }, { id: "studio/c", machine: "studio" }], null), null, "not on this computer");
  assert.equal(S.newSpaceId(["a"], [{ id: "a" }, { id: "studio/c", machine: "studio" }], "studio"), "studio/c");
  // missingNote: Desktop, Documents and Downloads may be macOS keeping Herdr out
  assert.equal(S.missingNote("/srv/x", H), "No such folder: /srv/x");
  assert.ok(/Full Disk Access/.test(S.missingNote("/Users/you/Desktop/app", H)));
  assert.ok(S.missingNote("/Users/you/Desktop/app", H).startsWith("No such folder: ~/Desktop/app."), "shown with ~");
  assert.ok(/Full Disk Access/.test(S.missingNote("/Users/you/Downloads", H)));
  assert.ok(!/Full Disk Access/.test(S.missingNote("/Users/you/Desktopx", H)));
  assert.equal(S.missingNote("/home/me/Desktop/a", "/home/me", "studio"), "No such folder on studio: ~/Desktop/a", "another machine: no macOS hint");
  // hireStart: space > default (this computer only) > the space's folder
  const local = { id: "sp1", folder: "/home/you/proj", machine: null };
  const other = { id: "sp2", folder: "/home/you/other", machine: null };
  const remote = { id: "sp3", folder: "/srv/app", machine: "studio" };
  const remoteHome = { id: "sp4", folder: "", machine: "studio" };
  assert.deepEqual(S.hireStart(local, null), { folder: "/home/you/proj", from: null }, "nothing set: the space's folder, as before");
  assert.deepEqual(S.hireStart({ id: "x", folder: "" }, {}), { folder: null, from: null });
  assert.deepEqual(S.hireStart(local, st), { folder: "/work/api", from: "space" }, "the space's own start path wins");
  assert.deepEqual(S.hireStart(other, st), { folder: "/work", from: "default" }, "else the default");
  assert.deepEqual(S.hireStart(remote, st), { folder: "/srv/app", from: null }, "the default is this computer's: a remote space keeps its own folder");
  assert.deepEqual(S.hireStart(remote, { spaces: { sp3: "/srv/work" } }), { folder: "/srv/work", from: "space" }, "a remote space can have its own start path");
  assert.deepEqual(S.hireStart(remoteHome, st), { folder: null, from: null }, "remote with no folder: no folder sent, its machine's home");
  assert.deepEqual(S.hireStart(null, st), { folder: null, from: null }, "no space known: its machine is unknown, so not the default");
  // withStartFolder
  assert.deepEqual(S.withStartFolder({ focus: true, space: "sp1", folder: "/home/you/proj" }, local, st), { focus: true, space: "sp1", folder: "/work/api" });
  assert.deepEqual(S.withStartFolder({ focus: true, folder: "/home/you/other" }, other, null), { focus: true, folder: "/home/you/other" }, "unset: unchanged");
  assert.deepEqual(S.withStartFolder({ focus: true }, remoteHome, st), { focus: true });
  assert.deepEqual(S.withStartFolder({ focus: true, folder: "/stale" }, { id: "z", folder: "" }, null), { focus: true }, "no folder known: none sent");
  // display
  assert.equal(S.tildePath("/Users/you/code", H), "~/code");
  assert.equal(S.tildePath("/Users/you", H), "~");
  assert.equal(S.tildePath("/Users/youx", H), "/Users/youx");
  assert.equal(S.tildePath("/srv", null), "/srv");
}

// #62: spaces that touch a hyphen are drawn as no-break spaces, so Geist Mono's
// ligature cannot swallow them; nothing else changes.
{
  const NB = "\u00a0";
  const DD = "-\u200c-";
  assert.equal(keepDashSpaces("Shell npm test -- --run login.spec.ts"), `Shell npm test${NB}${DD}${NB}${DD}run login.spec.ts`);
  assert.equal(keepDashSpaces("git log --oneline -- src"), `git log${NB}${DD}oneline${NB}${DD}${NB}src`);
  assert.equal(keepDashSpaces("git pull --ff-only"), `git pull${NB}${DD}ff-only`, "the -- ligature is broken too");
  assert.equal(keepDashSpaces("a---b"), "a-\u200c-\u200c-b");
  assert.equal(keepDashSpaces("npm test"), "npm test");
  assert.equal(keepDashSpaces("a - b"), `a${NB}-${NB}b`);
  assert.equal(keepDashSpaces(""), "");
  assert.equal(keepDashSpaces(null), "");
}

// The mod shell has no setTimeout or setInterval: a call would throw where it
// runs (cx.timer.after / every instead). Comments may name them.
{
  const fs = await import("node:fs");
  const dir = new URL("../mods/office/", import.meta.url);
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const code = fs.readFileSync(new URL(file, dir), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    assert.ok(!/\bset(Timeout|Interval)\s*\(/.test(code), `${file} uses setTimeout/setInterval`);
  }
}

// Schedules (schedule.js): presets, cron, next runs, DST, words, the doc and
// the delivery state machine. Local time is set per block with TZ and put back.
{
  const S = await import("../mods/office/schedule.js");
  const oldTZ = process.env.TZ;
  const inTZ = (tz, fn) => { process.env.TZ = tz; try { fn(); } finally { if (oldTZ === undefined) delete process.env.TZ; else process.env.TZ = oldTZ; } };
  const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
  const show = (t) => { const x = new Date(t); return `${x.getFullYear()}-${x.getMonth() + 1}-${x.getDate()} ${x.getHours()}:${String(x.getMinutes()).padStart(2, "0")}`; };

  // Cron parsing and validation.
  assert.equal(S.parseCron("0 9 * * 1-5").ok, true);
  assert.equal(S.parseCron("*/15 * * * *").cron.minute.join(","), "0,15,30,45");
  assert.equal(S.parseCron("5-20/5 * * * *").cron.minute.join(","), "5,10,15,20");
  assert.equal(S.parseCron("0 0 * * 7").cron.dow.has(0), true);
  assert.equal(S.parseCron("0 0 * * sun").cron.dow.has(0), true);
  assert.equal(S.parseCron("0 0 1 jan *").cron.month.has(1), true);
  assert.equal(S.parseCron("0 0 1,15 * *").cron.dom.size, 2);
  assert.equal(S.parseCron("10/20 * * * *").cron.minute.join(","), "10,30,50");
  for (const bad of ["", "* * * *", "* * * * * *", "60 * * * *", "* 24 * * *", "* * 0 * *", "* * 32 * *", "* * * 13 *", "* * * * 8", "a * * * *", "*/0 * * * *", "5-1 * * * *", "1-2-3 * * * *", "* * * * mon-", ", * * * *"]) {
    assert.equal(S.parseCron(bad).ok, false, `cron should be refused: "${bad}"`);
    assert.equal(typeof S.parseCron(bad).error, "string");
  }
  assert.equal(S.specFromForm({ kind: "cron", cron: "0 0 30 2 *" }).error, "That line never runs");
  assert.equal(S.specFromForm({ kind: "cron", cron: "0 9 * * 1-5" }).spec.cron, "0 9 * * 1-5");

  inTZ("UTC", () => {
    const from = at(2025, 1, 1, 12, 0); // a Wednesday
    // Vixie rule: both day fields restricted means either.
    const either = S.nextRuns({ kind: "cron", cron: "0 0 13 * 5" }, from, 3).map(show);
    assert.deepEqual(either, ["2025-1-3 0:00", "2025-1-10 0:00", "2025-1-13 0:00"]);
    // 29 February, years ahead.
    assert.equal(show(S.nextRun({ kind: "cron", cron: "0 0 29 2 *" }, from)), "2028-2-29 0:00");
    // Strictly after: a run at exactly `after` is not the next one.
    assert.equal(show(S.nextRun({ kind: "daily", hour: 12, minute: 0 }, from)), "2025-1-2 12:00");
    // Month and year rollover.
    assert.equal(show(S.nextRun({ kind: "cron", cron: "30 23 31 12 *" }, from)), "2025-12-31 23:30");
    // Presets.
    assert.deepEqual(S.nextRuns({ kind: "hourly", minute: 5 }, from, 2).map(show), ["2025-1-1 12:05", "2025-1-1 13:05"]);
    assert.deepEqual(S.nextRuns({ kind: "weekdays", hour: 9, minute: 0 }, at(2025, 1, 3, 10, 0), 3).map(show), ["2025-1-6 9:00", "2025-1-7 9:00", "2025-1-8 9:00"]);
    assert.deepEqual(S.nextRuns({ kind: "weekly", day: 0, hour: 18, minute: 30 }, from, 2).map(show), ["2025-1-5 18:30", "2025-1-12 18:30"]);
    // Every N counts from its anchor, in real minutes.
    const anchor = at(2025, 1, 1, 12, 0);
    assert.equal(S.nextRun({ kind: "every", n: 15 }, anchor, anchor) - anchor, 15 * 60000);
    assert.equal(S.nextRun({ kind: "every", n: 15 }, anchor + 16 * 60000, anchor) - anchor, 30 * 60000);
    assert.equal(S.nextRun({ kind: "every", n: 15 }, anchor - 60000, anchor), anchor);
    assert.equal(S.cleanSpec({ kind: "every", n: 4 }), null);
    assert.equal(S.specFromForm({ kind: "every", every: "4" }).error, "At least every 5 minutes");
    assert.equal(S.specFromForm({ kind: "every", every: "1441" }).error.startsWith("At most"), true);
    assert.equal(S.specFromForm({ kind: "every", every: "7.5" }).error, "Minutes must be a whole number");
    assert.deepEqual(S.specFromForm({ kind: "every", every: " 5 " }).spec, { kind: "every", n: 5 });
    assert.deepEqual(S.specFromForm({ kind: "hourly", minute: ":07" }).spec, { kind: "hourly", minute: 7 });
    assert.equal(!!S.specFromForm({ kind: "hourly", minute: ":60" }).error, true);
    assert.deepEqual(S.specFromForm({ kind: "daily", time: "9" }).spec, { kind: "daily", hour: 9, minute: 0 });
    assert.deepEqual(S.specFromForm({ kind: "weekly", time: "17:30", day: 3 }).spec, { kind: "weekly", day: 3, hour: 17, minute: 30 });
    for (const t of ["24:00", "9:60", "9:5", "nine", "", "-1:00"]) assert.equal(!!S.specFromForm({ kind: "daily", time: t }).error, true, `time refused: ${t}`);
    assert.equal(!!S.specFromForm({ kind: "weekly", time: "9:00", day: 7 }).error, true);
    // Round trip through the form.
    for (const spec of [{ kind: "every", n: 30 }, { kind: "hourly", minute: 5 }, { kind: "daily", hour: 9, minute: 0 }, { kind: "weekdays", hour: 8, minute: 15 }, { kind: "weekly", day: 1, hour: 9, minute: 0 }, { kind: "cron", cron: "0 */2 * * *" }]) {
      assert.deepEqual(S.specFromForm(S.formFromSpec(spec)).spec, spec);
    }
    // Words.
    assert.equal(S.describeSpec({ kind: "every", n: 15 }), "Every 15 minutes");
    assert.equal(S.describeSpec({ kind: "hourly", minute: 5 }), "Every hour at :05");
    assert.equal(S.describeSpec({ kind: "daily", hour: 9, minute: 0 }), "Daily at 9:00");
    assert.equal(S.describeSpec({ kind: "weekdays", hour: 9, minute: 0 }), "Weekdays at 9:00");
    assert.equal(S.describeSpec({ kind: "weekly", day: 1, hour: 17, minute: 30 }), "Weekly on Monday at 17:30");
    assert.equal(S.describeSpec({ kind: "cron", cron: "0 9 1 * *" }), "Cron 0 9 1 * *");
    assert.equal(S.describeSpec({ kind: "nope" }), "Not a valid schedule");
    const now = at(2025, 1, 1, 8, 0);
    assert.equal(S.whenWords(at(2025, 1, 1, 9, 0), now), "today 9:00");
    assert.equal(S.whenWords(at(2025, 1, 2, 9, 0), now), "tomorrow 9:00");
    assert.equal(S.whenWords(at(2025, 1, 4, 9, 0), now), "Sat 9:00");
    assert.equal(S.whenWords(at(2024, 12, 31, 9, 0), now), "yesterday 9:00");
    assert.equal(S.whenWords(at(2025, 3, 12, 9, 0), now), "12 Mar 9:00");
  });

  // DST, New York: 2025-03-09 02:00 -> 03:00, 2025-11-02 02:00 -> 01:00.
  inTZ("America/New_York", () => {
    const daily = { kind: "daily", hour: 2, minute: 30 };
    const spring = S.nextRuns(daily, at(2025, 3, 8, 12, 0), 3);
    assert.deepEqual(spring.map(show), ["2025-3-9 3:00", "2025-3-10 2:30", "2025-3-11 2:30"]);
    // A skipped 02:30 runs at the first minute after the change, once.
    assert.equal(new Date(spring[0]).getTimezoneOffset(), 240);
    const nine = S.nextRuns({ kind: "weekdays", hour: 9, minute: 0 }, at(2025, 3, 7, 10, 0), 2).map(show);
    assert.deepEqual(nine, ["2025-3-10 9:00", "2025-3-11 9:00"]);
    // 01:30 happens twice in November: it runs once, at the first one (EDT).
    const fall = S.nextRuns({ kind: "daily", hour: 1, minute: 30 }, at(2025, 11, 1, 12, 0), 3);
    assert.deepEqual(fall.map(show), ["2025-11-2 1:30", "2025-11-3 1:30", "2025-11-4 1:30"]);
    assert.equal(new Date(fall[0]).getTimezoneOffset(), 240);
    assert.equal(fall[1] - fall[0], 25 * 3600000);
    // Hourly across the autumn change: one run per wall-clock hour.
    const hourly = S.nextRuns({ kind: "hourly", minute: 15 }, at(2025, 11, 2, 0, 30), 3);
    assert.deepEqual(hourly.map((t) => (t - hourly[0]) / 60000), [0, 120, 180]);
    // Every N is real minutes, across the change too.
    const a = at(2025, 3, 9, 1, 0);
    const ev = S.nextRuns({ kind: "every", n: 30 }, a, 4, a);
    assert.deepEqual(ev.map((t) => (t - a) / 60000), [30, 60, 90, 120]);
    assert.deepEqual(ev.map(show), ["2025-3-9 1:30", "2025-3-9 3:00", "2025-3-9 3:30", "2025-3-9 4:00"]);
    // */30 cron in the skipped hour: no duplicate at 03:00.
    const half = S.nextRuns({ kind: "cron", cron: "*/30 * * * *" }, at(2025, 3, 9, 1, 15), 4).map(show);
    assert.deepEqual(half, ["2025-3-9 1:30", "2025-3-9 3:00", "2025-3-9 3:30", "2025-3-9 4:00"]);
  });
  // A half-hour change (Lord Howe, 02:00 -> 02:30 in October).
  inTZ("Australia/Lord_Howe", () => {
    const r = S.nextRun({ kind: "daily", hour: 2, minute: 10 }, at(2025, 10, 4, 12, 0));
    assert.equal(show(r), "2025-10-5 2:30");
  });

  // The document, made safe on read.
  const desk = (address, over = {}) => ({ address, created: 1000, name: "Ada", machine: null, status: "idle", shell: false, ...over });
  const good = { id: "sc-abc", on: true, target: { address: "t1", created: 1000, name: "Ada", machine: null }, prompt: "standup\nplease", spec: { kind: "every", n: 5 }, anchor: 1, next: null, last: null, pending: null };
  assert.deepEqual(S.cleanSchedules(null), { v: 1, paused: false, seen: null, list: [] });
  assert.equal(S.closedSince({ v: 1, seen: 1000, list: [] }, 1000 + S.GRACE_MS - 1), false);
  assert.equal(S.closedSince({ v: 1, seen: 1000, list: [] }, 1000 + S.GRACE_MS + 1), true);
  assert.equal(S.closedSince(null, 5), true);
  assert.deepEqual(S.cleanSchedules({ v: 2, list: [good] }).list, []);
  assert.equal(S.foreignVersion({ v: 2 }), true);
  assert.equal(S.foreignVersion({ v: 1 }), false);
  const mixed = S.cleanSchedules({ v: 1, paused: "yes", list: [good, good, { ...good, id: "bad id" }, { ...good, id: "sc-b", prompt: "  " }, { ...good, id: "sc-c", spec: { kind: "every", n: 1 } }, { ...good, id: "sc-d", target: { address: "t1; rm -rf" } }, "x", { ...good, id: "sc-e", prompt: "a\u001b[31mred\u0007\r\nb" }] });
  assert.equal(mixed.paused, false);
  assert.deepEqual(mixed.list.map((s) => s.id), ["sc-abc", "sc-e"]);
  assert.equal(mixed.list[1].prompt, "ared\nb");
  assert.equal(S.cleanSchedules({ v: 1, list: Array.from({ length: 80 }, (_, i) => ({ ...good, id: `sc-${i}` })) }).list.length, S.LIST_MAX);
  assert.equal(S.cleanPrompt("x".repeat(5000)).length, S.PROMPT_MAX);

  // Targets.
  const T = good.target;
  assert.equal(S.resolveTarget(T, [desk("t1")]).desk.address, "t1");
  assert.equal(S.resolveTarget(T, [desk("t1", { name: "Renamed" })]).rebind, false);
  assert.equal(S.resolveTarget(T, [desk("t1", { created: 5, name: "Other" })]), null, "a reused address is not the same desk");
  assert.equal(S.resolveTarget(T, [desk("t9")]).desk.address, "t9", "by name on the same machine");
  assert.equal(S.resolveTarget(T, [desk("t9"), desk("t8")]), null, "two desks with the name: gone");
  assert.equal(S.resolveTarget(T, [desk("studio/t1", { machine: "studio" })]), null, "another machine is not a fallback");
  assert.equal(S.resolveTarget(T, []), null);
  assert.equal(S.resolveTarget({ address: "studio/t3", name: "Bo", machine: "studio" }, [desk("studio/t3", { name: "Bo", machine: "studio" })]).desk.address, "studio/t3");
  // Idle.
  assert.equal(S.isIdle(desk("t1")), true);
  assert.equal(S.isIdle(desk("t1", { status: "done" })), true);
  for (const st of ["working", "blocked", "unsure", undefined]) assert.equal(S.isIdle(desk("t1", { status: st })), false);
  assert.equal(S.isIdle(desk("t1", { status: "shell", shell: true })), true);
  assert.equal(S.isIdle(desk("t1", { status: "shell", shell: false })), false);

  // The state machine.
  inTZ("UTC", () => {
    const t0 = at(2025, 1, 1, 12, 0);
    const doc0 = S.withSchedule(null, { ...good, spec: { kind: "every", n: 5 } }, t0);
    assert.equal(doc0.list.length, 1);
    let r = S.stepSchedules(doc0, t0 + 1000, [desk("t1")]);
    assert.equal(r.doc.list[0].next, t0 + 5 * 60000);
    assert.equal(r.sends.length, 0);
    // Due and idle: sent at once.
    r = S.stepSchedules(r.doc, t0 + 5 * 60000 + 500, [desk("t1")]);
    assert.deepEqual(r.sends, [{ id: "sc-abc", address: "t1", text: "standup\nplease" }]);
    assert.equal(r.doc.list[0].last.kind, "sent");
    assert.equal(r.doc.list[0].last.waited, 0);
    assert.equal(r.doc.list[0].next, t0 + 10 * 60000);
    // Due and busy: waits, then a newer run replaces it, then idle sends one.
    r = S.stepSchedules(r.doc, t0 + 10 * 60000, [desk("t1", { status: "working" })]);
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].pending.due, t0 + 10 * 60000);
    assert.equal(S.waitingCount(r.doc), 1);
    assert.equal(S.resultWords(r.doc.list[0], t0 + 12 * 60000).text, "waiting for idle · 2 min");
    r = S.stepSchedules(r.doc, t0 + 15 * 60000 + 100, [desk("t1", { status: "blocked" })]);
    assert.equal(r.doc.list[0].pending.due, t0 + 15 * 60000);
    assert.equal(r.doc.list[0].pending.replaced, 1);
    assert.equal(S.resultWords(r.doc.list[0], t0 + 16 * 60000).text, "waiting for idle · 1 min · 1 replaced");
    r = S.stepSchedules(r.doc, t0 + 18 * 60000, [desk("t1", { status: "done" })]);
    assert.equal(r.sends.length, 1, "only one prompt after waiting");
    assert.equal(r.doc.list[0].last.waited, 3);
    assert.equal(r.doc.list[0].last.replaced, 1);
    assert.equal(S.resultWords(r.doc.list[0], t0 + 18 * 60000).text, "sent today 12:18 · waited 3 min · 1 replaced");
    assert.equal(S.waitingCount(r.doc), 0);
    // Not changed: a tick with nothing to do reports no change.
    const quiet = S.stepSchedules(r.doc, t0 + 18 * 60000 + 2000, [desk("t1")]);
    assert.equal(quiet.changed, false);
    // Target gone at run time: nothing sent, the row says so.
    r = S.stepSchedules(r.doc, t0 + 20 * 60000, []);
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].last.kind, "gone");
    assert.equal(S.resultWords(r.doc.list[0], t0 + 20 * 60000).text, "target gone today 12:20 · nothing sent");
    // A machine whose desks are not known yet keeps the run waiting.
    const remote = S.withSchedule(null, { ...good, target: { address: "studio/t2", name: "Bo", machine: "studio" } }, t0);
    let rr = S.stepSchedules(remote, t0 + 1, [], { ready: (m) => m !== "studio" });
    rr = S.stepSchedules(rr.doc, t0 + 5 * 60000 + 10, [], { ready: (m) => m !== "studio" });
    assert.equal(rr.doc.list[0].pending.due, t0 + 5 * 60000);
    rr = S.stepSchedules(rr.doc, t0 + 6 * 60000, [desk("studio/t2", { name: "Bo", machine: "studio" })], { ready: () => true });
    assert.equal(rr.sends[0].address, "studio/t2");
    // Rebind by name keeps the new address.
    const moved = S.stepSchedules(S.runNow(doc0, "sc-abc", t0), t0 + 1, [desk("t7")]);
    assert.equal(moved.sends[0].address, "t7");
    assert.equal(moved.doc.list[0].target.address, "t7");
    // Missed while closed: no catch-up, next counted from now.
    const closed = { ...doc0, list: [{ ...doc0.list[0], next: t0 + 5 * 60000 }] };
    const back = t0 + 3 * 3600000 + 1000;
    r = S.stepSchedules(closed, back, [desk("t1")], { first: true });
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].last.kind, "missed");
    assert.equal(r.doc.list[0].last.closed, true);
    assert.ok(r.doc.list[0].next > back && r.doc.list[0].next <= back + 5 * 60000);
    assert.equal(S.resultWords(r.doc.list[0], back).text, "missed while closed · today 12:05");
    // A run waiting when the office closed is dropped on open, not sent.
    const waiting = { ...doc0, list: [{ ...doc0.list[0], next: back + 60000, pending: { due: t0, replaced: 0 } }] };
    r = S.stepSchedules(waiting, back, [desk("t1")], { first: true });
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].last.kind, "missed");
    // Late while open (asleep): missed, not sent.
    r = S.stepSchedules(closed, t0 + 5 * 60000 + S.GRACE_MS + 1000, [desk("t1")]);
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].last.closed, false);
    // Within the grace it is sent.
    r = S.stepSchedules(closed, t0 + 5 * 60000 + S.GRACE_MS - 1000, [desk("t1")], { first: true });
    assert.equal(r.sends.length, 1);
    // Off and paused: no next run, nothing sent; Run now still sends.
    let off = S.toggled(doc0, "sc-abc");
    r = S.stepSchedules({ ...off, list: [{ ...off.list[0], next: t0 }] }, t0 + 1000, [desk("t1")]);
    assert.equal(r.sends.length, 0);
    assert.equal(r.doc.list[0].next, null);
    assert.equal(S.nextWords(r.doc.list[0], t0, false), "off");
    r = S.stepSchedules(S.runNow(off, "sc-abc", t0), t0 + 1000, [desk("t1")]);
    assert.equal(r.sends.length, 1);
    const paused = S.pausedAll(doc0, true);
    r = S.stepSchedules(paused, t0 + 10 * 60000, [desk("t1")]);
    assert.equal(r.sends.length, 0);
    assert.equal(S.nextWords(r.doc.list[0], t0, true), "paused");
    r = S.stepSchedules(S.pausedAll(r.doc, false), t0 + 11 * 60000, [desk("t1")]);
    assert.equal(r.doc.list[0].next > t0 + 11 * 60000, true);
    // Failed send.
    assert.equal(S.markFailed(doc0, "sc-abc", t0).list[0].last.kind, "failed");
    // Edit counts from now; delete removes.
    const edited = S.withSchedule(r.doc, { ...r.doc.list[0], spec: { kind: "daily", hour: 9, minute: 0 } }, t0 + 1);
    assert.equal(edited.list[0].next, null);
    assert.equal(edited.list[0].spec.kind, "daily");
    assert.equal(S.withoutSchedule(edited, "sc-abc").list.length, 0);
    assert.match(S.newScheduleId(t0, 0.5), /^sc-[a-z0-9]+$/);
    // The heartbeat: written on the first step, then at most once a minute.
    const h1 = S.stepSchedules(doc0, t0 + 1000, [desk("t1")]).doc;
    assert.equal(h1.seen, t0 + 1000);
    assert.equal(S.stepSchedules(h1, t0 + 30000, [desk("t1")]).doc.seen, t0 + 1000);
    assert.equal(S.stepSchedules(h1, t0 + 62000, [desk("t1")]).doc.seen, t0 + 62000);
  });
  console.log("schedules ok");
}

// Claude hires that resume after a restart (resume.js, claude-resume): the
// argv, and the OSC 7577 report the wrapper prints, checked against an
// independent encoder of the protocol (mac = sha256 of "<body>:<token>").
{
  const R = await import("../mods/office/resume.js");
  const home = "/home/x/.config/herdr-app";
  const wrapper = `${home}/mods/office/claude-resume`;
  assert.equal(R.resumePath(home + "/"), wrapper);
  assert.deepEqual(R.withResume(["claude"], { appHome: home }), ["sh", wrapper, "claude"]);
  const mcp = ["claude", '--mcp-config={"mcpServers":{"herdr-office":{"command":"sh","args":["/h/office-say","mcp"]}}}', "--allowedTools=mcp__herdr-office"];
  assert.deepEqual(R.withResume(mcp, { appHome: home }), ["sh", wrapper, ...mcp], "MCP flags kept, after the program");
  assert.deepEqual(R.withResume(["/opt/bin/claude", "--model", "x"], { appHome: home }), ["sh", wrapper, "/opt/bin/claude", "--model", "x"]);
  assert.deepEqual(R.withResume(["kiro-cli", "chat"], { appHome: home }), ["kiro-cli", "chat"], "other agents unchanged");
  assert.deepEqual(R.withResume(["claude"], { appHome: home, remote: true }), ["claude"], "another machine: unchanged");
  assert.deepEqual(R.withResume(["claude"], { appHome: "" }), ["claude"], "no app home: unchanged");
  for (const flag of ["--resume", "-r", "-c", "--continue", "--session-id=abc", "--fork-session", "-p", "--print"]) {
    assert.deepEqual(R.withResume(["claude", flag], { appHome: home }), ["claude", flag], `${flag}: already names a session`);
  }
  assert.deepEqual(R.withResume(null, { appHome: home }), []);
  assert.equal(R.isWrapped(R.withResume(["claude"], { appHome: home })), true);
  assert.equal(R.isWrapped(["claude"]), false);

  // The wrapper itself, with a stand-in claude, on a pseudo-terminal (it
  // reports only to a terminal). `script` differs between macOS and Linux.
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { createHash } = await import("node:crypto");
  const { fileURLToPath } = await import("node:url");
  const script = fileURLToPath(new URL("../mods/office/claude-resume", import.meta.url));
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cresume-")));
  const fake = path.join(tmp, "claude");
  const out = path.join(tmp, "out");
  fs.writeFileSync(fake, `#!/bin/sh\n{ printf '%s\\n' "$$" "\${OSC7577_TOKEN:-none}"; for a in "$@"; do printf '%s\\n' "$a"; done; } > "${out}"\n`);
  fs.chmodSync(fake, 0o755);
  const cfg = path.join(tmp, "cfg");
  fs.mkdirSync(path.join(cfg, "projects", "-w"), { recursive: true });
  fs.mkdirSync(path.join(cfg, "sessions"), { recursive: true });
  const token = "abcdefghijklmnopqrstuvwxyz012345";
  const q = (w) => `'${String(w).replace(/'/g, "'\\''")}'`;
  const hasScript = spawnSync("sh", ["-c", "command -v script"]).status === 0;
  // Runs the wrapper; on a terminal when tty is true. Returns its output and what the stand-in got.
  const runWrapper = (args, { tty = true, env = {} } = {}) => {
    const line = ["sh", script, ...args].map(q).join(" ");
    const cmd = !tty ? ["sh", ["-c", line]]
      : process.platform === "darwin" ? ["script", ["-q", "/dev/null", "sh", "-c", line]]
      : ["script", ["-qec", line, "/dev/null"]];
    fs.rmSync(out, { force: true });
    const r = spawnSync(cmd[0], cmd[1], { cwd: tmp, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, OSC7577_TOKEN: token, ...env }, timeout: 10000 });
    const got = fs.existsSync(out) ? fs.readFileSync(out, "utf8").split("\n").slice(0, -1) : [];
    return { stdout: r.stdout || "", stderr: r.stderr || "", pid: Number(got[0]), childToken: got[1], args: got.slice(2) };
  };
  // An independent reading of a report: checks the mac and decodes the fields.
  const parse = (stdout) => {
    const m = /\x1b\]7577;([^\x07\x1b]*)\x1b\\/.exec(stdout);
    if (!m) return null;
    const at = m[1].lastIndexOf(":mac=");
    const body = m[1].slice(0, at);
    assert.equal(m[1].slice(at + 5), createHash("sha256").update(`${body}:${token}`).digest("hex"), "mac");
    const f = Object.fromEntries(body.split(":").map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]));
    const dec = (b) => Buffer.from(b, "base64").toString("utf8");
    return { pid: Number(f.pid), time: Number(f.time), argv: f.argv.split(",").map(dec), cwd: dec(f.cwd), keys: Object.keys(f), bytes: m[0].length };
  };
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if (!hasScript) {
    console.log("claude-resume: no `script` here, terminal reports not checked");
  } else {
    // First start: a fresh id, --session-id first, the args after it.
    const a = runWrapper(["claude", "--allowedTools=mcp__x", "two words"].map((w) => (w === "claude" ? fake : w)));
    assert.equal(a.args[0], "--session-id");
    assert.match(a.args[1], UUID);
    assert.deepEqual(a.args.slice(2), ["--allowedTools=mcp__x", "two words"]);
    assert.equal(a.childToken, "none", "the token is not passed on");
    const ra = parse(a.stdout);
    assert.ok(ra, "a report on a terminal");
    assert.deepEqual(ra.keys, ["pid", "time", "argv", "cwd"]);
    assert.equal(ra.pid, a.pid, "the reporting pid is Claude's (exec)");
    assert.ok(Math.abs(ra.time - Date.now() / 1000) < 60);
    assert.equal(ra.cwd, tmp);
    assert.deepEqual(ra.argv, ["env", `CLAUDE_CONFIG_DIR=${cfg}`, "sh", script, "--id", a.args[1], fake, "--allowedTools=mcp__x", "two words"], "resume reruns the wrapper with the id, same args and config folder");
    assert.ok(ra.bytes <= 2048);
    // Two starts of the same command get different ids.
    const b = runWrapper([fake]);
    assert.notEqual(b.args[1], a.args[1]);
    // The reported command, run again with no conversation found (none sent
    // yet, or a Claude that keeps them elsewhere): a fresh session, new id,
    // never --session-id with an id Claude may already have.
    const id = a.args[1];
    const c = runWrapper(ra.argv.slice(4));
    assert.equal(c.args[0], "--session-id");
    assert.match(c.args[1], UUID);
    assert.notEqual(c.args[1], id);
    assert.deepEqual(c.args.slice(2), ["--allowedTools=mcp__x", "two words"]);
    assert.equal(parse(c.stdout).argv[5], c.args[1], "the new id is the one reported");
    // No projects/ or sessions/ folder at all (a moved layout): the same, and no error.
    const moved = runWrapper(ra.argv.slice(4), { env: { CLAUDE_CONFIG_DIR: path.join(tmp, "nowhere") } });
    assert.equal(moved.args[0], "--session-id");
    assert.notEqual(moved.args[1], id);
    assert.equal(moved.stderr, "");
    // A saved conversation -> --resume, and the report names the same id again.
    fs.writeFileSync(path.join(cfg, "projects", "-w", `${id}.jsonl`), "{}\n");
    const d = runWrapper(ra.argv.slice(4));
    assert.deepEqual(d.args, ["--resume", id, "--allowedTools=mcp__x", "two words"]);
    assert.deepEqual(parse(d.stdout).argv, ra.argv);
    // Held by another live Claude (its record resumed twice): fork to a new id, report that one.
    fs.writeFileSync(path.join(cfg, "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: id }));
    const e = runWrapper(ra.argv.slice(4));
    assert.deepEqual(e.args.slice(0, 4), ["--resume", id, "--fork-session", "--session-id"]);
    assert.match(e.args[4], UUID);
    assert.notEqual(e.args[4], id);
    assert.deepEqual(e.args.slice(5), ["--allowedTools=mcp__x", "two words"]);
    assert.deepEqual(parse(e.stdout).argv, ["env", `CLAUDE_CONFIG_DIR=${cfg}`, "sh", script, "--id", e.args[4], fake, "--allowedTools=mcp__x", "two words"]);
    // No CLAUDE_CONFIG_DIR: the command starts with sh; a relative one: no report.
    assert.deepEqual(parse(runWrapper([fake], { env: { CLAUDE_CONFIG_DIR: "", HOME: tmp } }).stdout).argv.slice(0, 2), ["sh", script]);
    assert.equal(parse(runWrapper([fake], { env: { CLAUDE_CONFIG_DIR: "rel/cfg" } }).stdout), null);
    // A holder that is gone does not count.
    fs.writeFileSync(path.join(cfg, "sessions", `${process.pid}.json`), JSON.stringify({ pid: process.pid, sessionId: "other" }));
    fs.writeFileSync(path.join(cfg, "sessions", "999999.json"), JSON.stringify({ sessionId: id }));
    assert.equal(runWrapper(ra.argv.slice(4)).args[0], "--resume");
    // A bad --id is replaced by a fresh one.
    const g = runWrapper(["--id", "not-a-uuid", fake]);
    assert.equal(g.args[0], "--session-id");
    assert.match(g.args[1], UUID);
    // No report without a valid token, or with a control character in an
    // argument; Claude starts all the same.
    for (const env of [{ OSC7577_TOKEN: "" }, { OSC7577_TOKEN: "short" }]) {
      const h = runWrapper([fake], { env });
      assert.equal(parse(h.stdout), null);
      assert.equal(h.args[0], "--session-id");
    }
    const k = runWrapper([fake, "line\nbreak"]);
    assert.equal(parse(k.stdout), null);
    assert.deepEqual(k.args.slice(2), ["line", "break"], "still started (the stand-in prints one arg per line)");
    // Too long for the 2048-byte limit: nothing reported.
    assert.equal(parse(runWrapper([fake, "x".repeat(1600)]).stdout), null);
  }
  // Not a terminal: no report, still started.
  const n = runWrapper([fake], { tty: false });
  assert.equal(n.stdout.includes("\x1b]7577"), false);
  assert.equal(n.args[0], "--session-id");
  // Usage error without a program.
  assert.equal(spawnSync("sh", [script], { encoding: "utf8" }).status, 2);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("claude resume ok");
}

// The mark after an agent's name (permissions.js nameMark, drawn by
// draw.js permMarks): no + for Hire and no ⇄ for Talk, whatever the
// switches; " ?" only when its labels give it more than the card set.
{
  const { nameMark, HIRE, TALK } = await import("../mods/office/permissions.js");
  const fsm = await import("node:fs");
  for (const hire of HIRE) for (const talk of TALK) for (const outside of [[], ["hire: helpers"], undefined, null]) {
    const mark = nameMark(outside, { hire, talk, max: 3 });
    assert.equal(mark.includes("+"), false, `no + for ${hire}/${talk}`);
    assert.equal(mark.includes("⇄"), false, `no ⇄ for ${hire}/${talk}`);
    assert.equal(mark, Array.isArray(outside) && outside.length ? " ?" : "");
  }
  const draw = fsm.readFileSync(new URL("../mods/office/draw.js", import.meta.url), "utf8");
  const body = draw.slice(draw.indexOf("function permMarks("), draw.indexOf("function nameTag("));
  assert.ok(body.includes("nameMark("), "permMarks uses nameMark");
  assert.equal(/" \+"|" ⇄"|"⇄"/.test(body), false, "permMarks adds no hire or talk mark");
  console.log("name mark ok");
}

// Office tools on another machine (remote.js): finding Node.js there, and what
// the floor, the card and the Hire screen say when it is missing or too old.
{
  const RM = await import("../mods/office/remote.js");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  assert.deepEqual(RM.nodeVersion("v18.20.8\n"), [18, 20, 8]);
  // The launcher passes over the same old nodes the floor warns about.
  const launcherText = fs.readFileSync(new URL("../mods/office/office-say", import.meta.url), "utf8");
  assert.equal(Number((launcherText.match(/^min=(\d+)$/m) || [])[1]), RM.NODE_MIN, "office-say's min is NODE_MIN");
  assert.equal(JSON.parse(fs.readFileSync(new URL("../mods/office/package.json", import.meta.url), "utf8")).type, "module");
  assert.equal(RM.nodeVersion("bash: node: not found"), null);
  assert.equal(RM.nodeOk(`v${RM.NODE_MIN}.0.0`), true);
  assert.equal(RM.nodeOk(`v${RM.NODE_MIN - 1}.9.9`), false);
  // The probe's lines; PATH or a login shell first, else the newest new enough one.
  const probe = RM.parseProbe("node\tpath\t/usr/bin/node\tv12.1.0\nnode\tother\t/h/.nvm/a/node\tv18.2.0\nnode\tother\t/h/.nvm/b/node\tv20.1.0\nhome\t/h\ndata\t/h/.local/share\njunk\n");
  assert.deepEqual(probe.nodes.length, 3);
  assert.equal(probe.home, "/h");
  assert.equal(probe.data, "/h/.local/share");
  assert.deepEqual(RM.pickNode(probe), { state: "ok", path: "/h/.nvm/b/node", version: "v20.1.0" });
  assert.equal(RM.pickNode(RM.parseProbe("node\tlogin\t/l/node\tv18.0.0\nnode\tother\t/o/node\tv22.0.0\n")).path, "/l/node");
  assert.deepEqual(RM.pickNode(RM.parseProbe("node\tpath\t/usr/bin/node\tv12.1.0\nnode\tother\t/o/node\tv14.2.0\n")), { state: "old", path: "/o/node", version: "v14.2.0" });
  assert.deepEqual(RM.pickNode(RM.parseProbe("home\t/h\n")), { state: "missing" });
  // The words: one notice per machine, a card line, nothing when it is fine.
  assert.equal(RM.nodeNotice("studio", { node: { state: "missing" } }), `Office tools on studio need Node.js ${RM.NODE_MIN} or newer (not found)`);
  assert.equal(RM.nodeNotice("studio", { node: { state: "old", version: "v14.2.0" } }), `Office tools on studio need Node.js ${RM.NODE_MIN} or newer (found 14.2.0)`);
  assert.equal(RM.nodeNotice("studio", { node: { state: "ok", version: "v18.0.0" } }), null);
  assert.equal(RM.nodeNotice("studio", null), null, "not asked yet: no notice");
  assert.equal(RM.cardToolsLine("studio", { node: { state: "missing" } }).bad, true);
  assert.match(RM.cardToolsLine("studio", { node: { state: "ok", version: "v18.20.8" }, install: { state: "ok" } }).text, /on studio \(Node\.js 18\.20\.8\)/);
  assert.equal(RM.cardToolsLine("studio", { node: { state: "ok" }, install: { state: "error", error: "x" } }).bad, true);
  // When to ask again.
  const now = 1e12;
  assert.equal(RM.probeDue(null, now, true), true);
  assert.equal(RM.probeDue(null, now, false), false, "not while the machine is not ready");
  assert.equal(RM.probeDue({ node: { at: now - 1000 }, wasReady: true }, now, true), false);
  assert.equal(RM.probeDue({ node: { at: now - RM.PROBE_MS - 1 } }, now, true), true);
  assert.equal(RM.probeDue({ node: { at: now - 1000 }, wasReady: false }, now, true), true, "asked again when it comes back");
  assert.equal(RM.probeDue({ busy: true, busyAt: now - 1000 }, now, true), false);

  // The probe itself, on a made-up machine whatever node this host has (a CI
  // runner has one in /usr/bin and on its login PATH): PATH is a folder with
  // links to only the tools the probe runs, the login shell is a stand-in, and
  // the places outside PATH are under the made-up home. The office's own probe
  // is the same script with the real places and sh.
  assert.equal(RM.NODE_PROBE, RM.nodeProbe());
  for (const place of ["/usr/bin/node", "/usr/local/bin/node", "/opt/homebrew/bin/node", '"$HOME"/.nvm/versions/node/*/bin/node']) assert.ok(RM.NODE_PROBE.includes(place), place);
  assert.match(RM.NODE_PROBE, /put "\$\(sh -lc /);
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "remote-node-")));
  const tools = path.join(tmp, "tools");
  fs.mkdirSync(tools);
  for (const tool of ["head", "tail"]) {
    const at = spawnSync("/bin/sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout.trim();
    fs.symlinkSync(at, path.join(tools, tool));
  }
  const fakeNode = (dir, version) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "node"), `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
    return path.join(dir, "node");
  };
  // The stand-in login shells print what LOGIN_NODE says (nothing by default).
  const loginSh = path.join(tmp, "login-sh");
  fs.writeFileSync(loginSh, '#!/bin/sh\n[ -n "$LOGIN_NODE" ] && printf "%s\\n" "a line from a profile" "$LOGIN_NODE"\nexit 0\n', { mode: 0o755 });
  fs.mkdirSync(path.join(tmp, "shells"));
  fs.copyFileSync(loginSh, path.join(tmp, "shells", "bash"));
  fs.chmodSync(path.join(tmp, "shells", "bash"), 0o755);
  const madeUp = RM.nodeProbe({ places: ['"$HOME"/.nvm/versions/node/*/bin/node', '"$HOME"/sys/usr/bin/node'], sh: loginSh });
  const run = (env = {}, extraPath = []) => spawnSync("/bin/sh", ["-c", madeUp], { encoding: "utf8", env: { PATH: [...extraPath, tools].join(":"), HOME: tmp, SHELL: "/bin/sh", ...env }, timeout: 20000 });
  const none = RM.parseProbe(run().stdout);
  assert.equal(none.nodes.length, 0, "no node on this made-up machine, whatever the host has");
  assert.equal(none.home, tmp);
  assert.equal(none.data, `${tmp}/.local/share`);
  assert.deepEqual(RM.pickNode(none), { state: "missing" });
  assert.equal(RM.parseProbe(run({ XDG_DATA_HOME: "/x/data" }).stdout).data, "/x/data");
  // What failed on the CI runner: a node in a folder on PATH. Found, as "path"
  // (the bare-PATH check before this one would have failed, as it did there).
  const runner = fakeNode(path.join(tmp, "runner-bin"), "v20.19.0");
  assert.deepEqual(RM.parseProbe(run({}, [path.join(tmp, "runner-bin")]).stdout).nodes, [{ where: "path", path: runner, version: "v20.19.0" }]);
  // A login shell's node, and the person's own shell (only bash, zsh, ksh or fish is asked).
  const viaLogin = fakeNode(path.join(tmp, "login-bin"), "v18.0.0");
  assert.deepEqual(RM.parseProbe(run({ LOGIN_NODE: viaLogin }).stdout).nodes.map((n) => [n.where, n.path]), [["login", viaLogin]], "the last line the login shell printed, once");
  const ownShell = fakeNode(path.join(tmp, "own-bin"), "v19.0.0");
  const both = RM.parseProbe(spawnSync("/bin/sh", ["-c", RM.nodeProbe({ places: [], sh: path.join(tmp, "tools", "missing-sh") })], { encoding: "utf8", env: { PATH: tools, HOME: tmp, SHELL: path.join(tmp, "shells", "bash"), LOGIN_NODE: ownShell } }).stdout);
  assert.deepEqual(both.nodes.map((n) => [n.where, n.path]), [["login", ownShell]], "SHELL's own login shell");
  // Places outside PATH: nvm-style folders and a system folder, under the made-up home.
  fakeNode(path.join(tmp, ".nvm/versions/node/v14.21.3/bin"), "v14.21.3");
  fakeNode(path.join(tmp, ".nvm/versions/node/v18.20.8/bin"), "v18.20.8");
  fakeNode(path.join(tmp, "sys/usr/bin"), "v16.20.2");
  const found = RM.parseProbe(run().stdout);
  assert.deepEqual(found.nodes.map((n) => [n.where, n.version]), [["other", "v14.21.3"], ["other", "v18.20.8"], ["other", "v16.20.2"]]);
  assert.deepEqual(RM.pickNode(found), { state: "ok", path: path.join(tmp, ".nvm/versions/node/v18.20.8/bin/node"), version: "v18.20.8" });
  // The same node twice (on PATH and in a place) is listed once.
  assert.equal(RM.parseProbe(run({}, [path.join(tmp, "sys/usr/bin")]).stdout).nodes.filter((n) => n.version === "v16.20.2").length, 1);
  // The launcher: an old node first on PATH is passed over for a new enough one
  // in nvm; with only old ones it says which it found and starts nothing. Its
  // places outside PATH are the made-up home's (OFFICE_SAY_NODE_PLACES), so the
  // host's /usr/local/bin/node or Homebrew's cannot stand in.
  const tmp2 = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "remote-launch-")));
  const oldBin = path.join(tmp2, "oldbin");
  fakeNode(oldBin, "v14.21.3");
  const good = path.join(tmp2, ".nvm/versions/node/v22.0.0/bin");
  const launchTools = path.join(tmp2, "tools");
  fs.mkdirSync(launchTools);
  for (const tool of ["head", "dirname", "basename"]) {
    const at = spawnSync("/bin/sh", ["-c", `command -v ${tool}`], { encoding: "utf8" }).stdout.trim();
    fs.symlinkSync(at, path.join(launchTools, tool));
  }
  const launcher = fileURLToPath(new URL("../mods/office/office-say", import.meta.url));
  const launch = (extraPath = []) => spawnSync("/bin/sh", [launcher, "help"], { encoding: "utf8", env: { PATH: [oldBin, ...extraPath, launchTools].join(":"), HOME: tmp2, OFFICE_SAY_NODE_PLACES: `${good}/node ${tmp2}/sys/node` } });
  const only = launch();
  assert.equal(only.status, 127);
  assert.match(only.stderr, /needs Node\.js 16 or newer, found v14\.21\.3/);
  // A runner-style node later on PATH does not change that: PATH's first node is the one asked.
  assert.equal(launch([path.join(tmp, "runner-bin")]).status, 127);
  fs.mkdirSync(good, { recursive: true });
  fs.symlinkSync(process.execPath, path.join(good, "node"));
  const passed = launch();
  assert.equal(passed.status, 0, passed.stderr);
  assert.match(passed.stdout, /Threads/);
  const noneAtAll = spawnSync("/bin/sh", [launcher, "help"], { encoding: "utf8", env: { PATH: launchTools, HOME: tmp2, OFFICE_SAY_NODE_PLACES: "" } });
  assert.equal(noneAtAll.status, 127);
  assert.match(noneAtAll.stderr, /node not found/);
  fs.rmSync(tmp2, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("remote node ok");
}

// The copy onto another machine (remote.js): every file the remote programs
// load, written with hc file write --on (a stand-in here), then a stable
// launcher that runs the version "current" names, with the node the office found.
{
  const RM = await import("../mods/office/remote.js");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const dir = fileURLToPath(new URL("../mods/office/", import.meta.url));
  // REMOTE_FILES is everything office-say.mjs, office-mcp.mjs and hire-wait.mjs import, and their imports.
  const need = new Set(["office-say", "claude-resume", "mod.json", "package.json"]);
  const todo = ["office-say.mjs", "office-mcp.mjs", "hire-wait.mjs"];
  while (todo.length) {
    const f = todo.pop();
    if (need.has(f)) continue;
    need.add(f);
    const src = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["']\.\/([^"']+)["']/g)) todo.push(m[1]);
    for (const m of src.matchAll(/new URL\(["']\.\/([^"']+\.m?js)["']/g)) todo.push(m[1]);
    assert.equal(/from ["'](?:herdr|gpui)/.test(src), false, `${f} must not need the app`);
  }
  assert.deepEqual([...need].sort(), [...RM.REMOTE_FILES].sort(), "REMOTE_FILES matches what the remote programs load");
  assert.equal(RM.remoteRoot("/home/you/.local/share/"), "/home/you/.local/share/herdr-office");
  assert.equal(RM.remoteHome("/r", "1.4.0"), "/r/1.4.0");
  assert.notEqual(RM.fnv("a"), RM.fnv("b"));
  assert.equal(RM.needsInstall("1.4.0 abc\ncurrent\t1.4.0\n", "1.4.0 abc", "1.4.0"), false);
  assert.equal(RM.needsInstall("1.4.0 abc\ncurrent\t1.3.0\n", "1.4.0 abc", "1.4.0"), true, "another version is current");
  assert.equal(RM.needsInstall("current\t1.4.0\n", "1.4.0 abc", "1.4.0"), true, "no stamp");
  assert.equal(RM.needsInstall("1.4.0 old\ncurrent\t1.4.0\n", "1.4.0 abc", "1.4.0"), true, "changed files");

  // The copy with a stand-in hc that writes `file write --on M PATH` under REMOTE.
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "remote-copy-")));
  const bin = path.join(tmp, "bin");
  const remote = path.join(tmp, "studio");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "hc"), `#!/bin/sh
[ "$1 $2 $3" = "file write --on" ] || { echo "unexpected: $*" >&2; exit 2; }
echo "$4" >> "${tmp}/machines"
mkdir -p "$(dirname "${remote}$5")" && cat > "${remote}$5"
`, { mode: 0o755 });
  const root = "/data/herdr-office";
  const args = RM.installArgs({ machine: "studio", stamp: "1.4.0 abc", node: process.execPath, version: "1.4.0", root, localDir: dir.replace(/\/$/, "") });
  const r = spawnSync("sh", args, { encoding: "utf8", env: { PATH: `${bin}:/usr/bin:/bin` } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual([...new Set(fs.readFileSync(`${tmp}/machines`, "utf8").trim().split("\n"))], ["studio"]);
  const inst = `${remote}${root}/1.4.0/mods/office`;
  for (const f of RM.REMOTE_FILES) assert.equal(fs.readFileSync(`${inst}/${f}`, "utf8"), fs.readFileSync(path.join(dir, f), "utf8"), f);
  assert.equal(JSON.parse(fs.readFileSync(`${inst}/package.json`, "utf8")).type, "module");
  assert.equal(fs.readFileSync(`${inst}/.node`, "utf8").trim(), process.execPath);
  assert.equal(fs.readFileSync(`${remote}${root}/current`, "utf8").trim(), "1.4.0");
  assert.equal(fs.readFileSync(`${remote}${root}/1.4.0/.stamp`, "utf8").trim(), "1.4.0 abc");
  // The stable launcher runs the installed office-say with the named node, off PATH.
  const say = spawnSync("sh", [`${remote}${root}/office-say`, "help"], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: tmp } });
  assert.equal(say.status, 0, say.stderr);
  assert.match(say.stdout, /Threads/);
  assert.ok(say.stdout.includes(`${inst}/office-say`), "it tells agents its own path");
  fs.writeFileSync(`${remote}${root}/current`, "9.9.9\n");
  const gone = spawnSync("sh", [`${remote}${root}/office-say`, "help"], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: tmp } });
  assert.equal(gone.status, 127);
  assert.match(gone.stderr, /no office install/);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("remote copy ok");
}

// Threads kept on another machine (threads.js): its addresses and this computer's,
// which machine a new thread goes on, and what this computer passes on.
{
  const T = await import("../mods/office/threads.js");
  const stored = { id: "th-a1", topic: "Port", from: "office:t5", members: ["office:t5", "t1", "t2", "you", "docs"], names: { t1: { name: "bo" }, "office:t5": { name: "ada" } }, created: 1, messages: [{ from: "t1", kind: "note", text: "hi", at: 1 }, { from: "you", kind: "note", text: "x", at: 2 }] };
  const view = T.viewThread("studio", stored);
  assert.equal(view.from, "t5");
  assert.deepEqual(view.members, ["t5", "studio/t1", "studio/t2", "you", "docs"]);
  assert.deepEqual(Object.keys(view.names).sort(), ["studio/t1", "t5"]);
  assert.deepEqual(view.messages.map((m) => m.from), ["studio/t1", "you"]);
  assert.deepEqual(T.storeThread("studio", view), stored, "back to studio's own addresses");
  assert.equal(T.viewThread(null, stored), stored, "this computer's: unchanged");
  assert.throws(() => T.storeAddress("studio", "loft/t1"), (e) => e.code === "cross_machine");
  assert.equal(T.threadMachine(["t5", "you"]), null);
  assert.equal(T.threadMachine(["t5", "studio/t1", "studio/t9"]), "studio");
  assert.throws(() => T.threadMachine(["studio/t1", "loft/t1"]), (e) => e.code === "cross_machine");
  // readThread keeps the relayed mark, nothing else new.
  assert.equal(T.readThread({ ...stored, messages: [{ from: "t1", kind: "note", text: "a", at: 1, relayed: true, junk: 1 }] }).messages[0].relayed, true);
  // Passed on from here: messages from that machine, to members here who own it,
  // are mentioned by name or address, or with @all; once; recent ones only.
  const v2 = { ...view, members: [...view.members, "t6"] };
  const msg = (text, extra = {}) => ({ from: "studio/t1", kind: "status", text, at: 100, ...extra });
  const nameOf = (a) => (a === "t6" ? "Cy" : null);
  assert.deepEqual(T.relayTargets(v2, msg("done"), nameOf), ["t5"]);
  assert.deepEqual(T.relayTargets(v2, msg("done, @cy look"), nameOf), ["t5", "t6"]);
  assert.deepEqual(T.relayTargets(v2, msg("@all done"), nameOf), ["t5", "t6"]);
  assert.deepEqual(T.relayTargets(v2, msg("done", { relayed: true }), nameOf), []);
  assert.deepEqual(T.relayTargets(v2, msg("done"), nameOf, 200), [], "older than since");
  assert.deepEqual(T.relayTargets(v2, { from: "t5", kind: "note", text: "@all", at: 100 }, nameOf), [], "written here: delivered here");
  assert.deepEqual(T.relayTargets(v2, { from: "you", kind: "note", text: "@all", at: 100 }, nameOf), []);
  assert.match(T.deliveryText(view, msg("done"), "/x/office-say"), /^\[office thread th-a1 "Port"\] status from studio\/t1: done\nReply with: \/x\/office-say say th-a1 /);
  console.log("remote threads ok");
}
