import assert from "node:assert/strict";
import { countDirt, dirtArgs, dirtWords, pile } from "../mods/office/dirt.js";
import { parseGauge, headWords, pressure } from "../mods/office/head.js";
import { askFingerprint } from "../mods/office/ask.js";
import { notices } from "../mods/office/notices.js";
import { Clocks } from "../mods/office/punch.js";
import { assignCasts, CAST } from "../mods/office/identity.js";
import { assignSeats } from "../mods/office/seats.js";
import { assignRooms } from "../mods/office/rooms.js";
import { layoutFloor } from "../mods/office/place.js";
import { deliver, deliverKeys, answerText, keyList, stillSameMenu } from "../mods/office/send.js";
import { dirBase } from "../mods/office/text.js";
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
}
