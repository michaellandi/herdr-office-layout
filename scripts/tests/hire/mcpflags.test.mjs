import { test } from "node:test";
import assert from "node:assert/strict";
import { mcpOn, serverEntry, isClaude, isPi, piExtension, hireArgv, getsServer, MCP_DOC, MCP_NAME } from "../../../mods/office/src/mcp.js";
import piOffice from "../../../mods/office/pi-office.js";

const HOME = "/Users/you/.config/herdr-app";
const claude = { key: "claude", run: ["claude", "--model", "sonnet"], installed: true };

test("mcpOn: on unless exactly false (on by default since #76)", () => {
  assert.equal(mcpOn(false), false);
  for (const v of [true, undefined, null, 1, 0, "", "true", "false", "off", {}]) assert.equal(mcpOn(v), true, JSON.stringify(v));
  assert.equal(MCP_DOC, "office.mcpHires");
});

test("serverEntry runs the office-say launcher with mcp", () => {
  assert.deepEqual(serverEntry(HOME), { command: "sh", args: [`${HOME}/mods/office/office-say`, "mcp"] });
  assert.deepEqual(serverEntry(`${HOME}//`).args[0], `${HOME}/mods/office/office-say`);
});

test("isClaude by key or by the command's program name", () => {
  assert.equal(isClaude(claude), true);
  assert.equal(isClaude({ key: "other", run: ["/home/you/bin/claude"] }), true);
  assert.equal(isClaude({ key: "kiro", run: ["kiro-cli"] }), false);
  assert.equal(isClaude({ key: "x", run: ["claude-code"] }), false);
  assert.equal(isClaude({ key: "x", run: [] }), false);
  assert.equal(isClaude({ key: "x" }), false);
  assert.equal(isClaude(null), false);
  assert.equal(isClaude(undefined), false);
});

test("hireArgv adds the server for this launch to a Pi hire, as -e before a --", () => {
  const pi = { key: "pi", run: ["pi", "--model", "grok"], installed: true };
  const a = hireArgv(pi, { on: true, appHome: HOME, remote: false });
  assert.deepEqual(a, ["pi", "--model", "grok", "-e", piExtension(HOME)]);
  assert.deepEqual(hireArgv({ key: "x", run: ["/home/you/bin/pi", "--", "note"] }, { on: true, appHome: HOME }), ["/home/you/bin/pi", "-e", piExtension(HOME), "--", "note"]);
  assert.equal(isPi(pi), true);
  assert.equal(isPi({ key: "omp", run: ["omp"] }), false);
  assert.equal(isPi({ key: "pig", run: ["pig"] }), false);
  assert.equal(isPi(null), false);
  assert.equal(isPi({ key: "x", run: [] }), false);
  assert.equal(isPi({ key: "x", run: [""] }), false);
  assert.equal(piExtension(""), "/mods/office/pi-office.js");
  assert.equal(piExtension(`${HOME}//`), `${HOME}/mods/office/pi-office.js`);
  assert.deepEqual(hireArgv({ key: "pi", run: ["pi"] }, { on: true, appHome: "", remote: false }), ["pi"]);
  assert.deepEqual(hireArgv({ key: "pi", run: ["pi"] }, { on: true, appHome: HOME, remote: true }), ["pi"]);
});

test("pi-office.js registers herdr-office beside office-say, direct, for this session", () => {
  const calls = [];
  piOffice({ registerMcpServer: (name, config) => calls.push({ name, config }) });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, MCP_NAME);
  assert.equal(calls[0].config.command, "sh");
  assert.equal(calls[0].config.exposure, "direct");
  assert.equal(calls[0].config.args[1], "mcp");
  assert.match(calls[0].config.args[0], /\/mods\/office\/office-say$/);
});

test("hireArgv adds the server for this launch to a Claude hire, after the agent's own arguments", () => {
  const a = hireArgv(claude, { on: true, appHome: HOME, remote: false });
  assert.deepEqual(a.slice(0, 3), ["claude", "--model", "sonnet"]);
  assert.equal(a.length, 5);
  const entry = JSON.parse(a[3].replace("--mcp-config=", ""));
  assert.deepEqual(entry, { mcpServers: { [MCP_NAME]: serverEntry(HOME) } });
  assert.equal(a[4], `--allowedTools=mcp__${MCP_NAME}`);
});

test("hireArgv returns the command unchanged when off, remote, homeless or not Claude", () => {
  const same = claude.run;
  assert.deepEqual(hireArgv(claude, { on: false, appHome: HOME, remote: false }), same);
  assert.deepEqual(hireArgv(claude, { on: true, appHome: HOME, remote: true }), same);
  assert.deepEqual(hireArgv(claude, { on: true, appHome: "", remote: false }), same);
  assert.deepEqual(hireArgv({ key: "kiro", run: ["kiro-cli"] }, { on: true, appHome: HOME }), ["kiro-cli"]);
  assert.deepEqual(hireArgv(null, { on: true, appHome: HOME }), []);
});

test("hireArgv does not mutate the catalog entry", () => {
  const before = [...claude.run];
  hireArgv(claude, { on: true, appHome: HOME });
  assert.deepEqual(claude.run, before);
});

test("an app home with a quote in it is carried in JSON, not a shell", () => {
  const a = hireArgv(claude, { on: true, appHome: `/Users/you/o"brien` });
  const cfg = JSON.parse(a[3].replace("--mcp-config=", ""));
  assert.equal(cfg.mcpServers[MCP_NAME].args[0], `/Users/you/o"brien/mods/office/office-say`);
});

test("getsServer: true when arguments were added to the catalog command", () => {
  const added = hireArgv(claude, { on: true, appHome: HOME });
  assert.equal(getsServer(claude, added), true);
  assert.equal(getsServer(claude, claude.run), false);
  assert.equal(getsServer(null, ["a"]), true, "no agent: any argv counts as longer than nothing");
  assert.equal(getsServer(claude, null), false);
  assert.equal(getsServer(claude, "x"), false);
});
