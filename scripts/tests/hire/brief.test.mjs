import { test } from "node:test";
import assert from "node:assert/strict";
import { briefText, briefTarget, briefAction, BRIEF_WAIT_MS, MCP_GRACE_MS, BRIEF_INTRO, THREADS_BRIEF, HELPERS_BRIEF } from "../../../mods/office/src/brief.js";
import { MCP_STEERING, MCP_LABEL } from "../../../mods/office/src/steering.js";

const SAY = "/Users/you/.config/herdr-app/mods/office/office-say";

test("briefText: wrapped like the office's notices, from the office, with the path filled in", () => {
  const t = briefText(SAY);
  assert.ok(t.startsWith('<hc from="office">\n') && t.endsWith("\n</hc>"));
  assert.ok(t.includes(BRIEF_INTRO));
  assert.match(t, /not from another agent/);
  assert.equal(t.includes("{say}"), false, "every placeholder is filled");
  assert.ok(t.includes(SAY));
  for (const line of THREADS_BRIEF) assert.ok(t.includes(line.split("{say}").join(SAY)), line.slice(0, 40));
  for (const line of HELPERS_BRIEF) assert.ok(t.includes(line.split("{say}").join(SAY)), line.slice(0, 40));
});

test("briefText: the MCP line is added only when Office MCP for new hires is on", () => {
  assert.equal(briefText(SAY).includes(MCP_STEERING), false);
  assert.equal(briefText(SAY, { mcp: false }).includes(MCP_STEERING), false);
  const on = briefText(SAY, { mcp: true });
  assert.ok(on.includes(MCP_STEERING));
  assert.ok(on.indexOf(MCP_STEERING) < on.indexOf(HELPERS_BRIEF[0].split("{say}").join(SAY)), "it ends the Threads lines, before the Helpers lines");
});

test("briefText: a path with quotes or regex characters is inserted literally", () => {
  const odd = "/Users/you/my $dir/(x)/office-say";
  assert.ok(briefText(odd).includes(odd));
});

test("briefText keeps hc send only as the fallback when Threads are not available", () => {
  for (const mcp of [false, true]) {
    const t = briefText(SAY, { mcp });
    const hits = t.split("\n").filter((l) => /hc send/.test(l));
    assert.equal(hits.length, 1);
    assert.match(hits[0], /only when Threads are not available/);
  }
});

test("briefTarget: wait while the agent is not up, send once idle, drop when too old", () => {
  const p = { at: 1000 };
  assert.equal(briefTarget(null, 2000, null), null);
  assert.equal(briefTarget(undefined, 2000, { terminal: "t2", status: "idle" }), null);
  assert.equal(briefTarget(p, 2000, null), "wait");
  assert.equal(briefTarget(p, 2000, {}), "wait", "no terminal yet");
  assert.equal(briefTarget(p, 2000, { terminal: "t2", status: "working" }), "wait");
  assert.equal(briefTarget(p, 2000, { terminal: "t2", status: "blocked" }), "wait");
  assert.equal(briefTarget(p, 2000, { terminal: "t2", status: "idle" }), "t2");
});

test("briefTarget: the 90 second boundary", () => {
  const p = { at: 1000 };
  assert.equal(BRIEF_WAIT_MS, 90000);
  assert.equal(briefTarget(p, 1000 + BRIEF_WAIT_MS, { terminal: "t2", status: "idle" }), "t2", "exactly 90s is still in time");
  assert.equal(briefTarget(p, 1000 + BRIEF_WAIT_MS + 1, { terminal: "t2", status: "idle" }), null);
  assert.equal(briefTarget(p, 1000 + BRIEF_WAIT_MS + 1, null), null, "too old beats waiting");
  assert.equal(briefTarget({}, 5, { terminal: "t2", status: "idle" }), "t2", "a record with no time counts from 0");
  assert.equal(briefTarget({}, BRIEF_WAIT_MS + 1, { terminal: "t2", status: "idle" }), null);
});

test("briefAction: not ready waits and keeps idleAt, too old drops", () => {
  assert.deepEqual(briefAction({ at: 1 }, 100, null), { do: "wait" });
  assert.deepEqual(briefAction({ at: 1, idleAt: 50 }, 100, { terminal: "t2", status: "working" }), { do: "wait", idleAt: 50 });
  assert.deepEqual(briefAction({ at: 1 }, BRIEF_WAIT_MS + 5, { terminal: "t2", status: "idle" }), { do: "drop" });
  assert.deepEqual(briefAction(null, 100, { terminal: "t2", status: "idle" }), { do: "drop" });
});

test("briefAction: waits a grace period after the first idle so the MCP server can connect, then sends", () => {
  assert.equal(MCP_GRACE_MS, 3000);
  const found = { terminal: "t2", status: "idle", labels: {} };
  // First idle sighting: idleAt starts now.
  assert.deepEqual(briefAction({ at: 0 }, 10000, found), { do: "wait", idleAt: 10000 });
  assert.deepEqual(briefAction({ at: 0, idleAt: 10000 }, 10000 + MCP_GRACE_MS - 1, found), { do: "wait", idleAt: 10000 });
  assert.deepEqual(briefAction({ at: 0, idleAt: 10000 }, 10000 + MCP_GRACE_MS, found), { do: "send", terminal: "t2" });
  assert.deepEqual(briefAction({ at: 0, idleAt: 10000 }, 50000, { ...found, labels: undefined }), { do: "send", terminal: "t2" });
});

test("briefAction: an agent that has the office MCP server is skipped at once, with no typed brief", () => {
  const found = { terminal: "t2", status: "idle", labels: { [MCP_LABEL]: "1700000000000" } };
  assert.deepEqual(briefAction({ at: 0 }, 10, found), { do: "skip", terminal: "t2" }, "no grace needed");
  // But only when it is also idle: until then, wait.
  assert.deepEqual(briefAction({ at: 0 }, 10, { ...found, status: "working" }), { do: "wait" });
  // An empty label value is not a connection.
  assert.deepEqual(briefAction({ at: 0, idleAt: 1 }, 20000, { ...found, labels: { [MCP_LABEL]: "" } }), { do: "send", terminal: "t2" });
});

test("briefAction: the idle timer restarts if the agent stops being idle", () => {
  const idle = { terminal: "t2", status: "idle", labels: {} };
  const a = briefAction({ at: 0 }, 1000, idle);
  assert.equal(a.idleAt, 1000);
  // The caller drops idleAt from the record when told only {do:"wait"} with none.
  const busy = briefAction({ at: 0 }, 2000, { ...idle, status: "working" });
  assert.deepEqual(busy, { do: "wait" }, "no idleAt carried when it was never recorded");
});

test("briefText: names the report thread when the agent already has one", () => {
  assert.ok(briefText(SAY, { thread: "th-abc12" }).includes("Your report thread is th-abc12: post there unless told otherwise."));
  assert.equal(/Your report thread is/.test(briefText(SAY)), false, "none without a thread");
  const both = briefText(SAY, { thread: "th-abc12", mcp: true });
  assert.ok(both.indexOf("Your report thread is th-abc12") < both.indexOf(MCP_STEERING), "the thread line, then the MCP line");
});
