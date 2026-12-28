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
// - a Pi hire starts with `-e <home>/mods/office/pi-office.js`, which
//   registers the same server for that session (direct tools, no mcp.json).
//   Pi has no per-launch MCP flag; the extension is how this launch gets it.
// - that hire gets no typed brief: the server's initialize instructions
//   (mcpInstructions in steering.js) carry the same guidance.
// - any other hire's typed brief ends with a line saying to use the thread_
//   tools when it has them (MCP_STEERING), since it may have the server anyway.
// Kiro takes the server from the person's own global entry (README), since
// kiro-cli has no per-launch option. A hire whose copy is not in place yet
// (a space on another machine, before the files are there) starts with the
// catalog command alone.

import { sayPath } from "./steering.js";

export const MCP_DOC = "office.mcpHires";
export const MCP_NAME = "herdr-office";

export const mcpOn = (value) => value !== false;

// The stdio server entry a client config takes, the same for Kiro and Claude:
// the office-say launcher, which finds node and hc, running "office-say mcp".
export function serverEntry(appHome) {
  return { command: "sh", args: [sayPath(appHome), "mcp"] };
}

const program = (agent) => {
  const first = Array.isArray(agent && agent.run) ? String(agent.run[0] || "") : "";
  return first.split("/").pop();
};

// Is this catalog agent Claude Code? By Herdr's catalog key, else its command.
export function isClaude(agent) {
  if (!agent) return false;
  if (agent.key === "claude") return true;
  return program(agent) === "claude";
}

// Pi, the same way. The command is `pi`, not a name that merely starts with it.
export function isPi(agent) {
  if (!agent) return false;
  if (agent.key === "pi") return true;
  return program(agent) === "pi";
}

// The extension a Pi hire loads. It sits beside office-say, so the same path
// works on the copy another machine got.
export function piExtension(appHome) {
  return `${String(appHome || "").replace(/\/+$/, "")}/mods/office/pi-office.js`;
}

// Flags go before a `--`, which would otherwise swallow them as a message.
function insertFlags(run, flags) {
  const cut = run.indexOf("--");
  if (cut < 0) return [...run, ...flags];
  return [...run.slice(0, cut), ...flags, ...run.slice(cut)];
}

// The argv a hire starts with. Claude Code and Pi get the server for this
// launch when the switch is on and the office's files are on that machine;
// anything else is unchanged.
export function hireArgv(agent, { on, appHome, remote }) {
  const run = Array.isArray(agent && agent.run) ? agent.run : [];
  if (!on || remote || !appHome || !run.length) return run;
  if (isClaude(agent)) {
    const config = JSON.stringify({ mcpServers: { [MCP_NAME]: serverEntry(appHome) } });
    return [...run, `--mcp-config=${config}`, `--allowedTools=mcp__${MCP_NAME}`];
  }
  if (isPi(agent)) return insertFlags(run, ["-e", piExtension(appHome)]);
  return run;
}

// Did hireArgv give this hire the server? Then the server's instructions are
// its brief, and the typed one is not queued.
export const getsServer = (agent, argv) => Array.isArray(argv) && argv.length > ((agent && agent.run) || []).length;
