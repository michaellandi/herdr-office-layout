// How a hire starts: which agents can be hired, the argv, and the start
// folder. Pure, so the floor's + Hire (main.js) and the MCP server's
// helper_hire (office-helpers.mjs) use the same code. The floor opens the hire
// in a tab of its own (a desk); helper_hire starts it with hc run --parent the
// caller (a helper). Both run the catalog's command as Herdr lists it, with
// no trust flags, so the person's own agent settings (approve for me included)
// apply; the one addition is the office MCP server for a Claude or Pi hire,
// when Settings says so (mcp.js).

import { hireArgv, getsServer } from "./mcp.js";
import { hireStart, spaceMachine } from "./startpath.js";
import { withResume, isWrapped } from "./resume.js";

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
// A Claude hire is wrapped by claude-resume (resume.js) so it comes back after
// a Herdr restart: ["sh", "<home>/mods/office/claude-resume", "claude", ...].
// `gets` is worked out on the command before the wrap; `program` is the index
// of the agent's own command in argv (0, or 2 when wrapped), for a caller that
// makes it an absolute path.
// A space on another machine uses the office's copy there (remote.js), whose
// home has the same shape as an app home: `remoteHome`, when the copy is in
// place; without one, the hire starts with the catalog's command alone.
export function hirePlan(agent, { mcp = false, appHome = "", space = null, startPaths = null, remoteHome = null } = {}) {
  const elsewhere = !!spaceMachine(space?.id) || (space?.machine ?? null) !== null;
  const home = elsewhere ? remoteHome || "" : appHome;
  const remote = elsewhere && !remoteHome;
  const bare = hireArgv(agent, { on: mcp, appHome: home, remote });
  const argv = withResume(bare, { appHome: home, remote });
  const { folder, from } = hireStart(space, startPaths);
  return { argv, program: isWrapped(argv) ? 2 : 0, folder: folder || null, from, gets: getsServer(agent, bare) };
}
