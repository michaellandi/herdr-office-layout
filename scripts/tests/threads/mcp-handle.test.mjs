// office-mcp.mjs in this process: the JSON-RPC handling (handle, serve), quiet
// mode, version negotiation, the tool schemas and how errors become results.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { writeFileSync } from "node:fs";
import { fakeCore, inProcess, use, threadValue } from "./fixtures.mjs";
import { KINDS, RESULT_STATES, MAX_TEXT } from "../../../mods/office/src/threads.js";
import { mcpInstructions } from "../../../mods/office/src/steering.js";

const WRAPPER = await inProcess();
const M = await import("../../../mods/office/mcp/office-mcp.mjs");
const { setTransport } = await import("../../../mods/office/mcp/office-core.mjs");
const { inProcessTransport } = await import("./fixtures.mjs");

const cores = [];
const core = (o) => { const c = fakeCore(o); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); });
const req = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });

describe("JSON-RPC", () => {
  test("anything that is not a request is invalid when it has an id, ignored when it has none", () => {
    use(core(), "t1");
    for (const msg of [{ jsonrpc: "1.0", id: 1, method: "ping" }, { id: 1, method: "ping" }, { jsonrpc: "2.0", id: 1 }, { jsonrpc: "2.0", id: 1, method: 5 }]) {
      assert.deepEqual(M.handle(msg, {}), { jsonrpc: "2.0", id: 1, error: { code: -32600, message: "invalid request" } }, JSON.stringify(msg));
    }
    for (const msg of [null, undefined, 5, "ping", [], [req("ping")], { jsonrpc: "1.0", method: "ping" }, { jsonrpc: "2.0", id: null, method: 5 }]) assert.equal(M.handle(msg, {}), null, JSON.stringify(msg));
  });

  test("ids of any kind are echoed; a null id is a notification", () => {
    use(core(), "t1");
    for (const id of [0, 7, "abc", "", -1]) assert.deepEqual(M.handle(req("ping", undefined, id), {}), { jsonrpc: "2.0", id, result: {} });
    assert.equal(M.handle({ jsonrpc: "2.0", id: null, method: "ping" }, {}), null);
  });

  test("an unknown method is -32601; as a notification it is ignored", () => {
    use(core(), "t1");
    assert.deepEqual(M.handle(req("resources/list"), {}).error, { code: -32601, message: "method not found: resources/list" });
    assert.equal(M.handle({ jsonrpc: "2.0", method: "notifications/initialized" }, {}), null);
    assert.equal(M.handle({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 1 } }, {}), null);
  });

  test("initialize: each supported version as asked, anything else the newest", () => {
    use(core(), "t1");
    assert.deepEqual(M.SUPPORTED, ["2025-06-18", "2025-03-26", "2024-11-05"]);
    for (const v of M.SUPPORTED) {
      const state = {};
      assert.equal(M.handle(req("initialize", { protocolVersion: v }), state).result.protocolVersion, v);
      assert.equal(state.version, v);
    }
    for (const params of [{ protocolVersion: "2099-01-01" }, { protocolVersion: 5 }, {}, undefined]) assert.equal(M.handle(req("initialize", params), {}).result.protocolVersion, "2025-06-18");
  });

  test("initialize in an office: the guidance, the server's name and version, tools capability", () => {
    const c = use(core(), "t1");
    const r = M.handle(req("initialize", { protocolVersion: "2025-06-18" }), {}).result;
    assert.equal(r.instructions, mcpInstructions());
    assert.equal(M.INSTRUCTIONS, mcpInstructions());
    assert.deepEqual(r.capabilities, { tools: { listChanged: false } });
    assert.equal(r.serverInfo.name, "herdr-office");
    assert.equal(r.serverInfo.title, "Herdr Office Threads");
    assert.match(r.serverInfo.version, /^\d+\.\d+/);
    assert.ok(Number(c.labels().t1["office.mcp"]) > 0, "the caller is labelled office.mcp");
  });

  test("initialize for a terminal that is not live labels nothing, and still offers the tools", () => {
    const c = use(core(), "t10");
    const state = {};
    M.handle(req("initialize", {}), state);
    assert.equal(state.quiet, false);
    assert.deepEqual(c.labels(), {});
    assert.equal(M.handle(req("tools/list"), state).result.tools.length, M.TOOLS.length);
  });

  test("quiet without HC_TERMINAL_ID: one line, no tools, and not one hc call", () => {
    const c = use(core(), "");
    const state = {};
    const r = M.handle(req("initialize", {}), state).result;
    assert.equal(r.instructions, M.QUIET_INSTRUCTIONS);
    assert.equal(M.QUIET_INSTRUCTIONS, "Herdr office tools: only inside a Herdr office terminal.");
    assert.deepEqual(M.handle(req("tools/list"), state).result, { tools: [] });
    assert.deepEqual(M.handle(req("tools/call", { name: "thread_list", arguments: {} }), state).error, { code: -32602, message: "Herdr office tools: only inside a Herdr office terminal" });
    assert.deepEqual(M.handle(req("ping"), state).result, {});
    assert.deepEqual(c.calls(), []);
    assert.equal(M.outsideOffice({ HC_TERMINAL_ID: "   " }), true, "blank is none");
  });

  test("quiet with HC_TERMINAL_ID but no office.settings: no tools and no label", () => {
    const c = use(core({ settings: false }), "t1");
    const state = {};
    assert.equal(M.handle(req("initialize", {}), state).result.instructions, M.QUIET_INSTRUCTIONS);
    assert.deepEqual(M.handle(req("tools/list"), state).result.tools, []);
    assert.deepEqual(c.labels(), {});
    assert.equal(M.outsideOffice({ HC_TERMINAL_ID: "t1" }), true);
    use(c, "t1", "noanswer");
    assert.equal(M.outsideOffice({ HC_TERMINAL_ID: "t1" }), true, "an hc that does not answer is no office");
  });

  test("before initialize, outside an office, there are no tools", { todo: "bug: quiet is decided only in initialize, so tools/list and tools/call before it offer every tool and call hc even without HC_TERMINAL_ID" }, () => {
    const c = use(core(), "");
    assert.deepEqual(M.handle(req("tools/list"), {}).result.tools, []);
    assert.deepEqual(c.calls(), []);
  });
});

describe("tools/call", () => {
  test("an unknown tool is -32602; a known one without arguments gets {}", () => {
    const c = use(core({ docs: { "office.threads": { value: { ids: [] }, version: 1 } } }), "t1");
    const state = { version: "2025-06-18", quiet: false };
    assert.deepEqual(M.handle(req("tools/call", { name: "thread_rm" }), state).error, { code: -32602, message: "unknown tool thread_rm" });
    assert.equal(M.handle(req("tools/call"), state).error.code, -32602);
    for (const args of [undefined, null, "x", 5]) {
      const r = M.handle(req("tools/call", { name: "thread_list", arguments: args }), state).result;
      assert.deepEqual(r.structuredContent, { threads: [], count: 0 }, JSON.stringify(args));
    }
    assert.ok(c.calls().length > 0);
  });

  test("structuredContent only from 2025-06-18; the text is always the JSON", () => {
    use(core({ docs: { "office.threads": { value: { ids: [] }, version: 1 } } }), "t1");
    for (const [version, structured] of [["2025-06-18", true], ["2025-03-26", false], ["2024-11-05", false]]) {
      const r = M.handle(req("tools/call", { name: "thread_list", arguments: {} }), { version, quiet: false }).result;
      assert.equal("structuredContent" in r, structured, version);
      assert.deepEqual(JSON.parse(r.content[0].text), { threads: [], count: 0 });
      const e = M.handle(req("tools/call", { name: "thread_show", arguments: { id: "th-test0404" } }), { version, quiet: false }).result;
      assert.equal(e.isError, true);
      assert.equal(e.content[0].text, "ERROR: no thread th-test0404");
      assert.equal("structuredContent" in e, structured);
    }
  });

  test("an error that is not the server's own becomes code error, still a result", () => {
    use(core(), "t1", "noanswer");
    const r = M.handle(req("tools/call", { name: "thread_list", arguments: {} }), { version: "2025-06-18", quiet: false }).result;
    assert.equal(r.isError, true);
    assert.equal(r.structuredContent.error.code, "error");
    assert.match(r.structuredContent.error.message, /no answer from .* connect/);
  });

  test("callTool: unknown tools are refused, the environment given is the speaker", () => {
    const c = use(core({ docs: { "office.thread.th-test0001": { value: threadValue(), version: 1 } } }), "");
    assert.throws(() => M.callTool("thread_nope", {}), (e) => e.code === "unknown_tool");
    assert.throws(() => M.callTool("thread_say", { id: "th-test0001", kind: "note", text: "x" }, {}), (e) => e.code === "no_identity");
    const r = M.callTool("thread_say", { id: "th-test0001", kind: "note", text: "from env" }, { HC_TERMINAL_ID: "t2" });
    assert.equal(r.posted, "note");
    assert.equal(c.thread("th-test0001").messages[0].from, "t2");
    const d = M.callTool("thread_show", {}, { HERDR_THREAD: "th-test0001" });
    assert.equal(d.id, "th-test0001", "HERDR_THREAD is the default id");
  });
});

describe("serve over streams", () => {
  const run = async (lines) => {
    const input = new PassThrough();
    const output = new PassThrough();
    let out = "";
    output.on("data", (d) => { out += d; });
    M.serve(input, output);
    input.end(lines);
    await new Promise((r) => setTimeout(r, 300));
    return out.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  };

  test("one reply per request line; blank lines, notifications and CRLF are fine; bad JSON is a parse error with id null", async () => {
    use(core(), "t1");
    const replies = await run(['{"jsonrpc":"2.0","id":1,"method":"ping"}\r\n', "\n", "   \n", '{"jsonrpc":"2.0","method":"notifications/initialized"}\n', "{not json\n", '{"jsonrpc":"2.0","id":2,"method":"nope"}\n', "[]\n", "null\n", '{"jsonrpc":"2.0","id":3,"method":"ping"}'].join(""));
    assert.deepEqual(replies, [
      { jsonrpc: "2.0", id: 1, result: {} },
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } },
      { jsonrpc: "2.0", id: 2, error: { code: -32601, message: "method not found: nope" } },
      { jsonrpc: "2.0", id: 3, result: {} },
    ]);
  });
});

describe("paths a real server reaches, run here too", () => {
  test("thread_list mine: the caller's own threads, and an error without HC_TERMINAL_ID", () => {
    const c = use(core({ docs: {
      "office.thread.th-test0001": { value: threadValue({ id: "th-test0001", members: ["t1", "t2"] }), version: 1 },
      "office.thread.th-test0002": { value: threadValue({ id: "th-test0002", from: "t5", members: ["t5", "t6"] }), version: 1 },
      "office.threads": { value: { ids: ["th-test0001", "th-test0002"] }, version: 1 },
    } }), "t2");
    assert.ok(c);
    assert.deepEqual(M.callTool("thread_list", { mine: true }, { HC_TERMINAL_ID: "t2" }).threads.map((t) => t.id), ["th-test0001"]);
    use(c, "");
    assert.throws(() => M.callTool("thread_list", { mine: true }, {}), (e) => e.code === "no_identity" && /mine needs HC_TERMINAL_ID/.test(e.message));
    assert.equal(M.callTool("thread_list", {}, {}).count, 2, "without mine, no identity is needed");
  });

  test("serverVersion: the mod's version, else 0 for a missing file or one without a version", () => {
    assert.match(M.serverVersion(), /^\d+\.\d+/);
    assert.equal(M.serverVersion("/hol-no-such/mod.json"), "0");
    const c = core();
    const file = `${c.dir}/mod.json`;
    writeFileSync(file, JSON.stringify({ place: "none" }));
    assert.equal(M.serverVersion(file), "0");
  });

  test("markMcp: an hc that fails is not an error (best effort), and no id asks nothing", () => {
    use(core(), "t1");
    const base = inProcessTransport(WRAPPER);
    let asked = 0;
    setTransport(() => { asked += 1; throw new Error("hc is not there"); });
    try {
      assert.doesNotThrow(() => M.markMcp({ HC_TERMINAL_ID: "t1" }));
      assert.equal(asked, 1);
      M.markMcp({});
      assert.equal(asked, 1, "no HC_TERMINAL_ID: hc is not asked");
    } finally {
      setTransport(base);
    }
  });
});

describe("the tool schemas", () => {
  test("the tools, in order, each an object schema with no extra properties", () => {
    assert.deepEqual(M.TOOLS.map((t) => t.name), ["office_me", "helper_hire", "helper_list", "helper_done", "thread_list", "thread_show", "thread_new", "thread_say", "thread_rename", "thread_owner", "artifact_put", "artifact_list", "artifact_get", "artifact_share", "artifact_attach", "artifact_delete"]);
    for (const t of M.TOOLS) {
      assert.match(t.name, /^(thread|helper|office|artifact)_[a-z]+$/);
      assert.equal(t.inputSchema.type, "object", t.name);
      assert.equal(t.inputSchema.additionalProperties, false, t.name);
      for (const r of t.inputSchema.required || []) assert.ok(r in t.inputSchema.properties, `${t.name} requires ${r}`);
      assert.ok(!("from" in t.inputSchema.properties), `${t.name}: the caller is never an argument`);
      assert.ok(t.description.length > 20 && !/[<>]/.test(t.description), t.name);
      for (const [k, p] of Object.entries(t.inputSchema.properties)) assert.ok(p.description && !/[<>]/.test(p.description), `${t.name}.${k}`);
    }
  });

  test("read-only tools say so; helper_done is destructive", () => {
    const by = Object.fromEntries(M.TOOLS.map((t) => [t.name, t]));
    for (const n of ["office_me", "helper_list", "thread_list", "thread_show"]) assert.equal(by[n].annotations?.readOnlyHint, true, n);
    for (const n of ["thread_new", "thread_say", "thread_rename", "thread_owner", "helper_hire"]) assert.notEqual(by[n].annotations?.readOnlyHint, true, n);
    assert.equal(by.helper_done.annotations.destructiveHint, true);
  });

  test("the enums and limits in the schemas are the code's", () => {
    const by = Object.fromEntries(M.TOOLS.map((t) => [t.name, t.inputSchema]));
    assert.deepEqual(by.thread_say.properties.kind.enum, KINDS);
    assert.deepEqual(by.thread_say.properties.state.enum, RESULT_STATES);
    assert.deepEqual(by.thread_new.properties.kind.enum, ["ask", "question", "status", "note"], "a thread cannot open with a result or an answer");
    assert.equal(by.thread_new.properties.topic.maxLength, 200);
    assert.equal(by.thread_rename.properties.topic.maxLength, 80);
    assert.equal(by.thread_say.properties.links.maxItems, 8);
    assert.equal(by.thread_say.properties.links.items.maxLength, 400);
    assert.ok(by.thread_say.properties.text.description.includes(String(MAX_TEXT)));
    assert.deepEqual(by.thread_say.required, ["kind", "text"]);
    assert.deepEqual(by.thread_new.required, ["topic", "text"]);
    assert.deepEqual(by.thread_list.properties.limit, { type: "integer", minimum: 1, maximum: 100, description: by.thread_list.properties.limit.description });
  });
});
