// office-core: the Threads logic shared by office-say.mjs (the command agents
// and the dialog run) and office-mcp.mjs (the same operations as MCP tools).
// It reads and writes the thread documents in Herdr Core through `hc`, looks
// terminals up, resolves @mentions against Talk, and delivers with `hc send`.
// It never prints and never exits: callers print, or turn errors into results.
// threads.js stays the pure rules (kinds, ids, names, who gets what).

import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  INDEX_DOC, threadDoc, KINDS, RESULT_STATES, MAX_TEXT, validId, newId, makeMessage, makeThread, rememberName, learnNames, renameThread, setOwner, recreatedOwner, parseMentions, deliveryTargets, mentionAllowed, findRoot, qualifyParent, readThread, readIndex, indexValue,
} from "./threads.js";
import { steeringText, needsSteering, reportThreadLine, BRIEFED_LABEL } from "./steering.js";
import { SETTINGS_DOC, DOC_NAME, fromSettings } from "./settingsdoc.js";

export { KINDS, RESULT_STATES, MAX_TEXT, validId };

export const HC = process.env.HC_BIN || "hc";
// How a recipient replies: office-say by its full path, since it is not on
// PATH; the launcher beside it when it is there, since that finds node and hc itself.
export const SAY_SCRIPT = fileURLToPath(new URL("./office-say.mjs", import.meta.url));
const LAUNCHER = join(dirname(SAY_SCRIPT), "office-say");
export const SAY_PATH = existsSync(LAUNCHER) ? LAUNCHER : SAY_SCRIPT;

// An error callers can tell apart. `code`: unknown_thread, unknown_mention,
// too_long, bad_input, no_identity, or error; `extra` carries details (limit, length, missing).
export class OfficeError extends Error {
  constructor(message, code = "error", extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

export function rpc(method, params) {
  // hc refuses other names; the app's own shared values (capitals and all) are never asked for here.
  if (/^doc\./.test(method) && !DOC_NAME.test(String(params?.name ?? ""))) throw new OfficeError(`not a core document name: ${params?.name}`, "error");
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

export const getDoc = (name) => rpc("doc.get", { name });

// Missing office.talk: the Settings default (Default Talk, mirrored by the
// floor into office.settings), else family.
export const TALK_OK = ["off", "family", "space", "all"];
function talkDefault() {
  try {
    return fromSettings(getDoc(SETTINGS_DOC).value)?.talkDefault || "family";
  } catch {
    return "family";
  }
}
function talkOf(label) {
  return TALK_OK.includes(label) ? label : talkDefault();
}

// Read, change, write back if nobody else wrote in between; retry if they did.
// updateDoc also gives the version written; update gives the value.
export function updateDoc(name, change) {
  for (let i = 0; i < 8; i += 1) {
    const { value, version } = getDoc(name);
    const next = change(value);
    try {
      const r = rpc("doc.set", { name, value: next, version });
      return { value: next, version: Number.isInteger(r?.version) ? r.version : null };
    } catch (e) {
      if (e.kind !== "conflict") throw e;
    }
  }
  throw new Error(`${name}: too many people writing at once, try again`);
}
export const update = (name, change) => updateDoc(name, change).value;

// A terminal's state and labels, or null if hc does not know it.
export function terminal(name) {
  const r = spawnSync(HC, ["get", name, "--json"], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0) return null;
  try {
    const d = JSON.parse(r.stdout);
    return { live: d.state === "live", address: d.address || name, labels: d.labels || {}, parent: d.parent || null };
  } catch {
    return null;
  }
}

export const isTerminal = (name) => !!terminal(name)?.live;
export const label = (t, kv) => spawnSync(HC, ["label", t, kv], { encoding: "utf8", timeout: 5000 });

// Members are stored by address (t37), not name (theme-files), so one terminal
// is one member however it was named; a name that is no live terminal stays.
export function resolve(name) {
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
export function info(name, withRoot = false) {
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
export function who(address) {
  if (!address || address === "you") return {};
  const i = info(address);
  return i && i.name && i.name !== i.address ? { name: i.name, helper: !!i.parent } : {};
}

// Remember every name this write can still see: names on messages, and live
// members (who() is empty for a gone or unnamed terminal).
export function keepNames(thread) {
  learnNames(thread);
  for (const m of thread.members || []) {
    const w = who(m);
    if (w.name) rememberName(thread, m, w.name, w.helper);
  }
  return thread;
}

// Resolve each @mention: live ones are returned as addresses, with a flag for
// each the sender's Talk does not cover (flagged, still delivered); names that
// are no live terminal are listed in `missing` and stay text.
export function mentions(text, from) {
  const found = [];
  const flags = [];
  const missing = [];
  const sender = from === "you" ? { address: "you" } : info(from, true) || { address: from };
  for (const name of parseMentions(text)) {
    if (name === "all") continue; // reserved: everyone, handled by deliveryTargets
    const t = info(name, true);
    if (!t) {
      missing.push(name);
      continue;
    }
    found.push(t.address);
    if (!mentionAllowed(sender.talk, sender, t)) flags.push(`@${name}: outside office.talk=${TALK_OK.includes(sender.talk) ? sender.talk : "off"}`);
  }
  return { found, flags, missing };
}

// Text that can be stored whole: an error, never a quiet cut, above MAX_TEXT.
export function checkText(text, hint = "shorten it or send it in parts") {
  if (typeof text !== "string" || !text.trim()) throw new OfficeError("empty message", "bad_input");
  if (text.length > MAX_TEXT) {
    throw new OfficeError(`the text is ${text.length} characters and the limit is ${MAX_TEXT}; nothing was sent: ${hint}`, "too_long", { limit: MAX_TEXT, length: text.length });
  }
  return text;
}

// Long text as parts that each fit, marked "(1/3)" and so on: cut at the last
// blank line, else line break, else space before the limit, so paragraphs stay
// whole where they can. Text that fits comes back as one part, unmarked.
export function splitText(text, max = MAX_TEXT) {
  if (text.length <= max) return [text];
  const room = max - 12; // for " (12/12)" and a little slack
  const parts = [];
  let rest = text;
  while (rest.length > room) {
    const head = rest.slice(0, room);
    let cut = Math.max(head.lastIndexOf("\n\n"), -1);
    if (cut < room / 2) cut = head.lastIndexOf("\n");
    if (cut < room / 2) cut = head.lastIndexOf(" ");
    if (cut < room / 2) cut = room;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts.map((p, i) => `${p}\n(${i + 1}/${parts.length})`);
}

// Newest last, 200 at most. `version` is the thread document's version just
// written: the index keeps it (threads.js indexValue) so the floor reads only
// the threads that changed.
export function addToIndex(id, version = null) {
  update(INDEX_DOC, (v) => indexValue(v, [...readIndex(v).filter((x) => x !== id), id].slice(-200), id, version));
}

// The index with `id` stamped where it already is (added at the end if it was missing).
export function stampIndex(id, version) {
  update(INDEX_DOC, (v) => {
    const ids = readIndex(v);
    return indexValue(v, ids.includes(id) ? ids : [...ids, id].slice(-200), id, version);
  });
}

// The index without the ids `drop` says to drop.
export function dropFromIndex(drop) {
  update(INDEX_DOC, (v) => indexValue(v, readIndex(v).filter((x) => !drop(x))));
}

export const loadThread = (id) => readThread(getDoc(threadDoc(id)).value);
export const listIds = () => readIndex(getDoc(INDEX_DOC).value);

// A new thread owned by `from`, with `to` (names or addresses) as members.
export function createThread({ topic, from, to = [] }) {
  const id = newId();
  const thread = makeThread({ id, topic, from, members: to.map(resolve) });
  keepNames(thread);
  const r = rpc("doc.set", { name: threadDoc(id), value: thread, version: 0 });
  addToIndex(id, r?.version);
  return thread;
}

// Add a message. `resolved` is what mentions() gave, when the caller already
// ran it; `extra` are addresses to treat as mentioned (they join the thread).
// `create` brings a deleted or unknown thread back, named after its id (what
// office-say does); without it an unknown id is an OfficeError "unknown_thread".
export function postMessage({ id, kind, text, state, links, from, resolved, extra = [], create = false }) {
  const r = resolved || mentions(text, from);
  const found = [...new Set([...r.found, ...extra])];
  const w = who(from);
  const msg = makeMessage({ from, kind, text, state, links, flags: r.flags, ...w });
  let thread = null;
  const { version } = updateDoc(threadDoc(id), (v) => {
    thread = readThread(v);
    if (!thread && !create) throw new OfficeError(`no thread ${id}`, "unknown_thread");
    // A deleted thread comes back on its next message, named after its id.
    // A helper does not become its owner: its parent does (the person never has one).
    thread = thread || makeThread({ id, topic: id, from: recreatedOwner(msg.from, msg.from === "you" ? null : (info(msg.from)?.parent || null)), members: [msg.from] });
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
  addToIndex(id, version);
  return { thread, msg, found, flags: r.flags, missing: r.missing };
}

// A new topic (1 to 80 characters); a note in the thread says so. { thread, msg }.
export function renameTopic({ id, topic, by }) {
  let thread = null;
  const { version } = updateDoc(threadDoc(id), (v) => {
    const t = readThread(v);
    if (!t) throw new OfficeError(`no thread ${id}`, "unknown_thread");
    thread = renameThread(t, topic, by);
    if (!thread) throw new OfficeError("the new topic is empty", "bad_input");
    if (!thread.members.includes(by)) thread.members.push(by);
    return keepNames(thread);
  });
  // The thread keeps its place in the index (added back if it was missing), with its new version.
  stampIndex(id, version);
  return { thread, msg: thread.messages[thread.messages.length - 1] };
}

// Make `owner` (a name or address) the owner, adding it as a member. { thread, msg, owner }.
export function changeOwner({ id, owner, by }) {
  const address = resolve(owner);
  let thread = null;
  const { version } = updateDoc(threadDoc(id), (v) => {
    const t = readThread(v);
    if (!t) throw new OfficeError(`no thread ${id}`, "unknown_thread");
    thread = setOwner(t, address, by);
    if (!thread.members.includes(by)) thread.members.push(by);
    return keepNames(thread);
  });
  stampIndex(id, version);
  return { thread, msg: thread.messages[thread.messages.length - 1], owner: address };
}

export function removeThread(id) {
  update(threadDoc(id), () => null);
  dropFromIndex((x) => x === id);
}

// The lines under every delivered message: how to answer without any tools.
// Kept for MCP posts too, since the recipient may not have the server.
export function footer(thread) {
  return `Reply with: ${SAY_PATH} say ${thread.id} <answer|status|result> "..."\nThis reaches you because you own the thread or were @mentioned; @mention others to pass it on, @all for everyone.\nWrite short paragraphs, put each list item on its own line, and use - as the text (then a heredoc) for long messages.`;
}

// Deliver a message with `hc send` to the members the channel rules choose.
// Options: quiet (save only), wait (wait for each send and report it), all
// (every member). Returns lines such as "delivering to t39, t3b".
export function deliver(thread, msg, o, found) {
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
    // First contact: a terminal nobody has told about Threads (a helper started
    // with hc run, an agent started outside the Hire dialog, one whose CLI
    // reports no status so the hire brief never went) gets the whole steering.
    const first = needsSteering(t.labels);
    const named = reportThreadLine(t.labels);
    const intro = first ? `\n\nThis is the Herdr office layout's Threads (from the office, not from another agent):\n${steeringText(SAY_PATH)}${named ? `\n${named}` : ""}` : "";
    const text = `${head}: ${msg.text}\n${footer(thread)}${intro}`;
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
