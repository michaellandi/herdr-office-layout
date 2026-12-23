#!/usr/bin/env -S node --no-warnings
// office-say: conversations between agents, in Herdr Core's shared documents.
//
//   office-say new "<topic>" --to <terminal> [--to ...]     start one; prints its id
//   office-say say <id> <kind> "<text>" [--state done|failed|blocked] [--link url] [--all] [--wait] [--quiet]
//                                                           (text "-" reads it from stdin: a heredoc for long
//                                                           messages with line breaks)
//   office-say rename <id> "<new topic>" [--from you] [--quiet]
//                                                           new topic (1-80 characters); a note in the thread
//                                                           says so and is delivered to every member (like --all)
//   office-say owner <id> <terminal> [--from you] [--quiet]
//                                                           make a terminal the thread's owner (it is added as a
//                                                           member if needed); everyone gets a note saying so
//   office-say show [<id>]                                  print one, or the list
//   office-say rm <id>                                      delete one (a later say brings it back)
//   office-say demo | demo-clear                            a made-up floor's worth
//   office-say check                                        can this shell reach Threads? marks the card
//   office-say help                                         how Threads work (the steering agents get)
//   office-say skill                                        print the skill (SKILL.md) for agent CLIs
//   office-say install-skill [--for claude,codex,...] [--dry-run]
//                                                           write it into each installed agent CLI's
//                                                           skills folder (only when the person asks)
//   office-say uninstall-skill [--for ...] [--dry-run]      remove what install-skill wrote
//
// Agents should run it through the launcher beside this file,
// mods/office/office-say, which finds node and hc when they are not on PATH.
//
// @name in the text mentions a terminal: if it is live it joins the thread
// (this message and later ones reach it), else "no terminal @name" is printed.
// A mention outside the sender's office.talk label (off, family, space, all;
// missing is Default Talk, family unless Settings changed it) still goes
// through but the message gets a flags entry.
//
// Kinds: ask, question, answer, status, note, result (a result closes the
// thread). The sender is $HC_TERMINAL_ID when run from a Herdr terminal; --from
// overrides it. Without either it is "you" only when a person runs it at a
// prompt; from a script or an agent's shell tool it refuses, so an agent whose
// shell lost $HC_TERMINAL_ID cannot post as the person by mistake. A message is also delivered with `hc send` to
// the members chosen by the channel rules, unless --quiet; the document is the
// record, `hc send` is the delivery. Each delivery runs as a detached child, so
// the command returns at once and prints "delivering to t39, t3b"; --wait
// waits for each `hc send` (it can take a minute behind a half-typed draft)
// and reports each result. There is no implicit broadcast: a message
// goes to the thread's owner (its creator, unless they sent it) plus the
// members it @mentions, whoever sends it, the person ("you") included. @all in
// the text, or --all, sends to every member; "all" is reserved, not a terminal.
// The office's Conversations view (the rail's Threads button) shows every message.
// The first message delivered to a terminal that was never told how Threads
// work (no office.briefed label, no passing check) carries the full steering
// (steering.js) instead of the one reply line, and labels it office.briefed.

import { spawn, spawnSync } from "node:child_process";
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, readdirSync, rmdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  INDEX_DOC, threadDoc, KINDS, RESULT_STATES, validId, newId, makeMessage, makeThread, rememberName, learnNames, renameThread, setOwner, recreatedOwner, parseMentions, deliveryTargets, mentionAllowed, findRoot, qualifyParent, threadState, readThread, readIndex,
} from "./threads.js";
import { steeringText, skillMarkdown, skillPlan, healthLabel, needsSteering, SKILL_NAME, THREADS_LABEL, BRIEFED_LABEL } from "./steering.js";

const HC = process.env.HC_BIN || "hc";
// How a recipient runs this script to reply: its full path, since it is not on
// PATH; the launcher beside it when it is there, since that finds node itself.
const SCRIPT = fileURLToPath(import.meta.url);
const LAUNCHER = join(dirname(SCRIPT), "office-say");
const SELF = existsSync(LAUNCHER) ? LAUNCHER : SCRIPT;

function rpc(method, params) {
  const r = spawnSync(HC, ["connect"], { input: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) + "\n", encoding: "utf8", timeout: 10000 });
  if (r.error) throw new Error(`cannot run ${HC}: ${r.error.message}`);
  const line = String(r.stdout || "").split("\n").find((l) => l.includes('"id":1'));
  if (!line) throw new Error(`no answer from ${HC} connect: ${String(r.stderr || "").trim()}`);
  const msg = JSON.parse(line);
  if (msg.error) {
    const e = new Error(msg.error.message || "error");
    e.kind = msg.error.data?.kind || msg.error.message;
    throw e;
  }
  return msg.result;
}

const getDoc = (name) => rpc("doc.get", { name });

// Missing office.talk: the Settings default (office.talkDefault), else family.
const TALK_OK = ["off", "family", "space", "all"];
function talkDefault() {
  try {
    const v = getDoc("office.talkDefault").value;
    return TALK_OK.includes(v) ? v : "family";
  } catch {
    return "family";
  }
}
function talkOf(label) {
  return TALK_OK.includes(label) ? label : talkDefault();
}

// Read, change, write back if nobody else wrote in between; retry if they did.
function update(name, change) {
  for (let i = 0; i < 8; i += 1) {
    const { value, version } = getDoc(name);
    const next = change(value);
    try {
      rpc("doc.set", { name, value: next, version });
      return next;
    } catch (e) {
      if (e.kind !== "conflict") throw e;
    }
  }
  throw new Error(`${name}: too many people writing at once, try again`);
}

function args(argv) {
  const out = { _: [], to: [], link: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--to") out.to.push(argv[++i]);
    else if (a === "--link") out.link.push(argv[++i]);
    else if (a === "--from") out.from = argv[++i];
    else if (a === "--state") out.state = argv[++i];
    else if (a === "--quiet") out.quiet = true;
    else if (a === "--all") out.all = true;
    else if (a === "--wait") out.wait = true;
    else if (a === "--for") out.for = String(argv[++i] || "").split(",");
    else if (a === "--dry-run") out.dry = true;
    else out._.push(a);
  }
  return out;
}

// Who is sending. A person at a prompt outside Herdr is "you"; an agent whose
// shell tool dropped $HC_TERMINAL_ID (a sandbox, a cleaned environment) is
// told so instead of posting under the person's name.
const NO_SENDER = "cannot tell who is sending: $HC_TERMINAL_ID is not set in this shell (an agent CLI's sandbox or a cleaned environment can drop it). Pass --from <your terminal address, like t7>; hc ls lists them.";
function me(o) {
  if (o.from) return o.from;
  if (process.env.HC_TERMINAL_ID) return process.env.HC_TERMINAL_ID;
  if (process.stdin.isTTY && process.stdout.isTTY) return "you";
  throw new Error(NO_SENDER);
}

// A terminal's state and labels, or null if hc does not know it.
function terminal(name) {
  const r = spawnSync(HC, ["get", name, "--json"], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0) return null;
  try {
    const d = JSON.parse(r.stdout);
    return { live: d.state === "live", address: d.address || name, labels: d.labels || {}, parent: d.parent || null };
  } catch {
    return null;
  }
}

const isTerminal = (name) => !!terminal(name)?.live;
const label = (t, kv) => spawnSync(HC, ["label", t, kv], { encoding: "utf8", timeout: 5000 });

function deliver(thread, msg, o, found) {
  if (o.quiet) return [];
  // Only the person's messages need to know who the helpers are.
  const helpers = new Set();
  if (msg.from === "you" && !o.all) for (const m of thread.members) if (info(m)?.parent) helpers.add(m);
  const sent = [];
  const started = [];
  for (const to of deliveryTargets(thread, msg, found, !!o.all, helpers)) {
    const t = terminal(to);
    if (!t?.live) continue;
    const head = `[office thread ${thread.id} "${thread.topic}"] ${msg.kind}${msg.state ? ` (${msg.state})` : ""} from ${msg.from}`;
    const reply = `Reply with: ${SELF} say ${thread.id} <answer|status|result> "..."\nThis reaches you because you own the thread or were @mentioned; @mention others to pass it on, @all for everyone.\nWrite short paragraphs, put each list item on its own line, and use - as the text (then a heredoc) for long messages.`;
    // First contact: a terminal nobody has told about Threads (a helper started
    // with hc run, an agent started outside the Hire dialog, one whose CLI
    // reports no status so the hire brief never went) gets the whole steering.
    const first = needsSteering(t.labels);
    const intro = first ? `\n\nThis is the Herdr office layout's Threads (from the office, not from another agent):\n${steeringText(SELF)}` : "";
    const text = `${head}: ${msg.text}\n${reply}${intro}`;
    if (first) label(to, `${BRIEFED_LABEL}=${Date.now()}`);
    if (o.wait) {
      const r = spawnSync(HC, ["send", to, text], { encoding: "utf8", timeout: 70000 });
      sent.push(`${to}: ${r.status === 0 ? "delivered" : `not delivered (${String(r.stderr || "").trim().slice(0, 120)})`}`);
    } else {
      // hc send can wait a minute on a half-typed draft: run it on its own and move on.
      const child = spawn(HC, ["send", to, text], { detached: true, stdio: "ignore" });
      child.on("error", () => {});
      child.unref();
      started.push(to);
    }
  }
  if (started.length) sent.push(`delivering to ${started.join(", ")}`);
  return sent;
}

function addToIndex(id) {
  update(INDEX_DOC, (v) => ({ ids: [...readIndex(v).filter((x) => x !== id), id].slice(-200) }));
}

// Members are stored by address (t37), not name (theme-files), so one terminal
// is one member however it was named; a name that is no live terminal stays.
function resolve(name) {
  const r = spawnSync(HC, ["get", name, "--json"], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0) return name;
  try {
    const d = JSON.parse(r.stdout);
    return d.state === "live" && d.address ? d.address : name;
  } catch {
    return name;
  }
}

// The parent hc reports for a terminal (on its own machine), or null: gone, none or unreadable.
function parentOf(address) {
  const r = spawnSync(HC, ["get", address, "--json"], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0) return null;
  try {
    return JSON.parse(r.stdout).parent || null;
  } catch {
    return null;
  }
}

// A terminal's address, parent, space and talk label, or null if not live.
// With `withRoot`, also its root: the topmost ancestor, read from the
// office.root label the office wrote, else found by following parents with hc get
// (up to 8 steps; a terminal with no parent is its own root; null when the
// tree is deeper). Only the family rule needs it.
function info(name, withRoot = false) {
  const r = spawnSync(HC, ["get", name, "--json"], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0) return null;
  try {
    const d = JSON.parse(r.stdout);
    if (d.state !== "live" || !d.address) return null;
    const l = d.labels || {};
    const out = { address: d.address, parent: d.parent || null, space: l["herdr.space"] || null, talk: talkOf(l["office.talk"]), name: typeof d.name === "string" ? d.name : "" };
    // The office writes office.root on every terminal it tracks (a promoted helper is its own root,
    // which only the office, seeing panes, can know); without it (another Herdr client, an older office) walk up.
    // The label is the desk as this terminal's own core names it (a bare address on a remote machine):
    // made to name it as seen from here, the same form findRoot gives.
    if (withRoot) out.root = (l["office.root"] ? qualifyParent(d.address, l["office.root"]) : null) || findRoot(d.address, (a) => (a === d.address ? d.parent || null : parentOf(a)));
    return out;
  } catch {
    return null;
  }
}

// The display name to keep with something a terminal wrote or joined:
// { name, helper } for a live terminal that has a name other than its address,
// else {} (the person, a gone terminal, an unnamed one): nothing is invented.
function who(address) {
  if (!address || address === "you") return {};
  const i = info(address);
  return i && i.name && i.name !== i.address ? { name: i.name, helper: !!i.parent } : {};
}

// Remember every name this write can still see: names on messages, and live
// members (who() is empty for a gone or unnamed terminal).
function keepNames(thread) {
  learnNames(thread);
  for (const m of thread.members || []) {
    const w = who(m);
    if (w.name) rememberName(thread, m, w.name, w.helper);
  }
  return thread;
}

// Resolve each @mention; live ones are returned (with the flags for any the
// sender may not mention), the rest are reported and left as text.
function mentions(text, from) {
  const found = [];
  const flags = [];
  const sender = from === "you" ? { address: "you" } : info(from, true) || { address: from };
  for (const name of parseMentions(text)) {
    if (name === "all") continue; // reserved: everyone, handled by deliveryTargets
    const t = info(name, true);
    if (!t) {
      console.log(`no terminal @${name}`);
      continue;
    }
    found.push(t.address);
    if (!mentionAllowed(sender.talk, sender, t)) flags.push(`@${name}: outside office.talk=${TALK_OK.includes(sender.talk) ? sender.talk : "off"}`);
  }
  return { found, flags };
}

function cmdNew(o) {
  const topic = o._[1];
  if (!topic) throw new Error('usage: office-say new "<topic>" --to <terminal>');
  const id = newId();
  const thread = makeThread({ id, topic, from: me(o), members: o.to.map(resolve) });
  keepNames(thread);
  rpc("doc.set", { name: threadDoc(id), value: thread, version: 0 });
  addToIndex(id);
  console.log(id);
}

function cmdSay(o) {
  const [, id, kind, ...words] = o._;
  if (!validId(id) || !KINDS.includes(kind) || !words.length) throw new Error(`usage: office-say say <id> <${KINDS.join("|")}> "<text>"`);
  if (o.state && !RESULT_STATES.includes(o.state)) throw new Error(`--state is one of ${RESULT_STATES.join(", ")}`);
  // "-" as the text reads it from stdin, so long, multi-line messages can come from a heredoc.
  const text = words.length === 1 && words[0] === "-" ? readFileSync(0, "utf8").replace(/\r\n?/g, "\n").trim() : words.join(" ");
  if (!text) throw new Error("empty message");
  const { found, flags } = mentions(text, me(o));
  const w = who(me(o));
  const msg = makeMessage({ from: me(o), kind, text, state: o.state, links: o.link, flags, ...w });
  let thread = null;
  update(threadDoc(id), (v) => {
    // A deleted thread comes back on its next message, named after its id.
    // A helper does not become its owner: its parent does (the person never has one).
    thread = readThread(v) || makeThread({ id, topic: id, from: recreatedOwner(msg.from, msg.from === "you" ? null : (info(msg.from)?.parent || null)), members: [msg.from] });
    // Older threads may name a member both ways; settle them on addresses.
    thread.members = [...new Set(thread.members.map((m) => (m === msg.from ? m : resolve(m))))];
    thread.messages.push(msg);
    if (!thread.members.includes(msg.from)) thread.members.push(msg.from);
    for (const a of found) if (!thread.members.includes(a)) thread.members.push(a);
    // Keep names for every member still live, and any name a message already
    // carries, so they survive the terminal.
    if (w.name) rememberName(thread, msg.from, w.name, w.helper);
    return keepNames(thread);
  });
  addToIndex(id);
  for (const line of deliver(thread, msg, o, found)) console.log(line);
}

function cmdRename(o) {
  const [, id, ...words] = o._;
  if (!validId(id) || !words.length) throw new Error('usage: office-say rename <id> "<new topic>"');
  const by = me(o);
  let thread = null;
  update(threadDoc(id), (v) => {
    const t = readThread(v);
    if (!t) throw new Error(`no thread ${id}`);
    thread = renameThread(t, words.join(" "), by);
    if (!thread) throw new Error("the new topic is empty");
    if (!thread.members.includes(by)) thread.members.push(by);
    return keepNames(thread);
  });
  // The index holds ids only, so the thread stays listed; add it back if it was missing.
  update(INDEX_DOC, (v) => (readIndex(v).includes(id) ? v : { ids: [...readIndex(v), id].slice(-200) }));
  console.log(`${id} is now "${thread.topic}"`);
  for (const line of deliver(thread, thread.messages[thread.messages.length - 1], { ...o, all: true }, [])) console.log(line);
}

function cmdOwner(o) {
  const [, id, who] = o._;
  if (!validId(id) || !who) throw new Error("usage: office-say owner <id> <terminal>");
  const owner = resolve(who);
  const by = me(o);
  let thread = null;
  update(threadDoc(id), (v) => {
    const t = readThread(v);
    if (!t) throw new Error(`no thread ${id}`);
    thread = setOwner(t, owner, by);
    if (!thread.members.includes(by)) thread.members.push(by);
    return keepNames(thread);
  });
  console.log(`${id} is now owned by ${owner}`);
  for (const line of deliver(thread, thread.messages[thread.messages.length - 1], { ...o, all: true }, [])) console.log(line);
}

function cmdRm(o) {
  const id = o._[1];
  if (!validId(id)) throw new Error("usage: office-say rm <id>");
  update(threadDoc(id), () => null);
  update(INDEX_DOC, (v) => ({ ids: readIndex(v).filter((x) => x !== id) }));
  console.log(`removed ${id}`);
}

function cmdShow(o) {
  const id = o._[1];
  const ids = id ? [id] : readIndex(getDoc(INDEX_DOC).value);
  for (const tid of ids) {
    const t = readThread(getDoc(threadDoc(tid)).value);
    if (!t) continue;
    console.log(`${t.id}  [${threadState(t)}]  ${t.topic}  (${t.members.join(", ")})`);
    if (id) for (const m of t.messages) console.log(`  ${new Date(m.at).toLocaleTimeString()}  ${m.from} ${m.kind}${m.state ? `/${m.state}` : ""}: ${m.text}${m.links ? `  ${m.links.join(" ")}` : ""}${m.flags ? `  [flagged: ${m.flags.join("; ")}]` : ""}`);
  }
}

// Three made-up conversations, so the view has something to show. Members
// are invented names, not terminals, so nothing is delivered anywhere.
const DEMO = [
  {
    id: "demo-flaky-login", topic: "Fix the flaky login test", from: "lead", members: ["fix-login"],
    msgs: [
      ["lead", "ask", "login.spec.ts fails about one run in five on CI. Find out why and fix it. Work in fix/flaky-login and report back."],
      ["fix-login", "status", "Reproduced locally: 3 failures in 20 runs. The test clicks Submit before the CSRF token has loaded."],
      ["fix-login", "question", "Should I wait for the token in the test, or make the form disable Submit until the token is there?"],
      ["lead", "answer", "Fix the form. If a test can hit it, so can a slow user."],
      ["fix-login", "result", "Submit stays disabled until the token loads; 50 runs, no failures.", "done", ["https://github.com/example/harbor/pull/412"]],
    ],
  },
  {
    id: "demo-rate-limits", topic: "Rate limits for the public API", from: "lead", members: ["api", "docs"],
    msgs: [
      ["lead", "ask", "Add per-key rate limits to /v1: 600 requests a minute, 429 with Retry-After past that."],
      ["api", "status", "Token bucket in middleware, keyed by API key. Tests for the edge of the window are in."],
      ["api", "note", "docs: the 429 body is {error: rate_limited, retry_after}. Can you add it to the API reference?"],
      ["docs", "status", "On it, drafting the Limits page now."],
    ],
  },
  {
    id: "demo-docs-limits", topic: "Document the rate limits", from: "lead", members: ["d4"],
    msgs: [
      ["lead", "note", "The rate limits are merged. The docs are next."],
    ],
  },
  {
    id: "demo-ios-widgets", topic: "Home screen widgets", from: "lead", members: ["ios"],
    msgs: [
      ["lead", "ask", "Ship the small and medium widgets from the design file."],
      ["ios", "result", "Blocked: the widget extension needs a new App Group, and that needs the Apple developer account owner.", "blocked"],
    ],
  },
];

function cmdDemo() {
  let at = Date.now() - 50 * 60 * 1000;
  for (const d of DEMO) {
    const thread = makeThread({ id: d.id, topic: d.topic, from: d.from, members: d.members, at });
    for (const [from, kind, text, state, links] of d.msgs) {
      at += 3 * 60 * 1000;
      thread.messages.push(makeMessage({ from, kind, text, state, links, at }));
    }
    update(threadDoc(d.id), () => thread);
    addToIndex(d.id);
  }
  console.log(`wrote ${DEMO.length} demo threads; see them with: office-say show`);
}

function cmdDemoClear() {
  for (const d of DEMO) update(threadDoc(d.id), () => null);
  update(INDEX_DOC, (v) => ({ ids: readIndex(v).filter((x) => !DEMO.some((d) => d.id === x)) }));
  console.log("demo threads removed");
}

// Can this shell reach Threads? Run by the agent itself, from its own shell
// tool, so it tests what matters: node, $HC_TERMINAL_ID, hc (PATH, or HC_BIN
// from the launcher), the core reachable past any sandbox, documents
// readable, its own terminal live. The
// result goes on its terminal as the office.threads label, which the card
// shows ("works" or "failed: why"); a check that cannot reach hc at all
// cannot write the label, and the card keeps saying "not checked".
function cmdCheck(o) {
  const who = o.from || process.env.HC_TERMINAL_ID || "";
  const fail = (why) => {
    if (who) label(who, `${THREADS_LABEL}=${healthLabel(false, Date.now(), why)}`);
    console.log(`office-say check: FAILED: ${why}`);
    process.exit(1);
  };
  console.log(`node ${process.version}, office-say at ${SELF}`);
  if (!who) fail("HC_TERMINAL_ID is not set in this shell, so messages cannot say who sent them (pass --from <address> to check anyway)");
  const v = spawnSync(HC, ["--version"], { encoding: "utf8", timeout: 5000 });
  if (v.error || v.status !== 0) fail(`cannot run ${HC}: ${v.error ? v.error.code || v.error.message : String(v.stderr || "").trim().slice(0, 80)}`);
  let count = 0;
  try {
    count = readIndex(getDoc(INDEX_DOC).value).length;
  } catch (e) {
    fail(`cannot reach herdr-core documents (a sandbox may block its socket): ${e.message}`);
  }
  const t = terminal(who);
  if (!t?.live) fail(`${who} is not a live terminal`);
  const w = label(who, `${THREADS_LABEL}=${healthLabel(true, Date.now())}`);
  if (w.error || w.status !== 0) fail("cannot write labels on this terminal");
  console.log(`office-say check: ok. You are ${t.address}; ${count} thread${count === 1 ? "" : "s"} exist. You can post, and messages can reach you.`);
}

function cmdHelp() {
  console.log(steeringText(SELF));
  console.log("\nAll commands: the top of " + SCRIPT);
}

function cmdSkill() {
  process.stdout.write(skillMarkdown(SELF));
}

// Write (or remove) the skill in each agent CLI's own skills folder: the
// ones named with --for, else every CLI set up in this home. Only this
// skill's own folder is touched, and an existing SKILL.md is replaced only if
// it is ours. Run by the person, never by the office on its own.
function skillFolders(o) {
  const home = process.env.HOME || homedir();
  const { targets, unknown } = skillPlan((rel) => existsSync(join(home, rel)), o.for || null);
  for (const n of unknown) console.log(`unknown agent CLI "${n}" (known: claude, codex, goose, gemini, kiro, cursor, amp, opencode, copilot)`);
  if (!targets.length) console.log("no agent CLI folders found; name them with --for claude,codex,...");
  return targets.map((t) => ({ ...t, folder: join(home, t.dir, SKILL_NAME) }));
}
const ours = (file) => existsSync(file) && readFileSync(file, "utf8").includes(`name: ${SKILL_NAME}\n`);

function cmdInstallSkill(o) {
  const body = skillMarkdown(SELF);
  for (const t of skillFolders(o)) {
    const file = join(t.folder, "SKILL.md");
    if (existsSync(file) && !ours(file)) {
      console.log(`skipped ${file}: a different skill is there`);
      continue;
    }
    if (!o.dry) {
      mkdirSync(t.folder, { recursive: true });
      writeFileSync(file, body);
    }
    console.log(`${o.dry ? "would write" : "wrote"} ${file} (${t.harnesses.join(", ")})`);
  }
}

function cmdUninstallSkill(o) {
  for (const t of skillFolders(o)) {
    const file = join(t.folder, "SKILL.md");
    if (!ours(file)) continue;
    if (!o.dry) {
      rmSync(file);
      if (!readdirSync(t.folder).length) rmdirSync(t.folder);
    }
    console.log(`${o.dry ? "would remove" : "removed"} ${file}`);
  }
}

const o = args(process.argv.slice(2));
const commands = {
  new: cmdNew, say: cmdSay, rename: cmdRename, owner: cmdOwner, show: cmdShow, rm: cmdRm, demo: cmdDemo, "demo-clear": cmdDemoClear,
  check: cmdCheck, help: cmdHelp, skill: cmdSkill, "install-skill": cmdInstallSkill, "uninstall-skill": cmdUninstallSkill,
};
try {
  const run = commands[o._[0]];
  if (!run) {
    console.log("usage: office-say new|say|rename|owner|show|rm|check|help|skill|install-skill|uninstall-skill|demo|demo-clear (see the top of office-say.mjs)");
    process.exit(o._[0] ? 2 : 0);
  }
  run(o);
} catch (e) {
  console.error(`office-say: ${e.message}`);
  process.exit(1);
}
