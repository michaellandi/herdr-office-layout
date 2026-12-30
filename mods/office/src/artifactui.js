// What the Artifacts view and the chips under thread messages show, as plain
// data: the filter pills, the list (filters, newest first, pages), a chip's
// words, the changes between two versions of a text, a patch as rows, a long
// text in windows, where a stored file is, and the commands that copy, open and
// save. Pure: the drawing is artifactview.js, the reading and writing
// main.js. docs/plans/artifacts.md is the design.

import { KINDS, fmtBytes, hostOf, liveEntries, unseenCount } from "./artifacts.js";

// The pills over the list. A pill is a group of kinds.
export const FILTERS = [
  { id: "all", label: "All", kinds: [...KINDS, "page"] },
  { id: "docs", label: "Docs", kinds: ["markdown", "text", "code", "page"] },
  { id: "images", label: "Images", kinds: ["image"] },
  { id: "diffs", label: "Diffs", kinds: ["diff"] },
  { id: "links", label: "Links", kinds: ["link"] },
  { id: "files", label: "Files", kinds: ["file"] },
];
// The shared document that holds where artifacts are stored: { default, spaces: { id: path } }, like the start folders (startpath.js).
export const ART_FOLDER_DOC = "office.artifactPaths";
export const PAGE = 20;
export const LINES_PAGE = 300;

export const filterOf = (id) => FILTERS.find((f) => f.id === id) || FILTERS[0];

// The entries the person sees under `f` ({ kind, author, thread, machine }, all
// optional), newest first. Tombstones are not listed.
export function listRows(entries, f = {}) {
  const kinds = filterOf(f.kind).kinds;
  return liveEntries(entries || [])
    .filter((e) => kinds.includes(viewKind(e)))
    .filter((e) => !f.author || e.by === f.author)
    .filter((e) => !f.thread || (e.threads || []).includes(f.thread))
    .filter((e) => f.machine === undefined || f.machine === null || (e.machine || "") === f.machine)
    .sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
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
export const KIND_WORD = { markdown: "markdown", text: "text", code: "code", diff: "diff", image: "image", link: "link", file: "file", page: "page" };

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
