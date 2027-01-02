// office-core: the Threads logic shared by office-say.mjs (the command agents
// and the dialog run) and office-mcp.mjs (the same operations as MCP tools).
// It reads and writes the thread documents in Herdr Core through `hc`, looks
// terminals up, resolves @mentions against Talk, and delivers with `hc send`.
// It never prints and never exits: callers print, or turn errors into results.
// (One exception, at start: a broken OFFICE_HC_TRANSPORT test hook, below, exits.)
// threads.js stays the pure rules (kinds, ids, names, who gets what).

import { spawn, spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { dirname, join, isAbsolute } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  INDEX_DOC, threadDoc, KINDS, RESULT_STATES, MAX_TEXT, validId, newId, makeMessage, makeThread, rememberName, rejoinThread, learnNames, renameThread, setOwner, recreatedOwner, parseMentions, deliveryTargets, mentionAllowed, findRoot, qualifyParent, readThread, readIndex, indexValue,
  viewThread, storeThread, viewPage, storePage, threadMachine, footerText, deliveryText, PAGED,
} from "../src/threads.js";
import { makeStore, isPageDoc } from "../src/threadstore.js";
import { steeringWithArtifacts, steeringText, needsSteering, reportThreadLine, BRIEFED_LABEL } from "../src/steering.js";
import { SETTINGS_DOC, DOC_NAME, fromSettings } from "../src/settingsdoc.js";

export { KINDS, RESULT_STATES, MAX_TEXT, validId };

export const HC = process.env.HC_BIN || "hc";
// Every hc call in the office goes through hcRun(args, { input, timeout }), which returns
// what spawnSync does ({ status, stdout, stderr, error }, text). By default it runs HC.
// setTransport swaps in another function with the same shape (a test's in-process core);
// setTransport() with nothing puts the default back.
const spawnTransport = (args, opts = {}) => spawnSync(HC, args, { encoding: "utf8", ...opts });

// TEST HOOK, for the test suite only (docs/testing.md), never for an install:
// OFFICE_HC_TRANSPORT is the absolute path of a .mjs file whose default export
// is a transport (the shape above). It is loaded once, here, at start, and then
// answers every hc call in this process, so a test's office-say or MCP server
// does not start an hc process per call. Unset or empty: nothing is loaded and
// nothing changes. Set but unusable: this process stops at once with the reason
// (exit 2), never falling back to spawning hc. It adds no power HC_BIN does not
// already give: that can name any program.
async function loadHook(path) {
  const stop = (why) => {
    process.stderr.write(`office: OFFICE_HC_TRANSPORT=${path}: ${why}\n`);
    process.exit(2);
  };
  if (!isAbsolute(path) || !path.endsWith(".mjs")) stop("must be the absolute path of a .mjs file");
  let file = false;
  try {
    file = statSync(path).isFile();
  } catch {
    file = false;
  }
  if (!file) stop("no such file");
  let mod;
  try {
    mod = await import(pathToFileURL(path).href);
  } catch (e) {
    stop(`could not be loaded: ${e && e.message}`);
  }
  if (typeof mod.default !== "function") stop("its default export is not a function");
  return mod.default;
}
const hook = process.env.OFFICE_HC_TRANSPORT ? await loadHook(process.env.OFFICE_HC_TRANSPORT) : null;
const base = hook || spawnTransport;
let transport = base;
export const hcRun = (args, opts) => transport(args, opts);
// With nothing (or not a function): back to the default, the test hook when one is loaded.
export const setTransport = (fn) => {
  transport = typeof fn === "function" ? fn : base;
};
// How a recipient replies: office-say by its full path, since it is not on
// PATH; the launcher beside it when it is there, since that finds node and hc itself.
export const SAY_SCRIPT = fileURLToPath(new URL("./office-say.mjs", import.meta.url));
// The launcher sits at the root of mods/office, one folder up from mcp/.
const LAUNCHER = join(dirname(SAY_SCRIPT), "..", "office-say");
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

// The machine whose core holds the thread being worked on: null for this
// computer's, or another machine's name (threads.js, "Threads on another
// machine"). Documents are then read and written there with `on`, thread
// documents mapped between that machine's addresses and this computer's
// (viewThread, storeThread), and delivery still goes out from here with
// hc send (studio/t1, or t5 here). office-say --on sets it; a thread id that
// is not here is looked for on each machine (useThread), and a new thread
// goes where its members are (createThread).
let ON = null;
export const setOn = (machine) => {
  ON = machine ? String(machine) : null;
};
export const onMachine = () => ON;
const isThreadDoc = (name) => String(name).startsWith("office.thread.");

export function rpc(method, params) {
  // hc refuses other names; the app's own shared values (capitals and all) are never asked for here.
  if (/^doc\./.test(method) && !DOC_NAME.test(String(params?.name ?? ""))) throw new OfficeError(`not a core document name: ${params?.name}`, "error");
  if (/^doc\./.test(method) && ON && params && params.on === undefined) params = { ...params, on: ON };
  const r = hcRun(["connect"], { input: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) + "\n", timeout: 10000 });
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

export function getDoc(name) {
  const r = rpc("doc.get", { name });
  if (!ON || !r || !r.value || !Array.isArray(r.value.messages)) return r;
  if (isThreadDoc(name)) return { ...r, value: viewThread(ON, r.value) };
  return isPageDoc(name) ? { ...r, value: viewPage(ON, r.value) } : r;
}
// Written as the machine that holds it names everyone (CrossMachine for a third one).
export function setDoc(name, value, version) {
  const stored = !ON || !value ? value : isThreadDoc(name) ? storeThread(ON, value) : isPageDoc(name) ? storePage(ON, value) : value;
  return rpc("doc.set", { name, value: stored, version });
}

// ---- The thread store ------------------------------------------------------
//
// Every read and write of a thread goes through these (threadstore.js pages a
// long thread over several documents). The backend is the core's documents,
// here or on the machine `ON` names; another backend could replace it.
const store = () => makeStore({
  get: (name) => getDoc(name),
  set: (name, value, version) => setDoc(name, value, version)?.version,
});
// The thread with its newest `last` messages (Infinity: every one; left out:
// what the main document holds). null when there is none.
export const getThread = (id, opts) => store().getThread(id, opts);
// One archive page: { id, n, start, messages }, or null.
export const getPage = (id, n) => store().getPage(id, n);
// Change a thread and write it (paged when it got too big): { thread, version }.
// `change(thread or null)` returns the thread to write.
export const setMeta = (id, change) => store().writeThread(id, change);
// Add one message, made by makeMessage: { thread, version }.
export const appendMessage = (id, msg, change = (t) => t) => store().writeThread(id, (t) => {
  const next = change(t);
  if (next) next.messages.push(msg);
  return next;
});
export const listThreads = () => store().listThreads();

// The machines this core knows, or [] (on another machine there are none).
export function machinesHere() {
  const r = hcRun(["machine", "ls", "--json"], { timeout: 8000 });
  if (r.status !== 0) return [];
  try {
    return (JSON.parse(r.stdout).machines || []).filter((m) => m && m.name && m.state === "connected").map((m) => m.name);
  } catch {
    return [];
  }
}

// Work on the thread `id` where it lives: this computer's core when it is
// here, else the first machine that has it. Returns the machine, or null.
export function useThread(id) {
  if (ON || !validId(id)) return ON;
  try {
    if (readThread(rpc("doc.get", { name: threadDoc(id) }).value)) return null;
  } catch {
    return null;
  }
  for (const m of machinesHere()) {
    try {
      if (readThread(rpc("doc.get", { name: threadDoc(id), on: m }).value)) {
        setOn(m);
        return m;
      }
    } catch {
      /* that machine cannot be asked now */
    }
  }
  return null;
}

// A member or mention on a machine the thread is not on: refused before
// anything is written, with what to do instead.
function sameMachine(addresses) {
  for (const a of addresses) {
    const i = String(a).lastIndexOf("/");
    const m = i > 0 ? String(a).slice(0, i) : null;
    if (m && m !== ON) {
      throw new OfficeError(ON
        ? `${a} is on ${m}, and this thread is on ${ON}: a thread can hold this computer and one other machine, not two other machines (not supported yet). Start a thread of its own with ${a}`
        : `${a} is on ${m}: a thread with an agent there lives on ${m}, and this one is on this computer. Start a new thread with ${a} (office-say new TOPIC --to ${a}, or thread_new); it is kept on ${m}`, "other_machine", { address: a, machine: m });
    }
  }
}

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
      const r = setDoc(name, next, version);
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
  const r = hcRun(["get", name, "--json"], { timeout: 5000 });
  if (r.status !== 0) return null;
  try {
    const d = JSON.parse(r.stdout);
    return { live: d.state === "live", address: d.address || name, labels: d.labels || {}, parent: d.parent || null, cwd: typeof d.cwd === "string" ? d.cwd : null };
  } catch {
    return null;
  }
}

export const isTerminal = (name) => !!terminal(name)?.live;
export const label = (t, kv) => hcRun(["label", t, kv], { timeout: 5000 });

// Members are stored by address (t37), not name (theme-files), so one terminal
// is one member however it was named; a name that is no live terminal stays.
export function resolve(name) {
  const r = hcRun(["get", name, "--json"], { timeout: 5000 });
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
  const r = hcRun(["get", address, "--json"], { timeout: 5000 });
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
  const r = hcRun(["get", name, "--json"], { timeout: 5000 });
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
    // In a thread kept on another machine, a name is looked up there first (studio/bo).
    const t = (ON && info(`${ON}/${name}`, true)) || info(name, true);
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

// What the main document holds (no page is read); null when there is no thread.
export const loadThread = (id) => store().main(id).thread;
export const listIds = () => listThreads();

// A new thread owned by `from`, with `to` (names or addresses) as members.
// It is kept where its members are: on this computer, or on the one other
// machine they are on (threadMachine); two other machines are refused.
export function createThread({ topic, from, to = [] }) {
  const members = to.map(resolve);
  if (!ON) {
    try {
      setOn(threadMachine([from, ...members]));
    } catch (e) {
      throw new OfficeError(`${e.message} (not supported yet). Nothing was created`, "cross_machine", { address: e.address });
    }
  }
  sameMachine([from, ...members]);
  // Written as version 0, so an id already taken (two threads in the same
  // second with the same random part) is a conflict: try a fresh id, drawn
  // from crypto after the first, so a second clash is as unlikely as the first.
  for (let i = 0; i < CREATE_TRIES; i += 1) {
    const id = newId(Date.now(), i === 0 ? Math.random : () => randomInt(RAND_SPAN) / RAND_SPAN);
    const thread = { ...makeThread({ id, topic, from, members }), base: 0, pages: [], paged: PAGED };
    keepNames(thread);
    let r;
    try {
      r = setDoc(threadDoc(id), thread, 0);
    } catch (e) {
      if (e.kind === "conflict") continue;
      throw e;
    }
    addToIndex(id, r?.version);
    return thread;
  }
  throw new OfficeError(`could not find a free thread id after ${CREATE_TRIES} tries (every one was already taken); nothing was created, try again`, "id_taken");
}
const CREATE_TRIES = 5;
const RAND_SPAN = 46656;

// Add a message. `resolved` is what mentions() gave, when the caller already
// ran it; `extra` are addresses to treat as mentioned (they join the thread).
// `create` brings a deleted or unknown thread back, named after its id (what
// office-say does); without it an unknown id is an OfficeError "unknown_thread".
export function postMessage({ id, kind, text, state, links, artifacts, from, resolved, extra = [], create = false }) {
  const r = resolved || mentions(text, from);
  const found = [...new Set([...r.found, ...extra])];
  sameMachine(found);
  const w = who(from);
  const msg = makeMessage({ from, kind, text, state, links, artifacts, flags: r.flags, ...w });
  let thread = null;
  const { version, thread: written } = appendMessage(id, msg, (t) => {
    thread = t;
    if (!thread && !create) throw new OfficeError(`no thread ${id}`, "unknown_thread");
    // A deleted thread comes back on its next message, named after its id.
    // A helper does not become its owner: its parent does (the person never has one).
    thread = thread || makeThread({ id, topic: id, from: recreatedOwner(msg.from, msg.from === "you" ? null : (info(msg.from)?.parent || null)), members: [msg.from] });
    // Older threads may name a member both ways; settle them on addresses.
    thread.members = [...new Set(thread.members.map((m) => (m === msg.from ? m : resolve(m))))];
    if (!thread.members.includes(msg.from)) thread.members.push(msg.from);
    for (const a of found) if (!thread.members.includes(a)) thread.members.push(a);
    // Keep names for every member still live, and any name a message already
    // carries, so they survive the terminal.
    if (w.name) rememberName(thread, msg.from, w.name, w.helper);
    return keepNames(thread);
  });
  addToIndex(id, version);
  return { thread: written || thread, msg, found, flags: r.flags, missing: r.missing };
}

// A new topic (1 to 80 characters); a note in the thread says so. { thread, msg }.
export function renameTopic({ id, topic, by }) {
  let thread = null;
  const { version } = setMeta(id, (t) => {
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
  const { version } = setMeta(id, (t) => {
    if (!t) throw new OfficeError(`no thread ${id}`, "unknown_thread");
    thread = setOwner(t, address, by);
    if (!thread.members.includes(by)) thread.members.push(by);
    return keepNames(thread);
  });
  stampIndex(id, version);
  return { thread, msg: thread.messages[thread.messages.length - 1], owner: address };
}

// Re-hired agents (rehire.js) take their old places: in every thread on this
// core that names an old address, the new one replaces it as member and as
// owner, and one note says who is back. pairs: [{ old, address, name, helper }].
// Returns the ids of the threads changed.
export function rejoinThreads({ pairs, text }) {
  const map = new Map(pairs.filter((p) => p && p.old && p.address).map((p) => [String(p.old), p]));
  const changed = [];
  for (const id of map.size ? listThreads() : []) {
    const back = (loadThread(id)?.members || []).filter((m) => map.has(m)).map((m) => map.get(m));
    if (!back.length) continue;
    const from = back[0].address;
    const msg = makeMessage({ from, kind: "note", text: text(back), ...who(from) });
    // Deleted meanwhile: rejoinThread gives null, and nothing is written.
    const { version } = appendMessage(id, msg, (t) => rejoinThread(t, map, keepNames));
    addToIndex(id, version);
    changed.push(id);
  }
  return changed;
}

export function removeThread(id) {
  store().removeThread(id);
  dropFromIndex((x) => x === id);
}

// The office-say a recipient replies with: this one for a terminal here
// (it finds a thread kept on another machine by itself), the copy on that
// machine for a terminal there (named in that machine's office.settings).
const sayOn = new Map();
export function sayPathFor(address) {
  const i = String(address).lastIndexOf("/");
  if (i <= 0) return SAY_PATH;
  const m = String(address).slice(0, i);
  if (!sayOn.has(m)) {
    let say = null;
    try {
      say = rpc("doc.get", { name: SETTINGS_DOC, on: m })?.value?.say || null;
    } catch {
      say = null;
    }
    sayOn.set(m, say || "office-say");
  }
  return sayOn.get(m);
}

// The lines under every delivered message: how to answer without any tools.
// Kept for MCP posts too, since the recipient may not have the server.
export function footer(thread, to = null) {
  return footerText(thread.id, to ? sayPathFor(to) : SAY_PATH);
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
    const say = sayPathFor(to);
    // First contact: a terminal nobody has told about Threads (a helper started
    // with hc run, an agent started outside the Hire dialog, one whose CLI
    // reports no status so the hire brief never went) gets the whole steering.
    const first = needsSteering(t.labels);
    const named = reportThreadLine(t.labels);
    const intro = first ? `\n\nThis is the Herdr office layout's Threads (from the office, not from another agent):\n${steeringWithArtifacts(say)}${named ? `\n${named}` : ""}` : "";
    const text = `${deliveryText(thread, msg, say)}${intro}`;
    if (first) label(to, `${BRIEFED_LABEL}=${Date.now()}`);
    if (o.wait) {
      const r = hcRun(["send", to, text], { timeout: 70000 });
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
