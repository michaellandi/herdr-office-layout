// The first message a newly hired agent gets, after the person's own task:
// how Threads and helpers work in this office. Edit the lines below to change
// the wording; {say} becomes the full path to office-say, since it is not on
// the agent's PATH. Hire sends it once, when the agent starts, and never on a
// resume (a resumed agent is not hired again).

export const THREADS_BRIEF = [
  "Threads",
  "Threads are shared conversations, stored in Herdr. Run office-say by its full path: {say}",
  'office-say new "<topic>" --to <terminal> starts one and prints its id. office-say show lists the threads that exist.',
  'Reply with office-say say <id> <kind> "<text>", where kind is ask, question, answer, status, note or result. office-say rename <id> "<topic>" renames a thread.',
  "@name in the text reaches that member and @all reaches everyone. You only get messages in threads you own, belong to or are @mentioned in.",
];

export const HELPERS_BRIEF = [
  "Helpers",
  'Start a helper with: hc run --bg --name <short> <agent> "<task>". Do this only when your card\'s Hire switch is on.',
  "The limit is the number on your card, kept in the label office.hire_max. Hire and Talk are office.hire and office.talk; a missing label means the office default. Read them with: hc get $HC_TERMINAL_ID",
  "Give each helper an exact scope: what to do, which files, and what to leave alone. Ask it to report in a thread or with hc send $HC_TERMINAL_ID.",
  "When a helper is done, remove it with: hc rm <address>",
];

export const BRIEF_INTRO = "Background on this office. Your task comes from the person; use this only when it helps.";

// The whole message, wrapped like the office's other notices.
export function briefText(say) {
  const fill = (line) => line.replace("{say}", say);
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
