// rehire.js: what a closed agent resumes with, why it closed, the closed list
// (per machine, 30 days, 200), and what each row of the Closed tab offers.
// Made-up names only: desks Ada and Bo, helpers parser and docs, space harbor,
// machine studio, folders under /home/you.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "../../../mods/office/src/rehire.js";

const KS = "sess_04fa292f-b5fc-462d-a590-df01488b4c14";
const KS2 = "sess_11111111-2222-4333-8444-555555555555";
const CU = "11111111-2222-4333-8444-555555555555";
const WRAP = "/home/you/herdr-app/mods/office/claude-resume";

test("parseSession reads kiro and claude values and nothing else", () => {
  assert.deepEqual(R.parseSession(`kiro:${KS}`), { agent: "kiro", id: KS });
  assert.deepEqual(R.parseSession(`claude:${CU}`), { agent: "claude", id: CU });
  for (const bad of ["", "kiro:", "kiro:abc", "claude:not-a-uuid", `codex:${CU}`, ":x", null, undefined]) assert.equal(R.parseSession(bad), null);
  assert.equal(R.sessionValue({ agent: "kiro", id: KS }), `kiro:${KS}`);
  assert.equal(R.sessionValue(null), "");
});

test("sessionOf prefers the label, else a Kiro started with --resume-id", () => {
  assert.deepEqual(R.sessionOf({ labels: { "office.session": `kiro:${KS}` }, argv: ["kiro-cli", "chat", "--resume-id", KS2] }), { agent: "kiro", id: KS });
  assert.deepEqual(R.sessionOf({ argv: ["/opt/kiro-cli", "chat", "--resume-id", KS2] }), { agent: "kiro", id: KS2 });
  assert.deepEqual(R.sessionOf({ argv: ["kiro-cli", "chat", `--resume-id=${KS2}`] }), { agent: "kiro", id: KS2 });
  assert.equal(R.sessionOf({ argv: ["kiro-cli", "chat", "--resume-id", "nope"] }), null);
  assert.equal(R.sessionOf({ argv: ["claude", "--resume-id", KS2] }), null);
  assert.equal(R.sessionOf(null), null);
  assert.equal(R.kiroResumeId("not a list"), null);
});

test("agentKind names kiro and claude by command or catalog key", () => {
  assert.equal(R.agentKind(["kiro-cli", "chat"]), "kiro");
  assert.equal(R.agentKind(["/usr/local/bin/kiro"]), "kiro");
  assert.equal(R.agentKind(["sh", WRAP, "claude"]), "claude");
  assert.equal(R.agentKind(["claude", "--model", "x"]), "claude");
  assert.equal(R.agentKind(["pi"], "pi"), "pi");
  assert.equal(R.agentKind(["/opt/tools/codex"]), "codex");
  assert.equal(R.agentKind(null, "claude"), "claude");
  assert.equal(R.agentKind([]), "");
});

test("resumeArgv keeps Kiro's own flags (--trust-workspace) and drops session flags", () => {
  const s = { agent: "kiro", id: KS };
  assert.deepEqual(R.resumeArgv(["kiro-cli", "chat", "--trust-workspace"], s), ["kiro-cli", "chat", "--trust-workspace", "--resume-id", KS]);
  assert.deepEqual(R.resumeArgv(["kiro-cli"], s), ["kiro-cli", "chat", "--resume-id", KS]);
  assert.deepEqual(R.resumeArgv(["kiro-cli", "--trust-workspace"], s), ["kiro-cli", "chat", "--trust-workspace", "--resume-id", KS]);
  assert.deepEqual(R.resumeArgv(["kiro-cli", "chat", "-r", "--resume-id", KS2, `--resume-id=${KS2}`, "--resume-picker", "--agent", "dev"], s), ["kiro-cli", "chat", "--agent", "dev", "--resume-id", KS]);
  // Another subcommand is not a chat to resume.
  assert.equal(R.resumeArgv(["kiro-cli", "login"], s), null);
  assert.equal(R.resumeArgv(["claude"], s), null);
  assert.equal(R.resumeArgv([], s), null);
  assert.equal(R.resumeArgv(["kiro-cli"], null), null);
});

test("resumeArgv brings Claude back only through claude-resume, with --id", () => {
  const s = { agent: "claude", id: CU };
  assert.deepEqual(R.resumeArgv(["sh", WRAP, "claude", "--model", "x"], s), ["sh", WRAP, "--id", CU, "claude", "--model", "x"]);
  assert.deepEqual(R.resumeArgv(["sh", WRAP, "--id", "old", "claude"], s), ["sh", WRAP, "--id", CU, "claude"]);
  assert.equal(R.resumeArgv(["sh", WRAP], s), null);
  assert.equal(R.resumeArgv(["claude"], s), null);
});

test("noResumeWhy says why per agent", () => {
  assert.match(R.noResumeWhy({ agent: "claude", argv: ["claude"] }), /started by hand/);
  assert.match(R.noResumeWhy({ agent: "kiro", argv: ["kiro-cli"] }), /No Kiro session/);
  assert.match(R.noResumeWhy({ agent: "kiro", argv: ["kiro-cli"], ambiguous: true }), /told apart/);
  assert.match(R.noResumeWhy({ agent: "pi", agentName: "Pi" }), /^Pi doesn't say/);
  assert.match(R.noResumeWhy(null), /^This agent/);
});

test("officeLabels keeps the switches and drops the old terminal's own", () => {
  assert.deepEqual(R.officeLabels({ "office.hire": "helpers", "office.talk": "all", "office.thread": "th-abc", "office.root": "t1", "office.session": "x", "office.ended": "1", "office.briefed": "1", "office.mcp": "1", "office.allowed": "1", "herdr.space": "sp1", "office.labels": "" }),
    { "office.hire": "helpers", "office.talk": "all", "office.thread": "th-abc" });
  assert.deepEqual(R.officeLabels(null), {});
});

const person = { address: "t3", name: "Bo", castName: "Bo", machine: null, programKey: "kiro", programName: "Kiro", space: "sp-harbor", spaceName: "harbor", tab: "tb1", tabName: "release-notes", cwd: "/home/you/lantern" };
const deskTerm = { address: "t3", argv: ["kiro-cli", "chat", "--trust-workspace"], cwd: "/home/you/lantern", labels: { "office.session": `kiro:${KS}`, "office.hire": "helpers" }, created_ms: 1000 };

test("deskRecord and helperRecord keep what a re-hire needs", () => {
  const d = R.deskRecord(person, deskTerm, 1);
  assert.equal(d.agent, "kiro");
  assert.equal(d.cast, 1);
  assert.equal(d.tabName, "release-notes");
  assert.deepEqual(d.session, { agent: "kiro", id: KS });
  assert.deepEqual(d.labels, { "office.hire": "helpers" });
  assert.equal(d.created, 1000);
  const d2 = R.deskRecord({ ...person, programKey: "", programName: "" }, null, "x");
  assert.equal(d2.cast, null);
  assert.equal(d2.cwd, "/home/you/lantern");
  assert.deepEqual(d2.argv, []);
  const h = R.helperRecord({ address: "studio/t9", name: "parser", argv: ["kiro-cli", "chat", "--resume-id", KS2], cwd: "/home/you/x", parent: "studio/t3", labels: { "office.thread": "th-1" }, created_ms: 5 }, { machine: "studio", agentKey: "kiro", agentName: "Kiro" });
  assert.equal(h.machine, "studio");
  assert.equal(h.parent, "studio/t3");
  assert.deepEqual(h.session, { agent: "kiro", id: KS2 });
  const h2 = R.helperRecord({ address: "t9" });
  assert.equal(h2.name, "t9");
  assert.equal(h2.machine, null);
  assert.equal(h2.parent, null);
});

test("closeWhy reads the core's reason", () => {
  assert.equal(R.closeWhy({ reason: "killed" }, { paneGone: true }).code, "tab");
  assert.equal(R.closeWhy({ reason: "killed" }).code, "killed");
  assert.equal(R.closeWhy({ reason: "exited", exit_code: 0 }).text, "quit");
  assert.equal(R.closeWhy({ reason: "exited", exit_code: null }).text, "quit");
  assert.equal(R.closeWhy({ reason: "exited", exit_code: 1 }).text, "exited (code 1)");
  assert.equal(R.closeWhy({ reason: "server_stop" }).text, "Herdr stopped");
  assert.equal(R.closeWhy({ reason: "holder_lost" }).text, "lost");
  assert.equal(R.closeWhy({ reason: "spawn_pending" }).text, "spawn pending");
  assert.equal(R.closeWhy({}).text, "closed");
  assert.equal(R.closeWhy({ reason: "killed" }, { withLead: true }).code, "lead");
});

test("keepClosed: finished, and not ended by the office", () => {
  assert.equal(R.keepClosed({ state: "finished", labels: {} }), true);
  assert.equal(R.keepClosed({ state: "finished" }), true);
  assert.equal(R.keepClosed({ state: "finished", labels: { "office.ended": "1" } }), false);
  assert.equal(R.keepClosed({ state: "live" }), false);
  assert.equal(R.keepClosed(null), false);
});

const DAY = R.DAY_MS;
const rec = (address, o = {}) => ({ ...R.deskRecord({ ...person, address }, { ...deskTerm, address }, 0), ...o });
const fin = (finished, o = {}) => ({ state: "finished", reason: "killed", finished_ms: finished, pid: 42, ...o });

test("the store: per machine, newest first, at most 200 and 30 days", () => {
  const now = 100 * DAY;
  let s = { machines: {} };
  s = R.addEntry(s, R.closedEntry(rec("t1"), fin(now - 1000), { code: "tab", text: "its tab was closed" }), now);
  s = R.addEntry(s, R.closedEntry(rec("studio/t2", { machine: "studio" }), fin(now - 500), { code: "quit", text: "quit" }), now);
  assert.deepEqual(Object.keys(s.machines).sort(), ["", "studio"]);
  assert.equal(s.machines[""][0].pid, 42);
  // Older than 30 days goes.
  s = R.addEntry(s, R.closedEntry(rec("t3"), fin(now - 31 * DAY), { code: "quit", text: "quit" }), now);
  assert.equal(s.machines[""].length, 1);
  // The same entry again replaces it.
  s = R.addEntry(s, R.closedEntry(rec("t1"), fin(now - 1000), { code: "quit", text: "quit" }), now);
  assert.equal(s.machines[""].length, 1);
  assert.equal(s.machines[""][0].why, "quit");
  for (let i = 0; i < 210; i += 1) s = R.addEntry(s, R.closedEntry(rec(`t${100 + i}`), fin(now - 2000 - i), { code: "tab", text: "x" }), now);
  assert.equal(s.machines[""].length, 200);
  assert.equal(s.machines.studio.length, 1);
  assert.ok(s.machines[""].every((e, i, a) => !i || a[i - 1].finished >= e.finished));
  const c = R.closedCounts(s);
  assert.equal(c.total, 201);
  assert.equal(c.bySpace["sp-harbor"], 201);
  assert.equal(R.closedCounts({ machines: { "": [{ ...s.machines.studio[0], space: null }] } }).total, 1);
});

test("cleanStore drops junk and pruneStore empties machines", () => {
  assert.deepEqual(R.cleanStore(null), { machines: {} });
  assert.deepEqual(R.cleanStore({ machines: { x: "no", y: [null, { id: 1 }] } }), { machines: {} });
  assert.deepEqual(R.pruneStore({ machines: { "": [{ id: "a", address: "t1", finished: 0 }] } }, 40 * DAY), { machines: {} });
  assert.deepEqual(R.cleanStore({ machines: null }), { machines: {} });
});

test("attachHelper puts a helper that closed with its lead into the lead's entry", () => {
  const now = 10 * DAY;
  let s = R.addEntry({ machines: {} }, R.closedEntry(rec("t1"), fin(now), { code: "tab", text: "t" }), now);
  const helper = R.helperRecord({ address: "t5", name: "parser", parent: "t1", argv: ["kiro-cli", "chat"] }, { agentKey: "kiro" });
  const s2 = R.attachHelper(s, helper, fin(now + 20));
  assert.equal(s2.machines[""][0].helpers.length, 1);
  assert.equal(s2.machines[""][0].helpers[0].finished, now + 20);
  // Again: replaced, not doubled.
  assert.equal(R.attachHelper(s2, helper, fin(now + 30)).machines[""][0].helpers.length, 1);
  // Too long after, or another lead: its own entry instead.
  assert.equal(R.attachHelper(s, helper, fin(now + R.WITH_LEAD_MS + 1)), null);
  assert.equal(R.attachHelper(s, { ...helper, parent: "t9" }, fin(now)), null);
  // No finished time given: the lead's.
  assert.equal(R.attachHelper(s, { ...helper, finished: undefined }, { finished_ms: now }).machines[""][0].helpers[0].finished, now);
  assert.equal(R.attachHelper(s, helper, {}), null);
});

test("findEntry, forgetEntry, updateEntry", () => {
  const now = 5 * DAY;
  let s = R.addEntry({ machines: {} }, R.closedEntry(rec("t1"), fin(now), { code: "tab", text: "t" }), now);
  s = R.addEntry(s, R.closedEntry(rec("studio/t2", { machine: "studio" }), fin(now), { code: "tab", text: "t" }), now);
  const id = R.entryId("studio", "studio/t2", now);
  assert.equal(R.findEntry(s, id).address, "studio/t2");
  assert.equal(R.findEntry(s, "nope"), null);
  assert.equal(R.updateEntry(s, id, { failed: "not_found" }).machines.studio[0].failed, "not_found");
  const f = R.forgetEntry(s, id);
  assert.equal(f.machines.studio, undefined);
  assert.equal(f.machines[""].length, 1);
  assert.equal(R.entryId(null, "t1", undefined), "|t1|0");
});

test("entriesFor: this space, or every space with this one first", () => {
  const now = 5 * DAY;
  let s = { machines: {} };
  s = R.addEntry(s, R.closedEntry(rec("t1", { space: "sp-a" }), fin(now - 30), { code: "tab", text: "t" }), now);
  s = R.addEntry(s, R.closedEntry(rec("t2", { space: "sp-b" }), fin(now - 10), { code: "tab", text: "t" }), now);
  s = R.addEntry(s, R.closedEntry(rec("t3", { space: "sp-a" }), fin(now - 20), { code: "tab", text: "t" }), now);
  assert.deepEqual(R.entriesFor(s, { space: "sp-a" }).map((e) => e.address), ["t3", "t1"]);
  assert.deepEqual(R.entriesFor(s, { space: "sp-a", all: true }).map((e) => e.address), ["t3", "t1", "t2"]);
  assert.deepEqual(R.entriesFor(s).map((e) => e.address), []);
});

test("teamCountText", () => {
  assert.equal(R.teamCountText({ total: 3, bySpace: { a: 2 } }, "a"), "2 closed");
  assert.equal(R.teamCountText({ total: 3, bySpace: { a: 2 } }, "b"), "3 in other spaces");
  assert.equal(R.teamCountText({ total: 0, bySpace: {} }, "b"), "none closed");
  assert.equal(R.teamCountText(null, "b"), "none closed");
});

test("liveSessions maps each live session to its terminal", () => {
  const m = R.liveSessions([
    { address: "t7", state: "live", labels: { "office.session": `kiro:${KS}` } },
    { address: "t8", argv: ["kiro-cli", "chat", "--resume-id", KS2] },
    { address: "t9", state: "finished", labels: { "office.session": `claude:${CU}` } },
    null,
  ]);
  assert.equal(m.get(`kiro:${KS}`), "t7");
  assert.equal(m.get(`kiro:${KS2}`), "t8");
  assert.equal(m.has(`claude:${CU}`), false);
  assert.equal(R.liveSessions(null).size, 0);
});

test("rowState: every hazard the spike measured", () => {
  const now = 10 * DAY;
  const kiro = R.closedEntry(rec("t1"), fin(now - 60000), { code: "tab", text: "its tab was closed" });
  assert.deepEqual(R.rowState(kiro, { now }), { action: "rehire", why: null, wait: false, here: false });
  // Just closed: Kiro still holds the lock.
  const fresh = { ...kiro, finished: now - 2000 };
  assert.equal(R.rowState(fresh, { now }).wait, true);
  assert.match(R.rowState(fresh, { now }).why, /Still closing/);
  // Open again somewhere.
  const live = new Map([[`kiro:${KS}`, "t47"]]);
  assert.deepEqual(R.rowState(kiro, { now, live }).address, "t47");
  // Folder gone: Kiro moves, Claude can't.
  const folders = new Map([[`\n${kiro.cwd}`, "missing"]]);
  assert.equal(R.rowState(kiro, { now, folders }).moved, true);
  const claude = { ...kiro, agent: "claude", argv: ["sh", WRAP, "claude"], session: { agent: "claude", id: CU } };
  assert.equal(R.rowState(claude, { now, folders }).action, "fresh");
  assert.equal(R.rowState(claude, { now }).action, "rehire");
  assert.equal(R.rowState(claude, { now }).wait, false);
  // Claude by hand.
  const byHand = { ...claude, argv: ["claude"] };
  assert.match(R.rowState(byHand, { now }).why, /started by hand/);
  // Session deleted.
  assert.match(R.rowState({ ...kiro, failed: "not_found" }, { now }).why, /could not find/);
  // Machine offline.
  const there = { ...kiro, machine: "studio" };
  assert.equal(R.rowState(there, { now, offline: new Set(["studio"]) }).action, "offline");
  // Being re-hired.
  assert.equal(R.rowState(kiro, { now, busy: new Set([kiro.id]) }).action, "busy");
  // No time given: now.
  assert.equal(R.rowState(kiro).action, "rehire");
});

test("resumableHelpers and agoText", () => {
  const e = { helpers: [{ argv: ["kiro-cli", "chat"], session: { agent: "kiro", id: KS } }, { argv: ["claude"], session: null }] };
  assert.equal(R.resumableHelpers(e).length, 1);
  assert.deepEqual(R.resumableHelpers(null), []);
  const now = 100 * DAY;
  assert.equal(R.agoText(now - 40000, now), "40 s ago");
  assert.equal(R.agoText(now - 4 * 60000, now), "4 min ago");
  assert.equal(R.agoText(now - 2 * 3600000, now), "2 h ago");
  assert.equal(R.agoText(now - DAY, now), "yesterday");
  assert.equal(R.agoText(now - 12 * DAY, now), "12 days ago");
  assert.equal(R.agoText(now + 5000, now), "0 s ago");
});

test("kiroStartTrouble reads Kiro's own words", () => {
  assert.equal(R.kiroStartTrouble("• The session's lock is held by a running process (PID 73102)."), "locked");
  assert.equal(R.kiroStartTrouble("• Failed to find session with id sess_x on your current profile"), "not_found");
  assert.equal(R.kiroStartTrouble("› ask a question"), null);
  assert.equal(R.kiroStartTrouble(null), null);
});

test("rejoinNote names who is back", () => {
  assert.equal(R.rejoinNote([{ old: "t31", address: "t52", name: "Bo" }, { old: "t32", address: "t53" }], "its tab was closed"),
    "Re-hired after its tab was closed: Bo (was t31, now t52), t32 (was t32, now t53).");
  assert.equal(R.rejoinNote([{ old: "t1", address: "t2", name: "Ada" }]), "Re-hired: Ada (was t1, now t2).");
});

test("programArgv unwraps the login shell Herdr starts a tab's program with", () => {
  const tab = ["/bin/zsh", "-lic", '"$@"; exec "$0" -li', "/bin/zsh", "kiro-cli", "chat", "--trust-workspace"];
  assert.deepEqual(R.programArgv(tab), ["kiro-cli", "chat", "--trust-workspace"]);
  assert.deepEqual(R.programArgv(["bash", "-c", '"$@"', "bash", "claude"]), ["claude"]);
  assert.deepEqual(R.programArgv(["zsh", "-lic", "echo hi", "zsh", "x"]), ["zsh", "-lic", "echo hi", "zsh", "x"]);
  assert.deepEqual(R.programArgv(["kiro-cli"]), ["kiro-cli"]);
  assert.deepEqual(R.programArgv(null), []);
  assert.deepEqual(R.sessionOf({ argv: [...tab.slice(0, 4), "kiro-cli", "chat", "--resume-id", KS] }), { agent: "kiro", id: KS });
  assert.deepEqual(R.resumeArgv(tab, { agent: "kiro", id: KS }), ["kiro-cli", "chat", "--trust-workspace", "--resume-id", KS]);
  assert.equal(R.deskRecord(person, { ...deskTerm, argv: tab }).agent, "kiro");
});

test("the list knows when it began, and the empty tab says so", () => {
  const t0 = new Date(2026, 11, 30, 18, 42).getTime();
  assert.equal(R.withSince(null, t0).since, t0);
  assert.equal(R.withSince({ since: 5, machines: {} }, t0).since, 5, "kept once set");
  assert.equal(R.cleanStore({ since: "x", machines: {} }).since, undefined);
  assert.equal(R.pruneStore({ since: 7, machines: {} }, t0).since, 7);
  assert.equal(R.addEntry({ since: 7, machines: {} }, R.closedEntry(rec("t1"), fin(t0), { code: "tab", text: "t" }), t0).since, 7);
  assert.equal(R.forgetEntry({ since: 7, machines: {} }, "x").since, 7);
  assert.equal(R.sinceText(t0, t0 + 3600000), "today at 18:42");
  assert.equal(R.sinceText(t0, t0 + 3 * DAY), "Dec 30 at 18:42");
  assert.equal(R.sinceText(null, t0), null);
  const text = R.emptyClosedText(t0, t0 + 60000);
  assert.match(text, /tab is closed, when it quits or crashes, or when Herdr stops it/);
  assert.match(text, /Helpers the office ended itself are not kept/);
  assert.match(text, /starts from when this version began running \(today at 18:42\)/);
  assert.doesNotMatch(R.emptyClosedText(null, t0), /began running/);
});

test("a Kiro typed at a prompt, behind a wrapper: its own argv from the foreground", () => {
  const term = { argv: ["/bin/zsh", "-l"], foreground: { argv: ["aim", "sandbox", "--client", "kiro-cli", "chat", "--trust-workspace"] } };
  assert.deepEqual(R.fromKiro(term.foreground.argv), ["kiro-cli", "chat", "--trust-workspace"]);
  assert.deepEqual(R.fromKiro(["kiro-cli"]), ["kiro-cli"]);
  assert.deepEqual(R.fromKiro(null), []);
  assert.deepEqual(R.agentArgv(term), ["kiro-cli", "chat", "--trust-workspace"]);
  // Back at the prompt (no foreground agent): what the office saw before, else the shell.
  assert.deepEqual(R.agentArgv({ argv: ["/bin/zsh", "-l"], foreground: { argv: ["zsh"] } }, ["kiro-cli", "chat"]), ["kiro-cli", "chat"]);
  assert.deepEqual(R.agentArgv({ argv: ["/bin/zsh", "-l"] }), ["/bin/zsh", "-l"]);
  assert.deepEqual(R.agentArgv({ argv: ["kiro-cli", "chat"] }, ["x"]), ["kiro-cli", "chat"]);
  assert.deepEqual(R.deskRecord(person, term).argv, ["kiro-cli", "chat", "--trust-workspace"]);
  assert.deepEqual(R.helperRecord({ address: "t9", argv: ["zsh"] }, { known: ["kiro-cli"] }).argv, ["kiro-cli"]);
});

test("an agent that quit to its shell: a quit entry, resumable in that shell or a new tab", () => {
  const now = 10 * DAY;
  const rec = { ...R.deskRecord(person, { ...deskTerm, argv: ["/bin/zsh", "-l"] }, 1, ["kiro-cli", "chat", "--trust-workspace"]), session: { agent: "kiro", id: KS } };
  const e = R.quitEntry(rec, now - 60000);
  assert.deepEqual([e.reason, e.liveShell, e.finished], ["quit", true, now - 60000]);
  assert.match(e.why, /shell is still open/);
  const here = R.rowState(e, { now, shells: new Set(["t3"]) });
  assert.deepEqual([here.action, here.here], ["rehire", true]);
  assert.equal(R.rowState(e, { now, shells: new Set() }).here, false, "its shell is gone: a new tab only");
  assert.equal(R.rowState(e, { now }).here, false);
  assert.equal(R.resumeLine(R.resumeArgv(e.argv, e.session)), `kiro-cli chat --trust-workspace --resume-id ${KS}`);
  assert.equal(R.resumeLine(["kiro-cli", "it's"]), "kiro-cli 'it'\\''s'");
  assert.equal(R.resumeLine(null), "");
  // No session captured: it still shows, and says why.
  const bare = R.quitEntry({ ...rec, session: null }, now);
  assert.equal(R.rowState(bare, { now }).action, "fresh");
});

test("the entry Mike had (argv a login shell, no session) is listed and offers Hire fresh", () => {
  const now = 10 * DAY;
  const e = { address: "t2v", name: "Ede", agent: "kiro", argv: ["/bin/zsh", "-l"], cwd: "/home/you/brain", space: "sp1", spaceName: "work", tab: "tb", tabName: "managed-crew", session: null, id: "|t2v|1", finished: now - 60000, reason: "quit", why: "quit", helpers: [] };
  const s = R.addEntry({ machines: {} }, e, now);
  assert.equal(R.entriesFor(s, { space: "sp1" }).length, 1);
  assert.deepEqual(R.entriesFor(s, { space: "other", all: true }).map((x) => x.address), ["t2v"]);
  assert.equal(R.teamCountText(R.closedCounts(s), "other"), "1 in other spaces");
  const st = R.rowState(e, { now });
  assert.equal(st.action, "fresh");
  assert.match(st.why, /No Kiro session was recorded/);
});
