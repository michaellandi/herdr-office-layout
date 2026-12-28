// Run detached by helper_hire (office-helpers.mjs): types a new helper's task
// in once it is idle, the way the floor sends the hire brief: briefTarget
// (brief.js) decides when, deliver (send.js) types it with hc send. Gives up,
// sending nothing, if the helper is not idle within BRIEF_WAIT_MS (90 s), as
// the brief does. If the helper has already exited, one note goes in its
// thread (the hire returned before the process died) and nothing is typed.
// Args: the helper's address; the task is in OFFICE_HIRE_TASK. The thread,
// the caller and the helper's name are OFFICE_HIRE_THREAD, OFFICE_HIRE_FROM
// and OFFICE_HIRE_NAME.

import { spawnSync } from "node:child_process";
import { HC, postMessage } from "./office-core.mjs";
import { briefTarget, BRIEF_WAIT_MS } from "../src/brief.js";
import { deliver } from "../src/send.js";
import { earlyExitText } from "./office-helpers.mjs";

const address = process.argv[2];
const task = process.env.OFFICE_HIRE_TASK || "";
const wait = Number(process.env.OFFICE_HIRE_WAIT_MS) || BRIEF_WAIT_MS;
const pending = { at: Date.now() - (BRIEF_WAIT_MS - wait) };
const hc = async (args) => {
  const r = spawnSync(HC, args, { encoding: "utf8", timeout: 70000 });
  return { code: r.status };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (address && task) {
  for (;;) {
    const r = spawnSync(HC, ["get", address, "--json"], { encoding: "utf8", timeout: 5000 });
    let d = null;
    try {
      d = JSON.parse(r.stdout);
    } catch {
      d = null;
    }
    if (!d || d.state !== "live") {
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
