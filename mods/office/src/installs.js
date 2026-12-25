// Where to get each agent the Hire dialog knows but that is not installed,
// keyed by Herdr's catalog key. Each page was checked to be that project
// (its README names the command Herdr runs). An agent missing here gets a
// web search for its name instead.

const PAGES = {
  claude: "https://docs.claude.com/en/docs/claude-code/setup",
  codex: "https://github.com/openai/codex",
  pi: "https://github.com/badlogic/pi-mono",
  opencode: "https://opencode.ai",
  cursor: "https://cursor.com/cli",
  copilot: "https://github.com/github/copilot-cli",
  amp: "https://ampcode.com",
  gemini: "https://github.com/google-gemini/gemini-cli",
  grok: "https://github.com/superagent-ai/grok-cli",
  antigravity: "https://antigravity.google",
  crush: "https://github.com/charmbracelet/crush",
  goose: "https://github.com/block/goose",
  hermes: "https://github.com/NousResearch/hermes-agent",
  kimi: "https://github.com/MoonshotAI/kimi-code",
  kiro: "https://kiro.dev/cli/",
  omp: "https://github.com/can1357/oh-my-pi",
  qoder: "https://qoder.com/cli",
};

// { url, page }: page is false when the url is only a search.
export function installHelp(agent) {
  const key = agent && agent.key;
  if (key && Object.prototype.hasOwnProperty.call(PAGES, key)) return { url: PAGES[key], page: true };
  const name = (agent && (agent.name || agent.key)) || "coding agent";
  return { url: `https://duckduckgo.com/?q=${encodeURIComponent(`${name} coding agent CLI install`)}`, page: false };
}

// The command Hire runs for it, as typed in a shell: a word with a space or
// any shell character is single-quoted.
const quote = (word) => {
  const w = String(word);
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`;
};

export function runLine(agent) {
  return Array.isArray(agent && agent.run) ? agent.run.map(quote).join(" ") : "";
}

// What a not-installed agent is told apart by (its key, else its name).
export function agentId(agent) {
  return (agent && (agent.key || agent.name)) || "";
}
