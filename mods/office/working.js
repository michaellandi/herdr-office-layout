// Who is working on a thread's latest message, for the "working…" row. Pure.
//
// A member counts when the latest message was sent to them (recipients, so not
// its sender) and their terminal has been "working" since it arrived. Posting
// in the thread makes them the sender of the latest message, which clears
// them; so does leaving the working state. "Working" makes no promise of a
// reply, so the row never says "typing".
import { recipients } from "./threads.js";

// statusFor(address) -> { status, since } or null. A second of slack covers
// the clocks of the core and the app being a little apart.
export function workingMembers(thread, statusFor) {
  const msgs = Array.isArray(thread?.messages) ? thread.messages : [];
  const last = msgs[msgs.length - 1];
  if (!last) return [];
  const at = Number(last.at) || 0;
  return recipients(thread, last.from).filter((a) => {
    const st = statusFor(a);
    return !!st && st.status === "working" && Number.isFinite(st.since) && st.since >= at - 1000;
  });
}

// The working row as the view's timer last worked it out ({ id, who }, from
// workingMembers): its members while it is for the thread shown, else none.
// What a draw reads, so a draw never looks statuses up itself. Pure.
export function workingShown(cached, thread) {
  return thread && cached && cached.id === thread.id && Array.isArray(cached.who) ? cached.who : [];
}

// "Bo is working", "Bo and mentions are working", "Bo, mentions and Fen are
// working", "Bo, mentions and 2 others are working". No ellipsis: the row's
// pulsing dots are the ellipsis.
export function workingLabel(names) {
  const n = names.length;
  if (!n) return "";
  if (n === 1) return `${names[0]} is working`;
  if (n === 2) return `${names[0]} and ${names[1]} are working`;
  if (n === 3) return `${names[0]}, ${names[1]} and ${names[2]} are working`;
  return `${names[0]}, ${names[1]} and ${n - 2} others are working`;
}

// How many of a thread's newest messages the view draws, and how many more
// each "Show older" adds: a frame's work grows with what is drawn, not with
// the thread's length.
export const MESSAGE_WINDOW = 30;

// The first message drawn, for a thread of `count` messages of which `shown`
// (unset: MESSAGE_WINDOW) were asked for. Pure.
export function windowStart(count, shown) {
  const n = Math.max(0, Number(count) || 0);
  const want = Number.isFinite(shown) && shown > 0 ? shown : MESSAGE_WINDOW;
  return Math.max(0, n - want);
}
