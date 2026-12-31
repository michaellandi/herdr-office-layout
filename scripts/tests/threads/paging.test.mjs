// threadstore.js: a long thread paged over archive pages. First against an
// in-memory backend (fast, and a write can be made to fail or race at any
// point), then through office-core, office-say and the MCP server against
// the fake core, including a thread kept on another machine ("studio").
// Every name and message is invented.
import { test, describe, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as S from "../../../mods/office/src/threadstore.js";
import * as T from "../../../mods/office/src/threads.js";
import { DOC_NAME } from "../../../mods/office/src/settingsdoc.js";
import { fakeCore, inProcess, use, say, TERMINALS } from "./fixtures.mjs";

await inProcess();
const C = await import("../../../mods/office/mcp/office-core.mjs");
const M = await import("../../../mods/office/mcp/office-mcp.mjs");

// Documents in memory, with the core's version check. `hook(name, value)`
// runs before each write and may throw (a crash) or write first (a race).
function memory() {
  const docs = new Map();
  const writes = [];
  const mem = {
    docs,
    writes,
    hook: null,
    get: (name) => {
      const d = docs.get(name);
      return d ? { value: structuredClone(d.value), version: d.version } : { value: null, version: 0 };
    },
    set: (name, value, version) => {
      if (mem.hook) mem.hook(name, value);
      const have = docs.get(name)?.version || 0;
      if (have !== version) throw Object.assign(new Error("conflict"), { kind: "conflict" });
      docs.set(name, { value: structuredClone(value), version: have + 1 });
      writes.push(name);
      return have + 1;
    },
  };
  return mem;
}

const ID = "th-pagetest1";
const body = (i, size) => `Report ${i}: the harbor build is green and the docs are next. `.repeat(Math.ceil(size / 60)).slice(0, size);
const msg = (i, size = 2000, from = i % 2 ? "t2" : "t1") => T.makeMessage({ from, kind: "note", text: `#${i} ${body(i, size)}`, at: 1_000_000 + i });
const fresh = () => ({ ...T.makeThread({ id: ID, topic: "Harbor release", from: "t1", members: ["t1", "t2"], at: 1 }), base: 0, pages: [], paged: T.PAGED });
const append = (store, i, size) => store.writeThread(ID, (t) => {
  const th = t || fresh();
  th.messages.push(msg(i, size));
  return th;
});
// Every message once, in order: #0, #1, ... #n-1.
const numbersOf = (t) => t.messages.map((m) => Number(/^#(\d+) /.exec(m.text)[1]));
const allThere = (t, n) => assert.deepEqual(numbersOf(t), Array.from({ length: n }, (_, i) => i));

describe("names fit the core's rule", () => {
  test("pages of a newId id, and of the longest id a main document allows", () => {
    const id = T.newId(Date.UTC(2999, 11, 31), () => 0.99);
    for (const n of [1, 9, 10, 999, 9_999_999]) assert.ok(DOC_NAME.test(S.pageDoc(id, n)), `${id} page ${n}`);
    const longest = "x".repeat(18);
    assert.ok(DOC_NAME.test(T.threadDoc(longest)));
    assert.equal(S.pageDoc(longest, 999), `office.tp.${longest}.999`);
    assert.throws(() => S.pageDoc(longest, 1000), (e) => e.kind === "bad_name");
    for (const bad of [0, -1, 1.5, "1"]) assert.throws(() => S.pageDoc(id, bad), (e) => e.kind === "bad_name");
    assert.equal(S.isPageDoc(S.pageDoc(id, 3)), true);
    assert.equal(S.isPageDoc(T.threadDoc(id)), false);
  });

  test("docBytes counts UTF-8 bytes of the JSON, as the core does", () => {
    for (const v of [{ a: "plain" }, { a: "café" }, { a: "→ ok" }, { a: "a😀b" }, ["x"], null]) assert.equal(S.docBytes(v), Buffer.byteLength(JSON.stringify(v)), JSON.stringify(v));
    assert.equal(S.docBytes(undefined), 0);
  });
});

describe("a 3 MB thread", () => {
  test("pages as it grows: every document under PAGE_MAX, each page written once, every message once", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    const n = 1500;
    for (let i = 0; i < n; i += 1) append(store, i, 2000);
    const main = mem.get(T.threadDoc(ID)).value;
    const pageNames = [...mem.docs.keys()].filter(S.isPageDoc);
    let total = S.docBytes(main);
    for (const [name, d] of mem.docs) {
      assert.ok(S.docBytes(d.value) <= S.PAGE_MAX, `${name} is ${S.docBytes(d.value)} bytes`);
      total += S.isPageDoc(name) ? S.docBytes(d.value) : 0;
    }
    assert.ok(total > 3_000_000, `the thread is ${total} bytes`);
    assert.ok(pageNames.length >= 7, `${pageNames.length} pages`);
    for (const p of pageNames) assert.equal(mem.writes.filter((w) => w === p).length, 1, `${p} written once`);
    const t = store.getThread(ID, { last: Infinity });
    allThere(t, n);
    assert.equal(t.first, 0);
    assert.equal(T.messageCount(t), n);
    const m = T.readThread(main);
    assert.equal(m.base + m.messages.length, n);
    assert.equal(m.pages.reduce((k, p) => k + p.count, 0), m.base);
    assert.deepEqual(m.pages.map((p) => p.n), pageNames.map((_, k) => k + 1));
    assert.equal(T.messageCount(m), n, "the summary counts every message (threadsum.js uses messageCount)");
    // The newest few without reading every page; all, a page at a time.
    const last5 = store.getThread(ID, { last: 5 });
    assert.deepEqual(numbersOf(last5), [n - 5, n - 4, n - 3, n - 2, n - 1]);
    assert.equal(last5.first, n - 5);
    const lastMore = store.getThread(ID, { last: m.messages.length + 3 });
    assert.equal(lastMore.messages.length, m.messages.length + 3);
    assert.equal(lastMore.first, n - m.messages.length - 3);
    const p1 = store.getPage(ID, 1);
    assert.equal(p1.start, 0);
    assert.deepEqual(numbersOf(p1), Array.from({ length: p1.messages.length }, (_, i) => i));
    assert.equal(store.getPage(ID, 999), null);
  });

  test("pageBefore and joinOlder walk back from the main document to the first page", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < 700; i += 1) append(store, i, 2000);
    const main = store.main(ID).thread;
    let older = [];
    for (;;) {
      const want = S.pageBefore(main, main.base - older.length);
      if (!want) break;
      older = [...store.getPage(ID, want.n).messages, ...older];
    }
    const joined = S.joinOlder(main, older);
    assert.equal(joined.first, 0);
    allThere(joined, 700);
    assert.equal(S.pageBefore(main, 0), null);
    assert.equal(S.pageBefore(main, 1), null, "not at a page edge");
    assert.equal(S.pageBefore(null, 3), null);
  });
});

describe("crashes and races", () => {
  test("a crash after the page and before the main document: nothing lost, nothing twice, the page taken as it is", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    let i = 0;
    for (; i < 199; i += 1) append(store, i, 2000);
    let crashed = false;
    mem.hook = (name) => {
      if (name === T.threadDoc(ID) && mem.docs.has(S.pageDoc(ID, 1)) && !crashed) {
        crashed = true;
        throw new Error("power cut");
      }
    };
    // Append until the first rollover, which crashes between its two writes.
    let lost = null;
    for (; !crashed; i += 1) {
      try {
        append(store, i, 2000);
      } catch (e) {
        lost = i;
        assert.equal(e.message, "power cut");
      }
    }
    mem.hook = null;
    assert.ok(mem.docs.has(S.pageDoc(ID, 1)), "the page was written");
    assert.equal(T.readThread(mem.get(T.threadDoc(ID)).value).pages.length, 0, "the main document does not list it yet");
    // The message that crashed was never stored; the next one adopts the page.
    const pageWrites = mem.writes.filter((w) => w === S.pageDoc(ID, 1)).length;
    append(store, lost, 2000);
    assert.equal(mem.writes.filter((w) => w === S.pageDoc(ID, 1)).length, pageWrites, "the page was not written again");
    allThere(store.getThread(ID, { last: Infinity }), lost + 1);
  });

  test("two writers at once: the loser retries on the version conflict; both messages once, in order", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < 50; i += 1) append(store, i, 2000);
    let raced = false;
    mem.hook = (name) => {
      if (name !== T.threadDoc(ID) || raced) return;
      raced = true;
      // Someone else writes #50 while we were about to write #51.
      append(S.makeStore({ ...mem, set: (n, v, ver) => { const h = mem.hook; mem.hook = null; try { return mem.set(n, v, ver); } finally { mem.hook = h; } } }), 50, 2000);
    };
    append(store, 51, 2000);
    mem.hook = null;
    allThere(store.getThread(ID, { last: Infinity }), 52);
  });

  test("two writers racing through the same rollover cut the same page; it is written once", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    let i = 0;
    for (; i < 199; i += 1) append(store, i, 2000);
    // Find the append that rolls over, then replay it with a rival that wins the main document.
    let rival = false;
    mem.hook = (name) => {
      if (name !== T.threadDoc(ID) || rival || !mem.docs.has(S.pageDoc(ID, 1))) return;
      rival = true;
      const h = mem.hook;
      mem.hook = null;
      try {
        // The rival saw the same thread plus its own message: its page 1 is the same one.
        S.makeStore(mem).writeThread(ID, (t) => {
          t.messages.push(msg(10_000, 2000));
          return t;
        });
      } finally {
        mem.hook = h;
      }
    };
    while (!rival) append(store, i++, 2000);
    mem.hook = null;
    const all = store.getThread(ID, { last: Infinity });
    const nums = numbersOf(all);
    assert.equal(nums.filter((x) => x === 10_000).length, 1, "the rival's message once");
    assert.deepEqual(nums.filter((x) => x !== 10_000), Array.from({ length: i }, (_, k) => k), "ours once each, in order");
    assert.equal(mem.writes.filter((w) => w === S.pageDoc(ID, 1)).length, 1, "page 1 written once");
  });

  test("a page between another writer's two writes is a conflict, not written over; an unlisted page with another start is", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < 199; i += 1) append(store, i, 2000);
    // Someone else's page 1 that starts here but holds other messages.
    mem.docs.set(S.pageDoc(ID, 1), { value: { id: ID, n: 1, start: 0, messages: [msg(77_777)] }, version: 1 });
    assert.throws(() => { for (let i = 199; i < 260; i += 1) append(store, i, 2000); }, (e) => e.kind === "busy");
    // A leftover from a thread deleted under the same id: another start, written over.
    mem.docs.set(S.pageDoc(ID, 1), { value: { id: ID, n: 1, start: 40, messages: [msg(88_888)] }, version: 3 });
    for (let i = 199; i < 260; i += 1) append(store, i, 2000);
    const all = store.getThread(ID, { last: Infinity });
    assert.ok(!numbersOf(all).includes(88_888) && !numbersOf(all).includes(77_777));
    assert.equal(numbersOf(all).length, T.messageCount(store.main(ID).thread));
  });

  test("a relayed mark set after the page was cut does not stop it being taken", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    const t = { ...fresh(), messages: Array.from({ length: 260 }, (_, i) => msg(i)) };
    const page = S.nextPage(t);
    const marked = { ...t, messages: t.messages.map((m, k) => (k === 0 ? { ...m, relayed: true } : m)) };
    assert.equal(S.pageFits(page, marked), true);
    assert.equal(S.pageFits(page, { ...t, base: 5 }), false, "another start");
    assert.equal(S.pageFits(null, t), false);
    assert.equal(S.pageFits({ ...page, messages: t.messages }, t), false, "it may not take every message");
    void store;
  });

  test("too many writers at once: a busy error after the tries", () => {
    const mem = memory();
    const store = S.makeStore(mem, { tries: 3 });
    append(store, 0);
    mem.hook = (name) => { if (name === T.threadDoc(ID)) { const d = mem.docs.get(name); mem.docs.set(name, { ...d, version: d.version + 1 }); } };
    assert.throws(() => append(store, 1), (e) => e.kind === "busy");
    mem.hook = () => { throw Object.assign(new Error("core gone"), { kind: "unavailable" }); };
    assert.throws(() => append(store, 1), /core gone/);
    mem.hook = null;
    assert.deepEqual(store.writeThread("th-none1", () => null), { thread: null, version: null, pages: 0 }, "nothing to write");
    assert.equal(mem.docs.has(T.threadDoc("th-none1")), false);
  });
});

describe("old threads and old writers", () => {
  test("an unpaged 1 MB thread is paged on its next message, under the same id", () => {
    const mem = memory();
    const old = { id: ID, topic: "Harbor release", from: "t1", members: ["t1", "t2"], created: 1, messages: Array.from({ length: 480 }, (_, i) => msg(i, 2000)) };
    mem.docs.set(T.threadDoc(ID), { value: old, version: 9 });
    assert.ok(S.docBytes(old) > 900_000);
    const store = S.makeStore(mem);
    const r = append(store, 480, 2000);
    assert.ok(r.pages >= 2, `${r.pages} pages written`);
    const main = mem.get(T.threadDoc(ID)).value;
    assert.equal(main.id, ID);
    assert.equal(main.paged, T.PAGED);
    assert.ok(S.docBytes(main) <= S.PAGE_MAX);
    allThere(store.getThread(ID, { last: Infinity }), 481);
  });

  test("an older office-say that dropped the page list: the pages are found again", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < 400; i += 1) append(store, i, 2000);
    const main = mem.get(T.threadDoc(ID));
    const { pages, base, paged, ...dropped } = main.value;
    void pages; void base; void paged;
    dropped.messages.push(msg(400));
    mem.docs.set(T.threadDoc(ID), { value: dropped, version: main.version + 1 });
    allThere(store.getThread(ID, { last: Infinity }), 401);
    append(store, 401, 2000);
    const after = mem.get(T.threadDoc(ID)).value;
    assert.equal(after.paged, T.PAGED);
    assert.ok(after.pages.length >= 2, "listed again");
    allThere(store.getThread(ID, { last: Infinity }), 402);
  });

  test("readPaging: only a run of pages from 1 counts; base is their total", () => {
    assert.deepEqual(T.readPaging({ pages: [{ n: 1, count: 3, first_at: 1, last_at: 2 }, { n: 2, count: 2 }], base: 99 }), { base: 5, pages: [{ n: 1, count: 3, first_at: 1, last_at: 2 }, { n: 2, count: 2, first_at: 0, last_at: 0 }] });
    assert.deepEqual(T.readPaging({ pages: [{ n: 1, count: 3 }, { n: 3, count: 2 }] }).base, 3, "a gap ends the run");
    assert.deepEqual(T.readPaging({ pages: [{ n: 1, count: 0 }] }), { base: 0, pages: [] });
    assert.deepEqual(T.readPaging(null), { base: 0, pages: [] });
    assert.equal(T.readPaging({ paged: T.PAGED }).paged, T.PAGED);
    assert.equal(S.readPage({ id: ID, n: 2, start: 0, messages: [] }, ID, 1), null);
    assert.equal(S.readPage({ id: ID, n: 1, start: -1, messages: [] }, ID, 1), null);
    assert.equal(S.readPage(null, ID, 1), null);
  });

  test("removeThread takes its pages too; the id can start again", () => {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < 250; i += 1) append(store, i, 2000);
    store.removeThread(ID);
    for (const [name, d] of mem.docs) if (name !== "office.threads") assert.equal(d.value, null, name);
    for (let i = 0; i < 250; i += 1) append(store, i, 2000);
    allThere(store.getThread(ID, { last: Infinity }), 250);
    assert.deepEqual(store.listThreads(), []);
    assert.equal(store.getThread("th-none1"), null);
  });
});

describe("through office-core, office-say and the MCP server (fake core)", () => {
  const cores = [];
  const core = (o) => { const c = fakeCore({ terminals: { ...TERMINALS, "studio/t1": { name: "bo-far", created: 21 } }, ...o }); cores.push(c); return c; };
  after(async () => { for (const c of cores) await c.cleanup(); delete process.env.FAKE_HC_MACHINES; });
  beforeEach(() => { C.setOn(null); process.env.FAKE_HC_MACHINES = JSON.stringify(["studio"]); });

  // A paged thread made in memory, then put in the fake core's documents
  // (under "studio:" for that machine), as the core would hold it.
  function seeded(prefix = "", n = 450, from = (i) => (i % 2 ? "t2" : "t1")) {
    const mem = memory();
    const store = S.makeStore(mem);
    for (let i = 0; i < n; i += 1) {
      store.writeThread(ID, (t) => {
        const th = t || { ...fresh(), members: ["t1", "t2", "office:t5"] };
        th.messages.push(T.makeMessage({ from: from(i), kind: "note", text: `#${i} ${body(i, 2000)}`, at: 1_000_000 + i }));
        return th;
      });
    }
    const docs = { "office.threads": { value: { ids: [] }, version: 1 } };
    for (const [name, d] of mem.docs) docs[`${prefix}${name}`] = d;
    docs[`${prefix}office.threads`] = { value: { ids: [ID] }, version: 1 };
    return docs;
  }

  test("getThread and thread_show read across pages; thread_list counts them all", () => {
    const c = use(core({ docs: seeded() }), "t1");
    const t = C.getThread(ID, { last: 300 });
    assert.equal(t.messages.length, 300);
    assert.deepEqual(numbersOf(t).slice(-2), [448, 449]);
    const d = M.callTool("thread_show", { id: ID, last: 100 }, { ...c.env("t1") });
    assert.equal(d.messages, 450);
    assert.equal(d.shown.length, 100);
    assert.equal(d.omitted, 350);
    const list = M.callTool("thread_list", {}, { ...c.env("t1") });
    assert.equal(list.threads[0].messages, 450);
    assert.equal(C.loadThread(ID).messages.length < 450, true, "loadThread reads the main document only");
    // appendMessage on a thread that is not there writes nothing.
    assert.equal(C.appendMessage("th-none1", T.makeMessage({ from: "t1", kind: "note", text: "x" })).thread, null);
    assert.equal(c.doc(T.threadDoc("th-none1")), null);
    assert.deepEqual(C.listThreads(), [ID]);
    assert.equal(C.getPage(ID, 1).start, 0);
  });

  test("office-say show prints every message of a paged thread, in order", () => {
    const c = core({ docs: seeded() });
    const r = say(c, "t1", ["show", ID]);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stdout.split("\n").filter((l) => /^\s+\S.*note: #\d+ /.test(l));
    assert.equal(lines.length, 450);
    assert.deepEqual(lines.map((l) => Number(/note: #(\d+) /.exec(l)[1])), Array.from({ length: 450 }, (_, i) => i));
  });

  test("office-say say on an old unpaged 1 MB thread pages it; nothing is lost", () => {
    const old = { id: ID, topic: "Harbor release", from: "t1", members: ["t1", "t2"], created: 1, messages: Array.from({ length: 480 }, (_, i) => msg(i, 2000)) };
    const c = core({ docs: { [T.threadDoc(ID)]: { value: old, version: 4 }, "office.threads": { value: { ids: [ID] }, version: 1 } } });
    const r = say(c, "t1", ["say", ID, "note", "#480 one more", "--quiet"]);
    assert.equal(r.status, 0, r.stderr);
    const docs = c.docs();
    assert.ok(docs[S.pageDoc(ID, 1)] && docs[S.pageDoc(ID, 2)], "pages 1 and 2");
    assert.ok(S.docBytes(docs[T.threadDoc(ID)].value) <= S.PAGE_MAX);
    use(c, "t1");
    allThere(C.getThread(ID, { last: Infinity }), 481);
  });

  test("a page written through studio's mapping is stored in studio's addresses and reads back in this computer's", () => {
    // Stored the way studio's core holds it: its own terminals bare, this computer's as office:tN.
    const c = use(core({ docs: { "office.threads": { value: { ids: [] }, version: 1 }, ...seeded("studio:", 240, (i) => (i % 2 ? "t1" : "office:t5")) } }), "t5");
    C.setOn("studio");
    // One more message from here, written through the mapping, rolls a page over.
    C.setMeta(ID, (t) => {
      assert.equal(t.messages[0].from.startsWith("studio/") || t.messages[0].from === "t5", true, "read in this computer's addresses");
      for (let k = 0; k < 40; k += 1) t.messages.push(T.makeMessage({ from: k % 2 ? "studio/t1" : "t5", kind: "note", text: `#${240 + k} ${body(k, 2000)}`, at: 2_000_000 + k }));
      return t;
    });
    const docs = c.docs();
    const pages = Object.keys(docs).filter((k) => k.startsWith("studio:office.tp."));
    assert.ok(pages.length >= 1, "pages on studio");
    for (const k of pages) {
      for (const m of docs[k].value.messages) assert.ok(m.from === "t1" || m.from === "office:t5", `${k}: ${m.from} is in studio's addresses`);
    }
    assert.ok(!Object.keys(docs).some((k) => /^office\.tp\./.test(k)), "nothing paged on this computer");
    // Read back here: through office-core (on) and the way the floor does (viewPage).
    const p = C.getPage(ID, 1);
    assert.ok(p.messages.every((m) => m.from === "studio/t1" || m.from === "t5"), "office-core gives this computer's addresses");
    const floor = S.readPage(T.viewPage("studio", docs["studio:office.tp.th-pagetest1.1"].value), ID, 1);
    assert.deepEqual(floor.messages.map((m) => m.from), p.messages.map((m) => m.from));
    const all = C.getThread(ID, { last: Infinity });
    allThere(all, 280);
    assert.deepEqual(T.storePage("studio", T.viewPage("studio", docs["studio:office.tp.th-pagetest1.1"].value)), docs["studio:office.tp.th-pagetest1.1"].value);
    assert.equal(T.viewPage(null, p), p);
    assert.equal(T.viewPage("studio", null), null);
    assert.deepEqual(T.viewPage("studio", { id: ID }), { id: ID }, "not a page: left as it is");
    assert.deepEqual(T.viewPage("studio", { id: ID, messages: [null, { from: "t1" }] }).messages, [null, { from: "studio/t1" }]);
    // A document that is neither a thread nor a page is not mapped, even with messages in it.
    c.setDoc("studio:office.other", { messages: [{ from: "t1" }] });
    assert.deepEqual(C.getDoc("office.other").value, { messages: [{ from: "t1" }] });
    C.setDoc("office.other", { messages: [{ from: "studio/t1" }] }, C.getDoc("office.other").version);
    assert.deepEqual(c.doc("studio:office.other"), { messages: [{ from: "studio/t1" }] });
    // Removed on studio: the thread and its pages, through the same mapping (null is written as it is).
    C.removeThread(ID);
    assert.equal(c.doc(`studio:${T.threadDoc(ID)}`), null);
    for (const k of pages) assert.equal(c.docs()[k].value, null, k);
    C.setOn(null);
  });
});
