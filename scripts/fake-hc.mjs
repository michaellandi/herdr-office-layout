#!/usr/bin/env node
// A stand-in for `hc`, for the Threads checks that run without Herdr.
// FAKE_HC_DIR holds docs.json (name -> {value, version}) and sent.log (one JSON
// line per `hc send`); FAKE_HC_TERMINALS is JSON: { "t1": { "name": "alice", "parent": "t9", "labels": {...}, "created": 1, "where": "space / tab" }, ... }.
// Understands `connect` (doc.get, doc.set with the version check), `ls --json`, `get <t> --json`, `label`,
// `run` (logged to runs.log), `kill` (with the terminals below it), `rm`, `--version` and `send`.
// FAKE_HC_MACHINES (a JSON list) are the other machines: `machine ls`, and documents with `on` (kept as "MACHINE:name").
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";

const dir = process.env.FAKE_HC_DIR;
const docsFile = `${dir}/docs.json`;
const docs = () => (existsSync(docsFile) ? JSON.parse(readFileSync(docsFile, "utf8")) : {});
// Terminals from the environment, plus what run, kill and rm changed (terminals.json):
// an entry there overrides, and null means removed.
const termFile = `${dir}/terminals.json`;
const changed = () => (existsSync(termFile) ? JSON.parse(readFileSync(termFile, "utf8")) : {});
const terminals = Object.fromEntries(Object.entries({ ...JSON.parse(process.env.FAKE_HC_TERMINALS || "{}"), ...changed() }).filter(([, t]) => t));
const change = (address, t) => writeFileSync(termFile, JSON.stringify({ ...changed(), [address]: t }));
const live = (t) => (t.state || "live") === "live";
const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "connect") {
  const req = JSON.parse(readFileSync(0, "utf8").split("\n")[0]);
  const all = docs();
  const { name: bare, value, version, on } = req.params;
  // Another machine's core (`on`): its documents are kept as "MACHINE:name"; a machine not in FAKE_HC_MACHINES is unknown.
  // FAKE_HC_DOWN: machines that are listed but cannot be reached.
  if (on && (!JSON.parse(process.env.FAKE_HC_MACHINES || "[]").includes(on) || JSON.parse(process.env.FAKE_HC_DOWN || "[]").includes(on))) {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { message: "machine_unknown", data: { kind: "machine_unknown" } } }));
    process.exit(0);
  }
  const name = bare;
  const key = on ? `${on}:${bare}` : bare;
  if (process.env.FAKE_HC_DOCLOG) appendFileSync(process.env.FAKE_HC_DOCLOG, `${name}\n`);
  // As hc 0.1.23: a document name is 1-32 of a-z 0-9 . _ -.
  if (!/^[a-z0-9._-]{1,32}$/.test(String(name))) {
    console.log(JSON.stringify({ jsonrpc: "2.0", id: req.id, error: { message: `bad name "${name}"`, data: { kind: "bad_request" } } }));
    process.exit(0);
  }
  let out;
  if (req.method === "doc.get") {
    out = { result: all[key] || { value: null, version: 0 } };
  } else if (req.method === "doc.set") {
    const have = (all[key] || { version: 0 }).version;
    if (version !== have) out = { error: { message: "conflict", data: { kind: "conflict" } } };
    else {
      all[key] = { value, version: have + 1 };
      writeFileSync(docsFile, JSON.stringify(all));
      out = { result: { version: have + 1 } };
    }
  } else out = { error: { message: `unknown method ${req.method}` } };
  console.log(JSON.stringify({ jsonrpc: "2.0", id: req.id, ...out }));
} else if (cmd === "get") {
  const key = rest[0];
  const hit = Object.entries(terminals).find(([a, t]) => a === key || t.name === key);
  if (!hit) {
    console.error(JSON.stringify({ error: { kind: "not_found" } }));
    process.exit(3);
  }
  const [address, t] = hit;
  if (!live(t)) {
    console.log(JSON.stringify({ address, name: t.name, parent: t.parent, state: t.state, exit_code: t.exit_code ?? null, screen: t.screen || "" }));
    process.exit(0);
  }
  const set = existsSync(`${dir}/labels.json`) ? JSON.parse(readFileSync(`${dir}/labels.json`, "utf8"))[address] || {} : {};
  console.log(JSON.stringify({ address, name: t.name, parent: t.parent, state: "live", status: t.status, agent: t.agent, cwd: t.cwd, foreground: t.argv ? { argv: t.argv } : undefined, created_ms: t.created ?? 0, labels: { "office.talk": t.talk, "herdr.space": t.space, ...(t.labels || {}), ...set } }));
} else if (cmd === "ls") {
  console.log(JSON.stringify({ terminals: Object.entries(terminals).filter(([, t]) => live(t)).map(([address, t]) => ({ address, name: t.name, parent: t.parent, state: "live", agent: t.agent, status: t.status, where: t.where || "space / tab" })) }));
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
  const died = process.env.FAKE_HC_EXIT !== undefined && process.env.FAKE_HC_EXIT !== "";
  change(address, {
    name: opt("--name"), parent: opt("--parent"), labels: {}, created: Date.now(),
    status: died ? undefined : "idle", state: died ? "finished" : "live", agent: rest[at + 1],
    ...(died ? { exit_code: Number(process.env.FAKE_HC_EXIT), screen: process.env.FAKE_HC_SCREEN || "" } : {}),
  });
  console.log(JSON.stringify({ address, name: opt("--name"), parent: opt("--parent"), state: died ? "finished" : "live" }));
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
    console.error(JSON.stringify({ error: { kind: t ? "live" : "not_found" } }));
    process.exit(3);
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
  writeFileSync(file, JSON.stringify(all));
} else if (cmd === "machine" && rest[0] === "ls") {
  if (process.env.FAKE_HC_MACHINES === "garbage") {
    console.log("not json");
    process.exit(0);
  }
  console.log(JSON.stringify({ machines: JSON.parse(process.env.FAKE_HC_MACHINES || "[]").map((name) => ({ name, state: "connected" })) }));
} else if (cmd === "exec") {
  // coreHasNode asks `hc exec -- sh -c 'command -v node'`. FAKE_HC_NODE is that
  // path when the stand-in core should have one; otherwise node is missing.
  const node = process.env.FAKE_HC_NODE || "";
  if (node.startsWith("/")) {
    console.log(node);
    process.exit(0);
  }
  process.exit(1);
} else if (cmd === "--version") {
  console.log("hc 0.0.0 (fake)");
} else if (cmd === "send") {
  appendFileSync(`${dir}/sent.log`, JSON.stringify({ to: rest[0], text: rest[1] }) + "\n");
} else {
  console.error(`fake hc: no ${cmd}`);
  process.exit(2);
}
