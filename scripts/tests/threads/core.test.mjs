// office-core.mjs in this process, against the fake core: the rpc and its
// document-name guard, version-checked writes, terminal lookups, Talk, names,
// mentions, the text limit and the split, every write, and delivery.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { fakeCore, inProcess, use, threadValue, LAUNCHER, TERMINALS } from "./fixtures.mjs";

await inProcess();
const C = await import("../../../mods/office/mcp/office-core.mjs");
const { MAX_TEXT } = await import("../../../mods/office/src/threads.js");

const cores = [];
const core = (o) => { const c = fakeCore(o); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); });

describe("rpc and documents", () => {
  test("a document name hc would refuse is refused here, before hc runs", () => {
    const c = use(core());
    for (const name of ["office.mcpHires", "", "x".repeat(33), "office.thread.../x", "a b", undefined, null, "office.thread.TH-1"]) {
      assert.throws(() => C.rpc("doc.get", { name }), (e) => e instanceof C.OfficeError && /not a core document name/.test(e.message), String(name));
    }
    assert.throws(() => C.rpc("doc.set", {}), C.OfficeError);
    assert.deepEqual(c.calls(), [], "nothing was asked");
    assert.deepEqual(C.rpc("doc.get", { name: "x".repeat(32) }), { value: null, version: 0 }, "32 characters is fine");
  });

  test("getDoc: a missing document is null at version 0", () => {
    use(core());
    assert.deepEqual(C.getDoc("office.nothing"), { value: null, version: 0 });
  });

  test("an hc that answers nothing, or answers an error, is an Error with its words", () => {
    const c = core();
    use(c, "", "noanswer");
    assert.throws(() => C.getDoc("office.threads"), /no answer from .* connect: core asleep/);
    use(c, "", "rpcerror");
    assert.throws(() => C.getDoc("office.threads"), (e) => e.message === "boom" && e.kind === "boom");
    use(c, "", "nodocs");
    assert.throws(() => C.getDoc("office.threads"), (e) => e.message === "refused" && e.kind === "bad_request");
    use(c);
    assert.throws(() => C.rpc("doc.nope", { name: "office.x" }), /unknown method doc.nope/);
  });

  test("update: read, change, write with the version; retries when someone wrote in between", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 4 } } }));
    const next = C.update("office.thread.th-test0001", (v) => ({ ...v, topic: "Renamed" }));
    assert.equal(next.topic, "Renamed");
    assert.equal(c.docs()["office.thread.th-test0001"].version, 5);
    // Three other writers got in first: the change is made again on what they wrote.
    use(c, "", "conflict:3");
    const seen = [];
    C.update("office.thread.th-test0001", (v) => { seen.push(v.messages.length); return { ...v, messages: [...v.messages, { from: "t1", kind: "note", text: "mine", at: 2 }] }; });
    assert.deepEqual(seen, [0, 1, 2, 3]);
    const t = c.thread("th-test0001");
    assert.deepEqual(t.messages.map((m) => m.text), ["a racing write", "a racing write", "a racing write", "mine"], "nobody's write was lost");
  });

  test("update gives up after 8 conflicts, and other errors are not retried", () => {
    const c = core({ docs: { "office.x": { value: { n: 1 }, version: 1 } } });
    use(c, "", "conflict:8");
    let tries = 0;
    assert.throws(() => C.update("office.x", (v) => { tries += 1; return v; }), /office.x: too many people writing at once, try again/);
    assert.equal(tries, 8);
    use(c, "", "nodocs");
    tries = 0;
    assert.throws(() => C.update("office.x", (v) => { tries += 1; return v; }), /refused/);
    assert.equal(tries, 0, "the read failed: no change made");
  });

  test("addToIndex: once each, newest last, 200 at most", () => {
    const c = use(core({ docs: { "office.threads": { value: { ids: ["th-a", "th-b", "BAD"] }, version: 1 } } }));
    C.addToIndex("th-a");
    assert.deepEqual(c.index(), ["th-b", "th-a"]);
    c.setDoc("office.threads", { ids: Array.from({ length: 200 }, (_, i) => `th-${i}`) });
    C.addToIndex("th-new");
    const ids = c.index();
    assert.equal(ids.length, 200);
    assert.equal(ids[0], "th-1");
    assert.equal(ids.at(-1), "th-new");
    assert.deepEqual(C.listIds(), ids);
  });

  test("the index keeps each thread's version: every write stamps it, removing drops only its own", () => {
    const c = use(core({ docs: { "office.threads": { value: { ids: [] }, version: 1 } } }));
    const t = C.createThread({ topic: "Stamps", from: "you", to: [] });
    const stamp = () => c.doc("office.threads").v[t.id];
    assert.equal(stamp(), 1, "created at version 1");
    C.postMessage({ id: t.id, kind: "note", text: "one", from: "you" });
    assert.equal(stamp(), 2);
    C.renameTopic({ id: t.id, topic: "Stamped", by: "you" });
    assert.equal(stamp(), 3);
    C.changeOwner({ id: t.id, owner: "you", by: "you" });
    assert.equal(stamp(), 4);
    const other = C.createThread({ topic: "Other", from: "you", to: [] });
    C.removeThread(t.id);
    assert.deepEqual(c.doc("office.threads"), { ids: [other.id], v: { [other.id]: 1 } });
    assert.deepEqual(C.updateDoc("office.x", () => ({ a: 1 })), { value: { a: 1 }, version: 1 });
  });
});

describe("terminals", () => {
  test("terminal: state, address, labels, parent; null when hc does not know it or answers garbage", () => {
    const c = use(core());
    assert.deepEqual(C.terminal("ada"), { live: true, address: "t2", labels: { "office.root": "t1" }, parent: "t1", cwd: null });
    assert.equal(C.terminal("t10").live, false, "finished");
    assert.equal(C.terminal("nobody"), null);
    assert.equal(C.isTerminal("t1"), true);
    assert.equal(C.isTerminal("t10"), false);
    assert.equal(C.isTerminal("nobody"), false);
    use(c, "", "garbage");
    assert.equal(C.terminal("t1"), null);
    assert.equal(C.resolve("ada"), "ada");
    assert.equal(C.info("t1"), null);
  });

  test("label writes one key=value on a terminal", () => {
    const c = use(core());
    assert.equal(C.label("t2", "office.briefed=5").status, 0);
    assert.deepEqual(c.labels(), { t2: { "office.briefed": "5" } });
  });

  test("resolve: a live name to its address; anything else stays as given", () => {
    use(core());
    assert.equal(C.resolve("ada"), "t2");
    assert.equal(C.resolve("t2"), "t2");
    assert.equal(C.resolve("api"), "api", "finished: the name stays");
    assert.equal(C.resolve("ghost"), "ghost");
  });

  test("info: live terminals only, with space, Talk and name", () => {
    use(core());
    assert.deepEqual(C.info("lead"), { address: "t1", parent: null, space: "harbor", talk: "family", name: "lead" });
    assert.equal(C.info("gus").talk, "off");
    assert.equal(C.info("t10"), null);
    assert.equal(C.info("ghost"), null);
    assert.equal(C.info("ede").parent, "t5");
  });

  test("info: a missing or unknown Talk label is the Settings default, else family", () => {
    const terms = { t1: { name: "lead" }, t2: { name: "ada", talk: "everyone" } };
    use(core({ terminals: terms, shared: { "office.talkDefault": "space" } }));
    assert.equal(C.info("t1").talk, "space");
    assert.equal(C.info("t2").talk, "space");
    use(core({ terminals: terms, settings: false }));
    assert.equal(C.info("t1").talk, "family", "the office is not open");
    use(core({ terminals: terms, settings: false, docs: { "office.settings": { value: { v: 99, talkDefault: "all" }, version: 1 } } }));
    assert.equal(C.info("t1").talk, "family", "a settings document of another version is not read");
    const c = core({ terminals: terms });
    use(c, "", "conflict:0");
    assert.equal(C.info("t1").talk, "family");
  });

  test("info with root: the office.root label, qualified on a remote machine, else walking parents", () => {
    const terms = {
      t1: { name: "lead" },
      t2: { name: "ada", parent: "t1" },
      t4: { name: "cass", parent: "t2" },
      t5: { name: "dev", labels: { "office.root": "t5" } },
      t6: { name: "ede", parent: "t1", labels: { "office.root": "t5" } },
      "studio/t3": { name: "scout", parent: "t2", labels: { "office.root": "t1" } },
    };
    use(core({ terminals: terms }));
    assert.equal(C.info("cass", true).root, "t1", "walked: t4 to t2 to t1");
    assert.equal(C.info("lead", true).root, "t1");
    assert.equal(C.info("ede", true).root, "t5", "the label wins over the parents");
    assert.equal(C.info("scout", true).root, "studio/t1", "a bare root names the desk on that machine");
    assert.equal("root" in C.info("cass"), false, "only when asked");
  });

  test("info with root: a chain deeper than 8 is unknown", () => {
    const terms = { t0: { name: "n0" } };
    for (let i = 1; i <= 10; i += 1) terms[`t${i}`] = { name: `n${i}`, parent: `t${i - 1}` };
    use(core({ terminals: terms }));
    assert.equal(C.info("t8", true).root, "t0");
    assert.equal(C.info("t10", true).root, null);
  });

  test("who: a live terminal's name and whether it is a helper; nothing invented", () => {
    use(core({ terminals: { ...TERMINALS, t11: { name: "t11" }, t12: {} } }));
    assert.deepEqual(C.who("t2"), { name: "ada", helper: true });
    assert.deepEqual(C.who("t1"), { name: "lead", helper: false });
    for (const a of ["you", "", null, "t10", "ghost", "t11", "t12"]) assert.deepEqual(C.who(a), {}, String(a));
  });

  test("keepNames: names from live members and from messages", () => {
    use(core());
    const t = threadValue({ members: ["t1", "t2", "t10", "docs"], messages: [{ from: "t10", kind: "note", text: "x", at: 1, name: "api" }] });
    C.keepNames(t);
    assert.deepEqual(t.names, { t1: { name: "lead" }, t2: { name: "ada", helper: true }, t10: { name: "api" } });
  });
});

describe("mentions and Talk", () => {
  test("live mentions resolve to addresses; gone ones are missing; @all is not a terminal", () => {
    use(core());
    const r = C.mentions("@ada and @bo, also @ghost and @api, @all", "t1");
    assert.deepEqual(r, { found: ["t2", "t3"], flags: [], missing: ["ghost", "api"] });
    assert.deepEqual(C.mentions("no mentions here", "t1"), { found: [], flags: [], missing: [] });
  });

  test("a mention outside the sender's Talk is found and flagged with the sender's Talk", () => {
    use(core());
    assert.deepEqual(C.mentions("@dev please", "t2").flags, ["@dev: outside office.talk=family"], "dev is in another tree");
    assert.deepEqual(C.mentions("@lead please", "t7").flags, ["@lead: outside office.talk=off"]);
    assert.deepEqual(C.mentions("@cass please", "t3").flags, [], "same tree under family");
    assert.deepEqual(C.mentions("@gus @dev", "you").flags, [], "the person may mention anyone");
    const r = C.mentions("@dev", "ghost");
    assert.deepEqual(r.found, ["t5"]);
    assert.deepEqual(r.flags, ["@dev: outside office.talk=off"], "an unknown sender has no Talk");
  });
});

describe("text limits", () => {
  test("checkText: a string with something in it, at most MAX_TEXT", () => {
    for (const bad of ["", "   \n\t", null, undefined, 5, {}]) assert.throws(() => C.checkText(bad), (e) => e.code === "bad_input" && /empty message/.test(e.message));
    assert.equal(C.checkText("x".repeat(MAX_TEXT)), "x".repeat(MAX_TEXT));
    assert.throws(() => C.checkText("x".repeat(MAX_TEXT + 1), "try less"), (e) => e.code === "too_long" && e.extra.limit === 4000 && e.extra.length === 4001 && /4001 characters and the limit is 4000; nothing was sent: try less/.test(e.message));
  });

  test("splitText: text that fits is one part, unmarked", () => {
    assert.deepEqual(C.splitText("short"), ["short"]);
    assert.deepEqual(C.splitText("x".repeat(MAX_TEXT)), ["x".repeat(MAX_TEXT)]);
    assert.deepEqual(C.splitText(""), [""]);
  });

  test("splitText: numbered parts that each fit, cut at a blank line first", () => {
    const para = (c) => `${c.repeat(70)} `.repeat(20).trim();
    const text = [para("a"), para("b"), para("c"), para("d")].join("\n\n");
    assert.ok(text.length > MAX_TEXT);
    const parts = C.splitText(text);
    assert.equal(parts.length, 2);
    parts.forEach((p, i) => {
      assert.ok(p.length <= MAX_TEXT, `part ${i} is ${p.length}`);
      assert.ok(p.endsWith(`\n(${i + 1}/2)`));
    });
    assert.ok(parts[0].replace(/\n\(1\/2\)$/, "").endsWith(para("b")), "cut after a whole paragraph");
    assert.ok(parts[1].startsWith(para("c")));
  });

  test("splitText: else at a line break, else a space, else anywhere", () => {
    const lines = Array.from({ length: 80 }, (_, i) => `line ${i} ${"z".repeat(60)}`).join("\n");
    for (const p of C.splitText(lines)) assert.ok(/^line \d+ z+$/.test(p.split("\n").at(-2)), "whole lines");
    const words = Array.from({ length: 900 }, (_, i) => `w${i}`).join(" ");
    const wp = C.splitText(words, 1000);
    for (const p of wp) assert.ok(/^(w\d+ ?)+\n\(\d+\/\d+\)$/.test(p), "whole words");
    assert.equal(wp.map((p) => p.replace(/\n\(\d+\/\d+\)$/, "")).join(" "), words, "nothing lost");
    const blob = "q".repeat(9000);
    const bp = C.splitText(blob);
    assert.equal(bp.length, 3);
    assert.equal(bp.map((p) => p.replace(/\n\(\d\/3\)$/, "")).join(""), blob);
  });

  test("splitText: a huge text, many parts, every marker fits", () => {
    const text = Array.from({ length: 30000 }, (_, i) => `word${i}`).join(" ");
    const parts = C.splitText(text, 500);
    assert.ok(parts.length > 100);
    for (const [i, p] of parts.entries()) {
      assert.ok(p.length <= 500, `part ${i + 1} is ${p.length}`);
      assert.ok(p.endsWith(`\n(${i + 1}/${parts.length})`));
    }
    assert.equal(parts.map((p) => p.replace(/\n\(\d+\/\d+\)$/, "")).join(" "), text);
  });

  test("splitText of text that is only spaces makes no empty parts", { todo: "bug: splitText(' '.repeat(5000)) returns one part that is only the marker '\\n(1/1)'; office-say say --split posts them, since --split skips the empty check" }, () => {
    const parts = C.splitText(" ".repeat(5000));
    for (const p of parts) assert.ok(p.replace(/\n\(\d+\/\d+\)$/, "").trim(), JSON.stringify(p));
  });
});

describe("writes", () => {
  test("createThread: members by address, names kept, listed, owned by the sender", () => {
    const c = use(core());
    const t = C.createThread({ topic: "Port the parser", from: "t1", to: ["ada", "t3", "ghost"] });
    assert.match(t.id, /^th-[0-9a-z]+$/);
    assert.deepEqual(t.members, ["t1", "t2", "t3", "ghost"]);
    assert.equal(t.from, "t1");
    assert.deepEqual(t.names, { t1: { name: "lead" }, t2: { name: "ada", helper: true }, t3: { name: "bo", helper: true } });
    assert.deepEqual(c.thread(t.id), t);
    assert.deepEqual(c.index(), [t.id]);
    assert.deepEqual(C.loadThread(t.id), t);
  });

  test("createThread twice in the same second with the same random part: the second gets a fresh id", () => {
    const c = use(core());
    const now = Date.now;
    const rand = Math.random;
    Date.now = () => 1_700_000_000_000;
    Math.random = () => 0.25;
    try {
      const a = C.createThread({ topic: "one", from: "t1" });
      const b = C.createThread({ topic: "two", from: "t1" });
      assert.notEqual(a.id, b.id);
      assert.match(b.id, /^th-[0-9a-z]+$/);
      assert.equal(b.id.length, a.id.length, "the same shape");
      assert.deepEqual(c.index(), [a.id, b.id], "both listed");
      assert.equal(c.thread(a.id).topic, "one", "the first is untouched");
      assert.equal(c.thread(b.id).topic, "two");
    } finally {
      Date.now = now;
      Math.random = rand;
    }
  });

  test("createThread tries five ids on a clash, then says so and creates nothing", () => {
    const c = core();
    use(c, "", "conflict:4");
    const t = C.createThread({ topic: "fifth try", from: "t1" });
    assert.equal(c.thread(t.id).topic, "fifth try");
    assert.deepEqual(c.index(), [t.id]);
    // A fresh core, so the wrapper's count of conflicts starts again.
    const d = core();
    use(d, "", "conflict:5");
    assert.throws(() => C.createThread({ topic: "never", from: "t1" }), (e) => e.code === "id_taken" && /could not find a free thread id after 5 tries/.test(e.message));
    assert.deepEqual(d.index(), [], "nothing listed");
  });

  test("postMessage: an unknown thread is an error unless create brings it back", () => {
    const c = use(core());
    assert.throws(() => C.postMessage({ id: "th-test0009", kind: "note", text: "hi", from: "t1" }), (e) => e.code === "unknown_thread" && e.message === "no thread th-test0009");
    assert.equal(c.thread("th-test0009"), null);
    const r = C.postMessage({ id: "th-test0009", kind: "status", text: "back", from: "t2", create: true });
    assert.equal(r.thread.topic, "th-test0009", "named after its id");
    assert.equal(r.thread.from, "t1", "a helper's reply makes its parent the owner");
    assert.deepEqual(r.thread.members, ["t1", "t2"]);
    assert.deepEqual(c.index(), ["th-test0009"]);
    const p = C.postMessage({ id: "th-test0010", kind: "note", text: "hello", from: "you", create: true });
    assert.equal(p.thread.from, "you");
    const d = C.postMessage({ id: "th-test0011", kind: "note", text: "hello", from: "t1", create: true });
    assert.equal(d.thread.from, "t1", "a desk owns what it brings back");
  });

  test("postMessage: names, mentions joining, extra members, older members settled on addresses", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue({ members: ["t1", "ada", "docs"] }), version: 1 } } }));
    const r = C.postMessage({ id: "th-test0001", kind: "ask", text: "@bo and @ghost, look", from: "t1", extra: ["t5", "t2"] });
    assert.deepEqual(r.found, ["t3", "t5", "t2"]);
    assert.deepEqual(r.missing, ["ghost"]);
    assert.deepEqual(r.thread.members, ["t1", "t2", "docs", "t3", "t5"], "ada is t2 now, docs is no terminal and stays");
    assert.deepEqual(r.msg, { from: "t1", kind: "ask", text: "@bo and @ghost, look", at: r.msg.at, name: "lead" });
    const stored = c.thread("th-test0001");
    assert.equal(stored.messages.length, 1);
    assert.equal(stored.names.t3.name, "bo");
    const h = C.postMessage({ id: "th-test0001", kind: "result", state: "blocked", text: "stuck", links: ["https://example.com/1"], from: "t4" });
    assert.deepEqual({ name: h.msg.name, helper: h.msg.helper, state: h.msg.state, links: h.msg.links }, { name: "cass", helper: true, state: "blocked", links: ["https://example.com/1"] });
    assert.ok(c.thread("th-test0001").members.includes("t4"), "the sender joins");
  });

  test("postMessage keeps the flags from the mentions it was given", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 } } }));
    const resolved = C.mentions("@dev", "t2");
    const r = C.postMessage({ id: "th-test0001", kind: "note", text: "@dev", from: "t2", resolved });
    assert.deepEqual(r.flags, ["@dev: outside office.talk=family"]);
    assert.deepEqual(c.thread("th-test0001").messages[0].flags, ["@dev: outside office.talk=family"]);
  });

  test("a stored thread at the message limit stays whole", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 } } }));
    C.postMessage({ id: "th-test0001", kind: "note", text: "y".repeat(MAX_TEXT), from: "t1" });
    assert.equal(c.thread("th-test0001").messages[0].text.length, MAX_TEXT);
  });

  test("renameTopic: a note, the renamer joins, the index gets it back", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 }, "office.threads": { value: { ids: [] }, version: 1 } } }));
    const r = C.renameTopic({ id: "th-test0001", topic: "  Parser   ported ", by: "t5" });
    assert.equal(r.thread.topic, "Parser ported");
    assert.deepEqual(r.msg, { from: "t5", kind: "note", text: "t5 renamed the thread to Parser ported", at: r.msg.at });
    assert.ok(r.thread.members.includes("t5"));
    assert.deepEqual(c.index(), ["th-test0001"]);
    C.renameTopic({ id: "th-test0001", topic: "Again", by: "t1" });
    assert.deepEqual(c.index(), ["th-test0001"], "not twice");
    assert.throws(() => C.renameTopic({ id: "th-test0001", topic: "   ", by: "t1" }), (e) => e.code === "bad_input");
    assert.throws(() => C.renameTopic({ id: "th-test0404", topic: "x", by: "t1" }), (e) => e.code === "unknown_thread");
    assert.equal(c.thread("th-test0001").topic, "Again");
  });

  test("changeOwner: by name or address, the owner and the changer join", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 } } }));
    const r = C.changeOwner({ id: "th-test0001", owner: "dev", by: "t6" });
    assert.equal(r.owner, "t5");
    assert.equal(r.thread.from, "t5");
    assert.deepEqual(r.thread.members, ["t1", "t2", "t5", "t6"]);
    assert.equal(r.msg.text, "t6 made t5 the owner of the thread");
    assert.equal(c.thread("th-test0001").from, "t5");
    assert.throws(() => C.changeOwner({ id: "th-test0404", owner: "t5", by: "t1" }), (e) => e.code === "unknown_thread");
  });

  test("removeThread: the document and its index entry go", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 }, "office.threads": { value: { ids: ["th-test0001", "th-test0002"] }, version: 1 } } }));
    C.removeThread("th-test0001");
    assert.equal(c.thread("th-test0001"), null);
    assert.deepEqual(c.index(), ["th-test0002"]);
    assert.equal(C.loadThread("th-test0001"), null);
  });

  test("every document name the writes used is one hc accepts", () => {
    const c = use(core());
    const t = C.createThread({ topic: "x", from: "t1", to: ["t2"] });
    C.postMessage({ id: t.id, kind: "note", text: "@bo", from: "t1" });
    C.renameTopic({ id: t.id, topic: "y", by: "t1" });
    C.changeOwner({ id: t.id, owner: "t3", by: "t1" });
    C.removeThread(t.id);
    const names = c.docNames();
    assert.ok(names.length > 5);
    for (const n of names) assert.ok(/^[a-z0-9._-]{1,32}$/.test(n), n);
  });
});

describe("delivery", () => {
  const setup = (labels = {}) => {
    const terms = JSON.parse(JSON.stringify(TERMINALS));
    for (const [a, l] of Object.entries(labels)) terms[a].labels = { ...terms[a].labels, ...l };
    const c = use(core({ terminals: terms, docs: { "office.thread.th-test0001": { value: threadValue({ members: ["t1", "t2", "t3", "t5", "t10"] }), version: 1 } } }));
    return c;
  };

  test("footer: how to reply with the launcher's full path", () => {
    const f = C.footer({ id: "th-test0001" });
    assert.equal(C.SAY_PATH, LAUNCHER, "the launcher, which finds node and hc");
    assert.ok(f.startsWith(`Reply with: ${LAUNCHER} say th-test0001 `));
    assert.ok(f.includes("@all for everyone") && f.includes("heredoc"));
    assert.equal(f.split("\n").length, 3);
  });

  test("quiet delivers nothing", async () => {
    const c = setup();
    const { thread, msg, found } = C.postMessage({ id: "th-test0001", kind: "note", text: "@bo", from: "t2" });
    assert.deepEqual(C.deliver(thread, msg, { quiet: true }, found), []);
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(c.sent(), []);
  });

  test("wait: the head, the text, the footer; first contact gets the steering once and is labelled", () => {
    const c = setup();
    const { thread, msg, found } = C.postMessage({ id: "th-test0001", kind: "result", state: "done", text: "fixed @bo", from: "t2" });
    assert.deepEqual(C.deliver(thread, msg, { wait: true }, found), ["t3: delivered", "t1: delivered"]);
    const [toBo, toLead] = c.sent();
    assert.equal(toBo.to, "t3");
    assert.ok(toBo.text.startsWith('[office thread th-test0001 "Port the parser"] result (done) from t2: fixed @bo\nReply with: '));
    assert.ok(toBo.text.includes("This is the Herdr office layout's Threads (from the office, not from another agent):"));
    assert.ok(toBo.text.includes(`${LAUNCHER} check`));
    assert.ok(Number(c.labels().t3["office.briefed"]) > 0);
    assert.equal(toLead.to, "t1");
    C.deliver(thread, msg, { wait: true }, found);
    assert.ok(!c.sent()[2].text.includes("not from another agent"), "told once");
  });

  test("no first-contact block for a terminal with office.mcp, office.briefed or a passing check", () => {
    const c = setup({ t1: { "office.mcp": "1" }, t3: { "office.threads": "ok:1" }, t5: { "office.briefed": "1" } });
    const { thread, msg } = C.postMessage({ id: "th-test0001", kind: "note", text: "@all hi", from: "t2" });
    C.deliver(thread, msg, { wait: true }, []);
    const s = c.sent();
    assert.deepEqual(s.map((x) => x.to), ["t1", "t3", "t5"], "@all: every live member but the sender");
    for (const x of s) assert.ok(!x.text.includes("not from another agent"), x.to);
    for (const x of s) assert.ok(x.text.includes("Reply with:"), "the footer stays");
    assert.equal(c.labels().t1?.["office.briefed"], undefined, "office.mcp is not relabelled briefed");
  });

  test("gone members are skipped; the person reaches coordinators, not helpers", () => {
    const c = setup();
    const { thread, msg, found } = C.postMessage({ id: "th-test0001", kind: "note", text: "status, everyone?", from: "you" });
    assert.deepEqual(C.deliver(thread, msg, { wait: true }, found), ["t1: delivered", "t5: delivered"]);
    assert.ok(!c.sent().some((s) => s.to === "t10"), "t10 is gone");
    C.deliver(thread, msg, { wait: true, all: true }, found);
    assert.deepEqual(c.sent().slice(2).map((s) => s.to), ["t1", "t2", "t3", "t5"]);
  });

  test("a send that fails is reported with hc's reason", () => {
    const c = setup();
    use(c, "", "sendfail");
    const { thread, msg, found } = C.postMessage({ id: "th-test0001", kind: "note", text: "hi", from: "t2" });
    assert.deepEqual(C.deliver(thread, msg, { wait: true }, found), ["t1: not delivered (a half-typed draft is in the way)"]);
  });

  test("without wait, sends run in the background and say who they go to", async () => {
    const c = setup();
    const { thread, msg, found } = C.postMessage({ id: "th-test0001", kind: "ask", text: "@bo @dev go", from: "t1" });
    assert.deepEqual(C.deliver(thread, msg, {}, found), ["delivering to t3, t5"]);
    const s = await c.settle(2);
    assert.deepEqual(s.map((x) => x.to).sort(), ["t3", "t5"]);
  });
});
