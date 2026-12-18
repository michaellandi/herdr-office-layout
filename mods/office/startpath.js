// Where new hires start. Pure.
//
// A hire (tab.new from the Hire dialog) starts in its space's folder: where
// the space's first terminal started. The person can set a start folder for
// one space, or a default for every space on this computer, so they need not
// change directory after each hire.
//
// The settings are kept in the shared document START_DOC (shared.json, which
// survives a restart and an update), as
//   { default: "/abs/path" | absent, spaces: { [spaceId]: "/abs/path" } }
// Paths are stored expanded and absolute.
//
// Where they are set: a space's gear in the header's space menu (its
// settings form: name and start folder), the New space form, and the ◐ menu's
// "Default start folder" (this computer only).
//
// A space on another machine: its own start path is a folder on that machine.
// The default is this computer's, so it is never used for a remote space,
// which then starts as before (its machine's folder or home).

export const START_DOC = "office.startPaths";

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const cleanPath = (v) => (typeof v === "string" && v.startsWith("/") ? v : null);

// The stored settings, made safe: only absolute paths are kept.
export function cleanStartPaths(raw) {
  const out = { default: null, spaces: {} };
  if (!isObj(raw)) return out;
  out.default = cleanPath(raw.default);
  if (isObj(raw.spaces)) {
    for (const [id, p] of Object.entries(raw.spaces)) {
      const c = cleanPath(p);
      if (id && c) out.spaces[id] = c;
    }
  }
  return out;
}

// The stored form (what setShared writes): empty parts left out.
export function storedStartPaths(s) {
  const c = cleanStartPaths(s);
  const out = {};
  if (c.default) out.default = c.default;
  if (Object.keys(c.spaces).length) out.spaces = c.spaces;
  return out;
}

// Settings with one entry changed. `key` is "default" or a space id;
// `path` null or "" clears it.
export function withStartPath(settings, key, path) {
  const c = cleanStartPaths(settings);
  const p = cleanPath(path);
  if (key === "default") c.default = p;
  else if (p) c.spaces[key] = p;
  else delete c.spaces[key];
  return c;
}

const trimSlash = (p) => (p.length > 1 ? p.replace(/\/+$/, "") || "/" : p);

// What the person typed, read before looking on disk. `home` is the home
// folder on the machine the path is for. Returns { empty: true } for an empty
// box (clears the setting), { path } for an absolute path, or { error }.
export function parseStartPath(typed, home) {
  let s = String(typed ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if ((s.startsWith('"') && s.endsWith('"') && s.length > 1) || (s.startsWith("'") && s.endsWith("'") && s.length > 1)) s = s.slice(1, -1).trim();
  if (!s) return { empty: true };
  const h = typeof home === "string" && home.startsWith("/") ? trimSlash(home) : null;
  if (s === "~" || s.startsWith("~/")) {
    if (!h) return { error: "Could not find your home folder. Type the full path." };
    s = s === "~" ? h : h + s.slice(1);
  } else if (s.startsWith("~")) {
    return { error: "Only ~ for your own home folder works here. Type the full path." };
  }
  if (!s.startsWith("/")) return { error: "Type a full path, starting with / or ~." };
  // Collapse "." and ".." and repeated slashes.
  const parts = [];
  for (const seg of s.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return { path: "/" + parts.join("/") };
}

// The folder a hire in `space` starts in, and where that came from:
// { folder, from: "space" | "default" | null }. folder null: leave tab.new
// without a folder, as Herdr would pick it.
export function hireStart(space, settings) {
  const c = cleanStartPaths(settings);
  // No space known: its machine is not known either, so the default (this
  // computer's) is not used; the caller resolves the shown space first.
  if (!space) return { folder: null, from: null };
  const own = space?.id ? c.spaces[space.id] : null;
  if (own) return { folder: own, from: "space" };
  const remote = (space?.machine ?? null) !== null;
  if (!remote && c.default) return { folder: c.default, from: "default" };
  return { folder: space?.folder ? space.folder : null, from: null };
}

// tab.new arguments for a hire, with the start folder chosen by hireStart.
export function withStartFolder(args, space, settings) {
  const out = { ...(args || {}) };
  const { folder } = hireStart(space, settings);
  if (folder) out.folder = folder;
  else delete out.folder;
  return out;
}

// The machine part of a space id ("studio/sp1" -> "studio"), null here.
export const spaceMachine = (id) => {
  const s = String(id || "");
  const i = s.lastIndexOf("/");
  return i > 0 ? s.slice(0, i) : null;
};

// Entries for spaces that no longer exist, dropped. `ids` is every live
// space id (archived ones included). `ready`, if given, is the set of
// machines whose spaces are known right now: an entry for a space on a
// machine that is offline or still connecting is kept, since its spaces are
// missing from the list only for now.
export function pruneStartPaths(settings, ids, ready = null) {
  const c = cleanStartPaths(settings);
  const live = new Set(ids || []);
  for (const id of Object.keys(c.spaces)) {
    const m = spaceMachine(id);
    if (m && ready && !ready.has(m)) continue;
    if (!live.has(id)) delete c.spaces[id];
  }
  return c;
}

// The space a New space created: one that was not there before, on that
// machine (null: this computer). Null until it shows.
export function newSpaceId(beforeIds, list, machine) {
  const before = new Set(beforeIds || []);
  const hit = (list || []).find((s) => s && s.id && !before.has(s.id) && (s.machine ?? null) === (machine ?? null));
  return hit ? hit.id : null;
}

// The message for a folder the check could not find. Under Desktop,
// Documents or Downloads on this computer that can also be macOS keeping the
// Herdr app out (it checks the folder itself), so the message says how to
// let it in: the same fix as the Files and Changes warning (access.js).
export function missingNote(path, home, machine = null) {
  const h = typeof home === "string" && home.startsWith("/") ? trimSlash(home) : null;
  const base = "No such folder" + (machine ? " on " + machine : "") + ": " + tildePath(path, h);
  if (machine || !h) return base;
  const guarded = ["Desktop", "Documents", "Downloads"].some((d) => path === `${h}/${d}` || path.startsWith(`${h}/${d}/`));
  if (!guarded) return base;
  return base + ". If it does exist, macOS may be keeping Herdr out of it: turn on Herdr in System Settings, Privacy & Security, Full Disk Access, then restart Herdr.";
}

// A short form of a path for display: the home folder as ~.
export function tildePath(path, home) {
  const p = String(path || "");
  const h = typeof home === "string" && home.startsWith("/") ? trimSlash(home) : null;
  if (!h || h === "/") return p;
  if (p === h) return "~";
  return p.startsWith(h + "/") ? "~" + p.slice(h.length) : p;
}
