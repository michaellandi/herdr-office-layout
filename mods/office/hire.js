// How a hire starts: which agents can be hired, the argv, and the start
// folder. Pure, so the floor's + Hire (main.js) and the MCP server's
// helper_hire (office-helpers.mjs) use the same code. The floor opens the hire
// in a tab of its own (a desk); helper_hire starts it with hc run --parent the
// caller (a helper). Both run the catalog's command as Herdr lists it, with
// no trust flags, so the person's own agent settings (approve for me included)
// apply; the one addition is the office MCP server for a Claude hire, when
// Settings says so (mcp.js).

import { hireArgv, getsServer } from "./mcp.js";
import { hireStart, spaceMachine } from "./startpath.js";

// The agents the office can start: Herdr's catalog (knownAgents, kept by the
// floor in the shared document office.catalog), installed and with a command.
export const CATALOG_DOC = "office.catalog";
export function launchable(catalog) {
  return (Array.isArray(catalog) ? catalog : []).filter((a) => a && a.installed && Array.isArray(a.run) && a.run.length && a.key);
}

// Which catalog agent a running program is: by key, the catalog's match
// names, or its command's program name, against the words of what runs
// (hc's agent name and the foreground argv). Null when none fits.
export function agentFor(catalog, words) {
  const said = new Set((Array.isArray(words) ? words : []).map((w) => String(w || "").split("/").pop()).filter(Boolean));
  for (const a of launchable(catalog)) {
    const names = [a.key, ...(Array.isArray(a.match) ? a.match : []), String(a.run[0]).split("/").pop()];
    if (names.some((n) => said.has(n))) return a;
  }
  return null;
}

// The argv and start folder for hiring `agent` into `space` ({ id, folder? }):
// the folder is the space's start folder, else this computer's default
// (Space settings, then Settings, startpath.js), else null for the caller's
// own default. `gets` is true when the hire got the MCP server, so its
// instructions stand in for the typed brief.
export function hirePlan(agent, { mcp = false, appHome = "", space = null, startPaths = null } = {}) {
  const remote = !!spaceMachine(space?.id);
  const argv = hireArgv(agent, { on: mcp, appHome, remote });
  const { folder, from } = hireStart(space, startPaths);
  return { argv, folder: folder || null, from, gets: getsServer(agent, argv) };
}
