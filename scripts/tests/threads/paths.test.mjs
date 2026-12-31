// Where the office's programs say they are, checked by path. Reply lines,
// MCP configs, the Kiro entry and hired helpers' report lines all name the
// launcher at the root of mods/office (office-say), never office-say.mjs: a
// moved office-say.mjs would otherwise change what they name with no error
// (office-core falls back to the script when no launcher sits beside it).
// And every file the copy on another machine needs (remote.js REMOTE_FILES) is here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { MOD, inProcess } from "./fixtures.mjs";

await inProcess();
const C = await import("../../../mods/office/mcp/office-core.mjs");
const H = await import("../../../mods/office/mcp/office-helpers.mjs");
const { sayPath } = await import("../../../mods/office/src/steering.js");
const { resumePath } = await import("../../../mods/office/src/resume.js");
const { REMOTE_FILES } = await import("../../../mods/office/src/remote.js");

const real = (p) => realpathSync(p);
const ROOT_LAUNCHER = join(MOD, "office-say");
// The folder that holds mods/office, as an app home does.
const HOME = dirname(dirname(real(MOD)));

test("the reply line's office-say is the root launcher, by path", () => {
  assert.ok(existsSync(ROOT_LAUNCHER), "mods/office/office-say exists");
  assert.equal(real(C.SAY_PATH), real(ROOT_LAUNCHER), "SAY_PATH is the launcher at the root of mods/office");
  assert.equal(basename(C.SAY_PATH), "office-say");
  assert.ok(C.footer({ id: "th-test0001" }).includes(`Reply with: ${C.SAY_PATH} say th-test0001 `));
});

test("the launcher runs the script office-core is part of", () => {
  // `exec "$n" --no-warnings "$dir/PATH" "$@"`, where $dir is the launcher's own folder.
  const m = readFileSync(ROOT_LAUNCHER, "utf8").match(/^exec "\$n" --no-warnings "\$dir\/([^"]+)"/m);
  assert.ok(m, "the launcher's exec line");
  const target = join(MOD, m[1]);
  assert.ok(existsSync(target), `${m[1]} exists`);
  assert.equal(real(target), real(C.SAY_SCRIPT), "the launcher's target is office-core's SAY_SCRIPT");
});

test("the app home worked out from the script names the same launcher and wrapper", () => {
  const home = H.appHomeHere(C.SAY_SCRIPT);
  assert.equal(real(home), HOME, "appHomeHere gives the folder that holds mods/office");
  assert.equal(real(sayPath(home)), real(ROOT_LAUNCHER));
  assert.ok(statSync(resumePath(home)).isFile(), "claude-resume is where resumePath says");
  assert.equal(real(resumePath(home)), real(join(MOD, "claude-resume")));
});

test("every file in REMOTE_FILES exists, and none is listed twice", () => {
  assert.ok(REMOTE_FILES.length > 10);
  const missing = REMOTE_FILES.filter((f) => !existsSync(join(MOD, f)) || !statSync(join(MOD, f)).isFile());
  assert.deepEqual(missing, [], "files the copy on another machine needs");
  assert.equal(new Set(REMOTE_FILES).size, REMOTE_FILES.length);
  for (const f of ["office-say", "claude-resume", "mod.json", "package.json"]) assert.ok(REMOTE_FILES.includes(f), f);
});
