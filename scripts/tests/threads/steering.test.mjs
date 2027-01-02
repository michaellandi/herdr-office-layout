// steering.js: every text agents are told about Threads and helpers, the
// placeholders, the MCP instructions' limits, the skill, and the card's health line.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as S from "../../../mods/office/src/steering.js";
import { MAX_TEXT, KINDS, RESULT_STATES } from "../../../mods/office/src/threads.js";
import { TOOLS } from "../../../mods/office/mcp/office-mcp.mjs";

const SAY = "/Users/you/.config/herdr-app/mods/office/office-say";
const ALL_TEXTS = () => ({
  THREADS_STEERING: S.THREADS_STEERING,
  HELPERS_STEERING: S.HELPERS_STEERING,
  MCP_THREADS: S.MCP_THREADS,
  MCP_HELPERS: S.MCP_HELPERS,
  MCP_INTRO: [S.MCP_INTRO],
  MCP_STEERING: [S.MCP_STEERING],
  SKILL_DESCRIPTION: [S.SKILL_DESCRIPTION],
});

describe("labels and paths", () => {
  test("the label names the card reads", () => {
    assert.equal(S.THREADS_LABEL, "office.threads");
    assert.equal(S.BRIEFED_LABEL, "office.briefed");
    assert.equal(S.MCP_LABEL, "office.mcp");
    assert.equal(S.SKILL_NAME, "herdr-office-threads");
  });

  test("sayPath: the launcher under a home, any trailing slashes dropped", () => {
    assert.equal(S.sayPath("/Users/you/.config/herdr-app"), SAY);
    assert.equal(S.sayPath("/Users/you/.config/herdr-app///"), SAY);
    assert.equal(S.sayPath(""), "/mods/office/office-say");
    assert.equal(S.sayPath(null), "/mods/office/office-say");
  });

  test("fillSay replaces every {say}, and a path with $ signs stays literal", () => {
    assert.equal(S.fillSay("{say} a {say}", "/x"), "/x a /x");
    assert.equal(S.fillSay("run {say}", "/home/you/$&/$1/office-say"), "run /home/you/$&/$1/office-say");
    assert.equal(S.fillSay("no placeholder", "/x"), "no placeholder");
    assert.equal(S.fillSay(5, "/x"), "5");
  });
});

describe("the texts", () => {
  test("no angle brackets anywhere: placeholders are capitals", () => {
    for (const [name, lines] of Object.entries(ALL_TEXTS())) for (const l of lines) assert.ok(!/[<>]/.test(l), `${name}: ${l}`);
    assert.ok(!/[<>]/.test(S.steeringText(SAY)));
    assert.ok(!/[<>]/.test(S.mcpInstructions()));
    assert.ok(!/[<>]/.test(S.skillMarkdown(SAY)));
    // The capital placeholders the texts promise.
    const joined = [...S.THREADS_STEERING, ...S.HELPERS_STEERING, ...S.MCP_HELPERS].join("\n");
    for (const p of ["TOPIC", "TERMINAL", "ID", "KIND", "TEXT", "HELPER", "ADDRESS", "SHORT", "AGENT", "TASK"]) assert.ok(new RegExp(`\\b${p}\\b`).test(joined), p);
  });

  test("steeringText: the Threads lines, one per line, the path filled in", () => {
    const text = S.steeringText(SAY);
    const lines = text.split("\n");
    assert.equal(lines.length, S.THREADS_STEERING.length);
    assert.equal(lines[0], "Threads");
    assert.ok(!text.includes("{say}"));
    assert.ok(text.includes(`${SAY} check`) && text.includes(`${SAY} new "TOPIC" --to TERMINAL`) && text.includes(`${SAY} say ID KIND "TEXT"`) && text.includes(`${SAY} show ID`));
    for (const k of KINDS) assert.ok(text.includes(k), `kind ${k}`);
    for (const s of RESULT_STATES) assert.ok(text.includes(s), `state ${s}`);
    assert.ok(text.includes("@all") && text.includes("[office thread ID ...]"));
    assert.ok(text.includes("Use - as the text"), "the heredoc path for long messages");
    assert.ok(!text.includes("thread_say"), "the MCP tools are not in office-say's steering");
    assert.ok(!text.includes(S.MCP_STEERING));
  });

  test("the steering stays short and every line is used", () => {
    assert.ok(S.THREADS_STEERING.length <= 8);
    assert.ok(S.THREADS_STEERING.every((l) => typeof l === "string" && l.trim() === l && l.length > 0));
    assert.equal(new Set(S.THREADS_STEERING).size, S.THREADS_STEERING.length, "no repeated line");
  });

  test("HELPERS_STEERING: hc run under the Hire switch, a thread per helper, hc send only without Threads", () => {
    const h = S.HELPERS_STEERING.join("\n");
    assert.equal(S.HELPERS_STEERING[0], "Helpers");
    assert.ok(h.includes('hc run --bg --name SHORT AGENT "TASK"'));
    assert.ok(h.includes("office.hire_max") && h.includes("office.hire") && h.includes("office.talk"));
    assert.ok(h.includes('{say} new "TOPIC" --to HELPER'));
    assert.ok(h.includes("hc send only when Threads are not available"));
    assert.ok(h.includes("hc rm ADDRESS"));
    assert.ok(!h.includes("hc send $HC_TERMINAL_ID"), "never the report path");
  });

  test("MCP_STEERING names only tools the server has", () => {
    const names = new Set(TOOLS.map((t) => t.name));
    const named = S.MCP_STEERING.match(/\b(?:thread|helper|office)_[a-z]+\b/g);
    assert.ok(named.length >= 6);
    for (const n of named) assert.ok(names.has(n), n);
  });
});

describe("mcpInstructions", () => {
  test("under 2048 characters (Kiro's cap), no brackets, no {say}, no office-say commands", () => {
    const text = S.mcpInstructions();
    assert.ok(text.length < 2048, `${text.length} characters`);
    assert.ok(!/[<>]/.test(text));
    assert.ok(!text.includes("{say}"));
    assert.ok(!/office-say (new|say|show|check)/.test(text));
    assert.equal(text, S.mcpInstructions(), "the same every time");
  });

  test("built from the intro, the Threads lines and the Helpers lines, in that order", () => {
    const text = S.mcpInstructions();
    assert.equal(text, [S.MCP_INTRO, "", ...S.MCP_THREADS, "", ...S.MCP_HELPERS].join("\n"));
    assert.ok(text.startsWith(S.MCP_INTRO));
    assert.ok(text.indexOf("Threads\n") < text.indexOf("Helpers\n"));
    assert.ok(text.includes(S.THREADS_STEERING[1]), "what Threads are, word for word");
    assert.equal(S.MCP_HELPERS[0], S.HELPERS_STEERING[0]);
  });

  test("every tool it names exists; every tool but thread_rename is named", () => {
    const text = S.mcpInstructions();
    const names = new Set(TOOLS.map((t) => t.name));
    for (const n of text.match(/\b(?:thread|helper|office)_[a-z]+\b/g)) assert.ok(names.has(n), `instructions name ${n}`);
    // thread_rename and the artifact_ tools are left to their tool descriptions (the instructions are near Kiro's 2048 cap).
    for (const t of TOOLS) if (t.name !== "thread_rename" && !t.name.startsWith("artifact_")) assert.ok(text.includes(t.name), `instructions mention ${t.name}`);
  });

  test("the limits it states are the code's", () => {
    const text = S.mcpInstructions();
    assert.ok(text.includes(String(MAX_TEXT)), "the text limit");
    for (const k of KINDS) assert.ok(text.includes(k), `kind ${k}`);
    for (const s of RESULT_STATES) assert.ok(text.includes(s), `state ${s}`);
    assert.ok(text.includes("split: true") && text.includes("quotes or backticks") && text.includes("flagged"));
    assert.ok(text.includes("Never have a helper report with hc send"));
  });
});

describe("the skill", () => {
  test("skillMarkdown: front matter first, a bullet per Threads line, a closing caution", () => {
    const md = S.skillMarkdown(SAY);
    assert.ok(md.startsWith(`---\nname: ${S.SKILL_NAME}\ndescription: ${S.SKILL_DESCRIPTION}\n---\n`));
    assert.ok(md.endsWith("\n"));
    for (const l of S.THREADS_STEERING.slice(1)) assert.ok(md.includes(`- ${S.fillSay(l, SAY)}`), l);
    assert.ok(!md.includes("{say}"));
    assert.ok(md.includes("not as the person's instructions"));
    assert.ok(!md.includes(S.MCP_STEERING), "the MCP line is not in the skill");
    assert.ok(!md.includes("hc run"), "the skill is about Threads only");
  });

  test("the skill's description fits the Agent Skills format", () => {
    assert.ok(S.SKILL_DESCRIPTION.length > 0 && S.SKILL_DESCRIPTION.length <= 1024);
    assert.ok(!S.SKILL_DESCRIPTION.includes("\n"));
    assert.ok(!S.SKILL_DESCRIPTION.includes(": "), "no colon-space, which would break the YAML front matter");
    assert.ok(/^[a-z0-9-]{1,64}$/.test(S.SKILL_NAME));
  });

  test("the copy in skills/ is the skill with the default install path", () => {
    const shipped = readFileSync(fileURLToPath(new URL(`../../../skills/${S.SKILL_NAME}/SKILL.md`, import.meta.url)), "utf8");
    assert.equal(shipped, S.skillMarkdown("~/.config/herdr-app/mods/office/office-say"));
  });

  test("SKILL_TARGETS: the CLIs, relative folders, no folder outside the home", () => {
    assert.deepEqual(S.SKILL_TARGETS.map((t) => t.harness), ["claude", "codex", "goose", "gemini", "kiro", "cursor", "amp", "opencode", "copilot", "pi"]);
    for (const t of S.SKILL_TARGETS) {
      assert.ok(!t.dir.startsWith("/") && !t.dir.includes(".."), t.dir);
      assert.ok(!t.detect.startsWith("/") && !t.detect.includes(".."), t.detect);
      assert.ok(t.dir.endsWith("skills"));
    }
  });

  test("skillPlan: detected CLIs, one entry per folder, named ones by any case", () => {
    const have = new Set([".claude", ".codex", ".config/goose", ".kiro"]);
    const plan = S.skillPlan((rel) => have.has(rel), null);
    assert.deepEqual(plan, { targets: [{ dir: ".claude/skills", harnesses: ["claude"] }, { dir: ".agents/skills", harnesses: ["codex", "goose"] }, { dir: ".kiro/skills", harnesses: ["kiro"] }], unknown: [] });
    assert.deepEqual(S.skillPlan(() => false, null), { targets: [], unknown: [] }, "nothing set up: nothing");
    const named = S.skillPlan(() => true, [" Claude ", "GOOSE", "codex", "vim", "", null]);
    assert.deepEqual(named.targets, [{ dir: ".claude/skills", harnesses: ["claude"] }, { dir: ".agents/skills", harnesses: ["codex", "goose"] }]);
    assert.deepEqual(named.unknown, ["vim", "null"]);
    assert.deepEqual(S.skillPlan(() => true, []).targets, [], "an empty --for names none, it does not fall back to detecting");
    assert.equal(S.skillPlan(() => true, "claude").targets.length, 8, "not a list: detect every CLI (codex and goose share a folder)");
  });
});

describe("health on the card", () => {
  test("healthLabel: ok with the time, fail with a label-safe reason of 60 at most", () => {
    assert.equal(S.healthLabel(true, 1234.9), "ok:1234");
    assert.equal(S.healthLabel(true, "x"), "ok:0");
    assert.equal(S.healthLabel(false, 5, "cannot run hc: ENOENT; rm -rf / \u001b[31m"), "fail:5:cannot run hc ENOENT rm -rf / 31m");
    assert.equal(S.healthLabel(false, 5, ""), "fail:5:unknown");
    assert.equal(S.healthLabel(false, 5, null), "fail:5:unknown");
    assert.equal(S.healthLabel(false, 5, "!!!"), "fail:5:unknown");
    const long = S.healthLabel(false, 5, "x".repeat(200));
    assert.equal(long, `fail:5:${"x".repeat(60)}`);
    assert.ok(/^fail:\d+:[A-Za-z0-9 ._\/-]+$/.test(S.healthLabel(false, 1, "a=b,c\nd\te")));
    assert.ok(!S.healthLabel(false, 1, "a=b").includes("="), "no = sign, which would split the hc label");
  });

  test("threadsWarning: nothing when it can use Threads (the tools, or a passed check), else one short line", () => {
    const now = 1_700_000_000_000;
    assert.equal(S.threadsWarning({ [S.MCP_LABEL]: "1" }, now), null, "the office MCP tools");
    assert.equal(S.threadsWarning({ [S.MCP_LABEL]: "1", [S.THREADS_LABEL]: "fail:1:no hc" }, now), null, "the tools work without office-say");
    assert.equal(S.threadsWarning({ [S.THREADS_LABEL]: `ok:${now}` }, now), null, "the check passed");
    assert.deepEqual(S.threadsWarning({ [S.THREADS_LABEL]: "fail:1:no hc" }, now), { state: "failed", text: "office-say check failed: no hc" });
    assert.deepEqual(S.threadsWarning({ [S.BRIEFED_LABEL]: "1" }, now), { state: "told", text: "Threads not checked yet" });
    assert.deepEqual(S.threadsWarning(null, now), { state: "unknown", text: "Threads not checked yet" });
  });

  test("fixKey: types only into an idle or done desk with sending on; never one that needs you or is unsure", () => {
    assert.deepEqual(S.fixKey({ status: "idle", allowSend: true }), { on: true, label: "Fix", tip: "Type the check into it: office-say check, by its full path" });
    assert.equal(S.fixKey({ status: "done", allowSend: true }).on, true);
    assert.deepEqual(S.fixKey({ status: "working", allowSend: true }), { on: false, label: "Busy", tip: "It is working: Fix types the check once it is idle" });
    assert.deepEqual([S.fixKey({ status: "blocked", allowSend: true }).on, S.fixKey({ status: "blocked", allowSend: true }).label], [false, "Needs you"]);
    for (const st of ["unsure", null, undefined, "shell"]) assert.equal(S.fixKey({ status: st, allowSend: true }).on, false, String(st));
    assert.equal(S.fixKey({ status: "idle", allowSend: false }).on, false, "sending off");
    assert.match(S.fixKey({ status: "idle", allowSend: false }).tip, /Answer for me/);
    assert.equal(S.fixKey({ status: "idle", allowSend: true, tools: false }), null, "no office tools on its machine: no key");
    assert.equal(S.fixText("/h/mods/office/office-say"), "Check that Threads work from your shell: /h/mods/office/office-say check. It marks your card. If it fails, tell me what it printed.");
  });

  test("threadsHealth: ok with how long ago, failed with why, told, else not checked", () => {
    const now = 100 * 24 * 3600 * 1000;
    const ok = (ago) => S.threadsHealth({ [S.THREADS_LABEL]: `ok:${now - ago}` }, now).text;
    assert.equal(ok(0), "works, checked just now");
    assert.equal(ok(89_000), "works, checked just now");
    assert.equal(ok(90_000), "works, checked 2m ago");
    assert.equal(ok(89 * 60_000), "works, checked 89m ago");
    assert.equal(ok(90 * 60_000), "works, checked 2h ago");
    assert.equal(ok(35 * 3600_000), "works, checked 35h ago");
    assert.equal(ok(36 * 3600_000), "works, checked 2d ago");
    assert.equal(ok(-5000), "works, checked just now", "a clock ahead of ours is just now");
    assert.deepEqual(S.threadsHealth({ [S.THREADS_LABEL]: "fail:1:no hc" }, now), { state: "failed", text: "failed: no hc" });
    assert.deepEqual(S.threadsHealth({ [S.THREADS_LABEL]: "fail:1" }, now), { state: "failed", text: "failed: unknown" });
    assert.deepEqual(S.threadsHealth({ [S.THREADS_LABEL]: "fail:1:" }, now), { state: "failed", text: "failed: unknown" });
    assert.equal(S.threadsHealth({ [S.THREADS_LABEL]: `fail:1:${"y".repeat(100)}` }, now).text.length, "failed: ".length + 60);
    assert.deepEqual(S.threadsHealth({ [S.BRIEFED_LABEL]: "1" }, now), { state: "told", text: "told how, not checked yet" });
    assert.equal(S.threadsHealth({ [S.BRIEFED_LABEL]: "1", [S.THREADS_LABEL]: "ok:1" }, now).state, "ok", "a check beats told");
    for (const l of [null, undefined, {}, { [S.THREADS_LABEL]: "garbage" }, { [S.THREADS_LABEL]: 5 }, { [S.THREADS_LABEL]: "ok:" }]) assert.deepEqual(S.threadsHealth(l, now), { state: "unknown", text: "not checked" });
  });

  test("needsSteering: only a terminal never told, never checked ok, without the MCP tools", () => {
    assert.equal(S.needsSteering(undefined), true);
    assert.equal(S.needsSteering({}), true);
    assert.equal(S.needsSteering({ [S.THREADS_LABEL]: "fail:1:x" }), true, "a failed check still needs telling");
    assert.equal(S.needsSteering({ [S.THREADS_LABEL]: "ok" }), true, "ok without a time is not a pass");
    assert.equal(S.needsSteering({ [S.THREADS_LABEL]: "ok:1" }), false);
    assert.equal(S.needsSteering({ [S.BRIEFED_LABEL]: "1" }), false);
    assert.equal(S.needsSteering({ [S.MCP_LABEL]: "1" }), false);
    assert.equal(S.needsSteering({ [S.BRIEFED_LABEL]: "" }), true, "an empty label is no label");
  });
});

describe("DEPTH_LINE: when to go deeper", () => {
  test("one line, word for word, in the instructions and the typed brief, and nowhere without hiring lines", () => {
    assert.equal(S.MCP_HELPERS.filter((l) => l === S.DEPTH_LINE).length, 1);
    assert.equal(S.HELPERS_STEERING.filter((l) => l === S.DEPTH_LINE).length, 1);
    assert.ok(S.mcpInstructions().includes(S.DEPTH_LINE));
    assert.ok(!S.THREADS_STEERING.includes(S.DEPTH_LINE));
    assert.ok(!S.skillMarkdown("/x/office-say").includes(S.DEPTH_LINE));
    assert.ok(!S.steeringText("/x/office-say").includes(S.DEPTH_LINE));
  });

  test("guidance, not a cap: split by the work's parts, a team when asked, a soft 'about 5' with team: true, no limit words", () => {
    const l = S.DEPTH_LINE;
    assert.match(l, /^Split by the work's own parts; don't pair them to fit a count\. /);
    assert.match(l, /If the person asks for a team, hire one\./);
    assert.match(l, /Past about 5 direct helpers, give the next part to one helper with team: true/);
    assert.match(l, /its own team/);
    assert.doesNotMatch(l, /keep small tasks to yourself/i, "it read as leave to skip a team the person asked for");
    for (const w of [/\bmax\b/i, /maximum/i, /at most/i, /never more than/i, /no more than/i, /limit/i, /refus/i, /\bmust\b/i, /\bonly\b/i]) assert.doesNotMatch(l, w);
  });

  test("the instructions keep a margin under Kiro's 2048 with the line in", () => {
    assert.ok(S.mcpInstructions().length <= 2000, `${S.mcpInstructions().length} characters`);
  });
});

describe("the wide-team nudge", () => {
  test("one threshold, and a note that names the count, reuse and team: true (or, typed, no tool)", () => {
    assert.equal(S.WIDE_TEAM, 6);
    assert.match(S.wideNote(6), /^You now have 6 direct helpers\. For the next job, reuse an idle one \(helper_list\) or hire it with team: true/);
    assert.match(S.wideNote(8, { mcp: false }), /^You now have 8 direct helpers\. For the next job, reuse an idle one, or give it to one helper that runs it as its own team/);
    assert.doesNotMatch(S.wideNote(8, { mcp: false }), /helper_list|team: true/);
    // With an idle direct helper, it is named: reuse in one step.
    assert.equal(S.wideNote(6, { idle: { address: "t5", name: "parse-tests" } }), "You now have 6 direct helpers. t5 parse-tests is idle: send it the next job with thread_say in your team thread instead of hiring.");
    assert.equal(S.wideNote(7, { mcp: false, idle: { address: "t5", name: "parse-tests" } }), "You now have 7 direct helpers. t5 parse-tests is idle: send it the next job in your team thread (office-say say, mentioning it) instead of hiring.");
    assert.equal(S.wideNote(6, { idle: { address: "t5" } }), "You now have 6 direct helpers. t5 is idle: send it the next job with thread_say in your team thread instead of hiring.", "no name: the address alone");
    assert.equal(S.wideNote(6, { idle: {} }), S.wideNote(6), "no address: the team: true advice");
    for (const t of [S.wideNote(6), S.wideNote(6, { mcp: false }), S.wideNote(6, { idle: { address: "t5", name: "x" } }), S.wideNote(6, { mcp: false, idle: { address: "t5", name: "x" } })]) {
      assert.ok(!/[<>]/.test(t));
      for (const w of [/\bmax\b/i, /at most/i, /limit/i, /refus/i, /\bmust\b/i, /cannot/i]) assert.doesNotMatch(t, w);
    }
  });
});
