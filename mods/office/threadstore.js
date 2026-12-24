// Where a thread's messages are kept, and the one way in for every caller
// (office-core.mjs for office-say and the MCP server; main.js reads with the
// same rules). Pure: the documents are read and written by a backend that is
// handed in, so another store (a SQLite file, say) could take the place of
// Herdr Core's documents without the callers changing.
//
// A core document holds at most 1 MiB, and one long conversation reached
// most of that. So a thread is paged:
// - office.thread.ID (threads.js threadDoc) keeps the topic, owner, members,
//   names and the newest messages, at most PAGE_MAX;
// - when a write would make it bigger, its oldest messages move into archive
//   pages, office.tp.ID.N (N from 1), each at most PAGE_MAX, written once and
//   never changed;
// - the main document lists the pages and how many messages each holds
//   (threads.js readPaging), so a message's number (base + its place) never
//   changes.
// A rollover writes the page first and then the shorter main document, under
// its version. A crash in between leaves a page nobody lists, which starts
// where the main document's messages start; the next write finds it, sees it
// holds exactly the oldest messages, and takes it as written. So no message
// is lost or kept twice. A thread is paged on its first write over the size,
// with its id unchanged.
import { DOC_NAME } from "./settingsdoc.js";
import { readThread, readIndex, makeMessage, threadDoc, PAGED, INDEX_DOC } from "./threads.js";

// The most one document written here holds, as UTF-8 bytes of its JSON: room
// to spare under the core's 1 MiB for escaping and one more long message.
export const PAGE_MAX = 400 * 1024;
export const PAGE_PREFIX = "office.tp.";
export const isPageDoc = (name) => String(name).startsWith(PAGE_PREFIX);

// A page's document name. Every name must fit the core's rule (DOC_NAME:
// 1 to 32 characters); an id from newId (11 characters) leaves room for
// seven digits, the longest id a main document allows (18) for three.
export function pageDoc(id, n) {
  const name = `${PAGE_PREFIX}${id}.${n}`;
  if (!Number.isInteger(n) || n < 1 || !DOC_NAME.test(name)) throw Object.assign(new Error(`no page name for ${id} page ${n}`), { kind: "bad_name" });
  return name;
}

// UTF-8 bytes of a value's JSON (what the core counts).
export function docBytes(value) {
  const s = JSON.stringify(value);
  if (s === undefined) return 0;
  // Plain ASCII (most messages): one byte each, without walking the text.
  if (!/[^\x00-\x7f]/.test(s)) return s.length;
  let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) {
      n += 4;
      i += 1;
    } else n += 3;
  }
  return n;
}

// An archive page read back, or null: { id, n, start, messages }.
export function readPage(value, id, n) {
  if (!value || typeof value !== "object" || value.id !== id || value.n !== n || !Number.isInteger(value.start) || value.start < 0 || !Array.isArray(value.messages)) return null;
  return { id, n, start: value.start, messages: value.messages.filter((m) => m && typeof m === "object").map((m) => makeMessage(m)) };
}

// Two lists of the same messages. The relayed mark (main.js relayRemote) is
// set on recent messages after they were written, so it is not compared.
const plain = (m) => {
  const { relayed, ...rest } = m || {};
  return JSON.stringify(rest);
};
const sameMessages = (a, b) => a.length === b.length && a.every((m, i) => plain(m) === plain(b[i]));

// The next page to move out of `thread` (as readThread gives it, with base
// and pages), or null when the thread fits. Filled from the oldest message up
// to `max`, and the newest message always stays, so two writers rolling the
// same thread cut the same page.
export function nextPage(thread, max = PAGE_MAX) {
  if (!thread || !Array.isArray(thread.messages) || thread.messages.length < 2) return null;
  const pages = thread.pages || [];
  const n = pages.length ? pages[pages.length - 1].n + 1 : 1;
  // The main document as it would be with one more page listed.
  const room = { n, count: 1e6, first_at: 1e13, last_at: 1e13 };
  if (docBytes({ ...thread, pages: [...pages, room] }) <= max) return null;
  const start = thread.base || 0;
  let size = docBytes({ id: thread.id, n, start, messages: [] });
  const take = [];
  for (let i = 0; i < thread.messages.length - 1; i += 1) {
    const m = thread.messages[i];
    const add = docBytes(m) + 1;
    if (take.length && size + add > max) break;
    take.push(m);
    size += add;
  }
  return { id: thread.id, n, start, messages: take };
}

// `thread` without the messages `page` holds, with the page listed.
export function withPage(thread, page) {
  const k = page.messages.length;
  const pages = [...(thread.pages || []), { n: page.n, count: k, first_at: page.messages[0].at, last_at: page.messages[k - 1].at }];
  return { ...thread, messages: thread.messages.slice(k), base: (thread.base || 0) + k, pages, paged: PAGED };
}

// Does a page that is there already (a crash, or another writer that lost
// the race for the main document) hold exactly the oldest messages of
// `thread`, from where its messages start? Then it is taken as written.
export const pageFits = (page, thread) => !!page && page.start === (thread.base || 0) && page.messages.length > 0
  && page.messages.length < thread.messages.length && sameMessages(page.messages, thread.messages.slice(0, page.messages.length));

// The messages of a thread with some of its pages read in front: `older` is
// the pages' messages, oldest first, ending where `thread.messages` starts.
// `first` is the number of the first message shown.
export function joinOlder(thread, older) {
  const msgs = Array.isArray(older) ? older : [];
  return { ...thread, messages: [...msgs, ...thread.messages], first: (thread.base || 0) - msgs.length };
}

// The page that comes before what is loaded (`first` messages are in pages
// before it), or null when nothing older is left.
export function pageBefore(thread, first) {
  let start = 0;
  for (const p of thread?.pages || []) {
    if (start + p.count === first) return { n: p.n, start, count: p.count };
    start += p.count;
  }
  return null;
}

// The store over a backend: get(name) -> { value, version } (version 0 for a
// document never written), set(name, value, version) -> the new version, or
// throws an error whose kind is "conflict" when someone wrote first.
export function makeStore(backend, { max = PAGE_MAX, tries = 8 } = {}) {
  const get = (name) => backend.get(name) || { value: null, version: 0 };

  // An office-say that does not know about pages drops the list when it
  // writes. A thread without the `paged` mark is looked at for pages, which
  // are then listed again (they hold the oldest messages, in order).
  function recover(thread) {
    if (!thread || thread.paged === PAGED || thread.pages.length) return thread;
    const pages = [];
    let start = 0;
    for (let n = 1; ; n += 1) {
      let page = null;
      try {
        page = readPage(get(pageDoc(thread.id, n)).value, thread.id, n);
      } catch {
        page = null;
      }
      if (!page || page.start !== start || !page.messages.length) break;
      const k = page.messages.length;
      pages.push({ n, count: k, first_at: page.messages[0].at, last_at: page.messages[k - 1].at });
      start += k;
    }
    return pages.length ? { ...thread, pages, base: start } : thread;
  }

  function main(id) {
    const r = get(threadDoc(id));
    return { version: r.version || 0, thread: recover(readThread(r.value)) };
  }

  function getPage(id, n) {
    return readPage(get(pageDoc(id, n)).value, id, n);
  }

  // The thread with its newest `last` messages, reading pages from the
  // newest back as needed (Infinity: all of them; left out: only what the
  // main document holds, no page read). `first` is the number of the first
  // message given, `version` the main document's. null when there is no such thread.
  function getThread(id, { last = 0 } = {}) {
    const { thread, version } = main(id);
    if (!thread) return null;
    const older = [];
    let have = thread.messages.length;
    for (let k = thread.pages.length - 1; k >= 0 && have < last; k -= 1) {
      const p = getPage(id, thread.pages[k].n);
      if (!p) break; // a page that cannot be read: what is newer is still shown
      older.unshift(...p.messages);
      have += p.messages.length;
    }
    const joined = joinOlder(thread, older);
    const cut = Number.isFinite(last) && last > 0 && joined.messages.length > last ? joined.messages.length - last : 0;
    return { ...joined, messages: joined.messages.slice(cut), first: joined.first + cut, version };
  }

  // Write a page that may be there already: written fresh, or taken as it is
  // when it holds the same oldest messages, or written over when it is
  // something nobody can list (deleted, or a start this thread is not at).
  // A page at this start with other messages is another writer's, still
  // between its two writes: a conflict, so the caller reads again. Returns
  // the page as it stands.
  function putPage(page, thread) {
    const name = pageDoc(page.id, page.n);
    try {
      backend.set(name, page, 0);
      return page;
    } catch (e) {
      if (e.kind !== "conflict") throw e;
    }
    const there = get(name);
    const read = readPage(there.value, page.id, page.n);
    if (pageFits(read, thread)) return read;
    if (read && read.start === page.start) throw Object.assign(new Error(`${name} is being written`), { kind: "conflict" });
    backend.set(name, page, there.version || 0);
    return page;
  }

  // Change a thread and write it back, paging it when it got too big.
  // `change(thread or null)` returns the thread to write, null to write
  // nothing (no such thread), or throws. Returns { thread, version, pages }
  // (pages: how many were written this time; thread null when nothing was).
  function writeThread(id, change) {
    for (let i = 0; i < tries; i += 1) {
      const { thread: before, version } = main(id);
      let thread = change(before ? { ...before, messages: [...before.messages] } : null);
      if (!thread) return { thread: null, version: null, pages: 0 };
      thread = { ...thread, base: thread.base || 0, pages: thread.pages || [], paged: PAGED };
      let written = 0;
      try {
        for (let page = nextPage(thread, max); page; page = nextPage(thread, max)) {
          thread = withPage(thread, putPage(page, thread));
          written += 1;
        }
        const v = backend.set(threadDoc(id), thread, version);
        return { thread, version: Number.isInteger(v) ? v : null, pages: written };
      } catch (e) {
        if (e.kind !== "conflict") throw e;
      }
    }
    throw Object.assign(new Error(`${threadDoc(id)}: too many people writing at once, try again`), { kind: "busy" });
  }

  // The thread and its pages gone (each set to null under its version).
  function removeThread(id) {
    const { thread } = main(id);
    for (const p of thread ? thread.pages : []) {
      const name = pageDoc(id, p.n);
      try {
        backend.set(name, null, get(name).version || 0);
      } catch {
        /* a page left behind is listed by nobody, and written over when the id comes back */
      }
    }
    for (let i = 0; i < tries; i += 1) {
      const r = get(threadDoc(id));
      try {
        backend.set(threadDoc(id), null, r.version || 0);
        return;
      } catch (e) {
        if (e.kind !== "conflict") throw e;
      }
    }
  }

  const listThreads = () => readIndex(get(INDEX_DOC).value);

  return { getThread, getPage, writeThread, removeThread, listThreads, main };
}
