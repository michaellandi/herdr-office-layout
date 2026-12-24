// Fixtures for the floor tests. Every name is invented: agents Ada, Bo, Cass,
// Dev, Ede, Fen, Gus, lead, api, docs, scout; spaces harbor, lighthouse, web,
// api, builds; one machine, "studio"; homes /Users/you and /home/you.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const HOME = "/Users/you";
export const LINUX_HOME = "/home/you";
export const MIN = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

// Run fn with the process time zone set to `zone`, then put it back. The time
// zone is read by Date on every call, so this is safe inside one test; tests
// in one file run one after another.
export function withTZ(zone, fn) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

// A temp folder under os.tmpdir(), removed by the returned cleanup.
export async function tempDir(prefix = "floor-test-") {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

// ---- schedules ----

export const iso = (s) => Date.parse(s);

// A desk as stepSchedules sees it.
export const desk = (address, extra = {}) => ({
  address,
  created: 1000,
  name: "Ada",
  machine: null,
  status: "idle",
  shell: false,
  ...extra,
});

// A stored schedule, valid.
export const sched = (extra = {}) => ({
  id: "sc-test0001",
  on: true,
  target: { address: "t1", created: 1000, name: "Ada", machine: null },
  prompt: "Summarize what changed overnight.",
  spec: { kind: "every", n: 30 },
  anchor: 1_700_000_000_000,
  next: null,
  last: null,
  pending: null,
  ...extra,
});

export const doc = (list = [sched()], extra = {}) => ({ v: 1, paused: false, seen: null, list, ...extra });

// ---- graph ----

// A terminal as Herdr lists it.
export const term = (address, parent, created, extra = {}) => ({ address, parent, state: "live", status: "idle", created_ms: created, ...extra });
// A desk for buildForest.
export const deskNode = (address, space = "harbor", machine = null) => ({ address, space, spaceName: space, machine });

export function overlaps(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}
export function overlapping(nodes) {
  const bad = [];
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) if (overlaps(nodes[i], nodes[j])) bad.push([nodes[i].address, nodes[j].address]);
  }
  return bad;
}

// The names of the art a theme must be able to draw: five poses for each of
// seven people.
export const CAST_IDS = ["ada", "bo", "cass", "dev", "ede", "fen", "gus"];
export const POSES = ["sit", "type", "wave", "hand", "doze"];
