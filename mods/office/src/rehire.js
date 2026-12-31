// Re-hire closed agents. An agent whose tab was closed, that quit, or that
// Herdr stopped can come back in its own conversation: Team ▾ › Re-hire opens
// Hire on its Closed tab, one row per closed desk (its helpers with it).
//
// herdr-core keeps a finished terminal (argv, cwd, labels, parent, why it
// ended) until `hc rm`, but not the command that resumes its program: the
// OSC 7577 report is dropped the moment the program ends, and the API never
// shows it. So the office records the session while the agent runs, as the
// label office.session ("kiro:sess_…", "claude:UUID"): kiro-session.mjs for
// Kiro, claude-resume for Claude. The floor keeps what it last saw of every
// agent (deskRecord, helperRecord) and, when one is gone and `hc get` says it
// finished without being removed, adds an entry to the closed list
// (closedEntry), kept in the floor's local storage, per machine.
//
// Left out: agents the office ended itself (End helper, helper_done,
// enforcement and the card's Exit label the terminal office.ended first, and
// remove it), plain shells and commands, and anything removed with hc rm.
// Pure: the caller passes the lists, the store and the time.

import { LABEL } from "./permissions.js";

export const SESSION_LABEL = "office.session";
export const ENDED_LABEL = "office.ended";
export const CLOSED_STORE = "office.closed.v1";
// Shared: how many are closed, per space, for Team ▾ (the list itself stays in storage).
export const CLOSED_DOC = "office.closedCount";
// Shared: what the Closed tab asked the floor to do (rehire, fresh, forget).
export const REHIRE_DOC = "office.rehire";
export const KEEP_DAYS = 30;
export const KEEP_MAX = 200;
export const DAY_MS = 86400000;
// A terminal gone from the live list is looked up this long after: the
// office's own ends label it and remove it within a few seconds.
export const GONE_WAIT_MS = 8000;
// Kiro holds a closed session's lock for a moment ("up to a minute"): a
// re-hire this soon after the close waits, and one that still meets the lock
// is tried again until LOCK_GIVE_UP_MS after the close.
export const LOCK_WAIT_MS = 12000;
export const LOCK_GIVE_UP_MS = 90000;
// Helpers closed within this of their lead are part of its entry.
export const WITH_LEAD_MS = 15000;

const base = (w) => String(w || "").split("/").pop();
const str = (v, n = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n);
const KIRO_ID = /^sess_[A-Za-z0-9-]{8,80}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// "kiro:sess_…" or "claude:UUID" -> { agent, id }; anything else null.
export function parseSession(value) {
  const v = String(value || "");
  const i = v.indexOf(":");
  if (i <= 0) return null;
  const agent = v.slice(0, i);
  const id = v.slice(i + 1);
  if (agent === "kiro" && KIRO_ID.test(id)) return { agent, id };
  if (agent === "claude" && UUID.test(id)) return { agent, id };
  return null;
}
export const sessionValue = (s) => (s && s.agent && s.id ? `${s.agent}:${s.id}` : "");

// The program a terminal runs. Herdr starts a tab's program through the login
// shell, `zsh -lic '"$@"; exec "$0" -li' /bin/zsh kiro-cli chat …`, so the
// program is what follows the shell's own name; anything else is as given.
const SHELLS = new Set(["zsh", "bash", "sh", "fish", "dash", "ksh"]);
export function programArgv(argv) {
  const a = Array.isArray(argv) ? argv.map(String) : [];
  if (a.length >= 5 && SHELLS.has(base(a[0])) && /^-\w*c\w*$/.test(a[1]) && a[2].includes('"$@"')) return a.slice(4);
  return a;
}

// A Kiro started through a wrapper (a sandbox launcher such as `sandbox-run
// --client kiro-cli chat …`, or a shell function doing that): the argv from kiro-cli on,
// which is what resumes it; anything else as given.
const KIRO_WORDS = new Set(["kiro-cli", "kiro"]);
export function fromKiro(argv) {
  const a = Array.isArray(argv) ? argv.map(String) : [];
  const i = a.findIndex((w) => KIRO_WORDS.has(base(w)));
  return i > 0 ? a.slice(i) : a;
}

const isKiro = (argv) => ["kiro-cli", "kiro"].includes(base(argv[0]));
const isClaudeResume = (argv) => argv[0] === "sh" && base(argv[1]) === "claude-resume";
const isClaude = (argv) => base(argv[0]) === "claude";

// A Kiro argv's --resume-id, else null.
export function kiroResumeId(argv) {
  const a = programArgv(argv);
  if (!isKiro(a)) return null;
  for (let i = 1; i < a.length; i += 1) {
    if (a[i] === "--resume-id" && KIRO_ID.test(a[i + 1] || "")) return a[i + 1];
    if (a[i].startsWith("--resume-id=") && KIRO_ID.test(a[i].slice(12))) return a[i].slice(12);
  }
  return null;
}

// What this terminal's session is: its label, else a Kiro started with --resume-id.
export function sessionOf(term) {
  const labelled = parseSession(term?.labels?.[SESSION_LABEL]);
  if (labelled) return labelled;
  const id = kiroResumeId(term?.argv);
  return id ? { agent: "kiro", id } : null;
}

// Which agent an argv runs, as far as re-hiring goes.
export function agentKind(argv, key = "") {
  const a = programArgv(argv);
  if (isKiro(a) || key === "kiro") return "kiro";
  if (isClaudeResume(a) || isClaude(a) || key === "claude") return "claude";
  return key || base(a[0]) || "";
}

const KIRO_SESSION_FLAGS = new Set(["-r", "--resume", "--resume-picker"]);

// The argv that brings a closed agent back in its conversation, or null.
// Kiro: its own command and flags (--trust-workspace included: the resume
// command Kiro reports drops it, and a resume without it stops at "Trust this
// workspace?"), without session flags, then --resume-id. Claude: through
// claude-resume with --id; a Claude started by hand is never resumed.
export function resumeArgv(argv, session) {
  const a = programArgv(argv);
  if (!session || !a.length) return null;
  if (session.agent === "kiro" && isKiro(a)) {
    const out = [a[0]];
    let i = 1;
    if (a[1] === "chat") { out.push("chat"); i = 2; }
    else if (a.length > 1 && !a[1].startsWith("-")) return null;
    else out.push("chat");
    for (; i < a.length; i += 1) {
      if (a[i] === "--resume-id") { i += 1; continue; }
      if (a[i].startsWith("--resume-id=") || KIRO_SESSION_FLAGS.has(a[i])) continue;
      out.push(a[i]);
    }
    return [...out, "--resume-id", session.id];
  }
  if (session.agent === "claude" && isClaudeResume(a)) {
    let rest = a.slice(2);
    if (rest[0] === "--id") rest = rest.slice(2);
    if (!rest.length) return null;
    return [a[0], a[1], "--id", session.id, ...rest];
  }
  return null;
}

// Why an agent with no resume command can't come back as it was.
export function noResumeWhy(entry) {
  const kind = entry?.agent || "";
  const argv = programArgv(entry?.argv);
  if (kind === "claude" && !isClaudeResume(argv)) return "Claude was started by hand, so no session id was recorded.";
  if (kind === "kiro") return entry?.ambiguous ? "Its Kiro session couldn't be told apart from another one started in the same folder." : "No Kiro session was recorded for it.";
  return `${entry?.agentName || kind || "This agent"} doesn't say how to resume it.`;
}

// The office labels a re-hired agent takes over (its switches, limit, labels,
// threads). Not the ones about the old terminal: its root, session, brief.
const SKIP = new Set([SESSION_LABEL, ENDED_LABEL, LABEL.root, "office.briefed", "office.mcp", LABEL.allowed]);
export function officeLabels(labels) {
  const out = {};
  for (const [k, v] of Object.entries(labels || {})) {
    if (!k.startsWith("office.") || SKIP.has(k)) continue;
    const s = str(v, 400);
    if (s) out[k] = s;
  }
  return out;
}

// What the floor remembers of a live desk: enough to bring it back where it was.
// The agent's own argv for a terminal: its program, or, when that is a shell
// (an agent typed in at a prompt), what runs in the foreground, or `known`
// (what the office saw before).
export function agentArgv(term, known = null) {
  const own = fromKiro(programArgv(term?.argv));
  if (own.length && !SHELLS.has(base(own[0]))) return own;
  const fg = fromKiro(programArgv(term?.foreground?.argv));
  if (fg.length && !SHELLS.has(base(fg[0]))) return fg;
  return Array.isArray(known) && known.length ? known.map(String) : own;
}

export function deskRecord(person, term, castIndex = null, known = null) {
  const argv = agentArgv(term, known);
  return {
    address: person.address,
    machine: person.machine || null,
    name: str(person.name, 40),
    castName: str(person.castName, 40),
    cast: Number.isInteger(castIndex) ? castIndex : null,
    agent: agentKind(argv, person.programKey || ""),
    agentName: str(person.programName || person.programKey || "", 40),
    argv,
    cwd: str(term?.cwd || person.cwd || "", 1000),
    space: person.space || null,
    spaceName: str(person.spaceName, 60),
    tab: person.tab || null,
    tabName: str(person.tabName, 60),
    labels: officeLabels(term?.labels),
    session: sessionOf(term),
    parent: null,
    created: Number(term?.created_ms) || null,
  };
}

// And of a live helper (a terminal another one started; it has no tab).
export function helperRecord(term, { machine = null, agentKey = "", agentName = "", known = null } = {}) {
  const argv = agentArgv(term, known);
  return {
    address: term.address,
    machine: machine || null,
    name: str(term.name || term.address, 40),
    agent: agentKind(argv, agentKey),
    agentName: str(agentName || agentKey, 40),
    argv,
    cwd: str(term.cwd || "", 1000),
    labels: officeLabels(term.labels),
    session: sessionOf(term),
    parent: term.parent || null,
    created: Number(term.created_ms) || null,
  };
}

// Why it ended, in a few words, from the finished record (hc get) and what
// the floor saw: its pane went away at the same time (the tab was closed).
export function closeWhy(fin, { paneGone = false, withLead = false } = {}) {
  const reason = fin?.reason || "";
  const code = fin?.exit_code;
  if (withLead) return { code: "lead", text: "closed with its lead" };
  if (reason === "killed") return paneGone ? { code: "tab", text: "its tab was closed" } : { code: "killed", text: "it was ended outside the office" };
  if (reason === "exited") return code === 0 || code == null ? { code: "quit", text: "quit" } : { code: "exit", text: `exited (code ${code})` };
  if (["server_stop", "host_shutdown", "stopped_by_restart"].includes(reason)) return { code: "stopped", text: "Herdr stopped" };
  if (["holder_lost", "signaled"].includes(reason)) return { code: "lost", text: "lost" };
  return { code: reason || "gone", text: reason ? reason.replace(/_/g, " ") : "closed" };
}

// An agent that quit while its terminal lives on as a shell (kiro-cli typed at
// a prompt, then /quit): an entry at `now`, which can be resumed in that same
// shell (rowState `here`) or in a new tab.
export function quitEntry(rec, now) {
  return { ...closedEntry(rec, { finished_ms: now, pid: null }, { code: "quit", text: "it quit; its shell is still open" }), liveShell: true };
}

// The line typed into that shell to resume it.
const shWord = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(String(w)) ? String(w) : `'${String(w).replace(/'/g, "'\\''")}'`);
export const resumeLine = (argv) => (Array.isArray(argv) && argv.length ? argv.map(shWord).join(" ") : "");

// The finished terminal decides: one still live is not closed, one the office
// ended (office.ended) or that was removed (null) is not kept.
export function keepClosed(fin) {
  if (!fin || fin.state !== "finished") return false;
  return !(fin.labels && fin.labels[ENDED_LABEL]);
}

export const entryId = (machine, address, finished) => `${machine || ""}|${address}|${finished || 0}`;

// One closed desk (or a helper whose lead is still live), with its helpers.
export function closedEntry(rec, fin, why) {
  return {
    ...rec,
    id: entryId(rec.machine, rec.address, fin?.finished_ms),
    finished: Number(fin?.finished_ms) || Date.now(),
    pid: Number.isInteger(fin?.pid) ? fin.pid : null,
    reason: why.code,
    why: why.text,
    helpers: [],
  };
}

const clean = (e) => e && typeof e === "object" && typeof e.id === "string" && typeof e.address === "string" && Number.isFinite(e.finished);

// The stored value as { since, machines: { "": [...], studio: [...] } }, junk
// dropped. `since` is when this office first kept the list: nothing closed
// before it is known.
export function cleanStore(value) {
  const machines = {};
  const m = value && typeof value === "object" && value.machines && typeof value.machines === "object" ? value.machines : {};
  for (const [name, list] of Object.entries(m)) {
    if (!Array.isArray(list)) continue;
    const kept = list.filter(clean);
    if (kept.length) machines[name] = kept;
  }
  const since = Number.isFinite(value?.since) ? value.since : null;
  return since === null ? { machines } : { since, machines };
}

const keyOf = (machine) => machine || "";

// At most KEEP_MAX per machine, none older than KEEP_DAYS.
export function pruneStore(store, now) {
  const s = cleanStore(store);
  const out = {};
  for (const [name, list] of Object.entries(s.machines)) {
    const kept = list.filter((e) => now - e.finished <= KEEP_DAYS * DAY_MS).sort((a, b) => b.finished - a.finished).slice(0, KEEP_MAX);
    if (kept.length) out[name] = kept;
  }
  return s.since === undefined ? { machines: out } : { since: s.since, machines: out };
}

// A store that knows when it began: the given one, or one starting `now`.
export function withSince(store, now) {
  const s = cleanStore(store);
  return Number.isFinite(s.since) ? s : { ...s, since: now };
}

export function addEntry(store, entry, now) {
  const s = cleanStore(store);
  const k = keyOf(entry.machine);
  const list = (s.machines[k] || []).filter((e) => e.id !== entry.id);
  s.machines[k] = [entry, ...list];
  return pruneStore(s, now);
}

// A helper that closed with (or just after) its lead goes into the lead's entry.
export function attachHelper(store, helper, fin) {
  const s = cleanStore(store);
  const list = s.machines[keyOf(helper.machine)] || [];
  const finished = Number(fin?.finished_ms) || 0;
  const lead = list.find((e) => e.address === helper.parent && Math.abs(e.finished - finished) <= WITH_LEAD_MS);
  if (!lead) return null;
  const rest = (lead.helpers || []).filter((h) => h.address !== helper.address);
  lead.helpers = [...rest, { ...helper, finished: finished || lead.finished }];
  return s;
}

export function findEntry(store, id) {
  for (const list of Object.values(cleanStore(store).machines)) {
    const e = list.find((x) => x.id === id);
    if (e) return e;
  }
  return null;
}

export function forgetEntry(store, id) {
  const s = cleanStore(store);
  for (const k of Object.keys(s.machines)) {
    s.machines[k] = s.machines[k].filter((e) => e.id !== id);
    if (!s.machines[k].length) delete s.machines[k];
  }
  return s;
}

export function updateEntry(store, id, patch) {
  const s = cleanStore(store);
  for (const list of Object.values(s.machines)) {
    const i = list.findIndex((e) => e.id === id);
    if (i >= 0) list[i] = { ...list[i], ...patch };
  }
  return s;
}

// The rows: this space first (or every space), newest first. Each machine's
// entries are kept apart and shown together.
export function entriesFor(store, { space = null, all = false } = {}) {
  const list = Object.values(cleanStore(store).machines).flat().sort((a, b) => b.finished - a.finished);
  if (all) {
    const here = list.filter((e) => e.space === space);
    return [...here, ...list.filter((e) => e.space !== space)];
  }
  return list.filter((e) => e.space === space);
}

// For Team ▾: how many in all and in each space.
export function closedCounts(store) {
  const bySpace = {};
  let total = 0;
  for (const e of Object.values(cleanStore(store).machines).flat()) {
    total += 1;
    if (e.space) bySpace[e.space] = (bySpace[e.space] || 0) + 1;
  }
  return { total, bySpace };
}

// The Team ▾ row: "3 closed", the other spaces' count when this one has none,
// or "none closed" (the row always shows, so Re-hire can be found).
export function teamCountText(counts, space) {
  const here = (counts?.bySpace || {})[space] || 0;
  const total = counts?.total || 0;
  if (here) return `${here} closed`;
  return total ? `${total} in other spaces` : "none closed";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// When the list began, for the empty Closed tab: "today at 18:42", "Dec 30 at 18:42".
export function sinceText(ms, now) {
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const n = new Date(now);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const day = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return day ? `today at ${hm}` : `${MONTHS[d.getMonth()]} ${d.getDate()} at ${hm}`;
}

// What the empty Closed tab says lands there, and since when.
export function emptyClosedText(since, now) {
  const when = sinceText(since, now);
  return `Nothing closed yet. An agent lands here when its tab is closed, when it quits or crashes, or when Herdr stops it, and stays 30 days. Helpers the office ended itself are not kept.${when ? ` The list starts from when this version began running (${when}).` : ""}`;
}

// The sessions live right now, from the live terminals: session value -> address.
export function liveSessions(terms) {
  const out = new Map();
  for (const t of terms || []) {
    if (!t || (t.state && t.state !== "live")) continue;
    const s = sessionOf(t);
    if (s) out.set(sessionValue(s), t.address);
  }
  return out;
}

// What a row offers. ctx: { now, live (liveSessions), offline: Set of
// machines, folders: Map of `${machine}\n${cwd}` -> "dir" | "missing" | ... ,
// busy: Set of entry ids being re-hired }.
//   rehire  - Re-hire (with helpers / alone); folder set when it moves folder
//   goto    - its session is open in another terminal
//   fresh   - can't resume; Hire fresh in the same folder
//   offline - its machine can't be reached
//   busy    - being re-hired now
export function rowState(entry, ctx = {}) {
  const now = ctx.now ?? Date.now();
  if (ctx.busy && ctx.busy.has(entry.id)) return { action: "busy", why: "Re-hiring…" };
  if (entry.machine && ctx.offline && ctx.offline.has(entry.machine)) return { action: "offline", why: `${entry.machine} can't be reached. Re-hire when it is back.` };
  const argv = resumeArgv(entry.argv, entry.session);
  if (entry.failed === "not_found") return { action: "fresh", why: "Kiro could not find this session (deleted, or another profile)." };
  if (!argv) return { action: "fresh", why: `Can't resume: ${noResumeWhy(entry)}` };
  const open = ctx.live ? ctx.live.get(sessionValue(entry.session)) : null;
  if (open) return { action: "goto", why: `Its session is open again in ${open}.`, address: open };
  const folder = ctx.folders ? ctx.folders.get(`${entry.machine || ""}\n${entry.cwd}`) : null;
  if (folder === "missing" || folder === "file") {
    if (entry.agent === "kiro") return { action: "rehire", why: `Its folder ${entry.cwd} is gone. Kiro can continue the conversation in another folder.`, moved: true };
    return { action: "fresh", why: `Its folder ${entry.cwd} is gone, and Claude finds its sessions by folder.`, gone: true };
  }
  const closing = entry.agent === "kiro" && now - entry.finished < LOCK_WAIT_MS;
  // Its shell is still there and idle: it can come back right there.
  const here = !!entry.liveShell && !!ctx.shells && ctx.shells.has(entry.address);
  return { action: "rehire", why: closing ? "Still closing: Kiro holds the session for a moment. Re-hire waits for it." : null, wait: closing, here };
}

// The helpers a lead's entry can bring back with it (the rest need hiring fresh).
export function resumableHelpers(entry) {
  return (entry?.helpers || []).filter((h) => resumeArgv(h.argv, h.session));
}

// When it closed, for a row: "40 s ago", "4 min ago", "2 h ago", "yesterday", "12 days ago".
export function agoText(ms, now) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

// What the screen of a just-started Kiro says went wrong, if anything.
export function kiroStartTrouble(text) {
  const t = String(text || "");
  if (/lock is held by a running process/i.test(t)) return "locked";
  if (/Failed to find session/i.test(t)) return "not_found";
  return null;
}

// The pairs a re-hire maps (old address -> new) and how a thread note says it.
export function rejoinNote(pairs, why) {
  const parts = pairs.map((p) => `${p.name || p.old} (was ${p.old}, now ${p.address})`);
  const lead = why ? ` after ${why}` : "";
  return `Re-hired${lead}: ${parts.join(", ")}.`;
}
