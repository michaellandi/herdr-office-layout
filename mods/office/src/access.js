// Can Herdr read the folder its Files and Changes panels show?
//
// On macOS, folders such as Desktop, Documents and Downloads need the Herdr
// app's own permission (System Settings, Privacy & Security, Files and
// Folders). The terminals run under Herdr Core, which has its own, so agents
// work there while the app's panels quietly show "No files" and "Not a git
// repository". The rail probes the folder and says so instead. Pure; the
// probe itself runs in main.js.

// Where the Files panel looks (Herdr's files mod): the focused pane's folder,
// else the focused terminal's, else the active space's. `on` is the machine,
// null for this computer.
export function panelFolder(spaces, panes, focused) {
  const space = (spaces || []).find((s) => s && s.active) || null;
  const f = focused || null;
  const pane = f && f.pane ? (panes || []).find((p) => p && p.pane === f.pane) || null : null;
  const on = f && f.pane === null
    ? (typeof f.terminal === "string" && f.terminal.includes("/") ? f.terminal.split("/")[0] : null)
    : (space && space.machine) || null;
  const dir = (pane && pane.cwd) || (f && f.cwd) || (space && space.folder) || null;
  return dir ? { dir: String(dir), on } : null;
}

// What a listing of that folder said: "ok", "blocked" (macOS privacy: the
// app may not read it) or "unreadable" (any other failure).
export function readVerdict(result) {
  if (!result) return "unreadable";
  const said = `${result.stderr || ""} ${result.stdout || ""}`;
  if (/operation not permitted/i.test(said)) return "blocked";
  return result.code === 0 ? "ok" : "unreadable";
}

// How often to look again at the same folder. The fix is Full Disk Access
// for Herdr and a restart of Herdr (Files and Folders only lists folders an
// app has asked for, and Herdr's panels never ask); FULL_DISK_URL opens that
// list in System Settings.
export const RECHECK_MS = 30000;
export const FULL_DISK_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";
