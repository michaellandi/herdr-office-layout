// src/subtree.js (isFree, freeHelpers): which direct helpers are free for a new job, and which one the nudge names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isFree, freeHelpers, statusWord, idleFor, HIRE_GRACE_MS } from "../../../mods/office/src/subtree.js";

const NOW = 10 * 60 * 60 * 1000;
const t = (address, o = {}) => ({ address, parent: "t1", state: "live", created_ms: NOW - 3600e3, status: "done", status_ms: NOW - 60e3, ...o });

test("free: live, not working, not blocked, last job finished (done or idle), not just hired", () => {
  assert.equal(isFree(t("t2"), NOW), true, "done");
  assert.equal(isFree(t("t2", { status: "idle" }), NOW), true, "idle");
  assert.equal(isFree(t("t2", { status: { app: "kiro-cli", state: "done" } }), NOW), true, "hc's object form");
  for (const status of ["working", "blocked", { state: "blocked", kind: "permission" }, "shell", null, undefined, 7]) {
    assert.equal(isFree(t("t2", { status }), NOW), false, JSON.stringify(status));
  }
  assert.equal(isFree(t("t2", { state: "finished" }), NOW), false, "finished is not live");
  assert.equal(isFree(t("t2", { created_ms: NOW - 1000 }), NOW), false, "just hired: idle only until its task is typed");
  assert.equal(isFree(t("t2", { created_ms: NOW - HIRE_GRACE_MS }), NOW), true, "from the grace on");
  assert.equal(isFree(t("t2", { created_ms: undefined }), NOW), true, "no start time: judged by status");
  assert.equal(isFree(null, NOW), false);
});

test("freeHelpers: direct helpers of the parent only, longest idle first", () => {
  const list = [
    t("t2", { name: "parse-tests", status_ms: NOW - 5 * 60e3 }),
    t("t3", { name: "net-readme", status_ms: NOW - 20 * 60e3 }),
    t("t4", { name: "busy", status: "working" }),
    t("t5", { name: "asking", status: "blocked" }),
    t("t6", { name: "gone", state: "finished" }),
    t("t7", { name: "grandchild", parent: "t2", status_ms: NOW - 99 * 60e3 }),
    t("t8", { name: "no-time", status_ms: undefined }),
    t("t9", { name: "elsewhere", parent: "t40" }),
  ];
  assert.deepEqual(freeHelpers(list, "t1", NOW), [
    { address: "t3", name: "net-readme", idle_ms: 20 * 60e3 },
    { address: "t2", name: "parse-tests", idle_ms: 5 * 60e3 },
    { address: "t8", name: "no-time", idle_ms: null },
  ]);
  assert.deepEqual(freeHelpers(list, "t2", NOW).map((x) => x.address), ["t7"], "a helper's own helpers are its");
  assert.deepEqual(freeHelpers([], "t1", NOW), []);
  assert.deepEqual(freeHelpers(undefined, "t1", NOW), []);
  // A machine-qualified address keeps its parent on the same machine.
  assert.deepEqual(freeHelpers([t("studio/t4", { parent: "t2" })], "studio/t2", NOW).map((x) => x.address), ["studio/t4"]);
});

test("statusWord and idleFor", () => {
  assert.equal(statusWord({ status: { state: "done" } }), "done");
  assert.equal(statusWord({ status: "idle" }), "idle");
  assert.equal(statusWord({}), null);
  assert.equal(idleFor({ status_ms: NOW - 1000 }, NOW), 1000);
  assert.equal(idleFor({ status_ms: NOW + 1000 }, NOW), 0, "a clock ahead is never negative");
  assert.equal(idleFor({}, NOW), null);
});
