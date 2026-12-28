// Loaded with `pi -e` on a Pi hire (mcp.js). Registers the office MCP server
// for this session only; nothing is written to mcp.json. Pi reports the same
// -e in its resume command (OSC 7577), so a restart keeps the tools.
// The launcher beside this file is the one that runs, here or on the copy
// another machine got (remote.js).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export default function (pi) {
  pi.registerMcpServer("herdr-office", {
    command: "sh",
    args: [join(here, "office-say"), "mcp"],
    exposure: "direct",
    description: "Herdr office threads, helpers and artifacts for this terminal.",
  });
}
