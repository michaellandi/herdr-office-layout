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
// modules (the install adds a package.json with "type": "module", since a
// Node before 22.7 reads a .js file as CommonJS without one) and use `||=`,
// which Node 14 cannot parse. The MCP and office-say checks pass under Node
// 15, 16 and 18 (OFFICE_NODE in scripts/check-mcp.js); 16 is the oldest
// long-term release among them, so that is what the office asks for.
//
// Pure: main.js runs the probe and the writes and keeps the answers in the
// shared value REMOTES_DOC.

export const REMOTES_DOC = "office.remotes";
export const NODE_MIN = 16;
// How often a machine is asked again for its node (it may install one).
export const PROBE_MS = 10 * 60 * 1000;

// What runs on the machine to find node: the one on PATH, the login shell's
// (sh and the person's own), then the usual places a version manager or a
// package puts it, which a non-login shell does not see (nvm, Volta, asdf,
// fnm, Homebrew, /usr/local, /usr/bin). One line per node found:
// "node<TAB>where<TAB>path<TAB>version", then "home" and "data" (the folder
// the install goes under: $XDG_DATA_HOME, else ~/.local/share).
export const NODE_PROBE = [
  'seen=" "',
  'put() { [ -n "$1" ] && [ -x "$1" ] && [ ! -d "$1" ] || return 0; case "$seen" in *" $1 "*) return 0 ;; esac; seen="$seen$1 "; v=$("$1" --version 2>/dev/null </dev/null | head -n 1); printf "node\\t%s\\t%s\\t%s\\n" "$2" "$1" "$v"; }',
  'put "$(command -v node 2>/dev/null)" path',
  'put "$(sh -lc "command -v node" 2>/dev/null </dev/null | tail -n 1)" login',
  'case "${SHELL:-}" in */bash|*/zsh|*/ksh|*/fish) put "$("$SHELL" -lc "command -v node" 2>/dev/null </dev/null | tail -n 1)" login ;; esac',
  'for c in "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.volta/bin/node "$HOME"/.asdf/shims/node "$HOME"/.local/share/fnm/aliases/default/bin/node "$HOME"/.fnm/aliases/default/bin/node "$HOME"/.local/bin/node /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do put "$c" other; done',
  'printf "home\\t%s\\n" "$HOME"',
  'printf "data\\t%s\\n" "${XDG_DATA_HOME:-$HOME/.local/share}"',
].join("\n");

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
  if (i && i.state === "ok") return { bad: false, text: `on ${machine} (Node.js ${String(st.node.version || "").replace(/^v/, "")})` };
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
