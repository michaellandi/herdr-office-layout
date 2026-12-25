// Update notices and the Update button (Settings → Updates).
//
// About once a day the floor asks GitHub for the latest release, with no token
// and the last ETag (a 304 costs nothing), through curl run by exec with argv.
// The answer is kept in the shared document UPDATE_DOC:
//   { latest, url, etag, checkedAt, triedAt, seen }
// `seen` is the newest version the person has seen in Settings, so the gear's
// dot shows once per version. The switch UPDATE_SWITCH_DOC turns the check
// off: only an explicit false is off, so unset means on.
//
// The Update button runs `git -C <checkout> pull --ff-only` and then
// `scripts/install.sh --reload`, for the checkout the install links point to,
// and only when that is safe: see updatePlan. Everything here but the small
// exec wrappers at the end is plain logic, checked in scripts/check-logic.js.

export const UPDATE_DOC = "office.update";
export const UPDATE_SWITCH_DOC = "office.updateCheck";
// The last Update run, so a reload that restarts the office can still show
// how it went: { state: "pulling" | "installing" | "done" | "failed", from, to, pull, install, at }.
export const UPDATE_RUN_DOC = "office.updateRun";
export const RELEASES_URL = "https://api.github.com/repos/michaellandi/herdr-office-layout/releases/latest";
export const DAY_MS = 24 * 60 * 60 * 1000;
// After a failed request, wait this long before trying again.
export const RETRY_MS = 60 * 60 * 1000;
export const CURL_TIMEOUT_S = 10;

// Unset means on; only an explicit false turns the check off.
export const checkOn = (value) => value !== false;

// "v1.4.0", "1.5.0-rc.1+build.7" -> { major, minor, patch, pre: [...] }; else null.
export function parseVersion(text) {
  const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(text ?? "").trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ? m[4].split(".") : [] };
}

// Semver precedence: -1, 0 or 1; null when either is not a version.
export function compareVersions(a, b) {
  const x = typeof a === "string" ? parseVersion(a) : a;
  const y = typeof b === "string" ? parseVersion(b) : b;
  if (!x || !y) return null;
  for (const k of ["major", "minor", "patch"]) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  // A version without a prerelease is higher than one with.
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    if (i >= x.pre.length) return -1;
    if (i >= y.pre.length) return 1;
    const p = x.pre[i], q = y.pre[i];
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn) { if (Number(p) !== Number(q)) return Number(p) < Number(q) ? -1 : 1; continue; }
    if (pn !== qn) return pn ? -1 : 1;
    if (p !== q) return p < q ? -1 : 1;
  }
  return 0;
}

export const isNewer = (latest, current) => compareVersions(latest, current) === 1;

// Whether the floor should ask now: the switch on, not the demo floor, and no
// answer for a day (a clock that went back counts as stale), and no failed
// try in the last hour.
export function checkDue(doc, now, { on = true, demo = false } = {}) {
  if (!on || demo) return false;
  const d = doc && typeof doc === "object" ? doc : {};
  if (Number.isFinite(d.triedAt) && d.triedAt <= now && now - d.triedAt < RETRY_MS && !(Number.isFinite(d.checkedAt) && d.checkedAt >= d.triedAt)) return false;
  if (!Number.isFinite(d.checkedAt)) return true;
  return now - d.checkedAt >= DAY_MS || d.checkedAt > now + DAY_MS;
}

// curl's argv: headers and body on stdout (-D -), the last ETag as
// If-None-Match, no redirects followed, a short timeout.
export function curlArgs(url, etag, timeoutS = CURL_TIMEOUT_S) {
  const args = ["-sS", "-m", String(timeoutS), "-D", "-", "-H", "Accept: application/vnd.github+json", "-H", "User-Agent: herdr-office"];
  if (typeof etag === "string" && /^(W\/)?"[^"\r\n]*"$/.test(etag)) args.push("-H", `If-None-Match: ${etag}`);
  args.push(url);
  return args;
}

// curl -D - output: { status, headers (lower-case names), body }, or null.
export function parseCurl(stdout) {
  const text = String(stdout ?? "");
  const m = /^HTTP\/[\d.]+ (\d{3})[^\r\n]*\r?\n/.exec(text);
  if (!m) return null;
  const end = text.search(/\r?\n\r?\n/);
  const head = end < 0 ? text : text.slice(0, end);
  const body = end < 0 ? "" : text.slice(end).replace(/^\r?\n\r?\n/, "");
  const headers = {};
  for (const line of head.split(/\r?\n/).slice(1)) {
    const i = line.indexOf(":");
    if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { status: Number(m[1]), headers, body };
}

// A release from the API: { version, url } for a published, non-prerelease
// release with a vX.Y.Z tag; else null.
export function releaseOf(json) {
  if (!json || typeof json !== "object" || json.draft === true || json.prerelease === true) return null;
  const v = parseVersion(json.tag_name);
  if (!v || v.pre.length) return null;
  const url = typeof json.html_url === "string" && /^https:\/\/github\.com\//.test(json.html_url) ? json.html_url : null;
  return { version: `${v.major}.${v.minor}.${v.patch}`, url };
}

// The document after a request. `res` is parseCurl's result, or null when
// curl failed. A 200 replaces the release and ETag; a 304 only stamps the
// time; anything else keeps what was known and only notes the try.
export function nextDoc(prev, res, now) {
  const p = prev && typeof prev === "object" ? { ...prev } : {};
  if (res && res.status === 304) return { ...p, checkedAt: now, triedAt: now };
  if (res && res.status === 200) {
    let json = null;
    try { json = JSON.parse(res.body); } catch { json = null; }
    const rel = releaseOf(json);
    if (json && typeof json === "object") {
      const etag = typeof res.headers.etag === "string" ? res.headers.etag : null;
      // A draft or prerelease is ignored: what was known stays.
      return rel ? { ...p, latest: rel.version, url: rel.url, etag, checkedAt: now, triedAt: now } : { ...p, etag, checkedAt: now, triedAt: now };
    }
  }
  return { ...p, triedAt: now };
}

// What to show: { available, version, url, dot }. The dot is for a newer
// version the person has not seen in Settings yet.
export function noticeOf(doc, current, { on = true, demo = false } = {}) {
  const d = doc && typeof doc === "object" ? doc : {};
  if (!on || demo || !isNewer(d.latest, current)) return { available: false, version: null, url: null, dot: false };
  return { available: true, version: d.latest, url: d.url || null, dot: !(d.seen && compareVersions(d.seen, d.latest) >= 0) };
}

// The doc once Settings showed the notice.
export const seenDoc = (doc) => (doc && doc.latest ? { ...doc, seen: doc.latest } : doc);

// Is this git remote URL this repo on GitHub? https, ssh and git@ forms, with
// or without .git.
export function originMatches(url) {
  const u = String(url ?? "").trim();
  return /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)michaellandi\/herdr-office-layout(?:\.git)?\/?$/i.test(u);
}

// The commands the button runs, as argv.
export function updateCommands(top, home) {
  return [
    ["git", "-C", top, "pull", "--ff-only"],
    ["/usr/bin/env", `HERDR_APP_HOME=${home}`, "sh", `${top}/scripts/install.sh`, "--reload", top],
  ];
}

// The same, as a person would type them.
export const shownCommands = (top) => [`git -C ${top} pull --ff-only`, `${top}/scripts/install.sh --reload`];

// Is it safe to update? `f` holds what git said:
//   top       git rev-parse --show-toplevel in the linked folder ("" if not a checkout)
//   origin    git config --get remote.origin.url
//   porcelain git status --porcelain
//   branch    git symbolic-ref -q --short HEAD ("" when detached)
//   head      git rev-parse --short HEAD
//   upstream  git rev-parse --abbrev-ref --symbolic-full-name @{u} ("" if none)
//   fetched   true when git fetch origin main worked
//   ff        true when HEAD is an ancestor of origin/main
//   behind    commits in HEAD..origin/main
// Returns { ok, reason, text, manual, commands, behind }: reason is the first
// refusal (null when ok), text says it in words, manual is what to run by hand.
export function updatePlan(f) {
  const top = f && f.top ? String(f.top).trim() : "";
  const manualAt = (dir) => [`cd ${dir}`, "git status", "git switch main", "git pull --ff-only", "scripts/install.sh --reload"];
  const refuse = (reason, text, manual) => ({ ok: false, reason, text, manual, commands: top ? shownCommands(top) : [], behind: 0 });
  if (!f || f.linked === false) return refuse("not-linked", "The office is not installed from a git checkout (mods/office is not a link into one).", ["git clone https://github.com/michaellandi/herdr-office-layout", "cd herdr-office-layout", "scripts/install.sh --reload"]);
  if (!top) return refuse("not-checkout", "The folder the office is linked to is not a git checkout.", ["git clone https://github.com/michaellandi/herdr-office-layout", "cd herdr-office-layout", "scripts/install.sh --reload"]);
  if (!originMatches(f.origin)) return refuse("wrong-origin", `${top} is a git checkout, but its origin (${String(f.origin || "none").trim()}) is not github.com/michaellandi/herdr-office-layout.`, manualAt(top));
  if (String(f.porcelain || "").trim()) return refuse("dirty", `${top} has uncommitted changes. Commit or stash them first.`, [`cd ${top}`, "git status", "git stash", "git pull --ff-only", "scripts/install.sh --reload", "git stash pop"]);
  const branch = String(f.branch || "").trim();
  if (!branch) return refuse("detached", `${top} is on a detached commit${f.head ? ` (${String(f.head).trim()})` : ""}, as when testing a pull request. Switch back to main to update.`, [`cd ${top}`, "git switch main", "git pull --ff-only", "scripts/install.sh --reload"]);
  if (branch !== "main") return refuse("not-main", `${top} is on the branch ${branch}, not main.`, [`cd ${top}`, "git switch main", "git pull --ff-only", "scripts/install.sh --reload"]);
  if (String(f.upstream || "").trim() !== "origin/main") return refuse("no-upstream", `main in ${top} does not track origin/main.`, [`cd ${top}`, "git branch --set-upstream-to=origin/main main", "git pull --ff-only", "scripts/install.sh --reload"]);
  if (f.fetched === false) return refuse("no-fetch", "Could not reach origin to see what is new.", manualAt(top));
  if (f.ff === false) return refuse("no-ff", `main in ${top} has commits that are not on origin/main, so it cannot fast-forward.`, [`cd ${top}`, "git log origin/main..main", "git pull --rebase (or reset to origin/main)", "scripts/install.sh --reload"]);
  const behind = Number.parseInt(f.behind, 10) || 0;
  return { ok: true, reason: null, text: behind ? `${behind} new commit${behind === 1 ? "" : "s"} on origin/main.` : "Already up to date with origin/main; this reinstalls.", manual: [], commands: shownCommands(top), behind };
}

// The version in a mod.json's text, or null.
export function modVersion(text) {
  try {
    const v = JSON.parse(String(text ?? "")).version;
    return parseVersion(v) ? String(v) : null;
  } catch {
    return null;
  }
}

// Runs the git questions for updatePlan through `exec` (herdr's), argv only,
// each with a timeout. `dir` is the linked folder's real path.
export async function gatherFacts(exec, dir) {
  const git = async (args, timeout = 5000) => {
    try {
      const r = await exec("git", ["-C", dir, ...args], { timeout });
      return { code: r?.code ?? 1, out: String(r?.stdout ?? "").trim() };
    } catch {
      return { code: 1, out: "" };
    }
  };
  const top = await git(["rev-parse", "--show-toplevel"]);
  if (top.code !== 0 || !top.out) return { top: "" };
  const f = { top: top.out };
  const g = async (args, timeout) => {
    try {
      const r = await exec("git", ["-C", f.top, ...args], { timeout: timeout || 5000 });
      return { code: r?.code ?? 1, out: String(r?.stdout ?? "").trim() };
    } catch {
      return { code: 1, out: "" };
    }
  };
  f.origin = (await g(["config", "--get", "remote.origin.url"])).out;
  if (!originMatches(f.origin)) return f;
  f.porcelain = (await g(["status", "--porcelain"])).out;
  f.branch = (await g(["symbolic-ref", "-q", "--short", "HEAD"])).out;
  f.head = (await g(["rev-parse", "--short", "HEAD"])).out;
  const up = await g(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  f.upstream = up.code === 0 ? up.out : "";
  if (f.porcelain || f.branch !== "main" || f.upstream !== "origin/main") return f;
  f.fetched = (await g(["fetch", "--quiet", "origin", "main"], 30000)).code === 0;
  if (!f.fetched) return f;
  f.ff = (await g(["merge-base", "--is-ancestor", "HEAD", "origin/main"])).code === 0;
  f.behind = (await g(["rev-list", "--count", "HEAD..origin/main"])).out;
  return f;
}

// The version this copy of the mod runs (its mod.json), read once at start
// by main.js; null until then.
let running = null;
export function setRunningVersion(v) {
  running = typeof v === "string" && parseVersion(v) ? v : running;
}
export const runningVersion = () => running;
