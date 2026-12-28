import { test } from "node:test";
import assert from "node:assert/strict";
import { launchable, agentFor, hirePlan, CATALOG_DOC } from "../../../mods/office/src/hire.js";
import { catalog } from "./fixtures.mjs";

const HOME = "/Users/you/.config/herdr-app";
const kiro = catalog[0];
const claude = catalog[1];

test("launchable keeps installed agents with a key and a non-empty command", () => {
  assert.deepEqual(launchable(catalog).map((a) => a.key), ["kiro", "claude", "pi"], "codex is not installed");
  assert.deepEqual(launchable(null), []);
  assert.deepEqual(launchable("kiro"), []);
  assert.deepEqual(launchable([null, {}, { key: "x", installed: true, run: [] }, { key: "x", installed: true, run: "kiro" }, { installed: true, run: ["a"] }]), []);
  assert.equal(launchable([{ key: "k", installed: 1, run: ["a"] }]).length, 1, "any truthy installed counts");
  assert.equal(CATALOG_DOC, "office.catalog");
});

test("agentFor matches by key, match names or the command's program, on the last path word", () => {
  assert.equal(agentFor(catalog, ["kiro"]).key, "kiro");
  assert.equal(agentFor(catalog, ["kiro-cli", "chat"]).key, "kiro");
  assert.equal(agentFor(catalog, ["/Users/you/.local/bin/kiro-cli"]).key, "kiro", "a path counts by its last word");
  assert.equal(agentFor(catalog, ["claude-code"]).key, "claude", "by a match name");
  assert.equal(agentFor(catalog, ["node", "/opt/tools/pi"]).key, "pi", "by the command's program name");
  assert.equal(agentFor(catalog, [null, undefined, "", "claude"]).key, "claude");
  assert.equal(agentFor(catalog, ["codex"]), null, "not installed, so not offered");
  assert.equal(agentFor(catalog, ["vim"]), null);
  assert.equal(agentFor(catalog, []), null);
  assert.equal(agentFor(catalog, null), null);
  assert.equal(agentFor(null, ["kiro"]), null);
  assert.equal(agentFor(catalog, "kiro"), null, "words must be a list");
});

test("agentFor takes the first catalog entry that fits when two could", () => {
  const two = [{ key: "a", run: ["tool"], installed: true }, { key: "b", run: ["tool"], match: ["tool"], installed: true }];
  assert.equal(agentFor(two, ["tool"]).key, "a");
});

test("hirePlan: a plain agent gets its catalog command unchanged, with no server", () => {
  const p = hirePlan(kiro, { mcp: true, appHome: HOME });
  assert.deepEqual(p.argv, ["kiro-cli"]);
  assert.equal(p.program, 0);
  assert.equal(p.gets, false);
  assert.equal(p.folder, null);
  assert.equal(p.from, null);
});

test("hirePlan: a Pi hire loads the office extension and is not wrapped", () => {
  const pi = { key: "pi", run: ["pi"], installed: true };
  const on = hirePlan(pi, { mcp: true, appHome: HOME });
  assert.deepEqual(on.argv, ["pi", "-e", `${HOME}/mods/office/pi-office.js`]);
  assert.equal(on.program, 0);
  assert.equal(on.gets, true);
  const off = hirePlan(pi, { mcp: false, appHome: HOME });
  assert.deepEqual(off.argv, ["pi"]);
  assert.equal(off.gets, false);
  const away = hirePlan(pi, { mcp: true, appHome: HOME, space: { id: "studio/sp1", machine: "studio" } });
  assert.deepEqual(away.argv, ["pi"], "no copy there yet: the catalog command alone");
  const there = hirePlan(pi, { mcp: true, appHome: HOME, space: { id: "studio/sp1", machine: "studio" }, remoteHome: "/r/x" });
  assert.deepEqual(there.argv, ["pi", "-e", "/r/x/mods/office/pi-office.js"]);
});

test("hirePlan: a Claude hire is wrapped by claude-resume and gets the MCP flags only when the switch is on", () => {
  const on = hirePlan(claude, { mcp: true, appHome: HOME });
  assert.deepEqual(on.argv.slice(0, 3), ["sh", `${HOME}/mods/office/claude-resume`, "claude"]);
  assert.equal(on.program, 2, "the agent's own command is after the wrapper");
  assert.equal(on.argv[on.program], "claude");
  const cfg = on.argv.find((a) => a.startsWith("--mcp-config="));
  assert.deepEqual(JSON.parse(cfg.slice("--mcp-config=".length)), { mcpServers: { "herdr-office": { command: "sh", args: [`${HOME}/mods/office/office-say`, "mcp"] } } });
  assert.ok(on.argv.includes("--allowedTools=mcp__herdr-office"));
  assert.equal(on.gets, true, "worked out on the command before the wrap");
  const off = hirePlan(claude, { mcp: false, appHome: HOME });
  assert.deepEqual(off.argv, ["sh", `${HOME}/mods/office/claude-resume`, "claude"]);
  assert.equal(off.gets, false);
  assert.equal(off.program, 2);
});

test("hirePlan: a space on another machine is left alone (no wrap, no server)", () => {
  for (const space of [{ id: "studio/sp1" }, { id: "sp1", machine: "studio" }]) {
    const p = hirePlan(claude, { mcp: true, appHome: HOME, space });
    assert.deepEqual(p.argv, ["claude"], JSON.stringify(space));
    assert.equal(p.gets, false);
    assert.equal(p.program, 0);
  }
  const here = hirePlan(claude, { mcp: true, appHome: HOME, space: { id: "sp1", machine: null } });
  assert.equal(here.program, 2);
});

test("hirePlan: no app home means no wrap and no server (paths could not be written)", () => {
  const p = hirePlan(claude, { mcp: true });
  assert.deepEqual(p.argv, ["claude"]);
  assert.equal(p.gets, false);
  assert.deepEqual(hirePlan(claude).argv, ["claude"], "no options at all");
});

test("hirePlan: start folder comes from the space, then the default, then the space's own folder", () => {
  const startPaths = { default: "/home/you/code", spaces: { harbor: "/home/you/harbor" } };
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "harbor" }, startPaths })), { folder: "/home/you/harbor", from: "space" });
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "web" }, startPaths })), { folder: "/home/you/code", from: "default" });
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "web", folder: "/home/you/web" } })), { folder: "/home/you/web", from: null }, "no settings: the space's own folder");
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "web", folder: "/home/you/web" }, startPaths: {} })), { folder: "/home/you/web", from: null });
  assert.deepEqual(pick(hirePlan(kiro, { space: null, startPaths })), { folder: null, from: null }, "no space known: no default guessed");
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "studio/sp9", machine: "studio" }, startPaths })), { folder: null, from: null }, "this computer's default never applies on another machine");
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "studio/sp9", machine: "studio" }, startPaths: { spaces: { "studio/sp9": "/home/you/x" } } })), { folder: "/home/you/x", from: "space" });
  assert.deepEqual(pick(hirePlan(kiro, { space: { id: "web" }, startPaths: { default: "relative/path", spaces: { web: "also/relative" } } })), { folder: null, from: null }, "relative paths are not accepted");
});
const pick = (p) => ({ folder: p.folder, from: p.from });

test("hirePlan does not change the catalog entry it was given", () => {
  const before = JSON.stringify(catalog);
  hirePlan(claude, { mcp: true, appHome: HOME });
  assert.equal(JSON.stringify(catalog), before);
});

test("hirePlan: an agent whose command is claude by path is still Claude", () => {
  const byPath = { key: "my-claude", run: ["/home/you/bin/claude", "--model", "x"], installed: true };
  const p = hirePlan(byPath, { mcp: true, appHome: HOME });
  assert.equal(p.argv[0], "sh");
  assert.equal(p.argv[p.program], "/home/you/bin/claude");
  assert.deepEqual(p.argv.slice(p.program + 1, p.program + 3), ["--model", "x"]);
  assert.equal(p.gets, true);
});

test("hirePlan: a catalog command that already names a session is not wrapped", () => {
  const resumed = { key: "claude", run: ["claude", "--resume", "abc"], installed: true };
  const p = hirePlan(resumed, { mcp: false, appHome: HOME });
  assert.deepEqual(p.argv, ["claude", "--resume", "abc"]);
  assert.equal(p.program, 0);
});
