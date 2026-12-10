// The demo floor's script, for the README animation (scripts/record-demo.mjs).
//
// Only the demo floor (layouts/office-demo.json, `demo: true`) reads this, and
// only once someone sets the shared value `office.demo.step`, which the command
// `office.demo-step-N` does. With no step set, or on a real floor, nothing here
// is used and the demo floor holds still. Pure: no Herdr calls.

// Each step changes the one before it. `status` overrides a person's status,
// `hidden` lists people who are not on the floor yet, `card` is the person whose
// card is open, and `dock` is the thread open in the docked Threads column.
const PATCHES = [
  { hidden: ["d6"], status: { d3: "working" }, card: null, dock: null }, // 0 start
  { status: { d1: "done" } }, // 1 Dev finishes and walks to the lounge
  { status: { d3: "blocked" } }, // 2 Ada needs approval and walks to the front
  { card: "d3" }, // 3 her card opens
  { hidden: [], card: null }, // 4 a new agent is hired and gets a desk
  { status: { d3: "working" } }, // 5 the approval goes through
  { dock: "demo-rate-limits" }, // 6 a thread opens in the dock
];

export const DEMO_STEP_COUNT = PATCHES.length;

// The state at step `n`, or null when `n` is not a step.
export function demoStep(n) {
  if (!Number.isInteger(n) || n < 0 || n >= PATCHES.length) return null;
  const state = { hidden: [], status: {}, card: null, dock: null };
  for (let i = 0; i <= n; i += 1) {
    const p = PATCHES[i];
    if (p.hidden) state.hidden = [...p.hidden];
    if (p.status) state.status = { ...state.status, ...p.status };
    if (p.card !== undefined) state.card = p.card;
    if (p.dock !== undefined) state.dock = p.dock;
  }
  return state;
}

// "demo-step-3" is step 3; "demo-step-off" ends the script. Anything else is undefined.
export function parseStepCommand(command) {
  const m = /^demo-step-(\d+|off)$/.exec(String(command || ""));
  if (!m) return undefined;
  return m[1] === "off" ? null : Number(m[1]);
}
