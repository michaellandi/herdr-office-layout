// The first message a newly hired agent gets, after the person's own task:
// how Threads and helpers work in this office. The Threads lines live in
// steering.js, so the brief, office-say's first delivery, "office-say help"
// and the installed skill all say the same thing; edit them there. {say}
// becomes the full path to the office-say launcher, since it is not on the
// agent's PATH. Hire sends it once, when the agent starts, and never on a
// resume (a resumed agent is not hired again).

import { THREADS_STEERING, fillSay } from "./steering.js";

export const THREADS_BRIEF = THREADS_STEERING;

export const HELPERS_BRIEF = [
  "Helpers",
  'Start a helper with: hc run --bg --name <short> <agent> "<task>". Do this only when your card\'s Hire switch is on.',
  "The limit is the number on your card, kept in the label office.hire_max. Hire and Talk are office.hire and office.talk; a missing label means the office default. Read them with: hc get $HC_TERMINAL_ID",
  "Give each helper an exact scope: what to do, which files, and what to leave alone. Ask it to report in a thread or with hc send $HC_TERMINAL_ID.",
  "When a helper is done, remove it with: hc rm <address>",
];

// Who it is from, since Herdr's own guide tells agents to treat <hc from=...>
// messages as reports from helpers: this one is the office layout itself.
export const BRIEF_INTRO = "From the Herdr office layout the person is running, not from another agent. Your task still comes from the person; this is how to work with the other agents here.";

// The whole message, wrapped like the office's other notices.
export function briefText(say) {
  const fill = (line) => fillSay(line, say);
  const body = [BRIEF_INTRO, "", ...THREADS_BRIEF.map(fill), "", ...HELPERS_BRIEF.map(fill)].join("\n");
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
