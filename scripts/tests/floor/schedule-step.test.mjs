import { test } from "node:test";
import assert from "node:assert/strict";
import { stepSchedules, resolveTarget, isIdle, cleanSchedules, GRACE_MS } from "../../../mods/office/src/schedule.js";
import { sched, doc, desk, iso, MIN, HOUR } from "./fixtures.mjs";

const T0 = iso("2025-06-11T10:00:00Z");
const every = (n = 30, extra = {}) => sched({ spec: { kind: "every", n }, anchor: T0, ...extra });
const one = (r) => r.doc.list[0];

test("isIdle: idle and done deliver, a shell only at its prompt, the rest wait", () => {
  assert.equal(isIdle(desk("t1", { status: "idle" })), true);
  assert.equal(isIdle(desk("t1", { status: "done" })), true);
  assert.equal(isIdle(desk("t1", { status: "working" })), false);
  assert.equal(isIdle(desk("t1", { status: "blocked" })), false, "typing into a question would answer it");
  assert.equal(isIdle(desk("t1", { status: "unsure" })), false);
  assert.equal(isIdle(desk("t1", { status: "shell", shell: true })), true);
  assert.equal(isIdle(desk("t1", { status: "shell", shell: false })), false, "a command is running");
  assert.equal(isIdle(desk("t1", { status: "shell" })), false);
  assert.equal(isIdle(desk("t1", { status: undefined })), false);
  assert.equal(isIdle(null), false);
  assert.equal(isIdle(undefined), false);
});

test("resolveTarget: the address with a matching creation time", () => {
  const d = desk("t1", { created: 1000 });
  const r = resolveTarget({ address: "t1", created: 1000, name: "Ada" }, [d]);
  assert.equal(r.desk, d);
  assert.equal(r.rebind, false);
});

test("resolveTarget: no creation time on either side still matches the address", () => {
  const d = desk("t1", { created: null });
  assert.equal(resolveTarget({ address: "t1", created: 1000, name: "Ada" }, [d]).rebind, false);
  assert.equal(resolveTarget({ address: "t1", created: null, name: "Ada" }, [desk("t1", { created: 7 })]).rebind, false);
});

test("resolveTarget: the address is back on a different terminal (a wiped core): the name takes over", () => {
  const reused = desk("t1", { created: 5000, name: "Gus" });
  const real = desk("t4", { created: 6000, name: "Ada" });
  const r = resolveTarget({ address: "t1", created: 1000, name: "Ada", machine: null }, [reused, real]);
  assert.equal(r.desk, real);
  assert.equal(r.rebind, true);
});

test("resolveTarget: the address is gone, one desk of that name on that machine takes over", () => {
  const r = resolveTarget({ address: "t9", created: 1, name: "Ada", machine: null }, [desk("t1"), desk("t2", { name: "Bo" })]);
  assert.equal(r.desk.address, "t1");
  assert.equal(r.rebind, true);
});

test("resolveTarget: two desks with the name, or none, or a different machine: nothing is sent", () => {
  const t = { address: "t9", created: 1, name: "Ada", machine: null };
  assert.equal(resolveTarget(t, [desk("t1"), desk("t2")]), null, "two named Ada");
  assert.equal(resolveTarget(t, [desk("t2", { name: "Bo" })]), null);
  assert.equal(resolveTarget(t, [desk("t1", { machine: "studio" })]), null, "same name, other machine");
  assert.equal(resolveTarget({ ...t, machine: "studio" }, [desk("studio/t1", { machine: "studio" })]).desk.address, "studio/t1");
  assert.equal(resolveTarget({ ...t, machine: "studio" }, [desk("t1")]), null);
  assert.equal(resolveTarget({ ...t, name: null }, [desk("t1")]), null, "no name, no fallback");
  assert.equal(resolveTarget(t, []), null);
  assert.equal(resolveTarget(t, null), null);
  assert.equal(resolveTarget(null, [desk("t1")]), null);
  assert.equal(resolveTarget(undefined, undefined), null);
});

test("resolveTarget: the address match is not counted twice as a named match", () => {
  // The address exists but is a different terminal (created differs) and is also named Ada: still one other Ada.
  const stale = desk("t1", { created: 9, name: "Ada" });
  const other = desk("t2", { created: 8, name: "Ada" });
  const r = resolveTarget({ address: "t1", created: 1000, name: "Ada", machine: null }, [stale, other]);
  assert.equal(r.desk, other);
  assert.equal(r.rebind, true);
});

test("stepSchedules: an empty or missing document does nothing", () => {
  for (const input of [null, undefined, {}, doc([])]) {
    const r = stepSchedules(input, T0, []);
    assert.deepEqual(r.sends, []);
    assert.equal(r.doc.list.length, 0);
    assert.equal(r.doc.seen, null, "no list: `seen` is not written");
  }
});

test("stepSchedules: the first step counts the next run from now and sends nothing", () => {
  const r = stepSchedules(doc([every(30, { anchor: T0 })]), T0 + 5 * MIN, [desk("t1")]);
  assert.deepEqual(r.sends, []);
  assert.equal(one(r).next, T0 + 30 * MIN);
  assert.equal(r.changed, true);
  assert.equal(r.doc.seen, T0 + 5 * MIN);
});

test("stepSchedules: due and the desk is idle: sent once, with the prompt", () => {
  const d = doc([every(30, { next: T0 + 30 * MIN })]);
  const r = stepSchedules(d, T0 + 30 * MIN, [desk("t1")]);
  assert.deepEqual(r.sends, [{ id: "sc-test0001", address: "t1", text: "Summarize what changed overnight." }]);
  assert.deepEqual(one(r).last, { kind: "sent", at: T0 + 30 * MIN, waited: 0 });
  assert.equal(one(r).pending, null);
  assert.equal(one(r).next, T0 + 60 * MIN);
  // The next tick must not send again.
  const again = stepSchedules(r.doc, T0 + 30 * MIN + 10000, [desk("t1")]);
  assert.deepEqual(again.sends, []);
});

test("stepSchedules: due while the desk is working: waits, then sends when idle and says how long it waited", () => {
  let r = stepSchedules(doc([every(30, { next: T0 + 30 * MIN })]), T0 + 30 * MIN, [desk("t1", { status: "working" })]);
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).pending, { due: T0 + 30 * MIN, replaced: 0 });
  r = stepSchedules(r.doc, T0 + 40 * MIN, [desk("t1", { status: "blocked" })]);
  assert.deepEqual(r.sends, [], "blocked still waits");
  assert.ok(one(r).pending);
  r = stepSchedules(r.doc, T0 + 47 * MIN + 30000, [desk("t1", { status: "done" })]);
  assert.equal(r.sends.length, 1);
  assert.deepEqual(one(r).last, { kind: "sent", at: T0 + 47 * MIN + 30000, waited: 17 });
  assert.equal(one(r).pending, null);
});

test("stepSchedules: a run still waiting when the next comes due is replaced, and that is counted and reported", () => {
  let r = stepSchedules(doc([every(10, { next: T0 + 10 * MIN })]), T0 + 10 * MIN, [desk("t1", { status: "working" })]);
  r = stepSchedules(r.doc, T0 + 20 * MIN, [desk("t1", { status: "working" })]);
  assert.deepEqual(one(r).pending, { due: T0 + 20 * MIN, replaced: 1 });
  r = stepSchedules(r.doc, T0 + 30 * MIN, [desk("t1", { status: "working" })]);
  assert.deepEqual(one(r).pending, { due: T0 + 30 * MIN, replaced: 2 });
  r = stepSchedules(r.doc, T0 + 31 * MIN, [desk("t1")]);
  assert.equal(r.sends.length, 1, "only one prompt goes out, however many were missed");
  assert.deepEqual(one(r).last, { kind: "sent", at: T0 + 31 * MIN, waited: 1, replaced: 2 });
});

test("stepSchedules: late by more than the grace is missed, and the next run counts from now", () => {
  const now = T0 + 30 * MIN + GRACE_MS + 1;
  const r = stepSchedules(doc([every(30, { next: T0 + 30 * MIN })]), now, [desk("t1")]);
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).last, { kind: "missed", at: T0 + 30 * MIN, closed: false });
  assert.equal(one(r).pending, null);
  assert.equal(one(r).next, T0 + 60 * MIN);
});

test("stepSchedules: exactly the grace late is still sent", () => {
  const r = stepSchedules(doc([every(30, { next: T0 + 30 * MIN })]), T0 + 30 * MIN + GRACE_MS, [desk("t1")]);
  assert.equal(r.sends.length, 1);
});

test("stepSchedules: after a long absence there is no catch-up: one missed, one next run, nothing sent", () => {
  const r = stepSchedules(doc([every(5, { next: T0 + 5 * MIN })]), T0 + 10 * HOUR, [desk("t1")], { first: true });
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).last, { kind: "missed", at: T0 + 5 * MIN, closed: true });
  assert.ok(one(r).next > T0 + 10 * HOUR);
  assert.ok(one(r).next <= T0 + 10 * HOUR + 5 * MIN);
});

test("stepSchedules: first tick: a run waiting from before is missed while closed, not sent", () => {
  const d = doc([every(30, { next: T0 + 30 * MIN, pending: { due: T0 + 10 * MIN, replaced: 3 } })]);
  const r = stepSchedules(d, T0 + 15 * MIN, [desk("t1")], { first: true });
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).last, { kind: "missed", at: T0 + 10 * MIN, closed: true });
  assert.equal(one(r).pending, null);
});

test("stepSchedules: not the first tick: a waiting run is still sent", () => {
  const d = doc([every(30, { next: T0 + 30 * MIN, pending: { due: T0 + 10 * MIN, replaced: 0 } })]);
  const r = stepSchedules(d, T0 + 15 * MIN, [desk("t1")]);
  assert.equal(r.sends.length, 1);
  assert.equal(one(r).last.waited, 5);
});

test("stepSchedules: off: no next run, a waiting run dropped", () => {
  const d = doc([every(30, { on: false, next: T0 + 30 * MIN, pending: { due: T0, replaced: 0 } })]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1")]);
  assert.deepEqual(r.sends, []);
  assert.equal(one(r).next, null);
  assert.equal(one(r).pending, null);
});

test("stepSchedules: Pause all stops every schedule", () => {
  const d = doc([every(30, { next: T0 + 30 * MIN }), every(30, { id: "sc-two", next: T0 + 30 * MIN })], { paused: true });
  const r = stepSchedules(d, T0 + 30 * MIN, [desk("t1")]);
  assert.deepEqual(r.sends, []);
  assert.ok(r.doc.list.every((s) => s.next === null && s.pending === null));
  assert.equal(r.doc.paused, true);
});

test("stepSchedules: Run now goes out even when the schedule is off or everything is paused", () => {
  for (const extra of [{ on: false }, { on: true }]) {
    const d = doc([every(30, { ...extra, pending: { due: T0, replaced: 0, now: true } })], { paused: true });
    const r = stepSchedules(d, T0 + 2000, [desk("t1")]);
    assert.equal(r.sends.length, 1, JSON.stringify(extra));
    assert.equal(one(r).next, null);
  }
});

test("stepSchedules: Run now waits for an idle desk, and survives while off", () => {
  const d = doc([every(30, { on: false, pending: { due: T0, replaced: 0, now: true } })]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1", { status: "working" })]);
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).pending, { due: T0, replaced: 0, now: true });
});

test("stepSchedules: the target is gone: dropped, remembered as gone, nothing sent", () => {
  const d = doc([every(30, { next: T0 + MIN, pending: { due: T0, replaced: 2 } })]);
  const r = stepSchedules(d, T0 + 30000, [desk("t5", { name: "Bo" })]);
  assert.deepEqual(r.sends, []);
  assert.deepEqual(one(r).last, { kind: "gone", at: T0 + 30000, replaced: 2 });
  assert.equal(one(r).pending, null);
});

test("stepSchedules: a target closed and opened again under its name is found, and remembered at its new address", () => {
  const d = doc([every(30, { pending: { due: T0, replaced: 0 } })]);
  const r = stepSchedules(d, T0 + MIN, [desk("t8", { created: 7777, name: "Ada" })]);
  assert.deepEqual(r.sends.map((s) => s.address), ["t8"]);
  assert.deepEqual(one(r).target, { address: "t8", created: 7777, name: "Ada", machine: null });
});

test("stepSchedules: a renamed desk updates the stored name when its address still matches", () => {
  const d = doc([every(30, { pending: { due: T0, replaced: 0 } })]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1", { name: "Ada (docs)" })]);
  assert.equal(one(r).target.name, "Ada (docs)");
  assert.equal(r.sends.length, 1);
});

test("stepSchedules: two desks with the name and the address gone: nothing is guessed", () => {
  const d = doc([every(30, { target: { address: "t9", created: 1, name: "Ada", machine: null }, pending: { due: T0, replaced: 0 } })]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1"), desk("t2")]);
  assert.deepEqual(r.sends, []);
  assert.equal(one(r).last.kind, "gone");
});

test("stepSchedules: a machine that is not ready keeps the run waiting, with no 'gone'", () => {
  const target = { address: "studio/t3", created: 5, name: "Bo", machine: "studio" };
  const d = doc([every(30, { target, pending: { due: T0, replaced: 0 } })]);
  const asked = [];
  const r = stepSchedules(d, T0 + MIN, [], { ready: (m) => (asked.push(m), false) });
  assert.deepEqual(asked, ["studio"]);
  assert.deepEqual(r.sends, []);
  assert.ok(one(r).pending);
  assert.equal(one(r).last, null);
  const back = stepSchedules(r.doc, T0 + 2 * MIN, [desk("studio/t3", { created: 5, name: "Bo", machine: "studio" })], { ready: () => true });
  assert.equal(back.sends.length, 1);
});

test("stepSchedules: a machine not ready still lets the next run be counted and the waiting one be replaced", () => {
  const target = { address: "studio/t3", created: 5, name: "Bo", machine: "studio" };
  let r = stepSchedules(doc([every(10, { target, next: T0 + 10 * MIN })]), T0 + 10 * MIN, [], { ready: () => false });
  r = stepSchedules(r.doc, T0 + 20 * MIN, [], { ready: () => false });
  assert.deepEqual(one(r).pending, { due: T0 + 20 * MIN, replaced: 1 });
});

test("stepSchedules: a plain shell receives its prompt only at the prompt", () => {
  const d = doc([every(30, { pending: { due: T0, replaced: 0 } })]);
  assert.equal(stepSchedules(d, T0 + MIN, [desk("t1", { status: "shell", shell: false })]).sends.length, 0);
  assert.equal(stepSchedules(d, T0 + MIN, [desk("t1", { status: "shell", shell: true })]).sends.length, 1);
});

test("stepSchedules: several schedules each get their own send, in list order", () => {
  const d = doc([
    every(30, { id: "sc-a", target: { address: "t1", name: "Ada" }, prompt: "A", pending: { due: T0, replaced: 0 } }),
    every(30, { id: "sc-b", target: { address: "t2", name: "Bo" }, prompt: "B", pending: { due: T0, replaced: 0 } }),
    every(30, { id: "sc-c", target: { address: "t3", name: "Cass" }, prompt: "C", pending: { due: T0, replaced: 0 } }),
  ]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1"), desk("t2", { name: "Bo", status: "working" }), desk("t3", { name: "Cass" })]);
  assert.deepEqual(r.sends.map((s) => [s.id, s.address, s.text]), [["sc-a", "t1", "A"], ["sc-c", "t3", "C"]]);
  assert.ok(r.doc.list[1].pending, "Bo's is still waiting");
});

test("stepSchedules: two schedules for one desk are both sent in the same step (the caller types them in turn)", () => {
  const d = doc([
    every(30, { id: "sc-a", prompt: "A", pending: { due: T0, replaced: 0 } }),
    every(30, { id: "sc-b", prompt: "B", pending: { due: T0, replaced: 0 } }),
  ]);
  const r = stepSchedules(d, T0 + MIN, [desk("t1")]);
  assert.deepEqual(r.sends.map((s) => s.id), ["sc-a", "sc-b"]);
});

test("stepSchedules: `seen` is written at most once a minute, and again when the clock goes back", () => {
  let r = stepSchedules(doc([every(60)]), T0, [desk("t1")]);
  assert.equal(r.doc.seen, T0);
  r = stepSchedules(r.doc, T0 + 59000, [desk("t1")]);
  assert.equal(r.doc.seen, T0);
  assert.equal(r.changed, false, "a quiet tick changes nothing");
  r = stepSchedules(r.doc, T0 + 60000, [desk("t1")]);
  assert.equal(r.doc.seen, T0 + 60000);
  r = stepSchedules(r.doc, T0 - HOUR, [desk("t1")]);
  assert.equal(r.doc.seen, T0 - HOUR, "the clock moved back");
});

test("stepSchedules: a quiet tick reports changed: false", () => {
  const r1 = stepSchedules(doc([every(60)]), T0, [desk("t1")]);
  const r2 = stepSchedules(r1.doc, T0 + 1000, [desk("t1")]);
  assert.equal(r2.changed, false);
  assert.deepEqual(r2.doc, r1.doc);
});

test("stepSchedules: does not change its input and cleans junk", () => {
  const raw = doc([every(30, { next: T0 + MIN }), { junk: 1 }]);
  const before = JSON.stringify(raw);
  stepSchedules(raw, T0 + 5 * MIN, [desk("t1")]);
  assert.equal(JSON.stringify(raw), before);
});

test("stepSchedules: a cron schedule due in its minute is sent and the next is the following day", () => {
  const spec = { kind: "daily", hour: 9, minute: 0 };
  const due = iso("2025-06-12T09:00:00");
  const s = sched({ spec, anchor: T0, next: due });
  const r = stepSchedules(doc([s]), due + 20000, [desk("t1")]);
  assert.equal(r.sends.length, 1);
  assert.ok(one(r).next > due);
});

test("stepSchedules: a malformed desk list is tolerated", () => {
  const d = doc([every(30, { pending: { due: T0, replaced: 0 } })]);
  assert.equal(stepSchedules(d, T0 + MIN, null).doc.list[0].last.kind, "gone");
  assert.equal(stepSchedules(d, T0 + MIN, undefined).doc.list[0].last.kind, "gone");
});

test("stepSchedules: output is always a clean document", () => {
  const r = stepSchedules(doc([every(30, { next: T0 + MIN, pending: { due: T0, replaced: 1 } })]), T0 + 5 * MIN, [desk("t1", { status: "working" })]);
  assert.deepEqual(cleanSchedules(r.doc), r.doc);
});
