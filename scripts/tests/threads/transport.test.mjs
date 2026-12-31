// office-core's transport seam: every hc call goes through hcRun, and setTransport
// swaps in a function that answers in-process (with nothing, the default comes back).
import { test } from "node:test";
import assert from "node:assert/strict";

// Hermetic: the default transport would spawn this, a path that does not exist, never a real hc.
process.env.HC_BIN = "/nonexistent/hol-transport-test/hc";
const core = await import("../../../mods/office/mcp/office-core.mjs");

test("setTransport: rpc, label and terminal go through the function given, with the same args and input", (t) => {
  const calls = [];
  core.setTransport((args, opts = {}) => {
    calls.push({ args, input: opts.input, timeout: opts.timeout });
    if (args[0] === "connect") {
      const req = JSON.parse(opts.input.split("\n")[0]);
      return { status: 0, stdout: JSON.stringify({ jsonrpc: "2.0", id: req.id, result: { value: { n: 1 }, version: 3 } }) + "\n", stderr: "" };
    }
    if (args[0] === "get") return { status: 0, stdout: JSON.stringify({ address: args[1], name: "ada", state: "live" }), stderr: "" };
    return { status: 0, stdout: "", stderr: "" };
  });
  t.after(() => core.setTransport());
  assert.deepEqual(core.rpc("doc.get", { name: "office.settings" }), { value: { n: 1 }, version: 3 });
  assert.deepEqual(calls[0].args, ["connect"]);
  assert.deepEqual(JSON.parse(calls[0].input), { jsonrpc: "2.0", id: 1, method: "doc.get", params: { name: "office.settings" } });
  assert.equal(calls[0].timeout, 10000, "the same timeout as the spawned call");
  core.label("t2", "office.root=t1");
  assert.deepEqual(calls[1].args, ["label", "t2", "office.root=t1"]);
  assert.equal(core.hcRun(["get", "t9", "--json"]).status, 0);
  assert.deepEqual(calls[2].args, ["get", "t9", "--json"]);
});

test("setTransport: an rpc error from the transport is the same error as from hc", (t) => {
  core.setTransport((args, opts) => {
    const req = JSON.parse(opts.input.split("\n")[0]);
    return { status: 0, stdout: JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { message: "conflict", data: { kind: "conflict" } } }) + "\n", stderr: "" };
  });
  t.after(() => core.setTransport());
  assert.throws(() => core.rpc("doc.set", { name: "office.threads", value: {}, version: 1 }), (e) => e.kind === "conflict" && e.message === "conflict");
  core.setTransport(() => ({ status: 0, stdout: "", stderr: "core asleep" }));
  assert.throws(() => core.rpc("doc.get", { name: "office.threads" }), /no answer from .* connect: core asleep/);
});

test("setTransport() with nothing, or not a function, puts the spawned hc back", (t) => {
  t.after(() => core.setTransport());
  core.setTransport(() => ({ status: 0, stdout: "in-process", stderr: "" }));
  assert.equal(core.hcRun(["--version"]).stdout, "in-process");
  core.setTransport("not a function");
  // The default spawns HC (HC_BIN, read at import), which is not there: a spawn error.
  const r = core.hcRun(["--version"], { timeout: 5000 });
  assert.equal(r.error && r.error.code, "ENOENT");
  core.setTransport(() => ({ status: 0, stdout: "in-process", stderr: "" }));
  core.setTransport();
  assert.equal(core.hcRun(["--version"]).error.code, "ENOENT", "setTransport() with nothing too");
  assert.throws(() => core.rpc("doc.get", { name: "office.threads" }), /cannot run \/nonexistent\/hol-transport-test\/hc/);
});

// Branches the fake core never takes: a core that fails or answers oddly.
test("machinesHere: none when hc fails or lists no machines; only connected ones otherwise", (t) => {
  t.after(() => core.setTransport());
  core.setTransport(() => ({ status: 1, stdout: "", stderr: "machine: not supported" }));
  assert.deepEqual(core.machinesHere(), []);
  core.setTransport(() => ({ status: 0, stdout: "{}", stderr: "" }));
  assert.deepEqual(core.machinesHere(), [], "an answer without machines");
  core.setTransport(() => ({ status: 0, stdout: JSON.stringify({ machines: [{ name: "studio", state: "connected" }, { name: "attic", state: "down" }, null] }), stderr: "" }));
  assert.deepEqual(core.machinesHere(), ["studio"]);
});

test("info: Talk is family when the settings cannot be read; a parent hc cannot give ends the walk to the root", (t) => {
  t.after(() => core.setTransport());
  // t5 (bo) is live with no office.talk and no office.root label; its parent t4 cannot be read.
  const answer = (parent4) => (args, opts = {}) => {
    if (args[0] === "connect") return { status: 0, stdout: "", stderr: "core asleep" };
    if (args[0] === "get" && args[1] === "t5") return { status: 0, stdout: JSON.stringify({ address: "t5", name: "bo", parent: "t4", state: "live", labels: {} }), stderr: "" };
    if (args[0] === "get" && args[1] === "t4") return parent4;
    return { status: 2, stdout: "", stderr: `no ${args[0]}` };
  };
  core.setTransport(answer({ status: 3, stdout: "", stderr: '{"error":{"kind":"not_found"}}' }));
  const gone = core.info("t5", true);
  assert.equal(gone.talk, "family", "office.settings unreadable: the built-in default");
  assert.equal(gone.root, "t4", "t4 cannot be read, so it has no parent and is the root");
  core.setTransport(answer({ status: 0, stdout: "not json {", stderr: "" }));
  assert.equal(core.info("t5", true).root, "t4", "an unreadable answer for t4 reads the same");
});
