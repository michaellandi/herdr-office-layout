#!/usr/bin/env node
// A stand-in for `hc`, for the Threads checks that run without Herdr.
// Two ways in, one implementation: run as a program (node fake-hc.mjs ARGS, as an hc on
// PATH or HC_BIN), or call fakeHc(argv, { input, env }) in-process, which returns what
// spawnSync does with encoding "utf8": { status, stdout, stderr }. Either way the state
// is the files in FAKE_HC_DIR, so a spawned call and an in-process one see the same core.
// FAKE_HC_DIR holds docs.json (name -> {value, version}) and sent.log (one JSON
// line per `hc send`); FAKE_HC_TERMINALS is JSON: { "t1": { "name": "alice", "parent": "t9", "labels": {...}, "created": 1, "where": "space / tab" }, ... }.
// Understands `connect` (doc.get, doc.set with the version check), `ls [--all] --json`, `get <t> --json`, `label`,
// `run` (logged to runs.log), `kill` (with the terminals below it), `rm`, `file write`, `--version` and `send`.
// FAKE_HC_MACHINES (a JSON list) are the other machines: `machine ls`, and documents with `on` (kept as "MACHINE:name").
// `exec [--on M] ... -- ARGV` and `file read [--on M] [--offset N] PATH` run here (a "machine" shares this
// computer's files), as hc 0.1.23 does them: a machine not listed, or in FAKE_HC_DOWN, exits 4; exec keeps the
// first FAKE_HC_EXEC_CAP bytes of stdout (8 MiB) and still exits 0; file read gives whole lines up to
// FAKE_HC_READ_CAP bytes (8 MB) with "[hc] lines A-B of C" on stderr when it stops early or is given --offset,
// exits 3 (not_found) for a missing file and 6 for a binary one.
import { readFileSync, writeFileSync, appendFileSync, existsSync, realpathSync, mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

class Exit {
  constructor(code) {
    this.code = code;
  }
}

// The state files (docs.json, terminals.json, labels.json, writes.count) are
// read by other hc calls running at the same time (a hire's task waiter polls
// while the test hires the next helper). writeFileSync truncates and then
// writes, so a reader could catch a file empty or half written and answer
// with an error. Written whole under another name and renamed over, so a
// reader sees the old file or the new one, never part of one.
let tmpN = 0;
function writeState(file, text) {
  const tmp = `${file}.${process.pid}.${(tmpN += 1)}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
}

// One hc call. `input` is stdin (text, or a function that reads it, so the program reads
// stdin only for connect); `env` is the environment the call sees.
export function fakeHc(argv, { input = "", env = process.env } = {}) {
  const outs = [];
  const errs = [];
  const chunk = (c) => (Buffer.isBuffer(c) ? c : Buffer.from(String(c)));
  const stdoutLine = (s) => outs.push(chunk(`${s}\n`));
  const stderrLine = (s) => errs.push(chunk(`${s}\n`));
  const stdoutRaw = (c) => outs.push(chunk(c));
  const stderrRaw = (c) => errs.push(chunk(c));
  const quit = (code) => {
    throw new Exit(code);
  };
  const stdin = () => (typeof input === "function" ? input() : Buffer.isBuffer(input) ? input : String(input ?? ""));
  let status = 0;
  try {
    const dir = env.FAKE_HC_DIR;
    // A hire's task waiter (hire-wait.mjs: OFFICE_HIRE_TASK set) says who it is, so
    // a test can wait for every waiter to exit before it removes the folder
    // (waiters.log: one pid per line; in process, the waiter's own pid).
    if (dir && env.OFFICE_HIRE_TASK) appendFileSync(`${dir}/waiters.log`, `${process.pid}\n`);
    const docsFile = `${dir}/docs.json`;
    const docs = () => (existsSync(docsFile) ? JSON.parse(readFileSync(docsFile, "utf8")) : {});
    // Terminals from the environment, plus what run, kill and rm changed (terminals.json):
    // an entry there overrides, and null means removed.
    const termFile = `${dir}/terminals.json`;
    const changed = () => (existsSync(termFile) ? JSON.parse(readFileSync(termFile, "utf8")) : {});
    const terminals = Object.fromEntries(Object.entries({ ...JSON.parse(env.FAKE_HC_TERMINALS || "{}"), ...changed() }).filter(([, t]) => t));
    const change = (address, t) => writeState(termFile, JSON.stringify({ ...changed(), [address]: t }));
    const live = (t) => (t.state || "live") === "live";
    const [cmd, ...rest] = argv;

    if (cmd === "connect") {
      const req = JSON.parse(stdin().split("\n")[0]);
      const all = docs();
      const { name: bare, value, version, on } = req.params;
      // Another machine's core (`on`): its documents are kept as "MACHINE:name"; a machine not in FAKE_HC_MACHINES is unknown.
      // FAKE_HC_DOWN: machines that are listed but cannot be reached.
      if (on && (!JSON.parse(env.FAKE_HC_MACHINES || "[]").includes(on) || JSON.parse(env.FAKE_HC_DOWN || "[]").includes(on))) {
        stdoutLine(JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { message: "machine_unknown", data: { kind: "machine_unknown" } } }));
        quit(0);
      }
      const name = bare;
      const key = on ? `${on}:${bare}` : bare;
      if (env.FAKE_HC_DOCLOG) appendFileSync(env.FAKE_HC_DOCLOG, `${name}\n`);
      // As hc 0.1.23: a document name is 1-32 of a-z 0-9 . _ -.
      if (!/^[a-z0-9._-]{1,32}$/.test(String(name))) {
        stdoutLine(JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { message: `bad name "${name}"`, data: { kind: "bad_request" } } }));
        quit(0);
      }
      let out;
      if (req.method === "doc.get") {
        out = { result: all[key] || { value: null, version: 0 } };
      } else if (req.method === "doc.set") {
        const have = (all[key] || { version: 0 }).version;
        if (version !== have) out = { error: { message: "conflict", data: { kind: "conflict" } } };
        else {
          all[key] = { value, version: have + 1 };
          writeState(docsFile, JSON.stringify(all));
          out = { result: { version: have + 1 } };
        }
      } else out = { error: { message: `unknown method ${req.method}` } };
      stdoutLine(JSON.stringify({ jsonrpc: "2.0", id: req.id, ...out }));
    } else if (cmd === "get") {
      const key = rest[0];
      const hit = Object.entries(terminals).find(([a, t]) => a === key || t.name === key);
      if (!hit) {
        stderrLine(JSON.stringify({ error: { kind: "not_found" } }));
        quit(3);
      }
      const [address, t] = hit;
      if (!live(t)) {
        const fl = existsSync(`${dir}/labels.json`) ? JSON.parse(readFileSync(`${dir}/labels.json`, "utf8"))[address] || {} : {};
        stdoutLine(JSON.stringify({ address, name: t.name, parent: t.parent, state: t.state, exit_code: t.exit_code ?? null, screen: t.screen || "", argv: t.argv, cwd: t.cwd, labels: { ...(t.labels || {}), ...fl } }));
        quit(0);
      }
      const set = existsSync(`${dir}/labels.json`) ? JSON.parse(readFileSync(`${dir}/labels.json`, "utf8"))[address] || {} : {};
      stdoutLine(JSON.stringify({ address, name: t.name, parent: t.parent, state: "live", status: t.status, agent: t.agent, cwd: t.cwd, argv: t.argv, title: t.title, pid: t.pid, foreground: t.foreground || (t.argv ? { argv: t.argv } : undefined), created_ms: t.created ?? 0, labels: { "office.talk": t.talk, "herdr.space": t.space, ...(t.labels || {}), ...set } }));
    } else if (cmd === "ls") {
      const all = rest.includes("--all");
      stdoutLine(JSON.stringify({ terminals: Object.entries(terminals).filter(([, t]) => all || live(t)).map(([address, t]) => ({ address, name: t.name, parent: t.parent, state: t.state || "live", agent: t.agent, cwd: t.cwd, status: t.status, where: t.where || "space / tab" })) }));
    } else if (cmd === "run") {
      // run --bg --name N --parent P [--cwd C] -- argv...: logged to runs.log, and a live idle terminal appears.
      const at = rest.indexOf("--");
      const opts = rest.slice(0, at);
      const opt = (k) => (opts.includes(k) ? opts[opts.indexOf(k) + 1] : undefined);
      if (opts.includes("--keep")) appendFileSync(`${dir}/kept.log`, "kept\n");
      const address = `t${100 + Object.keys(terminals).length}`;
      appendFileSync(`${dir}/runs.log`, JSON.stringify({ address, name: opt("--name"), parent: opt("--parent"), cwd: opt("--cwd"), argv: rest.slice(at + 1) }) + "\n");
      // FAKE_HC_EXIT: the program died as it started (exit 127, no node). The
      // terminal is already finished, with that code and FAKE_HC_SCREEN as what it
      // printed, so a hire can refuse it instead of reporting a live helper.
      const died = env.FAKE_HC_EXIT !== undefined && env.FAKE_HC_EXIT !== "";
      // FAKE_KIRO_SESSIONS: a Kiro started here makes its session a moment later, as
      // kiro-cli does (one JSON line: id, cwd, the terminal that truly made it).
      const runArgv = rest.slice(at + 1);
      if (!died && env.FAKE_KIRO_SESSIONS && /(^|\/)kiro-cli$/.test(runArgv[0] || "")) {
        const cwd = opt("--cwd") || process.cwd();
        const delay = Number(env.FAKE_KIRO_DELAY_MS || 300) * (0.5 + Math.random());
        const line = JSON.stringify({ sessionId: `sess_${Math.random().toString(16).slice(2, 10)}-0000-4000-8000-${Date.now().toString(16).padStart(12, "0").slice(-12)}`, cwd, truth: address, title: "New Session", updatedAt: new Date().toISOString() });
        spawn(process.execPath, ["-e", `setTimeout(() => require("fs").appendFileSync(process.argv[1], process.argv[2] + "\\n"), ${Math.round(delay)})`, env.FAKE_KIRO_SESSIONS, line], { detached: true, stdio: "ignore" }).unref();
      }
      change(address, {
        name: opt("--name"), parent: opt("--parent"), labels: {}, created: Date.now(),
        status: died ? undefined : "idle", state: died ? "finished" : "live", agent: rest[at + 1], argv: runArgv, cwd: opt("--cwd"),
        ...(died ? { exit_code: Number(env.FAKE_HC_EXIT), screen: env.FAKE_HC_SCREEN || "" } : {}),
      });
      stdoutLine(JSON.stringify({ address, name: opt("--name"), parent: opt("--parent"), state: died ? "finished" : "live" }));
    } else if (cmd === "kill") {
      // A kill ends the terminal and, as hc does by default, every live terminal below it.
      const gone = new Set([rest[0]]);
      for (let grew = true; grew;) {
        grew = false;
        for (const [a, t] of Object.entries(terminals)) if (!gone.has(a) && gone.has(t.parent) && t.outlive !== true) { gone.add(a); grew = true; }
      }
      for (const a of gone) if (terminals[a]) change(a, { ...terminals[a], state: "finished" });
      appendFileSync(`${dir}/kills.log`, rest[0] + "\n");
    } else if (cmd === "rm") {
      const t = terminals[rest[0]];
      if (!t || live(t)) {
        stderrLine(JSON.stringify({ error: { kind: t ? "live" : "not_found" } }));
        quit(3);
      }
      change(rest[0], null);
    } else if (cmd === "label") {
      // Labels a test set on a terminal, kept beside the documents: labels.json.
      const file = `${dir}/labels.json`;
      const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
      const [t, ...kvs] = rest;
      for (const kv of kvs) {
        const i = kv.indexOf("=");
        all[t] = { ...(all[t] || {}), [kv.slice(0, i)]: kv.slice(i + 1) };
      }
      writeState(file, JSON.stringify(all));
    } else if (cmd === "machine" && rest[0] === "ls") {
      if (env.FAKE_HC_MACHINES === "garbage") {
        stdoutLine("not json");
        quit(0);
      }
      stdoutLine(JSON.stringify({ machines: JSON.parse(env.FAKE_HC_MACHINES || "[]").map((name) => ({ name, state: "connected" })) }));
    } else if (cmd === "file" && rest[0] === "write") {
      // file write [--on M] PATH: stdin to PATH, making folders (a machine shares this
      // computer's files). FAKE_HC_WRITE_FAIL_AT=N: the Nth write (counted in
      // writes.count) fails as a dropped connection does, exit 4.
      const args = rest.slice(1);
      let on = null;
      const words = [];
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === "--on") on = args[++i];
        else if (args[i] !== "--json") words.push(args[i]);
      }
      if (on && !JSON.parse(env.FAKE_HC_MACHINES || "[]").includes(on)) {
        stderrLine(JSON.stringify({ error: { kind: "machine_unknown", message: `unknown machine "${on}"` } }));
        quit(4);
      }
      const countFile = `${dir}/writes.count`;
      const n = (existsSync(countFile) ? Number(readFileSync(countFile, "utf8")) || 0 : 0) + 1;
      writeState(countFile, String(n));
      if (env.FAKE_HC_WRITE_FAIL_AT && n >= Number(env.FAKE_HC_WRITE_FAIL_AT)) {
        stderrLine(JSON.stringify({ error: { kind: "machine_unreachable", message: `machine "${on}" is not connected` } }));
        quit(4);
      }
      mkdirSync(dirname(words[0]), { recursive: true });
      const body = stdin();
      writeFileSync(words[0], Buffer.isBuffer(body) ? body : String(body));
      stdoutLine(JSON.stringify({ path: words[0] }));
    } else if (cmd === "exec" || (cmd === "file" && rest[0] === "read")) {
      const args = cmd === "file" ? rest.slice(1) : rest;
      let on = null;
      let offset = null;
      const argv = [];
      for (let i = 0; i < args.length; i += 1) {
        if (args[i] === "--on") on = args[++i];
        else if (args[i] === "--offset") offset = Number(args[++i]);
        else if (args[i] === "--timeout" || args[i] === "--cwd" || args[i] === "--env" || args[i] === "--limit") i += 1;
        else if (args[i] === "--json" || args[i] === "-i" || args[i] === "--stdin") continue;
        else if (args[i] === "--") {
          argv.push(...args.slice(i + 1));
          break;
        } else argv.push(args[i]);
      }
      // coreHasNode asks `hc exec -- sh -c 'command -v node'`. FAKE_HC_NODE is that
      // path when the stand-in core should have one; otherwise node is missing.
      if (cmd === "exec" && argv[0] === "sh" && argv[1] === "-c" && /^command -v node/.test(argv[2] || "") && !on) {
        const node = env.FAKE_HC_NODE || "";
        if (node.startsWith("/")) {
          stdoutLine(node);
          quit(0);
        }
        quit(1);
      }
      if (on) {
        const known = JSON.parse(env.FAKE_HC_MACHINES || "[]").includes(on);
        const down = JSON.parse(env.FAKE_HC_DOWN || "[]").includes(on);
        if (!known || down) {
          stderrLine(JSON.stringify({ error: { kind: known ? "machine_unreachable" : "machine_unknown", message: known ? `machine "${on}" is not connected` : `unknown machine "${on}"` } }));
          quit(4);
        }
      }
      if (dir && existsSync(dir)) appendFileSync(`${dir}/hc-calls.log`, `${cmd}${on ? ` --on ${on}` : ""}\n`);
      if (cmd === "exec") {
        const r = spawnSync(argv[0], argv.slice(1), { maxBuffer: 1 << 30 });
        const cap = Number(env.FAKE_HC_EXEC_CAP || 8388608);
        stdoutRaw(r.stdout.subarray(0, cap));
        if (r.stdout.length > cap) stderrRaw("[hc] output cut: kept the first 8 MB of stdout, 1 MB of stderr\n");
        stderrRaw(r.stderr);
        quit(r.status ?? 1);
      }
      const path = argv[0];
      if (!existsSync(path)) {
        stderrLine(JSON.stringify({ error: { kind: "not_found", message: `no file ${path}` } }));
        quit(3);
      }
      const buf = readFileSync(path);
      if (buf.includes(0)) {
        stderrLine(JSON.stringify({ error: { kind: "invalid_params", hint: "for bytes: hc exec cat", message: "not a text file" } }));
        quit(6);
      }
      const text = buf.toString("utf8");
      const lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
      const cap = Number(env.FAKE_HC_READ_CAP || 8000000);
      const from = Math.max(1, offset || 1);
      let out = "";
      let last = from - 1;
      for (let i = from - 1; i < lines.length; i += 1) {
        if (Buffer.byteLength(lines[i]) > cap) {
          stderrLine(JSON.stringify({ error: { kind: "invalid_params", message: `line ${i + 1} is over 8 MB` } }));
          quit(6);
        }
        if (Buffer.byteLength(out + lines[i]) > cap) break;
        out += lines[i];
        last = i + 1;
      }
      stdoutRaw(out);
      if (offset || last < lines.length) stderrRaw(`[hc] lines ${from}-${last} of ${lines.length}\n`);
      quit(0);
    } else if (cmd === "--version") {
      stdoutLine("hc 0.0.0 (fake)");
    } else if (cmd === "send") {
      appendFileSync(`${dir}/sent.log`, JSON.stringify({ to: rest[0], text: rest[1] }) + "\n");
    } else {
      stderrLine(`fake hc: no ${cmd}`);
      quit(2);
    }
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    status = e.code;
  }
  const stdoutBytes = Buffer.concat(outs);
  const stderrBytes = Buffer.concat(errs);
  return { status, stdout: stdoutBytes.toString("utf8"), stderr: stderrBytes.toString("utf8"), stdoutBytes, stderrBytes };
}

// office-core's transport shape (OFFICE_HC_TRANSPORT can name this file): one call, in this process.
export default function transport(args, opts = {}) {
  const r = fakeHc(args, { input: opts.input ?? "", env: process.env });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// As a program: the same call, on this process's arguments, stdin and environment.
export function main(argv = process.argv.slice(2)) {
  const r = fakeHc(argv, { input: () => readFileSync(0, "utf8"), env: process.env });
  process.stdout.write(r.stdoutBytes);
  process.stderr.write(r.stderrBytes);
  process.exitCode = r.status;
}
const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
if (process.argv[1] && real(fileURLToPath(import.meta.url)) === real(process.argv[1])) main();
