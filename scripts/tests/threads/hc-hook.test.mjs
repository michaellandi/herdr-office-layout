// office-core's OFFICE_HC_TRANSPORT test hook (docs/testing.md), each case in a
// fresh node process: unset or empty loads nothing and changes nothing; set, the
// module is loaded once and answers every hc call; set but unusable, the process
// stops with the reason and never falls back to spawning hc.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CORE = fileURLToPath(new URL("../../../mods/office/mcp/office-core.mjs", import.meta.url));
const box = mkdtempSync(join(tmpdir(), "hol-hchook-"));
after(() => rmSync(box, { recursive: true, force: true }));

// An hc that logs every call and answers --version, so a spawned call shows.
const HC = join(box, "hc");
writeFileSync(HC, `#!/bin/sh\necho "$*" >> "${box}/hc.log"\necho "hc 9.9.9 (spawned)"\n`);
chmodSync(HC, 0o755);
// A hook that notes each time it is loaded and answers every call itself.
const HOOK = join(box, "hook.mjs");
writeFileSync(HOOK, `import { appendFileSync } from "node:fs";\nappendFileSync(${JSON.stringify(join(box, "loaded.log"))}, "loaded\\n");\nexport default (args) => ({ status: 0, stdout: "hook: " + args.join(" ") + "\\n", stderr: "" });\n`);
// The child: imports office-core, makes two hc calls, resets the transport, makes one more.
const CHILD = join(box, "child.mjs");
writeFileSync(CHILD, `const c = await import(${JSON.stringify(CORE)});
const out = [c.hcRun(["--version"]).stdout, c.hcRun(["ls", "--json"]).stdout];
c.setTransport(() => ({ status: 0, stdout: "swapped\\n", stderr: "" }));
out.push(c.hcRun(["--version"]).stdout);
c.setTransport();
out.push(c.hcRun(["--version"]).stdout);
console.log(JSON.stringify(out));
`);

const lines = (f) => (existsSync(join(box, f)) ? readFileSync(join(box, f), "utf8").split("\n").filter(Boolean) : []);
function run(hook) {
  for (const f of ["hc.log", "loaded.log"]) rmSync(join(box, f), { force: true });
  const env = { PATH: process.env.PATH, HOME: box, HC_BIN: HC };
  if (hook !== undefined) env.OFFICE_HC_TRANSPORT = hook;
  if (process.env.NODE_V8_COVERAGE) env.NODE_V8_COVERAGE = process.env.NODE_V8_COVERAGE;
  const r = spawnSync(process.execPath, ["--no-warnings", CHILD], { env, encoding: "utf8", timeout: 30000 });
  return { ...r, out: r.status === 0 ? JSON.parse(r.stdout) : null, hc: lines("hc.log"), loaded: lines("loaded.log") };
}

test("OFFICE_HC_TRANSPORT unset or empty: no module is loaded, and every hc call spawns HC_BIN as before", () => {
  for (const hook of [undefined, ""]) {
    const r = run(hook);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, "");
    assert.deepEqual(r.loaded, [], "the hook module was never loaded");
    assert.deepEqual(r.out, ["hc 9.9.9 (spawned)\n", "hc 9.9.9 (spawned)\n", "swapped\n", "hc 9.9.9 (spawned)\n"]);
    assert.deepEqual(r.hc, ["--version", "ls --json", "--version"], "the spawned hc answered, and setTransport() went back to it");
  }
});

test("OFFICE_HC_TRANSPORT set: loaded once at start, it answers every call, and setTransport() goes back to it", () => {
  const r = run(HOOK);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.loaded, ["loaded"], "loaded exactly once");
  assert.deepEqual(r.out, ["hook: --version\n", "hook: ls --json\n", "swapped\n", "hook: --version\n"]);
  assert.deepEqual(r.hc, [], "HC_BIN never ran");
});

test("OFFICE_HC_TRANSPORT set but unusable: exits 2 with the reason, and never falls back to spawning hc", () => {
  writeFileSync(join(box, "plain.js"), "export default () => ({ status: 0, stdout: '', stderr: '' });\n");
  writeFileSync(join(box, "throws.mjs"), "throw new Error('broken on purpose');\n");
  writeFileSync(join(box, "nodefault.mjs"), "export const transport = 1;\n");
  const cases = [
    ["hook.mjs", /must be the absolute path of a \.mjs file/],
    [join(box, "plain.js"), /must be the absolute path of a \.mjs file/],
    [join(box, "missing.mjs"), /no such file/],
    [box + "/", /must be the absolute path of a \.mjs file/],
    [join(box, "throws.mjs"), /could not be loaded: broken on purpose/],
    [join(box, "nodefault.mjs"), /its default export is not a function/],
  ];
  for (const [hook, why] of cases) {
    const r = run(hook);
    assert.equal(r.status, 2, `${hook}: ${r.stderr}`);
    assert.match(r.stderr, new RegExp(`^office: OFFICE_HC_TRANSPORT=${hook.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}: `));
    assert.match(r.stderr, why);
    assert.equal(r.stdout, "", `${hook}: nothing ran`);
    assert.deepEqual(r.hc, [], `${hook}: no fallback to HC_BIN`);
  }
});
