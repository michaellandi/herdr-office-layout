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
import { mkdirSync, rmdirSync, statSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { hcRun } from "./office-core.mjs";
import { SESSION_LABEL, parseSession, sessionValue, kiroResumeId, programArgv } from "../src/rehire.js";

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

// The pure part of a claim: which session, if any, can only be this terminal's.
//   target: { address, created, title }  others: the folder's other Kiro
//   terminals without a session ({ address, title })
//   sessions: the folder's sessions; claimed: Set of ids terminals already have
export function pickClaim({ target, others = [], sessions = [], claimed = new Set() }) {
  const open = sessions.filter((s) => !claimed.has(s.id) && s.updated >= (target.created || 0) - 2000);
  const title = target.title;
  const sameTitle = (s) => title != null && s.title === title;
  if (!others.length && open.length === 1 && (title == null || sameTitle(open[0]))) return open[0].id;
  if (title == null || others.some((o) => o.title === title)) return null;
  const hits = open.filter(sameTitle);
  return hits.length === 1 ? hits[0].id : null;
}

// Claim a session for a live Kiro terminal the office did not start. { id } | { none }.
export function claimSession(address, root) {
  const me = hcJson(["get", address, "--json"]);
  if (!me || me.state !== "live" || !isKiroArgv(me.argv) || !me.cwd) return { none: true, why: "not a live Kiro" };
  const have = parseSession(me.labels?.[SESSION_LABEL]) || (kiroResumeId(me.argv) ? { id: kiroResumeId(me.argv) } : null);
  if (have) return { id: have.id, already: true };
  const dir = lockDir(root, me.cwd);
  if (!takeLock(dir, 20000)) return { none: true, why: "busy" };
  try {
    const sessions = kiroSessions(me.cwd);
    if (!sessions) return { none: true, why: "kiro-cli could not list sessions" };
    const list = hcJson(["ls", "--all", "--json"]);
    const here = realDir(me.cwd);
    const claimed = new Set();
    const others = [];
    for (const t of (list && list.terminals) || []) {
      if (!t || t.address === address || String(t.address).includes("/")) continue;
      if (t.cwd && realDir(t.cwd) !== here) continue;
      if (t.agent && !["kiro-cli", "kiro"].includes(String(t.agent))) continue;
      const full = hcJson(["get", t.address, "--json"]);
      if (!full || !isKiroArgv(full.argv)) continue;
      const s = parseSession(full.labels?.[SESSION_LABEL]);
      const rid = kiroResumeId(full.argv);
      if (s) claimed.add(s.id);
      else if (rid) claimed.add(rid);
      else if (full.state === "live") others.push({ address: t.address, title: titleOf(full) });
    }
    const id = pickClaim({ target: { address, created: Number(me.created_ms) || 0, title: titleOf(me) }, others, sessions, claimed });
    if (!id) return { none: true, why: "ambiguous" };
    return label(address, id) ? { id } : { none: true, why: "label failed" };
  } finally {
    dropLock(dir);
  }
}
