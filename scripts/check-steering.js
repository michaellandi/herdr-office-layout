// Threads steering (mods/office/src/steering.js) and the office-say commands that
// carry it: the first-contact brief, check, the sender rule and the skill
// installer. office-say runs for real against a stand-in for hc that keeps
// documents, labels and sends in a JSON file, so no Herdr is needed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, chmodSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  THREADS_STEERING, steeringText, skillMarkdown, skillPlan, healthLabel, threadsHealth, needsSteering, sayPath,
  SKILL_NAME, SKILL_DESCRIPTION, THREADS_LABEL, BRIEFED_LABEL,
} from "../mods/office/src/steering.js";
import { briefText } from "../mods/office/src/brief.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// One source: the brief, help and the skill all carry the same lines.
{
  const say = "/h/.config/herdr-app/mods/office/office-say";
  assert.equal(sayPath("/h/.config/herdr-app/"), say);
  assert.ok(THREADS_STEERING.length <= 8, "the steering stays short");
  const text = steeringText(say);
  assert.ok(!text.includes("{say}"));
  for (const word of [" check", " new ", " say ", " show", "@all", "[office thread"]) assert.ok(text.includes(word), word);
  const brief = briefText(say);
  for (const l of THREADS_STEERING.slice(1)) assert.ok(brief.includes(l.split("{say}").join(say)), "the brief carries every line");
  assert.ok(/not from another agent/.test(brief), "the brief says who it is from");
  const skill = skillMarkdown(say);
  assert.ok(skill.startsWith(`---\nname: ${SKILL_NAME}\ndescription: `), "front matter first");
  assert.ok(SKILL_DESCRIPTION.length <= 1024 && !SKILL_DESCRIPTION.includes("\n"));
  assert.ok(/^[a-z0-9-]+$/.test(SKILL_NAME));
  for (const l of THREADS_STEERING.slice(1)) assert.ok(skill.includes(l.split("{say}").join(say)), "the skill carries every line");
  // The copy in the repo is the same skill with the default install path.
  const shipped = readFileSync(join(root, "skills", SKILL_NAME, "SKILL.md"), "utf8");
  assert.equal(shipped, skillMarkdown("~/.config/herdr-app/mods/office/office-say"), "skills/ is in step with steering.js (regenerate with office-say skill)");
}

// The MCP server's instructions: the same pieces as the brief, with the tools in place of office-say.
{
  const { mcpInstructions, MCP_THREADS, MCP_HELPERS, HELPERS_STEERING } = await import("../mods/office/src/steering.js");
  const { HELPERS_BRIEF } = await import("../mods/office/src/brief.js");
  const text = mcpInstructions();
  // Kiro drops anything past 2048 without a word; keep a margin so a small edit cannot cross it.
  assert.ok(text.length <= 2000, `instructions are ${text.length} characters; Kiro keeps 2048, and these keep a margin under 2000`);
  // Claude Code shows instructions with < escaped as &lt;, so they reach the model byte-exact only without brackets.
  assert.ok(!/[<>]/.test(text), `no < or > in the instructions: ${(text.match(/.{0,30}[<>].{0,30}/) || [""])[0]}`);
  for (const l of [...THREADS_STEERING, ...HELPERS_STEERING]) assert.ok(!/[<>]/.test(l), `no < or > in the steering: ${l}`);
  assert.equal(HELPERS_BRIEF, HELPERS_STEERING, "the brief's Helpers lines are steering.js's");
  assert.ok(text.includes(THREADS_STEERING[1]), "what Threads are: the shared line, word for word");
  assert.ok(/use thread_owner only to hand a thread/.test(text), "the instructions name thread_owner");
  assert.ok(text.includes("Never have a helper report with hc send"), "helpers report in Threads, not hc send");
  assert.ok(THREADS_STEERING.some((l) => l.startsWith("A message reaches the thread's owner and whoever you @name; @all reaches every member.")), "the shared reach line");
  // One report thread per coordinator: the instructions, the brief and the skill say so.
  const { REPORT_LINE, reportThreadLine } = await import("../mods/office/src/steering.js");
  assert.ok(text.includes(REPORT_LINE) && /a tool given no id uses it/i.test(text), "instructions: post in your report thread");
  assert.ok(THREADS_STEERING.some((l) => /report thread/.test(l) && /one team thread/.test(l)), "brief and skill: the report thread");
  assert.ok(/one team thread for all your helpers/.test(HELPERS_STEERING.join(" ")), "brief Helpers: one team thread");
  assert.equal(reportThreadLine({ "office.thread": "th-abc" }), "Your report thread is th-abc: post there unless told otherwise.");
  assert.equal(reportThreadLine({}), "");
  assert.ok(MCP_THREADS.some((l) => l.startsWith("A message reaches the thread's owner and whoever you @name; @all reaches every member.")));
  for (const i of [0]) assert.ok(MCP_HELPERS.includes(HELPERS_STEERING[i]), `helpers line ${i} is shared`);
  // Helpers report in Threads, not hc send: neither the brief nor the instructions make hc send the way to report.
  const helpers = [...HELPERS_STEERING, ...MCP_HELPERS].join("\n");
  assert.ok(!helpers.includes("hc send $HC_TERMINAL_ID"), "no hc send $HC_TERMINAL_ID report path");
  assert.ok(/a thread to report in/.test(HELPERS_STEERING.join(" ")) && /new "TOPIC" --to HELPER/.test(HELPERS_STEERING.join(" ")), "the brief: give it a thread with office-say new");
  assert.ok(/hc send only when Threads are not available/.test(HELPERS_STEERING.join(" ")), "hc send only as a last resort");
  // A graph, not a flat hierarchy: any agent may hire, one budget, a depth cap, sub-teams with team: true,
  // the cost of a wide team, and a soft number for when to go deeper (guidance, never a limit).
  const { DEPTH_CAP } = await import("../mods/office/src/subtree.js");
  const { DEPTH_LINE } = await import("../mods/office/src/steering.js");
  assert.ok(/Any agent with Hire on may hire/.test(text), "helpers may coordinate");
  assert.ok(/one budget covers the whole tree/.test(text) && text.includes(`depth is capped at ${DEPTH_CAP}`), "the budget and the depth cap");
  assert.ok(/Every direct helper's asks and results reach you, so a wide team means more messages/.test(text), "the cost of a wide team");
  assert.equal(DEPTH_LINE, "Split by the work's own parts; don't pair them to fit a count. If the person asks for a team, hire one. Past about 5 direct helpers, give the next part to one helper with team: true, which runs it as its own team and posts one summary in your thread.");
  // The same line, word for word, in every channel that carries the hiring steering: the instructions and the hire brief.
  assert.equal(MCP_HELPERS.filter((l) => l === DEPTH_LINE).length, 1, "once in the instructions");
  assert.equal(HELPERS_STEERING.filter((l) => l === DEPTH_LINE).length, 1, "once in the brief's Helpers lines");
  assert.ok(HELPERS_BRIEF.includes(DEPTH_LINE), "and so in the typed brief");
  // Neither the skill nor office-say help carries hiring lines, so neither carries this one.
  assert.ok(!THREADS_STEERING.includes(DEPTH_LINE));
  assert.ok(briefText("/x/office-say").includes(DEPTH_LINE) && briefText("/x/office-say", { mcp: true }).includes(DEPTH_LINE), "the typed brief, with and without the MCP line");
  assert.ok(!skillMarkdown("/x/office-say").includes("direct helpers") && !steeringText("/x/office-say").includes("direct helpers"), "not in the skill or office-say help, which carry no hiring lines");
  // Guidance, not a cap: no limit words in it, and the only number in the hiring lines is the soft one (and the depth cap).
  for (const l of [DEPTH_LINE]) assert.ok(!/\bmax\b|maximum|at most|never more than|no more than|limit|refus|only \d|up to \d/i.test(l), `reads as a limit: ${l}`);
  assert.ok(/\babout 5\b/.test(DEPTH_LINE), "a soft number, said as about");
  const numbers = (lines) => lines.join(" ").replace(/\b(?:capped at|depth cap of) \d+/g, "").match(/\b\d+\b/g) || [];
  assert.deepEqual(numbers(MCP_HELPERS.filter((l) => !/hc run --bg/.test(l))), ["5"], "no other fixed number of helpers");
  assert.ok(/team: true/.test(DEPTH_LINE) && /its own team/.test(DEPTH_LINE) && /one summary in your thread/.test(DEPTH_LINE), "the sub-team step");
  assert.ok(!/keep small tasks to yourself/i.test(text) && !/keep small tasks to yourself/i.test(HELPERS_STEERING.join(" ")), "no 'keep small tasks to yourself': it read as leave to skip a team the person asked for");
  assert.ok(/If the person asks for a team, hire one/.test(DEPTH_LINE) && /don't pair them to fit a count/.test(DEPTH_LINE));
  // thread_new's first message goes to `to`: real information, kept.
  assert.ok(text.includes("thread_new starts one you own (its text goes to `to`)"));
  // The hire-time nudge: one threshold constant, the text names the count, reuse and team: true; advisory words only.
  const { WIDE_TEAM, wideNote } = await import("../mods/office/src/steering.js");
  assert.equal(WIDE_TEAM, 6);
  assert.equal(wideNote(6), "You now have 6 direct helpers. For the next job, reuse an idle one (helper_list) or hire it with team: true so it runs that part as its own team.");
  assert.match(wideNote(7, { mcp: false }), /^You now have 7 direct helpers\. For the next job, reuse an idle one, or give it to one helper that runs it as its own team/);
  assert.doesNotMatch(wideNote(7, { mcp: false }), /helper_list|team: true/, "the typed one names no tool it may not have");
  for (const t of [wideNote(9), wideNote(9, { mcp: false })]) assert.ok(!/\bmax\b|maximum|at most|never more than|no more than|limit|refus|must|cannot/i.test(t), `reads as a limit: ${t}`);
  // Never get a helper past an approval: the instructions and the brief's Helpers lines say so.
  const { APPROVAL_LINE } = await import("../mods/office/src/steering.js");
  assert.equal(APPROVAL_LINE, "Never answer a helper's approval or permission prompts, or type into its terminal to get past one; the person approves. If a helper is stuck on one, say so in its thread.");
  assert.ok(text.includes(APPROVAL_LINE) && HELPERS_STEERING.includes(APPROVAL_LINE), "in the instructions and the brief");
  assert.ok(!/status only if/.test(text) && !THREADS_STEERING.some((l) => /status only if/.test(l)), "status is posted freely");
  assert.ok(/puts the helper in your team thread/.test(text) && /pass thread to split the work/.test(text), "the instructions: helper_hire's team thread");
  assert.ok(/Start helpers only with helper_hire, never hc run, while you have it/.test(text), "helper_hire is the rule, hc run only without the tools");
  assert.ok(!MCP_HELPERS.includes(HELPERS_STEERING[2]) && /office_me/.test(text), "office_me in place of reading labels with hc get");
  for (const w of ["helper_hire", "helper_list", "helper_done ADDRESS", "hc run --bg --name SHORT AGENT", "hc rm ADDRESS"]) assert.ok(text.includes(w), `helpers: ${w}`);
  assert.ok(!text.includes("{say}") && !/office-say (new|say|show)/.test(text), "tools, not office-say commands");
  for (const w of ["thread_say", "thread_new", "state done", "quotes or backticks", "flagged", "4000", "split: true"]) assert.ok(text.includes(w), w);
}

// Health on the card, and who still needs telling.
{
  const now = 10 * 60 * 1000;
  assert.equal(threadsHealth(null, now).state, "unknown");
  assert.equal(threadsHealth({ [BRIEFED_LABEL]: "5" }, now).state, "told");
  const ok = threadsHealth({ [THREADS_LABEL]: healthLabel(true, now - 5 * 60 * 1000) }, now);
  assert.equal(ok.state, "ok");
  assert.equal(ok.text, "works, checked 5m ago");
  const bad = healthLabel(false, now, "cannot run hc: ENOENT; rm -rf / \u001b[31m");
  assert.ok(/^fail:\d+:[A-Za-z0-9 ._\/-]+$/.test(bad), "a label-safe reason");
  assert.equal(threadsHealth({ [THREADS_LABEL]: bad }, now).state, "failed");
  assert.ok(threadsHealth({ [THREADS_LABEL]: bad }, now).text.startsWith("failed: cannot run hc"));
  assert.equal(threadsHealth({ [THREADS_LABEL]: "garbage" }, now).state, "unknown");
  assert.equal(needsSteering({}), true);
  assert.equal(needsSteering({ [BRIEFED_LABEL]: "1" }), false);
  assert.equal(needsSteering({ [THREADS_LABEL]: "ok:1" }), false);
  assert.equal(needsSteering({ [THREADS_LABEL]: "fail:1:x" }), true);
  assert.equal(needsSteering({ "office.mcp": "1" }), false, "an agent with the MCP server was told by its instructions");
}

// Which skills folders to write.
{
  const have = new Set([".claude", ".codex", ".config/goose"]);
  const plan = skillPlan((rel) => have.has(rel), null);
  assert.deepEqual(plan.targets.map((t) => t.dir), [".claude/skills", ".agents/skills"]);
  assert.deepEqual(plan.targets[1].harnesses, ["codex", "goose"], "one folder, written once, for both");
  const named = skillPlan(() => false, ["Kiro", "nope"]);
  assert.deepEqual(named.targets.map((t) => t.dir), [".kiro/skills"]);
  assert.deepEqual(named.unknown, ["nope"]);
  const pi = skillPlan((rel) => rel === ".pi", null);
  assert.deepEqual(pi.targets, [{ dir: ".agents/skills", harnesses: ["pi"] }], "Pi writes the shared skills folder, once");
  const both = skillPlan((rel) => rel === ".pi" || rel === ".codex", null);
  assert.deepEqual(both.targets, [{ dir: ".agents/skills", harnesses: ["codex", "pi"] }]);
}

// office-say against a stand-in hc.
const dir = mkdtempSync(join(tmpdir(), "office-say-"));
const state = join(dir, "state.json");
const fakeHc = join(dir, "hc");
writeFileSync(state, JSON.stringify({ docs: {}, terminals: { t1: { labels: {} }, t2: { labels: {} } }, sends: [] }));
writeFileSync(fakeHc, `#!/usr/bin/env node
const fs = require("fs");
const file = process.env.FAKE_HC_STATE;
const st = JSON.parse(fs.readFileSync(file, "utf8"));
const save = () => fs.writeFileSync(file, JSON.stringify(st));
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "--version") { console.log("hc 0.0.0-test"); process.exit(0); }
if (cmd === "get") { const t = st.terminals[rest[0]]; if (!t) process.exit(1); console.log(JSON.stringify({ state: "live", address: rest[0], labels: t.labels })); process.exit(0); }
if (cmd === "label") { const t = st.terminals[rest[0]]; if (!t) process.exit(1); for (const kv of rest.slice(1)) { const i = kv.indexOf("="); t.labels[kv.slice(0, i)] = kv.slice(i + 1); } save(); process.exit(0); }
if (cmd === "send") { st.sends.push({ to: rest[0], text: rest[1] }); save(); process.exit(0); }
if (cmd === "connect") {
  const req = JSON.parse(fs.readFileSync(0, "utf8").trim());
  const d = st.docs[req.params.name] || { value: null, version: 0 };
  let out;
  if (req.method === "doc.get") out = { result: d };
  else if (req.params.version !== d.version) out = { error: { message: "conflict", data: { kind: "conflict" } } };
  else { st.docs[req.params.name] = { value: req.params.value, version: d.version + 1 }; save(); out = { result: {} }; }
  console.log(JSON.stringify({ jsonrpc: "2.0", id: 1, ...out }));
  process.exit(0);
}
process.exit(2);
`);
chmodSync(fakeHc, 0o755);
const launcher = join(root, "mods/office/office-say");
// Run through sh, as the Threads view does, so the test does not depend on the
// file mode (the floor sets the bit on start, for agents that run it directly).
const say = (argv, env = {}, input = "") => spawnSync("sh", [launcher, ...argv], {
  encoding: "utf8", input, env: { ...process.env, HC_BIN: fakeHc, FAKE_HC_STATE: state, HC_TERMINAL_ID: "", ...env },
});
const read = () => JSON.parse(readFileSync(state, "utf8"));

// No $HC_TERMINAL_ID and no --from, from a non-interactive shell: refused, not posted as "you".
{
  const r = say(["new", "Anon", "--to", "t2"]);
  assert.equal(r.status, 1);
  assert.ok(/HC_TERMINAL_ID is not set/.test(r.stderr), r.stderr);
  assert.deepEqual(read().docs, {});
}

// check: ok marks the card; a missing id fails and says why.
{
  const r = say(["check"], { HC_TERMINAL_ID: "t1" });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(/check: ok/.test(r.stdout));
  assert.ok(/^ok:\d+$/.test(read().terminals.t1.labels[THREADS_LABEL]));
  const no = say(["check"]);
  assert.equal(no.status, 1);
  assert.ok(/FAILED: HC_TERMINAL_ID/.test(no.stdout));
  const broken = say(["check"], { HC_TERMINAL_ID: "t2", HC_BIN: join(dir, "missing-hc") });
  assert.equal(broken.status, 1);
  assert.ok(/FAILED: cannot run/.test(broken.stdout));
}

// First contact (t1 owns the thread, so it @mentions t2 to reach it): t2 was never told, so the first message carries the steering
// and labels it; the second one does not. t1 passed the check, so it is not told.
{
  const made = say(["new", "Steering test", "--to", "t2"], { HC_TERMINAL_ID: "t1" });
  assert.equal(made.status, 0, made.stderr);
  const id = made.stdout.trim();
  let r = say(["say", id, "ask", "Please look @t2", "--wait"], { HC_TERMINAL_ID: "t1" });
  assert.equal(r.status, 0, r.stderr);
  let st = read();
  assert.equal(st.sends.length, 1);
  assert.equal(st.sends[0].to, "t2");
  assert.ok(st.sends[0].text.includes(" check") && st.sends[0].text.includes("not from another agent"), "the steering went along");
  assert.ok(st.sends[0].text.includes(launcher), "replies go through the launcher");
  assert.ok(st.terminals.t2.labels[BRIEFED_LABEL]);
  r = say(["say", id, "note", "Again @t2", "--wait"], { HC_TERMINAL_ID: "t1" });
  st = read();
  assert.equal(st.sends.length, 2);
  assert.ok(!st.sends[1].text.includes("not from another agent"), "told once");
  r = say(["say", id, "answer", "Done here", "--wait"], { HC_TERMINAL_ID: "t2" });
  st = read();
  assert.equal(st.sends[2].to, "t1");
  assert.ok(!st.sends[2].text.includes("not from another agent"), "t1 passed the check");
}

// The skill installer: only into CLIs set up in this home, only this skill's folder.
{
  const home = join(dir, "home");
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(join(home, ".codex"), { recursive: true });
  let r = say(["install-skill", "--dry-run"], { HOME: home });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(/would write/.test(r.stdout));
  assert.ok(!existsSync(join(home, ".claude/skills")));
  r = say(["install-skill"], { HOME: home });
  const a = join(home, ".claude/skills", SKILL_NAME, "SKILL.md");
  const b = join(home, ".agents/skills", SKILL_NAME, "SKILL.md");
  assert.ok(existsSync(a) && existsSync(b), r.stdout);
  assert.ok(readFileSync(a, "utf8").includes(launcher));
  assert.ok(!existsSync(join(home, ".gemini")), "no folder for a CLI that is not there");
  // Someone else's skill by that name is left alone.
  const other = join(home, ".kiro/skills", SKILL_NAME, "SKILL.md");
  mkdirSync(dirname(other), { recursive: true });
  writeFileSync(other, "---\nname: something-else\n---\n");
  r = say(["install-skill", "--for", "kiro"], { HOME: home });
  assert.ok(/skipped/.test(r.stdout));
  assert.ok(readFileSync(other, "utf8").includes("something-else"));
  r = say(["uninstall-skill"], { HOME: home });
  assert.ok(!existsSync(a) && !existsSync(b), r.stdout);
}

// hc lookup in a bare shell: HC_BIN unset finds a stand-in at ~/.local/bin/hc;
// an explicitly set HC_BIN is kept even when that stand-in is there too.
{
  const home = join(dir, "bare-home");
  mkdirSync(join(home, ".local/bin"), { recursive: true });
  // Stand-ins must run with node off PATH, so they name this process's node.
  const withNode = (src) => `#!${process.execPath}\n${String(src).replace(/^#!.*\n/, "")}`;
  const localHc = join(home, ".local/bin/hc");
  writeFileSync(localHc, withNode(readFileSync(fakeHc, "utf8")));
  chmodSync(localHc, 0o755);
  // The launcher also looks for node off PATH; plant it so PATH can stay bare.
  symlinkSync(process.execPath, join(home, ".local/bin/node"));
  const bareEnv = (extra = {}) => ({
    HOME: home,
    PATH: "/usr/bin:/bin",
    FAKE_HC_STATE: state,
    HC_TERMINAL_ID: "t1",
    ...extra,
  });
  const bare = (argv, extra = {}) => spawnSync("sh", [launcher, ...argv], {
    encoding: "utf8", env: bareEnv(extra),
  });

  const found = bare(["check"]);
  assert.equal(found.status, 0, found.stdout + found.stderr);
  assert.ok(/check: ok/.test(found.stdout), found.stdout);

  const other = join(dir, "other-hc");
  writeFileSync(other, withNode(`#!/usr/bin/env node
const fs = require("fs");
const file = process.env.FAKE_HC_STATE;
const st = JSON.parse(fs.readFileSync(file, "utf8"));
st.used = "other-hc";
fs.writeFileSync(file, JSON.stringify(st));
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "--version") { console.log("hc 0.0.0-other"); process.exit(0); }
if (cmd === "get") { const t = st.terminals[rest[0]]; if (!t) process.exit(1); console.log(JSON.stringify({ state: "live", address: rest[0], labels: t.labels })); process.exit(0); }
if (cmd === "label") { const t = st.terminals[rest[0]]; if (!t) process.exit(1); for (const kv of rest.slice(1)) { const i = kv.indexOf("="); t.labels[kv.slice(0, i)] = kv.slice(i + 1); } fs.writeFileSync(file, JSON.stringify(st)); process.exit(0); }
if (cmd === "connect") {
  const req = JSON.parse(fs.readFileSync(0, "utf8").trim());
  const d = st.docs[req.params.name] || { value: null, version: 0 };
  console.log(JSON.stringify({ jsonrpc: "2.0", id: 1, result: req.method === "doc.get" ? d : {} }));
  process.exit(0);
}
process.exit(2);
`));
  chmodSync(other, 0o755);
  const kept = bare(["check"], { HC_BIN: other });
  assert.equal(kept.status, 0, kept.stdout + kept.stderr);
  assert.equal(read().used, "other-hc", "an explicitly set HC_BIN is used, not ~/.local/bin/hc");

  const missing = bare(["check"], { HC_BIN: join(dir, "missing-hc") });
  assert.equal(missing.status, 1);
  assert.ok(/FAILED: cannot run/.test(missing.stdout), missing.stdout);
}

rmSync(dir, { recursive: true, force: true });
console.log("steering ok");
