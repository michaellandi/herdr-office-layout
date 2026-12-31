// Fixtures for the Threads tests (scripts/tests/threads/*.test.mjs): a throwaway
// fake core (scripts/fake-hc.mjs in a temp folder), made-up terminals, runners for
// office-say and the MCP server, and an hc wrapper that can misbehave on purpose.
// Every name here is invented. Nothing reads or writes a real core, app home or
// agent config: HC_BIN is always the wrapper below, HOME and HERDR_APP_HOME are
// temp folders.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync, mkdirSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { settingsValue } from "../../../mods/office/src/settingsdoc.js";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const MOD = here("../../../mods/office/");
export const SAY = join(MOD, "mcp/office-say.mjs");
export const LAUNCHER = join(MOD, "office-say");
export const SERVER = join(MOD, "mcp/office-mcp.mjs");
export const FAKE_HC = here("../../fake-hc.mjs");
const { fakeHc } = await import(pathToFileURL(FAKE_HC).href);
export const NODE = process.execPath;

// A small office: lead's desk in harbor with two helpers (ada, bo) and a
// grandchild (cass, under ada); dev's desk in harbor with one helper (ede);
// gus alone in lighthouse with Talk off; fen already has the MCP tools;
// scout passed office-say check; api is gone (finished).
export const TERMINALS = {
  t1: { name: "lead", labels: { "office.root": "t1", "herdr.space": "harbor" }, created: 1, where: "harbor / main" },
  t2: { name: "ada", parent: "t1", labels: { "office.root": "t1" }, created: 2, where: "harbor / main" },
  t3: { name: "bo", parent: "t1", labels: { "office.root": "t1" }, created: 3, where: "harbor / main" },
  t4: { name: "cass", parent: "t2", labels: { "office.root": "t1" }, created: 4, where: "harbor / main" },
  t5: { name: "dev", labels: { "office.root": "t5", "herdr.space": "harbor" }, created: 5, where: "harbor / docs" },
  t6: { name: "ede", parent: "t5", labels: { "office.root": "t5" }, created: 6, where: "harbor / docs" },
  t7: { name: "gus", talk: "off", labels: { "office.root": "t7", "herdr.space": "lighthouse" }, created: 7, where: "lighthouse / main" },
  t8: { name: "fen", labels: { "office.root": "t8", "office.mcp": "1700000000000", "herdr.space": "web" }, created: 8, where: "web / main" },
  t9: { name: "scout", labels: { "office.root": "t9", "office.threads": "ok:1700000000000", "herdr.space": "web" }, created: 9, where: "web / main" },
  t10: { name: "api", state: "finished", created: 10 },
};

// office.settings as the floor mirrors it (settingsdoc.js), from shared values.
export const settingsDoc = (shared = {}, grants = null, names = {}) => ({ value: settingsValue((n) => shared[n], grants, names), version: 1 });

// An hc wrapper around fake-hc.mjs. FAKE_HC_MODE picks a misbehaviour:
//   (unset)        pass through
//   noanswer       connect prints nothing
//   rpcerror       connect answers an error with no data.kind
//   garbage        get prints text that is not JSON
//   conflict:N     the first N doc.set calls find that someone else wrote first
//                  (the stored doc gains a note from t5 and a new version)
//   sendfail       send exits 1 with a reason on stderr
//   noversion      --version exits 1
//   nodocs         connect errors with "bad name" for every document (a core that refuses)
const WRAPPER = `#!${NODE}
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
const mode = process.env.FAKE_HC_MODE || "";
const dir = process.env.FAKE_HC_DIR;
const args = process.argv.slice(2);
const FAKE = ${JSON.stringify(FAKE_HC)};
if (dir && existsSync(dir)) appendFileSync(dir + "/calls.log", args[0] + "\\n");
const count = (k) => { const f = dir + "/wrapper-" + k; const n = existsSync(f) ? Number(readFileSync(f, "utf8")) : 0; writeFileSync(f, String(n + 1)); return n; };
const conflicts = /^conflict:(\\d+)$/.exec(mode);
if (args[0] === "connect" && (mode === "noanswer" || mode === "rpcerror" || mode === "nodocs" || conflicts)) {
  const input = readFileSync(0, "utf8");
  const req = JSON.parse(input.split("\\n")[0]);
  const answer = (o) => { console.log(JSON.stringify({ jsonrpc: "2.0", id: req.id, ...o })); process.exit(0); };
  if (mode === "noanswer") { process.stderr.write("core asleep\\n"); process.exit(0); }
  if (mode === "rpcerror") answer({ error: { message: "boom" } });
  if (mode === "nodocs") answer({ error: { message: "refused", data: { kind: "bad_request" } } });
  if (req.method === "doc.set" && count("conflict") < Number(conflicts[1])) {
    const file = dir + "/docs.json";
    const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    const d = all[req.params.name] || { value: null, version: 0 };
    if (d.value && Array.isArray(d.value.messages)) d.value.messages.push({ from: "t5", kind: "note", text: "a racing write", at: 1 });
    all[req.params.name] = { value: d.value, version: d.version + 1 };
    writeFileSync(file, JSON.stringify(all));
    answer({ error: { message: "conflict", data: { kind: "conflict" } } });
  }
  const r = spawnSync(process.execPath, [FAKE, ...args], { input, encoding: "utf8", env: process.env });
  process.stdout.write(r.stdout || "");
  process.exit(r.status ?? 1);
} else if (args[0] === "get" && mode === "garbage") {
  console.log("this is not json {");
} else if (args[0] === "send" && mode === "sendfail") {
  process.stderr.write("a half-typed draft is in the way\\n");
  process.exit(1);
} else if (args[0] === "--version" && mode === "noversion") {
  process.stderr.write("broken install\\n");
  process.exit(1);
} else {
  (await import(${JSON.stringify(pathToFileURL(FAKE_HC).href)})).main(args);
}
`;

// A fake core in a fresh temp folder. `docs` are core documents; with
// `settings` (default true) office.settings is there, so the office is open.
export function fakeCore({ terminals = TERMINALS, docs = {}, settings = true, shared = {}, grants = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hol-threads-"));
  const hc = join(dir, "hc.mjs");
  writeFileSync(hc, WRAPPER);
  chmodSync(hc, 0o755);
  mkdirSync(join(dir, "app-home"));
  mkdirSync(join(dir, "home"));
  const all = { ...(settings ? { "office.settings": settingsDoc(shared, grants) } : {}), ...docs };
  writeFileSync(join(dir, "docs.json"), JSON.stringify(all));
  writeFileSync(join(dir, "wrapper-conflict"), "0");
  const lines = (f) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean) : []);
  const core = {
    dir,
    hc,
    terminals,
    // The environment for a program run as terminal `me` ("" = no HC_TERMINAL_ID).
    env(me = "", extra = {}) {
      const e = {
        PATH: process.env.PATH,
        HOME: join(dir, "home"),
        HC_BIN: hc,
        FAKE_HC_DIR: dir,
        FAKE_HC_DOCLOG: join(dir, "docnames.log"),
        FAKE_HC_TERMINALS: JSON.stringify(terminals),
        HERDR_APP_HOME: join(dir, "app-home"),
        // Under --experimental-test-coverage, children must write to the runner's folder to count.
        NODE_V8_COVERAGE: process.env.NODE_V8_COVERAGE,
        ...extra,
      };
      if (me) e.HC_TERMINAL_ID = me;
      for (const [k, v] of Object.entries(e)) if (v === undefined) delete e[k];
      return e;
    },
    docs: () => (existsSync(join(dir, "docs.json")) ? JSON.parse(readFileSync(join(dir, "docs.json"), "utf8")) : {}),
    doc: (name) => core.docs()[name]?.value ?? null,
    thread: (id) => core.doc(`office.thread.${id}`),
    index: () => core.doc("office.threads")?.ids || [],
    setDoc(name, value) {
      const all = core.docs();
      all[name] = { value, version: (all[name]?.version || 0) + 1 };
      writeFileSync(join(dir, "docs.json"), JSON.stringify(all));
    },
    sent: () => lines("sent.log").map((l) => JSON.parse(l)),
    labels: () => (existsSync(join(dir, "labels.json")) ? JSON.parse(readFileSync(join(dir, "labels.json"), "utf8")) : {}),
    docNames: () => lines("docnames.log"),
    calls: () => lines("calls.log"),
    // Wait for detached `hc send` children to log `n` sends (or give up after ~4 s).
    async settle(n) {
      for (let i = 0; i < 200 && core.sent().length < n; i += 1) await new Promise((r) => setTimeout(r, 20));
      return core.sent();
    },
    // Wait a little for stray detached sends, then remove the folder.
    async cleanup() {
      await new Promise((r) => setTimeout(r, 150));
      rmSync(dir, { recursive: true, force: true });
    },
  };
  return core;
}

// The in-process answer for office-core (its setTransport): the same fake core,
// called as a function instead of a node process per call, and logged to
// calls.log as the wrapper does. A misbehaviour (FAKE_HC_MODE) lives in the
// wrapper, so a call made in a mode goes the spawned way, through the wrapper.
export function inProcessTransport(wrapper) {
  return (args, opts = {}) => {
    if (process.env.FAKE_HC_MODE) return spawnSync(wrapper, args, { encoding: "utf8", ...opts });
    const dir = process.env.FAKE_HC_DIR;
    if (dir && existsSync(dir)) appendFileSync(join(dir, "calls.log"), `${args[0]}\n`);
    const r = fakeHc(args, { input: opts.input ?? "", env: process.env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
}

// For tests that import office-core in this process: office-core reads HC_BIN
// once, at import, so it points at one wrapper for the whole file (removed on
// exit; what spawned calls and detached sends run), and its transport answers
// in-process (inProcessTransport). Switch cores with use(). Await it before
// importing office-core or anything that imports it.
let shared = null;
export async function inProcess() {
  if (!shared) {
    const dir = mkdtempSync(join(tmpdir(), "hol-threads-hc-"));
    shared = join(dir, "hc.mjs");
    writeFileSync(shared, WRAPPER);
    chmodSync(shared, 0o755);
    process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  }
  process.env.HC_BIN = shared;
  const core = await import("../../../mods/office/mcp/office-core.mjs");
  core.setTransport(inProcessTransport(shared));
  return shared;
}

// Make this process act as terminal `me` ("" = none) on `core`, with an hc misbehaviour `mode`.
export function use(core, me = "", mode = "") {
  const env = core.env(me);
  for (const k of ["FAKE_HC_DIR", "FAKE_HC_DOCLOG", "FAKE_HC_TERMINALS"]) process.env[k] = env[k];
  if (me) process.env.HC_TERMINAL_ID = me;
  else delete process.env.HC_TERMINAL_ID;
  if (mode) process.env.FAKE_HC_MODE = mode;
  else delete process.env.FAKE_HC_MODE;
  delete process.env.HERDR_THREAD;
  return core;
}

// office-say as a program, as terminal `me`. Options: input (stdin), env (extra), launcher (run through sh).
export function say(core, me, args, { input = "", env = {}, launcher = false } = {}) {
  const argv = launcher ? ["sh", [LAUNCHER, ...args]] : [NODE, ["--no-warnings", SAY, ...args]];
  return spawnSync(argv[0], argv[1], { encoding: "utf8", input, env: core.env(me, env), timeout: 60000 });
}

// A thread document value with the given messages (made up).
export function threadValue({ id = "th-test0001", topic = "Port the parser", from = "t1", members = ["t1", "t2"], messages = [], names, created = 1000 } = {}) {
  return { id, topic, from, members, created, ...(names ? { names } : {}), messages };
}

// A client for one MCP server process. Close it with await close(): stdin is
// ended so the server exits by itself (and writes its coverage).
export function mcp(core, me, extra = {}) {
  const p = spawn(NODE, ["--no-warnings", SERVER], { env: core.env(me, extra), stdio: ["pipe", "pipe", "pipe"] });
  const waiting = new Map();
  const stray = [];
  let stderr = "";
  let buf = "";
  p.stderr.on("data", (d) => { stderr += d; });
  p.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const msg = JSON.parse(line);
      const w = waiting.get(msg.id);
      if (w) { waiting.delete(msg.id); w(msg); } else stray.push(msg);
    }
  });
  const exited = new Promise((r) => p.on("exit", (code) => r(code)));
  let n = 0;
  const c = {
    p,
    stray,
    stderr: () => stderr,
    request(method, params, id) {
      n += 1;
      const rid = id ?? n;
      return new Promise((resolve) => {
        waiting.set(rid, resolve);
        p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: rid, method, ...(params === undefined ? {} : { params }) }) + "\n");
      });
    },
    notify: (method, params) => p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, ...(params === undefined ? {} : { params }) }) + "\n"),
    raw: (s) => p.stdin.write(s),
    async init(protocolVersion = "2025-06-18") {
      return (await c.request("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "test-client", version: "1" } })).result;
    },
    async call(name, args) {
      return (await c.request("tools/call", { name, arguments: args })).result;
    },
    // Wait for the next reply nobody asked for by id (id null, a parse error).
    async nextStray() {
      for (let i = 0; i < 200 && !stray.length; i += 1) await new Promise((r) => setTimeout(r, 10));
      return stray.shift();
    },
    async close() {
      p.stdin.end();
      const t = setTimeout(() => p.kill(), 5000);
      const code = await exited;
      clearTimeout(t);
      return code;
    },
  };
  return c;
}

// The structured result of a tool call (2025-06-18), or the parsed JSON text.
export const data = (r) => r.structuredContent ?? (r.isError ? { error: { message: r.content[0].text } } : JSON.parse(r.content[0].text));
