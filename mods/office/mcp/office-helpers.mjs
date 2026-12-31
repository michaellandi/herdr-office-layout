// helper_hire, helper_list and helper_done for the MCP server (office-mcp.mjs).
// The caller is the terminal the agent runs in (HC_TERMINAL_ID); every check
// uses the floor's own rules (permissions.js, through office-me.mjs), and a
// hire starts the way the floor's + Hire does (hire.js), as a helper of the
// caller instead of a desk.

import { spawn, spawnSync } from "node:child_process";
import { accessSync, closeSync, existsSync, openSync, readFileSync, readSync, realpathSync, statSync, constants } from "node:fs";
import { basename, dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { HC, hcRun, OfficeError, SAY_SCRIPT, setMeta, loadThread, createThread, postMessage } from "./office-core.mjs";
import { rememberName, validId } from "../src/threads.js";
import { treeState, subtreeOf, flagsOf, hcJson, NOT_OPEN, directCount } from "./office-me.mjs";
import { launchable, agentFor, hirePlan } from "../src/hire.js";
import { spaceMachine } from "../src/startpath.js";
import { sayPath, THREAD_LABEL, REPORT_LABEL, WIDE_TEAM, wideNote } from "../src/steering.js";
import { DEPTH_CAP, freeHelpers, isFree } from "../src/subtree.js";
import { LABEL, ownForm } from "../src/permissions.js";
import { ENDED_LABEL } from "../src/rehire.js";
import { beginCapture, finishCapture, releaseCapture, lockRoot } from "./kiro-session.mjs";

const fail = (message, code = "refused", extra = {}) => new OfficeError(message, code, extra);
const NAME = /^[a-z0-9_-]{1,32}$/;
const WAITER = fileURLToPath(new URL("./hire-wait.mjs", import.meta.url));

// The Herdr app home the hire's paths are written in, as the floor's appHome():
// the folder the launcher ran office-say.mjs from (the install's link, not
// the checkout it points at), else HERDR_APP_HOME, else the default.
export function appHomeHere(argv1 = process.argv[1], env = process.env) {
  const tail = "/mods/office/mcp/office-say.mjs";
  if (argv1 && String(argv1).endsWith(tail)) return String(argv1).slice(0, -tail.length);
  if (env.HERDR_APP_HOME) return env.HERDR_APP_HOME;
  const def = join(env.HOME || homedir(), ".config/herdr-app");
  return existsSync(join(def, "mods/office/office-say")) ? def : dirname(dirname(dirname(dirname(SAY_SCRIPT))));
}

const statusOf = (t) => (t && t.status && typeof t.status === "object" ? t.status.state : t && t.status) || null;
const ago = (ms) => {
  if (!Number.isFinite(ms)) return null;
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  return s < 90 ? `${s}s` : s < 5400 ? `${Math.round(s / 60)}m` : `${Math.round(s / 3600)}h`;
};
const kindOf = (reason) => (!reason ? null : /limit|levels/.test(reason) ? "over_budget" : "not_allowed");

// What the caller may still hire, or a refusal.
function hireCheck(st) {
  if (st.unknown) throw fail(st.unknown, "refused");
  if (!st.e || st.e.perms.hire !== "helpers") throw fail(`your Hire switch is off (${st.e && st.e.depth ? `inherited from ${st.nameOf(st.e.from || st.e.root)}` : "on your own card"}), so you may not start helpers`, "hire_off");
  if (!st.budget || st.budget.left <= 0) {
    throw fail(`your tree's budget is used up: ${st.budget ? st.budget.used : "?"} of ${st.budget ? st.budget.limit : "?"} helpers under ${st.nameOf(st.e.root)}. Finish one with helper_done first`, "no_budget", { used: st.budget?.used, limit: st.budget?.limit });
  }
}

// A server works with the core of the machine it runs on: a caller whose
// address names another machine is started there, by the office's copy on
// that machine (remote.js), never from here.
function local(st) {
  const space = st.label(st.me, "herdr.space") || "";
  if (String(st.me.address).includes("/") || spaceMachine(space)) {
    throw fail(`you run on another machine (${String(st.me.address).split("/")[0] || spaceMachine(space)}); this server works with this computer's core. Use the office tools copied to your machine (its own office-say mcp)`, "remote");
  }
}

const HIRE_ARGS = ["name", "task", "agent", "thread", "team"];

// A coordinator's team thread topic: "NAME's team" for the first of `names`
// that is set (the caller passes its floor name, hc name, tab name and
// address, in that order). Only with none of them, "Team: " and the first few
// words of the first task it hands out.
export function teamTopic(names, task) {
  const name = (Array.isArray(names) ? names : [names]).map((n) => String(n ?? "").replace(/\s+/g, " ").trim()).find(Boolean);
  if (name) return `${name.slice(0, 40)}'s team`;
  const words = String(task || "").split("\n")[0].trim().split(/\s+/).filter(Boolean);
  return words.length ? `Team: ${words.slice(0, 6).join(" ")}${words.length > 6 ? " …" : ""}` : "Team";
}

// The names a caller's team thread may be named after, best first: its name on
// the floor (office.settings names, for a desk), its hc name, its tab's name
// (where is "space / tab"; a bare number is an unnamed tab), its address.
export function callerNames(me, settings) {
  const tab = String(me?.where || "").split(" / ")[1] || "";
  return [settings?.names?.[me?.address], me?.name, /^\d*$/.test(tab.trim()) ? "" : tab, me?.address];
}

// Where office-say and node-path say they looked, so a failed hire names the
// same places.
export const NODE_LOOKED = "looked on PATH, in nvm, Homebrew, /usr/local/bin, ~/.local/bin and Volta";
export const NODE_PATH_SCRIPT = "node-path";
export const nodePath = (home) => `${String(home || "").replace(/\/+$/, "")}/mods/office/${NODE_PATH_SCRIPT}`;
// How long to watch a new helper before treating it as started. An env-node
// program the core cannot run exits in milliseconds; a live one is left alone.
// Tests set this to 0 (and a fake core is already settled).
export const HIRE_SETTLE_MS = 400;
export function settleMs() {
  if (process.env.OFFICE_HIRE_SETTLE_MS !== undefined && process.env.OFFICE_HIRE_SETTLE_MS !== "") return Number(process.env.OFFICE_HIRE_SETTLE_MS) || 0;
  return process.env.FAKE_HC_DIR ? 0 : HIRE_SETTLE_MS;
}

const ENV_NODE = /^#!\s*\S*\/env\s+(?:-S\s+)?node(?:\s|$)/;
const SHELL = /^#!\s*(?:\/(?:usr\/)?bin\/(?:sh|bash|dash)|\/usr\/bin\/env\s+(?:sh|bash))\b/;

// The start of a file, or "" when it cannot be read (a directory, a race).
function readHead(file, n = 8192) {
  let fd;
  try {
    fd = openSync(file, "r");
    const buf = Buffer.alloc(n);
    const got = readSync(fd, buf, 0, n, 0);
    return buf.slice(0, got).toString("utf8");
  } catch {
    return "";
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch { /* already closed */ }
  }
}

const shebangOf = (file) => readHead(file, 160).split("\n")[0];

// The file a shell launcher execs, one hop: a literal `exec /path`, or Pi's
// managed install (it computes the path, then execs node_modules/.bin/pi).
function shellHop(file) {
  const text = readHead(file);
  if (!text) return null;
  const lit = text.match(/^exec\s+(\/[^\s"'\\]+)/m);
  if (lit) return lit[1];
  if (!text.includes("install/current-version") || !text.includes("node_modules/.bin/")) return null;
  const agentDir = dirname(dirname(file));
  let ver = "";
  try {
    ver = readFileSync(join(agentDir, "install/current-version"), "utf8").split("\n")[0].trim();
  } catch {
    return null;
  }
  if (!/^[A-Za-z0-9._+-]+$/.test(ver)) return null;
  const release = join(agentDir, "install/releases", ver, "node_modules/.bin", basename(file));
  return existsSync(release) ? release : null;
}

// True when the program node will be asked for by `env` in the core's PATH:
// the file itself (symlinks followed), or the one file its shell launcher execs.
export function needsEnvNode(program) {
  let cur = String(program || "");
  const seen = new Set();
  for (let i = 0; i < 3 && cur && !seen.has(cur); i += 1) {
    seen.add(cur);
    try {
      cur = realpathSync(cur);
    } catch {
      return false;
    }
    const line = shebangOf(cur);
    if (ENV_NODE.test(line)) return true;
    if (!SHELL.test(line)) return false;
    const next = shellHop(cur);
    if (!next || seen.has(next)) return false;
    cur = next;
  }
  return false;
}

// Does the environment hc run will use have node? That is the core's PATH, not
// this process's: the server runs inside the caller, whose shell often has
// nvm, while the core does not. OFFICE_CORE_HAS_NODE is for the checks.
export function coreHasNode() {
  if (process.env.OFFICE_CORE_HAS_NODE === "0") return false;
  if (process.env.OFFICE_CORE_HAS_NODE === "1") return true;
  if (process.env.FAKE_HC_DIR) return true;
  const r = hcRun(["exec", "--", "sh", "-c", "command -v node"], { timeout: 8000 });
  const line = String(r.stdout || "").trim().split("\n").filter(Boolean).pop() || "";
  return r.status === 0 && line.startsWith("/");
}

// argv with node-path in front when the program needs env node and the core
// has none. Otherwise unchanged. The floor's + Hire is not wrapped.
export function withNodePath(argv, { home, program, hasNode }) {
  const run = Array.isArray(argv) ? argv.map(String) : [];
  if (!run.length || hasNode || !needsEnvNode(program)) return run;
  return ["sh", nodePath(home), ...run];
}

export function screenTail(info) {
  const raw = typeof info?.screen === "string" ? info.screen : "";
  const line = raw.split("\n").map((s) => s.trim()).filter(Boolean).pop() || "";
  return line.slice(0, 180);
}

// What to tell the caller, and to post, when a helper is already gone.
export function earlyExitText(agent, info) {
  const who = String(agent || "the helper");
  const tail = screenTail(info);
  const code = info && Number.isFinite(Number(info.exit_code)) ? Number(info.exit_code) : null;
  if (/env:\s*node|node:\s*No such file|node not found/i.test(tail) || (code === 127 && /node/i.test(tail))) {
    return `${who} needs node, and the Herdr core's PATH has none (${NODE_LOOKED}). Nothing was started.`;
  }
  const how = code === null ? "before it was idle" : `before it was idle (exit ${code})`;
  return `${who} exited ${how}${tail ? `: ${tail}` : ""}. Nothing was started.`;
}

function terminalNow(address) {
  const r = hcRun(["get", address, "--json"], { timeout: 5000 });
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
}

// The helper if it left before it stayed up, else null. One look when the
// wait is 0; otherwise poll until the wait is over and it is still live.
export function diedDuringSettle(address, ms = settleMs()) {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    const d = terminalNow(address);
    if (!d || d.state !== "live") return d || { state: "missing", address };
    if (Date.now() >= end) return null;
    const left = Math.max(0.01, (end - Date.now()) / 1000);
    spawnSync("sleep", [String(Math.min(0.05, left))]);
  }
}

export function dropTerminal(address) {
  const d = terminalNow(address);
  hcRun(["label", address, `${ENDED_LABEL}=1`], { timeout: 5000 });
  if (d && d.state === "live") hcRun(["kill", address], { timeout: 8000 });
  hcRun(["rm", address], { timeout: 8000 });
}

export function noteEarly(thread, from, text) {
  if (!thread || !from || !text) return;
  try {
    postMessage({ id: thread, kind: "note", text, from });
  } catch {
    // The tool error is the report. A missing thread must not hide it.
  }
}

// A command as an absolute path: as given when it has a slash, else the first
// executable file of that name in `path` (colon separated). Null when none.
export function resolveCommand(cmd, path) {
  const c = String(cmd || "");
  if (!c) return null;
  const ok = (f) => {
    try {
      accessSync(f, constants.X_OK);
      return statSync(f).isFile();
    } catch {
      return false;
    }
  };
  if (c.includes("/")) return c.startsWith("/") && ok(c) ? c : null;
  for (const dir of String(path || "").split(":")) {
    if (dir.startsWith("/") && ok(join(dir, c))) return join(dir, c);
  }
  return null;
}

// The last line of every hired helper's task: where and how to report, so the
// caller never writes it. Both ways, since a Kiro helper may have the tools
// from a global entry the office cannot see.
export const reportLine = (say, id, summary = false) =>
  `${summary ? "Post one summary" : "Report"} in thread ${id}: thread_say with id ${id} (a result with state done when finished), or, if you have no herdr-office thread_ tools, ${say} say ${id} result "TEXT" --state done (use - as the text for long reports).`;

// For a sub-coordinator (team: true), ahead of where it reports.
export const teamLine = (team) =>
  `You coordinate this part: hire helpers as needed within the budget (helper_hire puts them in your team thread ${team}, where they report to you), then post one summary for your coordinator.`;


function spaceOf(st, address) {
  let cur = address;
  for (let i = 0; i < 16 && cur; i += 1) {
    const t = st.full.find((x) => x.address === cur);
    const sp = st.label(t, "herdr.space");
    if (sp) return sp;
    cur = st.eff.get(cur)?.parent || null;
  }
  return null;
}

export function helperHire(caller, args) {
  const extra = Object.keys(args).filter((k) => !HIRE_ARGS.includes(k));
  if (extra.length) throw fail(`unknown argument ${extra.join(", ")}: helper_hire takes name, task and agent (a key such as kiro or claude), never a command`, "bad_input");
  const name = typeof args.name === "string" ? args.name.trim() : "";
  const task = typeof args.task === "string" ? args.task.trim() : "";
  if (!NAME.test(name)) throw fail("name must be 1 to 32 of a-z, 0-9, - and _ (a short handle, such as fix-login)", "bad_input");
  if (!task) throw fail("task is empty: say what the helper should do, which files, and what to leave alone", "bad_input");
  // A thread the caller names must exist; else the caller's report thread, else its team thread is made.
  if (args.thread !== undefined && (typeof args.thread !== "string" || !validId(args.thread) || !loadThread(args.thread))) {
    throw fail(`no thread ${args.thread}: pass the id of an existing thread, or leave thread out for your team thread`, "unknown_thread");
  }
  if (args.team !== undefined && typeof args.team !== "boolean") throw fail("team is true or false", "bad_input");
  const st = treeState(caller);
  local(st);
  // Depth is capped (subtree.js DEPTH_CAP): a helper deeper than that is over the budget whatever the limit.
  if (st.e && st.e.depth + 1 > DEPTH_CAP) {
    throw fail(`a helper here would be ${st.e.depth + 1} levels below your desk, and the office allows ${DEPTH_CAP}; do this part yourself, or ask your coordinator to split it higher up`, "depth_cap", { depth: st.e.depth + 1, cap: DEPTH_CAP });
  }
  if (!st.settings) throw fail(`${NOT_OPEN}. Hiring needs the office's agent list and settings: open the office, or use hc run`, "office_closed");
  hireCheck(st);
  const sibling = st.full.find((t) => t.name === name && st.eff.get(t.address)?.parent === st.me.address);
  if (sibling) throw fail(`you already have a live helper named ${name} (${sibling.address})`, "name_taken");
  const other = hcJson(["get", name, "--json"]);
  if (other && other.state === "live") throw fail(`the name ${name} is already used by a live terminal (${other.address})`, "name_taken");
  // Which agent: one the office can start, by its catalog key; else the caller's own CLI.
  const catalog = st.settings.catalog;
  const can = launchable(catalog);
  if (!can.length) throw fail("the office has no list of agents yet (open + Hire in the office once, so it can look them up)", "no_catalog");
  let agent;
  if (args.agent !== undefined) {
    agent = can.find((a) => a.key === args.agent);
    if (!agent) throw fail(`agent must be one the office can start: ${can.map((a) => a.key).join(", ")}`, "bad_agent", { agents: can.map((a) => a.key) });
  } else {
    agent = agentFor(catalog, [st.me.agent, ...((st.me.foreground && st.me.foreground.argv) || [])]);
    if (!agent) throw fail(`cannot tell which agent you are; pass agent, one of ${can.map((a) => a.key).join(", ")}`, "bad_agent", { agents: can.map((a) => a.key) });
  }
  // The caller's space, from its own label (a desk has one) or its nearest ancestor's (a helper has none).
  const spaceId = spaceOf(st, st.me.address);
  const space = spaceId ? { id: spaceId, machine: spaceMachine(spaceId) } : null;
  const home = appHomeHere();
  const plan = hirePlan(agent, { mcp: st.settings.mcpHires, appHome: home, space, startPaths: st.settings.startPaths });
  // hc run starts the program directly with the core's environment, and a core
  // started at login may have a short PATH without the user's own bin folders.
  // This server runs inside the caller, so its PATH is the agent's: resolve the
  // command here and hand hc an absolute path. (The floor's + Hire needs none:
  // tab.new runs the command through the person's login shell.)
  // A Claude hire is wrapped by claude-resume (sh WRAPPER claude ARGS): the agent's own
  // command is at plan.program, and that is the one made absolute.
  const at = plan.program || 0;
  const program = resolveCommand(plan.argv[at], process.env.PATH);
  if (!program) throw fail(`cannot find the command ${plan.argv[at]} on your PATH, so ${agent.key} cannot be started here; nothing was started`, "not_found", { command: plan.argv[at] });
  let argv = plan.argv.map((a, i) => (i === at ? program : a));
  // An absolute path does not help a shebang of "#!/usr/bin/env node": the core
  // still looks up node. Wrap only that case, and only for hc run. + Hire goes
  // through the login shell and is left alone.
  if (needsEnvNode(program) && !coreHasNode()) {
    const wrap = nodePath(home);
    if (!existsSync(wrap)) throw fail(`${agent.key} needs node, and the Herdr core's PATH has none (${NODE_LOOKED}). The office's node-path launcher is not at ${wrap}, so nothing was started`, "not_found", { command: plan.argv[at] });
    argv = withNodePath(argv, { home, program, hasNode: false });
  }
  const cwd = plan.folder || st.me.cwd || null;
  // --keep: like a desk the floor opens, the helper comes back after a core restart
  // (a Claude hire through claude-resume's OSC 7577 report, other agents through their own).
  const runArgs = ["run", "--bg", "--keep", "--name", name, "--parent", st.me.address, ...(cwd ? ["--cwd", cwd] : []), "--", ...argv];
  // A Kiro hire records its session (kiro-session.mjs) so it can be re-hired
  // after it is closed: the folder's lock is taken before it starts and let
  // go once its new session is labelled, so helpers hired together in one
  // folder never take each other's.
  const capture = agent.key === "kiro" ? beginCapture(cwd || process.cwd(), lockRoot(home)) : null;
  let made = null;
  let gone = null;
  try {
    const r = hcRun(runArgs, { timeout: 20000 });
    try {
      made = JSON.parse(r.stdout);
    } catch {
      made = null;
    }
    if (r.status !== 0 || !made || !made.address) throw fail(`hc run failed: ${String(r.stderr || r.stdout || "").trim().slice(0, 200)}`, "error");
    // --bg returns as soon as the terminal exists, before a missing node has
    // exited it. Watch briefly. A helper already gone is removed and refused:
    // no address, no budget, no team thread made for a process that never ran.
    gone = diedDuringSettle(made.address);
    if (capture && !gone) finishCapture(capture, made.address);
  } finally {
    releaseCapture(capture);
  }
  if (gone) {
    const text = earlyExitText(agent.key, gone);
    const known = args.thread || (validId(st.label(st.me, THREAD_LABEL)) && loadThread(st.label(st.me, THREAD_LABEL)) ? st.label(st.me, THREAD_LABEL) : null);
    dropTerminal(made.address);
    noteEarly(known, st.me.address, text);
    throw fail(text, "not_found", { command: plan.argv[at], exit_code: gone.exit_code ?? null });
  }
  // The desk it belongs to, as the office writes it, so office_me works for it at once.
  // Not herdr.space: Herdr opens a tab for a terminal labelled with a space, which
  // would make the helper a desk. Its space is found through its parent instead.
  hcRun(["label", made.address, `${LABEL.root}=${ownForm(made.address, st.e.root)}`], { timeout: 5000 });
  // Its thread, in this order: the one passed; the caller's own report thread
  // (office.thread: the one it reports in, or its team thread); else one team
  // thread made now, owned by the caller and set as its office.thread, so every
  // later hire (and the helpers' own hires) land in the same place.
  let thread = args.thread;
  let threadFrom = "given";
  if (!thread) {
    const own = st.label(st.me, THREAD_LABEL);
    if (own && validId(own) && loadThread(own)) {
      thread = own;
      threadFrom = "yours";
    } else {
      thread = createThread({ topic: teamTopic(callerNames(st.me, st.settings), task), from: st.me.address, to: [] }).id;
      hcRun(["label", st.me.address, `${THREAD_LABEL}=${thread}`], { timeout: 5000 });
      threadFrom = "made";
    }
  }
  setMeta(thread, (t) => {
    if (t && !t.members.includes(made.address)) t.members.push(made.address);
    if (t) rememberName(t, made.address, name, true);
    return t;
  });
  // team: true makes it a sub-coordinator: a team thread of its own, which it
  // owns and its helpers go to (office.thread), and this thread to post its one
  // summary in (office.report).
  let team = null;
  if (args.team === true) {
    team = createThread({ topic: teamTopic([name, made.address], task), from: made.address, to: [] }).id;
    hcRun(["label", made.address, `${THREAD_LABEL}=${team}`, `${REPORT_LABEL}=${thread}`], { timeout: 5000 });
  } else {
    hcRun(["label", made.address, `${THREAD_LABEL}=${thread}`], { timeout: 5000 });
  }
  // The task goes in once the helper is idle, as the hire brief does (brief.js briefTarget,
  // send.js deliver), and ends with where and how to report.
  const typed = team ? `${task}\n\n${teamLine(team)}\n${reportLine(sayPath(home), thread, true)}` : `${task}\n\n${reportLine(sayPath(home), thread)}`;
  const waiter = spawn(process.execPath, ["--no-warnings", WAITER, made.address], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, OFFICE_HIRE_TASK: typed, OFFICE_HIRE_THREAD: thread, OFFICE_HIRE_FROM: st.me.address, OFFICE_HIRE_NAME: name },
  });
  waiter.on("error", () => {});
  waiter.unref();
  // Trees get flat by accumulation: from WIDE_TEAM live direct helpers on (this
  // one counted), the result says so. Advisory: the hire has happened.
  const direct = directCount(st) + 1;
  // The direct helper idle longest, if any, is named in the note: reuse in one step.
  const idle = direct >= WIDE_TEAM ? freeHelpers(st.full, st.me.address, Date.now())[0] || null : null;
  return {
    address: made.address,
    name,
    agent: agent.key,
    folder: cwd,
    folder_from: plan.from || "your own folder",
    command: program,
    gets_server: plan.gets,
    thread,
    ...(team ? { team_thread: team } : {}),
    thread_made: threadFrom === "made",
    thread_from: threadFrom === "given" ? "the thread you passed" : threadFrom === "yours" ? "your report thread (office.thread)" : "a new team thread you own; later hires use it too",
    task: "typed in once the helper is idle (within 90 seconds), ending with how to report in its thread; if it is still starting by then, post the task in that thread",
    budget_left: Math.max(0, st.budget.left - 1),
    direct_helpers: direct,
    ...(direct >= WIDE_TEAM ? { note: wideNote(direct, { idle }) } : {}),
  };
}

export function helperList(caller) {
  const st = treeState(caller);
  local(st);
  if (st.unknown) throw fail(st.unknown, "refused");
  const flags = flagsOf(st);
  const now = Date.now();
  const helpers = subtreeOf(st).map(({ t, e, depth }) => {
    const reason = flags.get(t.address) || null;
    // A direct helper whose last job finished is free for a new one (src/subtree.js isFree).
    const free = depth === 1 && isFree(t, now);
    return {
      address: t.address,
      name: t.name || null,
      parent: st.nameOf(e.parent),
      depth,
      agent: t.agent || null,
      status: statusOf(t),
      for: ago(t.status_ms),
      ...(free ? { free: true, idle_for: ago(Number(t.status_ms)) } : {}),
      ...(reason ? { flag: kindOf(reason), reason } : {}),
    };
  });
  return { helpers, count: helpers.length, budget: st.budget ? { used: st.budget.used, limit: st.budget.limit, left: st.budget.left } : null, ...(st.settings ? {} : { office: NOT_OPEN }) };
}

export function helperDone(caller, args) {
  const address = typeof args.address === "string" ? args.address.trim() : "";
  if (!address) throw fail("address is empty", "bad_input");
  const st = treeState(caller);
  local(st);
  if (st.unknown) throw fail(st.unknown, "refused");
  if (address === st.me.address) throw fail("that is you; helper_done only ends your own helpers", "not_yours");
  const mine = subtreeOf(st);
  const hit = mine.find((x) => x.t.address === address || x.t.name === address);
  if (!hit) throw fail(`${address} is not one of your helpers (only terminals below you, at any depth, can be ended here)`, "not_yours");
  const target = hit.t.address;
  // Its own helpers end with it unless they were started with --outlive-parent.
  const below = [];
  const walk = (a) => {
    for (const x of mine) if (x.e.parent === a) { below.push(x.t.address); walk(x.t.address); }
  };
  walk(target);
  // Ended by the office: never listed for Re-hire (rehire.js), even if the remove below fails.
  for (const a of [target, ...below]) hcRun(["label", a, `${ENDED_LABEL}=1`], { timeout: 5000 });
  hcRun(["kill", target], { timeout: 15000 });
  const finished = (a) => (hcJson(["get", a, "--json"]) || {}).state !== "live";
  for (let i = 0; i < 20 && ![target, ...below].every(finished); i += 1) spawnSync("sleep", ["0.25"]);
  const removed = [];
  const stillLive = [];
  for (const a of [target, ...below]) {
    if (!finished(a)) {
      stillLive.push(a);
      continue;
    }
    const r = hcRun(["rm", a], { timeout: 10000 });
    if (r.status === 0) removed.push(a);
  }
  if (!removed.includes(target)) throw fail(`could not end ${target}: it is still running after hc kill`, "error");
  return {
    removed,
    ...(below.length ? { its_helpers: below.map((a) => ({ address: a, name: st.nameOf(a) })) } : {}),
    note: below.length
      ? stillLive.length
        ? `its helpers ended with it, except ${stillLive.join(", ")} (started to outlive its parent), which still runs`
        : "its own helpers ended with it and were removed too"
      : "it had no helpers of its own",
  };
}
