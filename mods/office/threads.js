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
export function makeMessage({ from, kind, text, state, links, flags, at }) {
  const k = KINDS.includes(kind) ? kind : "note";
  const msg = { from: clean(from || "you", 64), kind: k, text: clean(text, 4000), at: Number.isFinite(at) ? at : Date.now() };
  if (k === "result") msg.state = RESULT_STATES.includes(state) ? state : "done";
  const kept = (Array.isArray(links) ? links : []).map((l) => clean(l, 400)).filter(Boolean).slice(0, 8);
  if (kept.length) msg.links = kept;
  const fl = (Array.isArray(flags) ? flags : []).map((f) => clean(f, 120)).filter(Boolean).slice(0, 8);
  if (fl.length) msg.flags = fl;
  return msg;
}

export function makeThread({ id, topic, from, members, at }) {
  const by = clean(from || "you", 64);
  const all = [by, ...(Array.isArray(members) ? members : [])].map((m) => clean(m, 64)).filter(Boolean);
  return { id, topic: clean(topic, 200) || "untitled", from: by, members: [...new Set(all)], created: Number.isFinite(at) ? at : Date.now(), messages: [] };
}

// Where a thread stands: the last result decides, otherwise it is open, and
// "waiting" when its last message is a question nobody has answered yet.
export function threadState(thread) {
  const msgs = Array.isArray(thread?.messages) ? thread.messages : [];
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    if (msgs[i].kind === "result") return msgs[i].state || "done";
  }
  const last = msgs[msgs.length - 1];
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

// Everyone in a thread except the sender: who a message is delivered to.
export function recipients(thread, from) {
  return (thread?.members || []).filter((m) => m && m !== from && m !== "you");
}

// The names mentioned in a text, in order, once each: @t9, @docs. An @ must
// start the text or follow whitespace, so emails (a@b.com) are not mentions.
export function parseMentions(text) {
  const out = [];
  for (const m of String(text ?? "").matchAll(/(?:^|\s)@([a-z0-9][a-z0-9_-]*)/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

// Is `sender` allowed to mention `target` under the sender's office.talk?
// Both are { address, parent, space } (labels read off hc get). Watch only:
// the caller flags a "no" and still delivers. Always allowed: the sender
// "you", the sender's own children, and the sender's parent.
export function mentionAllowed(talk, sender, target) {
  if (sender.address === "you") return true;
  if (target.parent && target.parent === sender.address) return true;
  if (sender.parent && sender.parent === target.address) return true;
  const mode = ["off", "family", "space", "all"].includes(talk) ? talk : "off";
  if (mode === "all") return true;
  const sibling = !!sender.parent && sender.parent === target.parent;
  if (mode === "family") return sibling;
  if (mode === "space") return sibling || (!!sender.space && sender.space === target.space);
  return false;
}

// Who a message is delivered to (everyone still sees the thread in the view).
// The sender never gets their own message, and "you" is never a target.
//  1. the owner (thread.from) gets every message from anyone else;
//  2. from the owner or "you", with no @mentions: every member (announcement);
//  3. otherwise only the members it @mentions, plus the owner;
//  4. `all` sends to every member.
export function deliveryTargets(thread, msg, mentionedAddresses = [], all = false) {
  const members = thread?.members || [];
  const owner = thread?.from;
  const mentioned = Array.isArray(mentionedAddresses) ? mentionedAddresses : [];
  const mentions = mentioned.length > 0 || parseMentions(msg?.text).length > 0;
  let to;
  if (all || ((msg.from === owner || msg.from === "you") && !mentions)) to = members;
  else to = [...mentioned, owner];
  return [...new Set(to)].filter((m) => m && m !== msg.from && m !== "you");
}
