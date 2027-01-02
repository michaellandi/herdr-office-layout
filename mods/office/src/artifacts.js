// Artifacts: documents, images, patches and links agents share with the office.
//
// An artifact is something an agent hands over on purpose (artifact_put). Its
// bytes are copied into an office-owned folder on the machine where the agent
// runs; only metadata lives in Herdr Core's shared documents: `office.artifacts`
// lists them (the core cannot list documents itself) and `office.artifact.<id>`
// holds one. This file is the pure rules: ids, kinds, limits, versions, who can
// see one, expiry, and the "new for the person" count. The reading and writing
// are in mcp/artifact-core.mjs. docs/plans/artifacts.md is the design.

export const INDEX_DOC = "office.artifacts";
export const SEEN_DOC = "office.artifacts.seen";
export const artifactDoc = (id) => `office.artifact.${id}`;

export const LIMITS = {
  version: 8 * 1024 * 1024, // bytes in one version
  versions: 20, // kept per artifact; the oldest is pruned
  total: 1024 * 1024 * 1024, // bytes in the store
  count: 2000, // artifacts in the store (tombstones do not count)
  inline: 256 * 1024, // text artifact_get returns whole
  title: 120,
  note: 400,
  url: 2000,
  members: 20,
  threads: 20,
  flags: 8,
  tombstoneMs: 30 * 24 * 3600 * 1000, // an expired artifact's tombstone is kept this long
  ttlMax: 365 * 24 * 3600, // seconds
};

export const KINDS = ["markdown", "text", "code", "diff", "image", "link", "file"];

const ID = /^ar-[a-z0-9]{4,12}$/;
export const validId = (id) => typeof id === "string" && ID.test(id);

// A new artifact id from the time and a little randomness, as thread ids are.
export function newId(now = Date.now(), rand = Math.random) {
  return `ar-${Math.floor(now / 1000).toString(36)}${Math.floor(rand() * 1296).toString(36).padStart(2, "0")}`;
}

const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, max);
export const cleanTitle = (s) => clean(s, LIMITS.title * 2).replace(/\s+/g, " ").trim().slice(0, LIMITS.title);
export const cleanNote = (s) => clean(s, LIMITS.note);
// A file name that is safe to create: no folders, no leading dots, no control characters.
export function safeName(name, fallback = "artifact") {
  const base = String(name ?? "").split(/[\\/]/).pop();
  const out = clean(base, 200).replace(/^\.+/, "").replace(/[<>:"|?*]/g, "_").trim();
  return out || fallback;
}

// ---- Sizes -----------------------------------------------------------------

export function fmtBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(v < 10 * 1024 ? 1 : 0)} KiB`;
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(v < 10 * 1024 * 1024 ? 1 : 0)} MiB`;
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GiB`;
}

// ---- Kinds -----------------------------------------------------------------

const IMAGES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const CODE = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", py: "python", rb: "ruby", go: "go", rs: "rust",
  java: "java", kt: "kotlin", swift: "swift", c: "c", h: "c", cc: "cpp", cpp: "cpp", hpp: "cpp", cs: "csharp", sh: "shell", bash: "shell", zsh: "shell",
  json: "json", yaml: "yaml", yml: "yaml", toml: "toml", sql: "sql", css: "css", html: "html", xml: "xml", lua: "lua", php: "php",
};
const TEXT = new Set(["txt", "log", "csv", "tsv", "ini", "cfg", "conf", "env", "out"]);
const MARKDOWN = new Set(["md", "markdown", "mdx"]);
const DIFFS = new Set(["patch", "diff"]);
export const extOf = (name) => {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(name || ""));
  return m ? m[1].toLowerCase() : "";
};

// The first bytes of an image file, so a file called .png that is not one is
// not drawn as one. Returns the mime type or null.
export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.slice(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

// Does the text begin like a patch?
export const looksLikeDiff = (text) => /^(diff --git |Index: |--- .+\n\+\+\+ )/.test(String(text || "").slice(0, 400));

// Is this buffer text? No NUL in the first 8 KiB and valid UTF-8 there.
export function isText(buf) {
  const head = buf.subarray(0, 8192);
  if (head.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(head.length === buf.length ? head : head.subarray(0, head.length - 3));
    return true;
  } catch {
    return false;
  }
}

// What an artifact is, from its name and first bytes, unless the agent named a
// kind. { kind, lang?, mime? } or { error } when the named kind cannot hold the bytes.
export function guessKind({ name = "", buf = null, text = null, kind = null, lang = null }) {
  const ext = extOf(name);
  const bytes = buf || (text !== null ? Buffer.from(String(text), "utf8") : Buffer.alloc(0));
  const asText = text !== null ? String(text) : isText(bytes) ? bytes.subarray(0, 400).toString("utf8") : "";
  if (kind !== null && kind !== undefined) {
    if (!KINDS.includes(kind) || kind === "link") return { error: `kind must be one of ${KINDS.filter((k) => k !== "link").join(", ")} (a link is made with url)` };
    if (kind === "image") {
      const mime = sniffImage(bytes);
      if (!mime) return { error: "kind image needs a PNG, JPEG, GIF or WebP file" };
      return { kind, mime };
    }
    if (["markdown", "text", "code", "diff"].includes(kind) && !isText(bytes)) return { error: `kind ${kind} needs text, and these bytes are not` };
    return { kind, ...(kind === "code" ? { lang: cleanTitle(lang || CODE[ext] || "") || undefined } : {}) };
  }
  const img = IMAGES[ext] ? sniffImage(bytes) : null;
  if (img) return { kind: "image", mime: img };
  if (DIFFS.has(ext) || (isText(bytes) && looksLikeDiff(asText))) return { kind: "diff" };
  if (!isText(bytes)) return { kind: "file" };
  if (MARKDOWN.has(ext)) return { kind: "markdown" };
  if (CODE[ext]) return { kind: "code", lang: lang ? cleanTitle(lang) : CODE[ext] };
  if (TEXT.has(ext) || !ext) return { kind: "text" };
  return { kind: "text" };
}

// Counts for a diff chip: { files, add, del } from the patch text.
export function diffStats(text) {
  let files = 0;
  let add = 0;
  let del = 0;
  let inHunk = false;
  let plusHeaders = 0;
  for (const line of String(text || "").split("\n")) {
    if (line.startsWith("diff --git ")) {
      files += 1;
      inHunk = false;
    } else if (line.startsWith("+++ ")) {
      plusHeaders += 1;
      inHunk = false;
    } else if (line.startsWith("@@")) {
      inHunk = true;
    } else if (inHunk && line.startsWith("+")) {
      add += 1;
    } else if (inHunk && line.startsWith("-")) {
      del += 1;
    }
  }
  return { files: files || plusHeaders, add, del };
}

// ---- Links -----------------------------------------------------------------

// A web address the office will keep: http or https only, no password in it.
// { href } or { error }.
export function normalizeUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return { error: "url is empty" };
  if (raw.length > LIMITS.url) return { error: `the url is ${raw.length} characters; the limit is ${LIMITS.url}` };
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { error: `"${clean(raw, 60)}" is not a web address` };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: `"${clean(raw, 60)}" is not a link the office will open: only http and https links are kept` };
  if (u.username || u.password) return { error: "links with a user name or password in them are not kept" };
  if (!u.hostname) return { error: "the url has no host" };
  return { href: u.href };
}

export const hostOf = (href) => {
  try {
    return new URL(href).hostname;
  } catch {
    return "";
  }
};

// ---- Time to live ----------------------------------------------------------

// `ttl` as given: seconds, or "30m", "12h", "7d", "90s"; 0, "0" or "none"
// clears it. { seconds } (0 clears) or { error }.
export function parseTtl(value) {
  if (value === null || value === 0 || value === "0" || String(value).toLowerCase() === "none") return { seconds: 0 };
  let s = NaN;
  if (typeof value === "number") s = value;
  else {
    const m = /^(\d+)\s*([smhd]?)$/i.exec(String(value).trim());
    if (m) s = Number(m[1]) * { "": 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2].toLowerCase()];
  }
  if (!Number.isFinite(s) || !Number.isInteger(s) || s < 1) return { error: `ttl "${clean(value, 20)}" is not a time: use seconds or a form like 30m, 12h, 7d, or none to clear it` };
  if (s > LIMITS.ttlMax) return { error: `ttl is ${s} seconds; the longest is ${LIMITS.ttlMax} (365 days)` };
  return { seconds: s };
}

export const isExpired = (entry, now = Date.now()) => Number.isFinite(entry?.exp) && entry.exp > 0 && entry.exp <= now;

// ---- One artifact ----------------------------------------------------------

// The version records an artifact keeps; the file bytes are not in the document.
export function cleanVersion(v) {
  if (!v || typeof v !== "object" || !Number.isInteger(v.n) || v.n < 1) return null;
  const out = { n: v.n, at: Number(v.at) || 0, by: clean(v.by, 64), name: safeName(v.name), size: Math.max(0, Number(v.size) || 0) };
  if (typeof v.sha === "string" && /^[a-f0-9]{64}$/.test(v.sha)) out.sha = v.sha;
  if (v.pruned === true) out.pruned = true;
  else if (typeof v.file === "string") out.file = clean(v.file, 300);
  // Where the writer stored the file (an absolute path on its machine), so a view on that machine opens it without guessing the store.
  if (!v.pruned && typeof v.abs === "string" && v.abs.startsWith("/")) out.abs = clean(v.abs, 500);
  const note = cleanNote(v.note);
  if (note) out.note = note;
  if (typeof v.lang === "string" && v.lang) out.lang = cleanTitle(v.lang);
  if (typeof v.mime === "string" && v.mime) out.mime = clean(v.mime, 60);
  if (v.stats && typeof v.stats === "object") out.stats = { files: Number(v.stats.files) || 0, add: Number(v.stats.add) || 0, del: Number(v.stats.del) || 0 };
  return out;
}

const cleanList = (list, max, len = 64) => [...new Set((Array.isArray(list) ? list : []).map((x) => clean(x, len)).filter(Boolean))].slice(0, max);

// An artifact document, read leniently: anything malformed is dropped.
export function readArtifact(value) {
  if (!value || typeof value !== "object" || !validId(value.id) || !KINDS.includes(value.kind)) return null;
  const versions = (Array.isArray(value.versions) ? value.versions : []).map(cleanVersion).filter(Boolean);
  const a = {
    id: value.id,
    kind: value.kind,
    title: cleanTitle(value.title) || value.id,
    author: clean(value.author, 64),
    ...(value.authorName ? { authorName: clean(value.authorName, 64) } : {}),
    root: value.root ? clean(value.root, 64) : null,
    // The space its desk was in when it was made (a Herdr space id), for the list's Space filter.
    ...(typeof value.space === "string" && value.space ? { space: clean(value.space, 80) } : {}),
    // The folder this artifact's files were stored in when it was made (an absolute path on its machine). Later versions go beside the first; a change of the store folder never moves it.
    ...(typeof value.dir === "string" && value.dir.startsWith("/") ? { dir: clean(value.dir, 500) } : {}),
    created: Number(value.created) || 0,
    updated: Number(value.updated) || 0,
    versions,
    members: cleanList(value.members, LIMITS.members),
    threads: cleanList(value.threads, LIMITS.threads),
    flags: cleanList(value.flags, LIMITS.flags, 120),
  };
  if (Number.isFinite(value.exp) && value.exp > 0) a.exp = value.exp;
  if (value.kind === "link") {
    const n = normalizeUrl(value.url);
    if (n.href) a.url = n.href;
    a.shared = (Array.isArray(value.shared) ? value.shared : []).slice(-50).map((s) => ({ by: clean(s?.by, 64), at: Number(s?.at) || 0, ...(s?.thread && validThreadId(s.thread) ? { thread: s.thread } : {}) })).filter((s) => s.by);
  }
  if (value.gone === "expired" || value.gone === "deleted") {
    a.gone = value.gone;
    a.goneAt = Number(value.goneAt) || 0;
  }
  return a;
}

const validThreadId = (id) => typeof id === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(id);

export const latest = (art) => [...(art.versions || [])].reverse().find((v) => !v.pruned) || null;
export const versionOf = (art, n) => (art.versions || []).find((v) => v.n === n) || null;
export const sizeOf = (art) => (art.versions || []).reduce((sum, v) => sum + (v.pruned ? 0 : v.size), 0);

// The summary the index keeps for listing and for the visibility test.
export function indexEntry(art) {
  const v = latest(art);
  return {
    id: art.id, title: art.title, kind: art.kind, by: art.author, ...(art.authorName ? { name: art.authorName } : {}),
    root: art.root, ...(art.space ? { space: art.space } : {}), v: v ? v.n : 0, size: sizeOf(art), created: art.created, updated: art.updated,
    members: art.members, threads: art.threads,
    // The newest version's file name, so a list can tell a web page (artifactui.js isPage) without reading the artifact.
    ...(v && v.name ? { name_v: v.name } : {}),
    ...(art.exp ? { exp: art.exp } : {}),
    ...(art.url ? { url: art.url } : {}),
    ...(art.gone ? { gone: art.gone, goneAt: art.goneAt } : {}),
  };
}

export function readIndex(value) {
  const list = value && Array.isArray(value.entries) ? value.entries : [];
  const seen = new Set();
  const out = [];
  for (const e of list) {
    if (!e || !validId(e.id) || seen.has(e.id) || !KINDS.includes(e.kind)) continue;
    seen.add(e.id);
    out.push({
      id: e.id, title: cleanTitle(e.title) || e.id, kind: e.kind, by: clean(e.by, 64), ...(e.name ? { name: clean(e.name, 64) } : {}),
      root: e.root ? clean(e.root, 64) : null, ...(typeof e.space === "string" && e.space ? { space: clean(e.space, 80) } : {}), v: Number(e.v) || 0, size: Math.max(0, Number(e.size) || 0),
      created: Number(e.created) || 0, updated: Number(e.updated) || 0,
      members: cleanList(e.members, LIMITS.members), threads: cleanList(e.threads, LIMITS.threads),
      ...(Number.isFinite(e.exp) && e.exp > 0 ? { exp: e.exp } : {}),
      ...(typeof e.url === "string" ? { url: e.url } : {}),
      ...(typeof e.name_v === "string" && e.name_v ? { name_v: clean(e.name_v, 200) } : {}),
      ...(e.gone === "expired" || e.gone === "deleted" ? { gone: e.gone, goneAt: Number(e.goneAt) || 0 } : {}),
    });
  }
  return out;
}

export const liveEntries = (entries) => entries.filter((e) => !e.gone);
export const storeBytes = (entries) => liveEntries(entries).reduce((sum, e) => sum + e.size, 0);

// A new version added to an artifact (the artifact given is not changed):
// the oldest version beyond LIMITS.versions is pruned (its file is returned in
// `drop` so the caller removes it) and kept in the list as { n, pruned }.
export function addVersion(art, version) {
  const versions = [...art.versions, version];
  const drop = [];
  let live = versions.filter((v) => !v.pruned);
  while (live.length > LIMITS.versions) {
    const oldest = live[0];
    const i = versions.indexOf(oldest);
    if (oldest.file) drop.push(oldest.file);
    versions[i] = { n: oldest.n, at: oldest.at, by: oldest.by, name: oldest.name, size: 0, pruned: true };
    live = versions.filter((v) => !v.pruned);
  }
  return { art: { ...art, versions, updated: Math.max(art.updated, version.at) }, drop };
}

// ---- Who can see one -------------------------------------------------------

// Can `viewer` ({ address, root? }, or "you") see the artifact (an index entry
// or a document with by/author, root, members and threads)? `inThread(threadId,
// address)` says whether the address is a member of a thread. Returns the
// reason ("you", "author", "family", "member", "thread") or null. The roots
// are made to name the desk on its own machine (qualifyParent) by the caller.
export function visibleVia(art, viewer, inThread = () => false) {
  if (viewer === "you" || viewer?.address === "you") return "you";
  if (!viewer || !viewer.address) return null;
  const author = art.by ?? art.author;
  if (author && viewer.address === author) return "author";
  if (viewer.root && art.root && viewer.root === art.root) return "family";
  if ((art.members || []).includes(viewer.address)) return "member";
  for (const t of art.threads || []) if (inThread(t, viewer.address)) return "thread";
  return null;
}

// May `viewer` change who an artifact is shared with? The author and the
// author's family.
export const maySharer = (art, viewer) => {
  const via = visibleVia(art, viewer, () => false);
  return via === "you" || via === "author" || via === "family";
};

// ---- New for the person ----------------------------------------------------

// How many artifacts are new or updated since the person last opened the
// Artifacts view (`seen.at`, a time in ms). A new artifact, a new version and a
// new "shared by" line set `updated`; a title edit, a share and a ttl change do not.
export function unseenCount(entries, seen) {
  const at = Number.isFinite(seen?.at) ? seen.at : null;
  if (at === null) return 0;
  return liveEntries(entries).filter((e) => e.updated > at).length;
}

// ---- What a refused put says in the thread ---------------------------------

export const REFUSED = ["too_large", "bad_url", "outside_cwd", "store_full", "too_many", "unreadable", "bad_store"];

export function refusalNote(what, code, message) {
  const w = clean(what || "something", 80).replace(/@/g, "(at)");
  const why = clean(message, 200).replace(/@/g, "(at)").replace(/\s+/g, " ").trim();
  return `Tried to share ${w}. Refused (${code}): ${why}`.slice(0, 400);
}
