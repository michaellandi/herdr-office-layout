// Opening an artifact that lives on another machine. The version's bytes are
// fetched through herdr-core, checked against the size and sha256 recorded
// with the version, and kept on this computer under the app home:
//   data/office-remote/<machine>/<artifact id>-v<n>/<file name>
// A version never changes, so a copy never goes stale. The copies are capped
// (CACHE_CAP) and the least recently opened go first. The copy is a normal
// file in the app home, so the viewer draws it as a local artifact and Copy,
// Open, Save to Downloads and Reveal in Finder work on it.
//
// How the bytes come (measured with hc 0.1.23 against a second core):
// - text (markdown, text, code, diff): `hc file read --on MACHINE PATH`. It is
//   byte for byte, but gives at most about 8 MB a call, ending at a line, with
//   "[hc] lines A-B of C" on stderr; the next call starts at --offset B+1. It
//   refuses a binary file and a line over 8 MB, and then the text is fetched
//   as bytes instead.
// - images, files (and text it refused): `hc exec --on MACHINE` with base64,
//   in pieces of CHUNK bytes. hc exec keeps the first 8 MiB of stdout and still
//   exits 0 ("[hc] output cut" on stderr), so a 3 MiB piece (4 MiB of base64)
//   stays under it, and the size and checksum check catches a cut anyway.
// - hc exits 4 for a machine it cannot ask (machine_unknown or unreachable);
//   hc file read exits 3 (not_found) for a missing file, our exec piece 66.
//
// Pure but for the `run` it is given (the mod's exec, or a stand-in in the
// checks):   run(command, args, { cwd, timeout }) -> { code, stdout, stderr }
// Every script runs with `sh -c` in the app home (cwd), its values as
// arguments after the script, so nothing stored is spliced into a command.

export const REMOTE_ROOT = "data/office-remote";
export const CACHE_CAP = 256 * 1024 * 1024;
export const CHUNK = 3 * 1024 * 1024;
export const PIECE_TIMEOUT_MS = 130_000;
export const TEXT_KINDS = ["markdown", "text", "code", "diff"];

const SEG = /^[A-Za-z0-9._-]{1,64}$/;
const DIR = new RegExp(`^${REMOTE_ROOT}/[A-Za-z0-9._-]{1,64}/[A-Za-z0-9._-]{1,64}-v\\d{1,6}$`);

// Where the copy of one version lives, relative to the app home; null for a
// machine or id that could not be a folder name here.
export function cachePaths(machine, id, n, name) {
  if (!SEG.test(String(machine)) || !SEG.test(String(id)) || !Number.isInteger(n) || n < 1) return null;
  const file = String(name || "file").replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^\.+/, "_").slice(0, 100) || "file";
  const dir = `${REMOTE_ROOT}/${machine}/${id}-v${n}`;
  return { dir, file: `${dir}/${file}`, part: `${dir}/.part`, meta: `${dir}/.meta` };
}

// The pieces of a file of `size` bytes: [{ off, len }] (off from 0).
export function chunks(size, chunk = CHUNK) {
  const out = [];
  for (let off = 0; off < size; off += chunk) out.push({ off, len: Math.min(chunk, size - off) });
  return out;
}

// The .meta lines ("dir size at") as entries; anything else is skipped.
export function parseMeta(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const m = /^(\S+) (\d+) (\d+)$/.exec(line.trim());
    if (m && DIR.test(m[1])) out.push({ dir: m[1], size: Number(m[2]), at: Number(m[3]) });
  }
  return out;
}

// Which copies to remove so `incoming` more bytes fit under `cap`: the least
// recently opened first, never `keep`. null when it cannot fit at all.
export function evictions(entries, incoming, cap = CACHE_CAP, keep = null) {
  if (incoming > cap) return null;
  const others = entries.filter((e) => e.dir !== keep).sort((a, b) => a.at - b.at || (a.dir < b.dir ? -1 : 1));
  let total = others.reduce((sum, e) => sum + e.size, 0) + incoming;
  const drop = [];
  for (const e of others) {
    if (total <= cap) break;
    drop.push(e.dir);
    total -= e.size;
  }
  return drop;
}

// "[hc] lines A-B of C" from hc file read's stderr: { last, total }, or null
// when the whole file came in one call (no note).
export function linesNote(stderr) {
  const all = [...String(stderr || "").matchAll(/lines (\d+)-(\d+) of (\d+)/g)];
  const m = all[all.length - 1];
  return m ? { last: Number(m[2]), total: Number(m[3]) } : null;
}

// ---- The scripts (sh), each given its arguments after the text ---------------

// A copy already here: prints its size when .meta and the file agree, and
// touches .meta so it counts as recently opened.   args: dir file meta now
export const HIT = `[ -f "$2" ] && [ -f "$3" ] || exit 1
size=$(wc -c < "$2" | tr -d ' ')
read -r rel want at < "$3" || exit 1
[ "$size" = "$want" ] || exit 1
printf '%s %s %s\\n' "$1" "$size" "$4" > "$3"
printf '%s\\n' "$size"`;

// Every copy's .meta line.   args: root
export const LIST = `cat "$1"/*/*/.meta 2>/dev/null; exit 0`;

// Remove copies (each already checked against DIR).   args: dir...
export const REMOVE = `for d in "$@"; do rm -rf "$d"; done`;

// Start a copy: an empty part file in a fresh folder.   args: dir part
export const BEGIN = `rm -rf "$1" && mkdir -p "$1" && : > "$2"`;

// One page of text with hc file read, onto the end of the part file; its
// stderr (with the lines note) is printed for the caller. 66: no such file.
//   args: machine path offset part
export const TEXT_PAGE = `hc file read --on "$1" --offset "$3" "$2" >> "$4" 2> "$4.err"; rc=$?
cat "$4.err" >&2; rm -f "$4.err"
[ $rc -eq 3 ] && exit 66
exit $rc`;

// One piece as base64 from the machine, decoded onto the end of the part file.
// 66: no such file there.   args: machine offset(from 1) path len part
export const PIECE = `m=$1; off=$2; path=$3; len=$4; part=$5
hc exec --on "$m" --timeout 120 -- sh -c 'test -f "$2" || exit 66; tail -c +"$1" "$2" | head -c "$3" | base64' x "$off" "$path" "$len" > "$part.b64" || exit $?
{ base64 -d < "$part.b64" 2>/dev/null || base64 -D < "$part.b64"; } >> "$part" || exit 9
rm -f "$part.b64"`;

// The part file is whole and right, or it is not kept: 70 wrong size, 71
// wrong checksum.   args: part file meta dir size sum now
export const FINISH = `part=$1; file=$2; meta=$3; dir=$4; want=$5; sum=$6; now=$7
got=$(wc -c < "$part" | tr -d ' ')
[ "$got" = "$want" ] || exit 70
if [ -n "$sum" ]; then
  have=$( { sha256sum "$part" 2>/dev/null || shasum -a 256 "$part"; } | cut -d' ' -f1)
  [ "$have" = "$sum" ] || exit 71
fi
mv "$part" "$file" && printf '%s %s %s\\n' "$dir" "$got" "$now" > "$meta"`;

// ---- What went wrong, in words ------------------------------------------------

export function failure(kind, machine, detail = "") {
  const where = machine || "that machine";
  const text = {
    unreachable: [`Can't reach ${where}`, `${where} is not connected right now. Check it in Herdr's machines, then try again.`],
    gone: [`It's no longer on ${where}`, `The file for this version was removed there, or its folder moved.`],
    removed: [`It's no longer on ${where}`, `This artifact was removed there.`],
    too_big: [`Too big to bring over`, `This version is ${detail || "larger"} and this computer keeps at most ${Math.round(CACHE_CAP / 1048576)} MB of other machines' artifacts. Open it on ${where}.`],
    damaged: [`It didn't arrive whole`, `What came from ${where} didn't match the original's size or checksum, so nothing was kept. Try again.`],
    no_path: [`${where} didn't say where it is`, `This version has no stored path. Open it on ${where}.`],
    failed: [`Couldn't bring it from ${where}`, `${detail ? `${detail}. ` : ""}Try again.`],
  }[kind] || [`Couldn't bring it from ${where}`, "Try again."];
  return { kind, title: text[0], message: text[1] };
}

const firstLine = (s) => String(s || "").trim().split("\n").filter((l) => !/^\[hc\]/.test(l))[0]?.slice(0, 120) || "";

// The kind of failure a script's result is.
export function classify(r) {
  if (!r) return "failed";
  if (r.code === 66) return "gone";
  if (r.code === 70 || r.code === 71) return "damaged";
  if (r.code === 4 || /machine_unknown|machine_unreachable|unreachable|not connected/i.test(String(r.stderr))) return "unreachable";
  return "failed";
}

const fmtMB = (n) => `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB`;

// ---- Fetch one version ----------------------------------------------------------

// `art` is the artifact document read from that machine, `ver` the version
// (its `abs` is the path there). Returns { ok: true, rel, hit } (rel: the copy,
// relative to the app home) or { ok: false, error: { kind, title, message } }.
// `onProgress({ done, total })` as the bytes come.
export async function fetchVersion({ run, machine, art, ver, onProgress = () => {}, now = Date.now(), cap = CACHE_CAP, chunk = CHUNK }) {
  const fail = (kind, detail) => ({ ok: false, error: failure(kind, machine, detail) });
  const paths = cachePaths(machine, art && art.id, ver && ver.n, ver && ver.name);
  if (!paths) return fail("failed", "That name can't be a folder here");
  if (!ver.abs || !String(ver.abs).startsWith("/")) return fail("no_path");
  const size = Number(ver.size) || 0;
  const sh = (script, args, timeout = 30_000) => run("sh", ["-c", script, "x", ...args], { timeout });

  const hit = await sh(HIT, [paths.dir, paths.file, paths.meta, String(now)]).catch(() => null);
  if (hit && hit.code === 0) {
    onProgress({ done: size, total: size });
    return { ok: true, rel: paths.file, hit: true };
  }

  // Room for it: the least recently opened copies go.
  const listed = await sh(LIST, [REMOTE_ROOT]).catch(() => null);
  const drop = evictions(parseMeta(listed && listed.stdout), size, cap, paths.dir);
  if (drop === null) return fail("too_big", fmtMB(size));
  if (drop.length) await sh(REMOVE, drop).catch(() => null);

  const begin = async () => {
    const r = await sh(BEGIN, [paths.dir, paths.part]).catch(() => null);
    return !!r && r.code === 0;
  };
  const abandon = () => sh(REMOVE, [paths.dir]).catch(() => null);
  const finish = () => sh(FINISH, [paths.part, paths.file, paths.meta, paths.dir, String(size), ver.sha || "", String(now)]).catch(() => null);
  // A result that is not 0: the error, or null to fetch as bytes instead.
  const stop = async (r) => {
    await abandon();
    const kind = classify(r);
    return fail(kind, kind === "failed" ? firstLine(r && r.stderr) : "");
  };

  if (!(await begin())) return fail("failed", "No room to write here");
  onProgress({ done: 0, total: size });

  // Text, page by page, with hc file read.
  if (TEXT_KINDS.includes(art.kind)) {
    let offset = 1;
    let viaText = true;
    for (let guard = 0; guard < 10000; guard += 1) {
      let r;
      try {
        r = await sh(TEXT_PAGE, [machine, ver.abs, String(offset), paths.part], PIECE_TIMEOUT_MS);
      } catch {
        await abandon();
        return fail("unreachable");
      }
      if (r.code !== 0) {
        if (r.code === 66 || classify(r) === "unreachable") return stop(r);
        viaText = false; // binary, or a line over hc's limit: as bytes below
        break;
      }
      const note = linesNote(r.stderr);
      if (!note || note.last >= note.total) break;
      onProgress({ done: Math.round((size * note.last) / note.total), total: size });
      offset = note.last + 1;
    }
    if (viaText) {
      const fin = await finish();
      if (fin && fin.code === 0) {
        onProgress({ done: size, total: size });
        return { ok: true, rel: paths.file, hit: false };
      }
      // Not the same bytes after all (a text page not as hc file read gave it): as bytes.
    }
    if (!(await begin())) return fail("failed", "No room to write here");
  }

  // Bytes, piece by piece, with hc exec and base64.
  let done = 0;
  for (const { off, len } of chunks(size, chunk)) {
    let r;
    try {
      r = await sh(PIECE, [machine, String(off + 1), ver.abs, String(len), paths.part], PIECE_TIMEOUT_MS);
    } catch {
      await abandon();
      return fail("unreachable");
    }
    if (!r || r.code !== 0) return stop(r);
    done += len;
    onProgress({ done, total: size });
  }
  const fin = await finish();
  if (!fin || fin.code !== 0) return stop(fin);
  return { ok: true, rel: paths.file, hit: false };
}

// The words under "Loading from MACHINE…": how much has come.
export function progressWords(p) {
  if (!p || !Number.isFinite(p.total) || p.total <= 0) return "";
  if (p.total < 65536) return "";
  return `${fmtMB(Math.min(p.done, p.total))} of ${fmtMB(p.total)}`;
}
