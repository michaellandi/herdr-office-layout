// The demo floor's script, for the README animation (scripts/record-demo.mjs).
//
// Only the demo floor (layouts/office-demo.json, `demo: true`) reads this, and
// only once someone sets the shared value `office.demo.step`, which the command
// `office.demo-step-N` does. With no step set, or on a real floor, nothing here
// is used and the demo floor holds still. Pure: no Herdr calls.

// Each step changes the one before it. `status` overrides a person's status,
// `hidden` lists people who are not on the floor yet, `card` is the person whose
// card is open, `dock` is the thread open in the docked Threads column and
// `theme` is the look to switch to. People are named by their demo address
// (d1...). Threads name members by those addresses and the Threads view shows
// each as its person (Bo, Ede), as it does for real terminals.
//
// The tour (about 26 s, scripts/record-demo.mjs):
//   0 Cyberpunk: the thread is open; the lead asks docs (Bo) something, and Bo
//     (idle in the lounge) turns to working at step 1: the working row, then
//     typing at his desk with a made-up terminal run
//   2 Dark (the look changes first)
//   3 Bo's helper is hired and takes a desk, while Dark is showing
//   4 Night office: Ada needs approval and walks up; 5: her card opens
//   6 Starship: the helper posts a result with a link
//   7 the approval clears, Bo goes for coffee
//   8 a short hold
//
// The office tour's two pictures (tour.js; scripts/record-demo.mjs --tour).
// A step with `reset` starts from nothing again, so these do not carry the
// README story's state:
//   9 hire: Cyberpunk, Harbor only with three desks (no Lighthouse, d8, and
//     no d5 or d7), Bo's helper (d6) not on the floor yet; 10: it takes the
//     next free desk, already seated and working (a reset forgets the demo
//     people's seats and where they stood, so the new desk goes after the
//     others, nobody walks in and no desk moves over); 11: its card opens
//  12 graph: Cyberpunk, Dev alone with three helpers, so the tree fills the
//     picture (a reset also makes the Agent Graph fit it again) (eslint
//     busy, tests busy, docs done; `helpers` brings in the extra ones);
//     13: tests needs you; 14: Dev's card opens (the Graph view itself is
//     office.view-graph)
//  15 helpers: Cyberpunk, Ada (d3) alone in Harbor, her hire and talk Off
//     (`perms` stands in for the card's switches on the demo floor; only
//     demo addresses are ever named); 16: her card opens; 17: hire goes to
//     Helpers, up to 3, and talk to Family; 18: a helper (d3s, "fixtures")
//     appears by her desk, seated and working
//  19 hire, with the Team menu: as 9 (Ada, Bo, Cass; Ede not yet); 20: the
//     Team menu opens with + Hire marked (`open` and `mark` hold for their
//     own step only); 21: the Hire window, its Kiro choice marked; 22: the
//     window goes; 23: Ede's desk appears, Ede seated and working
//  24 graph, from the header: as 12, the header's Graph button marked (then
//     office.view-graph and step 13)
//  25 cover: Cyberpunk, a busy floor: all of Harbor working in two rows (Dev
//     with eslint, Ada with fixtures, Bo, Cass, Ede, Gus) and Fen in
//     Lighthouse; 26: Cass needs you and walks from her desk up to the front
const PATCHES = [
  { hidden: ["d6"], status: { d4: "idle", d3: "working" }, card: null, dock: "demo-docs-limits", theme: "cyberpunk" }, // 0
  { status: { d4: "working" } }, // 1
  { theme: "dark" }, // 2
  { hidden: [], status: { d6: "working" } }, // 3
  { status: { d3: "blocked" }, theme: "night" }, // 4
  { card: "d3" }, // 5
  { theme: "starship" }, // 6
  { status: { d3: "working", d4: "idle" }, card: null }, // 7
  { }, // 8
  { reset: true, hidden: ["d5", "d6", "d7", "d8"], status: { d3: "working", d4: "idle" }, card: null, dock: null, theme: "cyberpunk" }, // 9
  { hidden: ["d5", "d7", "d8"], status: { d6: "working" } }, // 10
  { card: "d6" }, // 11
  { reset: true, hidden: ["d3", "d4", "d5", "d6", "d7", "d8"], helpers: ["d1t", "d1u"], status: { d3: "working", d4: "idle", d1s: "working", d1t: "working", d1u: "done" }, card: null, dock: null, theme: "cyberpunk" }, // 12
  { status: { d1t: "blocked" } }, // 13
  { card: "d1" }, // 14
  { reset: true, hidden: ["d1", "d4", "d5", "d6", "d7", "d8"], helpers: [], status: { d3: "working" }, perms: { d3: { hire: "off", talk: "off" } }, card: null, dock: null, theme: "cyberpunk" }, // 15
  { card: "d3" }, // 16
  { perms: { d3: { hire: "helpers", max: 3, talk: "family" } } }, // 17
  { helpers: ["d3s"], status: { d3s: "working" } }, // 18
  { reset: true, hidden: ["d5", "d6", "d7", "d8"], helpers: [], status: { d3: "working", d4: "idle" }, card: null, dock: null, theme: "cyberpunk" }, // 19
  { open: "team", mark: "team-hire" }, // 20
  { open: "hire", mark: "hire-kiro" }, // 21
  { }, // 22
  { hidden: ["d5", "d7", "d8"], status: { d6: "working" } }, // 23
  { reset: true, hidden: ["d3", "d4", "d5", "d6", "d7", "d8"], helpers: ["d1t", "d1u"], status: { d1s: "working", d1t: "working", d1u: "done" }, card: null, dock: null, theme: "cyberpunk", mark: "view-switch" }, // 24
  { reset: true, hidden: [], helpers: ["d3s"], status: { d1: "working", d1s: "working", d3: "working", d3s: "working", d4: "working", d5: "working", d6: "working", d7: "working", d8: "working" }, card: null, dock: null, theme: "cyberpunk" }, // 25
  { status: { d5: "blocked" } }, // 26
];

export const DEMO_STEP_COUNT = PATCHES.length;

// The state at step `n`, or null when `n` is not a step.
export function demoStep(n) {
  if (!Number.isInteger(n) || n < 0 || n >= PATCHES.length) return null;
  let from = 0;
  for (let i = n; i >= 0; i -= 1) if (PATCHES[i].reset) { from = i; break; }
  // reset: this step itself starts from nothing (the floor then forgets where
  // people stood and how long they have been in a status).
  // open: a window the step opens ("team", the Team menu, or "hire", the Hire
  // window); mark: the id of the one thing a ring shows (draw.js demoRing).
  // Both hold only for the step that sets them.
  const state = { hidden: [], helpers: [], status: {}, perms: {}, card: null, dock: null, theme: null, open: PATCHES[n].open || null, mark: PATCHES[n].mark || null, reset: PATCHES[n].reset === true };
  for (let i = from; i <= n; i += 1) {
    const p = PATCHES[i];
    if (p.hidden) state.hidden = [...p.hidden];
    if (p.helpers) state.helpers = [...p.helpers];
    if (p.status) state.status = { ...state.status, ...p.status };
    if (p.perms) for (const [a, v] of Object.entries(p.perms)) state.perms[a] = { ...(state.perms[a] || {}), ...v };
    if (p.card !== undefined) state.card = p.card;
    if (p.dock !== undefined) state.dock = p.dock;
    if (p.theme !== undefined) state.theme = p.theme;
  }
  return state;
}

// "demo-step-3" is step 3; "demo-step-off" ends the script. Anything else is undefined.
export function parseStepCommand(command) {
  const m = /^demo-step-(\d+|off)$/.exec(String(command || ""));
  if (!m) return undefined;
  return m[1] === "off" ? null : Number(m[1]);
}
