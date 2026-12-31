// office-mcp.mjs as a client sees it: a server process over stdio, against the
// fake core. initialize and quiet mode, every thread_ tool and office_me, their
// refusals and error codes, the footer and first contact, and malformed input.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mcp, fakeCore, threadValue, data, LAUNCHER, NODE, SERVER } from "./fixtures.mjs";
import { mcpInstructions } from "../../../mods/office/src/steering.js";

const cores = [];
const core = (o) => { const c = fakeCore(o); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); });
const withThread = (over = {}, o = {}) => core({ ...o, docs: { "office.thread.th-test0001": { value: threadValue(over), version: 1 }, "office.threads": { value: { ids: ["th-test0001"] }, version: 1 }, ...(o.docs || {}) } });
// Run a few calls as `me` on one server and close it.
async function session(c, me, fn, extra = {}) {
  const s = mcp(c, me, extra);
  await s.init();
  try {
    return await fn(s);
  } finally {
    assert.equal(await s.close(), 0, "the server exits by itself when stdin ends");
  }
}
const err = (r) => { assert.equal(r.isError, true, JSON.stringify(r)); return data(r).error; };
const fine = (r) => { assert.ok(!r.isError, JSON.stringify(r)); return data(r); };

describe("starting up", () => {
  test("initialize in an office: the instructions, the office.mcp label, and nothing on stderr", async () => {
    const c = core();
    // The real spawn path: no OFFICE_HC_TRANSPORT, so the server starts the hc wrapper per call.
    const s = mcp(c, "t2", { OFFICE_HC_TRANSPORT: undefined });
    const r = await s.init("2025-03-26");
    assert.equal(r.protocolVersion, "2025-03-26");
    assert.equal(r.instructions, mcpInstructions());
    assert.ok(r.instructions.length < 2048 && !/[<>]/.test(r.instructions));
    assert.ok(Number(c.labels().t2["office.mcp"]) > 0);
    assert.equal(c.labels().t2["office.briefed"], undefined);
    const tools = (await s.request("tools/list")).result.tools;
    assert.equal(tools.length, 16);
    assert.equal(await s.close(), 0);
    assert.equal(s.stderr(), "");
  });

  test("quiet with no HC_TERMINAL_ID: one line, no tools, no hc call, no stderr", async () => {
    const c = core();
    const s = mcp(c, "");
    const r = await s.init();
    assert.equal(r.instructions, "Herdr office tools: only inside a Herdr office terminal.");
    assert.deepEqual((await s.request("tools/list")).result.tools, []);
    assert.match((await s.request("tools/call", { name: "thread_say", arguments: { id: "th-test0001", kind: "note", text: "x" } })).error.message, /only inside a Herdr office terminal/);
    assert.equal(await s.close(), 0);
    assert.deepEqual(c.calls(), []);
    assert.deepEqual(c.labels(), {});
    assert.equal(s.stderr(), "");
  });

  test("quiet with HC_TERMINAL_ID but no office.settings: only that document is read, nothing labelled", async () => {
    const c = core({ settings: false });
    const s = mcp(c, "t1");
    assert.equal((await s.init()).instructions, "Herdr office tools: only inside a Herdr office terminal.");
    assert.deepEqual((await s.request("tools/list")).result.tools, []);
    await s.close();
    assert.deepEqual(c.docNames(), ["office.settings"]);
    assert.deepEqual(c.labels(), {});
  });

  test("malformed JSON-RPC: parse errors with id null, invalid requests, and the server keeps going", async () => {
    const c = core();
    const s = mcp(c, "t1");
    await s.init();
    s.raw("{not json\n");
    assert.deepEqual(await s.nextStray(), { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
    s.raw('{"jsonrpc":"2.0","id":"x","method":7}\n');
    assert.deepEqual((await s.request("ping", undefined, "after")).result, {});
    const replies = s.stray.splice(0);
    assert.deepEqual(replies, [{ jsonrpc: "2.0", id: "x", error: { code: -32600, message: "invalid request" } }]);
    s.raw(`${JSON.stringify({ jsonrpc: "2.0", id: 50, method: "ping" })}\n${JSON.stringify({ jsonrpc: "2.0", id: 51, method: "ping" })}\n`);
    assert.deepEqual((await s.request("ping", undefined, 52)).result, {});
    assert.deepEqual(s.stray.map((m) => m.id), [50, 51], "two requests in one chunk, two replies");
    s.notify("notifications/initialized");
    assert.equal((await s.request("nope")).error.code, -32601);
    assert.equal(await s.close(), 0);
  });

  test("started as a program by a different path (a link), it serves; imported, it does not", () => {
    const c = core();
    const r = spawnSync(NODE, ["--no-warnings", SERVER], { input: '{"jsonrpc":"2.0","id":9,"method":"ping"}\n', encoding: "utf8", env: c.env("t1") });
    assert.equal(r.stdout, '{"jsonrpc":"2.0","id":9,"result":{}}\n');
    const imp = spawnSync(NODE, ["--no-warnings", "--input-type=module", "-e", `await import(${JSON.stringify(SERVER)}); console.log("imported")`], { input: '{"jsonrpc":"2.0","id":9,"method":"ping"}\n', encoding: "utf8", env: c.env("t1") });
    assert.equal(imp.stdout, "imported\n");
  });
});

describe("thread_new", () => {
  test("a thread you own, the first message to `to`, the footer and first contact", async () => {
    const c = core();
    await session(c, "t1", async (s) => {
      const r = fine(await s.call("thread_new", { topic: "  Port \n the   parser ", to: ["@ada", "t3", "ada", "t1"], text: "Please port it." }));
      assert.match(r.id, /^th-[0-9a-z]+$/);
      assert.equal(r.topic, "Port the parser");
      assert.equal(r.owner, "t1");
      assert.deepEqual(r.members, ["t1", "t2", "t3"], "@ stripped, duplicates and the sender dropped");
      assert.deepEqual(r.flags, []);
      assert.equal(r.warning, undefined);
      assert.deepEqual(r.delivery, ["delivering to t2, t3"]);
      const sent = await c.settle(2);
      for (const x of sent) {
        assert.ok(x.text.startsWith(`[office thread ${r.id} "Port the parser"] ask from t1: Please port it.\nReply with: ${LAUNCHER} say ${r.id} `), x.text);
        assert.ok(x.text.includes("This is the Herdr office layout's Threads"));
      }
      const t = c.thread(r.id);
      assert.equal(t.messages.length, 1);
      assert.equal(t.messages[0].kind, "ask");
    });
  });

  test("kinds: ask by default; question, status and note open; result and answer do not", async () => {
    const c = core();
    await session(c, "t1", async (s) => {
      for (const kind of ["question", "status", "note"]) assert.equal(c.thread(fine(await s.call("thread_new", { topic: kind, text: "x", kind })).id).messages[0].kind, kind);
      for (const kind of ["result", "answer", "shout"]) assert.match(err(await s.call("thread_new", { topic: "t", text: "x", kind })).message, /cannot open a thread/);
    });
  });

  test("refusals create nothing: empty or long topic, empty or long text, a bad to, a bad mention, no identity", async () => {
    const c = core();
    await session(c, "t1", async (s) => {
      const cases = [
        [{ topic: "   ", text: "x" }, "bad_input", /topic is empty/],
        [{ text: "x" }, "bad_input", /topic is empty/],
        [{ topic: "x".repeat(201), text: "x" }, "too_long", /topic is 201 characters; the limit is 200/],
        [{ topic: "t", text: "  " }, "bad_input", /text is empty/],
        [{ topic: "t" }, "bad_input", /text is empty/],
        [{ topic: "t", text: "x".repeat(4001) }, "too_long", /4001 characters and the limit is 4000.*thread_say/],
        [{ topic: "t", text: "x", to: ["ghost", "ada", 5] }, "unknown_mention", /no live terminal ghost, 5\. Nothing was created/],
        [{ topic: "t", text: "x", to: ["api"] }, "unknown_mention", /api/],
        [{ topic: "t", text: "hi @ghost" }, "unknown_mention", /no live terminal @ghost/],
      ];
      for (const [args, code, re] of cases) {
        const e = err(await s.call("thread_new", args));
        assert.equal(e.code, code, JSON.stringify(args));
        assert.match(e.message, re);
      }
      const e = err(await s.call("thread_new", { topic: "t", text: "x", to: ["ghost"] }));
      assert.deepEqual(e.missing, ["ghost"]);
    });
    assert.deepEqual(c.index(), [], "nothing created");
  });

  test("a topic of exactly 200 is fine; `to` that is not a list is ignored", async () => {
    const c = core();
    await session(c, "t1", async (s) => {
      assert.equal(fine(await s.call("thread_new", { topic: "x".repeat(200), text: "x" })).topic.length, 200);
      assert.deepEqual(fine(await s.call("thread_new", { topic: "t", text: "x", to: "ada" })).members, ["t1"]);
    });
  });

  test("a mention outside Talk is delivered and flagged, with a warning", async () => {
    const c = core();
    await session(c, "t7", async (s) => {
      const r = fine(await s.call("thread_new", { topic: "Ask lead", text: "@lead can you look?" }));
      assert.deepEqual(r.flags, ["@lead: outside office.talk=off"]);
      assert.match(r.warning, /^delivered, but flagged: outside your Talk permission \(office.talk\)/);
      assert.deepEqual(r.delivery, ["delivering to t1"]);
      assert.deepEqual(c.thread(r.id).messages[0].flags, ["@lead: outside office.talk=off"]);
    });
    await c.settle(1);
  });
});

describe("thread_say", () => {
  test("posts, delivers to the owner, and reports the thread's state", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      assert.deepEqual(fine(await s.call("thread_say", { id: "th-test0001", kind: "question", text: "Which branch?" })), { id: "th-test0001", state: "waiting", posted: "question", parts: 1, delivery: ["delivering to t1"], flags: [] });
      assert.equal(fine(await s.call("thread_say", { id: "th-test0001", kind: "result", state: "blocked", text: "Need access", links: ["https://example.com/a", "https://example.com/b"] })).state, "blocked");
      assert.equal(fine(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "reopened" })).state, "open");
    });
    const m = c.thread("th-test0001").messages;
    assert.deepEqual(m.map((x) => [x.kind, x.state || null, x.name]), [["question", null, "ada"], ["result", "blocked", "ada"], ["note", null, "ada"]]);
    assert.deepEqual(m[1].links, ["https://example.com/a", "https://example.com/b"]);
    const sent = await c.settle(3);
    assert.ok(sent.every((x) => x.to === "t1"));
    assert.ok(sent.every((x) => x.text.includes(`Reply with: ${LAUNCHER} say th-test0001`)), "the footer on every MCP post");
  });

  test("HERDR_THREAD is the thread when no id is given; an id argument wins", async () => {
    const c = withThread({}, { docs: { "office.thread.th-test0002": { value: threadValue({ id: "th-test0002" }), version: 1 } } });
    await session(c, "t2", async (s) => {
      fine(await s.call("thread_say", { kind: "note", text: "default" }));
      fine(await s.call("thread_say", { id: "th-test0002", kind: "note", text: "explicit" }));
      assert.equal(fine(await s.call("thread_show", {})).id, "th-test0001");
    }, { HERDR_THREAD: "th-test0001" });
    assert.equal(c.thread("th-test0001").messages[0].text, "default");
    assert.equal(c.thread("th-test0002").messages[0].text, "explicit");
  });

  test("every refusal posts nothing and names its reason", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      const cases = [
        [{ kind: "note", text: "x" }, "bad_input", /no thread id: pass id \((.*, and )?HERDR_THREAD is not set\)/],
        [{ id: "", kind: "note", text: "x" }, "bad_input", /no thread id/],
        [{ id: "Bad Id", kind: "note", text: "x" }, "unknown_thread", /is not a thread id/],
        [{ id: 5, kind: "note", text: "x" }, "unknown_thread", /is not a thread id/],
        [{ id: "th-test0404", kind: "note", text: "x" }, "unknown_thread", /no thread th-test0404/],
        [{ id: "th-test0001", kind: "shout", text: "x" }, "bad_input", /kind must be one of ask, question, answer, status, note, result/],
        [{ id: "th-test0001", text: "x" }, "bad_input", /kind must be one of/],
        [{ id: "th-test0001", kind: "result", text: "x" }, "bad_input", /a result needs state: one of done, failed, blocked/],
        [{ id: "th-test0001", kind: "result", state: "meh", text: "x" }, "bad_input", /a result needs state/],
        [{ id: "th-test0001", kind: "note", state: "done", text: "x" }, "bad_input", /state is only for kind result \(this is note\); drop it/],
        [{ id: "th-test0001", kind: "note", state: null, text: "x" }, "bad_input", /state is only for kind result/],
        [{ id: "th-test0001", kind: "note", text: "x", split: "yes" }, "bad_input", /split is true or false/],
        [{ id: "th-test0001", kind: "note", text: "" }, "bad_input", /text is empty/],
        [{ id: "th-test0001", kind: "note", text: " \n\t " }, "bad_input", /text is empty/],
        [{ id: "th-test0001", kind: "note", text: 42 }, "bad_input", /text is empty/],
        [{ id: "th-test0001", kind: "note", text: "x".repeat(4001) }, "too_long", /4001 characters and the limit is 4000; nothing was sent: shorten it, or pass split: true/],
        [{ id: "th-test0001", kind: "note", text: "x", links: "https://example.com" }, "bad_input", /links: at most 8 URLs of up to 400 characters/],
        [{ id: "th-test0001", kind: "note", text: "x", links: Array(9).fill("https://example.com") }, "bad_input", /links/],
        [{ id: "th-test0001", kind: "note", text: "x", links: ["https://example.com/" + "a".repeat(400)] }, "bad_input", /links/],
        [{ id: "th-test0001", kind: "note", text: "x", links: [""] }, "bad_input", /links/],
        [{ id: "th-test0001", kind: "note", text: "x", links: [5] }, "bad_input", /links/],
        [{ id: "th-test0001", kind: "note", text: "@ghost and @api" }, "unknown_mention", /no live terminal @ghost, @api\. Nothing was posted: fix the name, or put it in quotes or backticks/],
      ];
      for (const [args, code, re] of cases) {
        const e = err(await s.call("thread_say", args));
        assert.equal(e.code, code, JSON.stringify(args).slice(0, 120));
        assert.match(e.message, re, JSON.stringify(args).slice(0, 120));
      }
      const tl = err(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "x".repeat(4001) }));
      assert.equal(tl.limit, 4000);
      assert.equal(tl.length, 4001);
      assert.deepEqual(err(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "@ghost" })).missing, ["ghost"]);
    });
    assert.equal(c.thread("th-test0001").messages.length, 0, "nothing was posted");
    assert.deepEqual(c.sent(), []);
  });

  test("the limits themselves are fine: 4000 characters, 8 links of 400", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      fine(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "y".repeat(4000), links: Array(8).fill("https://example.com/" + "a".repeat(380)) }));
    });
    const [m] = c.thread("th-test0001").messages;
    assert.equal(m.text.length, 4000);
    assert.equal(m.links.length, 8);
    assert.equal(m.links[0].length, 400);
  });

  test("quoted and code mentions are text, not refusals", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      fine(await s.call("thread_say", { id: "th-test0001", kind: "note", text: 'see "@ghost" and `@nobody` and someone@example.com' }));
    });
    assert.equal(c.thread("th-test0001").messages.length, 1);
  });

  test("split: numbered parts, a result's state on the last, flags from every part", async () => {
    const c = withThread({ from: "t7", members: ["t7"] });
    const text = `@lead first\n\n${"a".repeat(3900)}\n\n@dev second ${"b".repeat(3900)}`;
    await session(c, "t7", async (s) => {
      const r = fine(await s.call("thread_say", { id: "th-test0001", kind: "result", state: "done", text, split: true, links: ["https://example.com/x"] }));
      assert.equal(r.parts, 2, "cut at the blank line before @dev");
      assert.equal(r.state, "done");
      assert.deepEqual(r.flags, ["@lead: outside office.talk=off", "@dev: outside office.talk=off"]);
      assert.match(r.warning, /delivered, but flagged/);
      assert.equal(r.delivery.length, 2);
    });
    const m = c.thread("th-test0001").messages;
    assert.deepEqual(m.map((x) => x.kind), ["status", "result"]);
    assert.deepEqual(m.map((x) => x.links || null), [null, ["https://example.com/x"]]);
    assert.deepEqual(m.map((x) => x.flags), [["@lead: outside office.talk=off"], ["@dev: outside office.talk=off"]], "each part keeps its own flags");
    assert.ok(m.every((x, i) => x.text.endsWith(`(${i + 1}/2)`) && x.text.length <= 4000));
    await c.settle(2);
  });

  test("split: a bad mention in any part stops every part", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      const e = err(await s.call("thread_say", { id: "th-test0001", kind: "note", text: `${"a".repeat(3990)} @ghost ${"b".repeat(100)}`, split: true }));
      assert.equal(e.code, "unknown_mention");
    });
    assert.equal(c.thread("th-test0001").messages.length, 0);
  });

  test("split: false on long text is refused; split on short text is one part", async () => {
    const c = withThread();
    await session(c, "t2", async (s) => {
      assert.equal(err(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "x".repeat(5000), split: false })).code, "too_long");
      assert.equal(fine(await s.call("thread_say", { id: "th-test0001", kind: "note", text: "short", split: true })).parts, 1);
    });
    assert.equal(c.thread("th-test0001").messages[0].text, "short");
  });

  test("an id too long to be a document is unknown_thread", { todo: "bug: a valid id of 19+ characters (office.thread.ID over 32) gives code 'error' with 'not a core document name', not unknown_thread as the docs promise" }, async () => {
    const c = core();
    await session(c, "t2", async (s) => {
      assert.equal(err(await s.call("thread_say", { id: "a".repeat(30), kind: "note", text: "x" })).code, "unknown_thread");
    });
  });
});

describe("thread_show and thread_list", () => {
  const msgs = Array.from({ length: 15 }, (_, i) => ({ from: i % 2 ? "t2" : "t1", kind: "note", text: `m${i}`, at: Date.UTC(2026, 2, 8, 9, i), ...(i === 14 ? { name: "ada", flags: ["@dev: outside office.talk=family"] } : {}) }));

  test("thread_show: the newest 10 by default, last chooses, oldest first, times in ISO", async () => {
    const c = withThread({ messages: msgs });
    await session(c, "t1", async (s) => {
      const r = fine(await s.call("thread_show", { id: "th-test0001" }));
      assert.deepEqual({ ...r, shown: undefined }, { id: "th-test0001", topic: "Port the parser", state: "open", owner: "t1", members: ["t1", "t2"], messages: 15, last_at: "2026-03-08T09:14:00.000Z", omitted: 5, shown: undefined });
      assert.deepEqual(r.shown.map((m) => m.text), ["m5", "m6", "m7", "m8", "m9", "m10", "m11", "m12", "m13", "m14"]);
      assert.deepEqual(r.shown.at(-1), { from: "t1", name: "ada", kind: "note", text: "m14", at: "2026-03-08T09:14:00.000Z", flags: ["@dev: outside office.talk=family"] });
      assert.equal(fine(await s.call("thread_show", { id: "th-test0001", last: 1 })).shown.length, 1);
      assert.equal(fine(await s.call("thread_show", { id: "th-test0001", last: 100 })).omitted, 0);
      assert.equal(err(await s.call("thread_show", { id: "th-test0404" })).code, "unknown_thread");
      assert.equal(err(await s.call("thread_show", {})).code, "bad_input");
    });
  });

  test("thread_show of a thread with no messages uses its creation time", async () => {
    const c = withThread({ created: Date.UTC(2026, 0, 2) });
    await session(c, "t1", async (s) => {
      const r = fine(await s.call("thread_show", { id: "th-test0001" }));
      assert.equal(r.last_at, "2026-01-02T00:00:00.000Z");
      assert.deepEqual(r.shown, []);
    });
  });

  test("thread_show last: 0 is refused or shows none", { todo: "bug: last is not checked against the schema's 1..100; last: 0 is slice(-0) and returns every message" }, async () => {
    const c = withThread({ messages: msgs });
    await session(c, "t1", async (s) => {
      const r = await s.call("thread_show", { id: "th-test0001", last: 0 });
      assert.ok(r.isError || data(r).shown.length === 0, `${data(r).shown?.length} shown`);
    });
  });

  test("thread_list: newest activity first, limit, mine, a missing thread skipped", async () => {
    const docs = { "office.threads": { value: { ids: ["th-old", "th-gone", "th-new", "th-mid"] }, version: 1 } };
    docs["office.thread.th-old"] = { value: threadValue({ id: "th-old", topic: "Old", members: ["t1"], messages: [{ from: "t1", kind: "note", text: "x", at: 10 }] }), version: 1 };
    docs["office.thread.th-mid"] = { value: threadValue({ id: "th-mid", topic: "Mid", members: ["t5"], from: "t5", messages: [{ from: "t5", kind: "question", text: "x", at: 20 }] }), version: 1 };
    docs["office.thread.th-new"] = { value: threadValue({ id: "th-new", topic: "New", members: ["t1", "t2"], messages: [{ from: "t2", kind: "result", state: "done", text: "x", at: 30 }] }), version: 1 };
    const c = core({ docs });
    await session(c, "t1", async (s) => {
      const all = fine(await s.call("thread_list", {}));
      assert.equal(all.count, 3);
      assert.deepEqual(all.threads.map((t) => [t.id, t.state]), [["th-new", "done"], ["th-mid", "waiting"], ["th-old", "open"]]);
      assert.deepEqual(all.threads[0], { id: "th-new", topic: "New", state: "done", owner: "t1", members: ["t1", "t2"], messages: 1, last_at: new Date(30).toISOString() });
      assert.deepEqual(fine(await s.call("thread_list", { limit: 1 })).threads.map((t) => t.id), ["th-mid"], "limit takes the newest ids in the index, then sorts");
      assert.deepEqual(fine(await s.call("thread_list", { mine: true })).threads.map((t) => t.id), ["th-new", "th-old"]);
      assert.deepEqual(fine(await s.call("thread_list", { mine: true, limit: 1 })).threads.map((t) => t.id), ["th-new"]);
    });
    await session(c, "t9", async (s) => {
      assert.deepEqual(fine(await s.call("thread_list", { mine: true })), { threads: [], count: 0 });
    });
  });

  test("thread_list limit outside 1..100 is refused", { todo: "bug: limit is not checked: limit 0 returns [] and a string limit returns [] instead of an error" }, async () => {
    const c = withThread();
    await session(c, "t1", async (s) => {
      assert.equal((await s.call("thread_list", { limit: 0 })).isError, true);
    });
  });
});

describe("thread_rename and thread_owner", () => {
  test("thread_rename: trims, 80 at most, a note to every member", async () => {
    const c = withThread({ members: ["t1", "t2", "t3"] });
    await session(c, "t2", async (s) => {
      const r = fine(await s.call("thread_rename", { id: "th-test0001", topic: "  Parser \n ported " }));
      assert.deepEqual(r, { id: "th-test0001", topic: "Parser ported", delivery: ["delivering to t1, t3"] });
      assert.equal(fine(await s.call("thread_rename", { id: "th-test0001", topic: "x".repeat(80) })).topic.length, 80);
      const long = err(await s.call("thread_rename", { id: "th-test0001", topic: "x".repeat(81) }));
      assert.deepEqual([long.code, long.limit, long.length], ["too_long", 80, 81]);
      assert.equal(err(await s.call("thread_rename", { id: "th-test0001", topic: "   " })).code, "bad_input");
      assert.equal(err(await s.call("thread_rename", { id: "th-test0001" })).code, "bad_input");
      assert.equal(err(await s.call("thread_rename", { id: "th-test0404", topic: "x" })).code, "unknown_thread");
    });
    const t = c.thread("th-test0001");
    assert.equal(t.topic, "x".repeat(80));
    assert.equal(t.messages[0].text, "t2 renamed the thread to Parser ported");
    await c.settle(4);
  });

  test("thread_owner: by @name or address, a note to every member; refusals change nothing", async () => {
    const c = withThread();
    await session(c, "t1", async (s) => {
      const r = fine(await s.call("thread_owner", { id: "th-test0001", owner: "@dev" }));
      assert.deepEqual(r, { id: "th-test0001", owner: "t5", members: ["t1", "t2", "t5"], delivery: ["delivering to t2, t5"] });
      for (const owner of ["ghost", "api", 5, undefined]) {
        const e = err(await s.call("thread_owner", { id: "th-test0001", owner }));
        assert.equal(e.code, "unknown_mention", String(owner));
        assert.match(e.message, /Owner unchanged/);
      }
      assert.equal(err(await s.call("thread_owner", { id: "th-test0404", owner: "t5" })).code, "unknown_thread");
    });
    assert.equal(c.thread("th-test0001").from, "t5");
    await c.settle(2);
  });
});

describe("office_me", () => {
  test("the caller's own setup and threads; read only", async () => {
    const c = withThread({ members: ["t1", "t2"] });
    const before = JSON.stringify(c.docs());
    await session(c, "t2", async (s) => {
      const r = fine(await s.call("office_me", {}));
      assert.equal(r.address, "t2");
      assert.equal(r.name, "ada");
      assert.equal(r.machine, "this machine");
      assert.equal(r.desk.address, "t1");
      assert.equal(r.desk.you, false);
      assert.deepEqual(r.parent, { address: "t1", name: "lead" });
      assert.ok(r.hire && r.talk && "tree_budget" in r);
      assert.equal(r.answer_for_me, false);
      assert.ok(Array.isArray(r.threads) && r.threads.some((t) => t.id === "th-test0001"));
      assert.equal(r.office, undefined);
    });
    assert.equal(JSON.stringify(c.docs()), before, "no document changed");
  });

  test("a desk is itself; with Answer for me on, it says so", async () => {
    const c = core({ shared: { "office.send": true } });
    await session(c, "t1", async (s) => {
      const r = fine(await s.call("office_me", {}));
      assert.equal(r.desk.you, true);
      assert.equal(r.parent, null);
      assert.equal(r.answer_for_me, true);
    });
  });
});
