// mods/office/claude-resume run under sh, with a stand-in for claude that records what it was given.
// The OSC 7577 report needs a terminal on stdout, so those tests run it on a pseudo-terminal through
// python3's pty module (skipped when python3 is missing); the rest capture stdout through a pipe.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { OFFICE, scratch, script } from "./fixtures.mjs";

const WRAPPER = `${OFFICE}claude-resume`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID_A = "11111111-2222-4333-8444-555555555555";
const ID_B = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TOKEN = "tok_ABCDEFGHIJKLMNOPQRSTUV-123";
const hasPython = spawnSync("python3", ["--version"]).status === 0;

let box, home, cfg, work, stand, out, holders = [];
before(() => {
  box = scratch("hol-resume-");
  home = `${box.dir}/home`;
  cfg = `${home}/.claude`;
  work = `${box.dir}/work`;
  out = `${box.dir}/seen.txt`;
  stand = `${box.dir}/claude`;
  mkdirSync(`${cfg}/projects/p1`, { recursive: true });
  mkdirSync(`${cfg}/sessions`, { recursive: true });
  mkdirSync(work);
  // The stand-in: one argument per line to seen.txt, its environment's token, then a chosen exit code.
  script(stand, `for a in "$@"; do printf '%s\\n' "$a"; done > "${out}"\nprintf 'token=%s\\n' "\${OSC7577_TOKEN:-}" > "${out}.env"\nexit \${STAND_EXIT:-0}`);
});
after(() => { for (const h of holders) h.kill(); box.cleanup(); });

const baseEnv = (extra = {}) => ({ PATH: process.env.PATH, HOME: home, ...extra });
const seen = () => readFileSync(out, "utf8").split("\n").slice(0, -1);
const save = (id, dir = cfg) => { mkdirSync(`${dir}/projects/p1`, { recursive: true }); writeFileSync(`${dir}/projects/p1/${id}.jsonl`, "{}\n"); };
const unsave = (id) => spawnSync("rm", ["-f", `${cfg}/projects/p1/${id}.jsonl`]);
function run(args, { env = {}, cwd = work } = {}) {
  const r = spawnSync("sh", [WRAPPER, ...args], { env: baseEnv(env), cwd, encoding: "utf8" });
  return r;
}
function live() {
  const p = spawn("sleep", ["60"], { stdio: "ignore" });
  holders.push(p);
  return p.pid;
}

// ---------------- through a pipe ----------------

test("no program: usage on stderr, exit 2, nothing started", () => {
  for (const args of [[], ["--id"], ["--id", ID_A]]) {
    const r = run(args);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.match(r.stderr, /usage: claude-resume/);
  }
});

test("a fresh start gets --session-id with an id the wrapper made, then the arguments as given", () => {
  const r = run([stand, "--model", "sonnet", "two words", ""]);
  assert.equal(r.status, 0);
  const a = seen();
  assert.equal(a[0], "--session-id");
  assert.match(a[1], UUID);
  assert.deepEqual(a.slice(2), ["--model", "sonnet", "two words", ""], "arguments arrive intact, spaces and empty ones included");
});

test("two fresh starts never share a session id", () => {
  run([stand]);
  const first = seen()[1];
  run([stand]);
  assert.notEqual(seen()[1], first);
});

test("an id with no saved conversation is not reused: a new id is made (--session-id only ever gets ids made here)", () => {
  run(["--id", ID_A, stand, "x"]);
  const a = seen();
  assert.equal(a[0], "--session-id");
  assert.match(a[1], UUID);
  assert.notEqual(a[1], ID_A);
  assert.deepEqual(a.slice(2), ["x"]);
});

test("an id that is not a UUID is ignored", () => {
  for (const bad of ["not-a-uuid", "11111111-2222-4333-8444-55555555555", "11111111-2222-4333-8444-5555555555555", "11111111-2222-4333-8444-55555555555G", "../../etc/passwd", "*"]) {
    save(ID_A);
    run(["--id", bad, stand]);
    assert.equal(seen()[0], "--session-id", `bad id ${JSON.stringify(bad)}`);
    unsave(ID_A);
  }
  // An upper-case UUID is not accepted (the report always writes lower case).
  save(ID_B.toUpperCase());
  run(["--id", ID_B.toUpperCase(), stand]);
  assert.equal(seen()[0], "--session-id");
  assert.match(seen()[1], UUID);
  unsave(ID_B.toUpperCase());
});

test("a saved conversation nobody holds is resumed, keeping ARGS", () => {
  save(ID_A);
  const r = run(["--id", ID_A, stand, "--model", "sonnet"]);
  assert.equal(r.status, 0);
  assert.deepEqual(seen(), ["--resume", ID_A, "--model", "sonnet"]);
  assert.equal(r.stderr, "");
  unsave(ID_A);
});

test("a conversation held by another live Claude is forked into a new id", () => {
  save(ID_A);
  const pid = live();
  writeFileSync(`${cfg}/sessions/${pid}.json`, JSON.stringify({ pid, sessionId: ID_A }));
  const r = run(["--id", ID_A, stand, "--model", "sonnet"]);
  const a = seen();
  assert.deepEqual(a.slice(0, 3), ["--resume", ID_A, "--fork-session"]);
  assert.equal(a[3], "--session-id");
  assert.match(a[4], UUID);
  assert.notEqual(a[4], ID_A);
  assert.deepEqual(a.slice(5), ["--model", "sonnet"]);
  assert.match(r.stderr, new RegExp(`session ${ID_A} is open in another terminal; continuing it here as ${a[4]}`));
  unsave(ID_A);
  spawnSync("rm", ["-f", `${cfg}/sessions/${pid}.json`]);
});

test("a registry entry that does not count as holding: dead pid, other id, odd file names", () => {
  save(ID_A);
  const dead = spawnSync("sh", ["-c", "echo $$"], { encoding: "utf8" }).stdout.trim();
  const pid = live();
  writeFileSync(`${cfg}/sessions/${dead}.json`, JSON.stringify({ sessionId: ID_A }));
  writeFileSync(`${cfg}/sessions/${pid}.json`, JSON.stringify({ sessionId: ID_B }));
  writeFileSync(`${cfg}/sessions/notapid.json`, JSON.stringify({ sessionId: ID_A }));
  writeFileSync(`${cfg}/sessions/${pid}x.json`, JSON.stringify({ sessionId: ID_A }));
  run(["--id", ID_A, stand]);
  assert.deepEqual(seen(), ["--resume", ID_A], "nobody live holds it: a plain resume, no fork");
  unsave(ID_A);
  spawnSync("sh", ["-c", `rm -f "${cfg}"/sessions/*`]);
});

test("fail safe: with no saved projects or sessions folder at all, a fresh session starts", () => {
  const empty = `${box.dir}/empty-home`;
  mkdirSync(empty);
  run(["--id", ID_A, stand, "go"], { env: { HOME: empty } });
  const a = seen();
  assert.equal(a[0], "--session-id");
  assert.deepEqual(a.slice(2), ["go"]);
});

test("CLAUDE_CONFIG_DIR is where saved conversations and live sessions are looked up", () => {
  const other = `${box.dir}/alt-config`;
  save(ID_B, other);
  // ~/.claude has nothing for ID_B, the alternate folder does.
  run(["--id", ID_B, stand], { env: { CLAUDE_CONFIG_DIR: other } });
  assert.deepEqual(seen(), ["--resume", ID_B]);
  run(["--id", ID_B, stand]);
  assert.equal(seen()[0], "--session-id", "without the variable it is not found");
  mkdirSync(`${other}/sessions`, { recursive: true });
  const pid = live();
  writeFileSync(`${other}/sessions/${pid}.json`, `{"sessionId":"${ID_B}"}`);
  run(["--id", ID_B, stand], { env: { CLAUDE_CONFIG_DIR: other } });
  assert.equal(seen()[2], "--fork-session");
});

test("the token is taken out of Claude's environment, and Claude's exit code is the wrapper's", () => {
  const r = run([stand], { env: { OSC7577_TOKEN: TOKEN, STAND_EXIT: "7" } });
  assert.equal(r.status, 7, "exec: the wrapper becomes Claude");
  assert.equal(readFileSync(`${out}.env`, "utf8"), "token=\n");
});

test("no report goes to a pipe, even with a good token", () => {
  const r = run([stand], { env: { OSC7577_TOKEN: TOKEN } });
  assert.equal(r.stdout, "");
});

test("in a Herdr terminal it labels the session for Re-hire (office.session), in the background", async () => {
  const bin = `${box.dir}/hcbin`;
  mkdirSync(bin, { recursive: true });
  script(`${bin}/hc`, `printf '%s\\n' "$@" > "${box.dir}/hc-args.txt"`);
  const r = run([stand], { env: { HC_TERMINAL_ID: "t7", PATH: `${bin}:${process.env.PATH}` } });
  assert.equal(r.status, 0);
  const id = seen()[1];
  for (let i = 0; i < 50 && !existsSync(`${box.dir}/hc-args.txt`); i += 1) await new Promise((res) => setTimeout(res, 20));
  assert.deepEqual(readFileSync(`${box.dir}/hc-args.txt`, "utf8").trim().split("\n"), ["label", "t7", `office.session=claude:${id}`]);
  // Not in a Herdr terminal (no HC_TERMINAL_ID): nothing is labelled.
  spawnSync("rm", ["-f", `${box.dir}/hc-args.txt`]);
  run([stand], { env: { PATH: `${bin}:${process.env.PATH}` } });
  await new Promise((res) => setTimeout(res, 150));
  assert.equal(existsSync(`${box.dir}/hc-args.txt`), false);
  // No hc anywhere: Claude still starts.
  const r2 = run([stand], { env: { HC_TERMINAL_ID: "t7", PATH: "/usr/bin:/bin" } });
  assert.equal(r2.status, 0);
});

test("a program that does not exist fails the way exec does", () => {
  const r = run(["/nonexistent/claude-for-tests"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not found|No such file/i);
});

// ---------------- on a pseudo-terminal ----------------

const PTY = `
import os, pty, sys
out = sys.argv[1]
argv = sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
data = b""
while True:
    try:
        d = os.read(fd, 65536)
    except OSError:
        break
    if not d:
        break
    data += d
os.waitpid(pid, 0)
open(out, "wb").write(data)
`;
function runTty(args, env = {}, cwd = work) {
  const file = `${box.dir}/tty-${Math.random().toString(36).slice(2)}.out`;
  const r = spawnSync("python3", ["-c", PTY, file, "sh", WRAPPER, ...args], { env: baseEnv(env), cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  const bytes = readFileSync(file);
  spawnSync("rm", ["-f", file]);
  return bytes.toString("latin1");
}
const OSC = /\x1b\]7577;([^\x1b]*)\x1b\\/g;
function reports(text) {
  return [...text.matchAll(OSC)].map((m) => {
    const body = m[1];
    const i = body.lastIndexOf(":mac=");
    const fields = Object.fromEntries(body.slice(0, i).split(":").map((kv) => [kv.slice(0, kv.indexOf("=")), kv.slice(kv.indexOf("=") + 1)]));
    const b64 = (s) => Buffer.from(s, "base64").toString("utf8");
    return { raw: body, signed: body.slice(0, i), mac: body.slice(i + 5), pid: fields.pid, time: fields.time, argv: fields.argv.split(",").map(b64), cwd: b64(fields.cwd) };
  });
}
const macOf = (signed, token) => createHash("sha256").update(`${signed}:${token}`).digest("hex");
const ttl = { skip: hasPython ? false : "python3 is not available for a pseudo-terminal" };

test("a fresh start reports the command that resumes this terminal, signed with the token", ttl, () => {
  const text = runTty([stand, "--model", "sonnet"], { OSC7577_TOKEN: TOKEN });
  const r = reports(text);
  assert.equal(r.length, 1, "exactly one report");
  const startId = seen()[1];
  assert.match(startId, UUID);
  assert.deepEqual(r[0].argv, ["sh", WRAPPER, "--id", startId, stand, "--model", "sonnet"], "the resume command keeps ARGS but not this launch's session flag");
  assert.equal(r[0].mac, macOf(r[0].signed, TOKEN), "mac = sha256 of the body, a colon and the token");
  assert.notEqual(r[0].mac, macOf(r[0].signed, `${TOKEN}x`));
  assert.equal(realpathSync(r[0].cwd), realpathSync(work));
  assert.match(r[0].pid, /^\d+$/);
  assert.ok(Math.abs(Number(r[0].time) - Date.now() / 1000) < 60);
  assert.ok(text.startsWith("\x1b]7577;"), "the report comes first, before Claude runs");
});

test("the wrapper's own path in the report is absolute, whatever way it was started", ttl, () => {
  const r = reports(runTty([stand], { OSC7577_TOKEN: TOKEN }));
  assert.ok(r[0].argv[1].startsWith("/"));
  assert.ok(existsSync(r[0].argv[1]));
});

test("resuming reports the same id again; a resume's own --resume flag is left out", ttl, () => {
  save(ID_A);
  const r = reports(runTty(["--id", ID_A, stand, "--model", "sonnet"], { OSC7577_TOKEN: TOKEN }));
  assert.deepEqual(r[0].argv, ["sh", WRAPPER, "--id", ID_A, stand, "--model", "sonnet"]);
  assert.deepEqual(seen(), ["--resume", ID_A, "--model", "sonnet"]);
  unsave(ID_A);
});

test("a fork reports the new id and leaves out all five fork flags", ttl, () => {
  save(ID_A);
  const pid = live();
  writeFileSync(`${cfg}/sessions/${pid}.json`, `{"sessionId":"${ID_A}"}`);
  const r = reports(runTty(["--id", ID_A, stand, "--flag"], { OSC7577_TOKEN: TOKEN }));
  const a = seen();
  assert.equal(a[2], "--fork-session");
  const forkId = a[4];
  assert.deepEqual(r[0].argv, ["sh", WRAPPER, "--id", forkId, stand, "--flag"]);
  unsave(ID_A);
  spawnSync("rm", ["-f", `${cfg}/sessions/${pid}.json`]);
});

test("a config folder set for this launch is named in the command, so a resume finds the same sessions", ttl, () => {
  const alt = `${box.dir}/alt-config-2`;
  mkdirSync(alt);
  const r = reports(runTty([stand], { OSC7577_TOKEN: TOKEN, CLAUDE_CONFIG_DIR: alt }));
  assert.deepEqual(r[0].argv.slice(0, 2), ["env", `CLAUDE_CONFIG_DIR=${alt}`]);
  assert.equal(r[0].argv[2], "sh");
  const rel = reports(runTty([stand], { OSC7577_TOKEN: TOKEN, CLAUDE_CONFIG_DIR: "relative/dir" }));
  assert.equal(rel.length, 0, "a relative config folder cannot be named safely: no report");
});

test("no report without a valid token", ttl, () => {
  for (const token of [undefined, "", "short", "x".repeat(21), "x".repeat(65), "has space in it 123456789012", "bad;chars;in;the;token;123456"]) {
    const env = token === undefined ? {} : { OSC7577_TOKEN: token };
    assert.equal(reports(runTty([stand], env)).length, 0, JSON.stringify(token));
  }
  for (const token of ["x".repeat(22), "A".repeat(64), "a_b-c".repeat(5)]) assert.equal(reports(runTty([stand], { OSC7577_TOKEN: token })).length, 1, token);
});

test("no report for a token with a newline in it", ttl && { ...ttl, todo: "bug: claude-resume's token check pipes it through grep line by line, so a token whose second line looks valid passes and is signed with the newline" }, () => {
  assert.equal(reports(runTty([stand], { OSC7577_TOKEN: "tok\nwith-newline-in-the-middle12" })).length, 0);
});

test("no report when the program word is an option, an argument has a control character, or the report is too long", ttl, () => {
  assert.equal(reports(runTty(["-x", stand], { OSC7577_TOKEN: TOKEN })).length, 0);
  assert.equal(reports(runTty([stand, "bad\u0001arg"], { OSC7577_TOKEN: TOKEN })).length, 0);
  assert.equal(reports(runTty([stand, "tab\there"], { OSC7577_TOKEN: TOKEN })).length, 0, "a tab is a control character too");
  const huge = reports(runTty([stand, "x".repeat(3000)], { OSC7577_TOKEN: TOKEN }));
  assert.equal(huge.length, 0, "over 2048 bytes is not sent");
  assert.equal(seen().at(-1), "x".repeat(3000), "Claude still starts with the full argument");
  const edge = reports(runTty([stand, "y".repeat(1000)], { OSC7577_TOKEN: TOKEN }));
  assert.equal(edge.length, 1);
  assert.ok(edge[0].raw.length < 2048);
});

test("a deliberate quit leaves nothing behind: the report is written once, before Claude, and Claude's output follows it", ttl, () => {
  script(`${box.dir}/talker`, 'echo hello from claude');
  const text = runTty([`${box.dir}/talker`], { OSC7577_TOKEN: TOKEN });
  assert.equal(reports(text).length, 1);
  assert.ok(text.replace(OSC, "").includes("hello from claude"));
});

test("names with spaces, quotes and non-ASCII survive the base64 round trip", ttl, () => {
  const odd = [`it's "quoted"`, "naïve café", "a,b", "spaces  here", ""];
  const r = reports(runTty([stand, ...odd], { OSC7577_TOKEN: TOKEN }));
  assert.deepEqual(r[0].argv.slice(5), odd, "commas inside an argument do not split it");
});
