// The office's Threads MCP server (office-mcp.mjs) for hired agents. Pure:
// the floor reads the switch and passes in the app home.
//
// Settings, Agents: "Office MCP for new hires", kept in the shared document
// office.mcpHires (on by default: unset or anything but false is on; the
// switch writes true or false, so only someone who turned it off has it off). On, it
// changes three things for an agent hired from then on, never for one already
// running:
// - a Claude Code hire starts with the server for that launch only:
//   `--mcp-config=<json>` and `--allowedTools=mcp__herdr-office`, so the
//   thread_ tools are there and need no approval. Nothing is written to disk.
// - that Claude hire gets no typed brief: the server's initialize
//   instructions (mcpInstructions in steering.js) carry the same guidance.
// - any other hire's typed brief ends with a line saying to use the thread_
//   tools when it has them (MCP_STEERING), since it may have the server anyway.
// Other agents get the brief line only: Kiro takes the server from the
// person's own global entry (README), since kiro-cli has no per-launch option.
// Hires in a space on another machine are left alone: the server's path is
// on this one.

import { sayPath } from "./steering.js";

export const MCP_DOC = "office.mcpHires";
export const MCP_NAME = "herdr-office";

export const mcpOn = (value) => value !== false;

// The stdio server entry a client config takes, the same for Kiro and Claude:
// the office-say launcher, which finds node and hc, running "office-say mcp".
export function serverEntry(appHome) {
  return { command: "sh", args: [sayPath(appHome), "mcp"] };
}

// Is this catalog agent Claude Code? By Herdr's catalog key, else its command.
export function isClaude(agent) {
  if (!agent) return false;
  if (agent.key === "claude") return true;
  const first = Array.isArray(agent.run) ? String(agent.run[0] || "") : "";
  return first.split("/").pop() === "claude";
}

// The argv a hire starts with: Claude Code gets the server for this launch
// when the switch is on and the space is on this machine; anything else is unchanged.
export function hireArgv(agent, { on, appHome, remote }) {
  const run = Array.isArray(agent && agent.run) ? agent.run : [];
  if (!on || remote || !appHome || !isClaude(agent)) return run;
  const config = JSON.stringify({ mcpServers: { [MCP_NAME]: serverEntry(appHome) } });
  return [...run, `--mcp-config=${config}`, `--allowedTools=mcp__${MCP_NAME}`];
}

// Did hireArgv give this hire the server? Then the server's instructions are
// its brief, and the typed one is not queued.
export const getsServer = (agent, argv) => Array.isArray(argv) && argv.length > ((agent && agent.run) || []).length;
