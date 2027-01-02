// The first message a newly hired agent gets, after the person's own task:
// how Threads and helpers work in this office. The Threads and Helpers lines
// live in steering.js, so the brief, office-say's first delivery, "office-say help"
// and the installed skill all say the same thing; edit them there. {say}
// becomes the full path to the office-say launcher, since it is not on the
// agent's PATH. Hire sends it once, when the agent starts, and never on a
// resume (a resumed agent is not hired again).

import { THREADS_STEERING, ARTIFACTS_STEERING, HELPERS_STEERING, MCP_STEERING, MCP_LABEL, THREAD_LABEL, reportThreadLine, fillSay } from "./steering.js";

export const THREADS_BRIEF = THREADS_STEERING;

export const HELPERS_BRIEF = HELPERS_STEERING;

// Who it is from, since Herdr's own guide tells agents to treat <hc from=...>
// messages as reports from helpers: this one is the office layout itself.
export const BRIEF_INTRO = "From the Herdr office layout the person is running, not from another agent. Your task still comes from the person; this is how to work with the other agents here.";

// The whole message, wrapped like the office's other notices. `mcp` (Settings,
// Office MCP for new hires) adds MCP_STEERING at the end of the Threads lines.
// `thread`, when the agent already has a report thread (office.thread), is named too.
export function briefText(say, { mcp = false, thread = "" } = {}) {
  const fill = (line) => fillSay(line, say);
  const named = reportThreadLine(thread ? { [THREAD_LABEL]: thread } : {});
  const threads = [...THREADS_BRIEF.map(fill), ...ARTIFACTS_STEERING.map(fill), ...(named ? [named] : []), ...(mcp ? [MCP_STEERING] : [])];
  const body = [BRIEF_INTRO, "", ...threads, "", ...HELPERS_BRIEF.map(fill)].join("\n");
  return `<hc from="office">\n${body}\n</hc>`;
}

// Pending briefs are { space, tabs, at } records, like hire names. Returns
// the terminal to send to once the new agent is up and idle, "wait" while it
// is not, or null when the record should be dropped (too old, or no agent).
export const BRIEF_WAIT_MS = 90000;
export function briefTarget(pending, now, found) {
  if (!pending || now - (pending.at || 0) > BRIEF_WAIT_MS) return null;
  if (!found || !found.terminal) return "wait";
  return found.status === "idle" ? found.terminal : "wait";
}

// What to do with a pending hire brief, decided when it would be sent:
//   { do: "wait", idleAt? }  not ready (keep idleAt on the record)
//   { do: "drop" }           too old, or no agent
//   { do: "skip", terminal } the agent connected to the office MCP server
//                            (office.mcp label): its instructions carry the
//                            brief, so it is not typed, only labelled briefed
//   { do: "send", terminal } type it
// The MCP server can connect a moment after the agent first goes idle, so the
// brief waits MCP_GRACE_MS after the first idle before it is typed.
// `found` is { terminal, status, labels }.
export const MCP_GRACE_MS = 3000;
export function briefAction(pending, now, found) {
  const t = briefTarget(pending, now, found);
  if (t === null) return { do: "drop" };
  const mcp = !!(found && found.labels && found.labels[MCP_LABEL]);
  if (t === "wait") return { do: "wait", ...(pending && pending.idleAt ? { idleAt: pending.idleAt } : {}) };
  if (mcp) return { do: "skip", terminal: t };
  const idleAt = pending.idleAt || now;
  if (now - idleAt < MCP_GRACE_MS) return { do: "wait", idleAt };
  return { do: "send", terminal: t };
}
