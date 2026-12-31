// Small talk in the lounge. Two people on the couch trade lines now and then,
// each line in a speech bubble that is only there while it is being said.
// The floor redraws every two seconds anyway, so the line on show is worked
// out from the clock at render time: no timer of its own. The script changes
// every few minutes.

import { fnv } from "./text.js";

export const CHAT_MS = 1900;
// Frames per cycle: four lines, then quiet for the rest of it.
const CYCLE = 14;
const EPOCH_MS = 5 * 60 * 1000;

// The conversations: lounge/conversations.json, checked by lounge.js and
// handed over by the floor once it has read the file (main.js loadLounge).
// Until then, or if the file has none, nobody talks.
let scripts = [];
export function setScripts(list) {
  scripts = Array.isArray(list) ? list : [];
}
export const scriptsNow = () => scripts;

// Frames for the person at `side` (0 talks first, 1 answers).
export function chatFrames(script, side) {
  const out = Array(CYCLE).fill("");
  for (let i = side; i < 4; i += 2) out[i] = script[i] || "";
  return out;
}

// Each line is held for SLOT_MS * 2, then the other person answers; after
// four lines both are quiet for the rest of the cycle.
export const SLOT_MS = 2000;
const SLOTS = 16;
// One full round: four lines, then quiet. One conversation per round.
export const ROUND_MS = SLOT_MS * SLOTS;

// Which of the possible conversations gets this round: visits first (someone
// walked over on purpose), else the couch pairs take turns. Returns one pair
// [speaker, answerer], or null. `pairs` are in a stable order.
export function oneConversation(visits, couch, now = Date.now()) {
  const round = Math.floor(now / ROUND_MS);
  if (visits.length) return visits[round % visits.length];
  if (couch.length) return couch[round % couch.length];
  return null;
}

// What `side` is saying right now, or null.
export function chatLine(script, side, now = Date.now()) {
  if (!script) return null;
  const slot = Math.floor(now / SLOT_MS) % SLOTS;
  const line = Math.floor(slot / 2);
  if (line > 3 || line % 2 !== side) return null;
  return script[line] || null;
}

// One script per pair, picked by who they are and the time of day; null
// while there are none.
export function pickScript(a, b, now = Date.now()) {
  if (!scripts.length) return null;
  const epoch = Math.floor(now / EPOCH_MS);
  return scripts[fnv(`${a}|${b}|${epoch}`) % scripts.length];
}
