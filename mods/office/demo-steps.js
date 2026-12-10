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
];

export const DEMO_STEP_COUNT = PATCHES.length;

// The state at step `n`, or null when `n` is not a step.
export function demoStep(n) {
  if (!Number.isInteger(n) || n < 0 || n >= PATCHES.length) return null;
  const state = { hidden: [], status: {}, card: null, dock: null, theme: null };
  for (let i = 0; i <= n; i += 1) {
    const p = PATCHES[i];
    if (p.hidden) state.hidden = [...p.hidden];
    if (p.status) state.status = { ...state.status, ...p.status };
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
