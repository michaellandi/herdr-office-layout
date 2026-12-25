// Claude Code hires that come back after a Herdr restart. herdr-core resumes a
// kept terminal with the command its program reported over OSC 7577; Claude
// Code reports none, so a Claude desk came back as a bare shell. A Claude
// hire is started through the claude-resume wrapper (this folder), which
// picks the session id, reports `sh claude-resume --id UUID claude ARGS` and
// then execs Claude. Pure, so the floor's + Hire and helper_hire can share it.
//
// Left alone: other agents, a hire in a space on another machine (the
// wrapper's path is on this one), no app home, and a Claude command that
// already names a session or runs once (--resume, --continue, --session-id,
// --fork-session, -p/--print).

export const RESUME_SCRIPT = "claude-resume";
export const resumePath = (home) => `${String(home || "").replace(/\/+$/, "")}/mods/office/${RESUME_SCRIPT}`;

const base = (word) => String(word || "").split("/").pop();
const isClaudeRun = (run) => base(run[0]) === "claude";

const SESSION_FLAGS = new Set(["-c", "--continue", "-r", "--resume", "--session-id", "--fork-session", "-p", "--print"]);
const namesSession = (args) => args.some((a) => {
  const w = String(a);
  if (SESSION_FLAGS.has(w)) return true;
  const eq = w.indexOf("=");
  return w.startsWith("--") && eq > 0 && SESSION_FLAGS.has(w.slice(0, eq));
});

// The argv a hire starts with: a Claude command through the wrapper, as
// ["sh", "<home>/mods/office/claude-resume", ...argv]; anything else unchanged.
export function withResume(argv, { appHome = "", remote = false } = {}) {
  const run = Array.isArray(argv) ? argv.map(String) : [];
  if (!run.length || remote || !appHome || !isClaudeRun(run)) return run;
  if (namesSession(run.slice(1))) return run;
  return ["sh", resumePath(appHome), ...run];
}

// Is this argv one withResume made? (So a caller can tell a wrapped Claude
// from its catalog command, e.g. when counting added arguments.)
export const isWrapped = (argv) => Array.isArray(argv) && argv[0] === "sh" && base(argv[1]) === RESUME_SCRIPT;
