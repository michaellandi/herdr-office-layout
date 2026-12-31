// The artifact_ tools through the MCP server and office-say artifact as
// programs: the schemas, the results a model reads, the errors, the note a
// refused put leaves in the thread, and the command-line twin.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { artifactCore, mcp, data, say, threadWith, PNG, PATCH, terminalsIn } from "./fixtures.mjs";
import { TERMINALS } from "./fixtures.mjs";

const cores = [];
const fresh = (opts) => {
  const art = artifactCore(opts);
  cores.push(art);
  return art;
};
after(async () => { for (const c of cores) await c.cleanup(); });

// A server for terminal `me` on the core, closed when the test is done.
async function withServer(art, me, extra, run) {
  const s = mcp(art.core, me, extra);
  await s.init();
  try {
    return await run(s);
  } finally {
    await s.close();
  }
}
const call = async (s, name, args) => {
  const r = await s.call(name, args);
  return { r, d: data(r) };
};

describe("the tools", () => {
  test("the six artifact tools are offered with schemas a client can use", async () => {
    const art = fresh();
    await withServer(art, "t1", {}, async (s) => {
      const tools = (await s.request("tools/list")).result.tools;
      const names = tools.map((t) => t.name);
      for (const n of ["artifact_put", "artifact_list", "artifact_get", "artifact_share", "artifact_attach", "artifact_delete"]) assert.ok(names.includes(n), n);
      for (const t of tools.filter((x) => x.name.startsWith("artifact_"))) {
        assert.equal(t.inputSchema.type, "object", t.name);
        assert.equal(t.inputSchema.additionalProperties, false, t.name);
        assert.ok(t.description.length > 60, t.name);
      }
      const put = tools.find((t) => t.name === "artifact_put");
      assert.deepEqual(Object.keys(put.inputSchema.properties).sort(), ["base", "id", "kind", "lang", "note", "path", "share", "text", "thread", "title", "ttl", "url"]);
      assert.ok(!put.inputSchema.properties.kind.enum.includes("link"), "a link is made with url, not named");
      assert.deepEqual(tools.find((t) => t.name === "artifact_get").inputSchema.required, ["id"]);
      assert.equal(tools.find((t) => t.name === "artifact_list").annotations.readOnlyHint, true);
      assert.match(put.description, /8 MiB/);
      assert.match(put.description, /ttl/);
      assert.match(put.description, /note in your thread/);
    });
  });

  test("put, list, get and delete as a model uses them", async () => {
    const art = fresh();
    // The real spawn path: no OFFICE_HC_TRANSPORT, so the server starts the hc wrapper per call.
    await withServer(art, "t1", { OFFICE_HC_TRANSPORT: undefined }, async (s) => {
      const put = await call(s, "artifact_put", { title: "Limits page", path: art.work.file("limits.md", "# Limits\n600 a minute\n") });
      assert.equal(put.r.isError, undefined);
      assert.equal(put.d.kind, "markdown");
      assert.equal(put.d.version, 1);
      const list = (await call(s, "artifact_list", {})).d;
      assert.deepEqual(list.artifacts.map((a) => [a.id, a.title, a.kind, a.version]), [[put.d.id, "Limits page", "markdown", 1]]);
      assert.equal(list.more, false);
      const got = (await call(s, "artifact_get", { id: put.d.id })).d;
      assert.equal(got.text, "# Limits\n600 a minute\n");
      assert.ok(existsSync(got.path));
      const v2 = (await call(s, "artifact_put", { id: put.d.id, text: "# Limits, second\n", base: 1 })).d;
      assert.equal(v2.version, 2);
      assert.equal((await call(s, "artifact_get", { id: put.d.id, version: 1 })).d.text, "# Limits\n600 a minute\n");
      const del = (await call(s, "artifact_delete", { id: put.d.id })).d;
      assert.equal(del.removed, "the artifact");
      assert.deepEqual((await call(s, "artifact_list", {})).d.artifacts, []);
      assert.ok(!existsSync(join(art.store, put.d.id)));
    });
  });

  test("an error is a tool error with its code and the numbers, not a protocol error", async () => {
    const art = fresh();
    await withServer(art, "t1", {}, async (s) => {
      const big = await call(s, "artifact_put", { title: "Big", path: art.work.file("big.bin", Buffer.alloc(8 * 1024 * 1024 + 1)) });
      assert.equal(big.r.isError, true);
      assert.equal(big.d.error.code, "too_large");
      assert.equal(big.d.error.limit, 8 * 1024 * 1024);
      assert.equal(big.d.error.size, 8 * 1024 * 1024 + 1);
      assert.match(big.d.error.message, /Nothing was stored/);
      assert.equal((await call(s, "artifact_get", { id: "ar-nothere1" })).d.error.code, "unknown_artifact");
      assert.equal((await call(s, "artifact_put", { title: "x", url: "file:///etc/hosts" })).d.error.code, "bad_url");
      assert.equal((await call(s, "artifact_put", { title: "x", text: "y", ttl: "soon" })).d.error.code, "bad_ttl");
      assert.equal((await call(s, "artifact_put", { title: "x", text: "y", surprise: 1 })).r.isError, undefined, "an unknown argument is ignored by the handler, the client's schema check rejects it");
    });
  });

  test("a model cannot be anyone else: the author is the terminal", async () => {
    const art = fresh();
    await withServer(art, "t2", {}, async (s) => {
      const r = (await call(s, "artifact_put", { title: "Ada's", text: "x" })).d;
      assert.equal(r.author, "t2");
      assert.equal(art.doc(r.id).author, "t2");
      assert.equal(art.doc(r.id).authorName, "ada");
    });
  });

  test("share, then the other agent reads it; attach posts the message", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t5", "t1"], "th-test0001", "t5"));
    let id;
    await withServer(art, "t1", {}, async (s) => {
      id = (await call(s, "artifact_put", { title: "Limits page", text: "x" })).d.id;
      const sh = (await call(s, "artifact_share", { id, add: ["dev"] })).d;
      assert.deepEqual(sh.members, ["t5"]);
      assert.equal(sh.flags.length, 1);
      const at = (await call(s, "artifact_attach", { id, thread: "th-test0001", text: "Here it is" })).d;
      assert.equal(at.thread, "th-test0001");
    });
    await withServer(art, "t5", {}, async (s) => {
      assert.deepEqual((await call(s, "artifact_list", { thread: "th-test0001" })).d.artifacts.map((a) => a.id), [id]);
      assert.equal((await call(s, "artifact_get", { id })).d.text, "x");
    });
    assert.deepEqual(art.core.thread("th-test0001").messages.at(-1).artifacts, [{ id, v: 1 }]);
    const sent = await art.core.settle(1);
    assert.ok(sent.some((x) => /Artifacts: ar-/.test(JSON.stringify(x))), "the recipient is told how to read it");
  });

  test("attach uses the report thread, else HERDR_THREAD, when none is given", async () => {
    const terminals = terminalsIn("/tmp");
    terminals.t1 = { ...terminals.t1, labels: { ...terminals.t1.labels, "office.report": "th-test0002" } };
    const art = fresh({ terminals });
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1"]));
    art.core.setDoc("office.thread.th-test0002", threadWith(["t1"], "th-test0002"));
    await withServer(art, "t1", { HERDR_THREAD: "th-test0001" }, async (s) => {
      const id = (await call(s, "artifact_put", { title: "A", text: "x" })).d.id;
      assert.equal((await call(s, "artifact_attach", { id })).d.thread, "th-test0002", "the report thread first");
    });
    const art2 = fresh();
    art2.core.setDoc("office.thread.th-test0001", threadWith(["t1"]));
    await withServer(art2, "t1", { HERDR_THREAD: "th-test0001" }, async (s) => {
      const id = (await call(s, "artifact_put", { title: "A", text: "x" })).d.id;
      assert.equal((await call(s, "artifact_attach", { id })).d.thread, "th-test0001");
    });
    const art3 = fresh();
    await withServer(art3, "t1", {}, async (s) => {
      const id = (await call(s, "artifact_put", { title: "A", text: "x" })).d.id;
      assert.equal((await call(s, "artifact_attach", { id })).d.error.code, "unknown_thread");
    });
  });
});

describe("a refused put leaves a note in the thread", () => {
  test("too large: the tool error says where the note went, and the thread has it", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    await withServer(art, "t1", { HERDR_THREAD: "th-test0001" }, async (s) => {
      const r = await call(s, "artifact_put", { title: "Export", path: art.work.file("limits-export.zip", Buffer.alloc(8 * 1024 * 1024 + 5)) });
      assert.equal(r.d.error.code, "too_large");
      assert.equal(r.d.error.noted_in, "th-test0001");
    });
    const m = art.core.thread("th-test0001").messages.at(-1);
    assert.equal(m.from, "t1");
    assert.equal(m.kind, "note");
    assert.match(m.text, /^Tried to share limits-export\.zip\. Refused \(too_large\): limits-export\.zip is 8\.0 MiB/);
    assert.deepEqual(art.index(), []);
  });

  test("a bad link, a path outside the folder and a full store each say so in the thread", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    await withServer(art, "t1", {}, async (s) => {
      // The thread named in the call, with no HERDR_THREAD.
      assert.equal((await call(s, "artifact_put", { title: "A link", url: "file:///etc/hosts", thread: "th-test0001" })).d.error.noted_in, "th-test0001");
      assert.equal((await call(s, "artifact_put", { title: "Away", path: "../../../etc/hosts", thread: "th-test0001" })).d.error.noted_in, "th-test0001");
      assert.equal((await call(s, "artifact_put", { title: "Missing", path: "nope.md", thread: "th-test0001" })).d.error.noted_in, "th-test0001");
    });
    const texts = art.core.thread("th-test0001").messages.map((m) => m.text);
    assert.ok(texts.some((t) => /Refused \(bad_url\)/.test(t)));
    assert.ok(texts.some((t) => /Refused \(outside_cwd\)/.test(t)));
    assert.ok(texts.some((t) => /Refused \(unreadable\)/.test(t)));
  });

  test("the report thread is used when no thread is named", async () => {
    const terminals = terminalsIn("/tmp");
    terminals.t1 = { ...terminals.t1, labels: { ...terminals.t1.labels, "office.thread": "th-test0001" } };
    const art = fresh({ terminals });
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    await withServer(art, "t1", {}, async (s) => {
      assert.equal((await call(s, "artifact_put", { title: "x", url: "javascript:alert(1)" })).d.error.noted_in, "th-test0001");
    });
  });

  test("no thread to name, or a refusal that is not about the file: only the tool error", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    await withServer(art, "t1", { HERDR_THREAD: "th-nothing1" }, async (s) => {
      const none = await call(s, "artifact_put", { title: "x", url: "ssh://host" });
      assert.equal(none.d.error.code, "bad_url");
      assert.equal(none.d.error.noted_in, undefined, "a thread that does not exist gets no note");
    });
    await withServer(art, "t1", { HERDR_THREAD: "th-test0001" }, async (s) => {
      const id = (await call(s, "artifact_put", { title: "Mine", text: "x" })).d.id;
      assert.equal((await call(s, "artifact_put", { id, text: "y", base: 7 })).d.error.noted_in, undefined);
    });
    assert.equal(art.core.thread("th-test0001").messages.length, 1);
    const alone = fresh();
    await withServer(alone, "t1", {}, async (s) => {
      const r = await call(s, "artifact_put", { title: "x", url: "ssh://host" });
      assert.equal(r.d.error.code, "bad_url");
      assert.equal(r.d.error.noted_in, undefined);
    });
  });

  test("a name in the file name does not mention anyone", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1"], "th-test0001", "t1"));
    await withServer(art, "t1", { HERDR_THREAD: "th-test0001" }, async (s) => {
      await call(s, "artifact_put", { title: "x", path: art.work.file("@dev notes.md", Buffer.alloc(8 * 1024 * 1024 + 1)) });
    });
    const thread = art.core.thread("th-test0001");
    assert.equal(thread.members.includes("t5"), false, "dev did not join");
    assert.ok(!/@/.test(thread.messages.at(-1).text));
  });
});

describe("office-say artifact", () => {
  test("put, list, show, share, attach and rm from a shell", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t5"]));
    const path = art.work.file("limits.md", "# Limits\n");
    const put = say(art.core, "t1", ["artifact", "put", path, "--title", "Limits page", "--note", "first", "--ttl", "7d"]);
    assert.equal(put.status, 0, put.stderr);
    const id = /^(ar-[a-z0-9]+)  v1  markdown  Limits page/m.exec(put.stdout)[1];
    assert.match(put.stdout, /expires /);
    const list = say(art.core, "t1", ["artifact", "list"]);
    assert.match(list.stdout, new RegExp(`${id}  v1  markdown  Limits page`));
    const show = say(art.core, "t1", ["artifact", "show", id]);
    assert.match(show.stdout, /# Limits/);
    assert.match(show.stdout, /by t1/);
    const json = JSON.parse(say(art.core, "t1", ["artifact", "show", id, "--json"]).stdout);
    assert.equal(json.title, "Limits page");
    const sh = say(art.core, "t1", ["artifact", "share", id, "--add", "dev"]);
    assert.match(sh.stdout, /shared with t5/);
    assert.match(sh.stdout, /flagged: dev: outside office\.talk=family/);
    const at = say(art.core, "t1", ["artifact", "attach", id, "--thread", "th-test0001", "--text", "see this"]);
    assert.equal(at.status, 0, at.stderr);
    assert.match(at.stdout, new RegExp(`attached ${id} v1 to th-test0001`));
    assert.deepEqual(art.core.thread("th-test0001").messages.at(-1).artifacts, [{ id, v: 1 }]);
    const rm = say(art.core, "t1", ["artifact", "rm", id]);
    assert.match(rm.stdout, /removed the artifact/);
    assert.match(say(art.core, "t1", ["artifact", "list"]).stdout, /no artifacts/);
  });

  test("text from stdin, a link, a new version and a change of ttl", () => {
    const art = fresh();
    const a = say(art.core, "t1", ["artifact", "put", "--text", "-", "--title", "Draft", "--kind", "markdown"], { input: "# Draft\n" });
    assert.equal(a.status, 0, a.stderr);
    const id = /^(ar-[a-z0-9]+)/.exec(a.stdout)[1];
    const v2 = say(art.core, "t1", ["artifact", "put", "--id", id, "--text", "-", "--base", "1"], { input: "# Draft two\n" });
    assert.match(v2.stdout, new RegExp(`${id}  v2`));
    const ttl = say(art.core, "t1", ["artifact", "put", "--id", id, "--ttl", "1h"]);
    assert.match(ttl.stdout, /expires /);
    const none = say(art.core, "t1", ["artifact", "put", "--id", id, "--ttl", "none"]);
    assert.doesNotMatch(none.stdout, /expires /);
    const link = say(art.core, "t1", ["artifact", "put", "--url", "https://example.com/pull/1", "--title", "PR"]);
    assert.match(link.stdout, /link  PR  https:\/\/example\.com\/pull\/1/);
  });

  test("a refusal prints its code, and leaves a note when a thread is named", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"], "th-test0001", "t2"));
    const big = art.work.file("big.bin", Buffer.alloc(8 * 1024 * 1024 + 1));
    const r = say(art.core, "t1", ["artifact", "put", big, "--title", "Big", "--thread", "th-test0001"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /office-say: too_large: big\.bin is 8\.0 MiB/);
    assert.match(r.stderr, /a note was left in th-test0001/);
    assert.match(art.core.thread("th-test0001").messages.at(-1).text, /Refused \(too_large\)/);
    const u = say(art.core, "t1", ["artifact", "put", "--url", "ftp://example.com/x", "--title", "x"]);
    assert.equal(u.status, 1);
    assert.match(u.stderr, /bad_url/);
    assert.doesNotMatch(u.stderr, /a note was left/);
  });


  test("the other options: --mine, --kind, --thread, --limit, --older-than, --version, --remove, --share, --lang, --base", () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"]));
    const put = (args, me = "t1", opts) => say(art.core, me, ["artifact", "put", ...args], opts);
    const a = put(["--text", "-", "--title", "Limit code", "--kind", "code", "--lang", "shell", "--share", "ada"], "t1", { input: "echo hi\n" });
    assert.equal(a.status, 0, a.stderr);
    const id = /^(ar-[a-z0-9]+)/.exec(a.stdout)[1];
    assert.equal(art.doc(id).versions[0].lang, "shell");
    assert.deepEqual(art.doc(id).members, ["t2"]);
    assert.equal(put(["--id", id, "--text", "-", "--base", "x"], "t1", { input: "x" }).status, 1);
    assert.match(put(["--id", id, "--text", "-", "--base", "x"], "t1", { input: "x" }).stderr, /--base is a whole number/);
    assert.equal(put(["--id", id, "--text", "-", "--base", "1", "--kind", "code"], "t1", { input: "echo two\n" }).status, 0);
    assert.match(say(art.core, "t1", ["artifact", "show", id, "--version", "1"]).stdout, /echo hi/);
    assert.match(say(art.core, "t1", ["artifact", "list", "--mine", "--kind", "code", "--thread", "th-nothing1", "--limit", "5"]).stdout, /no artifacts/);
    assert.match(say(art.core, "t1", ["artifact", "list", "--mine", "--kind", "code", "--limit", "5"]).stdout, new RegExp(id));
    const more = say(art.core, "t1", ["artifact", "list", "--limit", "1", "--older-than", String(Date.now() + 5000)]);
    assert.equal(more.status, 0, more.stderr);
    assert.match(say(art.core, "t1", ["artifact", "share", id, "--remove", "ada"]).stdout, /nobody else/);
    // The thread comes from HERDR_THREAD when --thread is left out.
    const at = say(art.core, "t1", ["artifact", "attach", id], { env: { HERDR_THREAD: "th-test0001" } });
    assert.match(at.stdout, /to th-test0001/);
    const rmv = say(art.core, "t1", ["artifact", "rm", id, "--version", "1"]);
    assert.match(rmv.stdout, /removed version 1/);
    // Put with a thread attaches at once; a long text is cut and says so; a list with more says how to go on.
    const withThread = put(["--text", "-", "--title", "Long", "--kind", "text", "--thread", "th-test0001"], "t1", { input: "line\n".repeat(80 * 1024) });
    assert.equal(withThread.status, 0, withThread.stderr);
    assert.match(withThread.stdout, /attached to th-test0001/);
    const longId = /^(ar-[a-z0-9]+)/.exec(withThread.stdout)[1];
    assert.match(say(art.core, "t1", ["artifact", "show", longId]).stdout, /\[cut: the text is longer/);
    const page = say(art.core, "t1", ["artifact", "list", "--limit", "1"]);
    assert.match(page.stdout, /more: --older-than \d+/);
    // A refusal names the thing by its title when it has no path or url, and says so when there is nothing to name.
    art.core.setDoc("office.thread.th-test0002", threadWith(["t1", "t2"], "th-test0002", "t2"));
    const bad = say(art.core, "t1", ["artifact", "put", "--text", "x", "--title", "Odd", "--ttl", "soon", "--thread", "th-test0002"]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /bad_ttl/);
    assert.equal(art.core.thread("th-test0002").messages.length, 1, "a bad ttl is not about the file: no note");
    const noname = say(art.core, "t1", ["artifact", "put", "--thread", "th-test0002", "--kind", "markdown"], { env: { HERDR_THREAD: "th-test0002" } });
    assert.equal(noname.status, 1);
    assert.match(noname.stderr, /title is required/);
  });

  test("usage errors say how to call it", () => {
    const art = fresh();
    for (const args of [["artifact"], ["artifact", "nonsense"], ["artifact", "show"], ["artifact", "share"], ["artifact", "attach"], ["artifact", "rm"]]) {
      const r = say(art.core, "t1", args);
      assert.equal(r.status, 1, args.join(" "));
      assert.match(r.stderr, /usage: office-say artifact/, args.join(" "));
    }
    assert.match(say(art.core, "t1", ["artifact", "list", "--limit", "x"]).stderr, /--limit is a whole number/);
    assert.equal(say(art.core, "t1", ["artifact", "sweep"]).stdout.trim(), "expired 0, dropped 0");
  });

  test("an agent with no terminal id does not put as the person", () => {
    const art = fresh();
    const r = say(art.core, "", ["artifact", "put", "--text", "x", "--title", "x"]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /cannot tell who is sending/);
  });
});

describe("what the other tools say about artifacts", () => {
  test("thread_show shows the artifact references of a message", async () => {
    const art = fresh();
    art.core.setDoc("office.thread.th-test0001", threadWith(["t1", "t2"]));
    await withServer(art, "t1", {}, async (s) => {
      const id = (await call(s, "artifact_put", { title: "Limits page", text: "x" })).d.id;
      await call(s, "artifact_attach", { id, thread: "th-test0001" });
      const shown = (await call(s, "thread_show", { id: "th-test0001" })).d;
      assert.deepEqual(shown.shown.at(-1).artifacts, [{ id, v: 1 }]);
      assert.equal(shown.shown[0].artifacts, undefined);
    });
  });
});

void TERMINALS; void PNG; void PATCH;
