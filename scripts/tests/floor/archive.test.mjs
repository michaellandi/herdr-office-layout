import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_DAYS, DAY_MS, ARCHIVE_STORE, RETRY_MS, SPACE_ROWS, archiveList, archivedIds, withArchived, without, daysLeft, sweep,
  planArchive, planRestore, planSweep, loadArchive, persistArchive, spaceMenuRows,
} from "../../../mods/office/src/archive.js";

const NOW = Date.UTC(2025, 5, 11, 10, 0, 0);
const LIMIT = ARCHIVE_DAYS * DAY_MS;
const tab = (id, settled = true) => ({ id, settled });
const space = (id, extra = {}) => ({ id, name: id, active: false, tabs: [tab(`${id}-t1`)], ...extra });

test("the numbers the docs promise", () => {
  assert.equal(ARCHIVE_DAYS, 30);
  assert.equal(DAY_MS, 86400000);
  assert.equal(ARCHIVE_STORE, "office.archive.v1");
  assert.equal(RETRY_MS, 60000);
  assert.equal(SPACE_ROWS, 8);
});

test("archiveList: not a list, bad entries, duplicates", () => {
  for (const v of [null, undefined, "x", 5, {}]) assert.deepEqual(archiveList(v), []);
  const list = archiveList([{ id: "harbor", at: 1 }, null, 5, { id: 7, at: 1 }, { id: "web" }, { id: "api", at: NaN }, { id: "docs", at: Infinity }, { id: "builds", at: 2 }]);
  assert.deepEqual(list.map((e) => e.id), ["harbor", "builds"]);
});

test("archiveList: the newest entry for an id counts; on a tie the one that is closing wins", () => {
  assert.equal(archiveList([{ id: "a", at: 5 }, { id: "a", at: 9 }]).length, 1);
  assert.equal(archiveList([{ id: "a", at: 5 }, { id: "a", at: 9 }])[0].at, 9);
  assert.equal(archiveList([{ id: "a", at: 9 }, { id: "a", at: 5 }])[0].at, 9);
  assert.equal(archiveList([{ id: "a", at: 5 }, { id: "a", at: 5, closing: 77 }])[0].closing, 77);
  assert.equal(archiveList([{ id: "a", at: 5, closing: 77 }, { id: "a", at: 5 }])[0].closing, 77);
  assert.equal(archiveList([{ id: "a", at: 5, name: "first" }, { id: "a", at: 5, name: "second" }])[0].name, "second", "a plain tie: the later copy");
});

test("archivedIds, withArchived, without", () => {
  const list = withArchived(withArchived([], space("harbor", { name: "Harbor" }), NOW), space("web", { name: "" }), NOW + 1);
  assert.deepEqual([...archivedIds(list)].sort(), ["harbor", "web"]);
  assert.deepEqual(list[0], { id: "harbor", name: "Harbor", at: NOW });
  assert.equal(list[1].name, "");
  const again = withArchived(list, space("harbor", { name: "Harbor 2" }), NOW + 5);
  assert.equal(again.length, 2, "archiving twice replaces");
  assert.equal(again.find((e) => e.id === "harbor").at, NOW + 5);
  assert.equal(again.find((e) => e.id === "harbor").closing, undefined, "a re-archive clears closing");
  assert.deepEqual(without(list, "harbor").map((e) => e.id), ["web"]);
  assert.equal(without(list, "nobody").length, 2);
  assert.equal(without(null, "x").length, 0);
});

test("daysLeft: whole days rounded up, never below zero, the limit is 30 spans of 24 hours", () => {
  const e = { id: "a", at: NOW };
  assert.equal(daysLeft(e, NOW), 30);
  assert.equal(daysLeft(e, NOW + 1), 30);
  assert.equal(daysLeft(e, NOW + DAY_MS - 1), 30);
  assert.equal(daysLeft(e, NOW + DAY_MS), 29);
  assert.equal(daysLeft(e, NOW + 29 * DAY_MS), 1);
  assert.equal(daysLeft(e, NOW + 29 * DAY_MS + DAY_MS - 1), 1);
  assert.equal(daysLeft(e, NOW + LIMIT), 0);
  assert.equal(daysLeft(e, NOW + LIMIT + 5 * DAY_MS), 0);
  assert.equal(daysLeft(e, NOW - DAY_MS), 31, "a clock that went back");
});

test("sweep: before the limit nothing happens", () => {
  const list = [{ id: "harbor", name: "harbor", at: NOW }];
  const r = sweep(list, [space("harbor")], [], NOW + LIMIT - 1);
  assert.deepEqual(r, { expire: [], wake: [], deleted: [], keep: list });
});

test("sweep: at the limit, with all tabs put away, expire and mark closing", () => {
  const list = [{ id: "harbor", name: "harbor", at: NOW }];
  const r = sweep(list, [space("harbor")], [], NOW + LIMIT);
  assert.equal(r.expire.length, 1);
  assert.equal(r.expire[0].closing, NOW + LIMIT);
  assert.deepEqual(r.keep, r.expire, "the entry stays until the space is really gone");
});

test("sweep: an expired space with a tab showing again is not closed, and its entry is dropped", () => {
  const list = [{ id: "harbor", name: "harbor", at: NOW }];
  const shown = space("harbor", { tabs: [tab("a", true), tab("b", false)] });
  const r = sweep(list, [shown], [], NOW + LIMIT + DAY_MS);
  assert.deepEqual(r, { expire: [], wake: [], deleted: [], keep: [] });
});

test("sweep: an expired space with no tabs at all expires (nothing is showing)", () => {
  const r = sweep([{ id: "harbor", at: NOW }], [space("harbor", { tabs: [] })], [], NOW + LIMIT);
  assert.equal(r.expire.length, 1);
  const r2 = sweep([{ id: "harbor", at: NOW }], [{ id: "harbor" }], [], NOW + LIMIT);
  assert.equal(r2.expire.length, 1, "tabs missing entirely");
});

test("sweep: a failed close is retried only after RETRY_MS", () => {
  const e = { id: "harbor", name: "harbor", at: NOW, closing: NOW + LIMIT };
  const early = sweep([e], [space("harbor")], [], NOW + LIMIT + RETRY_MS - 1);
  assert.deepEqual(early.expire, []);
  assert.deepEqual(early.keep, [e]);
  const late = sweep([e], [space("harbor")], [], NOW + LIMIT + RETRY_MS);
  assert.equal(late.expire.length, 1);
  assert.equal(late.expire[0].closing, NOW + LIMIT + RETRY_MS);
});

test("sweep: a space that was being closed and is gone is reported deleted; one gone for other reasons just drops out", () => {
  const list = [{ id: "harbor", name: "harbor", at: NOW, closing: NOW + LIMIT }, { id: "web", name: "web", at: NOW }];
  const r = sweep(list, [], [], NOW + LIMIT + 1);
  assert.deepEqual(r.deleted.map((e) => e.id), ["harbor"]);
  assert.deepEqual(r.keep, []);
});

test("sweep: an agent that needs you wakes the space, even past the limit", () => {
  const list = [{ id: "harbor", at: NOW }, { id: "web", at: NOW }];
  const agents = [{ space: "harbor", status: "blocked" }, { space: "web", status: "working" }, { space: "elsewhere", status: "blocked" }];
  const young = sweep(list, [space("harbor"), space("web")], agents, NOW + DAY_MS);
  assert.deepEqual(young.wake.map((e) => e.id), ["harbor"]);
  assert.deepEqual(young.keep.map((e) => e.id), ["web"], "the woken one is not kept");
  const old = sweep(list, [space("harbor"), space("web")], agents, NOW + LIMIT + DAY_MS);
  assert.deepEqual(old.wake.map((e) => e.id), ["harbor"], "wake wins over expiry");
  assert.deepEqual(old.expire.map((e) => e.id), ["web"]);
});

test("sweep: null spaces and agents are tolerated; junk in the list is cleaned first", () => {
  const r = sweep([{ id: "harbor", at: NOW }, null], null, null, NOW);
  assert.deepEqual(r.keep, [], "no live spaces: it drops out");
  assert.deepEqual(sweep(null, null, null, NOW), { expire: [], wake: [], deleted: [], keep: [] });
});

test("planArchive: the last space on the floor is refused with a notice", () => {
  const r = planArchive([], [space("harbor")], "harbor", NOW);
  assert.equal(r.ok, false);
  assert.deepEqual(r.notice, { title: "Can't archive the last space", body: "Make another space first." });
  assert.deepEqual(r.commands, []);
  assert.deepEqual(r.list, []);
});

test("planArchive: spaces already archived do not count as other spaces", () => {
  const spaces = [space("harbor"), space("web")];
  const list = [{ id: "web", name: "web", at: NOW - 5 }];
  const r = planArchive(list, spaces, "harbor", NOW);
  assert.equal(r.ok, false);
  assert.deepEqual(r.list, list);
});

test("planArchive: puts every tab away; leaves an active space first", () => {
  const spaces = [space("harbor", { active: true, tabs: [tab("h1", false), tab("h2", false)] }), space("web"), space("api")];
  const r = planArchive([], spaces, "harbor", NOW);
  assert.equal(r.ok, true);
  assert.equal(r.notice, null);
  assert.deepEqual(r.commands, [
    { name: "space.select", args: { id: "web" } },
    { name: "tab.settle", args: { id: "h1" } },
    { name: "tab.settle", args: { id: "h2" } },
  ]);
  assert.deepEqual(r.list, [{ id: "harbor", name: "harbor", at: NOW }]);
});

test("planArchive: an inactive space is not selected away; the fallback skips archived ones", () => {
  const spaces = [space("harbor", { active: true }), space("web"), space("api")];
  const r = planArchive([{ id: "web", name: "web", at: 1 }], spaces, "harbor", NOW);
  assert.equal(r.commands[0].args.id, "api", "web is archived, so the floor goes to api");
  const calm = planArchive([], [space("harbor", { active: false }), space("web")], "harbor", NOW);
  assert.ok(!calm.commands.some((c) => c.name === "space.select"));
});

test("planArchive: an unknown space or a space with no tabs", () => {
  const none = planArchive([{ id: "x", at: 1 }], [space("harbor"), space("web")], "ghost", NOW);
  assert.deepEqual(none, { ok: false, notice: null, list: [{ id: "x", at: 1 }], commands: [] });
  const bare = planArchive([], [space("harbor", { tabs: undefined }), space("web")], "harbor", NOW);
  assert.equal(bare.ok, true);
  assert.deepEqual(bare.commands, []);
});

test("planArchive: archiving the same space twice replaces its entry", () => {
  const spaces = [space("harbor"), space("web")];
  const first = planArchive([], spaces, "harbor", NOW);
  const second = planArchive(first.list, spaces, "harbor", NOW + 1000);
  assert.equal(second.list.length, 1);
  assert.equal(second.list[0].at, NOW + 1000);
});

test("planRestore: unsettle the live space's tabs, select it, drop the entry; matched by id not name", () => {
  const spaces = [space("harbor", { name: "Same", tabs: [tab("h1"), tab("h2")] }), space("web", { name: "Same", tabs: [tab("w1")] })];
  const list = [{ id: "harbor", name: "Same", at: NOW }, { id: "web", name: "Same", at: NOW }];
  const r = planRestore(list, spaces, "harbor");
  assert.deepEqual(r.commands, [
    { name: "tab.unsettle", args: { id: "h1" } },
    { name: "tab.unsettle", args: { id: "h2" } },
    { name: "space.select", args: { id: "harbor" } },
  ]);
  assert.deepEqual(r.list.map((e) => e.id), ["web"]);
});

test("planRestore: a space that is gone still selects, and tolerates no lists", () => {
  assert.deepEqual(planRestore(null, null, "harbor"), { list: [], commands: [{ name: "space.select", args: { id: "harbor" } }] });
});

test("planSweep: nothing archived: nothing to do, not changed", () => {
  assert.deepEqual(planSweep([], [space("harbor")], [], NOW), { list: [], commands: [], notices: [], changed: false });
  assert.deepEqual(planSweep(null, null, null, NOW).changed, false);
});

test("planSweep: expiry closes the space with confirmed:true and marks the entry", () => {
  const list = [{ id: "harbor", name: "Harbor", at: NOW }];
  const r = planSweep(list, [space("harbor"), space("web")], [], NOW + LIMIT);
  assert.deepEqual(r.commands, [{ name: "space.close", args: { id: "harbor", confirmed: true } }]);
  assert.equal(r.changed, true);
  assert.equal(r.list[0].closing, NOW + LIMIT);
  assert.deepEqual(r.notices, []);
  // The tick after (in the retry window) changes nothing and closes nothing.
  const again = planSweep(r.list, [space("harbor"), space("web")], [], NOW + LIMIT + 1000);
  assert.deepEqual(again.commands, []);
  assert.equal(again.changed, false);
});

test("planSweep: once the closed space is gone, the notice is given once and the entry leaves the list", () => {
  const list = [{ id: "harbor", name: "Harbor", at: NOW, closing: NOW + LIMIT }];
  const r = planSweep(list, [space("web")], [], NOW + LIMIT + 5000);
  assert.deepEqual(r.notices, [{ title: "Archived space deleted", body: "Harbor was archived 30 days ago." }]);
  assert.deepEqual(r.list, []);
  assert.equal(r.changed, true);
  const nameless = planSweep([{ id: "harbor", at: NOW, closing: NOW + LIMIT }], [], [], NOW + LIMIT + 5000);
  assert.equal(nameless.notices[0].body, "A space was archived 30 days ago.");
});

test("planSweep: a blocked agent wakes its space: tabs come back, a notice names the space", () => {
  const list = [{ id: "harbor", name: "Harbor", at: NOW }];
  const spaces = [space("harbor", { tabs: [tab("h1"), tab("h2")] })];
  const r = planSweep(list, spaces, [{ space: "harbor", status: "blocked" }], NOW + DAY_MS);
  assert.deepEqual(r.commands, [{ name: "tab.unsettle", args: { id: "h1" } }, { name: "tab.unsettle", args: { id: "h2" } }]);
  assert.deepEqual(r.notices, [{ title: "Back from the archive", body: "Someone in Harbor needs you." }]);
  assert.deepEqual(r.list, []);
  assert.equal(r.changed, true);
  const unnamed = planSweep([{ id: "harbor", at: NOW }], spaces, [{ space: "harbor", status: "blocked" }], NOW);
  assert.equal(unnamed.notices[0].body, "Someone in an archived space needs you.");
});

test("planSweep: a list with a duplicate id is cleaned; changed reports the clean-up only when the kept list differs", () => {
  const dup = [{ id: "harbor", name: "H", at: NOW }, { id: "harbor", name: "H", at: NOW + 5 }];
  const r = planSweep(dup, [space("harbor")], [], NOW + DAY_MS);
  assert.equal(r.changed, false, "the cleaned list equals what the sweep keeps");
  assert.equal(r.list.length, 1);
});

test("loadArchive: shared state wins when it is a list; storage is the fallback and asks to replace", () => {
  const stored = JSON.stringify([{ id: "harbor", name: "H", at: 5 }]);
  const shared = [{ id: "web", name: "W", at: 6 }];
  const a = loadArchive(stored, shared);
  assert.deepEqual(a.list, shared);
  assert.equal(a.replace, false);
  const b = loadArchive(stored, undefined);
  assert.deepEqual(b.list, [{ id: "harbor", name: "H", at: 5 }]);
  assert.equal(b.replace, true);
  const c = loadArchive(stored, "not a list");
  assert.equal(c.replace, true);
  assert.equal(c.list.length, 1);
});

test("loadArchive: bad or missing storage never throws", () => {
  for (const text of [null, undefined, "", "{not json", "42", '"x"', "null", '{"a":1}']) {
    const r = loadArchive(text, undefined);
    assert.deepEqual(r.list, [], String(text));
    assert.equal(r.replace, false);
    assert.equal(r.snapshot, "[]");
  }
  assert.deepEqual(loadArchive("{bad", [{ id: "a", at: 1 }]).list, [{ id: "a", at: 1 }]);
  assert.equal(loadArchive(null, []).replace, false, "an empty shared list is still a list");
});

test("persistArchive: null when nothing changed, else the value and its snapshot", () => {
  const list = [{ id: "harbor", name: "H", at: 5 }];
  const snap = JSON.stringify(list);
  assert.equal(persistArchive(list, snap), null);
  const next = persistArchive([...list, { id: "web", name: "W", at: 6 }], snap);
  assert.equal(next.value.length, 2);
  assert.equal(next.snapshot, JSON.stringify(next.value));
  assert.equal(persistArchive(next.value, next.snapshot), null);
  assert.deepEqual(persistArchive([], snap).value, []);
  const loaded = loadArchive(snap, undefined);
  assert.equal(persistArchive(loaded.list, loaded.snapshot), null, "loading then persisting writes nothing");
});

test("spaceMenuRows: every space once, plus the ARCHIVED heading when any is archived", () => {
  const spaces = [{ id: "harbor" }, { id: "web" }, { id: "api" }];
  assert.equal(spaceMenuRows(spaces, []), 3);
  assert.equal(spaceMenuRows(spaces, [{ id: "web", at: 1 }]), 4);
  assert.equal(spaceMenuRows(spaces, [{ id: "web", at: 1 }, { id: "api", at: 1 }]), 4, "one heading however many");
  assert.equal(spaceMenuRows(spaces, [{ id: "gone", at: 1 }]), 3, "an archived id that is not a live space adds nothing");
  assert.equal(spaceMenuRows([], [{ id: "web", at: 1 }]), 0);
  assert.equal(spaceMenuRows(null, null), 0);
  assert.equal(spaceMenuRows([null, { id: 7 }, { id: "ok" }], undefined), 1);
});
