// Conversations between agents, kept in Herdr Core's shared documents.
//
// A thread is one conversation, usually one piece of work: an orchestrator
// asks a helper for something, they talk, and the helper's result closes it.
// Each thread is a document named `office.thread.<id>`, and `office.threads`
// lists them, because the core cannot list documents itself. Messages are
// written with scripts/office-say.mjs (agents and people) and read by the
// office's Conversations view. Pure: the reading and writing are elsewhere.

export const INDEX_DOC = "office.threads";
export const threadDoc = (id) => `office.thread.${id}`;

// What a message is for. `result` closes the thread with its `state`.
export const KINDS = ["ask", "question", "answer", "status", "note", "result"];
export const RESULT_STATES = ["done", "failed", "blocked"];
// The longest message text. office-say and office-mcp refuse longer text;
// makeMessage cuts it, so a stored document never holds more.
export const MAX_TEXT = 4000;

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const validId = (id) => typeof id === "string" && ID.test(id);

// A new thread id from the time and a little randomness, short enough to type:
// th-, the seconds in base 36, then three random characters (46656 a second;
// createThread picks another on the rare clash).
export function newId(now = Date.now(), rand = Math.random) {
  return `th-${Math.floor(now / 1000).toString(36)}${Math.floor(rand() * 46656).toString(36).padStart(3, "0")}`;
}

const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max);

// One message, made safe to store and draw.
// `name` is the author's display name when it was written, and `helper` is
// true if the author was a helper (had a parent), so the label survives the
// terminal: speaker() prefers a live lookup, then these, then a stored name.
// The artifacts a message carries: [{ id, v }], at most four, each a valid
// artifact id and a version number. Anything else is dropped.
export const MAX_ARTIFACTS = 4;
export function cleanArtifactRefs(list) {
  const seen = new Set();
  const out = [];
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== "object" || typeof r.id !== "string" || !/^ar-[a-z0-9]{4,12}$/.test(r.id) || !Number.isInteger(r.v) || r.v < 1) continue;
    const key = `${r.id}@${r.v}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: r.id, v: r.v });
  }
  return out.slice(0, MAX_ARTIFACTS);
}

export function makeMessage({ from, kind, text, state, links, flags, at, name, helper, relayed, artifacts }) {
  const k = KINDS.includes(kind) ? kind : "note";
  const msg = { from: clean(from || "you", 64), kind: k, text: clean(text, MAX_TEXT), at: Number.isFinite(at) ? at : Date.now() };
  const nm = clean(name, 64).trim();
  if (nm) {
    msg.name = nm;
    if (helper === true) msg.helper = true;
  }
  if (k === "result") msg.state = RESULT_STATES.includes(state) ? state : "done";
  const kept = (Array.isArray(links) ? links : []).map((l) => clean(l, 400)).filter(Boolean).slice(0, 8);
  if (kept.length) msg.links = kept;
  const fl = (Array.isArray(flags) ? flags : []).map((f) => clean(f, 120)).filter(Boolean).slice(0, 8);
  if (fl.length) msg.flags = fl;
  if (relayed === true) msg.relayed = true;
  const refs = cleanArtifactRefs(artifacts);
  if (refs.length) msg.artifacts = refs;
  return msg;
}

// The names a thread keeps for its members: { address: { name, helper? } }.
// Only well-formed entries survive; anything else is dropped.
export function cleanNames(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [addr, v] of Object.entries(value).slice(0, 200)) {
    const key = clean(addr, 64);
    const name = clean(v && typeof v === "object" ? v.name : "", 64).trim();
    if (!key || !name) continue;
    out[key] = v.helper === true ? { name, helper: true } : { name };
  }
  return out;
}

// The thread with `address` remembered as `name` (a helper if `helper`).
// Blank names change nothing. The thread given is changed and returned.
export function rememberName(thread, address, name, helper = false) {
  const nm = clean(name, 64).trim();
  const key = clean(address, 64);
  if (!thread || !nm || !key || key === "you") return thread;
  thread.names = { ...cleanNames(thread.names), [key]: helper ? { name: nm, helper: true } : { name: nm } };
  return thread;
}

// A thread with re-hired agents in their old places (office-core
// rejoinThreads): `map` is old address -> { address, name, helper }; the new
// address replaces the old as member and as owner, and keeps its name. `keep`
// settles the names afterwards. Null for a thread that is gone.
export function rejoinThread(thread, map, keep = (t) => t) {
  if (!thread) return null;
  const t = thread;
  t.members = [...new Set((t.members || []).map((m) => (map.has(m) ? map.get(m).address : m)))];
  if (map.has(t.from)) t.from = map.get(t.from).address;
  for (const p of map.values()) if (t.members.includes(p.address)) rememberName(t, p.address, p.name, p.helper === true);
  return keep(t);
}

// The last name a member wrote on one of their messages, or null.
// Worked out once per messages array (one pass, the last name per author
// wins), since a view asks for every message it draws: walking a 500-message
// thread for each of them ran past Herdr's render budget.
const lastNames = new WeakMap();
export function nameFromMessages(thread, address) {
  const msgs = Array.isArray(thread?.messages) ? thread.messages : [];
  let names = lastNames.get(msgs);
  if (!names || names.n !== msgs.length) {
    names = { n: msgs.length, by: new Map() };
    for (const m of msgs) if (m && m.name) names.by.set(m.from, { name: m.name, helper: m.helper === true });
    lastNames.set(msgs, names);
  }
  return names.by.get(address) || null;
}

// What to show for an author when the terminal cannot be looked up: the name
// kept with the message, else the thread's name for that member, else a name
// from any message they sent, else null.
export function savedName(thread, msgOrAddress) {
  if (msgOrAddress && typeof msgOrAddress === "object") {
    if (msgOrAddress.name) return { name: msgOrAddress.name, helper: msgOrAddress.helper === true };
    return savedName(thread, msgOrAddress.from);
  }
  const e = thread?.names?.[msgOrAddress];
  if (e && e.name) return { name: e.name, helper: e.helper === true };
  return nameFromMessages(thread, msgOrAddress);
}

// The label for a stored name: "Helper: name" for a helper, else the name;
// the address when nothing was stored.
export const savedLabel = (saved, address) => (saved && saved.name ? (saved.helper ? `Helper: ${saved.name}` : saved.name) : address);

// Shown for a member whose terminal is gone and whose name was never kept.
export const UNKNOWN_MEMBER = "someone";

// Whether a member or author is a terminal address as herdr-core hands them
// out: "t" and a number, maybe with letters after it (t7, t38, t3b), with a
// machine in front for a remote one (studio/t2). Anything else ("lead",
// "docs", "test") was given as a name, by office-say or a person, and is
// shown as it is.
export const isTerminalAddress = (a) => typeof a === "string" && /^(?:[A-Za-z0-9._-]+\/)?t\d[0-9a-z]*$/.test(a);

// How many names the participant line shows before "+N".
export const PARTICIPANTS_SHOWN = 6;

// Fill `thread.names` from live lookups and from names on messages, so a
// name that was learned is not lost when the terminal is gone. Live names
// win (a rename). A stored name is kept when nothing newer is known.
// `liveOf(address)` returns `{ name, helper }` or null. The thread is changed
// and returned.
export function learnNames(thread, liveOf = null) {
  if (!thread) return thread;
  const addrs = new Set([...(thread.members || []), ...((thread.messages || []).map((m) => m && m.from).filter(Boolean))]);
  for (const a of addrs) {
    if (!a || a === "you") continue;
    const live = typeof liveOf === "function" ? liveOf(a) : null;
    const liveName = live && String(live.name || "").trim();
    if (liveName && liveName !== a) {
      rememberName(thread, a, liveName, live.helper === true);
      continue;
    }
    if (thread.names?.[a]?.name) continue;
    const fromMsg = nameFromMessages(thread, a);
    if (fromMsg) rememberName(thread, a, fromMsg.name, fromMsg.helper);
  }
  return thread;
}

// The name to show for one member: a live desk or terminal, else the stored
// name, else a name on a message they sent, else the member itself when it
// is a name rather than a terminal address, else UNKNOWN_MEMBER. `live` is
// `{ name, helper }` from the desk or terminal, or null when it is gone.
export function memberName(thread, address, live = null) {
  if (address === "you") return { plain: "you", helper: false, known: true };
  if (live) {
    const liveName = String(live.name || "").trim();
    return { plain: liveName || String(address), helper: live.helper === true, known: true };
  }
  const saved = savedName(thread, address);
  if (saved && saved.name && saved.name !== address) return { plain: saved.name, helper: saved.helper === true, known: true };
  // A member given by name (office-say --to docs, the demo's "lead") is
  // already a name. Only a gone terminal address with no name is "someone".
  if (address && !isTerminalAddress(address)) return { plain: String(address), helper: saved?.helper === true, known: true };
  return { plain: UNKNOWN_MEMBER, helper: saved?.helper === true, known: false };
}

// Compact participant line: people first, then helpers under one "helpers:"
// prefix, then "+N" when there are more than `max` members. `full` is the
// same list with every name, for a hover tooltip.
export function participantsLine(people, max = PARTICIPANTS_SHOWN) {
  const list = Array.isArray(people) ? people : [];
  const folk = list.filter((p) => p && !p.helper);
  const helpers = list.filter((p) => p && p.helper);
  const ordered = [...folk, ...helpers];
  const lineOf = (arr) => arr.map((p, i) => (p.helper && (i === 0 || !arr[i - 1].helper) ? `helpers: ${p.plain}` : p.plain)).join(", ");
  const full = lineOf(ordered);
  const cap = Number.isInteger(max) && max > 0 ? max : PARTICIPANTS_SHOWN;
  if (ordered.length <= cap) return { text: full, full, more: 0 };
  const shown = ordered.slice(0, cap);
  return { text: `${lineOf(shown)} +${ordered.length - cap}`, full, more: ordered.length - cap };
}

export function makeThread({ id, topic, from, members, at }) {
  const by = clean(from || "you", 64);
  const all = [by, ...(Array.isArray(members) ? members : [])].map((m) => clean(m, 64)).filter(Boolean);
  return { id, topic: clean(topic, 200) || "untitled", from: by, members: [...new Set(all)], created: Number.isFinite(at) ? at : Date.now(), messages: [] };
}

// The thread under a new topic: trimmed, 1 to 80 characters (null if it would
// be empty), the same id, and a note message so everyone in the thread sees
// the change. The thread given is not changed.
export function renameThread(thread, topic, by, at) {
  const name = clean(topic, 400).replace(/\s+/g, " ").trim().slice(0, 80).trim();
  if (!thread || !name) return null;
  const who = clean(by || "you", 64);
  const note = makeMessage({ from: who, kind: "note", text: `${who} renamed the thread to ${name}`, at });
  return { ...thread, topic: name, messages: [...(thread.messages || []), note] };
}

// The thread with a new owner (who gets every message from the others). The
// owner is made a member, and a note tells everyone. null if no owner is given.
export function setOwner(thread, owner, by, at) {
  const who = clean(owner, 64).trim();
  if (!thread || !who) return null;
  const by2 = clean(by || "you", 64);
  const note = makeMessage({ from: by2, kind: "note", text: `${by2} made ${who} the owner of the thread`, at });
  const members = [...new Set([...(thread.members || []), who])];
  return { ...thread, from: who, members, messages: [...(thread.messages || []), note] };
}

// Who owns a thread that a message has to recreate: the sender's parent when
// the sender is a helper, so a helper's reply does not make the helper the
// owner; otherwise the sender.
export const recreatedOwner = (sender, parent) => (parent && parent !== sender ? parent : sender);

// Where a thread stands: the last result decides, otherwise it is open, and
// "waiting" when its last message is a question nobody has answered yet.
export function threadState(thread) {
  const last = lastMessage(thread);
  if (last && last.kind === "result") return last.state || "done";
  return last && last.kind === "question" ? "waiting" : "open";
}

// The newest message and how many there are, for a full thread or for the
// summary the floor shares (threadsum.js), which keeps only the last one.
export function lastMessage(thread) {
  const msgs = Array.isArray(thread?.messages) ? thread.messages : null;
  if (msgs) return msgs[msgs.length - 1] || null;
  return thread?.last && typeof thread.last === "object" ? thread.last : null;
}
export function messageCount(thread) {
  if (Array.isArray(thread?.messages)) return (Number.isInteger(thread.first) ? thread.first : Number.isInteger(thread.base) ? thread.base : 0) + thread.messages.length;
  return Number.isInteger(thread?.count) && thread.count > 0 ? thread.count : 0;
}

// A long thread keeps its oldest messages in archive pages (threadstore.js):
// `base` is how many messages are in pages (a message's number is base plus
// its place in `messages`), `pages` lists them ({ n, count, first_at,
// last_at }), and `paged` marks a document written by an office-say that
// knows about pages, so a reader can tell when an older one dropped the list.
// A thread with no pages has base 0 and an empty list.
export const PAGED = 1;
export function readPaging(value) {
  const pages = [];
  const listed = Array.isArray(value?.pages) ? value.pages : [];
  for (const p of listed) {
    if (!p || !Number.isInteger(p.n) || p.n < 1 || !Number.isInteger(p.count) || p.count < 1) break;
    if (pages.length && p.n !== pages[pages.length - 1].n + 1) break;
    pages.push({ n: p.n, count: p.count, first_at: Number(p.first_at) || 0, last_at: Number(p.last_at) || 0 });
  }
  // The pages are what counts: base is their total, whatever the document says.
  const out = { base: pages.reduce((n, p) => n + p.count, 0), pages };
  if (value?.paged === PAGED) out.paged = PAGED;
  return out;
}

// A thread read back from a document, or null if it is not one.
export function readThread(value) {
  if (!value || typeof value !== "object" || !validId(value.id) || !Array.isArray(value.messages)) return null;
  const thread = {
    id: value.id,
    topic: clean(value.topic, 200) || "untitled",
    from: clean(value.from, 64),
    members: (Array.isArray(value.members) ? value.members : []).map((m) => clean(m, 64)).filter(Boolean),
    created: Number(value.created) || 0,
    ...(Object.keys(cleanNames(value.names)).length ? { names: cleanNames(value.names) } : {}),
    messages: value.messages.filter((m) => m && typeof m === "object").map((m) => makeMessage(m)),
    ...readPaging(value),
  };
  // Older threads kept names only on messages; copy those onto the thread so
  // the participant line can use them after the terminal is gone.
  return learnNames(thread);
}

export function readIndex(value) {
  const ids = value && Array.isArray(value.ids) ? value.ids : [];
  return [...new Set(ids.filter(validId))];
}

// The index also keeps each thread's document version as its writer last set
// it ({ ids, v: { id: version } }), so a reader can tell which threads changed
// without reading every thread. An index written by an older office-say has
// no v; its threads have no stamp.
export function readStamps(value) {
  const v = value && value.v && typeof value.v === "object" && !Array.isArray(value.v) ? value.v : {};
  const out = {};
  for (const id of readIndex(value)) if (Number.isInteger(v[id]) && v[id] > 0) out[id] = v[id];
  return out;
}

// The index value for `ids`, keeping the stamps of the ids that stay, and
// stamping `id` with `version` (never lowering a stamp, so two writers that
// finish out of order leave the newer one).
export function indexValue(prev, ids, id = null, version = null) {
  const keep = readStamps(prev);
  const v = {};
  for (const x of ids) if (keep[x]) v[x] = keep[x];
  if (id && ids.includes(id) && Number.isInteger(version) && version > 0) v[id] = Math.max(v[id] || 0, version);
  return { ids, v };
}

// Newest activity first; open threads before closed ones of the same age.
export function sortThreads(threads) {
  const last = (t) => lastMessage(t)?.at ?? t.created;
  return [...threads].sort((a, b) => last(b) - last(a));
}

// Each helper right after its parent when the parent is in the same list;
// everything else keeps its place.
export function helpersAfterParents(list, parentOf) {
  const has = new Set(list);
  const kids = new Map();
  const top = [];
  for (const a of list) {
    const p = parentOf(a);
    if (p && p !== a && has.has(p)) kids.set(p, [...(kids.get(p) || []), a]);
    else top.push(a);
  }
  const out = [];
  const seen = new Set();
  // An explicit stack, not a recursive inner function (a cycle Herdr's engine
  // never frees; see subtree.js descendants). Depth first, children in order.
  for (const start of [...top, ...list]) {
    const stack = [start];
    while (stack.length) {
      const a = stack.pop();
      if (seen.has(a)) continue;
      seen.add(a);
      out.push(a);
      const ks = kids.get(a) || [];
      for (let i = ks.length - 1; i >= 0; i--) stack.push(ks[i]);
    }
  }
  return out;
}

// Everyone in a thread except the sender: who a message is delivered to.
export function recipients(thread, from) {
  return (thread?.members || []).filter((m) => m && m !== from && m !== "you");
}

// The names mentioned in a text, in order, once each: @t9, @docs. An @ must
// start the text or follow whitespace, so emails (a@b.com) are not mentions.
// Quoted text is not read: code in backticks (also fenced blocks), "double"
// and curly quotes, and 'single' quotes that open at a word start and close at
// a word end (so an apostrophe in don't does not open one).
export function parseMentions(text) {
  const plain = String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/"[^"\n]*"/g, " ")
    .replace(/\u201c[^\u201d\n]*\u201d/g, " ")
    .replace(/(^|\s)'[^'\n]*'(?=\s|$|[.,;:!?)\]])/g, "$1 ");
  const out = [];
  for (const m of plain.matchAll(/(?:^|\s)@([a-z0-9][a-z0-9_-]*)/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

// A parent as hc get gives it, made to name a terminal on the child's machine:
// "t1" under "studio/t1d" is "studio/t1"; an address with a machine already is left alone.
export function qualifyParent(address, parent) {
  const p = String(parent || "");
  if (!p || p.includes("/")) return p;
  const m = String(address || "").match(/^(.+)\/[^/]+$/);
  return m ? `${m[1]}/${p}` : p;
}

// The topmost ancestor of a terminal: follow parentOf(address) (a parent or null)
// up to `max` steps; a terminal with no parent is its own root. A parent that
// cannot be looked up (gone) is where the walk ends. A cycle gives its smallest
// address, the same from every member. More than `max` steps up gives null: unknown.
export function findRoot(address, parentOf, max = 8) {
  const seen = [address];
  let cur = address;
  for (let i = 0; i <= max; i += 1) {
    const raw = parentOf(cur);
    if (!raw) return cur;
    if (i === max) return null;
    const p = qualifyParent(cur, raw);
    if (seen.includes(p)) return [...seen].sort()[0];
    seen.push(p);
    cur = p;
  }
  return null;
}

// Is `sender` allowed to mention `target` under the sender's office.talk?
// Both are { address, parent, space, root } (labels read off hc get; root is
// the topmost ancestor, see findRoot, or the office.root label). Watch only: the caller flags a "no" and
// still delivers. Always allowed: the sender "you", the sender's own children,
// and the sender's parent. Family is the whole helper tree: the same root.
export function mentionAllowed(talk, sender, target) {
  if (sender.address === "you") return true;
  if (target.parent && target.parent === sender.address) return true;
  if (sender.parent && sender.parent === target.address) return true;
  const mode = ["off", "family", "space", "all"].includes(talk) ? talk : "off";
  if (mode === "all") return true;
  const sibling = !!sender.parent && sender.parent === target.parent;
  // A root is the desk's address as the terminal's own core knows it (the office writes it that way, so
  // on a remote machine it is a bare "t1"); here it is made to name the desk on that terminal's machine,
  // so "t1" on peerbox and "t1" on this computer are two desks, and a root read from a label compares the
  // same way as one found by walking parents.
  const rootOf = (n) => (n && n.root ? qualifyParent(n.address, n.root) : null);
  const family = sibling || (!!rootOf(sender) && rootOf(sender) === rootOf(target));
  if (mode === "family") return family;
  if (mode === "space") return family || (!!sender.space && sender.space === target.space);
  return false;
}

// Who a message is delivered to (everyone still sees the thread in the view).
// There is no implicit broadcast. A message goes to the owner (thread.from,
// unless they sent it) plus the members it @mentions. `@all` in the text, or
// `all`, sends to every member; "all" is reserved, never a terminal name.
// The person ("you") also reaches the coordinators: their message goes to
// every member that is not a helper (not in `helpers`, a Set of addresses
// whose terminal has a parent), plus whoever it mentions, so each coordinator
// routes to its own helpers. The sender never gets their own message, and
// "you" is never a target.
export function deliveryTargets(thread, msg, mentionedAddresses = [], all = false, helpers = new Set()) {
  const members = thread?.members || [];
  const mentioned = Array.isArray(mentionedAddresses) ? mentionedAddresses : [];
  const everyone = all || parseMentions(msg?.text).includes("all");
  const isHelper = (m) => (helpers instanceof Set ? helpers.has(m) : false);
  const to = everyone ? members : msg?.from === "you" ? [...mentioned, thread?.from, ...members.filter((m) => !isHelper(m))] : [...mentioned, thread?.from];
  return [...new Set(to)].filter((m) => m && m !== msg.from && m !== "you");
}

// ---- Threads on another machine -----------------------------------------
//
// Each machine keeps its own threads in its own core. This computer's office
// reads and writes them there (doc.get and doc.set with `on`), and a thread
// between an agent here and one there lives there, since a remote core cannot
// reach this computer. In that machine's document every address is as its own
// core names it: its terminals bare ("t1"), and a terminal on this computer as
// "office:t5". Here they are shown as this computer names them: "studio/t1"
// and "t5". "you" and names that are no address stay as they are.
export const HOME_PREFIX = "office:";

export class CrossMachine extends Error {
  constructor(machine, address) {
    super(`${address} is on another machine than ${machine}: a thread can hold this computer and one other machine, not two other machines`);
    this.code = "cross_machine";
    this.address = address;
  }
}

const machinePart = (a) => {
  const i = String(a).lastIndexOf("/");
  return i > 0 ? String(a).slice(0, i) : null;
};

// One address from `machine`'s document to this computer's view.
export function viewAddress(machine, a) {
  const s = String(a ?? "");
  if (!s || s === "you") return s;
  if (s.startsWith(HOME_PREFIX)) return s.slice(HOME_PREFIX.length);
  if (!machinePart(s) && isTerminalAddress(s)) return `${machine}/${s}`;
  return s;
}

// One address from this computer's view to `machine`'s document. A terminal
// on a third machine cannot be in it: CrossMachine.
export function storeAddress(machine, a) {
  const s = String(a ?? "");
  if (!s || s === "you" || s.startsWith(HOME_PREFIX)) return s;
  const m = machinePart(s);
  if (m === machine) return s.slice(machine.length + 1);
  if (m) throw new CrossMachine(machine, s);
  return isTerminalAddress(s) ? `${HOME_PREFIX}${s}` : s;
}

// A whole thread mapped with `f` (viewAddress or storeAddress for a machine):
// the owner, the members, each message's author and the names' keys.
function mapThread(thread, f) {
  if (!thread) return thread;
  const names = {};
  for (const [k, v] of Object.entries(thread.names || {})) names[f(k)] = v;
  return {
    ...thread,
    from: f(thread.from),
    members: (thread.members || []).map(f),
    ...(thread.names ? { names } : {}),
    messages: (thread.messages || []).map((m) => ({ ...m, from: f(m.from) })),
  };
}
export const viewThread = (machine, thread) => (machine ? mapThread(thread, (a) => viewAddress(machine, a)) : thread);
export const storeThread = (machine, thread) => (machine ? mapThread(thread, (a) => storeAddress(machine, a)) : thread);
// An archive page (threadstore.js) holds messages only: their authors are mapped the same way.
const mapPage = (page, f) => (page && Array.isArray(page.messages) ? { ...page, messages: page.messages.map((m) => (m && typeof m === "object" ? { ...m, from: f(m.from) } : m)) } : page);
export const viewPage = (machine, page) => (machine ? mapPage(page, (a) => viewAddress(machine, a)) : page);
export const storePage = (machine, page) => (machine ? mapPage(page, (a) => storeAddress(machine, a)) : page);

// Which machine a new thread with these members (this computer's view) goes
// on: null for this computer, the one other machine they are on, or
// CrossMachine for two.
export function threadMachine(addresses) {
  let on = null;
  for (const a of addresses || []) {
    const m = machinePart(a);
    if (!m) continue;
    if (on && on !== m) throw new CrossMachine(on, a);
    on = m;
  }
  return on;
}

// The lines under every delivered message: how to answer without any tools.
export function footerText(id, sayPath) {
  return `Reply with: ${sayPath} say ${id} <answer|status|result> "..."\nThis reaches you because you own the thread or were @mentioned; @mention others to pass it on, @all for everyone.\nWrite short paragraphs, put each list item on its own line, and use - as the text (then a heredoc) for long messages.`;
}

// A delivered message: its header and text, then the footer.
// A message that carries artifacts says how to read them, with or without the tools.
export const artifactLine = (msg, sayPath) => (Array.isArray(msg.artifacts) && msg.artifacts.length
  ? `\nArtifacts: ${msg.artifacts.map((a) => `${a.id} v${a.v}`).join(", ")}. Read one with artifact_get, or ${sayPath} artifact show ID.`
  : "");
export const deliveryText = (thread, msg, sayPath) => `[office thread ${thread.id} "${thread.topic}"] ${msg.kind}${msg.state ? ` (${msg.state})` : ""} from ${msg.from}: ${msg.text}${artifactLine(msg, sayPath)}\n${footerText(thread.id, sayPath)}`;

// A message in a thread on another machine that this computer's office passes
// on, since that machine's core cannot reach terminals here: to the owner and
// to members mentioned by address or name (`nameOf`), or every member for
// @all, when they are on this computer (no machine in the view address).
// Only recent messages (`since`) that no office passed on yet.
export function relayTargets(thread, msg, nameOf = () => null, since = 0) {
  if (!thread || !msg || msg.relayed || msg.from === "you" || !(msg.at >= since)) return [];
  // Written from this computer: office-say here delivered it already.
  if (!machinePart(msg.from) && isTerminalAddress(msg.from)) return [];
  const said = parseMentions(msg.text);
  const here = (thread.members || []).filter((m) => m !== "you" && !machinePart(m) && isTerminalAddress(m) && m !== msg.from);
  const named = (m) => said.includes(m) || said.includes(String(nameOf(m) || "").toLowerCase());
  return here.filter((m) => said.includes("all") || m === thread.from || named(m));
}
