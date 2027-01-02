// What the Artifacts view and the chips under thread messages show, as plain
// data: the filter pills, the list (filters, newest first, pages), a chip's
// words, the changes between two versions of a text, a patch as rows, a long
// text in windows, where a stored file is, and the commands that copy, open and
// save. Pure: the drawing is artifactview.js, the reading and writing
// main.js. docs/plans/artifacts.md is the design.

import { KINDS, fmtBytes, hostOf, liveEntries, unseenCount } from "./artifacts.js";
import { truncate } from "./text.js";

// The Type filter's choices. A type is a group of kinds.
export const FILTERS = [
  { id: "all", label: "All", kinds: [...KINDS, "page"] },
  { id: "docs", label: "Docs", kinds: ["markdown", "text", "page"] },
  { id: "code", label: "Code", kinds: ["code"] },
  { id: "images", label: "Images", kinds: ["image"] },
  { id: "diffs", label: "Diffs", kinds: ["diff"] },
  { id: "links", label: "Links", kinds: ["link"] },
  // Everything else (PDFs, archives, builds): the stored kind is "file", and
  // the id stays "files" so a kept filter still picks it.
  { id: "files", label: "Other", kinds: ["file"] },
];
// The shared document that holds where artifacts are stored: { default, spaces: { id: path } }, like the start folders (startpath.js).
export const ART_FOLDER_DOC = "office.artifactPaths";
export const PAGE = 20;
export const LINES_PAGE = 300;

export const filterOf = (id) => FILTERS.find((f) => f.id === id) || FILTERS[0];

// ---- The filters: Type, Desk and Space ------------------------------------
//
// Three filters over the list, combined: Type (a group of kinds, FILTERS), Desk
// (the desk whose agents put it, or one helper under it: `desk` or `author`)
// and Space (where its desk was: `space`). A thread chip can narrow it too.
// Addresses and space ids of an artifact on another machine are written as
// that machine names them, so they are qualified with the machine here.
// `ctx` tells what the entries do not: { spaceOf(deskKey) -> space id or
// null (where the desk is now, for an artifact made before spaces were
// recorded), spaceName(id), deskName(key), threadName(key) (the name a
// thread kept for that address) }. A desk or space nobody can name is "a
// closed desk" or "a closed space", never its address or id.
export const NO_FILTERS = Object.freeze({ type: "all", desk: null, author: null, space: null });
// The space of an artifact no space is known for.
export const NO_SPACE = "-";
export const CLOSED_DESK = "a closed desk";
export const CLOSED_DESKS = "closed desks";
export const CLOSED_HELPER = "a closed helper";
export const CLOSED_SPACE = "a closed space";
const qualify = (e, a) => (a && e.machine && !String(a).includes("/") ? `${e.machine}/${a}` : a || null);
export const authorKeyOf = (e) => qualify(e, e.by);
export const deskKeyOf = (e) => qualify(e, e.root || e.by);
export const spaceIdOf = (e, ctx = {}) => (e.space ? qualify(e, e.space) : (typeof ctx.spaceOf === "function" ? ctx.spaceOf(deskKeyOf(e)) : null)) || NO_SPACE;

// The filters as kept (shared values, one per window), made safe.
export function cleanFilters(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const str = (v) => (typeof v === "string" && v && v.length <= 120 ? v : null);
  return { type: FILTERS.some((f) => f.id === r.type) ? r.type : "all", desk: str(r.desk), author: str(r.author), space: str(r.space) };
}
// Where a window keeps its filters (the panel and the pop-out each their own),
// and what to keep after a change: the cleaned filters, or null when the
// change touched none of them.
export const filtersKey = (popped) => (popped ? "office.artifactsFilters.window" : "office.artifactsFilters.panel");
export const keptFilters = (patch, art) => (patch && ["type", "desk", "author", "space"].some((k) => k in patch) ? cleanFilters(art) : null);
export const filtersOn = (f) => !!f && ((f.type && f.type !== "all") || !!f.desk || !!f.author || !!f.space);

// Does `e` pass `f`, leaving out the filter named `skip` (for its own counts)?
function passes(e, f, ctx, skip = null) {
  if (skip !== "type" && !filterOf(f.type ?? f.kind).kinds.includes(viewKind(e))) return false;
  // Desks nobody can name are one choice ("closed desks"): its key lists them, one per line.
  if (skip !== "desk" && f.desk && !f.desk.split("\n").includes(deskKeyOf(e))) return false;
  if (skip !== "desk" && f.author && authorKeyOf(e) !== f.author) return false;
  if (skip !== "space" && f.space && spaceIdOf(e, ctx) !== f.space) return false;
  if (f.thread && !(e.threads || []).includes(f.thread)) return false;
  if (f.machine !== undefined && f.machine !== null && (e.machine || "") !== f.machine) return false;
  return true;
}

// The entries the person sees under `f` ({ type, desk, author, space, thread },
// all optional; `kind` is the old name of type), newest first. Tombstones are not listed.
export function listRows(entries, f = {}, ctx = {}) {
  return liveEntries(entries || [])
    .filter((e) => passes(e, f, ctx))
    .sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
}

// What each dropdown offers, with how many artifacts each choice has under
// the other two filters. A choice with none is left out, unless it is the
// one picked (so it can be seen and changed).
//   { type: [{ id, label, count }],
//     desk: [{ key, name, count, helpers: [{ key, name, count }] }],
//     space: [{ id, name, count }] }
export function filterChoices(entries, f = {}, ctx = {}) {
  const live = liveEntries(entries || []);
  const byType = live.filter((e) => passes(e, f, ctx, "type"));
  const type = FILTERS.map((t) => ({ id: t.id, label: t.label, count: byType.filter((e) => t.kinds.includes(viewKind(e))).length }))
    .filter((t) => t.id === "all" || t.count || t.id === f.type);
  // The floor's name for a desk, else the name saved on its artifacts, else the name a thread kept, else "a closed desk".
  const threadName = (key) => (typeof ctx.threadName === "function" && ctx.threadName(key)) || null;
  const byDesk = live.filter((e) => passes(e, f, ctx, "desk"));
  const desks = new Map();
  for (const e of byDesk) {
    const key = deskKeyOf(e);
    if (!key) continue;
    const d = desks.get(key) || { key, name: null, count: 0, helpers: new Map() };
    d.count += 1;
    const by = authorKeyOf(e);
    if (by === key) d.name = d.name || e.name || null;
    else {
      const h = d.helpers.get(by) || { key: by, name: e.name || threadName(by) || CLOSED_HELPER, count: 0 };
      h.count += 1;
      d.helpers.set(by, h);
    }
    desks.set(key, d);
  }
  const deskName = (key, fallback) => (typeof ctx.deskName === "function" && ctx.deskName(key)) || fallback || threadName(key) || CLOSED_DESK;
  const byName = (a, b) => a.name.localeCompare(b.name) || (a.key < b.key ? -1 : 1);
  const named0 = [...desks.values()].map((d) => ({ key: d.key, name: deskName(d.key, d.name), count: d.count, helpers: [...d.helpers.values()].sort(byName) }));
  // Desks nobody can name cannot be told apart, so they are one row, last: "closed desks", or "a closed desk" for one.
  const closed = named0.filter((d) => d.name === CLOSED_DESK);
  const desk = named0.filter((d) => d.name !== CLOSED_DESK).sort(byName);
  if (closed.length === 1) desk.push(closed[0]);
  else if (closed.length > 1) desk.push({ key: closed.map((d) => d.key).join("\n"), name: CLOSED_DESKS, count: closed.reduce((n, d) => n + d.count, 0), helpers: closed.flatMap((d) => d.helpers).sort(byName) });
  // A pick with nothing under the other two stays listed with 0, named as its
  // artifacts name it (a helper under its desk's name), not by its address.
  const savedName = (key, keyOf) => (live.find((e) => keyOf(e) === key && e.name) || {}).name || null;
  for (const [k, want] of [["desk", f.desk], ["author", f.author]]) {
    if (!want || desk.some((d) => (k === "desk" ? d.key === want : d.helpers.some((h) => h.key === want)))) continue;
    if (k === "desk") { desk.push({ key: want, name: deskName(want, savedName(want, authorKeyOf)), count: 0, helpers: [] }); continue; }
    const own = live.find((e) => authorKeyOf(e) === want);
    const home = own ? deskKeyOf(own) : want;
    desk.push({ key: null, name: deskName(home, savedName(home, authorKeyOf)), count: 0, helpers: [{ key: want, name: savedName(want, authorKeyOf) || threadName(want) || CLOSED_HELPER, count: 0 }] });
  }
  const bySpace = live.filter((e) => passes(e, f, ctx, "space"));
  const spaces = new Map();
  for (const e of bySpace) {
    const id = spaceIdOf(e, ctx);
    spaces.set(id, (spaces.get(id) || 0) + 1);
  }
  if (f.space && !spaces.has(f.space)) spaces.set(f.space, 0);
  // A space on another machine is "machine/id"; it is named as the floor names it, and where two
  // spaces share a name the remote one says which machine it is on.
  const machineOfSpace = (id) => (id !== NO_SPACE && String(id).includes("/") ? String(id).slice(0, String(id).indexOf("/")) : null);
  const spaceName = (id) => (id === NO_SPACE ? "No space" : (typeof ctx.spaceName === "function" && ctx.spaceName(id)) || CLOSED_SPACE);
  const named = [...spaces].map(([id, count]) => ({ id, name: spaceName(id), count }));
  const seenNames = new Map();
  for (const x of named) seenNames.set(x.name, (seenNames.get(x.name) || 0) + 1);
  const space = named.map((x) => (seenNames.get(x.name) > 1 && machineOfSpace(x.id) ? { ...x, name: `${x.name} · ${machineOfSpace(x.id)}` } : x)).sort((a, b) => (a.id === NO_SPACE) - (b.id === NO_SPACE) || a.name.startsWith(CLOSED_SPACE) - b.name.startsWith(CLOSED_SPACE) || a.name.localeCompare(b.name));
  return { type, desk, space };
}

// What a filter's button says: "Type: Docs", "Desk: Ada", "Space: harbor", or "… All".
export function filterLabel(which, f, choices) {
  if (which === "type") return `Type: ${(choices.type.find((t) => t.id === f.type) || { label: "All" }).label}`;
  if (which === "desk") {
    if (f.author) {
      for (const d of choices.desk) { const h = d.helpers.find((x) => x.key === f.author); if (h) return `Desk: ${d.name} › ${h.name}`; }
      return `Desk: ${CLOSED_HELPER}`;
    }
    return `Desk: ${f.desk ? (choices.desk.find((d) => d.key === f.desk) || { name: CLOSED_DESK }).name : "All"}`;
  }
  return `Space: ${f.space ? (choices.space.find((x) => x.id === f.space) || { name: CLOSED_SPACE }).name : "All"}`;
}

// What a filter's key shows: "Type: All" while it is not set, else only the
// picked value (a helper without its desk), cut to KEY_CHARS, so the three keys
// and the clear key stay on one row at the docked width in every look. The
// tooltip has the whole of it.
export const KEY_CHARS = 10;
export function filterKey(which, f, choices) {
  const full = filterLabel(which, f, choices);
  const set = which === "type" ? f.type !== "all" : which === "desk" ? !!(f.desk || f.author) : !!f.space;
  if (!set) return { label: full, tip: `Show artifacts by ${which}` };
  const value = full.slice(full.indexOf(": ") + 2);
  return { label: truncate(value.includes(" › ") ? value.slice(value.lastIndexOf(" › ") + 3) : value, KEY_CHARS), tip: full };
}

// `pages` pages of PAGE rows, and how many are still hidden.
export function pageRows(rows, pages = 1) {
  const shown = rows.slice(0, PAGE * Math.max(1, pages));
  return { shown, hidden: rows.length - shown.length };
}

// Who made the listed artifacts: [{ by, name }], by name.
export function authorsOf(entries) {
  const seen = new Map();
  for (const e of liveEntries(entries || [])) if (!seen.has(e.by)) seen.set(e.by, e.name || e.by);
  return [...seen].map(([by, name]) => ({ by, name })).sort((a, b) => a.name.localeCompare(b.name) || (a.by < b.by ? -1 : 1));
}

// The machines the entries are on: "" for this computer, then the others.
export function machinesOf(entries) {
  return [...new Set(liveEntries(entries || []).map((e) => e.machine || ""))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
}

// ---- Words -----------------------------------------------------------------

export function ageWord(at, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export const authorWord = (e) => e.name || e.by || "someone";

// The icon that stands for each kind (assets/icons).
export const KIND_ICON = {
  markdown: "mods/office/assets/icons/kind-markdown.svg",
  text: "mods/office/assets/icons/kind-text.svg",
  code: "mods/office/assets/icons/kind-code.svg",
  diff: "mods/office/assets/icons/kind-diff.svg",
  image: "mods/office/assets/icons/kind-image.svg",
  link: "mods/office/assets/icons/kind-link.svg",
  file: "mods/office/assets/icons/kind-binary.svg",
  page: "mods/office/assets/icons/kind-page.svg",
};
export const FALLBACK_ICON = "mods/office/assets/icons/kind-file.svg";
export const iconOf = (kind) => KIND_ICON[kind] || FALLBACK_ICON;

// The kind as a word for a chip or a title.
export const KIND_WORD = { markdown: "markdown", text: "text", code: "code", diff: "diff", image: "image", link: "link", file: "other", page: "page" };

// A web page (an HTML file) is shown as its own kind, "page": stored as
// whatever its writer called it (code, text or file), so an index entry
// written by any office-say still reads everywhere, and pages saved before
// this one are pages too. A version is one when its file is .html or .htm, its
// mime is text/html, or it is code in HTML; an index entry when its newest
// file (name_v) or its title ends in .html or .htm.
const HTML_NAME = /\.html?$/i;
export function isPage(art, ver = null) {
  if (!art || !["code", "text", "file"].includes(art.kind)) return false;
  if (ver && (HTML_NAME.test(String(ver.name || "")) || /^text\/html\b/i.test(String(ver.mime || "")) || String(ver.lang || "").toLowerCase() === "html")) return true;
  return HTML_NAME.test(String(art.name_v || "")) || HTML_NAME.test(String(art.title || ""));
}
export const viewKind = (art, ver = null) => (isPage(art, ver) ? "page" : art?.kind);

// Where the browser opens a page from: its own file when that ends in .html
// or .htm (the system then picks the browser), else a copy under the app's
// data/office-view/ with that ending. { path, copy } (copy: the relative path to make, or null).
export function pageFile(path, id, n, appHome) {
  if (!path) return null;
  if (HTML_NAME.test(path)) return { path, copy: null };
  const rel = `data/office-view/${id}-v${n}.html`;
  return { path: `${String(appHome || "").replace(/\/$/, "")}/${rel}`, copy: rel };
}

// A chip for a message's reference `{ id, v }`, from the index entry or null:
// { title, kind, meta, line, state }. `state` is "gone" for a removed or expired
// artifact, "missing" for one this office does not know (another machine's not
// yet read, or never existed), else "ok".
export function chipOf(ref, entry) {
  if (!entry) return { title: ref.id, kind: "file", meta: `v${ref.v}`, line: "not found here", state: "missing" };
  if (entry.gone) return { title: entry.title, kind: entry.kind, meta: `${entry.kind} · v${ref.v}`, line: entry.gone === "expired" ? "expired" : "deleted", state: "gone" };
  const meta = [KIND_WORD[viewKind(entry)] || entry.kind, entry.kind === "link" ? null : `v${ref.v}`, authorWord(entry), entry.kind === "link" ? null : fmtBytes(entry.size)].filter(Boolean).join(" · ");
  const line = entry.kind === "link" ? hostOf(entry.url || "") : entry.machine ? `opens from ${entry.machine}` : "";
  return { title: entry.title, kind: viewKind(entry), meta, line, state: "ok" };
}

// ---- Changes between two versions ------------------------------------------

// The lines of `b` against `a`: [{ t: "same" | "add" | "del", s }], by the
// longest common run of lines. Texts over `max` lines each are shown as a
// whole replacement, not worked out.
export function lineDiff(a, b, max = 1500) {
  const x = String(a ?? "").split("\n");
  const y = String(b ?? "").split("\n");
  if (x.length > max || y.length > max) return [...x.map((s) => ({ t: "del", s })), ...y.map((s) => ({ t: "add", s }))];
  const w = y.length + 1;
  const len = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i -= 1) {
    for (let j = y.length - 1; j >= 0; j -= 1) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ t: "same", s: x[i] });
      i += 1;
      j += 1;
    } else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) {
      out.push({ t: "del", s: x[i] });
      i += 1;
    } else {
      out.push({ t: "add", s: y[j] });
      j += 1;
    }
  }
  for (; i < x.length; i += 1) out.push({ t: "del", s: x[i] });
  for (; j < y.length; j += 1) out.push({ t: "add", s: y[j] });
  return out;
}

// A diff with long unchanged stretches folded: `context` lines around each
// change, and { t: "skip", n } for the rest. No change at all is [].
export function foldChanges(ops, context = 2) {
  if (!ops.some((o) => o.t !== "same")) return [];
  const keep = new Array(ops.length).fill(false);
  ops.forEach((o, i) => {
    if (o.t === "same") return;
    for (let k = Math.max(0, i - context); k <= Math.min(ops.length - 1, i + context); k += 1) keep[k] = true;
  });
  const out = [];
  let skipped = 0;
  ops.forEach((o, i) => {
    if (keep[i]) {
      if (skipped) out.push({ t: "skip", n: skipped });
      skipped = 0;
      out.push(o);
    } else skipped += 1;
  });
  if (skipped) out.push({ t: "skip", n: skipped });
  return out;
}

// ---- A patch ---------------------------------------------------------------

// A patch as rows to draw: { t: "file" | "hunk" | "add" | "del" | "ctx" | "meta", s }.
export function patchRows(text) {
  const rows = [];
  let inHunk = false;
  // The newline that ends the text is not an empty context line.
  for (const line of String(text ?? "").replace(/\n$/, "").split("\n")) {
    if (line.startsWith("diff --git ")) {
      inHunk = false;
      rows.push({ t: "file", s: line.replace(/^diff --git a\/(.*) b\/.*$/, "$1") });
    } else if (line.startsWith("@@")) {
      inHunk = true;
      rows.push({ t: "hunk", s: line });
    } else if (!inHunk) {
      if (line) rows.push({ t: "meta", s: line });
    } else if (line.startsWith("+")) rows.push({ t: "add", s: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ t: "del", s: line.slice(1) });
    else rows.push({ t: "ctx", s: line.startsWith(" ") ? line.slice(1) : line });
  }
  return rows;
}

// The files a patch touches with their line counts: [{ name, add, del }].
export function patchFiles(text) {
  const files = [];
  let cur = null;
  let inHunk = false;
  for (const line of String(text ?? "").split("\n")) {
    if (line.startsWith("diff --git ")) {
      cur = { name: line.replace(/^diff --git a\/(.*) b\/.*$/, "$1"), add: 0, del: 0 };
      files.push(cur);
      inHunk = false;
    } else if (line.startsWith("+++ ") && !cur) {
      cur = { name: line.slice(4).replace(/^b\//, ""), add: 0, del: 0 };
      files.push(cur);
    } else if (line.startsWith("@@")) inHunk = true;
    else if (inHunk && cur && line.startsWith("+")) cur.add += 1;
    else if (inHunk && cur && line.startsWith("-")) cur.del += 1;
  }
  return files;
}

// ---- Long text in windows --------------------------------------------------

// `pages` windows of LINES_PAGE lines of a text: { lines, total, more }.
export function codeWindow(text, pages = 1) {
  const all = String(text ?? "").replace(/\n$/, "").split("\n");
  const n = LINES_PAGE * Math.max(1, pages);
  return { lines: all.slice(0, n), total: all.length, more: Math.max(0, all.length - n) };
}

// ---- Where things are, and what to run --------------------------------------

// The stored file of a version: the absolute path the writer recorded, else
// `file` under the app home's data folder.
export function storedPath(version, appHome) {
  if (version?.abs) return version.abs;
  if (!version?.file || !appHome) return null;
  return `${String(appHome).replace(/\/$/, "")}/data/office-artifacts/${version.file}`;
}

// [program, args] that put a file (or text) on the clipboard, per platform.
export function copyFileCommand(path, platform) {
  if (platform === "linux") return ["sh", ["-c", 'xclip -selection clipboard < "$1" || wl-copy < "$1"', "copy", path]];
  if (platform === "windows") return ["sh", ["-c", 'clip < "$1"', "copy", path]];
  return ["sh", ["-c", 'pbcopy < "$1"', "copy", path]];
}
export function copyTextCommand(text, platform) {
  if (platform === "linux") return ["sh", ["-c", 'printf %s "$1" | { xclip -selection clipboard || wl-copy; }', "copy", text]];
  if (platform === "windows") return ["sh", ["-c", 'printf %s "$1" | clip', "copy", text]];
  return ["sh", ["-c", 'printf %s "$1" | pbcopy', "copy", text]];
}
// Open a stored file with the system, or show it in its folder.
export function openFileCommand(path, platform) {
  if (platform === "linux") return ["xdg-open", [path]];
  if (platform === "windows") return ["rundll32", ["url.dll,FileProtocolHandler", path]];
  return ["open", [path]];
}
export function revealCommand(path, platform) {
  if (platform === "linux") return ["xdg-open", [path.replace(/\/[^/]*$/, "") || "/"]];
  if (platform === "windows") return ["explorer", [`/select,${path}`]];
  return ["open", ["-R", path]];
}

// A name that is not taken in the folder: name, then "name (2).ext", "(3)", ...
export function downloadName(name, taken) {
  const have = new Set(taken || []);
  if (!have.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 2; n < 1000; n += 1) if (!have.has(`${base} (${n})`.concat(ext))) return `${base} (${n})${ext}`;
  return `${base} (${Date.now()})${ext}`;
}

// ---- Markdown with tables ------------------------------------------------------

// The text view draws markdown in the app's own colours, which a table (its
// dark header and cell grid) keeps whatever the office theme is. So tables are
// taken out and drawn by the office in the theme's colours; the rest stays
// markdown. Returns [{ t: "md", text } | { t: "table", head: [cells], rows: [[cells]] }].
const cells = (line) => String(line).trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.replace(/\*\*|__|`/g, "").replace(/\\\|/g, "|").trim());
const isRule = (line) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && String(line).includes("-");
export function splitTables(text) {
  const lines = String(text ?? "").split("\n");
  const out = [];
  let buf = [];
  let fence = false;
  const flush = () => {
    const t = buf.join("\n");
    if (t.trim()) out.push({ t: "md", text: t });
    buf = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && line.includes("|") && i + 1 < lines.length && isRule(lines[i + 1]) && cells(line).length === cells(lines[i + 1]).length) {
      flush();
      const head = cells(line);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].includes("|") && lines[j].trim()) {
        const row = cells(lines[j]);
        while (row.length < head.length) row.push("");
        rows.push(row.slice(0, head.length));
        j += 1;
      }
      out.push({ t: "table", head, rows });
      i = j - 1;
      continue;
    }
    buf.push(line);
  }
  flush();
  return out;
}

// ---- Closing the view ---------------------------------------------------------

// What the close key does: the pop-out window closes; in the panel tab the
// right-hand panel is hidden, as the rail key toggles it off (Files and Changes
// keep working).
export const closeAction = (popped) => (popped ? "window" : "panel");
export const closeTip = (popped) => (popped ? "Close the window" : "Close the panel");

// ---- Being asked to open one ---------------------------------------------------

// A request to show an artifact (office.artifactsOpen: { id, v, machine, stamp })
// reaches every live Artifacts view (the tab and the window). A view opens it
// only when it is not already showing that artifact (and that version, when one
// was asked for) or when its last try failed; and a view that opens because it
// was asked never asks again, or two views would hand the request back and
// forth and both stay on Loading.
export function askedOpen(want, open) {
  if (!want || typeof want.id !== "string") return false;
  if (!open) return true;
  if (open.id !== want.id) return true;
  if (want.v && open.v !== want.v) return true;
  return open.state === "failed";
}

// ---- The badge --------------------------------------------------------------

// The count on the rail key: artifacts new or updated since the person last
// opened the view. With no record yet nothing is counted.
export const badgeCount = (entries, seen) => unseenCount(entries || [], seen);
export const seenNow = (now = Date.now()) => ({ at: now });
