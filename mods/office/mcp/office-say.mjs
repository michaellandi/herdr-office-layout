#!/usr/bin/env -S node --no-warnings
// office-say: conversations between agents, in Herdr Core's shared documents.
//
//   office-say new "<topic>" --to <terminal> [--to ...]     start one; prints its id
//   office-say say <id> <kind> "<text>" [--state done|failed|blocked] [--link url] [--all] [--wait] [--quiet] [--split]
//                                                           (text "-" reads it from stdin: a heredoc for long
//                                                           messages with line breaks; over 4000 characters is
//                                                           an error, or with --split numbered parts)
//   office-say rename <id> "<new topic>" [--from you] [--quiet]
//                                                           new topic (1-80 characters); a note in the thread
//                                                           says so and is delivered to every member (like --all)
//   office-say owner <id> <terminal> [--from you] [--quiet]
//                                                           make a terminal the thread's owner (it is added as a
//                                                           member if needed); everyone gets a note saying so
//   office-say show [<id>]                                  print one, or the list
//   office-say rm <id>                                      delete one (a later say brings it back)
//   office-say rejoin OLD=NEW[:NAME] ... [--why TEXT]       re-hired agents (Team, Re-hire) take their old
//                                                           places in every thread here; one note in each
//   office-say remote-copy MACHINE NODE ROOT                the office's copy on another machine, from the
//                                                           files on disk, checked before it is used (remote-copy.mjs)
//   office-say kiro-claim <terminal>                        record which Kiro session a terminal runs
//                                                           (label office.session), when only one can be it
//   office-say demo | demo-clear                            a made-up floor's worth
//   office-say check                                        can this shell reach Threads? marks the card
//   office-say help                                         how Threads work (the steering agents get)
//   office-say skill                                        print the skill (SKILL.md) for agent CLIs
//   office-say install-skill [--for claude,codex,...] [--dry-run]
//                                                           write it into each installed agent CLI's
//                                                           skills folder (only when the person asks)
//   office-say uninstall-skill [--for ...] [--dry-run]      remove what install-skill wrote
//   office-say mcp                                          the Threads MCP server on stdio (office-mcp.mjs)
//   office-say artifact put <path> --title T [--kind K] [--lang L] [--note N] [--ttl 7d] [--thread ID] [--share NAME]...
//   office-say artifact put --text - --title T | --url URL --title T     the text from stdin, or a link
//   office-say artifact put --id ar-x [<path>|--text -] [--base N] [--title T] [--note N] [--ttl T|none]
//                                                           a new version of your own, or a change to title, note, ttl
//   office-say artifact list [--mine] [--kind K] [--thread ID] [--limit N] [--older-than MS]
//   office-say artifact show <id> [--version N]             read one (--json for the whole result)
//   office-say artifact share <id> [--add NAME]... [--remove NAME]...
//   office-say artifact attach <id> [--thread ID] [--version N] [--text "..."] [--kind note]
//   office-say artifact rm <id> [--version N]               delete your artifact (or one version)
//   office-say artifact sweep                               remove what has expired
//                                                           (the same as the artifact_ tools, in artifact-core.mjs)
//   --on <machine>                                          (any thread command) the thread is kept on that
//                                                           machine's core; without it an id that is not here
//                                                           is looked for on each machine, and new keeps a
//                                                           thread with an agent there on that machine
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

import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, readdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import {
  KINDS, RESULT_STATES, validId, makeMessage, makeThread, threadState,
} from "../src/threads.js";
import { steeringText, skillMarkdown, skillPlan, healthLabel, SKILL_NAME, THREADS_LABEL } from "../src/steering.js";
import { rejoinNote } from "../src/rehire.js";
import {
  HC, hcRun, SAY_PATH as SELF, SAY_SCRIPT as SCRIPT, setOn, useThread, getThread, setMeta, listThreads, terminal, label, mentions as resolveMentions, checkText, splitText, addToIndex, dropFromIndex, createThread, postMessage, renameTopic, changeOwner, removeThread, deliver, rejoinThreads,
} from "./office-core.mjs";

// The rpc, the reads and writes, names, Talk, mentions and delivery are in
// office-core.mjs, shared with the MCP server (office-mcp.mjs): this file is the command.

function args(argv) {
  const out = { _: [], to: [], link: [], share: [], add: [], remove: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--to") out.to.push(argv[++i]);
    else if (a === "--link") out.link.push(argv[++i]);
    else if (a === "--from") out.from = argv[++i];
    else if (a === "--state") out.state = argv[++i];
    else if (a === "--quiet") out.quiet = true;
    else if (a === "--all") out.all = true;
    else if (a === "--wait") out.wait = true;
    else if (a === "--split") out.split = true;
    else if (a === "--for") out.for = String(argv[++i] || "").split(",");
    else if (a === "--dry-run") out.dry = true;
    else if (a === "--on") out.on = argv[++i];
    else if (a === "--share") out.share.push(argv[++i]);
    else if (a === "--add") out.add.push(argv[++i]);
    else if (a === "--remove") out.remove.push(argv[++i]);
    else if (a === "--mine") out.mine = true;
    else if (a === "--json") out.json = true;
    else if (a === "--why") out.why = argv[++i];
    else if (["--title", "--kind", "--lang", "--note", "--ttl", "--id", "--base", "--thread", "--text", "--url", "--version", "--limit", "--older-than"].includes(a)) out[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = argv[++i];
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

// Resolve @mentions, printing each name that is no live terminal (it stays text).
function mentions(text, from) {
  const r = resolveMentions(text, from);
  for (const name of r.missing) console.log(`no terminal @${name}`);
  return r;
}

function cmdNew(o) {
  const topic = o._[1];
  if (!topic) throw new Error('usage: office-say new "<topic>" --to <terminal>');
  console.log(createThread({ topic, from: me(o), to: o.to }).id);
}

function cmdSay(o) {
  const [, id, kind, ...words] = o._;
  if (!validId(id) || !KINDS.includes(kind) || !words.length) throw new Error(`usage: office-say say <id> <${KINDS.join("|")}> "<text>"`);
  if (o.state && !RESULT_STATES.includes(o.state)) throw new Error(`--state is one of ${RESULT_STATES.join(", ")}`);
  // "-" as the text reads it from stdin, so long, multi-line messages can come from a heredoc.
  const text = words.length === 1 && words[0] === "-" ? readFileSync(0, "utf8").replace(/\r\n?/g, "\n").trim() : words.join(" ");
  if (!text) throw new Error("empty message");
  const from = me(o);
  // Too long is an error, never a quiet cut; --split sends numbered parts instead.
  // A result's state and the links go with the last part, so the thread closes once.
  const parts = o.split ? splitText(text) : [checkText(text, "shorten it, or add --split to send it in numbered parts")];
  parts.forEach((part, i) => {
    const last = i === parts.length - 1;
    const resolved = mentions(part, from);
    const { thread, msg, found } = postMessage({ id, kind: last ? kind : kind === "result" ? "status" : kind, text: part, state: last ? o.state : undefined, links: last ? o.link : [], from, resolved, create: true });
    for (const line of deliver(thread, msg, o, found)) console.log(line);
  });
}

function cmdRename(o) {
  const [, id, ...words] = o._;
  if (!validId(id) || !words.length) throw new Error('usage: office-say rename <id> "<new topic>"');
  const { thread, msg } = renameTopic({ id, topic: words.join(" "), by: me(o) });
  console.log(`${id} is now "${thread.topic}"`);
  for (const line of deliver(thread, msg, { ...o, all: true }, [])) console.log(line);
}

function cmdOwner(o) {
  const [, id, who] = o._;
  if (!validId(id) || !who) throw new Error("usage: office-say owner <id> <terminal>");
  const { thread, msg, owner } = changeOwner({ id, owner: who, by: me(o) });
  console.log(`${id} is now owned by ${owner}`);
  for (const line of deliver(thread, msg, { ...o, all: true }, [])) console.log(line);
}

// rejoin t31=t52:Bo t32=t53:docs:helper --why "its tab was closed"
function cmdRejoin(o) {
  const pairs = o._.slice(1).map((w) => {
    const m = String(w).match(/^([A-Za-z0-9/_-]+)=([A-Za-z0-9/_-]+)(?::([^:]*))?(?::(helper))?$/);
    return m ? { old: m[1], address: m[2], name: m[3] || "", helper: m[4] === "helper" } : null;
  });
  if (!pairs.length || pairs.some((p) => !p)) throw new Error("usage: office-say rejoin OLD=NEW[:NAME[:helper]] ... [--why TEXT]");
  const changed = rejoinThreads({ pairs, text: (back) => rejoinNote(back, o.why) });
  console.log(o.json ? JSON.stringify({ threads: changed }) : changed.length ? `rejoined ${changed.join(", ")}` : "no thread names them");
}

// remote-copy studio /usr/bin/node /home/you/.local/share/herdr-office: one JSON line (remote-copy.mjs).
async function cmdRemoteCopy(o) {
  const [, machine, node, root] = o._;
  if (!machine || !node || !root) throw new Error("usage: office-say remote-copy MACHINE NODE ROOT");
  const { remoteCopy } = await import("./remote-copy.mjs");
  const r = remoteCopy({ machine, node, root });
  console.log(JSON.stringify(r));
  if (r.state !== "ok") process.exitCode = 1;
}

// kiro-claim t7: { id } when one session can only be its own (kiro-session.mjs).
async function cmdKiroClaim(o) {
  const address = o._[1];
  if (!address) throw new Error("usage: office-say kiro-claim <terminal>");
  const { claimSession, lockRoot } = await import("./kiro-session.mjs");
  const { appHomeHere } = await import("./office-helpers.mjs");
  console.log(JSON.stringify(claimSession(address, lockRoot(appHomeHere()))));
}

function cmdRm(o) {
  const id = o._[1];
  if (!validId(id)) throw new Error("usage: office-say rm <id>");
  removeThread(id);
  console.log(`removed ${id}`);
}

function cmdShow(o) {
  const id = o._[1];
  const ids = id ? [id] : listThreads();
  for (const tid of ids) {
    // One thread: every message, its archive pages too. The list: the main documents only.
    const t = getThread(tid, id ? { last: Infinity } : undefined);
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
    const { version } = setMeta(d.id, () => thread);
    addToIndex(d.id, version);
  }
  console.log(`wrote ${DEMO.length} demo threads; see them with: office-say show`);
}

function cmdDemoClear() {
  for (const d of DEMO) removeThread(d.id);
  dropFromIndex((x) => DEMO.some((d) => d.id === x));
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
  const v = hcRun(["--version"], { timeout: 5000 });
  if (v.error || v.status !== 0) fail(`cannot run ${HC}: ${v.error ? v.error.code || v.error.message : String(v.stderr || "").trim().slice(0, 80)}`);
  let count = 0;
  try {
    count = listThreads().length;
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

// Artifacts (artifact-core.mjs): the same operations as the artifact_ tools.
const intOf = (v, name) => {
  const n = v === undefined ? undefined : Number(v);
  if (n !== undefined && !Number.isInteger(n)) throw new Error(`--${name} is a whole number`);
  return n;
};
// The arguments that were given: nothing undefined, no empty list.
const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
// "label value" when there is a value, else nothing: one line of output.
const note = (label, v) => (v && v.length ? [`${label}${Array.isArray(v) ? v.join("; ") : v}`] : []);
const USAGE = {
  show: "usage: office-say artifact show <id> [--version N]",
  share: "usage: office-say artifact share <id> --add NAME [--remove NAME]",
  attach: "usage: office-say artifact attach <id> --thread ID",
  rm: "usage: office-say artifact rm <id> [--version N]",
};
async function cmdArtifact(o) {
  const A = await import("./artifact-core.mjs");
  const sub = o._[1];
  const id = o._[2];
  const from = me(o);
  const text = o.text === "-" ? readFileSync(0, "utf8") : o.text;
  const version = intOf(o.version, "version");
  const show = (data, lines) => console.log(o.json ? JSON.stringify(data, null, 1) : lines(data).join("\n"));
  const one = (d) => `${d.id}  v${d.version}  ${d.kind}  ${d.title}${d.url ? `  ${d.url}` : ""}${d.expires_at ? `  expires ${d.expires_at}` : ""}`;
  if (USAGE[sub] && !id) throw new Error(USAGE[sub]);
  if (sub === "put") {
    const args = given({ title: o.title, path: o._[2], text, url: o.url, kind: o.kind, lang: o.lang, note: o.note, ttl: o.ttl, id: o.id, base: intOf(o.base, "base"), thread: o.thread, share: o.share });
    try {
      show(A.put(from, args), (d) => [one(d), ...note("attached to ", d.attached && d.attached.thread), ...note("flagged: ", d.flags)]);
    } catch (e) {
      // A refusal about the file also says so in the thread, when there is one.
      const noted = A.noteRefusal(from, o.thread || process.env.HERDR_THREAD, String(o._[2] || o.url || o.title || "something").split("/").pop(), e.code, e.message);
      throw new Error(`${[e.code, e.message].filter(Boolean).join(": ")}${noted ? ` (a note was left in ${noted})` : ""}`);
    }
  } else if (sub === "list") {
    const d = A.list(from, given({ mine: o.mine, kind: o.kind, thread: o.thread, limit: intOf(o.limit, "limit"), older_than: intOf(o.olderThan, "older-than") }));
    show(d, (x) => [...(x.artifacts.length ? x.artifacts.map((a) => `${a.id}  v${a.version}  ${a.kind}  ${a.title}  (${a.author}, ${a.updated})`) : ["no artifacts"]), ...note("more: --older-than ", x.more && String(x.older_than))]);
  } else if (sub === "show") {
    show(A.get(from, given({ id, version })), (x) => [`${x.id}  v${x.version}  ${x.kind}  ${x.title}  by ${x.author}`, ...note("", x.url), ...note("", x.path), ...note("\n", x.text), ...note("[cut: the text is longer, read the rest from the path]", x.truncated && " ")]);
  } else if (sub === "share") {
    show(A.share(from, given({ id, add: o.add, remove: o.remove })), (x) => [`${x.id} is shared with ${x.members.join(", ") || "nobody else"}`, ...note("flagged: ", x.flags)]);
  } else if (sub === "attach") {
    show(A.attach(from, given({ id, thread: o.thread || process.env.HERDR_THREAD, version, text, kind: o.kind })), (x) => [`attached ${x.id} v${x.version} to ${x.thread}`, ...note("", x.delivery)]);
  } else if (sub === "rm") {
    show(A.remove(from, given({ id, version })), (x) => [`removed ${x.removed} of ${x.id}`]);
  } else if (sub === "sweep") {
    show(A.sweep(), (x) => [`expired ${x.expired.length}, dropped ${x.dropped.length}`]);
  } else {
    throw new Error("usage: office-say artifact put|list|show|share|attach|rm|sweep (see the top of office-say.mjs)");
  }
}

// The Threads MCP server on stdin and stdout (office-mcp.mjs), started through
// this launcher so a client's config needs no node or hc path:
//   {"command": "sh", "args": ["<app home>/mods/office/office-say", "mcp"]}
async function cmdMcp() {
  const { serve } = await import("./office-mcp.mjs");
  serve();
}

const o = args(process.argv.slice(2));
const commands = {
  new: cmdNew, say: cmdSay, rename: cmdRename, owner: cmdOwner, show: cmdShow, rm: cmdRm, demo: cmdDemo, "demo-clear": cmdDemoClear,
  rejoin: cmdRejoin, "kiro-claim": cmdKiroClaim, "remote-copy": cmdRemoteCopy,
  check: cmdCheck, help: cmdHelp, skill: cmdSkill, "install-skill": cmdInstallSkill, "uninstall-skill": cmdUninstallSkill,
  mcp: cmdMcp, artifact: cmdArtifact,
};
try {
  const run = commands[o._[0]];
  if (!run) {
    console.log("usage: office-say new|say|rename|owner|show|rm|rejoin|kiro-claim|remote-copy|check|help|skill|install-skill|uninstall-skill|mcp|artifact|demo|demo-clear (see the top of office-say.mjs)");
    process.exit(o._[0] ? 2 : 0);
  }
  // A thread kept on another machine: --on names it (the Threads view does), else
  // an id that is not here is looked for on each machine. new goes where its members are.
  if (o.on) setOn(o.on);
  else if (["say", "rename", "owner", "rm", "show"].includes(o._[0]) && o._[1]) useThread(o._[1]);
  await run(o);
} catch (e) {
  console.error(`office-say: ${e.message}`);
  process.exit(1);
}
