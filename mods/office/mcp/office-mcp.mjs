#!/usr/bin/env -S node --no-warnings
// office-mcp: Threads as typed tools, an MCP server over stdio (JSON-RPC 2.0,
// one message per line). The same operations as office-say, through the same
// code (office-core.mjs), without the shell: no heredocs or quoting, and a
// message that cannot be posted as written is an error, never quietly changed.
//
//   office_me    helper_hire    helper_list    helper_done
//   thread_list    thread_show    thread_new    thread_say    thread_rename    thread_owner
//   artifact_put    artifact_list    artifact_get    artifact_share    artifact_attach    artifact_delete
//
// It works against the Herdr core of the machine it runs on. On another
// machine the office copies these files there (remote.js) and mirrors the
// settings that machine needs into its core, so an agent there gets its own
// machine's Threads, helpers and office_me; the office reads those threads
// from this computer.
//
// Start it with "office-say mcp" (the launcher finds node and hc). Who is
// speaking comes from the environment, never from an argument:
// HC_TERMINAL_ID (Herdr sets it in every terminal). HERDR_THREAD, when set,
// is the thread to use when a tool is given no id. HC_SESSION and HC_BIN pass
// through to hc as for office-say. Threads tools are thread_*, helpers helper_*,
// the caller's own setup is office_me, artifacts artifact_* (artifact-core.mjs).

import { readFileSync, realpathSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { KINDS, RESULT_STATES, MAX_TEXT, validId, sortThreads, threadState, messageCount } from "../src/threads.js";
import { OfficeError, setOn, useThread, terminal, label, listIds, loadThread, getThread, createThread, postMessage, renameTopic, changeOwner, mentions, info, deliver, checkText as coreCheckText, splitText } from "./office-core.mjs";
import { mcpInstructions, MCP_LABEL, reportThreadOf as reportThreadLabel } from "../src/steering.js";
import { officeMe, officeSettings } from "./office-me.mjs";
import { helperHire, helperList, helperDone } from "./office-helpers.mjs";
import * as artifacts from "./artifact-core.mjs";

const A = artifacts.A;

export const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_TOPIC = 200;
const MAX_RENAME = 80;
const MAX_LINKS = 8;
const MAX_LINK = 400;
const NEW_KINDS = KINDS.filter((k) => k !== "result" && k !== "answer");

// The guidance, from steering.js (the same pieces as the typed hire brief,
// which a hire that gets this server no longer receives).
export const INSTRUCTIONS = mcpInstructions();

const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const idProp = str("Thread id such as th-abc123. Default: your report thread (office_me shows it), else HERDR_THREAD.");

export const TOOLS = [
  {
    name: "office_me",
    description: "Your own setup in this office, as your card shows it: address, name, machine, space, desk and parent; your Hire switch and helper limit, your tree's budget used and left, your Talk, and where each comes from; your labels; whether the person's answers are typed for you; the threads you are in. Read only. A helper with no office.root label gets `unknown` (promoted or not cannot be told) and no switches. On another machine it is that machine's own office: its Threads, helpers and settings.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "helper_hire",
    description: "Start a helper agent under you, as the office's + Hire does: the agent's own settings, no trust flags, in your space's start folder. Checks your Hire switch and your tree's budget first and refuses with the reason. The task is typed in once the helper is idle, ending with how to report in its thread (a new one you own, or the one you pass). Returns its address, name, thread and the budget left. The helper starts on your own machine.",
    inputSchema: {
      type: "object",
      properties: {
        name: str("A short handle for the helper: 1 to 32 of a-z, 0-9, - and _, unique among live terminals.", { pattern: "^[a-z0-9_-]{1,32}$" }),
        task: str("Its first prompt: an exact scope (what to do, which files, what to leave alone) and how to report back.", { minLength: 1 }),
        agent: str("Which agent to start, by the office's agent key (such as kiro or claude). Default: the same CLI you are."),
        thread: str("A thread for it to report in (it joins). Default: your team thread, made once."),
        team: { type: "boolean", description: "Make it a sub-coordinator: it gets its own team thread for the helpers it hires, and posts one summary in yours. Default false." },
      },
      required: ["name", "task"],
      additionalProperties: false,
    },
  },
  {
    name: "helper_list",
    description: "Your own helpers, and theirs, with status, how long, and whether each is over your tree's budget or not allowed. Read only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "helper_done",
    description: "End one of your helpers (any depth below you) and remove it; its own helpers end with it. Refuses anything outside your tree.",
    inputSchema: {
      type: "object",
      properties: { address: str("The helper's address (such as t9) or name.", { minLength: 1 }) },
      required: ["address"],
      additionalProperties: false,
    },
    annotations: { destructiveHint: true },
  },
  {
    name: "thread_list",
    description: "List threads, newest activity first: id, topic, state (open, waiting, done, failed, blocked), owner, members, message count, last message time.",
    inputSchema: {
      type: "object",
      properties: {
        mine: { type: "boolean", description: "Only threads you are a member of. Default false." },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "How many to return. Default 20." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "thread_show",
    description: "Read one thread: topic, state, owner, members and its last messages (oldest first). Say how many with last.",
    inputSchema: {
      type: "object",
      properties: { id: idProp, last: { type: "integer", minimum: 1, maximum: 100, description: "How many of the newest messages. Default 10." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "thread_new",
    description: "Start a thread you own, with a first message that is delivered to the terminals in to. Returns the thread id.",
    inputSchema: {
      type: "object",
      properties: {
        topic: str(`What the thread is about, 1 to ${MAX_TOPIC} characters (shown as its title).`, { minLength: 1, maxLength: MAX_TOPIC }),
        to: { type: "array", items: { type: "string" }, description: "Live terminals (names or addresses like t9) to add and send the first message to." },
        text: str(`The first message, at most ${MAX_TEXT} characters.`, { minLength: 1 }),
        kind: { type: "string", enum: NEW_KINDS, description: "Kind of the first message. Default ask." },
      },
      required: ["topic", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "thread_say",
    description: "Post a message to a thread. Delivered to the owner and to terminals you @mention. A result needs a state and closes the thread.",
    inputSchema: {
      type: "object",
      properties: {
        id: idProp,
        kind: { type: "string", enum: KINDS, description: "ask or question (need something), answer, status or note, result (finished)." },
        text: str(`The message, at most ${MAX_TEXT} characters; longer is an error unless split is true.`, { minLength: 1 }),
        state: { type: "string", enum: RESULT_STATES, description: "Only for kind result: done, failed or blocked." },
        links: { type: "array", items: { type: "string", maxLength: MAX_LINK }, maxItems: MAX_LINKS, description: "Optional URLs to attach." },
        split: { type: "boolean", description: `Send text over ${MAX_TEXT} characters as numbered parts instead of failing. Default false.` },
      },
      required: ["kind", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "thread_rename",
    description: `Give a thread a new topic (1 to ${MAX_RENAME} characters). A note is posted and every member gets it.`,
    inputSchema: {
      type: "object",
      properties: { id: idProp, topic: str(`The new topic, 1 to ${MAX_RENAME} characters.`, { minLength: 1, maxLength: MAX_RENAME }) },
      required: ["topic"],
      additionalProperties: false,
    },
  },
  {
    name: "thread_owner",
    description: "Make a live terminal the owner of a thread (it gets all replies). It joins as a member; a note is posted and every member gets it.",
    inputSchema: {
      type: "object",
      properties: { id: idProp, owner: str("The terminal that becomes the owner: its name or address, such as t9.", { minLength: 1 }) },
      required: ["owner"],
      additionalProperties: false,
    },
  },
  {
    name: "artifact_put",
    description: "Share something the person or other agents should look at but that does not ship: a draft (markdown), a patch (diff) to discuss, an image or screenshot, a report, a file or a link (url). Code, docs and tests meant to ship go in the repo on a branch, not here; a draft awaiting review goes here first, then the repo once approved. Never put secrets in it. Give one of path (a file under your working folder), text (what you wrote) or url (http or https). The bytes are copied; up to 8 MiB a version, never cut, an error says so. A new artifact needs a title. Pass id to add a version to your own artifact (base: the version you read), or id with only title, note or ttl to change those. ttl (seconds, or 30m, 12h, 7d; none clears) makes it expire; without one it is kept until deleted. thread attaches it to a thread at once (artifact_attach does the same later); share names agents to give it to. A refused put (too large, bad link, path outside your folder, store full) also leaves a note in your thread. Returns its id.",
    inputSchema: {
      type: "object",
      properties: {
        title: str("What to call it, 1 to 120 characters. Required for a new artifact.", { maxLength: 120 }),
        path: str("A file under your working folder (relative to it, or absolute). Not for secrets or key files."),
        text: str("The content itself, when it is not in a file."),
        url: str("A web address, http or https only. Makes a link: it has no versions, and the same address again adds a 'shared' line."),
        kind: { type: "string", enum: A.KINDS.filter((k) => k !== "link"), description: "Only to override the guess from the file name and first bytes." },
        lang: str("The language, for kind code."),
        note: str("A short note on this version, up to 400 characters.", { maxLength: 400 }),
        ttl: { description: "Time to live: seconds, or 30m, 12h, 7d. none (or 0) clears it. Default: kept until deleted.", oneOf: [{ type: "integer", minimum: 0 }, { type: "string" }] },
        id: str("An artifact of yours: a new version (with path or text), or a change to title, note or ttl."),
        base: { type: "integer", minimum: 1, description: "With id: the version you read. A newer one is an error (stale_base)." },
        thread: str("Attach it to this thread at once (a message from you)."),
        share: { type: "array", items: { type: "string" }, description: "Live terminals (names or addresses) to share it with; outside your Talk is allowed and flagged." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "artifact_list",
    description: "List the artifacts you can see (yours, your tree's, ones shared with you, ones attached to your threads), newest first, 20 a page: id, title, kind, version, size, author, updated. Metadata only: artifact_get reads one.",
    inputSchema: {
      type: "object",
      properties: {
        mine: { type: "boolean", description: "Only yours." },
        thread: str("Only ones attached to this thread."),
        kind: { type: "string", enum: A.KINDS, description: "Only this kind." },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "How many. Default 20." },
        older_than: { type: "number", description: "The older_than a previous list returned, for the next page." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "artifact_get",
    description: "Read one artifact you can see: its metadata and versions, and for text kinds (markdown, text, code, diff) the text, up to 256 KB (truncated is set, never silent). For a link: its url and who shared it. path is the stored file on this machine, for any kind. Give version for an older one.",
    inputSchema: {
      type: "object",
      properties: { id: str("The artifact id, such as ar-abc123."), version: { type: "integer", minimum: 1, description: "Default: the latest." } },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "artifact_share",
    description: "Change who an artifact is shared with, like adding members to a thread. Only the author and the agents in the author's tree may. add and remove take live terminals (names or addresses). Anyone shared with can see it. Adding someone outside your Talk permission is allowed and flagged, as a mention is.",
    inputSchema: {
      type: "object",
      properties: {
        id: str("The artifact id."),
        add: { type: "array", items: { type: "string" }, description: "Terminals to share it with." },
        remove: { type: "array", items: { type: "string" }, description: "Terminals to stop sharing it with." },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "artifact_attach",
    description: "Post a thread message that carries an artifact, so the thread's members see it (and can read it with artifact_get). text defaults to 'Attached: title'; mentions in it work as in thread_say. thread defaults to your report thread, else HERDR_THREAD. A thread kept on another machine takes only that machine's artifacts for now.",
    inputSchema: {
      type: "object",
      properties: {
        id: str("The artifact id."),
        thread: idProp,
        version: { type: "integer", minimum: 1, description: "Default: the latest." },
        text: str("The message. Default: Attached: title (kind, version)."),
        kind: { type: "string", enum: KINDS.filter((k) => k !== "result"), description: "The message kind. Default note." },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "artifact_delete",
    description: "Delete your own artifact, or one version of it (version). Its files go at once; the thread chips say it was removed. Nothing else is ever deleted for you: only a ttl you set expires an artifact.",
    inputSchema: {
      type: "object",
      properties: { id: str("The artifact id."), version: { type: "integer", minimum: 1, description: "Only this version." } },
      required: ["id"],
      additionalProperties: false,
    },
  },
];

const fail = (message, code = "bad_input", extra = {}) => new OfficeError(message, code, extra);

// The terminal that is speaking. Read tools do not need one; writes do.
function speaker(env) {
  const id = String(env.HC_TERMINAL_ID || "").trim();
  if (!id) throw fail("no HC_TERMINAL_ID in the environment: this server must run inside a Herdr terminal to post", "no_identity");
  return id;
}

// The id a thread tool uses: the one given, else the caller's report thread
// (office.thread), else HERDR_THREAD.
function reportThreadOf(env) {
  const me = String(env.HC_TERMINAL_ID || "").trim();
  if (!me) return undefined;
  // terminal() is null for an unknown or unreachable terminal; it does not throw.
  return reportThreadLabel(terminal(me)?.labels) || undefined;
}

function threadId(args, env) {
  const id = args.id ?? reportThreadOf(env) ?? env.HERDR_THREAD;
  if (id === undefined || id === "") throw fail("no thread id: pass id (you have no report thread, and HERDR_THREAD is not set)");
  if (!validId(id)) throw fail(`"${id}" is not a thread id (they look like th-abc123)`, "unknown_thread");
  // Kept on another machine (a thread with an agent there): work on it there.
  useThread(id);
  return id;
}

function existing(id) {
  const t = loadThread(id);
  if (!t) throw fail(`no thread ${id}`, "unknown_thread");
  return t;
}

const iso = (at) => new Date(at).toISOString();

function view(t) {
  const last = t.messages[t.messages.length - 1];
  return { id: t.id, topic: t.topic, state: threadState(t), owner: t.from, members: t.members, messages: messageCount(t), last_at: iso(last ? last.at : t.created) };
}

function viewMessage(m) {
  return { from: m.from, ...(m.name ? { name: m.name } : {}), kind: m.kind, ...(m.state ? { state: m.state } : {}), text: m.text, at: iso(m.at), ...(m.links ? { links: m.links } : {}), ...(m.artifacts ? { artifacts: m.artifacts } : {}), ...(m.flags ? { flags: m.flags } : {}) };
}

function checkText(text, hint = "shorten it, or pass split: true to send it in numbered parts") {
  if (typeof text !== "string" || !text.trim()) throw fail("text is empty");
  coreCheckText(text, hint);
}

// Mentions that name no live terminal stop the post: they would be plain text
// and the person meant to reach someone.
function checkMentions(text, from) {
  const r = mentions(text, from);
  if (r.missing.length) {
    throw fail(`no live terminal ${r.missing.map((n) => `@${n}`).join(", ")}. Nothing was posted: fix the name, or put it in quotes or backticks if it is not a mention`, "unknown_mention", { missing: r.missing });
  }
  return r;
}

// Delivery is office-say's, footer included: the recipient may not have this server.
const send = (thread, msg, found, all = false) => deliver(thread, msg, { all }, found);

// What a caller is told about mentions its Talk does not cover: they were
// delivered and flagged on the message (the person sees the flag), not blocked.
const flagged = (flags) => (flags.length ? { flags, warning: "delivered, but flagged: outside your Talk permission (office.talk); the person sees the flag" } : { flags: [] });

const HANDLERS = {
  office_me(_args, env) {
    return officeMe(speaker(env));
  },

  helper_hire(args, env) {
    return helperHire(speaker(env), args);
  },

  helper_list(_args, env) {
    return helperList(speaker(env));
  },

  helper_done(args, env) {
    return helperDone(speaker(env), args);
  },

  artifact_put(args, env) {
    const me = speaker(env);
    try {
      return artifacts.put(me, args);
    } catch (e) {
      // A refused put also says so in the thread: the one named, else yours.
      if (e instanceof OfficeError && artifacts.A.REFUSED.includes(e.code)) {
        const thread = args.thread ?? reportThreadOf(env) ?? env.HERDR_THREAD;
        const what = typeof args.path === "string" ? args.path.split("/").pop() : typeof args.url === "string" ? args.url.slice(0, 80) : args.title || "something";
        const noted = artifacts.noteRefusal(me, thread, what, e.code, e.message);
        e.extra = { ...(e.extra || {}), ...(noted ? { noted_in: noted } : {}) };
      }
      throw e;
    }
  },

  artifact_list(args, env) {
    return artifacts.list(speaker(env), args);
  },

  artifact_get(args, env) {
    return artifacts.get(speaker(env), args);
  },

  artifact_share(args, env) {
    return artifacts.share(speaker(env), args);
  },

  artifact_attach(args, env) {
    const me = speaker(env);
    const thread = args.thread ?? reportThreadOf(env) ?? env.HERDR_THREAD;
    return artifacts.attach(me, { ...args, thread });
  },

  artifact_delete(args, env) {
    return artifacts.remove(speaker(env), args);
  },

  thread_list(args) {
    const limit = args.limit ?? 20;
    const ids = listIds().slice(args.mine ? -100 : -limit);
    const me = args.mine ? String(process.env.HC_TERMINAL_ID || "").trim() : "";
    if (args.mine && !me) throw fail("mine needs HC_TERMINAL_ID in the environment", "no_identity");
    let threads = ids.map(loadThread).filter(Boolean);
    if (args.mine) threads = threads.filter((t) => t.members.includes(me));
    const report = reportThreadOf(process.env);
    const list = sortThreads(threads).slice(0, limit).map((t) => ({ ...view(t), ...(t.id === report ? { report_thread: true } : {}) }));
    return { threads: list, count: list.length, ...(report ? { report_thread: report } : {}) };
  },

  thread_show(args, env) {
    const id = threadId(args, env);
    existing(id);
    const n = args.last ?? 10;
    // Older messages may be in archive pages: getThread reads them as needed.
    const t = getThread(id, { last: n });
    const shown = t.messages.slice(-n);
    return { ...view(t), omitted: messageCount(t) - shown.length, shown: shown.map(viewMessage) };
  },

  thread_new(args, env) {
    const from = speaker(env);
    const topic = String(args.topic ?? "").replace(/\s+/g, " ").trim();
    if (!topic) throw fail("topic is empty");
    if (topic.length > MAX_TOPIC) throw fail(`topic is ${topic.length} characters; the limit is ${MAX_TOPIC}`, "too_long", { limit: MAX_TOPIC, length: topic.length });
    const kind = args.kind ?? "ask";
    if (!NEW_KINDS.includes(kind)) throw fail(`kind "${kind}" cannot open a thread; use one of ${NEW_KINDS.join(", ")}`);
    checkText(args.text, "shorten it; post the rest with thread_say (split: true sends long text in parts)");
    const to = [];
    const bad = [];
    for (const name of Array.isArray(args.to) ? args.to : []) {
      const i = typeof name === "string" ? info(name.replace(/^@/, "")) : null;
      if (!i) bad.push(String(name));
      else if (i.address !== from && !to.includes(i.address)) to.push(i.address);
    }
    if (bad.length) throw fail(`no live terminal ${bad.join(", ")}. Nothing was created`, "unknown_mention", { missing: bad });
    const resolved = checkMentions(args.text, from);
    const thread = createThread({ topic, from, to });
    const { thread: t, msg, found } = postMessage({ id: thread.id, kind, text: args.text, from, resolved, extra: to });
    return { id: t.id, topic: t.topic, owner: t.from, members: t.members, delivery: send(t, msg, found), ...flagged(msg.flags || []) };
  },

  thread_say(args, env) {
    const from = speaker(env);
    const id = threadId(args, env);
    if (!KINDS.includes(args.kind)) throw fail(`kind must be one of ${KINDS.join(", ")}`);
    if (args.kind === "result") {
      if (!RESULT_STATES.includes(args.state)) throw fail(`a result needs state: one of ${RESULT_STATES.join(", ")}`);
    } else if (args.state !== undefined) {
      throw fail(`state is only for kind result (this is ${args.kind}); drop it`);
    }
    if (args.split !== undefined && typeof args.split !== "boolean") throw fail("split is true or false");
    if (typeof args.text !== "string" || !args.text.trim()) throw fail("text is empty");
    const parts = args.split ? splitText(args.text) : [args.text];
    if (!args.split) checkText(args.text);
    const links = args.links ?? [];
    if (!Array.isArray(links) || links.length > MAX_LINKS || links.some((l) => typeof l !== "string" || !l || l.length > MAX_LINK)) throw fail(`links: at most ${MAX_LINKS} URLs of up to ${MAX_LINK} characters`);
    existing(id);
    // Every part's mentions are checked before anything is posted.
    const resolved = parts.map((p) => checkMentions(p, from));
    let thread = null;
    const delivery = [];
    const flags = [];
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      // As office-say --split: a result's state and the links go with the last part.
      const kind = last ? args.kind : args.kind === "result" ? "status" : args.kind;
      const r = postMessage({ id, kind, text: part, state: last ? args.state : undefined, links: last ? links : [], from, resolved: resolved[i] });
      thread = r.thread;
      delivery.push(...send(r.thread, r.msg, r.found));
      flags.push(...(r.msg.flags || []));
    });
    return { id, state: threadState(thread), posted: args.kind, parts: parts.length, delivery, ...flagged(flags) };
  },

  thread_rename(args, env) {
    const from = speaker(env);
    const id = threadId(args, env);
    const topic = String(args.topic ?? "").replace(/\s+/g, " ").trim();
    if (!topic) throw fail("topic is empty");
    if (topic.length > MAX_RENAME) throw fail(`topic is ${topic.length} characters; the limit is ${MAX_RENAME}`, "too_long", { limit: MAX_RENAME, length: topic.length });
    existing(id);
    const { thread, msg } = renameTopic({ id, topic, by: from });
    return { id, topic: thread.topic, delivery: send(thread, msg, [], true) };
  },

  thread_owner(args, env) {
    const from = speaker(env);
    const id = threadId(args, env);
    const i = typeof args.owner === "string" ? info(args.owner.replace(/^@/, "")) : null;
    if (!i) throw fail(`no live terminal ${args.owner}. Owner unchanged`, "unknown_mention", { missing: [String(args.owner)] });
    existing(id);
    const { thread, msg, owner } = changeOwner({ id, owner: i.address, by: from });
    return { id, owner, members: thread.members, delivery: send(thread, msg, [], true) };
  },
};

export function callTool(name, args, env = process.env) {
  const run = HANDLERS[name];
  if (!run) throw fail(`unknown tool ${name}`, "unknown_tool");
  // Every call starts on this machine's core; a thread elsewhere moves it (office-core setOn).
  setOn(null);
  return run(args && typeof args === "object" ? args : {}, env);
}

// The text a model reads: the structured result as JSON.
const asResult = (data, version) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 1) }], ...(version >= "2025-06-18" ? { structuredContent: data } : {}) });
const asError = (e, version) => {
  const data = { error: { code: e.code || "error", message: e.message, ...(e.extra || {}) } };
  return { isError: true, content: [{ type: "text", text: `ERROR: ${e.message}` }], ...(version >= "2025-06-18" ? { structuredContent: data } : {}) };
};

// The mod's version, from its mod.json ("0" when it cannot be read). Exported,
// with the file as an argument, for its own test.
export function serverVersion(file = fileURLToPath(new URL("../mod.json", import.meta.url))) {
  try {
    return JSON.parse(readFileSync(file, "utf8")).version || "0";
  } catch {
    return "0";
  }
}

export const QUIET_INSTRUCTIONS = "Herdr office tools: only inside a Herdr office terminal.";

// Outside an office terminal: no terminal identity, or (inside Herdr) no office running on this core.
export function outsideOffice(env) {
  if (!String(env.HC_TERMINAL_ID || "").trim()) return true;
  return !officeSettings();
}

// The caller's terminal gets office.mcp, so office-say's first-contact block
// (about office-say) is not added to messages for an agent that has the tools;
// not office.briefed, which means told about office-say. Best effort
// (exported for its own test: a failing hc is only reached from a real server).
export function markMcp(env) {
  const id = String(env.HC_TERMINAL_ID || "").trim();
  if (!id) return;
  try {
    if (terminal(id)?.live) label(id, `${MCP_LABEL}=${Date.now()}`);
  } catch {
    // No hc here: the tools will say so.
  }
}

// One JSON-RPC request or notification to its response (or null for none).
export function handle(msg, state) {
  const { id, method, params } = msg || {};
  const hasId = id !== undefined && id !== null;
  const ok = (result) => (hasId ? { jsonrpc: "2.0", id, result } : null);
  const err = (code, message) => (hasId ? { jsonrpc: "2.0", id, error: { code, message } } : null);
  if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return hasId ? err(-32600, "invalid request") : null;
  switch (method) {
    case "initialize": {
      const asked = params?.protocolVersion;
      state.version = SUPPORTED.includes(asked) ? asked : SUPPORTED[0];
      // Kiro's entry is global, so every kiro-cli session starts this server, also
      // outside Herdr: there (no HC_TERMINAL_ID, or no office.settings) it offers
      // no tools, one line of instructions, and asks hc nothing (hc could start a core).
      state.quiet = outsideOffice(process.env);
      if (!state.quiet) markMcp(process.env);
      return ok({ protocolVersion: state.version, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "herdr-office", title: "Herdr Office Threads", version: serverVersion() }, instructions: state.quiet ? QUIET_INSTRUCTIONS : INSTRUCTIONS });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: state.quiet ? [] : TOOLS });
    case "tools/call": {
      const name = params?.name;
      if (state.quiet || !TOOLS.some((t) => t.name === name)) return err(-32602, state.quiet ? "Herdr office tools: only inside a Herdr office terminal" : `unknown tool ${name}`);
      try {
        return ok(asResult(callTool(name, params.arguments), state.version));
      } catch (e) {
        return ok(asError(e instanceof OfficeError ? e : new OfficeError(e.message, e.code || "error"), state.version));
      }
    }
    default:
      return hasId ? err(-32601, `method not found: ${method}`) : null;
  }
}

export function serve(input = process.stdin, output = process.stdout) {
  const state = { version: SUPPORTED[0] };
  const rl = createInterface({ input, crlfDelay: Infinity });
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n");
      return;
    }
    const reply = handle(msg, state);
    if (reply) output.write(JSON.stringify(reply) + "\n");
  });
}

// Run as a program, not imported (the checks import it). Compared as real
// paths: the install links mods/office into the Herdr home, and /tmp is /private/tmp.
const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
if (process.argv[1] && real(fileURLToPath(import.meta.url)) === real(process.argv[1])) serve();
