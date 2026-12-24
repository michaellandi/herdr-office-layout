#!/usr/bin/env node
// A stand-in for `hc`, for the Threads checks that run without Herdr.
// FAKE_HC_DIR holds docs.json (name -> {value, version}) and sent.log (one JSON
// line per `hc send`); FAKE_HC_TERMINALS is JSON: { "t1": { "name": "alice", "parent": "t9", "labels": {...}, "created": 1, "where": "space / tab" }, ... }.
// Understands `connect` (doc.get, doc.set with the version check), `ls --json`, `get <t> --json`, `label`, `--version` and `send`.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";

const dir = process.env.FAKE_HC_DIR;
const docsFile = `${dir}/docs.json`;
const docs = () => (existsSync(docsFile) ? JSON.parse(readFileSync(docsFile, "utf8")) : {});
const terminals = JSON.parse(process.env.FAKE_HC_TERMINALS || "{}");
const [cmd, ...rest] = process.argv.slice(2);

if (cmd === "connect") {
  const req = JSON.parse(readFileSync(0, "utf8").split("\n")[0]);
  const all = docs();
  const { name, value, version } = req.params;
  let out;
  if (req.method === "doc.get") {
    out = { result: all[name] || { value: null, version: 0 } };
  } else if (req.method === "doc.set") {
    const have = (all[name] || { version: 0 }).version;
    if (version !== have) out = { error: { message: "conflict", data: { kind: "conflict" } } };
    else {
      all[name] = { value, version: have + 1 };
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
  const set = existsSync(`${dir}/labels.json`) ? JSON.parse(readFileSync(`${dir}/labels.json`, "utf8"))[address] || {} : {};
  console.log(JSON.stringify({ address, name: t.name, parent: t.parent, state: "live", created_ms: t.created ?? 0, labels: { "office.talk": t.talk, "herdr.space": t.space, ...(t.labels || {}), ...set } }));
} else if (cmd === "ls") {
  console.log(JSON.stringify({ terminals: Object.entries(terminals).map(([address, t]) => ({ address, name: t.name, parent: t.parent, state: "live", where: t.where || "space / tab" })) }));
} else if (cmd === "label") {
  // Labels a test set on a terminal, kept beside the documents: labels.json.
  const file = `${dir}/labels.json`;
  const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const [t, kv] = rest;
  const i = kv.indexOf("=");
  all[t] = { ...(all[t] || {}), [kv.slice(0, i)]: kv.slice(i + 1) };
  writeFileSync(file, JSON.stringify(all));
} else if (cmd === "--version") {
  console.log("hc 0.0.0 (fake)");
} else if (cmd === "send") {
  appendFileSync(`${dir}/sent.log`, JSON.stringify({ to: rest[0], text: rest[1] }) + "\n");
} else {
  console.error(`fake hc: no ${cmd}`);
  process.exit(2);
}
