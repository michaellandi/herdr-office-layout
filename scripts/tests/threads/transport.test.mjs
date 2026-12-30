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
