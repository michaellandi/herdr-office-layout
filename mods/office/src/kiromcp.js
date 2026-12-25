// Kiro and the office's MCP server. Kiro has no per-launch MCP option, so a
// Kiro hire gets the office tools only from one entry in kiro-cli's global MCP
// config. The office asks kiro-cli whether that entry is there (never reading
// Kiro's files itself), warns on the Hire screen when Office MCP for new hires
// is on and it is not, and offers to add it (Set up) or take it out (Remove),
// showing the exact command first. Pure: main.js runs the commands through the
// person's login shell (where + Hire finds kiro-cli) and keeps the answer in
// the shared value KIRO_DOC for a minute.

import { MCP_NAME } from "./mcp.js";
import { sayPath } from "./steering.js";

export const KIRO_DOC = "office.kiroTools";
export const KIRO_KEY = "kiro";
export const KIRO_FRESH_MS = 60 * 1000;

// A word for a shell line: single quotes unless it is plain.
const quote = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(String(w)) ? String(w) : `'${String(w).replace(/'/g, "'\\''")}'`);

// What Set up, Remove and the check run. `mcp list` with no scope: in
// kiro-cli 3.14 `mcp list global` prints nothing even when the global file
// has entries; they are listed under the default agent instead.
// `say` is the office-say launcher the entry runs: this computer's, or on
// another machine the stable one the office copied there (remote.js stableSay).
export const kiroAddLineSay = (say) => `kiro-cli mcp add --scope global --name ${MCP_NAME} --command sh --args ${quote(say)} --args mcp`;
export const kiroAddLine = (appHome) => kiroAddLineSay(sayPath(appHome));
// The shared value with the answer: this computer's, or one per machine.
export const kiroDoc = (machine) => (machine ? `${KIRO_DOC}.${machine}` : KIRO_DOC);
// The login shell kiro-cli is asked in: the person's own here; on another
// machine its $SHELL, which may not be zsh.
export const kiroShellArgs = (line, machine) => ["-c", machine ? 'cd && exec "${SHELL:-/bin/sh}" -lc "$1"' : 'cd /tmp && exec "${SHELL:-/bin/zsh}" -lc "$1"', "office-kiro", line];
export const KIRO_REMOVE_LINE = `kiro-cli mcp remove --scope global --name ${MCP_NAME}`;
export const KIRO_LIST_LINE = "kiro-cli mcp list";

// What `kiro-cli mcp list` says: "ok" when a server named herdr-office is
// listed ("• herdr-office sh"), "missing" when it is not, and "no-kiro" when
// the shell could not run kiro-cli at all.
export function parseKiroList(stdout, code) {
  const text = String(stdout || "");
  if (code === 127 || /command not found|not found: kiro-cli/i.test(text)) return "no-kiro";
  const line = new RegExp(`^\\s*[•*-]\\s*${MCP_NAME.replace(/[-.]/g, "\\$&")}(\\s|$)`, "m");
  return line.test(text) ? "ok" : "missing";
}

// Should the answer be asked again? Not while asking; else when it is older
// than a minute, or `force` (after Set up or Remove).
export function kiroStale(status, now, force = false) {
  if (status && status.state === "checking" && now - (status.at || 0) < 30000) return false;
  if (force || !status || !status.at) return true;
  return now - status.at > KIRO_FRESH_MS;
}

// The Hire screen's warning: only when the switch is on, Kiro is one of the
// agents it can start, and the entry is known to be missing. `machine` is
// the space's machine (null here); `remote` is true for one whose office
// tools are not in place yet (no Node.js, or not copied), which has a
// warning of its own. Null otherwise (checking, set up, no Kiro).
export function kiroHireWarning({ mcpOn, catalog, remote, status, machine = null }) {
  if (!mcpOn || remote) return null;
  const kiro = (Array.isArray(catalog) ? catalog : []).some((a) => a && a.key === KIRO_KEY && a.installed);
  if (!kiro || !status || status.state !== "missing") return null;
  return machine ? `Kiro on ${machine} won't get the office tools: not set up there.` : "Kiro won't get the office tools: not set up.";
}

// What Settings shows about Kiro, in the Office MCP row's subtitle: "Kiro set
// up" when Kiro is installed and the entry is there, else null (nothing at
// all; the Hire screen's warning is the one nudge).
export function kiroSettingsNote(status, catalog) {
  const kiro = (Array.isArray(catalog) ? catalog : []).some((a) => a && a.key === KIRO_KEY && a.installed);
  return kiro && status && status.state === "ok" ? "Kiro set up" : null;
}

// The status in words (for a tooltip or a check).
export function kiroStatusText(status) {
  const s = status && status.state;
  if (s === "ok") return "Set up: every kiro-cli session gets the office tools";
  if (s === "missing") return "Not set up: Kiro hires get no office tools";
  if (s === "no-kiro") return "kiro-cli not found";
  if (s === "error") return `Could not check: ${String(status.note || "kiro-cli failed").slice(0, 60)}`;
  return "Checking…";
}

// What the confirm dialog says before it runs anything.
// On another machine (`machine`, with `say` its office-say copy) the same
// command runs there, in its login shell, through herdr-core.
export function kiroConfirmText(which, appHome, machine = null, say = null) {
  const on = machine ? ` on ${machine}` : "";
  if (which === "remove") {
    return {
      title: `Remove the office tools from Kiro${on}`,
      line: KIRO_REMOVE_LINE,
      what: `This takes the ${MCP_NAME} entry out of Kiro's global MCP config${on}. Kiro hires${machine ? " there" : ""} then get no office tools; they can still use office-say.`,
    };
  }
  return {
    title: `Set up the office tools for Kiro${on}`,
    line: machine ? kiroAddLineSay(say) : kiroAddLine(appHome),
    what: `This adds one entry, ${MCP_NAME}, to Kiro's global MCP config${on}, so every kiro-cli session${machine ? " there" : ""} gets the office tools, also ones outside Herdr (there it offers no tools and stays quiet).${machine ? ` The entry runs the office's copy on ${machine}, which works with that machine's own Threads.` : ""}`,
  };
}

// The command as shown, one option per line with a shell continuation, so it
// can still be pasted: Herdr's Geist Mono draws " --" as one glyph and the
// space before each option would vanish ("global--name").
export function kiroLineParts(line) {
  const parts = String(line).split(" --");
  return parts.map((p, i) => `${i ? "--" : ""}${p}${i < parts.length - 1 ? " \\" : ""}`);
}

export const KIRO_ALLOW_NOTE = "On the first office tool call, Kiro asks: pick \u201cCreate allow rule\u201d.";
