import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanSpec, nextRun, nextRuns, describeSpec, specFromForm, formFromSpec, clock, whenWords,
  resultWords, nextWords, KINDS, KIND_WORDS, EVERY_MIN, EVERY_MAX, DAYS,
} from "../../../mods/office/src/schedule.js";
import { withTZ, iso, MIN, HOUR, DAY, sched } from "./fixtures.mjs";

test("KINDS and KIND_WORDS agree", () => {
  assert.deepEqual(KINDS, ["every", "hourly", "daily", "weekdays", "weekly", "cron"]);
  for (const k of KINDS) assert.equal(typeof KIND_WORDS[k], "string", k);
  assert.equal(Object.keys(KIND_WORDS).length, KINDS.length);
});

test("cleanSpec: every, at its limits", () => {
  assert.deepEqual(cleanSpec({ kind: "every", n: EVERY_MIN }), { kind: "every", n: 5 });
  assert.deepEqual(cleanSpec({ kind: "every", n: EVERY_MAX }), { kind: "every", n: 1440 });
  assert.equal(cleanSpec({ kind: "every", n: EVERY_MIN - 1 }), null);
  assert.equal(cleanSpec({ kind: "every", n: EVERY_MAX + 1 }), null);
  assert.equal(cleanSpec({ kind: "every", n: 7.5 }), null);
  assert.equal(cleanSpec({ kind: "every", n: "30" }), null, "a string is not a number");
  assert.equal(cleanSpec({ kind: "every" }), null);
  assert.equal(cleanSpec({ kind: "every", n: NaN }), null);
});

test("cleanSpec: only the fields a kind uses are kept", () => {
  assert.deepEqual(cleanSpec({ kind: "hourly", minute: 5, hour: 3, day: 2, junk: 1 }), { kind: "hourly", minute: 5 });
  assert.deepEqual(cleanSpec({ kind: "daily", hour: 9, minute: 0, day: 2 }), { kind: "daily", hour: 9, minute: 0 });
  assert.deepEqual(cleanSpec({ kind: "weekdays", hour: 9, minute: 0, n: 3 }), { kind: "weekdays", hour: 9, minute: 0 });
  assert.deepEqual(cleanSpec({ kind: "weekly", hour: 9, minute: 0, day: 6 }), { kind: "weekly", day: 6, hour: 9, minute: 0 });
  assert.deepEqual(cleanSpec({ kind: "cron", cron: " 0  9 * * 1 ", hour: 4 }), { kind: "cron", cron: "0 9 * * 1" });
});

test("cleanSpec: out-of-range and wrong-type fields refuse the whole spec", () => {
  const ref = { kind: "weekly", day: 1, hour: 9, minute: 0 };
  assert.ok(cleanSpec(ref));
  for (const patch of [{ day: 7 }, { day: -1 }, { day: 1.5 }, { day: "1" }, { hour: 24 }, { hour: -1 }, { minute: 60 }, { minute: -1 }, { minute: "0" }, { hour: null }]) {
    assert.equal(cleanSpec({ ...ref, ...patch }), null, JSON.stringify(patch));
  }
  assert.equal(cleanSpec({ kind: "hourly", minute: 60 }), null);
  assert.equal(cleanSpec({ kind: "cron", cron: "61 * * * *" }), null);
  assert.equal(cleanSpec({ kind: "cron" }), null);
});

test("cleanSpec: not a spec", () => {
  for (const v of [null, undefined, 0, "daily", [], [{ kind: "daily" }], {}, { kind: "yearly" }, { kind: 3 }]) assert.equal(cleanSpec(v), null, String(JSON.stringify(v)));
});

test("nextRun: every N counts real minutes from the anchor", () => {
  const anchor = iso("2025-06-10T08:00:00Z");
  const spec = { kind: "every", n: 30 };
  assert.equal(nextRun(spec, anchor, anchor), anchor + 30 * MIN, "strictly after the anchor itself");
  assert.equal(nextRun(spec, anchor + 29 * MIN + 59999, anchor), anchor + 30 * MIN);
  assert.equal(nextRun(spec, anchor + 30 * MIN, anchor), anchor + 60 * MIN, "strictly after a run");
  assert.equal(nextRun(spec, anchor + 7 * HOUR + 5 * MIN, anchor), anchor + 7 * HOUR + 30 * MIN, "no drift: stays on the anchor's grid");
});

test("nextRun: every N before its anchor waits for the anchor", () => {
  const anchor = iso("2025-06-10T08:00:00Z");
  assert.equal(nextRun({ kind: "every", n: 5 }, anchor - HOUR, anchor), anchor);
});

test("nextRun: every N without a usable anchor counts from `after`", () => {
  const after = iso("2025-06-10T08:00:00Z");
  for (const anchor of [undefined, null, 0, -5, NaN, "x"]) assert.equal(nextRun({ kind: "every", n: 10 }, after, anchor), after + 10 * MIN, String(anchor));
});

test("nextRun: every N is not moved by a clock change", () => {
  for (const zone of ["America/New_York", "Europe/London", "Australia/Lord_Howe"]) {
    withTZ(zone, () => {
      const anchor = iso("2025-03-08T00:00:00Z");
      const runs = nextRuns({ kind: "every", n: 60 }, anchor, 80, anchor);
      assert.equal(runs.length, 80);
      for (let i = 0; i < runs.length; i += 1) assert.equal(runs[i], anchor + (i + 1) * HOUR, `${zone} run ${i}`);
    });
  }
});

test("nextRun: presets in a zone with no clock change (UTC)", () => {
  withTZ("UTC", () => {
    const after = iso("2025-06-11T10:07:00Z"); // a Wednesday
    assert.equal(nextRun({ kind: "hourly", minute: 5 }, after), iso("2025-06-11T11:05:00Z"));
    assert.equal(nextRun({ kind: "hourly", minute: 7 }, after), iso("2025-06-11T11:07:00Z"), "strictly after");
    assert.equal(nextRun({ kind: "daily", hour: 9, minute: 0 }, after), iso("2025-06-12T09:00:00Z"));
    assert.equal(nextRun({ kind: "daily", hour: 23, minute: 59 }, after), iso("2025-06-11T23:59:00Z"));
    assert.equal(nextRun({ kind: "weekdays", hour: 9, minute: 0 }, after), iso("2025-06-12T09:00:00Z"));
    assert.equal(nextRun({ kind: "weekly", day: 1, hour: 9, minute: 0 }, after), iso("2025-06-16T09:00:00Z"), "the next Monday");
    assert.equal(nextRun({ kind: "weekly", day: 3, hour: 11, minute: 0 }, after), iso("2025-06-11T11:00:00Z"), "today, still ahead");
    assert.equal(nextRun({ kind: "weekly", day: 3, hour: 10, minute: 0 }, after), iso("2025-06-18T10:00:00Z"), "today, passed: a week on");
    assert.equal(nextRun({ kind: "cron", cron: "0 0 1 * *" }, after), iso("2025-07-01T00:00:00Z"));
  });
});

test("nextRun: weekdays skip Saturday and Sunday", () => {
  withTZ("UTC", () => {
    const spec = { kind: "weekdays", hour: 9, minute: 0 };
    const fri = iso("2025-06-13T09:00:00Z");
    assert.equal(nextRun(spec, fri), iso("2025-06-16T09:00:00Z"));
    const runs = nextRuns(spec, iso("2025-06-12T00:00:00Z"), 7);
    assert.deepEqual(runs.map((t) => new Date(t).getUTCDay()), [4, 5, 1, 2, 3, 4, 5]);
  });
});

test("nextRun: weekly on Sunday (0) and Saturday (6)", () => {
  withTZ("UTC", () => {
    const after = iso("2025-06-11T00:00:00Z"); // Wednesday
    assert.equal(new Date(nextRun({ kind: "weekly", day: 0, hour: 8, minute: 0 }, after)).getUTCDay(), 0);
    assert.equal(new Date(nextRun({ kind: "weekly", day: 6, hour: 8, minute: 0 }, after)).getUTCDay(), 6);
  });
});

test("nextRun: a daily time in a skipped spring hour runs once at the change; in a repeated autumn hour, once", () => {
  withTZ("America/New_York", () => {
    const spec = { kind: "daily", hour: 2, minute: 30 };
    const runs = nextRuns(spec, iso("2025-03-07T12:00:00Z"), 4);
    assert.deepEqual(runs.map((t) => new Date(t).toISOString()), ["2025-03-08T07:30:00.000Z", "2025-03-09T07:00:00.000Z", "2025-03-10T06:30:00.000Z", "2025-03-11T06:30:00.000Z"]);
    const fall = nextRuns({ kind: "daily", hour: 1, minute: 30 }, iso("2025-11-01T12:00:00Z"), 3);
    assert.deepEqual(fall.map((t) => new Date(t).toISOString()), ["2025-11-02T05:30:00.000Z", "2025-11-03T06:30:00.000Z", "2025-11-04T06:30:00.000Z"]);
  });
  withTZ("Europe/London", () => {
    const runs = nextRuns({ kind: "weekdays", hour: 1, minute: 30 }, iso("2025-03-27T12:00:00Z"), 4);
    // Fri 28, Mon 31 are weekdays; Sunday the 30th is not. Nothing runs in the gap on a Sunday.
    assert.deepEqual(runs.map((t) => new Date(t).toISOString()), ["2025-03-28T01:30:00.000Z", "2025-03-31T00:30:00.000Z", "2025-04-01T00:30:00.000Z", "2025-04-02T00:30:00.000Z"]);
  });
});

test("nextRun: a weekly run on the gap day lands after the change", () => {
  withTZ("America/New_York", () => {
    const spec = { kind: "weekly", day: 0, hour: 2, minute: 15 }; // Sundays 02:15, and 9 March 2025 is a Sunday
    assert.equal(nextRun(spec, iso("2025-03-03T00:00:00Z")), iso("2025-03-09T07:00:00Z"));
  });
});

test("nextRun: invalid spec is null", () => {
  assert.equal(nextRun({ kind: "every", n: 1 }, 0), null);
  assert.equal(nextRun(null, 0), null);
  assert.equal(nextRun({ kind: "cron", cron: "0 0 31 2 *" }, Date.now()), null, "valid but never runs");
});

test("nextRuns: count, stopping early, increasing, and default of three", () => {
  withTZ("UTC", () => {
    const spec = { kind: "daily", hour: 9, minute: 0 };
    const a = nextRuns(spec, iso("2025-06-10T00:00:00Z"));
    assert.equal(a.length, 3);
    assert.ok(a.every((t, i) => i === 0 || t - a[i - 1] === DAY));
    assert.deepEqual(nextRuns(spec, 0, 0), []);
    assert.deepEqual(nextRuns(null, 0, 5), []);
    assert.equal(nextRuns({ kind: "cron", cron: "0 0 29 2 *" }, iso("2027-06-01T00:00:00Z"), 3).length, 3, "leap days, four years apart");
  });
});

test("clock: hours unpadded, minutes padded", () => {
  assert.equal(clock(9, 0), "9:00");
  assert.equal(clock(0, 5), "0:05");
  assert.equal(clock(23, 59), "23:59");
});

test("describeSpec: every preset in words", () => {
  assert.equal(describeSpec({ kind: "every", n: 30 }), "Every 30 minutes");
  assert.equal(describeSpec({ kind: "hourly", minute: 5 }), "Every hour at :05");
  assert.equal(describeSpec({ kind: "hourly", minute: 0 }), "Every hour at :00");
  assert.equal(describeSpec({ kind: "daily", hour: 7, minute: 30 }), "Daily at 7:30");
  assert.equal(describeSpec({ kind: "weekdays", hour: 9, minute: 0 }), "Weekdays at 9:00");
  assert.equal(describeSpec({ kind: "weekly", day: 0, hour: 18, minute: 0 }), "Weekly on Sunday at 18:00");
  assert.equal(describeSpec({ kind: "weekly", day: 6, hour: 8, minute: 15 }), "Weekly on Saturday at 8:15");
  assert.equal(describeSpec({ kind: "cron", cron: "*/10 9-17 * * 1-5" }), "Cron */10 9-17 * * 1-5");
  assert.equal(describeSpec({ kind: "every", n: 1 }), "Not a valid schedule");
  assert.equal(describeSpec(null), "Not a valid schedule");
  assert.equal(DAYS.length, 7);
});

test("specFromForm: every", () => {
  assert.deepEqual(specFromForm({ kind: "every", every: "30" }), { spec: { kind: "every", n: 30 } });
  assert.deepEqual(specFromForm({ kind: "every", every: " 5 " }), { spec: { kind: "every", n: 5 } });
  assert.deepEqual(specFromForm({ kind: "every", every: 1440 }), { spec: { kind: "every", n: 1440 } });
  assert.match(specFromForm({ kind: "every", every: "4" }).error, /At least every 5/);
  assert.match(specFromForm({ kind: "every", every: "1441" }).error, /At most every 1440/);
  for (const bad of ["", "abc", "1.5", "-5", "5m", "0x10", undefined, null]) assert.match(specFromForm({ kind: "every", every: bad }).error, /whole number/, String(bad));
});

test("specFromForm: hourly minute, with or without the colon", () => {
  assert.deepEqual(specFromForm({ kind: "hourly", minute: ":05" }), { spec: { kind: "hourly", minute: 5 } });
  assert.deepEqual(specFromForm({ kind: "hourly", minute: "5" }), { spec: { kind: "hourly", minute: 5 } });
  assert.deepEqual(specFromForm({ kind: "hourly", minute: "59" }), { spec: { kind: "hourly", minute: 59 } });
  assert.deepEqual(specFromForm({ kind: "hourly", minute: 0 }), { spec: { kind: "hourly", minute: 0 } });
  for (const bad of ["60", "", "abc", ":", "-1", "1:5", "123"]) assert.ok(specFromForm({ kind: "hourly", minute: bad }).error, bad);
});

test("specFromForm: times of day", () => {
  assert.deepEqual(specFromForm({ kind: "daily", time: "9:00" }), { spec: { kind: "daily", hour: 9, minute: 0 } });
  assert.deepEqual(specFromForm({ kind: "daily", time: "09:05" }), { spec: { kind: "daily", hour: 9, minute: 5 } });
  assert.deepEqual(specFromForm({ kind: "daily", time: "17" }), { spec: { kind: "daily", hour: 17, minute: 0 } }, "an hour alone means :00");
  assert.deepEqual(specFromForm({ kind: "daily", time: "23:59" }), { spec: { kind: "daily", hour: 23, minute: 59 } });
  assert.deepEqual(specFromForm({ kind: "daily", time: "0:00" }), { spec: { kind: "daily", hour: 0, minute: 0 } });
  assert.deepEqual(specFromForm({ kind: "weekdays", time: " 8:30 " }), { spec: { kind: "weekdays", hour: 8, minute: 30 } });
  for (const bad of ["24:00", "9:60", "9:5", "9am", "", "abc", "9:00:00", "-1:00", undefined]) assert.match(specFromForm({ kind: "daily", time: bad }).error, /HH:MM/, String(bad));
});

test("specFromForm: weekly needs a day from 0 to 6", () => {
  assert.deepEqual(specFromForm({ kind: "weekly", time: "9:00", day: 0 }), { spec: { kind: "weekly", hour: 9, minute: 0, day: 0 } });
  assert.deepEqual(specFromForm({ kind: "weekly", time: "9:00", day: 6 }), { spec: { kind: "weekly", hour: 9, minute: 0, day: 6 } });
  for (const day of [7, -1, "1", undefined, null, 1.5]) assert.equal(specFromForm({ kind: "weekly", time: "9:00", day }).error, "Pick a day", String(day));
});

test("specFromForm: cron is checked and must run sometime", () => {
  assert.deepEqual(specFromForm({ kind: "cron", cron: " */5   * * * * " }), { spec: { kind: "cron", cron: "*/5 * * * *" } });
  assert.match(specFromForm({ kind: "cron", cron: "* * *" }).error, /Five fields/);
  assert.equal(specFromForm({ kind: "cron", cron: "0 0 31 2 *" }).error, "That line never runs");
});

test("specFromForm: unknown or missing kind is daily; no form at all is daily and asks for a time", () => {
  assert.deepEqual(specFromForm({ time: "7:00" }), { spec: { kind: "daily", hour: 7, minute: 0 } });
  assert.deepEqual(specFromForm({ kind: "monthly", time: "7:00" }), { spec: { kind: "daily", hour: 7, minute: 0 } });
  assert.match(specFromForm(undefined).error, /HH:MM/);
  assert.match(specFromForm(null).error, /HH:MM/);
});

test("specFromForm output always survives cleanSpec", () => {
  const forms = [
    { kind: "every", every: "45" }, { kind: "hourly", minute: ":15" }, { kind: "daily", time: "6:45" }, { kind: "weekdays", time: "12:00" },
    { kind: "weekly", time: "20:20", day: 4 }, { kind: "cron", cron: "5 4 * * sun" },
  ];
  for (const f of forms) {
    const r = specFromForm(f);
    assert.ok(r.spec, JSON.stringify(f));
    assert.deepEqual(cleanSpec(r.spec), r.spec);
  }
});

test("formFromSpec: the boxes for each kind, and back again", () => {
  const specs = [
    { kind: "every", n: 45 }, { kind: "hourly", minute: 15 }, { kind: "daily", hour: 6, minute: 45 }, { kind: "weekdays", hour: 12, minute: 0 },
    { kind: "weekly", hour: 20, minute: 20, day: 4 }, { kind: "cron", cron: "5 4 * * sun" },
  ];
  for (const spec of specs) {
    const form = formFromSpec(spec);
    assert.equal(form.kind, spec.kind);
    assert.deepEqual(specFromForm(form).spec, spec, `${spec.kind} round trip`);
  }
  assert.equal(formFromSpec({ kind: "every", n: 45 }).every, "45");
  assert.equal(formFromSpec({ kind: "hourly", minute: 5 }).minute, ":05");
});

test("formFromSpec: an unreadable spec opens as weekdays at 9:00", () => {
  const f = formFromSpec({ kind: "every", n: 1 });
  assert.equal(f.kind, "weekdays");
  assert.equal(f.time, "9:00");
  assert.equal(f.cron, "0 9 * * 1-5");
  assert.equal(formFromSpec(undefined).kind, "weekdays");
});

test("whenWords: today, tomorrow, yesterday, weekday, date", () => {
  withTZ("UTC", () => {
    const now = iso("2025-06-11T10:00:00Z"); // Wednesday
    assert.equal(whenWords(iso("2025-06-11T09:00:00Z"), now), "today 9:00");
    assert.equal(whenWords(iso("2025-06-11T23:59:00Z"), now), "today 23:59");
    assert.equal(whenWords(iso("2025-06-12T00:00:00Z"), now), "tomorrow 0:00");
    assert.equal(whenWords(iso("2025-06-10T09:05:00Z"), now), "yesterday 9:05");
    assert.equal(whenWords(iso("2025-06-14T09:00:00Z"), now), "Sat 9:00", "within a week ahead: the weekday");
    assert.equal(whenWords(iso("2025-06-17T08:00:00Z"), now), "Tue 8:00", "just under six days on");
    assert.equal(whenWords(iso("2025-06-18T09:00:00Z"), now), "18 Jun 9:00", "a week or more: the date");
    assert.equal(whenWords(iso("2025-06-01T09:00:00Z"), now), "1 Jun 9:00", "long ago: the date");
    assert.equal(whenWords(iso("2026-01-02T09:00:00Z"), now), "2 Jan 9:00");
  });
});

test("whenWords: bad times are empty; day names follow the local zone", () => {
  assert.equal(whenWords(null, 0), "");
  assert.equal(whenWords(0, 0), "");
  assert.equal(whenWords(NaN, 0), "");
  assert.equal(whenWords(-5, 0), "");
  withTZ("Pacific/Auckland", () => {
    // 22:00Z on the 10th is 10:00 on the 11th in Auckland (NZST, UTC+12).
    const now = iso("2025-06-10T22:30:00Z");
    assert.equal(whenWords(iso("2025-06-10T22:00:00Z"), now), "today 10:00");
  });
});

test("whenWords: 'tomorrow' is the next calendar day even on a 23-hour day", () => {
  withTZ("America/New_York", () => {
    const now = iso("2025-03-08T20:00:00Z"); // 8 March 15:00 EST
    assert.equal(whenWords(iso("2025-03-09T13:00:00Z"), now), "tomorrow 9:00");
    assert.equal(whenWords(iso("2025-03-10T13:00:00Z"), now), "Mon 9:00");
  });
});

test("resultWords: waiting, with minutes and replaced runs", () => {
  const now = iso("2025-06-11T10:00:00Z");
  assert.deepEqual(resultWords(sched({ pending: { due: now, replaced: 0 } }), now), { text: "waiting for idle", tone: "wait" });
  assert.deepEqual(resultWords(sched({ pending: { due: now - 90 * 1000, replaced: 0 } }), now), { text: "waiting for idle · 1 min", tone: "wait" });
  assert.equal(resultWords(sched({ pending: { due: now - 7 * MIN, replaced: 2 } }), now).text, "waiting for idle · 7 min · 2 replaced");
  assert.equal(resultWords(sched({ pending: { due: now + MIN, replaced: 0 } }), now).text, "waiting for idle", "never negative minutes");
});

test("resultWords: last results", () => {
  withTZ("UTC", () => {
    const now = iso("2025-06-11T10:00:00Z");
    assert.deepEqual(resultWords(sched(), now), { text: "not run yet", tone: "dim" });
    assert.deepEqual(resultWords(sched({ last: { kind: "sent", at: now - HOUR, waited: 0 } }), now), { text: "sent today 9:00", tone: "good" });
    assert.equal(resultWords(sched({ last: { kind: "sent", at: now - HOUR, waited: 1 } }), now).text, "sent today 9:00 · waited 1 min");
    assert.equal(resultWords(sched({ last: { kind: "sent", at: now - HOUR, waited: 12, replaced: 3 } }), now).text, "sent today 9:00 · waited 12 min · 3 replaced");
    assert.deepEqual(resultWords(sched({ last: { kind: "gone", at: now - DAY } }), now), { text: "target gone yesterday 10:00 · nothing sent", tone: "bad" });
    assert.deepEqual(resultWords(sched({ last: { kind: "missed", at: now - HOUR, closed: true } }), now), { text: "missed while closed · today 9:00", tone: "wait" });
    assert.equal(resultWords(sched({ last: { kind: "missed", at: now - HOUR, closed: false } }), now).text, "missed while asleep · today 9:00");
    assert.deepEqual(resultWords(sched({ last: { kind: "failed", at: now - HOUR } }), now), { text: "send failed today 9:00", tone: "bad" });
  });
});

test("nextWords: paused, off, a time, or never", () => {
  withTZ("UTC", () => {
    const now = iso("2025-06-11T10:00:00Z");
    assert.equal(nextWords(sched(), now, true), "paused");
    assert.equal(nextWords(sched({ on: false }), now, false), "off");
    assert.equal(nextWords(sched({ on: false }), now, true), "paused", "paused wins over off");
    assert.equal(nextWords(sched({ next: now + HOUR }), now, false), "next today 11:00");
    assert.equal(nextWords(sched({ next: null, spec: { kind: "daily", hour: 9, minute: 0 } }), now, false), "next tomorrow 9:00", "computed when not stored");
    assert.equal(nextWords(sched({ next: null, spec: { kind: "cron", cron: "0 0 31 2 *" } }), now, false), "never runs");
  });
});
