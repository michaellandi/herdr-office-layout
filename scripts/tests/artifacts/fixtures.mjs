// Fixtures for the artifacts tests (scripts/tests/artifacts/*.test.mjs). The fake
// core, the made-up terminals and the process runners are the Threads area's
// (artifacts post and read thread messages, so they need the same core); what
// is here is a working folder for the agents, and the store they write into.
// Every name is invented. Nothing reads a real core, app home or agent config.
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, existsSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fakeCore, inProcess, use, mcp, data, say, TERMINALS, NODE, SERVER, LAUNCHER, SAY, threadValue } from "../threads/fixtures.mjs";

export { fakeCore, inProcess, use, mcp, data, say, TERMINALS, NODE, SERVER, LAUNCHER, SAY, threadValue };

// A folder an agent works in, with files made from strings or bytes.
export function workFolder() {
  const dir = mkdtempSync(join(tmpdir(), "hol-artifacts-work-"));
  return {
    dir,
    file(name, content = "x") {
      const p = join(dir, name);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, content);
      return p;
    },
    link(name, target) {
      const p = join(dir, name);
      symlinkSync(target, p);
      return p;
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

// The Threads fixtures' terminals, every one working in `work`.
export const terminalsIn = (work) => Object.fromEntries(Object.entries(TERMINALS).map(([k, t]) => [k, { ...t, cwd: work }]));

// A fake core whose agents work in a fresh folder, with the store (the core's
// app home, where artifacts go) in the core's own temp folder.
export function artifactCore(opts = {}) {
  const w = workFolder();
  const core = fakeCore({ terminals: terminalsIn(w.dir), ...opts });
  const store = join(core.env().HERDR_APP_HOME, "data", "office-artifacts");
  const art = {
    core,
    work: w,
    store,
    index: () => (core.doc("office.artifacts")?.entries || []),
    doc: (id) => core.doc(`office.artifact.${id}`),
    files: (id) => (existsSync(join(store, id)) ? readdirSync(join(store, id), { recursive: true }).map(String).sort() : []),
    read: (rel) => readFileSync(join(store, rel)),
    async cleanup() {
      await core.cleanup();
      w.cleanup();
    },
  };
  return art;
}

// This process acts as terminal `me` on the core, writing into its store.
export function useArt(art, me = "t1", mode = "") {
  use(art.core, me, mode);
  process.env.HERDR_APP_HOME = art.core.env().HERDR_APP_HOME;
  delete process.env.OFFICE_ARTIFACTS_DIR;
  return art;
}

// A thread document with members, for attaching.
export const threadWith = (members, id = "th-test0001", from = members[0]) => threadValue({ id, topic: "Document the rate limits", from, members, messages: [{ from, kind: "ask", text: "Write the Limits page.", at: 1 }] });

// A PNG header and a little more: enough to be sniffed as an image.
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
export const PATCH = "diff --git a/src/limit.js b/src/limit.js\n--- a/src/limit.js\n+++ b/src/limit.js\n@@ -1,2 +1,3 @@\n const key = 1;\n-next();\n+take(key);\n+next();\n";
