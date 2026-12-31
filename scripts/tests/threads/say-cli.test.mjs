// office-say as a program against the fake core: every command, its refusals,
// --split, --dry-run, the sender rule, first contact, the footer, Talk flags,
// and the document-name guard.
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakeCore, say, threadValue, LAUNCHER, SAY } from "./fixtures.mjs";
import { steeringText, skillMarkdown, SKILL_NAME } from "../../../mods/office/src/steering.js";

const cores = [];
const core = (o) => { const c = fakeCore(o); cores.push(c); return c; };
after(async () => { for (const c of cores) await c.cleanup(); });
const withThread = (over = {}, o = {}) => core({ ...o, docs: { "office.thread.th-test0001": { value: threadValue(over), version: 1 }, "office.threads": { value: { ids: ["th-test0001"] }, version: 1 }, ...(o.docs || {}) } });
const ok = (r) => { assert.equal(r.status, 0, `exit ${r.status}: ${r.stdout}${r.stderr}`); return r; };
const bad = (r, re) => { assert.equal(r.status, 1, `exit ${r.status}: ${r.stdout}${r.stderr}`); assert.match(r.stderr, re); return r; };

describe("commands and help", () => {
  test("no command prints the usage and exits 0; an unknown one exits 2", () => {
    const c = core();
    const r = ok(say(c, "t1", []));
    assert.match(r.stdout, /^usage: office-say new\|say\|rename\|owner\|show\|rm\|rejoin\|kiro-claim\|remote-copy\|check\|help/);
    const u = say(c, "t1", ["shout"]);
    assert.equal(u.status, 2);
    assert.match(u.stdout, /^usage:/);
  });

  test("help is the steering with the launcher's path; skill is the SKILL.md", () => {
    const c = core();
    const h = ok(say(c, "t1", ["help"]));
    assert.equal(h.stdout, `${steeringText(LAUNCHER)}\n\nAll commands: the top of ${SAY}\n`);
    const s = ok(say(c, "t1", ["skill"]));
    assert.equal(s.stdout, skillMarkdown(LAUNCHER));
    assert.deepEqual(c.calls(), [], "help and skill ask hc nothing");
  });

  test("through the launcher with HC_BIN set, the stand-in is used", () => {
    const c = core();
    // The real spawn path: no OFFICE_HC_TRANSPORT, so every hc call starts the wrapper.
    const r = ok(say(c, "t1", ["new", "Via the launcher", "--to", "ada"], { launcher: true, env: { OFFICE_HC_TRANSPORT: undefined } }));
    assert.match(r.stdout.trim(), /^th-[0-9a-z]+$/);
    assert.ok(c.calls().length > 0);
  });
});

describe("the sender", () => {
  test("no HC_TERMINAL_ID and no --from from a script: refused, nothing written", () => {
    const c = core();
    bad(say(c, "", ["new", "Anon", "--to", "t2"]), /cannot tell who is sending: \$HC_TERMINAL_ID is not set/);
    bad(say(c, "", ["say", "th-test0001", "note", "hi"]), /Pass --from/);
    bad(say(c, "", ["rename", "th-test0001", "x"]), /HC_TERMINAL_ID/);
    assert.equal(c.thread("th-test0001"), null);
    assert.equal(c.index().length, 0);
  });

  test("--from overrides HC_TERMINAL_ID, and --from you is the person", () => {
    const c = withThread();
    ok(say(c, "t1", ["say", "th-test0001", "note", "from bo", "--from", "t3", "--quiet"]));
    ok(say(c, "", ["say", "th-test0001", "note", "from me", "--from", "you", "--quiet"]));
    assert.deepEqual(c.thread("th-test0001").messages.map((m) => m.from), ["t3", "you"]);
  });
});

describe("new", () => {
  test("prints the id, owned by the sender, members by address", () => {
    const c = core();
    const id = ok(say(c, "t1", ["new", "Port the parser", "--to", "ada", "--to", "t3"])).stdout.trim();
    const t = c.thread(id);
    assert.equal(t.topic, "Port the parser");
    assert.equal(t.from, "t1");
    assert.deepEqual(t.members, ["t1", "t2", "t3"]);
    assert.deepEqual(c.index(), [id]);
    assert.deepEqual(c.sent(), [], "new delivers nothing by itself");
  });

  test("no topic is a usage error", () => {
    bad(say(core(), "t1", ["new"]), /usage: office-say new/);
  });

  test("a blank topic is not stored as blank", { todo: "bug: office-say new '   ' stores the topic as three spaces (makeThread keeps it; the MCP server trims and refuses)" }, () => {
    const c = core();
    const r = say(c, "t1", ["new", "   "]);
    if (r.status === 0) assert.notEqual(c.thread(r.stdout.trim()).topic.trim(), "");
  });

  test("a topic over 200 characters is cut to 200", () => {
    const c = core();
    const id = ok(say(c, "t1", ["new", "x".repeat(300)])).stdout.trim();
    assert.equal(c.thread(id).topic.length, 200);
  });
});

describe("say", () => {
  test("usage: a valid id, a known kind, some text; --state only from the list", () => {
    const c = withThread();
    for (const args of [["say"], ["say", "BAD ID", "note", "x"], ["say", "th-test0001", "shout", "x"], ["say", "th-test0001", "note"]]) bad(say(c, "t1", args), /usage: office-say say <id> <ask\|question\|answer\|status\|note\|result>/);
    bad(say(c, "t1", ["say", "th-test0001", "result", "x", "--state", "meh"]), /--state is one of done, failed, blocked/);
    assert.equal(c.thread("th-test0001").messages.length, 0);
  });

  test("the owner gets a helper's reply, with the head, the footer and the launcher", async () => {
    const c = withThread();
    const r = ok(say(c, "t2", ["say", "th-test0001", "status", "half", "done"]));
    assert.equal(r.stdout, "delivering to t1\n");
    const [s] = await c.settle(1);
    assert.equal(s.to, "t1");
    assert.ok(s.text.startsWith('[office thread th-test0001 "Port the parser"] status from t2: half done\n'));
    assert.ok(s.text.includes(`Reply with: ${LAUNCHER} say th-test0001 <answer|status|result> "..."`));
    const m = c.thread("th-test0001").messages[0];
    assert.deepEqual({ from: m.from, kind: m.kind, text: m.text, name: m.name, helper: m.helper }, { from: "t2", kind: "status", text: "half done", name: "ada", helper: true });
  });

  test("- reads the text from stdin, line endings made \\n and trimmed", () => {
    const c = withThread();
    ok(say(c, "t2", ["say", "th-test0001", "note", "-", "--quiet"], { input: "\n  first line\r\nsecond\rthird\n\n" }));
    assert.equal(c.thread("th-test0001").messages[0].text, "first line\nsecond\nthird");
    bad(say(c, "t2", ["say", "th-test0001", "note", "-"], { input: "  \n\n" }), /empty message/);
  });

  test("only - reads stdin: two words with a dash are text", () => {
    const c = withThread();
    ok(say(c, "t2", ["say", "th-test0001", "note", "-", "x", "--quiet"]));
    assert.equal(c.thread("th-test0001").messages[0].text, "- x");
  });

  test("4000 characters is stored whole; 4001 is refused with a hint about --split", () => {
    const c = withThread();
    ok(say(c, "t2", ["say", "th-test0001", "note", "y".repeat(4000), "--quiet"]));
    const r = bad(say(c, "t2", ["say", "th-test0001", "note", "-", "--quiet"], { input: "z".repeat(4001) }), /the text is 4001 characters and the limit is 4000; nothing was sent: shorten it, or add --split/);
    assert.ok(r);
    const msgs = c.thread("th-test0001").messages;
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].text.length, 4000);
  });

  test("--split: numbered parts; a result's state and the links go with the last", async () => {
    const c = withThread();
    const text = Array.from({ length: 100 }, (_, i) => `line ${i} ${"z".repeat(70)}`).join("\n");
    const r = ok(say(c, "t2", ["say", "th-test0001", "result", "-", "--state", "failed", "--link", "https://example.com/log", "--split"], { input: text }));
    const msgs = c.thread("th-test0001").messages;
    const n = msgs.length;
    assert.ok(n >= 2, `${n} parts`);
    assert.deepEqual(msgs.map((m) => m.kind), [...Array(n - 1).fill("status"), "result"]);
    assert.equal(msgs[n - 1].state, "failed");
    assert.deepEqual(msgs.map((m) => m.links || null), [...Array(n - 1).fill(null), ["https://example.com/log"]]);
    msgs.forEach((m, i) => assert.ok(m.text.endsWith(`\n(${i + 1}/${n})`) && m.text.length <= 4000));
    assert.equal(msgs.map((m) => m.text.replace(/\n\(\d+\/\d+\)$/, "")).join("\n"), text);
    assert.equal(r.stdout.trim().split("\n").length, n, "one delivery line per part");
    await c.settle(n);
  });

  test("--split on text that fits sends it once, unmarked", () => {
    const c = withThread();
    ok(say(c, "t2", ["say", "th-test0001", "note", "short", "--split", "--quiet"]));
    assert.equal(c.thread("th-test0001").messages[0].text, "short");
  });

  test("--split still refuses a message that is only spaces", { todo: "bug: with --split the empty check is skipped, so office-say say ID note '   ' --split posts a blank message (without --split it is refused)" }, () => {
    const c = withThread();
    say(c, "t2", ["say", "th-test0001", "note", "   ", "--split", "--quiet"]);
    assert.equal(c.thread("th-test0001").messages.length, 0);
  });

  test("--quiet saves without delivering; --wait reports each send; --all reaches every member", async () => {
    const c = withThread({ members: ["t1", "t2", "t3", "t5"] });
    assert.equal(ok(say(c, "t2", ["say", "th-test0001", "note", "saved only", "--quiet"])).stdout, "");
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(c.sent(), []);
    assert.equal(ok(say(c, "t2", ["say", "th-test0001", "note", "wait for it", "--wait"])).stdout, "t1: delivered\n");
    assert.equal(ok(say(c, "t2", ["say", "th-test0001", "note", "everyone", "--all", "--wait"])).stdout, "t1: delivered\nt3: delivered\nt5: delivered\n");
    assert.equal(ok(say(c, "t1", ["say", "th-test0001", "note", "@all stop", "--wait"])).stdout, "t2: delivered\nt3: delivered\nt5: delivered\n");
  });

  test("--wait with hc failing says not delivered, and the message is still stored", () => {
    const c = withThread();
    const r = ok(say(c, "t2", ["say", "th-test0001", "note", "hi", "--wait"], { env: { FAKE_HC_MODE: "sendfail" } }));
    assert.equal(r.stdout, "t1: not delivered (a half-typed draft is in the way)\n");
    assert.equal(c.thread("th-test0001").messages.length, 1);
  });

  test("mentions: live ones join and get it, gone ones are printed and stay text", () => {
    const c = withThread();
    const r = ok(say(c, "t1", ["say", "th-test0001", "ask", "@bo and @ghost and @api, see `@gus`", "--wait"]));
    assert.equal(r.stdout, "no terminal @ghost\nno terminal @api\nt3: delivered\n");
    const t = c.thread("th-test0001");
    assert.deepEqual(t.members, ["t1", "t2", "t3"]);
  });

  test("Talk: a mention outside it is delivered and flagged on the message", () => {
    const c = withThread({ members: ["t7"], from: "t7" });
    const r = ok(say(c, "t7", ["say", "th-test0001", "note", "@lead look", "--wait"]));
    assert.equal(r.stdout, "t1: delivered\n");
    assert.deepEqual(c.thread("th-test0001").messages[0].flags, ["@lead: outside office.talk=off"]);
  });

  test("Talk default comes from office.settings", () => {
    const c = withThread({ members: ["t2"], from: "t2" }, { shared: { "office.talkDefault": "off" } });
    ok(say(c, "t2", ["say", "th-test0001", "note", "@bo hi", "--quiet"]));
    assert.deepEqual(c.thread("th-test0001").messages[0].flags, ["@bo: outside office.talk=off"], "siblings under Talk off");
  });

  test("first contact: the steering once, then the label stops it", () => {
    const c = withThread();
    ok(say(c, "t1", ["say", "th-test0001", "ask", "@bo first", "--wait"]));
    ok(say(c, "t1", ["say", "th-test0001", "ask", "@bo second", "--wait"]));
    ok(say(c, "t1", ["say", "th-test0001", "ask", "@fen @scout hi", "--wait"]));
    const s = c.sent();
    assert.ok(s[0].text.includes("This is the Herdr office layout's Threads") && s[0].text.includes(`${LAUNCHER} check`));
    assert.ok(!s[1].text.includes("This is the Herdr office layout's Threads"));
    assert.deepEqual(s.slice(2).map((x) => [x.to, x.text.includes("This is the Herdr office layout's Threads")]), [["t8", false], ["t9", false]], "office.mcp and a passing check are told already");
    assert.ok(c.labels().t3["office.briefed"]);
    assert.equal(c.labels().t8, undefined);
  });

  test("an unknown id brings the thread back, owned by the helper's parent", () => {
    const c = core();
    ok(say(c, "t4", ["say", "th-test0042", "result", "done", "--state", "done", "--quiet"]));
    const t = c.thread("th-test0042");
    assert.equal(t.topic, "th-test0042");
    assert.equal(t.from, "t2", "cass's parent is ada");
    assert.deepEqual(c.index(), ["th-test0042"]);
  });

  test("a valid id too long for a document name", { todo: "bug: ids of 19 to 41 characters pass validId, and office-say then fails with 'not a core document name' instead of a usage error" }, () => {
    const c = core();
    const r = say(c, "t1", ["say", "a".repeat(30), "note", "hi", "--quiet"]);
    assert.match(r.stderr, /usage/);
  });

  test("a person's message reaches coordinators, not helpers", () => {
    const c = withThread({ members: ["t1", "t2", "t3", "t5"] });
    assert.equal(ok(say(c, "", ["say", "th-test0001", "note", "how is it going", "--from", "you", "--wait"])).stdout, "t1: delivered\nt5: delivered\n");
  });
});

describe("rename, owner, show and rm", () => {
  test("rename: a new topic, a note for every member", () => {
    const c = withThread({ members: ["t1", "t2", "t3"] });
    const r = ok(say(c, "t2", ["rename", "th-test0001", "Parser", "ported", "--wait"]));
    assert.equal(r.stdout, 'th-test0001 is now "Parser ported"\nt1: delivered\nt3: delivered\n');
    assert.equal(c.thread("th-test0001").topic, "Parser ported");
    bad(say(c, "t2", ["rename", "th-test0404", "x"]), /no thread th-test0404/);
    bad(say(c, "t2", ["rename", "th-test0001"]), /usage: office-say rename/);
    bad(say(c, "t2", ["rename", "th-test0001", "   "]), /the new topic is empty/);
  });

  test("rename cuts a long topic to 80", () => {
    const c = withThread();
    ok(say(c, "t1", ["rename", "th-test0001", "x".repeat(120), "--quiet"]));
    assert.equal(c.thread("th-test0001").topic.length, 80);
  });

  test("owner: by name, a note for every member", () => {
    const c = withThread({ members: ["t1", "t2"] });
    const r = ok(say(c, "t1", ["owner", "th-test0001", "dev", "--wait"]));
    assert.equal(r.stdout, "th-test0001 is now owned by t5\nt2: delivered\nt5: delivered\n");
    assert.equal(c.thread("th-test0001").from, "t5");
    bad(say(c, "t1", ["owner", "th-test0001"]), /usage: office-say owner/);
    bad(say(c, "t1", ["owner", "th-test0404", "t5"]), /no thread th-test0404/);
  });

  test("owner refuses a name that is no live terminal", { todo: "bug: office-say owner ID ghost makes the text 'ghost' the owner (thread_owner refuses unknown_mention), so replies reach nobody" }, () => {
    const c = withThread();
    const r = say(c, "t1", ["owner", "th-test0001", "ghost", "--quiet"]);
    assert.equal(r.status, 1);
    assert.equal(c.thread("th-test0001").from, "t1");
  });

  test("show: the list, one thread with flags and links, nothing for an unknown id", () => {
    const msgs = [
      { from: "t1", kind: "ask", text: "go", at: Date.UTC(2026, 0, 1, 12) },
      { from: "t2", kind: "note", text: "@dev hi", at: Date.UTC(2026, 0, 1, 12, 5), flags: ["@dev: outside office.talk=family"] },
      { from: "t2", kind: "result", state: "done", text: "done", at: Date.UTC(2026, 0, 1, 12, 9), links: ["https://example.com/pr/1"] },
    ];
    const c = withThread({ messages: msgs }, { docs: { "office.thread.th-test0002": { value: threadValue({ id: "th-test0002", topic: "Docs", members: ["t5"] }), version: 1 }, "office.threads": { value: { ids: ["th-test0001", "th-test0002", "th-gone"] }, version: 1 } } });
    const list = ok(say(c, "t1", ["show"])).stdout;
    assert.equal(list, "th-test0001  [done]  Port the parser  (t1, t2)\nth-test0002  [open]  Docs  (t5)\n");
    const one = ok(say(c, "t1", ["show", "th-test0001"])).stdout.split("\n");
    assert.equal(one[0], "th-test0001  [done]  Port the parser  (t1, t2)");
    assert.match(one[1], /^ {2}.+ {2}t1 ask: go$/);
    assert.match(one[2], /t2 note: @dev hi {2}\[flagged: @dev: outside office.talk=family\]$/);
    assert.match(one[3], /t2 result\/done: done {2}https:\/\/example.com\/pr\/1$/);
    assert.equal(ok(say(c, "t1", ["show", "th-test0404"])).stdout, "");
    assert.equal(ok(say(core(), "t1", ["show"])).stdout, "", "no threads, no output");
  });

  test("show refuses an id that is no document name, before asking hc", () => {
    const c = core();
    bad(say(c, "t1", ["show", "../etc"]), /not a core document name: office.thread...\/etc/);
    assert.deepEqual(c.docNames(), []);
  });

  test("rm: gone from the index; a later say brings it back", () => {
    const c = withThread();
    assert.equal(ok(say(c, "t1", ["rm", "th-test0001"])).stdout, "removed th-test0001\n");
    assert.equal(c.thread("th-test0001"), null);
    assert.deepEqual(c.index(), []);
    bad(say(c, "t1", ["rm", "NOPE"]), /usage: office-say rm/);
    ok(say(c, "t1", ["say", "th-test0001", "note", "back", "--quiet"]));
    assert.equal(c.thread("th-test0001").topic, "th-test0001");
  });

  test("demo and demo-clear add and remove the made-up threads only", () => {
    const c = withThread();
    const r = ok(say(c, "t1", ["demo"]));
    assert.match(r.stdout, /^wrote \d+ demo threads/);
    const ids = c.index();
    assert.ok(ids.includes("th-test0001") && ids.some((i) => i.startsWith("demo-")));
    for (const id of ids) assert.ok(c.thread(id), id);
    ok(say(c, "t1", ["demo-clear"]));
    assert.deepEqual(c.index(), ["th-test0001"]);
    assert.ok(c.thread("th-test0001"));
    assert.deepEqual(c.sent(), [], "the demo delivers nothing");
  });

  test("demo writes the number of threads the docs promise", { todo: "bug: docs/details.md says demo adds three made-up threads; it writes four (demo-docs-limits is the fourth)" }, () => {
    const c = core();
    assert.match(ok(say(c, "t1", ["demo"])).stdout, /^wrote 3 demo threads/);
  });
});

describe("check", () => {
  test("ok: labels the card and says how many threads exist", () => {
    const c = withThread();
    const r = ok(say(c, "t2", ["check"]));
    assert.match(r.stdout, new RegExp(`^node v\\d+.*, office-say at ${LAUNCHER.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\n`));
    assert.match(r.stdout, /office-say check: ok\. You are t2; 1 thread/);
    assert.match(c.labels().t2["office.threads"], /^ok:\d+$/);
  });

  test("check's count reads as English for one thread", { todo: "bug: office-say check prints '1 thread exist' (should be 'exists')" }, () => {
    const c = withThread();
    assert.match(ok(say(c, "t2", ["check"])).stdout, /1 thread exists\./);
  });

  test("each failure exits 1, says why, and labels the card when it can", () => {
    const c = core();
    let r = say(c, "", ["check"]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /FAILED: HC_TERMINAL_ID is not set/);
    r = say(c, "t2", ["check"], { env: { FAKE_HC_MODE: "noversion" } });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /FAILED: cannot run .*hc\.mjs: broken install/);
    r = say(c, "t2", ["check"], { env: { FAKE_HC_MODE: "nodocs" } });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /FAILED: cannot reach herdr-core documents \(a sandbox may block its socket\): refused/);
    assert.match(c.labels().t2["office.threads"], /^fail:\d+:cannot reach herdr-core documents/);
    r = say(c, "t10", ["check"]);
    assert.match(r.stdout, /FAILED: t10 is not a live terminal/);
    r = say(c, "", ["check", "--from", "t3"]);
    assert.equal(r.status, 0, "--from checks another address");
    // A missing hc is the real spawn path: no OFFICE_HC_TRANSPORT, so HC_BIN is what runs.
    r = say(c, "t2", ["check"], { env: { HC_BIN: join(c.dir, "no-such-hc"), OFFICE_HC_TRANSPORT: undefined } });
    assert.match(r.stdout, /FAILED: cannot run .*no-such-hc: ENOENT/);
  });
});

describe("install-skill and uninstall-skill", () => {
  test("--dry-run writes nothing; install writes only for CLIs set up in this home; uninstall removes only ours", () => {
    const c = core();
    const home = join(c.dir, "home");
    mkdirSync(join(home, ".claude"));
    mkdirSync(join(home, ".codex"));
    let r = ok(say(c, "t1", ["install-skill", "--dry-run"]));
    assert.equal(r.stdout, `would write ${home}/.claude/skills/${SKILL_NAME}/SKILL.md (claude)\nwould write ${home}/.agents/skills/${SKILL_NAME}/SKILL.md (codex)\n`);
    assert.ok(!existsSync(join(home, ".claude/skills")));
    ok(say(c, "t1", ["install-skill"]));
    const a = join(home, ".claude/skills", SKILL_NAME, "SKILL.md");
    assert.equal(readFileSync(a, "utf8"), skillMarkdown(LAUNCHER));
    r = ok(say(c, "t1", ["uninstall-skill", "--dry-run"]));
    assert.match(r.stdout, /would remove/);
    assert.ok(existsSync(a));
    ok(say(c, "t1", ["uninstall-skill"]));
    assert.ok(!existsSync(join(home, ".claude/skills", SKILL_NAME)), "the empty folder goes too");
    assert.ok(existsSync(join(home, ".claude/skills")), "but not the CLI's skills folder");
  });

  test("--for names CLIs; unknown ones are listed; another skill by that name is left alone", () => {
    const c = core();
    const home = join(c.dir, "home");
    const other = join(home, ".kiro/skills", SKILL_NAME, "SKILL.md");
    mkdirSync(join(home, ".kiro/skills", SKILL_NAME), { recursive: true });
    writeFileSync(other, "---\nname: something-else\n---\n");
    const r = ok(say(c, "t1", ["install-skill", "--for", "kiro,vim"]));
    assert.match(r.stdout, /^unknown agent CLI "vim"/);
    assert.match(r.stdout, /skipped .*: a different skill is there/);
    assert.equal(readFileSync(other, "utf8"), "---\nname: something-else\n---\n");
    ok(say(c, "t1", ["uninstall-skill", "--for", "kiro"]));
    assert.ok(existsSync(other), "uninstall leaves it too");
    assert.match(ok(say(core(), "t1", ["install-skill"])).stdout, /no agent CLI folders found; name them with --for/);
  });
});

describe("the document-name guard", () => {
  test("a whole session of commands asks hc only for names it accepts", () => {
    const c = core();
    const id = ok(say(c, "t1", ["new", "Guard", "--to", "ada"])).stdout.trim();
    ok(say(c, "t2", ["say", id, "status", "@bo hi", "--quiet"]));
    ok(say(c, "t1", ["rename", id, "Guarded", "--quiet"]));
    ok(say(c, "t1", ["owner", id, "t3", "--quiet"]));
    ok(say(c, "t1", ["show", id]));
    ok(say(c, "t1", ["show"]));
    ok(say(c, "t1", ["check"]));
    ok(say(c, "t1", ["rm", id]));
    const names = c.docNames();
    assert.ok(names.includes("office.threads") && names.includes(`office.thread.${id}`) && names.includes("office.settings"));
    for (const n of names) assert.ok(/^[a-z0-9._-]{1,32}$/.test(n), n);
  });
});
