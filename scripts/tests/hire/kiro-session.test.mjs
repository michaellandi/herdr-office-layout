// kiro-session.mjs: which Kiro session each terminal runs, against fake-hc and a
// stand-in kiro-cli that lists the sessions fake-hc's Kiro terminals made
// (FAKE_KIRO_SESSIONS: one line each, with the terminal that truly made it).
// The hard case: five Kiro agents started in one folder at the same moment, by
// five processes, must each get their own session, never a neighbour's.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync, utimesSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { scratch, script, FAKE_HC, OFFICE } from "./fixtures.mjs";

const top = scratch("hol-kiro-top-");
const wrapper = `${top.dir}/hc`;
script(wrapper, `exec "${process.execPath}" "${FAKE_HC}" "$@"`);
process.env.HC_BIN = wrapper;
const K = await import("../../../mods/office/mcp/kiro-session.mjs");
after(() => top.cleanup());

const KIRO = `${top.dir}/kiro-cli`;
// Lists FAKE_KIRO_SESSIONS for the folder it runs in (as kiro-cli: one envelope
// for the folder, one for cloud sessions); exits 1 with FAKE_KIRO_FAIL.
writeFileSync(`${top.dir}/kiro-list.cjs`, `
const fs = require("fs");
if (process.env.FAKE_KIRO_FAIL) process.exit(1);
if (process.env.FAKE_KIRO_GARBAGE) { console.log("not json"); process.exit(0); }
const here = fs.realpathSync(process.cwd());
const file = process.env.FAKE_KIRO_SESSIONS;
const lines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
const mine = lines.filter((s) => { try { return fs.realpathSync(s.cwd) === here; } catch { return false; } });
const cloud = [{ sessionId: "c43ed1cf-f9f3-4f75-abab-89327df0a453", title: "cloud one" }];
console.log(JSON.stringify(process.env.FAKE_KIRO_NOFOLDER ? [{ cwd: "", sessions: cloud }] : [{ cwd: here, sessions: mine, complete: true }, { cwd: "", sessions: cloud }]));
`);
script(KIRO, `exec "${process.execPath}" "${top.dir}/kiro-list.cjs" "$@"`);
process.env.OFFICE_KIRO_BIN = KIRO;
process.env.OFFICE_KIRO_POLL_MS = "100";

function world(terminals = {}) {
  const box = scratch("hol-kiro-");
  const folder = `${box.dir}/lantern`;
  mkdirSync(folder);
  writeFileSync(`${box.dir}/docs.json`, "{}");
  Object.assign(process.env, { FAKE_HC_DIR: box.dir, FAKE_HC_TERMINALS: JSON.stringify(terminals), FAKE_KIRO_SESSIONS: `${box.dir}/sessions.jsonl`, FAKE_KIRO_DELAY_MS: "300" });
  process.env.OFFICE_CORE_RECORDS = `${box.dir}/no-core-records.json`;
  delete process.env.OFFICE_PROC_STARTS;
  delete process.env.FAKE_KIRO_FAIL;
  delete process.env.FAKE_KIRO_GARBAGE;
  delete process.env.FAKE_KIRO_NOFOLDER;
  const sessions = () => (existsSync(`${box.dir}/sessions.jsonl`) ? readFileSync(`${box.dir}/sessions.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  const labels = () => (existsSync(`${box.dir}/labels.json`) ? JSON.parse(readFileSync(`${box.dir}/labels.json`, "utf8")) : {});
  return { box, folder, root: `${box.dir}/home/data/office-kiro-locks`, sessions, labels, done: () => box.cleanup() };
}

const addSession = (w, s) => writeFileSync(w.box.dir + "/sessions.jsonl", (existsSync(w.box.dir + "/sessions.jsonl") ? readFileSync(w.box.dir + "/sessions.jsonl", "utf8") : "") + JSON.stringify(s) + "\n");

test("kiroSessions lists the folder's sessions, not cloud ones; null when kiro-cli can't say", () => {
  const w = world();
  addSession(w, { sessionId: "sess_aaaaaaaa-0000-4000-8000-000000000001", cwd: w.folder, title: "Fix login", updatedAt: "2026-12-30T10:00:00.000Z" });
  addSession(w, { sessionId: "sess_aaaaaaaa-0000-4000-8000-000000000002", cwd: "/elsewhere", title: "Other" });
  const got = K.kiroSessions(w.folder);
  assert.deepEqual(got.map((s) => s.id), ["sess_aaaaaaaa-0000-4000-8000-000000000001"]);
  assert.equal(got[0].title, "Fix login");
  assert.equal(got[0].updated, Date.parse("2026-12-30T10:00:00.000Z"));
  process.env.FAKE_KIRO_NOFOLDER = "1";
  assert.deepEqual(K.kiroSessions(w.folder), []);
  delete process.env.FAKE_KIRO_NOFOLDER;
  process.env.FAKE_KIRO_FAIL = "1";
  assert.equal(K.kiroSessions(w.folder), null);
  delete process.env.FAKE_KIRO_FAIL;
  process.env.FAKE_KIRO_GARBAGE = "1";
  assert.equal(K.kiroSessions(w.folder), null);
  w.done();
});

test("the folder lock: one holder at a time, a stale one is taken over", () => {
  const w = world();
  const dir = K.lockDir(w.root, w.folder);
  assert.equal(K.lockDir(w.root, w.folder), dir);
  assert.notEqual(K.lockDir(w.root, `${w.folder}/x`), dir);
  assert.equal(K.takeLock(dir), true);
  assert.equal(K.takeLock(dir, 200), false);
  const old = (Date.now() - K.LOCK_STALE_MS - 5000) / 1000;
  utimesSync(dir, old, old);
  assert.equal(K.takeLock(dir, 2000), true);
  K.dropLock(dir);
  K.dropLock(dir);
  assert.equal(K.takeLock(dir, 200), true);
  const st = { dir };
  K.releaseCapture(st);
  K.releaseCapture(st);
  K.releaseCapture(null);
  assert.equal(K.takeLock("/dev/null/x", 100), false);
  w.done();
});

test("a capture labels the one new session; none and two are not guessed", () => {
  const w = world();
  const st = K.beginCapture(w.folder, w.root);
  assert.ok(st && st.before.size === 0);
  const r = JSON.parse(spawnSync(wrapper, ["run", "--bg", "--cwd", w.folder, "--", "/opt/kiro-cli", "chat"], { encoding: "utf8" }).stdout);
  const got = K.finishCapture(st, r.address, 5000);
  const truth = w.sessions().find((s) => s.truth === r.address);
  assert.equal(got.id, truth.sessionId);
  assert.equal(w.labels()[r.address]["office.session"], `kiro:${truth.sessionId}`);
  // Lock let go: the next capture can start at once.
  assert.equal(K.takeLock(K.lockDir(w.root, w.folder), 200), true);
  K.dropLock(K.lockDir(w.root, w.folder));
  // Nothing new: none, after the wait.
  const st2 = K.beginCapture(w.folder, w.root);
  assert.deepEqual(K.finishCapture(st2, "t999", 300), { none: true });
  // Two new ones (a Kiro started by hand meanwhile): ambiguous, no label.
  const st3 = K.beginCapture(w.folder, w.root);
  addSession(w, { sessionId: "sess_bbbbbbbb-0000-4000-8000-000000000001", cwd: w.folder });
  addSession(w, { sessionId: "sess_bbbbbbbb-0000-4000-8000-000000000002", cwd: w.folder });
  assert.equal(K.finishCapture(st3, "t998", 1000).ambiguous.length, 2);
  assert.equal(w.labels().t998, undefined);
  assert.deepEqual(K.finishCapture(null, "t1"), { none: true });
  assert.equal(K.beginCapture("", w.root), null);
  // A lock that can't be had (its folder would be under a file, which fails even
  // for root): no capture, and kiro-cli is not asked.
  writeFileSync(`${w.box.dir}/a-file`, "");
  assert.equal(K.beginCapture(w.folder, `${w.box.dir}/a-file/locks`), null);
  // kiro-cli failing: no capture (and no lock left behind).
  process.env.FAKE_KIRO_FAIL = "1";
  assert.equal(K.beginCapture(w.folder, w.root), null);
  delete process.env.FAKE_KIRO_FAIL;
  assert.equal(K.takeLock(K.lockDir(w.root, w.folder), 200), true);
  K.dropLock(K.lockDir(w.root, w.folder));
  w.done();
});

test("five Kiro hires in one folder at once: every id lands on its own terminal", async () => {
  const w = world();
  const driver = `${w.box.dir}/hire-one.mjs`;
  writeFileSync(driver, `
process.env.HC_BIN = ${JSON.stringify(wrapper)};
const K = await import(${JSON.stringify(`${OFFICE}mcp/kiro-session.mjs`)});
const { spawnSync } = await import("node:child_process");
const st = K.beginCapture(process.argv[2], process.argv[3]);
const r = JSON.parse(spawnSync(${JSON.stringify(wrapper)}, ["run", "--bg", "--cwd", process.argv[2], "--", "kiro-cli", "chat", "--trust-workspace"], { encoding: "utf8" }).stdout);
const got = K.finishCapture(st, r.address, 8000);
console.log(JSON.stringify({ address: r.address, ...got }));
`);
  const runs = Array.from({ length: 5 }, () => new Promise((resolve) => {
    const p = spawn(process.execPath, [driver, w.folder, w.root], { env: process.env, stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    p.stdout.on("data", (d) => { out += d; });
    p.on("close", () => resolve(JSON.parse(out.trim())));
  }));
  const results = await Promise.all(runs);
  const truth = new Map(w.sessions().map((s) => [s.truth, s.sessionId]));
  assert.equal(new Set(results.map((r) => r.address)).size, 5, "five terminals");
  assert.equal(truth.size, 5, "five sessions");
  const labels = w.labels();
  for (const r of results) {
    assert.equal(r.id, truth.get(r.address), `${r.address} got its own session`);
    assert.equal(labels[r.address]["office.session"], `kiro:${truth.get(r.address)}`);
  }
  w.done();
});

test("pickClaim: the sessions written between this Kiro's start and the next one's, by title when several", () => {
  const s = (id, title, updated) => ({ id, title, updated });
  const target = { start: 10000, title: "New Session" };
  // One session in the window: it.
  assert.equal(K.pickClaim({ target, sessions: [s("old", "x", 5000), s("a", "New Session", 13000)] }), "a");
  // The next Kiro in the folder started at 20000: a session after that is its, not ours.
  assert.equal(K.pickClaim({ target, starts: [20000, 3000], sessions: [s("a", "x", 12000), s("b", "y", 21000)] }), "a");
  // Held by another terminal: never taken.
  assert.equal(K.pickClaim({ target, sessions: [s("a", "New Session", 13000)], claimed: new Set(["a"]) }), null);
  // Two in the window: the title decides, when no other terminal in the window shows it.
  assert.equal(K.pickClaim({ target: { ...target, title: "Fix login" }, sessions: [s("a", "Write docs", 12000), s("b", "Fix login", 12500)] }), "b");
  assert.equal(K.pickClaim({ target, others: [{ start: 10200, title: "New Session" }], sessions: [s("a", "New Session", 12000), s("b", "New Session", 12500)] }), null, "two started in the same second, same title");
  assert.equal(K.pickClaim({ target, others: [{ start: 1000, title: "New Session" }], sessions: [s("a", "New Session", 12000), s("b", "Other", 12500)] }), "a", "a look-alike that started long before is no rival");
  assert.equal(K.pickClaim({ target: { ...target, title: null }, sessions: [s("a", "x", 12000), s("b", "y", 12500)] }), null);
  assert.equal(K.pickClaim({ target, sessions: [] }), null);
  assert.equal(K.pickClaim({ target, sessions: [s("a", "Other", 12000), s("b", "Another", 12500)] }), null);
});

test("claimSession labels a hand-started Kiro when it is the only one", () => {
  const w = world();
  const now = Date.now();
  const terms = {
    t5: { name: "solo", agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli", "chat"], created: now - 5000, title: "kiro: New Session" },
    t6: { name: "older", agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli", "chat", "--resume-id", "sess_cccccccc-0000-4000-8000-000000000001"], created: now - 9000 },
    t7: { name: "done", agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli", "chat"], state: "finished", labels: { "office.session": "kiro:sess_cccccccc-0000-4000-8000-000000000002" } },
    t8: { name: "else", agent: "kiro-cli", cwd: "/elsewhere", argv: ["kiro-cli", "chat"] },
    t9: { name: "shell", agent: "zsh", cwd: w.folder, argv: ["zsh"] },
    "studio/t3": { name: "far", agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli"] },
  };
  process.env.FAKE_HC_TERMINALS = JSON.stringify(terms);
  addSession(w, { sessionId: "sess_cccccccc-0000-4000-8000-000000000001", cwd: w.folder, title: "Resumed", updatedAt: new Date(now).toISOString() });
  addSession(w, { sessionId: "sess_cccccccc-0000-4000-8000-000000000002", cwd: w.folder, title: "Done", updatedAt: new Date(now).toISOString() });
  addSession(w, { sessionId: "sess_cccccccc-0000-4000-8000-000000000003", cwd: w.folder, title: "New Session", updatedAt: new Date(now - 3000).toISOString() });
  assert.deepEqual(K.claimSession("t5", w.root), { id: "sess_cccccccc-0000-4000-8000-000000000003", argv: ["kiro-cli", "chat"] });
  assert.equal(w.labels().t5["office.session"], "kiro:sess_cccccccc-0000-4000-8000-000000000003");
  // Again: it has one.
  assert.equal(K.claimSession("t5", w.root).already, true);
  assert.equal(K.claimSession("t6", w.root).already, true);
  // Not a live Kiro.
  assert.equal(K.claimSession("t9", w.root).none, true);
  assert.equal(K.claimSession("t7", w.root).none, true);
  assert.equal(K.claimSession("nope", w.root).none, true);
  w.done();
});

test("claimSession leaves two look-alike Kiro terminals alone", () => {
  const w = world();
  const now = Date.now();
  process.env.FAKE_HC_TERMINALS = JSON.stringify({
    t5: { agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli", "chat"], created: now - 5000, title: "kiro: New Session" },
    t6: { agent: "kiro-cli", cwd: w.folder, argv: ["kiro-cli", "chat"], created: now - 5000, title: "kiro: New Session" },
  });
  addSession(w, { sessionId: "sess_dddddddd-0000-4000-8000-000000000001", cwd: w.folder, title: "New Session", updatedAt: new Date(now).toISOString() });
  addSession(w, { sessionId: "sess_dddddddd-0000-4000-8000-000000000002", cwd: w.folder, title: "New Session", updatedAt: new Date(now).toISOString() });
  assert.deepEqual(K.claimSession("t5", w.root), { none: true, why: "ambiguous", argv: ["kiro-cli", "chat"] });
  assert.equal(w.labels().t5, undefined);
  // kiro-cli can't list: nothing claimed.
  process.env.FAKE_KIRO_FAIL = "1";
  assert.equal(K.claimSession("t5", w.root).none, true);
  delete process.env.FAKE_KIRO_FAIL;
  w.done();
});

test("kiroOf finds Kiro typed at a prompt behind a wrapper; startedMs reads ps", () => {
  assert.equal(K.kiroOf(null), null);
  assert.equal(K.kiroOf({ state: "finished", argv: ["kiro-cli"] }), null);
  assert.equal(K.kiroOf({ state: "live", argv: ["zsh"], foreground: { argv: ["zsh"] } }), null);
  assert.deepEqual(K.kiroOf({ state: "live", argv: ["kiro-cli", "chat"], cwd: "/a", pid: 5 }), { argv: ["kiro-cli", "chat"], cwd: "/a", pid: 5, byHand: false });
  const byHand = K.kiroOf({ state: "live", argv: ["/bin/zsh", "-l"], cwd: "/a", foreground: { argv: ["sandbox-run", "--client", "kiro-cli", "chat"], cwd: "/b", pid: 9 } });
  assert.deepEqual(byHand, { argv: ["kiro-cli", "chat"], cwd: "/b", pid: 9, byHand: true });
  const t = K.startedMs(process.pid);
  assert.ok(t && Math.abs(t - (Date.now() - process.uptime() * 1000)) < 5000, "this process's start, near enough");
  assert.equal(K.startedMs(0), null);
  assert.equal(K.startedMs(999999999), null);
});

test("claimSession: a hand-started Kiro in a busy folder is told apart by its process start", () => {
  const w = world();
  const old = new Date(Date.now() - 600000).toISOString();
  for (let i = 1; i <= 6; i += 1) addSession(w, { sessionId: `sess_eeeeeeee-0000-4000-8000-00000000000${i}`, cwd: w.folder, title: "New Session", updatedAt: old });
  addSession(w, { sessionId: "sess_eeeeeeee-0000-4000-8000-000000000099", cwd: w.folder, title: "New Session", updatedAt: new Date(Date.now() + 2000).toISOString() });
  // The shell has been open for days; the Kiro in it (this test's own process) just started.
  process.env.FAKE_HC_TERMINALS = JSON.stringify({
    t5: { agent: "shell", cwd: w.folder, argv: ["/bin/zsh", "-l"], created: 1, title: "kiro: New Session", pid: 1 },
  });
  const terms = JSON.parse(process.env.FAKE_HC_TERMINALS);
  terms.t5.foreground = { argv: ["sandbox-run", "--client", "kiro-cli", "chat"], cwd: w.folder, pid: process.pid };
  process.env.FAKE_HC_TERMINALS = JSON.stringify(terms);
  const got = K.claimSession("t5", w.root);
  assert.equal(got.id, "sess_eeeeeeee-0000-4000-8000-000000000099");
  assert.deepEqual(got.argv, ["kiro-cli", "chat"]);
  w.done();
});

test("six live session-less Kiro terminals in one folder, started at different times: each claims its own", () => {
  const w = world();
  const t0 = Date.now() - 600000;
  const terms = {};
  const starts = {};
  // Older sessions of the folder, from long before.
  for (let i = 1; i <= 4; i += 1) addSession(w, { sessionId: `sess_99999999-0000-4000-8000-00000000000${i}`, cwd: w.folder, title: "Old", updatedAt: new Date(t0 - 3600000).toISOString() });
  for (let i = 1; i <= 6; i += 1) {
    const start = t0 + i * 60000;
    starts[1000 + i] = start;
    terms[`t${i}`] = { agent: "shell", cwd: w.folder, argv: ["/bin/zsh", "-l"], created: 1, title: "kiro: New Session", foreground: { argv: ["sandbox-run", "--client", "kiro-cli", "chat"], cwd: w.folder, pid: 1000 + i } };
    // Its session, written 3 seconds after it started.
    addSession(w, { sessionId: `sess_aaaaaaaa-0000-4000-8000-00000000000${i}`, cwd: w.folder, title: "New Session", updatedAt: new Date(start + 3000).toISOString() });
  }
  process.env.FAKE_HC_TERMINALS = JSON.stringify(terms);
  process.env.OFFICE_PROC_STARTS = JSON.stringify(starts);
  // Claimed in any order, each gets its own.
  for (const i of [4, 1, 6, 2, 5, 3]) assert.equal(K.claimSession(`t${i}`, w.root).id, `sess_aaaaaaaa-0000-4000-8000-00000000000${i}`, `t${i}`);
  w.done();
});

test("two started within a second: the title tells them apart, else can't resume", () => {
  const w = world();
  const t0 = Date.now() - 60000;
  const term = (pid, title) => ({ agent: "kiro-cli", cwd: w.folder, argv: ["/bin/zsh", "-l"], created: 1, title, foreground: { argv: ["kiro-cli", "chat"], cwd: w.folder, pid } });
  process.env.OFFICE_PROC_STARTS = JSON.stringify({ 2001: t0, 2002: t0 + 400 });
  addSession(w, { sessionId: "sess_bbbbbbbb-0000-4000-8000-000000000001", cwd: w.folder, title: "Fix login", updatedAt: new Date(t0 + 5000).toISOString() });
  addSession(w, { sessionId: "sess_bbbbbbbb-0000-4000-8000-000000000002", cwd: w.folder, title: "Write docs", updatedAt: new Date(t0 + 5200).toISOString() });
  process.env.FAKE_HC_TERMINALS = JSON.stringify({ t1: term(2001, "kiro: Fix login"), t2: term(2002, "kiro: Write docs") });
  // t2 started later, so t1's window ends at t2's start: both sessions came after, so t1 needs its title.
  assert.equal(K.claimSession("t1", w.root).id, "sess_bbbbbbbb-0000-4000-8000-000000000001");
  assert.equal(K.claimSession("t2", w.root).id, "sess_bbbbbbbb-0000-4000-8000-000000000002");
  // Same titles: neither can be told apart.
  const w2 = world();
  process.env.OFFICE_PROC_STARTS = JSON.stringify({ 2001: t0, 2002: t0 + 400 });
  addSession(w2, { sessionId: "sess_cccccccc-0000-4000-8000-000000000001", cwd: w2.folder, title: "New Session", updatedAt: new Date(t0 + 5000).toISOString() });
  addSession(w2, { sessionId: "sess_cccccccc-0000-4000-8000-000000000002", cwd: w2.folder, title: "New Session", updatedAt: new Date(t0 + 5200).toISOString() });
  const t = (pid) => ({ agent: "kiro-cli", cwd: w2.folder, argv: ["kiro-cli", "chat"], created: 1, title: "kiro: New Session", pid });
  process.env.FAKE_HC_TERMINALS = JSON.stringify({ t1: t(2001), t2: t(2002) });
  assert.deepEqual(K.claimSession("t1", w2.root).why, "ambiguous");
  w.done();
  w2.done();
});

test("herdr-core's own record names the session first, and a session another terminal holds is never taken", () => {
  const w = world();
  const rec = (argv, state = "live") => ({ state, resume: { token: "never-read", words: { 1: { record: { argv } } } } });
  writeFileSync(`${w.box.dir}/core.json`, JSON.stringify({ terminals: {
    1: { address: "t1", ...rec(["sandbox-run", "--client", "kiro-cli", "chat", "--agent-engine=v3", "--resume-id", "sess_dddddddd-0000-4000-8000-000000000001"]) },
    2: { address: "t2", ...rec(["kiro-cli", "chat", "--resume-id", "sess_dddddddd-0000-4000-8000-000000000002"]) },
    3: { address: "t3", ...rec(["kiro-cli", "chat", "--resume-id", "sess_dddddddd-0000-4000-8000-000000000003"], "finished") },
  } }));
  process.env.OFFICE_CORE_RECORDS = `${w.box.dir}/core.json`;
  const m = K.coreRecords();
  assert.deepEqual([...m.entries()], [["t1", "sess_dddddddd-0000-4000-8000-000000000001"], ["t2", "sess_dddddddd-0000-4000-8000-000000000002"]]);
  const term = { agent: "kiro-cli", cwd: w.folder, argv: ["/bin/zsh"], created: 1, title: "kiro: New Session", foreground: { argv: ["kiro-cli", "chat"], cwd: w.folder, pid: 3001 } };
  process.env.FAKE_HC_TERMINALS = JSON.stringify({ t1: term, t5: { ...term, foreground: { ...term.foreground, pid: 3005 } } });
  assert.deepEqual(K.claimSession("t1", w.root), { id: "sess_dddddddd-0000-4000-8000-000000000001", argv: ["kiro-cli", "chat"], from: "core" });
  // t5 has no record: t2's session (in the window, held by t2) is not taken.
  process.env.OFFICE_PROC_STARTS = JSON.stringify({ 3005: Date.now() - 60000 });
  addSession(w, { sessionId: "sess_dddddddd-0000-4000-8000-000000000002", cwd: w.folder, title: "New Session", updatedAt: new Date().toISOString() });
  assert.equal(K.claimSession("t5", w.root).none, true);
  // A core file that is not what it should be: no records.
  writeFileSync(`${w.box.dir}/core.json`, "not json");
  assert.equal(K.coreRecords().size, 0);
  w.done();
});
