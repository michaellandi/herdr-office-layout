// Office tools on another machine. Each machine keeps its own Threads and
// office.settings in its own herdr-core; agents there run office-say and the
// MCP server on that machine, against that core. This computer's office only
// taps in: it asks the machine for Node.js (`exec` with `on`), copies the
// files there (`hc file write --on`), mirrors the settings that machine needs
// into its core (doc.set with `on`), and reads and writes its threads the same
// way. A remote core cannot reach this computer, and needs not to.
//
// Node.js on the remote is a dependency the person installs; nothing is
// shipped compiled. NODE_MIN is what the files below need: they run as ES
// modules (package.json in mods/office says "type": "module", since a Node
// before 22.7 reads a .js file as CommonJS without one) and use `||=`,
// which Node 14 cannot parse. The MCP and office-say checks pass under Node
// 15, 16 and 18 (OFFICE_NODE in scripts/check-mcp.js); 16 is the oldest
// long-term release among them, so that is what the office asks for.
//
// Pure: main.js runs the probe and the writes and keeps the answers in the
// shared value REMOTES_DOC.

export const REMOTES_DOC = "office.remotes";
export const NODE_MIN = 16;
// How often a machine is asked again for its node (it may install one), and
// how soon after a failed install the office tries again.
export const PROBE_MS = 10 * 60 * 1000;
// How often the copy there is looked at (a cheap cat of its stamp): a machine
// that was replaced under the same name, or a cleaned home, is seen within a minute.
export const VERIFY_MS = 60 * 1000;
export const RETRY_MS = 2 * 60 * 1000;

// Every file office-say, the MCP server and hire-wait.mjs load, plus the
// launcher, the Claude wrapper, the Pi extension a hire loads with -e,
// mod.json (the server's version) and package.json (ES modules). Kept in
// step with their imports by check-logic; pi-office.js is not imported, it
// is started by the hire's argv.
export const REMOTE_FILES = [
  "office-say", "mcp/office-say.mjs", "mcp/office-mcp.mjs", "mcp/office-core.mjs", "mcp/office-me.mjs", "mcp/office-helpers.mjs", "mcp/hire-wait.mjs", "mcp/artifact-core.mjs", "mcp/kiro-session.mjs",
  "src/threads.js", "src/artifacts.js", "src/threadstore.js", "src/steering.js", "src/settingsdoc.js", "src/permissions.js", "src/subtree.js", "src/startpath.js", "src/hire.js", "src/mcp.js", "src/resume.js", "src/rehire.js",
  "src/brief.js", "src/send.js", "src/helperorder.js", "src/theme.js", "claude-resume", "node-path", "pi-office.js", "mod.json", "package.json",
];

// The storage format the copy writes threads in. 2: archive pages
// (threadstore.js). The copy's version carries it (copyVersion), so a copy
// made before paging is replaced, and is not used meanwhile (copyUsable):
// an office-say that does not know about pages must not write a paged thread.
export const STORE_VERSION = 2;
// The files' layout in the copy: 2 is mcp/ and src/ (the 1.5.0 reorg). It goes
// in the version so a new layout is copied into a folder of its own.
export const COPY_LAYOUT = 2;
export const copyVersion = (version) => `${version}.s${STORE_VERSION}.f${COPY_LAYOUT}`;
export function copyStore(version) {
  const m = /\.s(\d+)(?:\.f\d+)?$/.exec(String(version || ""));
  return m ? Number(m[1]) : 1;
}
export const copyUsable = (install) => !!install && install.state === "ok" && copyStore(install.version) >= STORE_VERSION;

// The file in the install that names the node the office found, so the
// launcher uses that one even when the agent's shell has another (or none) on PATH.
export const NODE_FILE = ".node";
export const STAMP_FILE = ".stamp";

// A shell word: single quotes unless it is plain.
export const shq = (w) => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(String(w)) ? String(w) : `'${String(w).replace(/'/g, "'\\''")}'`);

// What runs on the machine to find node: the one on PATH, the login shell's
// (sh and the person's own), then the usual places a version manager or a
// package puts it, which a non-login shell does not see (nvm, Volta, asdf,
// fnm, Homebrew, /usr/local, /usr/bin). One line per node found:
// "node<TAB>where<TAB>path<TAB>version", then "home" and "data" (the folder
// the install goes under: $XDG_DATA_HOME, else ~/.local/share).
// Where a node is looked for besides PATH and the login shells, in order.
export const NODE_PLACES = [
  '"$HOME"/.nvm/versions/node/*/bin/node', '"$HOME"/.volta/bin/node', '"$HOME"/.asdf/shims/node', '"$HOME"/.local/share/fnm/aliases/default/bin/node',
  '"$HOME"/.fnm/aliases/default/bin/node', '"$HOME"/.local/bin/node', "/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node",
];
// The probe, as a shell script. `places` and `sh` (the login shell asked
// first) are for the checks, which run it on a made-up machine whatever node
// the host has; the office uses the defaults.
export function nodeProbe({ places = NODE_PLACES, sh = "sh" } = {}) {
  return [
    'seen=" "',
    'put() { [ -n "$1" ] && [ -x "$1" ] && [ ! -d "$1" ] || return 0; case "$seen" in *" $1 "*) return 0 ;; esac; seen="$seen$1 "; v=$("$1" --version 2>/dev/null </dev/null | head -n 1); printf "node\\t%s\\t%s\\t%s\\n" "$2" "$1" "$v"; }',
    'put "$(command -v node 2>/dev/null)" path',
    `put "$(${sh} -lc "command -v node" 2>/dev/null </dev/null | tail -n 1)" login`,
    'case "${SHELL:-}" in */bash|*/zsh|*/ksh|*/fish) put "$("$SHELL" -lc "command -v node" 2>/dev/null </dev/null | tail -n 1)" login ;; esac',
    `for c in ${places.join(" ")}; do put "$c" other; done`,
    'printf "home\\t%s\\n" "$HOME"',
    'printf "data\\t%s\\n" "${XDG_DATA_HOME:-$HOME/.local/share}"',
  ].join("\n");
}
export const NODE_PROBE = nodeProbe();

// "v18.20.8" -> [18, 20, 8], or null.
export function nodeVersion(text) {
  const m = String(text || "").trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
export const nodeOk = (text) => {
  const v = nodeVersion(text);
  return !!v && v[0] >= NODE_MIN;
};
const newer = (a, b) => {
  const x = nodeVersion(a);
  const y = nodeVersion(b);
  for (let i = 0; i < 3; i += 1) if ((x ? x[i] : -1) !== (y ? y[i] : -1)) return (x ? x[i] : -1) > (y ? y[i] : -1);
  return false;
};

// What the probe printed, as { nodes: [{ where, path, version }], home, data }.
export function parseProbe(stdout) {
  const out = { nodes: [], home: null, data: null };
  for (const line of String(stdout || "").split("\n")) {
    const f = line.split("\t");
    if (f[0] === "node" && f[2]) out.nodes.push({ where: f[1], path: f[2], version: String(f[3] || "").trim() });
    else if (f[0] === "home" && f[1]) out.home = f[1];
    else if (f[0] === "data" && f[1]) out.data = f[1];
  }
  return out;
}

// The node the office uses there: the first new enough one on PATH or from a
// login shell (what the person would get), else the newest new enough one
// elsewhere. { state: "ok", path, version }, or "old" with the newest found,
// or "missing".
export function pickNode(probe) {
  const nodes = (probe && probe.nodes) || [];
  const first = nodes.find((n) => (n.where === "path" || n.where === "login") && nodeOk(n.version));
  if (first) return { state: "ok", path: first.path, version: first.version };
  let best = null;
  for (const n of nodes) if (nodeOk(n.version) && (!best || newer(n.version, best.version))) best = n;
  if (best) return { state: "ok", path: best.path, version: best.version };
  let old = null;
  for (const n of nodes) if (nodeVersion(n.version) && (!old || newer(n.version, old.version))) old = n;
  if (old) return { state: "old", path: old.path, version: old.version };
  return { state: "missing" };
}

// Where the files go on that machine: DATA/herdr-office/VERSION/mods/office,
// so the install's home (DATA/herdr-office/VERSION) has the same shape as a
// Herdr app home and sayPath(home) and resumePath(home) work there unchanged.
// DATA/herdr-office/office-say runs the version named in DATA/herdr-office/current,
// so a Kiro entry or a Claude flag made with it keeps working after an update.
export const remoteRoot = (data) => `${String(data || "").replace(/\/+$/, "")}/herdr-office`;
export const remoteHome = (root, version) => `${root}/${version}`;
export const stableSay = (root) => `${root}/office-say`;

export const STABLE_LAUNCHER = `#!/bin/sh
# office-say on this machine, put here by the Herdr office on another computer.
# Runs the version this folder's "current" names; agents' MCP entries use this path.
root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
v=$(cat "$root/current" 2>/dev/null)
if [ -z "$v" ] || [ ! -f "$root/$v/mods/office/office-say" ]; then
  echo "office-say: no office install in $root" >&2
  exit 127
fi
exec sh "$root/$v/mods/office/office-say" "$@"
`;

// A short hash of the files' text, so a changed file with the same version
// number is copied again.
export function fnv(text) {
  let h = 0x811c9dc5;
  const s = String(text || "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
export const stampOf = (version, hash) => `${version} ${hash}`;

// The shell line that copies the files, run on this computer: for each pair,
// `hc file write --on MACHINE REMOTE < LOCAL`, then the stamp, the node file,
// the stable launcher and, last, "current" (so a half-done copy is never used).
// The texts that are not files here go in as arguments, never spliced in.
export function installScript() {
  return [
    'm=$1; stamp=$2; node=$3; launcher=$4; ver=$5; root=$6; shift 6',
    'w() { hc file write --on "$m" "$1" > /dev/null; }',
    'while [ $# -gt 1 ]; do w "$1" < "$2" || exit 1; shift 2; done',
    'printf "%s\\n" "$node" | w "$root/$ver/mods/office/.node" || exit 1',
    'printf "%s" "$launcher" | w "$root/office-say" || exit 1',
    'printf "%s\\n" "$stamp" | w "$root/$ver/.stamp" || exit 1',
    'printf "%s\\n" "$ver" | w "$root/current" || exit 1',
    // hc file write makes plain files; agents run the launchers by their path
    // (the reply line under every message), so they must be executable.
    'hc exec --on "$m" chmod 755 "$root/office-say" "$root/$ver/mods/office/office-say" "$root/$ver/mods/office/claude-resume" "$root/$ver/mods/office/node-path" > /dev/null || exit 1',
  ].join("\n");
}

// The arguments for installScript: sh -c SCRIPT x MACHINE STAMP NODE LAUNCHER VERSION ROOT (REMOTE LOCAL)...
export function installArgs({ machine, stamp, node, version, root, localDir }) {
  const pairs = [];
  for (const f of REMOTE_FILES) pairs.push(`${root}/${version}/mods/office/${f}`, `${localDir}/${f}`);
  return ["-c", installScript(), "office-install", machine, stamp, node, STABLE_LAUNCHER, version, root, ...pairs];
}

// Does the machine need the files (again)? What it has is the stamp and the
// "current" it printed (installedScript); `want` is stampOf(version, hash).
export const installedScript = (root, version) => `cat ${shq(`${root}/${version}/.stamp`)} 2>/dev/null; printf "current\\t"; cat ${shq(`${root}/current`)} 2>/dev/null`;
export function needsInstall(printed, want, version) {
  const text = String(printed || "");
  const stamp = text.split("\n")[0].trim();
  const current = (text.match(/current\t(.*)/) || [])[1];
  return stamp !== want || String(current || "").trim() !== version;
}

// What a person is told when a machine cannot run the office tools, or null.
// `st` is that machine's entry in REMOTES_DOC.
export function nodeProblem(st) {
  const n = st && st.node;
  if (!n || (n.state !== "missing" && n.state !== "old")) return null;
  return n.state === "old" ? `found ${String(n.version || "").replace(/^v/, "")}` : "not found";
}
export function nodeNotice(machine, st) {
  const why = nodeProblem(st);
  return why ? `Office tools on ${machine} need Node.js ${NODE_MIN} or newer (${why})` : null;
}
// The same for a desk's card, short.
export function cardToolsLine(machine, st) {
  const why = nodeProblem(st);
  if (why) return { bad: true, text: `none: Node.js ${NODE_MIN}+ needed on ${machine} (${why})` };
  const i = st && st.install;
  if (copyUsable(i)) return { bad: false, text: `on ${machine} (Node.js ${String(st.node.version || "").replace(/^v/, "")})` };
  if (i && i.state === "ok") return { bad: false, text: `updating the copy on ${machine}…` };
  if (i && i.state === "error") return { bad: true, text: `could not copy to ${machine}: ${String(i.error || "").slice(0, 60)}` };
  return { bad: false, text: `checking ${machine}…` };
}

// Should the floor ask this machine (again)? Not while asking; else when it
// has never been asked, the answer is old, or the machine came back.
export function probeDue(st, now, ready) {
  if (!ready) return false;
  if (st && st.busy && now - (st.busyAt || 0) < 60000) return false;
  if (!st || !st.node || !st.node.at) return true;
  if (st.wasReady === false) return true;
  return now - st.node.at > PROBE_MS;
}
