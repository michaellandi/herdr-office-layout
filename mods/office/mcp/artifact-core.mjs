// artifact-core: artifacts for office-mcp.mjs (the artifact_ tools) and
// office-say.mjs (office-say artifact ...). The bytes of every version are
// copied into an office-owned folder on this machine; only metadata lives in the
// core's documents (the index office.artifacts, and office.artifact.<id>). The
// rules (kinds, limits, versions, who can see one) are src/artifacts.js; this
// file reads and writes. Like office-core.mjs it never prints and never exits;
// every refusal is an OfficeError with a code and the numbers, never a quiet cut.
// docs/plans/artifacts.md is the design.

import { existsSync, accessSync, constants as FS, mkdirSync, openSync, closeSync, fstatSync, readSync, writeFileSync, renameSync, rmSync, realpathSync, statSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve as resolvePath, sep } from "node:path";
import { createHash } from "node:crypto";
import * as A from "../src/artifacts.js";
import { SETTINGS_DOC, fromSettings } from "../src/settingsdoc.js";
import { qualifyParent, mentionAllowed } from "../src/threads.js";
import { OfficeError, TALK_OK, getDoc, updateDoc, setDoc, info, terminal, resolve as resolveName, loadThread, postMessage, deliver, useThread, onMachine, setOn, mentions as coreMentions } from "./office-core.mjs";

export { A };

const fail = (message, code = "bad_input", extra = {}) => new OfficeError(message, code, extra);

// ---- Where the bytes live --------------------------------------------------

// <Herdr home>/data/office-artifacts on a machine that has one (next to the
// office's own data/office-backups); else $XDG_DATA_HOME/herdr-office/artifacts or
// ~/.local/share/herdr-office/artifacts (the remote machines have no app home).
// OFFICE_ARTIFACTS_DIR overrides it.
//
// The bytes must live where the metadata does: the documents go to the core
// HC_SESSION names. So with a core other than the default and no HERDR_APP_HOME
// (a private core's terminals do not get one), the store is that core's own,
// $XDG_STATE_HOME/herdr-core/<session>/office-artifacts (~/.local/state/...),
// beside the core's state. It is never the person's real app home, and it goes
// when the core's state folder does. A session name that cannot be a folder
// name is an error, never a guess. HERDR_APP_HOME, when set, names the home the
// core belongs to and wins.
export function artifactsDir(env = process.env) {
  if (env.OFFICE_ARTIFACTS_DIR) return resolvePath(env.OFFICE_ARTIFACTS_DIR);
  const session = String(env.HC_SESSION || "").trim();
  if (!env.HERDR_APP_HOME && session && session !== "default") {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(session)) throw fail(`HC_SESSION "${session.slice(0, 40)}" cannot name a folder for this core's artifact store: use letters, numbers, - and _ (or set OFFICE_ARTIFACTS_DIR)`, "bad_input", { session: session.slice(0, 40) });
    return join(env.XDG_STATE_HOME || join(homedir(), ".local", "state"), "herdr-core", session, "office-artifacts");
  }
  const appHome = env.HERDR_APP_HOME || join(homedir(), ".config", "herdr-app");
  if (existsSync(appHome)) return join(appHome, "data", "office-artifacts");
  return join(env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "herdr-office", "artifacts");
}

const real = (p) => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};
const within = (child, parent) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

function mkdirPrivate(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(dir, 0o700);
  } catch {
    /* not ours to change */
  }
}

// Where a new artifact's files go, first match wins:
//   1. OFFICE_ARTIFACTS_DIR (an explicit folder, tests)
//   2. the private core's own store (a core other than the default, no HERDR_APP_HOME)
//   3. the folder set for the sender's space (Settings: the space's gear)
//   4. the default folder (Settings, this computer only)
//   5. the built-in folder (artifactsDir above)
// Only new artifacts use it: each artifact records its folder (`dir`) and its
// versions their file's absolute path (`abs`), so a change moves nothing and
// every earlier artifact stays readable. `settings` is office.settings read
// back (fromSettings); read from the core when not given.
export function storeFor(sender, env = process.env, settings = undefined) {
  if (env.OFFICE_ARTIFACTS_DIR) return { dir: resolvePath(env.OFFICE_ARTIFACTS_DIR), from: "env" };
  const session = String(env.HC_SESSION || "").trim();
  if (!env.HERDR_APP_HOME && session && session !== "default") return { dir: artifactsDir(env), from: "core" };
  let cfg = settings;
  if (cfg === undefined) {
    try {
      cfg = fromSettings(getDoc(SETTINGS_DOC).value);
    } catch {
      cfg = null;
    }
  }
  const paths = cfg && cfg.artifactPaths ? cfg.artifactPaths : {};
  const own = sender && sender.space && paths.spaces ? paths.spaces[sender.space] : null;
  if (typeof own === "string" && own.startsWith("/")) return { dir: resolvePath(own), from: "space" };
  // The default is a folder on the computer the office runs on, never on another machine.
  if (typeof paths.default === "string" && paths.default.startsWith("/") && !(cfg && cfg.machine)) return { dir: resolvePath(paths.default), from: "default" };
  return { dir: artifactsDir(env), from: "built-in" };
}

// A folder the office can write to, made if it is missing: or a refusal that
// names it, before anything is written.
function prepareStore(dir) {
  try {
    mkdirPrivate(dir);
    accessSync(dir, FS.W_OK | FS.X_OK);
  } catch (e) {
    throw fail(`the artifacts folder ${dir} cannot be written to (${String(e.code || e.message).slice(0, 60)}). Nothing was stored. Change it in Settings, Folders, Artifacts folder, or ask the person`, "bad_store", { dir });
  }
  return dir;
}

// A file is written under a temporary name and renamed into place before the
// document that names it is written, so a crash leaves at most an orphan file.
// `root` is the artifact's folder. Returns the path under it and the absolute one.
function storeFile(root, id, n, name, buf) {
  const dir = join(root, id, `v${n}`);
  try {
    mkdirPrivate(dir);
    const tmp = join(dir, `.${name}.tmp`);
    writeFileSync(tmp, buf, { mode: 0o600 });
    renameSync(tmp, join(dir, name));
  /* node:coverage disable */
  } catch (e) {
    // The folder was fine a moment ago (prepareStore) and the write failed anyway, a full disk say.
    throw fail(`the artifacts folder ${root} cannot be written to (${String(e.code || e.message).slice(0, 60)}). Nothing was stored`, "bad_store", { dir: root });
  }
  /* node:coverage enable */
  return { file: join(id, `v${n}`, name), abs: join(dir, name) };
}
// Where a stored version is: the absolute path recorded with it, else its path
// under the artifact's folder (the built-in one for the earliest artifacts).
const versionPath = (art, v) => v.abs || join(art.dir || artifactsDir(), v.file);
const rootOf = (art) => art.dir || artifactsDir();
const removeFile = (abs) => {
  try {
    rmSync(dirname(abs), { recursive: true, force: true });
  } catch {
    /* already gone */
  }
};
const removeDir = (root, id) => {
  try {
    rmSync(join(root, id), { recursive: true, force: true });
  } catch {
    /* already gone */
  }
};

// ---- Who is asking ---------------------------------------------------------

// { address, root, name, talk, parent, space } for a terminal; an unknown one is
// still somebody, with no family. "you" is the person.
export function whoIs(address) {
  if (address === "you") return { address: "you", root: null };
  const i = info(address, true);
  return i ? { address: i.address, root: i.root || null, name: i.name || "", talk: i.talk, parent: i.parent, space: i.space } : { address, root: null, name: "", talk: "family" };
}

function inThreadFn() {
  const cache = new Map();
  return (threadId, address) => {
    if (!cache.has(threadId)) {
      let members = [];
      try {
        members = loadThread(threadId)?.members || [];
      } catch {
        members = [];
      }
      cache.set(threadId, members);
    }
    return cache.get(threadId).includes(address);
  };
}
const visibleTo = (entry, viewer, inThread) => (entry.gone ? null : A.visibleVia(entry, viewer, inThread));

// ---- Documents -------------------------------------------------------------

const readIndex = () => A.readIndex(getDoc(A.INDEX_DOC).value);
const writeIndex = (change) => updateDoc(A.INDEX_DOC, (v) => ({ entries: change(A.readIndex(v)) })).value.entries;
const readDoc = (id) => A.readArtifact(getDoc(A.artifactDoc(id)).value);

function unknown(id) {
  return fail(`no artifact ${id} that you can see`, "unknown_artifact", { id });
}

// The artifact, or an error that does not say whether it exists when the
// caller cannot see it.
function visibleDoc(id, viewer, inThread = inThreadFn()) {
  if (!A.validId(id)) throw fail(`"${id}" is not an artifact id (they look like ar-abc123)`, "unknown_artifact");
  const art = readDoc(id);
  if (!art) throw unknown(id);
  if (art.gone) {
    const via = A.visibleVia({ ...art, by: art.author }, viewer, inThread);
    if (!via) throw unknown(id);
    throw fail(`artifact ${id} (${art.title}) is gone: ${art.gone}`, "gone", { id, gone: art.gone, at: art.goneAt });
  }
  const via = A.visibleVia({ ...art, by: art.author }, viewer, inThread);
  if (!via) throw unknown(id);
  return { art, via };
}

// ---- Expiry ----------------------------------------------------------------

function tombstone(art, why, now) {
  return {
    ...art,
    gone: why,
    goneAt: now,
    exp: undefined,
    members: [],
    versions: art.versions.map((v) => ({ n: v.n, at: v.at, by: v.by, name: v.name, size: v.size, pruned: true })),
  };
}

// Remove every artifact on this machine whose time has passed (files, document,
// index entry; a small tombstone stays 30 days so a chip says "expired"), and
// drop tombstones older than that. Called first by every artifact_ tool and by
// office-say artifact sweep. Returns { expired: [ids], dropped: [ids] }.
export function sweep(now = Date.now()) {
  const entries = readIndex();
  const due = entries.filter((e) => !e.gone && A.isExpired(e, now));
  const old = entries.filter((e) => e.gone && now - e.goneAt >= A.LIMITS.tombstoneMs);
  if (!due.length && !old.length) return { expired: [], dropped: [] };
  for (const e of due) {
    const art = readDoc(e.id);
    removeDir(art ? rootOf(art) : artifactsDir(), e.id);
    if (art) setDoc(A.artifactDoc(e.id), tombstone(art, "expired", now), getDoc(A.artifactDoc(e.id)).version);
  }
  for (const e of old) {
    try {
      setDoc(A.artifactDoc(e.id), null, getDoc(A.artifactDoc(e.id)).version);
    } catch {
      /* it will be dropped next time */
    }
  }
  const dueIds = new Set(due.map((e) => e.id));
  const oldIds = new Set(old.map((e) => e.id));
  writeIndex((list) => list
    .filter((e) => !oldIds.has(e.id))
    .map((e) => (dueIds.has(e.id) ? { ...e, gone: "expired", goneAt: now, size: 0, exp: undefined, members: [] } : e)));
  return { expired: [...dueIds], dropped: [...oldIds] };
}
const quietSweep = () => {
  try {
    return sweep();
  } catch {
    return { expired: [], dropped: [] };
  }
};

// ---- Reading a file the agent names ----------------------------------------

const SECRET_DIRS = new Set([".ssh", ".aws", ".gnupg", ".kiro", ".claude", ".azure", ".kube", ".docker"]);
const SECRET_FILES = [/^\.env(\.|$)/i, /^id_(rsa|dsa|ecdsa|ed25519)/, /\.(pem|key|p12|pfx|keystore)$/i, /^credentials(\.|$)/i, /^\.(netrc|npmrc|pypirc)$/, /^\.git-credentials$/];

// The folders a path may be under: the terminal's own working folder (hc get)
// and the one this server started in.
function allowedRoots(me) {
  const out = [];
  const t = me && me !== "you" ? terminal(me) : null;
  for (const c of [t?.cwd, process.cwd()]) if (c) out.push(real(c));
  return [...new Set(out)];
}

// The real path of `abs`, or, for a path that does not exist, its nearest
// existing folder's real path with the rest put back: enough to say whether it
// lies under the working folder before saying whether it exists.
function realOrNearest(abs) {
  try {
    return { target: realpathSync(abs), exists: true };
  } catch {
    let dir = dirname(abs);
    let rest = basename(abs);
    while (dir !== dirname(dir)) {
      try {
        return { target: join(realpathSync(dir), rest), exists: false };
      } catch {
        rest = join(basename(dir), rest);
        dir = dirname(dir);
      }
    }
    return { target: abs, exists: false };
  }
}

function checkPath(raw, me) {
  const roots = allowedRoots(me);
  const base = roots[0] || process.cwd();
  const abs = resolvePath(base, String(raw));
  const { target, exists } = realOrNearest(abs);
  if (!roots.some((r) => within(target, r))) {
    throw fail(`${raw} is not under your working folder (${roots.join(" or ") || "unknown"}): the office only reads files you could read from where you work. Copy it there, or send its contents with text`, "outside_cwd", { path: String(raw), cwd: roots });
  }
  if (!exists) throw fail(`cannot read ${raw}: no such file`, "unreadable", { path: String(raw), reason: "no such file" });
  const stores = [artifactsDir(), storeFor(senderFor(me)).dir].map(real);
  if (stores.some((store) => within(target, store))) throw fail("that path is inside the office's own artifact store; read it with artifact_get", "outside_cwd", { path: String(raw) });
  const parts = target.split(sep).filter(Boolean);
  const file = basename(target);
  if (parts.some((p) => SECRET_DIRS.has(p)) || SECRET_FILES.some((re) => re.test(file))) {
    throw fail(`${file} looks like it holds credentials or keys, so the office will not store it`, "outside_cwd", { path: String(raw), reason: "looks like a secret store" });
  }
  const st = statSync(target);
  if (!st.isFile()) throw fail(`${raw} is not a regular file`, "unreadable", { path: String(raw), reason: "not a regular file" });
  return { target, size: st.size };
}

function readBytes(target, size) {
  if (size > A.LIMITS.version) {
    throw fail(`${basename(target)} is ${A.fmtBytes(size)}; the limit is ${A.fmtBytes(A.LIMITS.version)} per version. Nothing was stored: compress or split it`, "too_large", { limit: A.LIMITS.version, size });
  }
  const fd = openSync(target, "r");
  try {
    const st = fstatSync(fd);
    if (st.size > A.LIMITS.version) throw fail(`${basename(target)} is ${A.fmtBytes(st.size)}; the limit is ${A.fmtBytes(A.LIMITS.version)} per version`, "too_large", { limit: A.LIMITS.version, size: st.size });
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < st.size) {
      const n = readSync(fd, buf, got, st.size - got, got);
      if (!n) break;
      got += n;
    }
    return buf.subarray(0, got);
  } finally {
    closeSync(fd);
  }
}

// ---- Put -------------------------------------------------------------------

// The bytes, name and kind of what an agent gave: a path, text, or neither
// (for a change that adds no version). { buf, name, kind, lang, mime, stats } or null.
function material(args, me, fallbackName = null) {
  const given = ["path", "text", "url"].filter((k) => args[k] !== undefined && args[k] !== null);
  if (given.length > 1) throw fail(`give one of path, text or url (got ${given.join(" and ")})`);
  if (!given.length) return null;
  let buf;
  let name;
  if (args.path !== undefined && args.path !== null) {
    if (typeof args.path !== "string" || !args.path.trim()) throw fail("path is empty");
    const p = checkPath(args.path, me);
    buf = readBytes(p.target, p.size);
    name = A.safeName(basename(p.target));
  } else if (args.text !== undefined && args.text !== null) {
    if (typeof args.text !== "string" || !args.text.length) throw fail("text is empty");
    buf = Buffer.from(args.text, "utf8");
    if (buf.length > A.LIMITS.version) throw fail(`the text is ${A.fmtBytes(buf.length)}; the limit is ${A.fmtBytes(A.LIMITS.version)} per version. Nothing was stored`, "too_large", { limit: A.LIMITS.version, size: buf.length });
    name = fallbackName;
  } else {
    return { url: args.url };
  }
  if (!buf.length) throw fail(`${name || "the text"} is empty`);
  const g = A.guessKind({ name: name || "", buf, kind: args.kind ?? null, lang: args.lang ?? null, text: args.text ?? null });
  if (g.error) throw fail(g.error, "bad_kind");
  if (!name) {
    const ext = { markdown: "md", text: "txt", code: "txt", diff: "patch", image: "png", file: "bin" }[g.kind] || "txt";
    name = `${A.safeName(A.cleanTitle(args.title || "artifact").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""), "artifact")}.${ext}`;
  }
  const stats = g.kind === "diff" ? A.diffStats(buf.toString("utf8")) : undefined;
  return { buf, name, kind: g.kind, lang: g.lang, mime: g.mime, stats };
}

function ttlOf(args) {
  if (args.ttl === undefined) return undefined;
  const t = A.parseTtl(args.ttl);
  if (t.error) throw fail(t.error, "bad_ttl");
  return t.seconds;
}

// Resolve names to addresses; one that is no live terminal is an error and
// nothing is changed.
function addressesOf(names) {
  const out = [];
  const missing = [];
  for (const raw of Array.isArray(names) ? names : []) {
    const i = typeof raw === "string" ? info(raw.replace(/^@/, ""), true) : null;
    if (!i) missing.push(String(raw));
    else out.push(i);
  }
  if (missing.length) throw fail(`no live terminal ${missing.join(", ")}. Nothing was changed`, "unknown_mention", { missing });
  return out;
}

// The flag for sharing with `target` outside the sender's Talk, or null. A Talk
// the office does not know reads as off, as in mentionAllowed (exported for
// its own test: no caller can reach that wording).
export const flagFor = (sender, target, name) => (mentionAllowed(sender.talk, sender, { ...target, root: target.root ? qualifyParent(target.address, target.root) : null })
  ? null
  : `${name}: outside office.talk=${TALK_OK.includes(sender.talk) ? sender.talk : "off"}`);

// The space the sender's desk is in (its herdr.space label), kept on a new
// artifact for the list's Space filter: { space } or nothing.
const spaceFor = (sender) => {
  const desk = sender.root && sender.root !== sender.address ? whoIs(sender.root) : sender;
  return desk && desk.space ? { space: String(desk.space) } : {};
};

const senderFor = (me) => {
  const w = whoIs(me);
  return { ...w, root: w.root ? qualifyParent(w.address, w.root) : null };
};

function checkCount(entries) {
  const live = A.liveEntries(entries);
  if (live.length + 1 > A.LIMITS.count) {
    throw fail(`the store holds ${live.length} artifacts, the most it keeps (${A.LIMITS.count}). Delete some with artifact_delete first`, "too_many", { limit: A.LIMITS.count, count: live.length });
  }
}

function checkBytes(entries, adding) {
  const used = A.storeBytes(entries);
  if (used + adding > A.LIMITS.total) {
    throw fail(`the store holds ${A.fmtBytes(used)} of ${A.fmtBytes(A.LIMITS.total)}; this is ${A.fmtBytes(adding)} more. Nothing was stored and nothing else was deleted: delete artifacts you no longer need with artifact_delete`, "store_full", { limit: A.LIMITS.total, used, size: adding });
  }
}

// What a successful put returns.
function putResult(art, via, extra = {}) {
  const v = A.latest(art);
  return {
    id: art.id, title: art.title, kind: art.kind, version: v ? v.n : 0, size: v ? v.size : 0,
    ...(art.url ? { url: art.url } : {}),
    ...(art.exp ? { expires_at: new Date(art.exp).toISOString() } : {}),
    author: art.author, members: art.members, threads: art.threads, ...(via ? { visible_via: via } : {}), ...extra,
  };
}

// Did someone add a version between reading the artifact and writing the new one?
export const versionRaced = (a, next) => (a.versions.length ? a.versions[a.versions.length - 1].n : 0) !== next.n - 1;

// artifact_put: a new artifact, a new version of your own (id), a link, or a
// change to title, note or ttl (id and no path, text or url).
export function put(me, args = {}) {
  quietSweep();
  const now = Date.now();
  const sender = senderFor(me);
  const ttl = ttlOf(args);
  const title = args.title === undefined ? undefined : A.cleanTitle(args.title);
  if (args.title !== undefined && !title) throw fail("title is empty");
  const note = args.note === undefined ? undefined : A.cleanNote(args.note);
  const inThread = inThreadFn();
  if (args.thread !== undefined && args.thread !== null) existingThread(args.thread);
  const shareWith = args.share === undefined ? [] : addressesOf(args.share);

  // ---- the same artifact again ----
  if (args.id !== undefined && args.id !== null) {
    const { art } = visibleDoc(args.id, sender, inThread);
    if (art.author !== sender.address) throw fail(`artifact ${art.id} is ${art.authorName || art.author}'s: only the author adds versions or changes it. Put a new artifact of your own`, "not_author", { id: art.id });
    const m = material(args, me, A.latest(art)?.name || null);
    if (m?.url !== undefined) throw fail("a link has no versions: put the new address as a link of its own", "bad_input");
    if (art.kind === "link" && m) throw fail("a link has no versions: put the new address as a link of its own", "bad_input");
    const cur = A.latest(art);
    if (args.base !== undefined && cur && args.base !== cur.n) throw fail(`you read version ${args.base}, but the artifact is at version ${cur.n} now: read it again`, "stale_base", { current: cur.n });
    if (!m && title === undefined && note === undefined && ttl === undefined && !shareWith.length && !args.thread) throw fail("nothing to change: give path, text, title, note, ttl, share or thread");
    let dropped = [];
    let nextVersion = null;
    if (m) {
      if (m.kind !== art.kind) throw fail(`artifact ${art.id} is ${art.kind}; a new version must be ${art.kind} too (this is ${m.kind}). Put a new artifact for a different kind`, "bad_kind", { kind: art.kind });
      checkBytes(readIndex(), m.buf.length);
      const n = (art.versions[art.versions.length - 1]?.n || 0) + 1;
      // Beside the artifact's earlier versions, wherever the store folder is set now.
      const root = prepareStore(rootOf(art));
      const stored = storeFile(root, art.id, n, m.name, m.buf);
      const file = stored.file;
      nextVersion = A.cleanVersion({ n, at: now, by: sender.address, name: m.name, file, abs: stored.abs, size: m.buf.length, sha: sha256(m.buf), note, lang: m.lang, mime: m.mime, stats: m.stats });
    }
    let result = null;
    try {
      const written = updateDoc(A.artifactDoc(art.id), (v) => {
        let a = A.readArtifact(v);
        if (!a || a.gone) throw unknown(art.id);
        if (nextVersion) {
          if (versionRaced(a, nextVersion)) throw fail("someone else changed this artifact while you were putting a version: read it again", "stale_base", { current: A.latest(a)?.n });
          const r = A.addVersion(a, nextVersion);
          a = r.art;
          dropped = r.drop;
        } else if (note !== undefined && A.latest(a)) {
          a = { ...a, versions: a.versions.map((x) => (x.n === A.latest(a).n ? { ...x, ...(note ? { note } : { note: undefined }) } : x)) };
        }
        if (title) a = { ...a, title };
        if (ttl !== undefined) a = { ...a, exp: ttl ? now + ttl * 1000 : undefined };
        for (const t of shareWith) if (!a.members.includes(t.address) && t.address !== a.author) a.members = [...a.members, t.address].slice(0, A.LIMITS.members);
        return a;
      }).value;
      result = A.readArtifact(written);
    } catch (e) {
      if (nextVersion) removeFile(nextVersion.abs || versionPath(art, nextVersion));
      throw e;
    }
    writeIndex((list) => list.map((e) => (e.id === result.id ? A.indexEntry(result) : e)));
    for (const f of dropped) removeFile((art.versions.find((x) => x.file === f) || {}).abs || join(rootOf(art), f));
    return finish(me, result, args, sender, inThread, { changed: nextVersion ? "new version" : "details" });
  }

  // ---- a new artifact ----
  if (!title) throw fail("title is required for a new artifact");
  const m = material(args, me);
  if (!m) throw fail("give one of path, text or url");

  if (m.url !== undefined) {
    const u = A.normalizeUrl(m.url);
    if (u.error) throw fail(u.error, "bad_url");
    // The same address again, where the caller can see the link: one more "shared" line.
    const entries = readIndex();
    const dup = entries.find((e) => !e.gone && e.kind === "link" && e.url === u.href && A.visibleVia(e, sender, inThread));
    if (dup) {
      const art = updateDoc(A.artifactDoc(dup.id), (v) => {
        const a = A.readArtifact(v);
        if (!a || a.gone) throw unknown(dup.id);
        return { ...a, shared: [...(a.shared || []), { by: sender.address, at: now, ...(args.thread ? { thread: args.thread } : {}) }].slice(-50), updated: now, ...(ttl !== undefined ? { exp: ttl ? now + ttl * 1000 : undefined } : {}) };
      }).value;
      const result = A.readArtifact(art);
      writeIndex((list) => list.map((e) => (e.id === result.id ? A.indexEntry(result) : e)));
      return finish(me, result, args, sender, inThread, { existing: true });
    }
    checkCount(entries);
    const id = freshId(entries);
    const art = {
      id, kind: "link", title, author: sender.address, authorName: sender.name || undefined, root: sender.root, ...spaceFor(sender), created: now, updated: now, url: u.href,
      versions: [{ n: 1, at: now, by: sender.address, name: A.hostOf(u.href) || "link", size: 0, ...(note ? { note } : {}) }],
      members: shareWith.map((t) => t.address).filter((a) => a !== sender.address), threads: [], flags: [], shared: [{ by: sender.address, at: now, ...(args.thread ? { thread: args.thread } : {}) }],
      ...(ttl ? { exp: now + ttl * 1000 } : {}),
    };
    return create(me, art, sender, inThread, args, shareWith);
  }

  const entries = readIndex();
  checkCount(entries);
  checkBytes(entries, m.buf.length);
  const id = freshId(entries);
  const store = storeFor(sender);
  const root = prepareStore(store.dir);
  const stored = storeFile(root, id, 1, m.name, m.buf);
  const file = stored.file;
  const art = {
    id, kind: m.kind, title, author: sender.address, authorName: sender.name || undefined, root: sender.root, ...spaceFor(sender), created: now, updated: now, dir: root,
    versions: [A.cleanVersion({ n: 1, at: now, by: sender.address, name: m.name, file, abs: stored.abs, size: m.buf.length, sha: sha256(m.buf), note, lang: m.lang, mime: m.mime, stats: m.stats })],
    members: shareWith.map((t) => t.address).filter((a) => a !== sender.address), threads: [], flags: [],
    ...(ttl ? { exp: now + ttl * 1000 } : {}),
  };
  try {
    return create(me, art, sender, inThread, args, shareWith);
  } catch (e) {
    removeDir(root, id);
    throw e;
  }
}

function freshId(entries) {
  const used = new Set(entries.map((e) => e.id));
  for (let i = 0; i < 20; i += 1) {
    const id = A.newId(Date.now() + i * 1000);
    if (!used.has(id)) return id;
  }
  throw fail("could not make a new artifact id, try again", "error");
}

// Write a new artifact's document and index entry, flag shares outside Talk.
function create(me, art, sender, inThread, args, shareWith) {
  const flags = [];
  for (const t of shareWith) {
    const f = flagFor(sender, t, t.name || t.address);
    if (f) flags.push(f);
  }
  const doc = { ...art, flags: flags.slice(0, A.LIMITS.flags) };
  let wrote = false;
  try {
    setDoc(A.artifactDoc(doc.id), doc, 0);
    wrote = true;
    writeIndex((list) => {
      checkCount(list);
      checkBytes(list, A.sizeOf(doc));
      return [...list, A.indexEntry(doc)];
    });
  } catch (e) {
    if (wrote) {
      try {
        setDoc(A.artifactDoc(doc.id), null, getDoc(A.artifactDoc(doc.id)).version);
      } catch {
        /* the document is unreferenced; the sweep of the index never lists it */
      }
    }
    throw e;
  }
  return finish(me, A.readArtifact(doc), args, sender, inThread, {});
}

// After a put: attach to the thread named, and say what was flagged.
function finish(me, art, args, sender, inThread, extra) {
  let attached = null;
  if (args.thread !== undefined && args.thread !== null) attached = attach(me, { id: art.id, thread: args.thread, ...(args.attach_text ? { text: args.attach_text } : {}) });
  const fresh = readDoc(art.id) || art;
  return { ...putResult(fresh, A.visibleVia({ ...fresh, by: fresh.author }, sender, inThread), extra), ...(fresh.flags.length ? { flags: fresh.flags, warning: "shared with someone outside your Talk permission (office.talk); the person sees the flag" } : {}), ...(attached ? { attached } : {}) };
}

// ---- Threads ---------------------------------------------------------------

function existingThread(id) {
  // A thread kept on another machine cannot be reached from the artifacts here (see the plan).
  const m = useThread(id);
  try {
    if (m || onMachine()) throw fail(`thread ${id} is kept on ${m || onMachine()}, and this artifact is on this computer: a thread on another machine takes only that machine's artifacts for now`, "other_machine", { thread: id, machine: m || onMachine() });
    const t = loadThread(id);
    if (!t) throw fail(`no thread ${id}`, "unknown_thread");
    return t;
  } finally {
    setOn(null);
  }
}

// artifact_attach: a thread message that carries the artifact. Mentions in its
// text are resolved and Talk-checked as for thread_say (delivered, flagged).
export function attach(me, args = {}) {
  quietSweep();
  const sender = senderFor(me);
  const inThread = inThreadFn();
  const { art } = visibleDoc(args.id, sender, inThread);
  if (!args.thread) throw fail("no thread: pass thread (HERDR_THREAD is not set, and you have no report thread)", "unknown_thread");
  existingThread(args.thread);
  let n = A.latest(art)?.n || 1;
  if (args.version !== undefined) {
    const v = A.versionOf(art, args.version);
    if (!v) throw fail(`artifact ${art.id} has no version ${args.version}`, "unknown_artifact", { id: art.id });
    if (v.pruned) throw fail(`version ${args.version} of ${art.id} was removed (the office keeps the last ${A.LIMITS.versions})`, "gone", { id: art.id, version: args.version });
    n = v.n;
  }
  const kind = args.kind || "note";
  const text = args.text ? String(args.text) : `Attached: ${art.title} (${art.kind}, v${n})`;
  const r = mentionsFor(text, me);
  if (art.threads.length >= A.LIMITS.threads && !art.threads.includes(args.thread)) throw fail(`artifact ${art.id} is attached to ${A.LIMITS.threads} threads already`, "too_many", { limit: A.LIMITS.threads });
  const posted = postMessage({ id: args.thread, kind, text, from: me, resolved: r, artifacts: [{ id: art.id, v: n }] });
  updateDoc(A.artifactDoc(art.id), (v) => {
    const a = A.readArtifact(v);
    if (!a || a.gone) throw unknown(art.id);
    return a.threads.includes(args.thread) ? a : { ...a, threads: [...a.threads, args.thread] };
  });
  writeIndex((list) => list.map((e) => (e.id === art.id && !e.threads.includes(args.thread) ? { ...e, threads: [...e.threads, args.thread] } : e)));
  const delivery = deliver(posted.thread, posted.msg, {}, posted.found);
  return { id: art.id, version: n, thread: args.thread, delivery, ...(posted.msg.flags?.length ? { flags: posted.msg.flags, warning: "delivered, but flagged: outside your Talk permission (office.talk); the person sees the flag" } : { flags: [] }) };
}

// Mentions in an attach message, as thread_say resolves them: unknown names stop it.
function mentionsFor(text, from) {
  const r = coreMentions(text, from);
  if (r.missing.length) throw fail(`no live terminal ${r.missing.map((n) => `@${n}`).join(", ")}. Nothing was posted: fix the name, or put it in quotes or backticks if it is not a mention`, "unknown_mention", { missing: r.missing });
  return r;
}

// A refused put leaves a note in the thread, from the caller and with no
// mentions. Best effort: with no thread, or none that exists, only the tool
// error is returned. Returns the thread id, or null.
export function noteRefusal(me, threadId, what, code, message) {
  if (!threadId || !A.REFUSED.includes(code)) return null;
  try {
    existingThread(threadId);
    const text = A.refusalNote(what, code, message);
    const posted = postMessage({ id: threadId, kind: "note", text, from: me, resolved: { found: [], flags: [], missing: [] } });
    deliver(posted.thread, posted.msg, {}, []);
    return threadId;
  } catch {
    return null;
  }
}

// ---- List and get ----------------------------------------------------------

export function list(me, args = {}) {
  quietSweep();
  const viewer = senderFor(me);
  const inThread = inThreadFn();
  const limit = Math.max(1, Math.min(100, Number.isInteger(args.limit) ? args.limit : 20));
  if (args.kind !== undefined && !A.KINDS.includes(args.kind)) throw fail(`kind must be one of ${A.KINDS.join(", ")}`, "bad_kind");
  if (args.older_than !== undefined && !Number.isFinite(args.older_than)) throw fail("older_than is a time in milliseconds, the next value of a previous list");
  let seen = readIndex().filter((e) => !e.gone && visibleTo(e, viewer, inThread));
  if (args.mine) seen = seen.filter((e) => e.by === viewer.address);
  if (args.thread) seen = seen.filter((e) => e.threads.includes(args.thread));
  if (args.kind) seen = seen.filter((e) => e.kind === args.kind);
  seen.sort((a, b) => b.updated - a.updated || (a.id < b.id ? -1 : 1));
  if (args.older_than !== undefined) seen = seen.filter((e) => e.updated < args.older_than);
  const page = seen.slice(0, limit);
  const more = seen.length > page.length;
  return {
    artifacts: page.map((e) => ({
      id: e.id, title: e.title, kind: e.kind, version: e.v, size: e.size, author: e.by, ...(e.name ? { author_name: e.name } : {}), updated: new Date(e.updated).toISOString(),
      ...(e.url ? { url: e.url } : {}), ...(e.exp ? { expires_at: new Date(e.exp).toISOString() } : {}), threads: e.threads,
    })),
    count: page.length,
    more,
    ...(more ? { older_than: page[page.length - 1].updated } : {}),
  };
}

export function get(me, args = {}) {
  quietSweep();
  const viewer = senderFor(me);
  const { art, via } = visibleDoc(args.id, viewer);
  let v = A.latest(art);
  if (args.version !== undefined) {
    v = A.versionOf(art, args.version);
    if (!v) throw fail(`artifact ${art.id} has no version ${args.version}`, "unknown_artifact", { id: art.id });
    if (v.pruned) throw fail(`version ${args.version} of ${art.id} was removed (the office keeps the last ${A.LIMITS.versions})`, "gone", { id: art.id, version: args.version });
  }
  const out = {
    id: art.id, title: art.title, kind: art.kind, version: v?.n || 0, author: art.author, ...(art.authorName ? { author_name: art.authorName } : {}),
    created: new Date(art.created).toISOString(), updated: new Date(art.updated).toISOString(),
    versions: art.versions.map((x) => ({ n: x.n, at: new Date(x.at).toISOString(), by: x.by, name: x.name, size: x.size, ...(x.note ? { note: x.note } : {}), ...(x.pruned ? { removed: true } : {}) })),
    members: art.members, threads: art.threads, visible_via: via,
    ...(art.exp ? { expires_at: new Date(art.exp).toISOString() } : {}),
    ...(art.flags.length ? { flags: art.flags } : {}),
  };
  if (art.kind === "link") {
    return { ...out, url: art.url, shared: (art.shared || []).map((s) => ({ by: s.by, at: new Date(s.at).toISOString(), ...(s.thread ? { thread: s.thread } : {}) })) };
  }
  if (!v?.file) return out;
  const path = versionPath(art, v);
  const withPath = { ...out, name: v.name, size: v.size, ...(v.sha ? { sha256: v.sha } : {}), ...(v.lang ? { lang: v.lang } : {}), ...(v.mime ? { mime: v.mime } : {}), ...(v.stats ? { diff: v.stats } : {}), path };
  if (!["markdown", "text", "code", "diff"].includes(art.kind)) return withPath;
  try {
    const fd = openSync(path, "r");
    try {
      const want = Math.min(v.size, A.LIMITS.inline);
      const buf = Buffer.alloc(want);
      readSync(fd, buf, 0, want, 0);
      const text = buf.toString("utf8");
      return { ...withPath, text, ...(v.size > A.LIMITS.inline ? { truncated: true, text_bytes: want, total_bytes: v.size, hint: "the text is cut here; read the rest from path" } : {}) };
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    throw fail(`the stored file of ${art.id} v${v.n} cannot be read: ${e.message}`, "unreadable", { id: art.id });
  }
}

// ---- Share and delete ------------------------------------------------------

export function share(me, args = {}) {
  quietSweep();
  const sender = senderFor(me);
  const inThread = inThreadFn();
  const { art } = visibleDoc(args.id, sender, inThread);
  if (!A.maySharer(art, sender)) throw fail(`only ${art.authorName || art.author} and the agents in its tree change who an artifact is shared with`, "not_author", { id: art.id });
  const add = addressesOf(args.add);
  const removeNames = (Array.isArray(args.remove) ? args.remove : []).map((n) => resolveName(String(n).replace(/^@/, "")));
  if (!add.length && !removeNames.length) throw fail("nothing to change: give add or remove (names or addresses)");
  const flags = [];
  for (const t of add) {
    const f = flagFor(sender, t, t.name || t.address);
    if (f) flags.push(f);
  }
  const written = updateDoc(A.artifactDoc(art.id), (v) => {
    const a = A.readArtifact(v);
    if (!a || a.gone) throw unknown(art.id);
    let members = a.members.filter((m) => !removeNames.includes(m));
    for (const t of add) if (t.address !== a.author && !members.includes(t.address)) members.push(t.address);
    if (members.length > A.LIMITS.members) throw fail(`an artifact is shared with at most ${A.LIMITS.members} agents`, "too_many", { limit: A.LIMITS.members });
    return { ...a, members, flags: [...new Set([...a.flags, ...flags])].slice(0, A.LIMITS.flags) };
  }).value;
  const result = A.readArtifact(written);
  writeIndex((list) => list.map((e) => (e.id === result.id ? { ...e, members: result.members } : e)));
  return { id: result.id, members: result.members, ...(flags.length ? { flags, warning: "shared with someone outside your Talk permission (office.talk); the person sees the flag" } : { flags: [] }) };
}

export function remove(me, args = {}) {
  quietSweep();
  const sender = senderFor(me);
  const { art } = visibleDoc(args.id, sender);
  if (sender.address !== "you" && art.author !== sender.address) throw fail(`artifact ${art.id} is ${art.authorName || art.author}'s: only the author deletes it`, "not_author", { id: art.id });
  const now = Date.now();
  const live = art.versions.filter((v) => !v.pruned);
  if (args.version !== undefined) {
    const v = A.versionOf(art, args.version);
    if (!v) throw fail(`artifact ${art.id} has no version ${args.version}`, "unknown_artifact", { id: art.id });
    if (v.pruned) throw fail(`version ${args.version} of ${art.id} is already removed`, "gone", { id: art.id, version: args.version });
    if (live.length > 1) {
      const written = updateDoc(A.artifactDoc(art.id), (cur) => {
        const a = A.readArtifact(cur);
        if (!a || a.gone) throw unknown(art.id);
        return { ...a, versions: a.versions.map((x) => (x.n === v.n ? { n: x.n, at: x.at, by: x.by, name: x.name, size: 0, pruned: true } : x)) };
      }).value;
      const result = A.readArtifact(written);
      if (v.file) removeFile(versionPath(art, v));
      writeIndex((list) => list.map((e) => (e.id === result.id ? { ...A.indexEntry(result), updated: e.updated } : e)));
      return { id: art.id, removed: `version ${v.n}`, versions_left: result.versions.filter((x) => !x.pruned).length };
    }
  }
  removeDir(rootOf(art), art.id);
  setDoc(A.artifactDoc(art.id), tombstone(art, "deleted", now), getDoc(A.artifactDoc(art.id)).version);
  writeIndex((list) => list.map((e) => (e.id === art.id ? { ...e, gone: "deleted", goneAt: now, size: 0, exp: undefined, members: [] } : e)));
  return { id: art.id, removed: "the artifact", title: art.title };
}
