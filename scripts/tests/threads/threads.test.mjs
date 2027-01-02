// threads.js: the pure Threads rules (ids, messages, names, the someone rule,
// mentions, Talk, who a message reaches). No hc, no files.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import * as T from "../../../mods/office/src/threads.js";
import { DOC_NAME } from "../../../mods/office/src/settingsdoc.js";

const thread = (over = {}) => ({ id: "th-test0001", topic: "Port the parser", from: "t1", members: ["t1", "t2"], created: 100, messages: [], ...over });

describe("ids and documents", () => {
  test("the index and thread document names", () => {
    assert.equal(T.INDEX_DOC, "office.threads");
    assert.equal(T.threadDoc("th-test0001"), "office.thread.th-test0001");
    assert.ok(DOC_NAME.test(T.INDEX_DOC));
  });

  test("validId: lowercase letters, digits and -, starting with a letter or digit, 1 to 41 long", () => {
    for (const ok of ["a", "0", "th-test0001", "demo-flaky-login", "x".repeat(41)]) assert.equal(T.validId(ok), true, ok);
    for (const bad of ["", "-th", "TH-1", "th_1", "th 1", "th.1", "th/1", "../x", "x".repeat(42), null, undefined, 7, {}, ["th-1"]]) assert.equal(T.validId(bad), false, String(bad));
  });

  test("newId: th- then base-36 seconds then three random characters, a valid id and document name", () => {
    assert.equal(T.newId(0, () => 0), "th-0000");
    assert.equal(T.newId(36_000, () => 0.99999), "th-10zzz");
    assert.equal(T.newId(1_700_000_000_000, () => 0.5), `th-${Math.floor(1_700_000_000).toString(36)}i00`);
    // Far in the future the id stays short enough for a core document name.
    for (const now of [0, Date.UTC(2026, 0, 1), Date.UTC(2100, 0, 1), Date.UTC(2999, 11, 31)]) {
      const id = T.newId(now, () => 0.99);
      assert.ok(T.validId(id), id);
      assert.ok(DOC_NAME.test(T.threadDoc(id)), id);
    }
    const seen = new Set(Array.from({ length: 50 }, () => T.newId()));
    assert.ok(seen.size > 1, "random part varies");
  });

  test("every valid id names a document the core accepts", { todo: "bug: validId allows 41 characters but office.thread.<id> must be at most 32, so ids of 19 to 41 characters pass validId and are then refused as document names" }, () => {
    const longest = "a".repeat(41);
    assert.equal(T.validId(longest), true);
    assert.ok(DOC_NAME.test(T.threadDoc(longest)), `${T.threadDoc(longest)} is ${T.threadDoc(longest).length} characters`);
  });
});

describe("makeMessage", () => {
  test("defaults: from you, an unknown kind is a note, a time", () => {
    const before = Date.now();
    const m = T.makeMessage({ kind: "shout", text: "hello" });
    assert.equal(m.from, "you");
    assert.equal(m.kind, "note");
    assert.ok(m.at >= before && m.at <= Date.now());
    assert.deepEqual(Object.keys(m).sort(), ["at", "from", "kind", "text"]);
    assert.equal(T.makeMessage({ from: "t1", kind: "ask", text: "x", at: 5 }).at, 5);
    assert.ok(Number.isFinite(T.makeMessage({ text: "x", at: NaN }).at));
    assert.ok(Number.isFinite(T.makeMessage({ text: "x", at: "5" }).at), "a string time is not trusted");
  });

  test("every kind is kept; only a result has a state, done by default", () => {
    assert.deepEqual(T.KINDS, ["ask", "question", "answer", "status", "note", "result"]);
    assert.deepEqual(T.RESULT_STATES, ["done", "failed", "blocked"]);
    for (const k of T.KINDS) assert.equal(T.makeMessage({ kind: k, text: "x" }).kind, k);
    assert.equal(T.makeMessage({ kind: "result", text: "x" }).state, "done");
    assert.equal(T.makeMessage({ kind: "result", text: "x", state: "exploded" }).state, "done");
    for (const s of T.RESULT_STATES) assert.equal(T.makeMessage({ kind: "result", text: "x", state: s }).state, s);
    assert.equal("state" in T.makeMessage({ kind: "note", text: "x", state: "failed" }), false);
  });

  test("text: control characters go (tab and newline stay), and it is cut at MAX_TEXT", () => {
    assert.equal(T.MAX_TEXT, 4000);
    const m = T.makeMessage({ text: "a\u0000b\u0007c\td\ne\r\u001bf\u007fg" });
    assert.equal(m.text, "abc\td\nefg");
    assert.equal(T.makeMessage({ text: "x".repeat(4000) }).text.length, 4000);
    assert.equal(T.makeMessage({ text: "x".repeat(9000) }).text.length, 4000);
    assert.equal(T.makeMessage({ text: undefined }).text, "");
    assert.equal(T.makeMessage({ text: 42 }).text, "42");
    assert.equal(T.makeMessage({ text: "héllo 👋 ünïcode" }).text, "héllo 👋 ünïcode");
  });

  test("from is cut at 64 characters", () => {
    assert.equal(T.makeMessage({ from: "x".repeat(100), text: "y" }).from.length, 64);
  });

  test("a name is kept trimmed (64 at most); helper only with a name and only when true", () => {
    assert.deepEqual(T.makeMessage({ from: "t2", text: "x", at: 1, name: "  ada  ", helper: true }), { from: "t2", kind: "note", text: "x", at: 1, name: "ada", helper: true });
    assert.equal("helper" in T.makeMessage({ text: "x", name: "ada", helper: "yes" }), false);
    assert.equal("name" in T.makeMessage({ text: "x", name: "   ", helper: true }), false);
    assert.equal("helper" in T.makeMessage({ text: "x", name: "", helper: true }), false);
    assert.equal(T.makeMessage({ text: "x", name: "n".repeat(90) }).name.length, 64);
  });

  test("links: up to 8, each up to 400, empty ones dropped; none means no field", () => {
    const links = Array.from({ length: 12 }, (_, i) => `https://example.com/${i}`);
    assert.deepEqual(T.makeMessage({ text: "x", links }).links, links.slice(0, 8));
    assert.equal(T.makeMessage({ text: "x", links: ["https://example.com/" + "a".repeat(500)] }).links[0].length, 400);
    assert.deepEqual(T.makeMessage({ text: "x", links: ["", null, "https://example.com"] }).links, ["https://example.com"]);
    assert.equal("links" in T.makeMessage({ text: "x", links: [] }), false);
    assert.equal("links" in T.makeMessage({ text: "x", links: "https://example.com" }), false, "not an array: ignored");
  });

  test("flags: up to 8, each up to 120", () => {
    const flags = Array.from({ length: 10 }, (_, i) => `@x${i}: outside office.talk=off`);
    assert.equal(T.makeMessage({ text: "x", flags }).flags.length, 8);
    assert.equal(T.makeMessage({ text: "x", flags: ["f".repeat(300)] }).flags[0].length, 120);
    assert.equal("flags" in T.makeMessage({ text: "x", flags: [""] }), false);
  });
});

describe("names", () => {
  test("cleanNames keeps only well-formed entries", () => {
    for (const bad of [null, undefined, "x", 5, [], [{ name: "a" }]]) assert.deepEqual(T.cleanNames(bad), {});
    assert.deepEqual(T.cleanNames({ t2: { name: " ada ", helper: true }, t3: { name: "bo", helper: "yes" }, t4: { name: "" }, t5: null, t6: "cass", "": { name: "x" } }), { t2: { name: "ada", helper: true }, t3: { name: "bo" } });
    const many = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`t${i}`, { name: `n${i}` }]));
    assert.equal(Object.keys(T.cleanNames(many)).length, 200, "at most 200 entries");
    const long = T.cleanNames({ ["t".repeat(80)]: { name: "n".repeat(80) } });
    const [[k, v]] = Object.entries(long);
    assert.equal(k.length, 64);
    assert.equal(v.name.length, 64);
  });

  test("rememberName: sets one, never for the person or a blank name, and returns the thread", () => {
    const t = thread();
    assert.equal(T.rememberName(t, "t2", "ada", true), t);
    assert.deepEqual(t.names, { t2: { name: "ada", helper: true } });
    T.rememberName(t, "t2", "ada-renamed");
    assert.deepEqual(t.names, { t2: { name: "ada-renamed" } }, "a later name replaces, and helper follows the call");
    T.rememberName(t, "you", "the person");
    T.rememberName(t, "t3", "   ");
    T.rememberName(t, "", "nobody");
    assert.deepEqual(Object.keys(t.names), ["t2"]);
    assert.equal(T.rememberName(null, "t2", "ada"), null);
    const dirty = thread({ names: { t9: "bad", t3: { name: "bo" } } });
    T.rememberName(dirty, "t2", "ada");
    assert.deepEqual(dirty.names, { t3: { name: "bo" }, t2: { name: "ada" } }, "bad stored entries are dropped on write");
  });

  test("nameFromMessages and savedName: the newest name they wrote, then the thread's, then null", () => {
    const t = thread({
      names: { t3: { name: "bo", helper: true } },
      messages: [
        { from: "t2", kind: "note", text: "a", at: 1, name: "ada-old" },
        { from: "t2", kind: "note", text: "b", at: 2, name: "ada", helper: true },
        { from: "t2", kind: "note", text: "c", at: 3 },
        null,
      ],
    });
    assert.deepEqual(T.nameFromMessages(t, "t2"), { name: "ada", helper: true });
    assert.equal(T.nameFromMessages(t, "t7"), null);
    assert.equal(T.nameFromMessages(null, "t2"), null);
    assert.deepEqual(T.savedName(t, { from: "t2", name: "cass" }), { name: "cass", helper: false }, "a message's own name first");
    assert.deepEqual(T.savedName(t, { from: "t3" }), { name: "bo", helper: true }, "then the thread's names");
    assert.deepEqual(T.savedName(t, "t2"), { name: "ada", helper: true }, "then a message they sent");
    assert.equal(T.savedName(t, "t7"), null);
    assert.equal(T.savedName({}, "t7"), null);
  });

  test("nameFromMessages: worked out once per thread, and again when a message is added", () => {
    const msgs = Array.from({ length: 500 }, (_, i) => ({ from: `t${i % 5}`, kind: "note", text: "x", at: i, ...(i % 5 ? { name: `n${i}` } : {}) }));
    const t = thread({ messages: msgs });
    assert.equal(T.nameFromMessages(t, "t0"), null, "t0 never wrote a name");
    assert.deepEqual(T.nameFromMessages(t, "t4"), { name: "n499", helper: false });
    msgs.push({ from: "t0", kind: "note", text: "y", at: 600, name: "zed", helper: true });
    assert.deepEqual(T.nameFromMessages(t, "t0"), { name: "zed", helper: true }, "a pushed message is seen");
    assert.equal(T.nameFromMessages(t, "t9"), null);
  });

  test("savedLabel: Helper: for a helper, the name, else the address", () => {
    assert.equal(T.savedLabel({ name: "ada", helper: true }, "t2"), "Helper: ada");
    assert.equal(T.savedLabel({ name: "lead" }, "t1"), "lead");
    assert.equal(T.savedLabel(null, "t1"), "t1");
    assert.equal(T.savedLabel({ name: "" }, "t1"), "t1");
  });

  test("isTerminalAddress: t and a number, letters after it, one machine in front", () => {
    for (const ok of ["t1", "t7", "t38", "t3b", "t1a2", "studio/t2", "studio.local/t3b", "my-box_2/t10"]) assert.equal(T.isTerminalAddress(ok), true, ok);
    for (const bad of ["", "t", "tx", "T7", "t-1", "lead", "docs", "test", "you", "studio/lead", "a/b/t1", "/t1", "t7 ", " t7", "t7/", null, 7, undefined]) assert.equal(T.isTerminalAddress(bad), false, String(bad));
  });

  test("learnNames: live names win, stored ones stay, names on messages fill gaps, the person is skipped", () => {
    const t = thread({
      members: ["t1", "t2", "t3", "you", "docs"],
      names: { t3: { name: "bo-stored" } },
      messages: [{ from: "t4", kind: "note", text: "x", at: 1, name: "cass", helper: true }, { from: "you", kind: "note", text: "y", at: 2 }],
    });
    const live = { t1: { name: "lead" }, t2: { name: "t2" }, t4: null };
    assert.equal(T.learnNames(t, (a) => live[a] || null), t);
    assert.deepEqual(t.names, { t3: { name: "bo-stored" }, t1: { name: "lead" }, t4: { name: "cass", helper: true } });
    assert.ok(!("t2" in t.names), "a live name that is only the address is not a name");
    assert.ok(!("you" in t.names) && !("docs" in t.names));
    T.learnNames(t, (a) => (a === "t3" ? { name: "bo", helper: true } : null));
    assert.deepEqual(t.names.t3, { name: "bo", helper: true }, "a rename seen live replaces the stored one");
    assert.equal(T.learnNames(null), null);
    const bare = { members: ["t2"] };
    assert.equal(T.learnNames(bare), bare, "no messages, no lookup: unchanged");
    assert.equal(bare.names, undefined);
  });

  test("memberName: the someone rule", () => {
    const t = thread({ names: { t3: { name: "bo", helper: true }, t9: { name: "t9" } }, messages: [{ from: "t4", kind: "note", text: "x", at: 1, name: "cass" }] });
    assert.deepEqual(T.memberName(t, "you"), { plain: "you", helper: false, known: true });
    assert.deepEqual(T.memberName(t, "t2", { name: " ada ", helper: true }), { plain: "ada", helper: true, known: true }, "live first");
    assert.deepEqual(T.memberName(t, "t2", { name: "" }), { plain: "t2", helper: false, known: true }, "live but unnamed: the address");
    assert.deepEqual(T.memberName(t, "t3"), { plain: "bo", helper: true, known: true }, "gone: the stored name");
    assert.deepEqual(T.memberName(t, "t4"), { plain: "cass", helper: false, known: true }, "gone: a name from a message");
    assert.deepEqual(T.memberName(t, "docs"), { plain: "docs", helper: false, known: true }, "a member given by name is a name");
    assert.deepEqual(T.memberName(t, "studio/t2"), { plain: T.UNKNOWN_MEMBER, helper: false, known: false });
    assert.deepEqual(T.memberName(t, "t9"), { plain: "someone", helper: false, known: false }, "a stored name that is only the address is no name");
    assert.equal(T.UNKNOWN_MEMBER, "someone");
    assert.deepEqual(T.memberName(null, "t5"), { plain: "someone", helper: false, known: false });
  });

  test("participantsLine: people, then helpers under one prefix, then +N past the cap", () => {
    const p = (plain, helper = false) => ({ plain, helper });
    assert.deepEqual(T.participantsLine([]), { text: "", full: "", more: 0 });
    assert.deepEqual(T.participantsLine(null), { text: "", full: "", more: 0 });
    assert.equal(T.participantsLine([p("ada", true), p("lead"), null, p("bo", true), p("you")]).text, "lead, you, helpers: ada, bo");
    const many = ["lead", "dev", "gus", "fen"].map((n) => p(n)).concat(["ada", "bo", "cass", "ede"].map((n) => p(n, true)));
    const line = T.participantsLine(many);
    assert.equal(T.PARTICIPANTS_SHOWN, 6);
    assert.equal(line.text, "lead, dev, gus, fen, helpers: ada, bo +2");
    assert.equal(line.full, "lead, dev, gus, fen, helpers: ada, bo, cass, ede");
    assert.equal(line.more, 2);
    assert.equal(T.participantsLine(many, 8).more, 0, "exactly the cap: no +N");
    assert.equal(T.participantsLine(many, 3).text, "lead, dev, gus +5");
    for (const bad of [0, -1, 2.5, "3", null]) assert.equal(T.participantsLine(many, bad).more, 2, `max ${bad} falls back to the default`);
  });
});

describe("making, renaming and handing over threads", () => {
  test("makeThread: owner first, members once, a topic, a time", () => {
    const t = T.makeThread({ id: "th-test0002", topic: "Ship it", from: "t1", members: ["t2", "t1", "t2", "", null], at: 7 });
    assert.deepEqual(t, { id: "th-test0002", topic: "Ship it", from: "t1", members: ["t1", "t2"], created: 7, messages: [] });
    const anon = T.makeThread({ id: "th-test0003", topic: "", members: "t2" });
    assert.equal(anon.from, "you");
    assert.equal(anon.topic, "untitled");
    assert.deepEqual(anon.members, ["you"]);
    assert.ok(Number.isFinite(anon.created));
    assert.equal(T.makeThread({ id: "a", topic: "x".repeat(300) }).topic.length, 200);
    assert.equal(T.makeThread({ id: "a", topic: "\u0001\u0002" }).topic, "untitled");
  });

  test("renameThread: whitespace folded, 80 at most, a note, the original untouched", () => {
    const t = thread();
    const r = T.renameThread(t, "  Parser\n\tport   done ", "t2", 9);
    assert.equal(r.topic, "Parser port done");
    assert.deepEqual(r.messages, [{ from: "t2", kind: "note", text: "t2 renamed the thread to Parser port done", at: 9 }]);
    assert.equal(t.topic, "Port the parser");
    assert.equal(t.messages.length, 0);
    assert.equal(T.renameThread(t, "x".repeat(81), "t2").topic.length, 80);
    assert.equal(T.renameThread(t, `${"x".repeat(79)}  y`, "t2").topic, "x".repeat(79), "a cut never leaves a trailing space");
    assert.equal(T.renameThread(t, "   ", "t2"), null);
    assert.equal(T.renameThread(t, "\u0001", "t2"), null);
    assert.equal(T.renameThread(null, "x", "t2"), null);
    assert.equal(T.renameThread(t, "New", undefined).messages[0].from, "you");
    assert.equal(T.renameThread({ ...t, messages: undefined }, "New", "t1").messages.length, 1);
  });

  test("setOwner: the owner joins, a note says so, the original untouched", () => {
    const t = thread();
    const r = T.setOwner(t, "t3", "t1", 4);
    assert.equal(r.from, "t3");
    assert.deepEqual(r.members, ["t1", "t2", "t3"]);
    assert.deepEqual(r.messages.at(-1), { from: "t1", kind: "note", text: "t1 made t3 the owner of the thread", at: 4 });
    assert.equal(t.from, "t1");
    assert.deepEqual(T.setOwner(t, "t2", "t1").members, ["t1", "t2"], "an existing member is not added twice");
    assert.equal(T.setOwner(t, "  ", "t1"), null);
    assert.equal(T.setOwner(null, "t3", "t1"), null);
    assert.equal(T.setOwner(t, "t3").messages.at(-1).from, "you");
  });

  test("recreatedOwner: a helper's parent, else the sender", () => {
    assert.equal(T.recreatedOwner("t2", "t1"), "t1");
    assert.equal(T.recreatedOwner("t1", null), "t1");
    assert.equal(T.recreatedOwner("t1", "t1"), "t1");
    assert.equal(T.recreatedOwner("you", null), "you");
  });

  test("threadState: the last result decides; an open question waits; a later message reopens", () => {
    const m = (kind, state) => ({ kind, state, text: "x", at: 1 });
    assert.equal(T.threadState(thread()), "open");
    assert.equal(T.threadState(null), "open");
    assert.equal(T.threadState({ messages: "x" }), "open");
    assert.equal(T.threadState(thread({ messages: [m("question")] })), "waiting");
    assert.equal(T.threadState(thread({ messages: [m("question"), m("answer")] })), "open");
    for (const s of T.RESULT_STATES) assert.equal(T.threadState(thread({ messages: [m("result", s)] })), s);
    assert.equal(T.threadState(thread({ messages: [m("result")] })), "done");
    assert.equal(T.threadState(thread({ messages: [m("result", "done"), m("note")] })), "open");
  });
});

describe("reading stored documents", () => {
  test("readThread: anything that is not a thread is null", () => {
    for (const bad of [null, undefined, "x", 5, [], {}, { id: "th-1" }, { id: "BAD", messages: [] }, { id: "th-1", messages: {} }, { id: "", messages: [] }]) assert.equal(T.readThread(bad), null, JSON.stringify(bad));
  });

  test("readThread: cleans every field and copies names from older messages", () => {
    const t = T.readThread({
      id: "th-test0001", topic: "\u0007Port\u0000", from: "t1", members: ["t1", "", null, "t2"], created: "12",
      names: { t9: { name: "gus" } },
      messages: [null, 5, "x", { from: "t2", kind: "weird", text: "y".repeat(5000), at: 3, name: "ada", helper: true }, { from: "t1", kind: "result", text: "ok", at: 4 }],
      extra: "dropped",
    });
    assert.equal(t.topic, "Port");
    assert.deepEqual(t.members, ["t1", "t2"]);
    assert.equal(t.created, 12);
    assert.equal(t.messages.length, 2);
    assert.equal(t.messages[0].kind, "note");
    assert.equal(t.messages[0].text.length, 4000, "never more than MAX_TEXT, even from an old document");
    assert.equal(t.messages[1].state, "done");
    assert.deepEqual(t.names, { t9: { name: "gus" }, t2: { name: "ada", helper: true } });
    assert.equal("extra" in t, false);
    const plain = T.readThread({ id: "th-1", messages: [] });
    assert.deepEqual(plain, { id: "th-1", topic: "untitled", from: "", members: [], created: 0, messages: [], base: 0, pages: [] }, "no names field when there are none; no pages (threadstore.js)");
  });

  test("readThread is stable: reading what it gave changes nothing", () => {
    const once = T.readThread({ id: "th-1", topic: "x", from: "t1", members: ["t1"], created: 1, messages: [{ from: "t1", kind: "ask", text: "go", at: 1, name: "lead" }] });
    assert.deepEqual(T.readThread(JSON.parse(JSON.stringify(once))), once);
  });

  test("readIndex: valid ids once each, in order", () => {
    assert.deepEqual(T.readIndex({ ids: ["th-1", "BAD", "th-2", "th-1", null, 4, "th-3"] }), ["th-1", "th-2", "th-3"]);
    for (const bad of [null, undefined, {}, { ids: "th-1" }, []]) assert.deepEqual(T.readIndex(bad), []);
  });

  test("sortThreads: newest activity first, a thread with no messages by its creation; the input untouched", () => {
    const a = thread({ id: "a", created: 50, messages: [{ at: 10 }] });
    const b = thread({ id: "b", created: 30, messages: [] });
    const c = thread({ id: "c", created: 1, messages: [{ at: 5 }, { at: 90 }] });
    const list = [a, b, c];
    assert.deepEqual(T.sortThreads(list).map((t) => t.id), ["c", "b", "a"]);
    assert.deepEqual(list.map((t) => t.id), ["a", "b", "c"]);
    assert.deepEqual(T.sortThreads([]), []);
  });

  test("helpersAfterParents: each helper right after its parent; cycles end", () => {
    const parent = { t2: "t1", t3: "t1", t4: "t2", t6: "t5", t9: "t8" };
    const of = (a) => parent[a] || null;
    assert.deepEqual(T.helpersAfterParents(["t4", "t3", "t5", "t1", "t2", "t6", "t9"], of), ["t5", "t6", "t1", "t3", "t2", "t4", "t9"]);
    assert.deepEqual(T.helpersAfterParents(["ta", "tb"], (a) => (a === "ta" ? "tb" : "ta")), ["ta", "tb"]);
    assert.deepEqual(T.helpersAfterParents(["t1"], () => "t1"), ["t1"], "its own parent is no parent");
    assert.deepEqual(T.helpersAfterParents([], of), []);
  });

  test("recipients: everyone but the sender and the person", () => {
    assert.deepEqual(T.recipients(thread({ members: ["t1", "t2", "you", "", "t3"] }), "t2"), ["t1", "t3"]);
    assert.deepEqual(T.recipients(null, "t1"), []);
  });
});

describe("mentions", () => {
  test("parseMentions: @ at the start or after whitespace, lowercase names, once each, in order", () => {
    assert.deepEqual(T.parseMentions("@ada please ask @bo and @ada again\n@cass\t@dev"), ["ada", "bo", "cass", "dev"]);
    assert.deepEqual(T.parseMentions("@all heads up"), ["all"]);
    assert.deepEqual(T.parseMentions("ping @api-v2_x, then @t3b."), ["api-v2_x", "t3b"]);
    assert.deepEqual(T.parseMentions("mail someone@example.com or a@b"), [], "emails are not mentions");
    assert.deepEqual(T.parseMentions("(@ada) and x@bo"), [], "an @ after punctuation is not a mention");
    assert.deepEqual(T.parseMentions("@Ada @BO"), [], "names are lowercase, as hc names are");
    assert.deepEqual(T.parseMentions("@-x @_y @"), []);
    for (const nothing of [null, undefined, "", 5]) assert.deepEqual(T.parseMentions(nothing), []);
  });

  test("parseMentions: quoted text and code are not read", () => {
    assert.deepEqual(T.parseMentions("run `@ada` then @bo"), ["bo"]);
    assert.deepEqual(T.parseMentions("```\n@ada\n@cass\n```\n@bo"), ["bo"]);
    assert.deepEqual(T.parseMentions('he said "@ada" and @bo'), ["bo"]);
    assert.deepEqual(T.parseMentions("he said \u201c@ada\u201d and @bo"), ["bo"]);
    assert.deepEqual(T.parseMentions("try '@ada' and @bo"), ["bo"]);
    assert.deepEqual(T.parseMentions("'@ada', then @bo"), ["bo"], "a single quote closing before punctuation");
    assert.deepEqual(T.parseMentions("don't wait, @ada can't either"), ["ada"], "apostrophes do not open quotes");
    assert.deepEqual(T.parseMentions('an "open quote @ada\nnext line'), ["ada"], "a quote never spans lines");
    assert.deepEqual(T.parseMentions("`unclosed @ada"), ["ada"]);
  });

  test("parseMentions on a huge text stays fast", () => {
    const text = `${"word @ada `code` \"q\" ".repeat(20000)}@bo`;
    const t0 = Date.now();
    assert.deepEqual(T.parseMentions(text), ["ada", "bo"]);
    assert.ok(Date.now() - t0 < 2000, "no catastrophic backtracking");
  });

  test("qualifyParent: a bare parent of a remote terminal is on that machine", () => {
    assert.equal(T.qualifyParent("studio/t1d", "t1"), "studio/t1");
    assert.equal(T.qualifyParent("t5", "t1"), "t1");
    assert.equal(T.qualifyParent("studio/t5", "other/t1"), "other/t1");
    assert.equal(T.qualifyParent("studio/t5", ""), "");
    assert.equal(T.qualifyParent("studio/t5", null), "");
  });

  test("findRoot: the topmost ancestor; a cycle gives its smallest address; too deep is null", () => {
    const parent = { t4: "t2", t2: "t1", "studio/t3": "t2", "studio/t2": "t1" };
    const of = (a) => parent[a] || null;
    assert.equal(T.findRoot("t1", of), "t1");
    assert.equal(T.findRoot("t4", of), "t1");
    assert.equal(T.findRoot("studio/t3", of), "studio/t1", "walks on the terminal's own machine");
    assert.equal(T.findRoot("tb", (a) => ({ tb: "tc", tc: "ta", ta: "tb" })[a]), "ta");
    // A chain of exactly max steps is fine; one more is unknown.
    const chain = (n) => (a) => { const i = Number(a.slice(1)); return i < n ? `t${i + 1}` : null; };
    assert.equal(T.findRoot("t0", chain(8)), "t8");
    assert.equal(T.findRoot("t0", chain(9)), null);
    assert.equal(T.findRoot("t0", chain(3), 2), null);
    assert.equal(T.findRoot("t0", chain(2), 2), "t2");
  });

  test("mentionAllowed: always-allowed pairs, then off, family, space and all", () => {
    const n = (address, parent = null, space = null, root = null) => ({ address, parent, space, root });
    const lead = n("t1", null, "harbor", "t1");
    const ada = n("t2", "t1", "harbor", "t1");
    const bo = n("t3", "t1", "harbor", "t1");
    const cass = n("t4", "t2", "harbor", "t1");
    const dev = n("t5", null, "harbor", "t5");
    const gus = n("t7", null, "lighthouse", "t7");
    const remoteKid = n("studio/t9", "t1", "builds", "t1");
    assert.equal(T.mentionAllowed("off", { address: "you" }, gus), true, "the person, always");
    for (const talk of ["off", "family", "space", "all", "bogus", undefined]) {
      assert.equal(T.mentionAllowed(talk, lead, ada), true, `${talk}: own child`);
      assert.equal(T.mentionAllowed(talk, ada, lead), true, `${talk}: own parent`);
    }
    assert.equal(T.mentionAllowed("off", ada, bo), false);
    assert.equal(T.mentionAllowed("family", ada, bo), true, "siblings");
    assert.equal(T.mentionAllowed("family", cass, bo), true, "same root");
    assert.equal(T.mentionAllowed("family", lead, cass), true, "a grandchild is family");
    assert.equal(T.mentionAllowed("family", lead, dev), false);
    assert.equal(T.mentionAllowed("space", lead, dev), true, "same space");
    assert.equal(T.mentionAllowed("space", lead, gus), false);
    assert.equal(T.mentionAllowed("space", n("t5", null, null, "t5"), n("t6", null, null, "t6")), false, "no space is not the same space");
    assert.equal(T.mentionAllowed("all", lead, gus), true);
    assert.equal(T.mentionAllowed("bogus", lead, cass), false, "an unknown Talk is off");
    assert.equal(T.mentionAllowed("family", n("t5", null, null, null), n("t6", null, null, null)), false, "unknown roots are not one family");
    // Root "t1" on studio is studio/t1, a different desk from t1 here.
    assert.equal(T.mentionAllowed("family", n("studio/t5", "studio/t4", null, "t1"), lead), false);
    assert.equal(T.mentionAllowed("family", n("studio/t5", "studio/t4", null, "t1"), n("studio/t6", "studio/t8", null, "studio/t1")), true);
    assert.equal(T.mentionAllowed("off", remoteKid, lead), true, "own parent across machines");
  });

  test("deliveryTargets: the owner plus mentions; @all or all for every member; never the sender or the person", () => {
    const t = thread({ from: "t1", members: ["t1", "t2", "t3", "t5", "you"] });
    const msg = (from, text) => ({ from, text, kind: "note" });
    assert.deepEqual(T.deliveryTargets(t, msg("t2", "done")), ["t1"]);
    assert.deepEqual(T.deliveryTargets(t, msg("t2", "see @bo"), ["t3"]), ["t3", "t1"]);
    assert.deepEqual(T.deliveryTargets(t, msg("t1", "my own note")), [], "the owner writing reaches nobody by default");
    assert.deepEqual(T.deliveryTargets(t, msg("t1", "@all stop")), ["t2", "t3", "t5"]);
    assert.deepEqual(T.deliveryTargets(t, msg("t1", "`@all` is text"), []), []);
    assert.deepEqual(T.deliveryTargets(t, msg("t2", "x"), [], true), ["t1", "t3", "t5"]);
    assert.deepEqual(T.deliveryTargets(t, msg("t2", "x"), ["t1", "t1"]), ["t1"], "once each");
    assert.deepEqual(T.deliveryTargets(t, msg("t2", "x"), "t3"), ["t1"], "mentions that are not a list are ignored");
    assert.deepEqual(T.deliveryTargets(null, msg("t2", "x")), []);
  });

  test("deliveryTargets: the person reaches every coordinator, and helpers only when mentioned", () => {
    const t = thread({ from: "t1", members: ["t1", "t2", "t3", "t5"] });
    const helpers = new Set(["t2", "t3"]);
    assert.deepEqual(T.deliveryTargets(t, { from: "you", text: "status?" }, [], false, helpers), ["t1", "t5"]);
    assert.deepEqual(T.deliveryTargets(t, { from: "you", text: "@ada status?" }, ["t2"], false, helpers), ["t2", "t1", "t5"]);
    assert.deepEqual(T.deliveryTargets(t, { from: "you", text: "x" }, [], false, ["t2"]), ["t1", "t2", "t3", "t5"], "helpers given as a non-Set count as none");
    assert.deepEqual(T.deliveryTargets({ ...t, from: "you" }, { from: "t5", text: "x" }), [], "an owner that is the person is never typed to");
  });
});
