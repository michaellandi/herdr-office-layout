// Who is working on a thread's latest message, for the "working…" row. Pure.
//
// A member counts when the latest message was sent to them (recipients, so not
// its sender) and their terminal has been "working" since it arrived. Posting
// in the thread makes them the sender of the latest message, which clears
// them; so does leaving the working state. "Working" makes no promise of a
// reply, so the row never says "typing".
import { recipients, lastMessage } from "./threads.js";

// statusFor(address) -> { status, since } or null. A second of slack covers
// the clocks of the core and the app being a little apart.
export function workingMembers(thread, statusFor) {
  const last = lastMessage(thread);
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

// The window also has a size budget. Herdr lays out every character a bubble
// draws inside the view's render budget, which is wall-clock time, so thirty
// long reports (a folded bubble still shows up to 700 characters) did not fit
// on a busy machine where thirty short notes did. A message counts as the
// characters it draws (at most `fold`) plus BUBBLE_COST for its frame. One
// "Show older" (or "Show newer") step is DRAW_BUDGET; the whole window is
// never more than DRAW_MAX, so after a few steps the other end is let go.
export const DRAW_BUDGET = 6000;
export const DRAW_MAX = 18000;
export const BUBBLE_COST = 80;
export const drawCost = (m, fold) => Math.min(String((m && m.text) || "").length, fold) + BUBBLE_COST;

// How many messages one step draws, going back from `end` (excluded) or, with
// `ahead`, forward from it: MESSAGE_WINDOW at most, at least one when there
// is one, and no more than fit in `budget`.
export function sizedChunk(messages, end, fold, budget = DRAW_BUDGET, ahead = false) {
  const list = Array.isArray(messages) ? messages : [];
  let k = 0;
  let used = 0;
  for (let i = ahead ? end : Math.min(end, list.length) - 1; ahead ? i < list.length : i >= 0; i += ahead ? 1 : -1) {
    if (k >= MESSAGE_WINDOW) break;
    used += drawCost(list[i], fold);
    if (k > 0 && used > budget) break;
    k += 1;
  }
  return k;
}

// [start, end) cut to DRAW_MAX, keeping the side `keep` ("start" after
// "Show older", "end" after "Show newer") and at least one message.
export function capWindow(messages, start, end, fold, keep, max = DRAW_MAX) {
  let s = start;
  let e = end;
  let used = 0;
  for (let i = s; i < e; i += 1) used += drawCost(messages[i], fold);
  while (used > max && e - s > 1) {
    if (keep === "start") {
      e -= 1;
      used -= drawCost(messages[e], fold);
    } else {
      used -= drawCost(messages[s], fold);
      s += 1;
    }
  }
  return { start: s, end: e };
}
