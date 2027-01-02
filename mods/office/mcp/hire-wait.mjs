// Run detached by helper_hire (office-helpers.mjs): types a new helper's task
// in once it is idle, the way the floor sends the hire brief: briefTarget
// (brief.js) decides when, deliver (send.js) types it with hc send. Gives up,
// sending nothing, if the helper is not idle within BRIEF_WAIT_MS (90 s), as
// the brief does. If the helper has already exited, one note goes in its
// thread (the hire returned before the process died) and nothing is typed.
// Gone means hc said so: not found, or a state other than live. An answer it
// cannot read (hc timed out, the core is restarting, garbled output) is asked
// again within the same window, so a passing hiccup never loses the task.
// Args: the helper's address; the task is in OFFICE_HIRE_TASK. The thread,
// the caller and the helper's name are OFFICE_HIRE_THREAD, OFFICE_HIRE_FROM
// and OFFICE_HIRE_NAME.

import { hcRun, postMessage } from "./office-core.mjs";
import { briefTarget, BRIEF_WAIT_MS } from "../src/brief.js";
import { deliver } from "../src/send.js";
import { earlyExitText } from "./office-helpers.mjs";

const address = process.argv[2];
const task = process.env.OFFICE_HIRE_TASK || "";
const wait = Number(process.env.OFFICE_HIRE_WAIT_MS) || BRIEF_WAIT_MS;
const pending = { at: Date.now() - (BRIEF_WAIT_MS - wait) };
const hc = async (args) => {
  const r = hcRun(args, { timeout: 70000 });
  return { code: r.status };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (address && task) {
  for (;;) {
    const r = hcRun(["get", address, "--json"], { timeout: 5000 });
    let d = null;
    try {
      d = r.status === 0 ? JSON.parse(r.stdout) : null;
    } catch {
      d = null;
    }
    const gone = d && typeof d === "object" ? d.state !== "live" : r.status !== 0 && /not_found/.test(String(r.stderr || ""));
    if (!gone && !(d && typeof d === "object")) {
      // No answer to go by: ask again, until the window is over.
      if (briefTarget(pending, Date.now(), null) === null) break;
      await sleep(1500);
      continue;
    }
    if (gone) {
      const thread = process.env.OFFICE_HIRE_THREAD;
      const from = process.env.OFFICE_HIRE_FROM;
      if (thread && from) {
        try {
          postMessage({ id: thread, kind: "note", text: earlyExitText(process.env.OFFICE_HIRE_NAME || address, d), from });
        } catch {
          // Already gone, and the thread could not take the note.
        }
      }
      break;
    }
    const status = d.status && typeof d.status === "object" ? d.status.state : d.status;
    const target = briefTarget(pending, Date.now(), { terminal: address, status });
    if (target === "wait") {
      await sleep(1500);
      continue;
    }
    // The helper's own parent asked for it, so this is not the person's
    // Answer for me switch: an agent may always hc send its own helpers.
    if (target) await deliver(hc, target, `${task}\n`, true);
    break;
  }
}
