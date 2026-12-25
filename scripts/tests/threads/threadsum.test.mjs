// threadsum.js: what the floor shares about each thread (summaries, never the
// messages), which thread documents one poll reads, the size cap on the shared
// value, the refresh note, and the view's own copy of the shown thread. Also
// the summary-aware helpers in threads.js and working.js, and the index stamps.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../mods/office/src/threadsum.js";
import * as T from "../../../mods/office/src/threads.js";
import { workingMembers } from "../../../mods/office/src/working.js";

const msg = (i, over = {}) => ({ from: i % 2 ? "t2" : "t1", kind: "note", text: `message ${i}`, at: 1000 + i, ...over });
const thread = (n = 3, over = {}) => ({ id: "th-test0001", topic: "Port the parser", from: "t1", members: ["t1", "t2"], created: 900, messages: Array.from({ length: n }, (_, i) => msg(i)), ...over });

// 500 messages of about 2 KB each: a thread past 1 MB, like the coordination thread that broke the list.
const bigThread = () => thread(500, { id: "th-big00001", messages: Array.from({ length: 500 }, (_, i) => msg(i, { text: `${"long report line ".repeat(120)}${i}`, name: "Bo" })) });

describe("summarize", () => {
  test("keeps what the list needs and drops the messages", () => {
    const s = S.summarize(thread(3, { names: { t2: { name: "Fen", helper: true } } }), 7);
    assert.deepEqual(s, {
      id: "th-test0001", topic: "Port the parser", from: "t1", members: ["t1", "t2"], created: 900, updated: 1002, count: 3, version: 7,
      last: { kind: "note", from: "t1", at: 1002, text: "message 2" }, names: { t2: { name: "Fen", helper: true } },
    });
    assert.equal(S.isSummary(s), true);
    assert.equal(S.isSummary(thread()), false);
    assert.equal(S.isSummary(null), false);
  });

  test("a thread with no messages: updated is created, last is null, count 0; a bad version is 0", () => {
    const s = S.summarize(thread(0), -3);
    assert.equal(s.updated, 900);
    assert.equal(s.last, null);
    assert.equal(s.count, 0);
    assert.equal(s.version, 0);
    assert.equal("names" in s, false);
    assert.equal(S.summarize(null), null);
    assert.equal(S.summarize(thread(1), undefined).version, 0);
  });

  test("the last message keeps its state, name and helper mark, and long text is cut with an ellipsis", () => {
    const t = thread(1, { messages: [msg(0, { kind: "result", state: "failed", name: "Fen", helper: true, text: "x".repeat(1000) })] });
    const { last } = S.summarize(t, 1);
    assert.equal(last.state, "failed");
    assert.equal(last.name, "Fen");
    assert.equal(last.helper, true);
    assert.equal(last.text.length, S.SUMMARY_TEXT);
    assert.ok(last.text.endsWith("…"));
    const plain = S.summarize(thread(1, { messages: [msg(0, { text: undefined, at: "soon" })] }), 1);
    assert.equal(plain.last.text, "");
    assert.equal(plain.updated, 900, "a last message without a time leaves updated at created");
  });

  test("a 1 MB thread of 500 messages is under 1 KB as a summary", () => {
    const big = bigThread();
    assert.ok(JSON.stringify(big).length > 1_000_000, "the fixture is past 1 MB");
    const s = S.summarize(big, 437);
    assert.ok(JSON.stringify(s).length < 1024, `summary is ${JSON.stringify(s).length} characters`);
    assert.equal(s.count, 500);
    assert.equal(s.last.at, 1499);
    assert.equal(T.threadState(s), "open");
  });
});

describe("threads.js reads summaries too", () => {
  test("lastMessage and messageCount: from the messages, else from last and count", () => {
    const t = thread(2);
    assert.equal(T.lastMessage(t).text, "message 1");
    assert.equal(T.messageCount(t), 2);
    const s = S.summarize(t, 1);
    assert.equal(T.lastMessage(s).text, "message 1");
    assert.equal(T.messageCount(s), 2);
    assert.equal(T.lastMessage(thread(0)), null);
    assert.equal(T.lastMessage({ last: "nope" }), null);
    assert.equal(T.lastMessage(null), null);
    assert.equal(T.messageCount({ count: -1 }), 0);
    assert.equal(T.messageCount({ count: 2.5 }), 0);
  });

  test("threadState and sortThreads give the same answers for summaries", () => {
    const q = thread(1, { id: "th-q", messages: [msg(0, { kind: "question", at: 5000 })] });
    const r = thread(1, { id: "th-r", messages: [msg(0, { kind: "result", state: "blocked", at: 3000 })] });
    const e = thread(0, { id: "th-e", created: 4000 });
    for (const t of [q, r, e]) assert.equal(T.threadState(S.summarize(t, 1)), T.threadState(t), t.id);
    const full = T.sortThreads([r, e, q]).map((t) => t.id);
    assert.deepEqual(T.sortThreads([r, e, q].map((t) => S.summarize(t, 1))).map((t) => t.id), full);
    assert.deepEqual(full, ["th-q", "th-e", "th-r"]);
  });

  test("workingMembers works from a summary's last message", () => {
    const t = thread(1, { messages: [msg(0, { from: "t1", at: 10_000 })] });
    const statusFor = (a) => (a === "t2" ? { status: "working", since: 10_500 } : null);
    assert.deepEqual(workingMembers(S.summarize(t, 1), statusFor), ["t2"]);
    assert.deepEqual(workingMembers(S.summarize(thread(0), 1), statusFor), []);
  });
});

describe("index stamps", () => {
  test("readStamps: positive integer versions for ids in the index only", () => {
    assert.deepEqual(T.readStamps({ ids: ["th-a", "th-b", "th-c"], v: { "th-a": 3, "th-b": 0, "th-c": "4", "th-gone": 9 } }), { "th-a": 3 });
    assert.deepEqual(T.readStamps({ ids: ["th-a"] }), {}, "an index from an older office-say has none");
    assert.deepEqual(T.readStamps({ ids: ["th-a"], v: ["th-a"] }), {});
    assert.deepEqual(T.readStamps(null), {});
  });

  test("indexValue: keeps stamps of ids that stay, stamps the written one, never lowers a stamp", () => {
    const prev = { ids: ["th-a", "th-b"], v: { "th-a": 5, "th-b": 2 } };
    assert.deepEqual(T.indexValue(prev, ["th-b", "th-a"], "th-a", 6), { ids: ["th-b", "th-a"], v: { "th-b": 2, "th-a": 6 } });
    assert.deepEqual(T.indexValue(prev, ["th-b", "th-a"], "th-a", 4), { ids: ["th-b", "th-a"], v: { "th-b": 2, "th-a": 5 } }, "a slower writer finishing late");
    assert.deepEqual(T.indexValue(prev, ["th-b"]), { ids: ["th-b"], v: { "th-b": 2 } }, "a dropped id loses its stamp");
    assert.deepEqual(T.indexValue(null, ["th-c"], "th-c", null), { ids: ["th-c"], v: {} }, "no version: no stamp");
    assert.deepEqual(T.indexValue(prev, ["th-a"], "th-z", 3), { ids: ["th-a"], v: { "th-a": 5 } }, "an id not in the list is not stamped");
  });
});

describe("planFetch: only new or changed threads", () => {
  const ids = ["th-a", "th-b", "th-c"];
  test("the first poll reads every thread, newest first", () => {
    assert.deepEqual(S.planFetch({ ids }), ["th-c", "th-b", "th-a"]);
    assert.deepEqual(S.planFetch(), []);
  });

  test("with stamps: only a thread whose stamp is newer than the version read", () => {
    const known = new Map([["th-a", 4], ["th-b", 2], ["th-c", 9]]);
    assert.deepEqual(S.planFetch({ ids, stamps: { "th-a": 4, "th-b": 3, "th-c": 8 }, known, indexChanged: true, turn: 1 }), ["th-b"]);
    assert.deepEqual(S.planFetch({ ids, stamps: { "th-a": 4, "th-b": 2, "th-c": 9 }, known, indexChanged: false, turn: 1 }), [], "nothing changed: nothing read");
  });

  test("a new thread is read at once", () => {
    const known = new Map([["th-a", 4], ["th-b", 2]]);
    assert.deepEqual(S.planFetch({ ids, stamps: { "th-a": 4, "th-b": 2 }, known, indexChanged: true, turn: 1 }), ["th-c"]);
  });

  test("without stamps: the newest when the index changed, and one other every ROTATE polls", () => {
    const known = new Map([["th-a", 1], ["th-b", 1], ["th-c", 1]]);
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: true, turn: 1 }), ["th-c"]);
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: false, turn: 1 }), []);
    // The others in turn, newest first: one each ROTATE polls.
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: false, turn: 0 }), ["th-c"]);
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: false, turn: S.ROTATE }), ["th-b"]);
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: false, turn: S.ROTATE * 2 }), ["th-a"]);
    assert.deepEqual(S.planFetch({ ids, known, indexChanged: true, turn: S.ROTATE * 2 }), ["th-c", "th-b"], "the newest is already read: the turn picks among the rest");
  });

  test("never more than FETCH_MAX in one poll", () => {
    const many = Array.from({ length: 40 }, (_, i) => `th-${i}`);
    const want = S.planFetch({ ids: many });
    assert.equal(want.length, S.FETCH_MAX);
    assert.equal(want[0], "th-39");
  });

  test("batches", () => {
    assert.deepEqual(S.batches(["a", "b", "c", "d", "e"], 2), [["a", "b"], ["c", "d"], ["e"]]);
    assert.deepEqual(S.batches([]), []);
    assert.equal(S.batches(Array.from({ length: 9 }, (_, i) => i)).length, Math.ceil(9 / S.FETCH_BATCH));
  });
});

describe("the shared value stays small", () => {
  test("eleven threads, one of them 1 MB, share as a few KB", () => {
    const list = [S.summarize(bigThread(), 437), ...Array.from({ length: 10 }, (_, i) => S.summarize(thread(20, { id: `th-small${i}` }), 3))];
    const { list: out, dropped } = S.fitShared(list);
    assert.equal(dropped, 0);
    assert.equal(out.length, 11);
    assert.ok(JSON.stringify(out).length < 12 * 1024);
  });

  test("fitShared drops the oldest (the end) until it fits", () => {
    const list = Array.from({ length: 10 }, (_, i) => ({ id: `th-${i}`, pad: "x".repeat(100) }));
    const one = JSON.stringify(list[0]).length;
    const { list: out, dropped } = S.fitShared(list, one * 4 + 5);
    assert.deepEqual(out.map((t) => t.id), ["th-0", "th-1", "th-2", "th-3"]);
    assert.equal(dropped, 6);
    assert.ok(JSON.stringify(out).length <= one * 4 + 5);
    assert.deepEqual(S.fitShared(null), { list: [], dropped: 0 });
    assert.ok(S.SHARED_MAX <= 512 * 1024, "far under Herdr's limit");
  });
});

describe("errors are shown, not swallowed", () => {
  test("refreshNote: the note while office.threadsError is set, nothing after a poll worked", () => {
    assert.equal(S.refreshNote({ at: 5, reason: "conflict" }), S.REFRESH_NOTE);
    assert.equal(S.REFRESH_NOTE, "Threads couldn't refresh");
    for (const none of [null, undefined, {}, { at: "x" }, "fail"]) assert.equal(S.refreshNote(none), "", String(none));
  });

  test("failReason: the core's kind, else the message, short and on one line", () => {
    assert.equal(S.failReason(Object.assign(new Error("too big"), { kind: "invalid_params" })), "invalid_params");
    assert.equal(S.failReason(new Error("exec timed out\nafter 8000 ms")), "exec timed out after 8000 ms");
    assert.equal(S.failReason(null), "no answer");
    assert.equal(S.failReason({ message: "y".repeat(500) }).length, 160);
  });
});

describe("the view's copy of the shown thread", () => {
  const sum = S.summarize(thread(3), 5);
  test("shownFull: its own copy for this id, else the summary with no messages and loading", () => {
    const full = { id: sum.id, version: 5, thread: thread(3) };
    assert.equal(S.shownFull(sum, full), full.thread);
    const loading = S.shownFull(sum, { id: "th-other", version: 1, thread: thread(1, { id: "th-other" }) });
    assert.deepEqual(loading.messages, []);
    assert.equal(loading.loading, true);
    assert.equal(loading.topic, sum.topic);
    assert.equal(S.shownFull(sum, null).loading, true);
    assert.equal(S.shownFull(null, full), null);
    const old = thread(2);
    assert.equal(S.shownFull(old, null), old, "an older shared value that still has messages is used as it is");
  });

  test("needsLoad: no copy, another thread, or a newer version", () => {
    assert.equal(S.needsLoad(sum, null), true);
    assert.equal(S.needsLoad(sum, { id: "th-other", version: 9 }), true);
    assert.equal(S.needsLoad(sum, { id: sum.id, version: 4 }), true);
    assert.equal(S.needsLoad(sum, { id: sum.id, version: 5 }), false);
    assert.equal(S.needsLoad(sum, { id: sum.id, version: 6 }), false, "our own write is newer than the summary");
    assert.equal(S.needsLoad(sum, { id: sum.id }), true);
    assert.equal(S.needsLoad({ ...sum, version: undefined }, { id: sum.id, version: 1 }), false);
    assert.equal(S.needsLoad(null, null), false);
    assert.equal(S.needsLoad(thread(1), null), false, "an older shared value has the messages already");
  });
});
