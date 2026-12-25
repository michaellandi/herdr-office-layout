// What the floor shares about each thread, and which thread documents it
// reads. Pure: the reading and the sharing are in main.js.
//
// office.threads (the app's shared value, not the core document of the same
// name) holds one small summary per thread: enough for the list rows, the
// rail's count, the badges and the working row. The thread that is shown is
// read on its own by the view that shows it. A thread can be most of a
// megabyte, and one shared value holding every thread with every message
// grew until it could no longer be written, so the list went stale.
import { lastMessage, messageCount } from "./threads.js";

// How much of the last message a summary keeps.
export const SUMMARY_TEXT = 240;
// The most one shared value written here may hold (JSON characters). Herdr's
// own limit is higher; this leaves room, and a summary is about 1 KB.
export const SHARED_MAX = 256 * 1024;
// The most thread documents one poll reads, and how many go in one `hc connect`.
export const FETCH_MAX = 12;
export const FETCH_BATCH = 4;
// A thread without a version in the index (an older office-say wrote it) is
// read again now and then, one every ROTATE polls.
export const ROTATE = 5;

// One thread (as readThread gives it) as the floor shares it. `version` is its
// document version, so a view can tell its copy of the messages is behind.
export function summarize(thread, version = 0) {
  if (!thread) return null;
  const last = lastMessage(thread);
  const out = {
    id: thread.id,
    topic: thread.topic,
    from: thread.from,
    members: [...(thread.members || [])],
    created: thread.created,
    updated: last && Number.isFinite(last.at) ? last.at : thread.created,
    count: messageCount(thread),
    version: Number.isInteger(version) && version > 0 ? version : 0,
    last: null,
  };
  if (thread.names && Object.keys(thread.names).length) out.names = thread.names;
  if (last) {
    const text = String(last.text || "");
    out.last = { kind: last.kind, from: last.from, at: last.at, text: text.length > SUMMARY_TEXT ? `${text.slice(0, SUMMARY_TEXT - 1)}…` : text };
    if (last.state) out.last.state = last.state;
    if (last.name) out.last.name = last.name;
    if (last.helper === true) out.last.helper = true;
  }
  return out;
}

// Is this a summary (no messages) rather than a whole thread?
export const isSummary = (t) => !!t && !Array.isArray(t.messages);

// Which thread documents to read this poll, newest first, FETCH_MAX at most:
// - a thread the floor has not read yet;
// - a thread whose version in the index is newer than the one it has;
// - with no version in the index (an older writer): the newest thread when the
//   index changed (every message moves its thread to the end), and one of the
//   others every ROTATE polls.
// `known` maps id -> the version read; `stamps` is readStamps of the index.
export function planFetch({ ids = [], stamps = {}, known = new Map(), indexChanged = false, turn = 0 } = {}) {
  const want = [];
  const unstamped = [];
  const newest = ids[ids.length - 1];
  for (let i = ids.length - 1; i >= 0; i -= 1) {
    const id = ids[i];
    const have = known.get(id);
    if (!Number.isInteger(have)) want.push(id);
    else if (stamps[id]) {
      if (stamps[id] > have) want.push(id);
    } else if (indexChanged && id === newest) want.push(id);
    else unstamped.push(id);
  }
  if (unstamped.length && turn % ROTATE === 0) {
    const pick = unstamped[Math.floor(turn / ROTATE) % unstamped.length];
    if (!want.includes(pick)) want.push(pick);
  }
  return want.slice(0, FETCH_MAX);
}

// The ids in batches for `hc connect`.
export function batches(ids, size = FETCH_BATCH) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

// A list of summaries (newest first) cut from the end until it fits in `max`
// JSON characters, so the shared value never nears the limit. { list, dropped }.
export function fitShared(list, max = SHARED_MAX) {
  const out = Array.isArray(list) ? [...list] : [];
  let size = JSON.stringify(out).length;
  let dropped = 0;
  while (out.length && size > max) {
    size -= JSON.stringify(out.pop()).length + 1;
    dropped += 1;
  }
  return { list: out, dropped };
}

// The note under the Threads title when the floor could not refresh the list:
// office.threadsError is { at, reason } while the last poll failed, null after
// one that worked. The reason is for the log, not the note.
export const REFRESH_NOTE = "Threads couldn't refresh";
export function refreshNote(err) {
  return err && typeof err === "object" && Number.isFinite(err.at) ? REFRESH_NOTE : "";
}

// Why a poll failed, short enough to log: the doc.set error kind or message,
// an exec failure, or "no answer".
export function failReason(e) {
  const kind = e && (e.kind || e.message);
  return String(kind || "no answer").replace(/\s+/g, " ").slice(0, 160);
}

// The thread a view shows: its own copy when it has one for this id (the
// messages), else the summary itself as a thread with no messages yet and
// `loading`, so the list, the title and the reply box draw at once.
export function shownFull(summary, full) {
  if (!summary) return null;
  if (!isSummary(summary)) return summary;
  if (full && full.id === summary.id && full.thread) return full.thread;
  return { ...summary, messages: [], loading: true };
}

// Should a view read the shown thread again? When it has no copy of it, or
// the summary says the document has a newer version than its copy.
export function needsLoad(summary, full) {
  if (!summary || !isSummary(summary)) return false;
  if (!full || full.id !== summary.id) return true;
  return Number.isInteger(summary.version) && summary.version > (full.version || 0);
}
