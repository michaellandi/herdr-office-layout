// Where the office gets its agents, spaces and panes.
//
// Normally Herdr's own. With the floor prop `demo: true` (layouts/office-demo.json)
// it is a made-up floor instead: invented names, folders and questions, and no
// terminal is read, typed into or run. That is what the README screenshots
// are taken from, so a screenshot cannot carry anybody's real screen.

import * as herdr from "herdr";
import { demoStep } from "./demo-steps.js";
import { indexBy } from "./lookup.js";
import { makeTurnCache } from "./turncache.js";

export const demoOn = () => herdr.shared("office.demo") === true;

const SPACE = "sp-demo-harbor";
const SPACE2 = "sp-demo-lighthouse";
const tab = (id, index, name, active = false) => ({ id, index, name, named: true, active, status: null, panes: 1, zoomed: false, settled: false });

const DEMO_SPACES = [
  {
    id: SPACE, name: "harbor", named: true, folder: "", machine: null, active: true, status: "blocked",
    tabs: [
      tab("tb-api", 1, "api", true), tab("tb-flaky", 2, "flaky-login"),
      tab("tb-docs", 4, "docs"), tab("tb-infra", 5, "infra"), tab("tb-release", 6, "release"), tab("tb-sh", 7, "scratch"),
    ],
  },
  {
    id: SPACE2, name: "lighthouse", named: true, folder: "", machine: null, active: false, status: "working",
    tabs: [tab("tb-ios", 1, "ios", true)],
  },
];

const program = (key, name) => ({ key, name, icon: null, tint: false, tile: null, color: null, shell: key === "shell", agent: key !== "shell" });

// Seven people, one per look in identity.js, so nobody is drawn twice.
// [address, space, tab, status, program, cwd, branch]
const ROWS = [
  ["d1", SPACE, "tb-api", "working", program("kiro", "Kiro"), "/demo/harbor-api", "feat/rate-limits"],
  ["d3", SPACE, "tb-flaky", "blocked", program("codex", "Codex"), "/demo/harbor-web", "fix/flaky-login"],
  ["d4", SPACE, "tb-docs", "idle", program("kiro", "Kiro"), "/demo/harbor-docs", "main"],
  ["d5", SPACE, "tb-infra", "idle", program("claude", "Claude Code"), "/demo/harbor-infra", "main"],
  ["d6", SPACE, "tb-release", "done", program("kiro", "Kiro"), "/demo/harbor-api", "release/2.4"],
  ["d7", SPACE, "tb-sh", null, program("shell", "zsh"), "/demo/harbor-api", "main"],
  ["d8", SPACE2, "tb-ios", "working", program("kiro", "Kiro"), "/demo/lighthouse-ios", "feat/widgets"],
];

// The demo script's step (demo-steps.js), or null when none is set.
const scripted = () => {
  const n = herdr.shared("office.demo.step");
  return typeof n === "number" ? demoStep(n) : null;
};

// The demo script's window to open ("team", "hire") and the element it
// marks with a ring (an element id), or null: the demo floor only.
export function demoOpen() {
  const step = demoOn() ? scripted() : null;
  return step ? step.open : null;
}
export function demoMark() {
  const step = demoOn() ? scripted() : null;
  return step ? step.mark : null;
}

// What the demo script sets on a card's switches ({ hire, max } for an
// address), or null: the demo floor has no labels or card record to read.
export function demoPermsOf(address) {
  const step = demoOn() ? scripted() : null;
  return step && step.perms[address] ? step.perms[address] : null;
}

// The made-up rows as they stand: the script may hide some and change a status.
function rowsNow() {
  const step = scripted();
  if (!step) return ROWS;
  return ROWS.filter((r) => !step.hidden.includes(r[0])).map((r) => [r[0], r[1], r[2], step.status[r[0]] || r[3], ...r.slice(4)]);
}

function spacesNow() {
  const step = scripted();
  if (!step || !step.hidden.length) return DEMO_SPACES;
  const gone = new Set(ROWS.filter((r) => step.hidden.includes(r[0])).map((r) => r[2]));
  return DEMO_SPACES.map((sp) => ({ ...sp, tabs: sp.tabs.filter((t) => !gone.has(t.id)) }));
}

function demoAgents() {
  const spaces = spacesNow();
  return rowsNow().filter((r) => r[3]).map(([address, space, tabId, status, prog]) => {
    const sp = spaces.find((s) => s.id === space);
    const t = sp.tabs.find((x) => x.id === tabId);
    return {
      address, pane: `p-${address}`, space, space_name: sp.name, tab: tabId, tab_index: t.index, tab_name: t.name,
      status, app: prog.key, program: prog, title: "", pane_name: null, seq: 1, pinned: false, focused: address === "d1",
    };
  });
}

function demoPanes() {
  return rowsNow().map(([address, , tabId, status, prog, cwd, branch]) => ({
    pane: `p-${address}`, terminal: address, tab: tabId, title: "", name: null, cwd, branch,
    status, app: status ? prog.key : null, program: prog, focused: address === "d1", zoomed: false, movable: false,
  }));
}

// What the floor would otherwise read off screens and the process table.
export const DEMO_READS = {
  heads: {
    d1: { gauge: { used: 41, model: "sonnet" } },
    d3: {
      gauge: { used: 63, model: "gpt-5" },
      ask: {
        ask: "Run Command requires approval",
        command: ["Shell npm test -- --run login.spec.ts"],
        bubble: "Run Command requires approval",
        said: [],
        choice: { shape: "cursor", approve: ["enter"], deny: ["down", "enter"], always: { keys: ["down", "down", "enter"], label: "Create allow rule" }, menu: ["Yes", "No", "Create allow rule"] },
        fp: 1,
      },
    },
    d8: { gauge: { used: 22, model: "sonnet" } },
  },
  commands: { d1: "npm test", d8: "xcodebuild", d1s: "eslint", d1t: "vitest", d1u: "typedoc", d3s: "seed", d4: "pytest -q" },
  dirt: { "/demo/harbor-api": { files: 4, conflicts: 0 }, "/demo/harbor-web": { files: 2, conflicts: 0 }, "/demo/lighthouse-ios": { files: 7, conflicts: 0 } },
};

// One helper the demo api agent started with `hc run`, and (`extra`) more for
// the tour's graph picture, there only while a step lists them in `helpers`.
const helper = (address, parent, name, extra = false) => ({ address, parent, name, state: "live", status: null, program: program("kiro", "Kiro"), labels: {}, ...(extra ? { extra } : {}) });
const DEMO_TERMINALS = [
  helper("d1s", "d1", "eslint"),
  helper("d1t", "d1", "tests", true),
  helper("d1u", "d1", "docs", true),
  helper("d3s", "d3", "fixtures", true),
];

// Every made-up address (desks and helpers), so a demo step can forget them alone.
export const DEMO_ADDRESSES = [...ROWS.map((r) => r[0]), ...DEMO_TERMINALS.map((t) => t.address)];

// Herdr's lists and shared values, read once per turn of the script and looked
// up through Maps (turncache.js says why, and what that can make stale).
const cache = makeTurnCache();
const demoKey = (k) => (demoOn() ? `${k}-demo` : k);
// The demo script may change a helper's status too (the tour's graph picture).
export const demoTerminalsNow = () => {
  const step = scripted();
  const shown = DEMO_TERMINALS.filter((t) => !t.extra || (step && step.helpers.includes(t.address)));
  return step ? shown.map((t) => (step.status[t.address] ? { ...t, status: step.status[t.address] } : t)) : shown;
};
const readTerminals = () => (demoOn() ? demoTerminalsNow() : (typeof herdr.terminals === "function" ? herdr.terminals() : []));
export const terminals = () => cache.once(demoKey("list:terminals"), readTerminals);
export const agents = () => cache.once(demoKey("list:agents"), () => (demoOn() ? demoAgents() : herdr.agents()));
export const spaces = () => cache.once(demoKey("list:spaces"), () => (demoOn() ? spacesNow() : herdr.spaces()));
export const panes = () => cache.once(demoKey("list:panes"), () => (demoOn() ? demoPanes() : herdr.panes()));

// An object that stands for the current turn (and changes when the lists are
// forgotten): a view keeps what it worked out from the lists under it.
export const turnToken = () => cache.once("list:turn", () => ({}));

// A shared document, read once per turn: the Settings values are asked for
// per terminal (readPerms, maxLimit, startMax, the defaults), several times a tick.
export const sharedOnce = (name) => cache.once(`shared:${name}`, () => herdr.shared(name));

// Writes go through here, so a read later in the same turn sees the new value.
export function setShared(name, value) {
  const r = herdr.setShared(name, value);
  cache.forget(`shared:${name}`);
  return r;
}

// A command or an hc call can start, end, move or label a terminal: the lists
// are read again after one (and an hc call's own turn ends at its await).
const isList = (k) => k.startsWith("list:");
export function run(...args) {
  try { return herdr.run(...args); } finally { cache.forgetLists(isList); }
}
export async function hc(args) {
  cache.forgetLists(isList);
  try { return await herdr.hc(args); } finally { cache.forgetLists(isList); }
}

// Lookups by address (or pane id) over this turn's lists, each built once:
// a Map instead of a find per member, message or helper.
const keyed = (name, list, key) => cache.keyed(demoKey(name), () => indexBy(list(), key));
export const termOf = (address) => (address ? keyed("termOf", terminals, (x) => x.address).get(address) || null : null);
export const agentOf = (address) => (address ? keyed("agentOf", agents, (x) => x.address).get(address) || null : null);
export const paneOfTerminal = (address) => (address ? keyed("paneOfTerminal", panes, (x) => x.terminal).get(address) || null : null);
export const paneById = (id) => (id ? keyed("paneById", panes, (x) => x.pane).get(id) || null : null);

