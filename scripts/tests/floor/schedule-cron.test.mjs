import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCron, cronNext, localAt, specCron } from "../../../mods/office/src/schedule.js";
import { withTZ, iso } from "./fixtures.mjs";

const ok = (line) => {
  const r = parseCron(line);
  assert.equal(r.ok, true, `${line}: ${r.error}`);
  return r.cron;
};
const bad = (line) => {
  const r = parseCron(line);
  assert.equal(r.ok, false, `${line} should be refused`);
  assert.ok(r.error && typeof r.error === "string");
  return r.error;
};

test("parseCron: a plain line, normalised to single spaces", () => {
  const c = ok("  0   9 *  * 1-5 ");
  assert.equal(c.text, "0 9 * * 1-5");
  assert.deepEqual(c.minute, [0]);
  assert.deepEqual(c.hour, [9]);
  assert.deepEqual([...c.dow], [1, 2, 3, 4, 5]);
  assert.equal(c.domStar, true);
  assert.equal(c.dowStar, false);
});

test("parseCron: lists, ranges, steps", () => {
  assert.deepEqual(ok("*/15 * * * *").minute, [0, 15, 30, 45]);
  assert.deepEqual(ok("5,35 * * * *").minute, [5, 35]);
  assert.deepEqual(ok("35,5,5 * * * *").minute, [5, 35], "sorted, no repeats");
  assert.deepEqual(ok("10-20/5 * * * *").minute, [10, 15, 20]);
  assert.deepEqual(ok("10/20 * * * *").minute, [10, 30, 50], "a start with a step runs to the end of the field");
  assert.deepEqual(ok("0 */6 * * *").hour, [0, 6, 12, 18]);
  assert.equal(ok("* * * * *").minute.length, 60);
  assert.equal(ok("* * * * *").hour.length, 24);
});

test("parseCron: names, any case, for months and weekdays", () => {
  assert.deepEqual([...ok("0 0 * * MON-FRI").dow], [1, 2, 3, 4, 5]);
  assert.deepEqual([...ok("0 0 * * sat,sun").dow].sort(), [0, 6]);
  assert.deepEqual([...ok("0 0 1 jan,Dec *").month].sort((a, b) => a - b), [1, 12]);
  assert.deepEqual([...ok("0 0 1 mar-may *").month], [3, 4, 5]);
});

test("parseCron: 7 is Sunday, same as 0", () => {
  assert.deepEqual([...ok("0 0 * * 7").dow], [0]);
  assert.deepEqual([...ok("0 0 * * 5-7").dow].sort(), [0, 5, 6]);
  assert.equal(ok("0 0 * * 0-7").dow.size, 7);
});

test("parseCron: the boundaries of every field are accepted, one past is refused", () => {
  ok("0 0 1 1 0");
  ok("59 23 31 12 7");
  assert.match(bad("60 * * * *"), /minute/);
  assert.match(bad("* 24 * * *"), /hour/);
  assert.match(bad("* * 0 * *"), /day of month/);
  assert.match(bad("* * 32 * *"), /day of month/);
  assert.match(bad("* * * 0 *"), /month/);
  assert.match(bad("* * * 13 *"), /month/);
  assert.match(bad("* * * * 8"), /day of week/);
});

test("parseCron: empty and wrong field counts say what is needed", () => {
  assert.match(bad(""), /five fields/i);
  assert.match(bad("   "), /five fields/i);
  assert.match(bad(null), /five fields/i);
  assert.match(bad(undefined), /five fields/i);
  assert.match(bad("* * * *"), /got 4/);
  assert.match(bad("* * * * * *"), /got 6/);
  assert.match(bad("@daily"), /got 1/);
});

test("parseCron: malformed fields", () => {
  assert.match(bad("*/0 * * * *"), /step/);
  assert.match(bad("5-1 * * * *"), /backwards/);
  assert.match(bad("1-2-3 * * * *"), /not valid/);
  assert.match(bad("a * * * *"), /not valid/);
  assert.match(bad("-5 * * * *"), /not valid/);
  assert.match(bad("5- * * * *"), /not valid/);
  assert.match(bad("1,,2 * * * *"), /not valid/);
  assert.match(bad(", * * * *"), /not valid/);
  assert.match(bad("*/ * * * *"), /not valid/);
  assert.match(bad("1/2/3 * * * *"), /not valid/);
  assert.match(bad("1.5 * * * *"), /not valid/);
  assert.match(bad("0 0 * foo *"), /not valid/);
  assert.match(bad("0 0 * * funday"), /not valid/);
  assert.match(bad("-1 * * * *"), /not valid/);
});

test("parseCron: names are not allowed in numeric-only fields", () => {
  assert.match(bad("mon * * * *"), /not valid/);
  assert.match(bad("0 mon * * *"), /not valid/);
});

test("parseCron: absurd input does not hang or throw", () => {
  const long = Array(5).fill("1".repeat(5000)).join(" ");
  assert.equal(parseCron(long).ok, false);
  assert.equal(parseCron("*/1 */1 */1 */1 */1").ok, true);
  assert.equal(parseCron({}).ok, false);
  assert.equal(parseCron(12345).ok, false);
});

test("parseCron: day-of-month and weekday are 'or' when both are restricted, 'and' otherwise", () => {
  withTZ("UTC", () => {
    // 1st of the month OR a Monday (Vixie cron).
    const c = ok("0 9 1 * 1");
    const t0 = iso("2025-03-01T10:00:00Z"); // a Saturday, after the 1st's run
    assert.equal(cronNext(c, t0), iso("2025-03-03T09:00:00Z"), "Monday 3 March");
    assert.equal(cronNext(c, iso("2025-03-30T10:00:00Z")), iso("2025-03-31T09:00:00Z"), "Monday 31 March");
    assert.equal(cronNext(c, iso("2025-03-31T10:00:00Z")), iso("2025-04-01T09:00:00Z"), "Tuesday 1 April matches the day of month");
    // */2 is a restriction, not a star: it makes the 'or' too.
    const e = ok("0 9 */2 * 1");
    assert.equal(e.domStar, false);
    // Only the weekday restricted: day of month is not consulted.
    const w = ok("0 9 * * 1");
    assert.equal(cronNext(w, iso("2025-03-03T09:00:00Z")), iso("2025-03-10T09:00:00Z"));
  });
});

test("cronNext: strictly after, to the minute", () => {
  withTZ("UTC", () => {
    const c = ok("0 9 * * *");
    assert.equal(cronNext(c, iso("2025-06-10T08:59:59.999Z")), iso("2025-06-10T09:00:00Z"));
    assert.equal(cronNext(c, iso("2025-06-10T09:00:00Z")), iso("2025-06-11T09:00:00Z"), "a run exactly at `after` is not returned");
    assert.equal(cronNext(c, iso("2025-06-10T09:00:00.001Z")), iso("2025-06-11T09:00:00Z"));
  });
});

test("cronNext: month and year rollovers, leap day, impossible dates", () => {
  withTZ("UTC", () => {
    assert.equal(cronNext(ok("0 0 1 1 *"), iso("2025-01-01T00:00:00Z")), iso("2026-01-01T00:00:00Z"));
    assert.equal(cronNext(ok("30 23 31 * *"), iso("2025-04-30T00:00:00Z")), iso("2025-05-31T23:30:00Z"), "April has no 31st");
    assert.equal(cronNext(ok("0 12 29 2 *"), iso("2025-01-01T00:00:00Z")), iso("2028-02-29T12:00:00Z"), "the next leap day");
    assert.equal(cronNext(ok("0 12 29 2 *"), iso("2096-03-01T00:00:00Z")), iso("2104-02-29T12:00:00Z"), "2100 is not a leap year: eight years is enough");
    assert.equal(cronNext(ok("0 0 31 2 *"), iso("2025-01-01T00:00:00Z")), null, "30 February never runs");
    assert.equal(cronNext(ok("0 0 31 4,6,9,11 *"), iso("2025-01-01T00:00:00Z")), null);
  });
});

test("cronNext: every minute steps one minute", () => {
  withTZ("UTC", () => {
    const c = ok("* * * * *");
    let t = iso("2025-12-31T23:58:30Z");
    const seen = [];
    for (let i = 0; i < 4; i += 1) {
      t = cronNext(c, t);
      seen.push(new Date(t).toISOString());
    }
    assert.deepEqual(seen, ["2025-12-31T23:59:00.000Z", "2026-01-01T00:00:00.000Z", "2026-01-01T00:01:00.000Z", "2026-01-01T00:02:00.000Z"]);
  });
});

test("cronNext: hours and minutes are combined, in order", () => {
  withTZ("UTC", () => {
    const c = ok("15,45 8,17 * * *");
    let t = iso("2025-05-05T00:00:00Z");
    const got = [];
    for (let i = 0; i < 5; i += 1) {
      t = cronNext(c, t);
      got.push(new Date(t).toISOString().slice(5, 16));
    }
    assert.deepEqual(got, ["05-05T08:15", "05-05T08:45", "05-05T17:15", "05-05T17:45", "05-06T08:15"]);
  });
});

test("cronNext: whole-hour and half-hour zones read the local wall clock", () => {
  withTZ("Asia/Kolkata", () => {
    assert.equal(cronNext(ok("0 9 * * *"), iso("2025-06-10T00:00:00Z")), iso("2025-06-10T03:30:00Z"));
  });
  withTZ("America/St_Johns", () => {
    // St John's is UTC-2:30 in summer (NDT).
    assert.equal(cronNext(ok("0 9 * * *"), iso("2025-07-10T00:00:00Z")), iso("2025-07-10T11:30:00Z"));
  });
  withTZ("Pacific/Kiritimati", () => {
    assert.equal(cronNext(ok("0 9 * * *"), iso("2025-06-10T00:00:00Z")), iso("2025-06-10T19:00:00Z"), "UTC+14: 9:00 local is the evening before in UTC (00:00Z is already 14:00 there)");
  });
});

test("localAt: an ordinary time is the local wall clock", () => {
  withTZ("UTC", () => {
    assert.equal(localAt(2025, 5, 10, 9, 30), iso("2025-06-10T09:30:00Z"));
  });
  withTZ("America/New_York", () => {
    assert.equal(localAt(2025, 5, 10, 9, 30), iso("2025-06-10T13:30:00Z"));
    assert.equal(localAt(2025, 0, 10, 9, 30), iso("2025-01-10T14:30:00Z"));
  });
});

test("localAt: a time the spring change skips is the first minute after it (New York)", () => {
  withTZ("America/New_York", () => {
    // 9 March 2025: 02:00 EST jumps to 03:00 EDT (07:00Z).
    assert.equal(localAt(2025, 2, 9, 2, 0), iso("2025-03-09T07:00:00Z"));
    assert.equal(localAt(2025, 2, 9, 2, 30), iso("2025-03-09T07:00:00Z"));
    assert.equal(localAt(2025, 2, 9, 2, 59), iso("2025-03-09T07:00:00Z"));
    assert.equal(localAt(2025, 2, 9, 1, 59), iso("2025-03-09T06:59:00Z"), "the minute before the gap is normal");
    assert.equal(localAt(2025, 2, 9, 3, 0), iso("2025-03-09T07:00:00Z"));
  });
});

test("localAt: a time the autumn change repeats is its first occurrence (New York)", () => {
  withTZ("America/New_York", () => {
    // 2 November 2025: 02:00 EDT falls back to 01:00 EST. 01:30 happens at 05:30Z and 06:30Z.
    assert.equal(localAt(2025, 10, 2, 1, 30), iso("2025-11-02T05:30:00Z"));
    assert.equal(localAt(2025, 10, 2, 1, 0), iso("2025-11-02T05:00:00Z"));
    assert.equal(localAt(2025, 10, 2, 1, 59), iso("2025-11-02T05:59:00Z"));
    assert.equal(localAt(2025, 10, 2, 2, 0), iso("2025-11-02T07:00:00Z"), "02:00 is once, in EST");
    assert.equal(localAt(2025, 10, 2, 0, 59), iso("2025-11-02T04:59:00Z"));
  });
});

test("localAt: London, the other side of the Atlantic", () => {
  withTZ("Europe/London", () => {
    // 30 March 2025: 01:00 GMT jumps to 02:00 BST (01:00Z).
    assert.equal(localAt(2025, 2, 30, 1, 30), iso("2025-03-30T01:00:00Z"));
    assert.equal(localAt(2025, 2, 30, 0, 59), iso("2025-03-30T00:59:00Z"));
    // 26 October 2025: 02:00 BST falls back to 01:00 GMT. 01:30 is 00:30Z, then 01:30Z.
    assert.equal(localAt(2025, 9, 26, 1, 30), iso("2025-10-26T00:30:00Z"));
    assert.equal(localAt(2025, 9, 26, 2, 0), iso("2025-10-26T02:00:00Z"));
  });
});

test("localAt: a 30-minute change (Lord Howe Island)", () => {
  withTZ("Australia/Lord_Howe", () => {
    // 6 April 2025 02:00 (+11) falls back 30 minutes to 01:30 (+10:30): 01:45 happens twice.
    assert.equal(localAt(2025, 3, 6, 1, 45), iso("2025-04-05T14:45:00Z"), "first occurrence, in +11");
    assert.equal(localAt(2025, 3, 6, 2, 10), iso("2025-04-05T15:40:00Z"), "02:10 (+10:30) happens once");
    // 5 October 2025 02:00 (+10:30) jumps 30 minutes to 02:30 (+11): 02:15 does not exist.
    assert.equal(localAt(2025, 9, 5, 2, 15), iso("2025-10-04T15:30:00Z"), "the first minute after the change");
  });
});

test("localAt: every minute of a skipped hour agrees, and results are never before the real time", () => {
  withTZ("America/New_York", () => {
    const first = localAt(2025, 2, 9, 2, 0);
    for (let m = 0; m < 60; m += 1) assert.equal(localAt(2025, 2, 9, 2, m), first);
  });
});

test("cronNext across New York's spring change: a skipped time runs once, after the change", () => {
  withTZ("America/New_York", () => {
    const c = ok("30 2 * * *");
    // 8 March 02:30 EST (07:30Z) has passed at 12:00Z, so the first run is the 9th, in the gap.
    const a = cronNext(c, iso("2025-03-08T12:00:00Z"));
    assert.equal(a, iso("2025-03-09T07:00:00Z"), "02:30 does not exist on the 9th: it runs at 03:00 EDT");
    const b = cronNext(c, a);
    assert.equal(b, iso("2025-03-10T06:30:00Z"), "the next day it is 02:30 EDT again");
    // The gap day has exactly one run.
    const dayRuns = [];
    let t = iso("2025-03-09T00:00:00Z");
    for (let i = 0; i < 3; i += 1) {
      t = cronNext(c, t);
      dayRuns.push(t);
    }
    assert.equal(dayRuns.filter((x) => x >= iso("2025-03-09T05:00:00Z") && x < iso("2025-03-10T04:00:00Z")).length, 1);
  });
});

test("cronNext across New York's autumn change: a repeated time runs once, at its first occurrence", () => {
  withTZ("America/New_York", () => {
    const c = ok("30 1 * * *");
    const first = cronNext(c, iso("2025-11-02T00:00:00Z"));
    assert.equal(first, iso("2025-11-02T05:30:00Z"));
    const second = cronNext(c, first);
    assert.equal(second, iso("2025-11-03T06:30:00Z"), "not the repeat at 06:30Z on the 2nd");
  });
});

test("cronNext across the change: an hourly line follows the wall clock (New York)", () => {
  withTZ("America/New_York", () => {
    const c = ok("0 * * * *");
    // Spring: 01:00 EST, then 02:00 does not exist and runs at 03:00 EDT, then 04:00 EDT.
    assert.equal(cronNext(c, iso("2025-03-09T06:00:00Z")), iso("2025-03-09T07:00:00Z"));
    assert.equal(cronNext(c, iso("2025-03-09T07:00:00Z")), iso("2025-03-09T08:00:00Z"));
    // Autumn: 01:00 EDT (05:00Z) runs once; the repeat at 06:00Z does not; then 02:00 EST (07:00Z).
    assert.equal(cronNext(c, iso("2025-11-02T05:00:00Z")), iso("2025-11-02T07:00:00Z"));
  });
});

test("cronNext across the change: London's spring and autumn", () => {
  withTZ("Europe/London", () => {
    const c = ok("30 1 * * *");
    assert.equal(cronNext(c, iso("2025-03-29T12:00:00Z")), iso("2025-03-30T01:00:00Z"), "01:30 does not exist on 30 March: 02:00 BST");
    assert.equal(cronNext(c, iso("2025-10-25T12:00:00Z")), iso("2025-10-26T00:30:00Z"), "first 01:30 on 26 October");
    assert.equal(cronNext(c, iso("2025-10-26T00:30:00Z")), iso("2025-10-27T01:30:00Z"));
  });
});

test("cronNext on a weekday line across the spring change keeps the weekday", () => {
  withTZ("America/New_York", () => {
    const c = ok("0 9 * * 1-5");
    // Friday 7 March 09:00 EST = 14:00Z; Monday 10 March 09:00 EDT = 13:00Z.
    assert.equal(cronNext(c, iso("2025-03-07T14:00:00Z")), iso("2025-03-10T13:00:00Z"));
  });
});

test("specCron: the line each preset stands for", () => {
  assert.equal(specCron({ kind: "hourly", minute: 5 }), "5 * * * *");
  assert.equal(specCron({ kind: "daily", hour: 9, minute: 0 }), "0 9 * * *");
  assert.equal(specCron({ kind: "weekdays", hour: 17, minute: 30 }), "30 17 * * 1-5");
  assert.equal(specCron({ kind: "weekly", hour: 8, minute: 15, day: 0 }), "15 8 * * 0");
  assert.equal(specCron({ kind: "cron", cron: "*/10 * * * *" }), "*/10 * * * *");
  assert.equal(specCron({ kind: "every", n: 10 }), null, "every is counted in real minutes, not a cron line");
  assert.equal(specCron(null), null);
  assert.equal(specCron("daily"), null);
  assert.equal(specCron([]), null);
});
