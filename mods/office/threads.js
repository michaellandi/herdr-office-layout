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

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const validId = (id) => typeof id === "string" && ID.test(id);

// A new thread id from the time and a little randomness, short enough to type.
export function newId(now = Date.now(), rand = Math.random) {
  return `th-${Math.floor(now / 1000).toString(36)}${Math.floor(rand() * 1296).toString(36).padStart(2, "0")}`;
}

const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max);

// One message, made safe to store and draw.
// `name` is the author's display name when it was written, and `helper` is
// true if the author was a helper (had a parent), so the label survives the
// terminal: speaker() prefers a live lookup, then these, then the address.
export function makeMessage({ from, kind, text, state, links, flags, at, name, helper }) {
  const k = KINDS.includes(kind) ? kind : "note";
  const msg = { from: clean(from || "you", 64), kind: k, text: clean(text, 4000), at: Number.isFinite(at) ? at : Date.now() };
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

// What to show for an author when the terminal cannot be looked up: the name
// kept with the message, else the thread's name for that member, else null.
export function savedName(thread, msgOrAddress) {
  if (msgOrAddress && typeof msgOrAddress === "object") {
    return msgOrAddress.name ? { name: msgOrAddress.name, helper: msgOrAddress.helper === true } : null;
  }
  const e = thread?.names?.[msgOrAddress];
  return e && e.name ? { name: e.name, helper: e.helper === true } : null;
}

// The label for a stored name: "Helper: name" for a helper, else the name;
// the address when nothing was stored.
export const savedLabel = (saved, address) => (saved && saved.name ? (saved.helper ? `Helper: ${saved.name}` : saved.name) : address);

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
  const msgs = Array.isArray(thread?.messages) ? thread.messages : [];
  const last = msgs[msgs.length - 1];
  if (last && last.kind === "result") return last.state || "done";
  return last && last.kind === "question" ? "waiting" : "open";
}

// A thread read back from a document, or null if it is not one.
export function readThread(value) {
  if (!value || typeof value !== "object" || !validId(value.id) || !Array.isArray(value.messages)) return null;
  return {
    id: value.id,
    topic: clean(value.topic, 200) || "untitled",
    from: clean(value.from, 64),
    members: (Array.isArray(value.members) ? value.members : []).map((m) => clean(m, 64)).filter(Boolean),
    created: Number(value.created) || 0,
    ...(Object.keys(cleanNames(value.names)).length ? { names: cleanNames(value.names) } : {}),
    messages: value.messages.filter((m) => m && typeof m === "object").map((m) => makeMessage(m)),
  };
}

export function readIndex(value) {
  const ids = value && Array.isArray(value.ids) ? value.ids : [];
  return [...new Set(ids.filter(validId))];
}

// Newest activity first; open threads before closed ones of the same age.
export function sortThreads(threads) {
  const last = (t) => (t.messages.length ? t.messages[t.messages.length - 1].at : t.created);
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
  const put = (a) => {
    if (seen.has(a)) return;
    seen.add(a);
    out.push(a);
    for (const k of kids.get(a) || []) put(k);
  };
  top.forEach(put);
  list.forEach(put);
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
// "t1" under "dev-server/t1d" is "dev-server/t1"; an address with a machine already is left alone.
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
