// Which Kiro session a terminal runs, recorded while it runs as the label
// office.session=kiro:sess_… (rehire.js says why). kiro-cli tells nobody but
// herdr-core (OSC 7577, which the core keeps to itself), so the office asks
// kiro-cli for the sessions of the terminal's folder and finds the new one.
//
// Several Kiro agents started in one folder within seconds (a lead hiring five
// helpers at once) would each see the others' new sessions. So every capture
// takes the folder's lock first: a hire lists the folder's sessions, starts
// its agent, waits for exactly one new session, labels the terminal, and only
// then lets the next hire in that folder start (beginCapture, finishCapture).
// The lock is a directory (mkdir is atomic), so the MCP servers of every
// agent and the floor's office-say share it. A capture that sees more than
// one new session (a Kiro started by hand in that folder meanwhile) labels
// nothing rather than guess.
//
// A Kiro the office did not start (by hand, or with hc run) is claimed later
// (claimSession), under the same lock, only when nothing else could be it:
// it is the one Kiro in that folder without a session, and exactly one
// session there is unclaimed and new enough, and its title is the one the
// terminal shows ("kiro: <title>"). Otherwise it is left without one, and its
// row says it can't be resumed.

import { spawnSync } from "node:child_process";
import { mkdirSync, rmdirSync, statSync, realpathSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { hcRun } from "./office-core.mjs";
import { SESSION_LABEL, parseSession, sessionValue, kiroResumeId, programArgv, fromKiro } from "../src/rehire.js";

export const LOCK_STALE_MS = 45000;
export const LOCK_TIMEOUT_MS = 90000;
export const CAPTURE_WAIT_MS = 20000;
const KIRO = () => process.env.OFFICE_KIRO_BIN || "kiro-cli";
const sleep = (ms) => spawnSync("sleep", [String(Math.max(0.01, ms / 1000))]);
const pollMs = () => Number(process.env.OFFICE_KIRO_POLL_MS || 400);

export const lockRoot = (home) => join(String(home || "/tmp"), "data", "office-kiro-locks");
const realDir = (cwd) => {
  try {
    return realpathSync(cwd);
  } catch {
    return String(cwd || "");
  }
};
export const lockDir = (root, cwd) => join(root, createHash("sha256").update(realDir(cwd)).digest("hex").slice(0, 24));

// Take the folder's lock: true once it is ours, false after the timeout. A
// lock older than LOCK_STALE_MS is left over from a capture that never
// finished, and is taken over.
export function takeLock(dir, timeout = LOCK_TIMEOUT_MS) {
  const end = Date.now() + timeout;
  try {
    mkdirSync(join(dir, ".."), { recursive: true });
  } catch {
    return false;
  }
  for (;;) {
    try {
      mkdirSync(dir);
      return true;
    } catch (e) {
      if (e.code !== "EEXIST") return false;
    }
    try {
      if (Date.now() - statSync(dir).mtimeMs > LOCK_STALE_MS) rmdirSync(dir);
    } catch {
      /* someone else took it over or let it go */
    }
    if (Date.now() >= end) return false;
    sleep(50 + Math.random() * 100);
  }
}
export function dropLock(dir) {
  try {
    rmdirSync(dir);
  } catch {
    /* already gone */
  }
}
// Let go of a capture's lock once: a second call must not remove the lock the
// next hire in that folder has taken meanwhile.
export function releaseCapture(state) {
  if (!state || state.released) return;
  state.released = true;
  dropLock(state.dir);
}

// The Kiro sessions kept for this folder: [{ id, title, updated }], or null
// when kiro-cli could not say. The list is run in the folder, so its first
// envelope with a folder is this one (cloud sessions have none).
export function kiroSessions(cwd) {
  const env = { ...process.env };
  // A session id this process inherited is not the folder's.
  delete env.KIRO_SESSION_ID;
  const r = spawnSync(KIRO(), ["chat", "--list-sessions", "-f", "json"], { cwd, env, encoding: "utf8", timeout: 20000 });
  if (r.status !== 0 || !r.stdout) return null;
  let d;
  try {
    d = JSON.parse(r.stdout);
  } catch {
    return null;
  }
  const env0 = (Array.isArray(d) ? d : []).find((e) => e && e.cwd);
  if (!env0) return [];
  return (env0.sessions || [])
    .filter((s) => s && typeof s.sessionId === "string" && /^sess_/.test(s.sessionId))
    .map((s) => ({ id: s.sessionId, title: String(s.title || ""), updated: Date.parse(s.updatedAt) || 0 }));
}

const label = (address, id) => hcRun(["label", address, `${SESSION_LABEL}=${sessionValue({ agent: "kiro", id })}`], { timeout: 8000 }).status === 0;

// Before starting a Kiro in `cwd`: the lock, and the sessions already there.
// Null when the lock could not be had (the hire goes on, unrecorded).
export function beginCapture(cwd, root) {
  if (!cwd) return null;
  const dir = lockDir(root, cwd);
  if (!takeLock(dir)) return null;
  const before = kiroSessions(cwd);
  if (!before) {
    dropLock(dir);
    return null;
  }
  return { dir, cwd, before: new Set(before.map((s) => s.id)) };
}

// After starting it as `address`: wait for its session, label it, let go of
// the lock. { id } | { ambiguous: [ids] } | { none: true }.
export function finishCapture(state, address, wait = CAPTURE_WAIT_MS) {
  if (!state) return { none: true };
  try {
    const end = Date.now() + wait;
    let fresh = [];
    for (;;) {
      const now = kiroSessions(state.cwd) || [];
      fresh = now.filter((s) => !state.before.has(s.id)).map((s) => s.id);
      if (fresh.length || Date.now() >= end) break;
      sleep(pollMs());
    }
    if (fresh.length !== 1) return fresh.length ? { ambiguous: fresh } : { none: true };
    return label(address, fresh[0]) ? { id: fresh[0] } : { none: true };
  } finally {
    releaseCapture(state);
  }
}

const hcJson = (args) => {
  const r = hcRun(args, { timeout: 10000 });
  try {
    return JSON.parse(r.stdout);
  } catch {
    return null;
  }
};
const isKiroArgv = (argv) => ["kiro-cli", "kiro"].includes(String(programArgv(argv)[0] || "").split("/").pop());
const titleOf = (t) => {
  const m = String(t?.title || "").match(/^kiro:\s*(.*)$/);
  return m ? m[1].trim() : null;
};

// The pure part of a claim, per terminal and by time: the folder's sessions
// first written after this terminal's Kiro started and before the next Kiro in
// that folder started (any other terminal's), not held by anyone. One is
// this terminal's; otherwise its title decides, among all free sessions
// written since it started, when no Kiro started since shows the same title;
// else none.
//   target: { start, title }  starts: the other Kiro starts in the folder
//   others: [{ start, title }] of the other Kiro terminals there
//   sessions: the folder's sessions; claimed: Set of ids terminals already hold
export function pickClaim({ target, starts = [], others = [], sessions = [], claimed = new Set() }) {
  const from = (target.start || 0) - 1000;
  const later = (starts || []).filter((t) => Number.isFinite(t) && t > (target.start || 0));
  const until = later.length ? Math.min(...later) : Infinity;
  const free = sessions.filter((s) => !claimed.has(s.id) && s.updated >= from);
  const open = free.filter((s) => s.updated < until);
  if (open.length === 1) return open[0].id;
  // Several, or none yet (the next Kiro started within seconds, before this
  // one wrote its session): its title, among every free session written since
  // it started, when no other Kiro started since shows the same title.
  const title = target.title;
  if (title == null) return null;
  if (others.some((o) => o.title === title && o.start >= from)) return null;
  const hits = free.filter((s) => s.title === title);
  return hits.length === 1 ? hits[0].id : null;
}

// The session each live terminal's Kiro reported to herdr-core (OSC 7577: its
// resume command, which names its session), read from the core's own record
// of this machine's terminals: address -> session id. Exact, so it is asked
// first; the core keeps it only while the program runs, and the file is the
// core's, so anything unexpected in it gives an empty map and the time
// window decides instead. Nothing else is read from it (not the token).
export function coreRecords(env = process.env) {
  const out = new Map();
  try {
    const state = env.XDG_STATE_HOME || join(env.HOME || homedir(), ".local", "state");
    const file = env.OFFICE_CORE_RECORDS || join(state, "herdr-core", env.HC_SESSION || "default", "terminals.json");
    const d = JSON.parse(readFileSync(file, "utf8"));
    for (const t of Object.values((d && d.terminals) || {})) {
      if (!t || t.state !== "live" || typeof t.address !== "string") continue;
      for (const w of Object.values((t.resume && t.resume.words) || {})) {
        const id = kiroResumeId(fromKiro(w && w.record && w.record.argv));
        if (id) out.set(t.address, id);
      }
    }
  } catch {
    /* no core record here: the time window decides */
  }
  return out;
}

// Claim a session for a live Kiro terminal the office did not start. { id } | { none }.
// What Kiro a terminal runs now, or null: its own program (a tab Herdr started
// with kiro-cli), else its foreground (kiro-cli typed into a shell). Its argv,
// folder and pid, and when that process started (ps), which is what tells a
// hand-started Kiro's session from the folder's older ones.
export function kiroOf(t) {
  if (!t || t.state !== "live") return null;
  const own = fromKiro(programArgv(t.argv));
  const fg = t.foreground && Array.isArray(t.foreground.argv) ? fromKiro(programArgv(t.foreground.argv)) : [];
  if (isKiroArgv(own)) return { argv: own, cwd: t.cwd, pid: Number.isInteger(t.pid) ? t.pid : (t.foreground && t.foreground.pid) || null, byHand: false };
  if (isKiroArgv(fg)) return { argv: fg, cwd: (t.foreground && t.foreground.cwd) || t.cwd, pid: t.foreground.pid || null, byHand: true };
  return null;
}

// When a process started, in ms, from ps (null when it can't say).
export function startedMs(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  // The checks give made-up processes their start times.
  if (process.env.OFFICE_PROC_STARTS) {
    const known = JSON.parse(process.env.OFFICE_PROC_STARTS)[pid];
    if (Number.isFinite(known)) return known;
  }
  const r = spawnSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", timeout: 5000, env: { ...process.env, LC_ALL: "C" } });
  const ms = r.status === 0 ? Date.parse(String(r.stdout || "").trim()) : NaN;
  return Number.isFinite(ms) ? ms : null;
}

// Claim a session for a live Kiro terminal the office did not start. { id, argv } | { none }.
// The core's record first (exact); else, under the folder's lock, the time
// window (pickClaim). A session another live terminal holds is never taken.
export function claimSession(address, root) {
  const me = hcJson(["get", address, "--json"]);
  const mine = kiroOf(me);
  if (!mine || !mine.cwd) return { none: true, why: "not a live Kiro" };
  const have = parseSession(me.labels?.[SESSION_LABEL]) || (kiroResumeId(mine.argv) ? { id: kiroResumeId(mine.argv) } : null);
  if (have) return { id: have.id, already: true, argv: mine.argv };
  const core = coreRecords();
  const reported = core.get(address);
  const heldBy = (id) => [...core.entries()].some(([a, x]) => x === id && a !== address);
  if (reported && !heldBy(reported)) return label(address, reported) ? { id: reported, argv: mine.argv, from: "core" } : { none: true, why: "label failed", argv: mine.argv };
  const dir = lockDir(root, mine.cwd);
  if (!takeLock(dir, 20000)) return { none: true, why: "busy", argv: mine.argv };
  try {
    const sessions = kiroSessions(mine.cwd);
    if (!sessions) return { none: true, why: "kiro-cli could not list sessions", argv: mine.argv };
    const list = hcJson(["ls", "--all", "--json"]);
    const here = realDir(mine.cwd);
    const claimed = new Set([...core.entries()].filter(([a]) => a !== address).map(([, id]) => id));
    const starts = [];
    const others = [];
    for (const t of (list && list.terminals) || []) {
      if (!t || t.address === address || String(t.address).includes("/")) continue;
      const full = hcJson(["get", t.address, "--json"]);
      const s = parseSession(full && full.labels && full.labels[SESSION_LABEL]);
      if (s && s.agent === "kiro") claimed.add(s.id);
      const k = kiroOf(full);
      if (!k) continue;
      const rid = kiroResumeId(k.argv);
      if (rid) claimed.add(rid);
      if (realDir(k.cwd) !== here) continue;
      const start = startedMs(k.pid);
      if (start != null) {
        starts.push(start);
        if (!s && !rid) others.push({ start, title: titleOf(full) });
      }
    }
    // Its own start: the Kiro process's, not the terminal's (a shell open for
    // days); the terminal's when ps can't say.
    const start = startedMs(mine.pid) ?? (Number(me.created_ms) || 0);
    const id = pickClaim({ target: { start, title: titleOf(me) }, starts, others, sessions, claimed });
    if (!id) return { none: true, why: "ambiguous", argv: mine.argv };
    return label(address, id) ? { id, argv: mine.argv } : { none: true, why: "label failed", argv: mine.argv };
  } finally {
    dropLock(dir);
  }
}
