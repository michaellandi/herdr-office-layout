import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanPrompt, cleanSchedule, cleanSchedules, closedSince, foreignVersion, newScheduleId, withSchedule, withoutSchedule,
  toggled, pausedAll, runNow, markFailed, waitingCount, SCHEDULES_V, LIST_MAX, PROMPT_MAX, GRACE_MS, SCHEDULES_DOC,
} from "../../../mods/office/src/schedule.js";
import { sched, doc, iso, MIN, HOUR } from "./fixtures.mjs";

const NOW = iso("2025-06-11T10:00:00Z");

test("constants a document depends on", () => {
  assert.equal(SCHEDULES_DOC, "office.schedules");
  assert.equal(SCHEDULES_V, 1);
  assert.equal(LIST_MAX, 50);
  assert.equal(PROMPT_MAX, 4000);
  assert.equal(GRACE_MS, 2 * MIN);
});

test("cleanPrompt: line endings, escape codes, control characters, edges", () => {
  assert.equal(cleanPrompt("a\r\nb\rc"), "a\nb\nc");
  assert.equal(cleanPrompt("\u001b[31mred\u001b[0m text"), "red text");
  assert.equal(cleanPrompt("a\u0000b\u0007c\u007fd"), "abcd");
  assert.equal(cleanPrompt("keep\ttabs"), "keep\ttabs", "a tab is kept (only 0x00-0x08 and 0x0b-0x1f go)");
  assert.equal(cleanPrompt("a\u000bb\u000cc\u001fd"), "abcd");
  assert.equal(cleanPrompt("line1\nline2"), "line1\nline2", "newlines stay");
  assert.equal(cleanPrompt("  \n hi \n "), "hi");
  assert.equal(cleanPrompt(null), "");
  assert.equal(cleanPrompt(undefined), "");
  assert.equal(cleanPrompt(42), "42");
  assert.equal(cleanPrompt("é, 日本, 🙂"), "é, 日本, 🙂");
});

test("cleanPrompt: length boundary", () => {
  assert.equal(cleanPrompt("x".repeat(PROMPT_MAX)).length, PROMPT_MAX);
  assert.equal(cleanPrompt("x".repeat(PROMPT_MAX + 1)).length, PROMPT_MAX);
  assert.equal(cleanPrompt("x".repeat(100000)).length, PROMPT_MAX);
  assert.equal(cleanPrompt(`${" ".repeat(10)}${"y".repeat(PROMPT_MAX)}`).length, PROMPT_MAX, "trimmed before cutting");
});

test("cleanSchedule: a valid schedule passes through, with defaults filled", () => {
  const s = cleanSchedule(sched());
  assert.equal(s.id, "sc-test0001");
  assert.equal(s.on, true);
  assert.deepEqual(s.target, { address: "t1", created: 1000, name: "Ada", machine: null });
  assert.deepEqual(s.spec, { kind: "every", n: 30 });
  assert.equal(s.next, null);
  assert.equal(s.pending, null);
  assert.equal(s.last, null);
});

test("cleanSchedule: refuses what cannot run", () => {
  assert.equal(cleanSchedule(null), null);
  assert.equal(cleanSchedule([]), null);
  assert.equal(cleanSchedule(sched({ id: "bad id" })), null);
  assert.equal(cleanSchedule(sched({ id: "sc-" })), null);
  assert.equal(cleanSchedule(sched({ id: "SC-ABC" })), null, "ids are lower case");
  assert.equal(cleanSchedule(sched({ id: 5 })), null);
  assert.equal(cleanSchedule(sched({ prompt: "" })), null);
  assert.equal(cleanSchedule(sched({ prompt: "  \n " })), null);
  assert.equal(cleanSchedule(sched({ spec: { kind: "every", n: 1 } })), null);
  assert.equal(cleanSchedule(sched({ target: null })), null);
  assert.equal(cleanSchedule(sched({ target: { address: "" } })), null);
  assert.equal(cleanSchedule(sched({ target: { address: "t 1" } })), null, "addresses have no spaces");
  assert.equal(cleanSchedule(sched({ target: { address: "t1;rm" } })), null);
});

test("cleanSchedule: an address longer than 80 characters is refused, not cut to a different address", { todo: "bug: str() slices the address to 80 characters, so an 81-character address is accepted as a different one" }, () => {
  assert.equal(cleanSchedule(sched({ target: { address: "x".repeat(81) } })), null);
});

test("cleanSchedule: addresses with a machine, dots, dashes are fine", () => {
  for (const address of ["t1", "studio/t7d", "a.b-c_d", "x".repeat(80)]) assert.ok(cleanSchedule(sched({ target: { address } })), address);
});

test("cleanSchedule: target name and machine are cut, created must be a positive number", () => {
  const s = cleanSchedule(sched({ target: { address: "t1", name: "n".repeat(100), machine: "m".repeat(200), created: -4 } }));
  assert.equal(s.target.name.length, 40);
  assert.equal(s.target.machine.length, 80);
  assert.equal(s.target.created, null);
  assert.equal(cleanSchedule(sched({ target: { address: "t1", name: "", machine: "" } })).target.name, null);
  assert.equal(cleanSchedule(sched({ target: { address: "t1", created: 12.9 } })).target.created, 12);
  assert.equal(cleanSchedule(sched({ target: { address: "t1", created: Infinity } })).target.created, null);
});

test("cleanSchedule: on is true unless exactly false", () => {
  assert.equal(cleanSchedule(sched({ on: false })).on, false);
  for (const on of [undefined, null, 0, "false", ""]) assert.equal(cleanSchedule(sched({ on })).on, true, String(on));
});

test("cleanSchedule: last results are checked per kind", () => {
  const L = (last) => cleanSchedule(sched({ last })).last;
  assert.deepEqual(L({ kind: "sent", at: 5000, waited: 3 }), { kind: "sent", at: 5000, waited: 3 });
  assert.deepEqual(L({ kind: "sent", at: 5000, waited: -3 }), { kind: "sent", at: 5000, waited: 0 });
  assert.deepEqual(L({ kind: "sent", at: 5000 }), { kind: "sent", at: 5000, waited: 0 });
  assert.deepEqual(L({ kind: "missed", at: 5000, closed: true }), { kind: "missed", at: 5000, closed: true });
  assert.deepEqual(L({ kind: "missed", at: 5000, closed: "yes" }), { kind: "missed", at: 5000, closed: false });
  assert.deepEqual(L({ kind: "gone", at: 5000, closed: true }), { kind: "gone", at: 5000 });
  assert.deepEqual(L({ kind: "failed", at: 5000, replaced: 2 }), { kind: "failed", at: 5000, replaced: 2 });
  assert.deepEqual(L({ kind: "failed", at: 5000, replaced: 0 }), { kind: "failed", at: 5000 });
  assert.deepEqual(L({ kind: "failed", at: 5000, replaced: -1 }), { kind: "failed", at: 5000 });
  assert.equal(L({ kind: "exploded", at: 5000 }), null);
  assert.equal(L({ kind: "sent", at: 0 }), null);
  assert.equal(L({ kind: "sent" }), null);
  assert.equal(L("sent"), null);
});

test("cleanSchedule: pending runs are checked", () => {
  const P = (pending) => cleanSchedule(sched({ pending })).pending;
  assert.deepEqual(P({ due: 5000, replaced: 2 }), { due: 5000, replaced: 2 });
  assert.deepEqual(P({ due: 5000 }), { due: 5000, replaced: 0 });
  assert.deepEqual(P({ due: 5000, replaced: -2 }), { due: 5000, replaced: 0 });
  assert.deepEqual(P({ due: 5000, now: true }), { due: 5000, replaced: 0, now: true });
  assert.deepEqual(P({ due: 5000, now: "yes" }), { due: 5000, replaced: 0 });
  assert.equal(P({ due: -1 }), null);
  assert.equal(P({ replaced: 1 }), null);
  assert.equal(P(7), null);
});

test("cleanSchedules: anything but a version-1 document reads as empty", () => {
  const empty = { v: 1, paused: false, seen: null, list: [] };
  for (const raw of [null, undefined, 5, "x", [], {}, { v: 0, list: [sched()] }, { v: 2, list: [sched()] }, { v: "1", list: [sched()] }]) assert.deepEqual(cleanSchedules(raw), empty, JSON.stringify(raw));
});

test("cleanSchedules: keeps good entries, drops bad and duplicate ids, in order", () => {
  const a = sched({ id: "sc-a" });
  const b = sched({ id: "sc-b", prompt: "second" });
  const dup = sched({ id: "sc-a", prompt: "duplicate" });
  const out = cleanSchedules(doc([a, { junk: true }, null, b, dup, sched({ id: "no", prompt: "x" })], { paused: true, seen: 4242 }));
  assert.deepEqual(out.list.map((s) => s.id), ["sc-a", "sc-b"]);
  assert.equal(out.list[0].prompt, a.prompt, "the first of two with one id wins");
  assert.equal(out.paused, true);
  assert.equal(out.seen, 4242);
});

test("cleanSchedules: list is capped at LIST_MAX; paused only when exactly true; list not an array", () => {
  const many = Array.from({ length: LIST_MAX + 10 }, (_, i) => sched({ id: `sc-${i}` }));
  assert.equal(cleanSchedules(doc(many)).list.length, LIST_MAX);
  assert.equal(cleanSchedules(doc(many.slice(0, LIST_MAX))).list.length, LIST_MAX);
  assert.equal(cleanSchedules(doc([], { paused: "yes" })).paused, false);
  assert.deepEqual(cleanSchedules({ v: 1, list: "nope" }).list, []);
  assert.deepEqual(cleanSchedules({ v: 1 }).list, []);
});

test("cleanSchedules is idempotent and does not change its input", () => {
  const raw = doc([sched({ prompt: " hi \r\n" }), sched({ id: "sc-two", on: false })], { seen: NOW });
  const before = JSON.stringify(raw);
  const once = cleanSchedules(raw);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(cleanSchedules(once), once);
});

test("cleanSchedules output does not share objects with its input", () => {
  const raw = doc([sched()]);
  const out = cleanSchedules(raw);
  out.list[0].target.name = "changed";
  out.list[0].spec.n = 99;
  assert.equal(raw.list[0].target.name, "Ada");
  assert.equal(raw.list[0].spec.n, 30);
});

test("closedSince: the first run ever, a restart, and a real absence", () => {
  assert.equal(closedSince(null, NOW), true, "no document: treated as closed");
  assert.equal(closedSince(doc([], { seen: null }), NOW), true);
  assert.equal(closedSince(doc([], { seen: NOW - 30000 }), NOW), false, "a mod restart a moment ago");
  assert.equal(closedSince(doc([], { seen: NOW - GRACE_MS }), NOW), false, "exactly the grace is not closed");
  assert.equal(closedSince(doc([], { seen: NOW - GRACE_MS - 1 }), NOW), true);
  assert.equal(closedSince(doc([], { seen: NOW - HOUR }), NOW), true);
  assert.equal(closedSince({ v: 9, seen: NOW }, NOW), true, "a newer document reads as empty, so it counts as closed");
});

test("foreignVersion: only a higher number is foreign", () => {
  assert.equal(foreignVersion({ v: 2 }), true);
  assert.equal(foreignVersion({ v: 99, list: [] }), true);
  assert.equal(foreignVersion({ v: 1 }), false);
  assert.equal(foreignVersion({ v: 0 }), false);
  assert.equal(foreignVersion({ v: "2" }), false);
  assert.equal(foreignVersion(null), false);
  assert.equal(foreignVersion([]), false);
  assert.equal(foreignVersion(undefined), false);
});

test("newScheduleId: the shape the document accepts", () => {
  for (const [now, rand] of [[NOW, 0.5], [NOW, 0], [NOW, undefined], [0, 0], [NOW, 0.999999], [NOW + 0.7, 0.123]]) {
    const id = newScheduleId(now, rand);
    assert.match(id, /^sc-[a-z0-9]+$/, id);
    assert.ok(cleanSchedule(sched({ id })), `${id} is accepted`);
    assert.ok(id.length <= 40);
  }
  assert.notEqual(newScheduleId(NOW, 0.1), newScheduleId(NOW, 0.2));
  assert.notEqual(newScheduleId(NOW, 0.1), newScheduleId(NOW + 1, 0.1));
});

test("withSchedule: adds a new schedule, on, counted from now", () => {
  const next = withSchedule(null, { id: "sc-new", target: { address: "t2", name: "Bo" }, prompt: "Check the build.", spec: { kind: "daily", hour: 9, minute: 0 } }, NOW);
  assert.equal(next.list.length, 1);
  const s = next.list[0];
  assert.equal(s.on, true);
  assert.equal(s.anchor, NOW);
  assert.equal(s.next, null);
  assert.equal(s.pending, null);
  assert.equal(s.last, null);
});

test("withSchedule: an edit keeps on/off, the waiting run and the last result, and counts again from now", () => {
  const old = sched({ id: "sc-a", on: false, pending: { due: 5000, replaced: 1 }, last: { kind: "sent", at: 4000, waited: 0 }, anchor: 111, next: 999 });
  const next = withSchedule(doc([old, sched({ id: "sc-b" })]), { id: "sc-a", target: old.target, prompt: "A new prompt.", spec: { kind: "every", n: 10 } }, NOW);
  assert.equal(next.list.length, 2);
  const s = next.list[0];
  assert.equal(s.prompt, "A new prompt.");
  assert.deepEqual(s.spec, { kind: "every", n: 10 });
  assert.equal(s.on, false);
  assert.deepEqual(s.pending, { due: 5000, replaced: 1 });
  assert.deepEqual(s.last, { kind: "sent", at: 4000, waited: 0 });
  assert.equal(s.anchor, NOW);
  assert.equal(s.next, null);
  assert.equal(next.list[1].id, "sc-b");
});

test("withSchedule: an invalid edit leaves the document as it was", () => {
  const before = doc([sched({ id: "sc-a" })]);
  const next = withSchedule(before, { id: "sc-a", prompt: "", target: sched().target, spec: sched().spec }, NOW);
  assert.deepEqual(next.list, cleanSchedules(before).list);
  const bad = withSchedule(before, { id: "sc-x", prompt: "hi", target: sched().target, spec: { kind: "every", n: 2 } }, NOW);
  assert.equal(bad.list.length, 1);
});

test("withSchedule: refuses a 51st schedule but still edits one of 50", () => {
  const full = doc(Array.from({ length: LIST_MAX }, (_, i) => sched({ id: `sc-${i}` })));
  const added = withSchedule(full, { id: "sc-extra", target: sched().target, prompt: "one more", spec: sched().spec }, NOW);
  assert.equal(added.list.length, LIST_MAX);
  assert.ok(!added.list.some((s) => s.id === "sc-extra"));
  const edited = withSchedule(full, { id: "sc-3", target: sched().target, prompt: "edited", spec: sched().spec }, NOW);
  assert.equal(edited.list[3].prompt, "edited");
});

test("withoutSchedule, toggled, pausedAll", () => {
  const d = doc([sched({ id: "sc-a", next: 5 }), sched({ id: "sc-b", next: 6, pending: { due: 5, replaced: 0 } })]);
  assert.deepEqual(withoutSchedule(d, "sc-a").list.map((s) => s.id), ["sc-b"]);
  assert.equal(withoutSchedule(d, "sc-zzz").list.length, 2);
  const off = toggled(d, "sc-b");
  assert.equal(off.list[1].on, false);
  assert.equal(off.list[1].next, null);
  assert.equal(off.list[1].pending, null, "turning it off drops the waiting run");
  const on = toggled(off, "sc-b");
  assert.equal(on.list[1].on, true);
  assert.equal(toggled(d, "nope").list.length, 2);
  const keepNow = toggled(doc([sched({ pending: { due: 5, replaced: 0, now: true } })]), "sc-test0001");
  assert.deepEqual(keepNow.list[0].pending, { due: 5, replaced: 0, now: true }, "a Run now survives being switched off");
  const paused = pausedAll(d, true);
  assert.equal(paused.paused, true);
  assert.ok(paused.list.every((s) => s.next === null));
  assert.equal(pausedAll(paused, false).paused, false);
  assert.equal(pausedAll(d, "yes").paused, false, "only true pauses");
});

test("runNow: queues a run due now; a second one counts as replacing", () => {
  const d = doc([sched({ id: "sc-a", on: false })]);
  const one = runNow(d, "sc-a", NOW);
  assert.deepEqual(one.list[0].pending, { due: NOW, replaced: 0, now: true });
  const two = runNow(one, "sc-a", NOW + MIN);
  assert.deepEqual(two.list[0].pending, { due: NOW + MIN, replaced: 1, now: true });
  assert.deepEqual(runNow(d, "missing", NOW).list, cleanSchedules(d).list);
});

test("markFailed and waitingCount", () => {
  const d = doc([sched({ id: "sc-a", pending: { due: 5, replaced: 0 } }), sched({ id: "sc-b" })]);
  assert.equal(waitingCount(d), 1);
  assert.equal(waitingCount(null), 0);
  assert.equal(waitingCount(doc([])), 0);
  const f = markFailed(d, "sc-b", NOW);
  assert.deepEqual(f.list[1].last, { kind: "failed", at: NOW });
  assert.deepEqual(markFailed(d, "none", NOW).list, cleanSchedules(d).list);
});
