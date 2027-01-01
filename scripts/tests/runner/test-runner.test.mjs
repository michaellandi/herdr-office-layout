// scripts/test.mjs: what it runs, how it reads coverage, and how the minimums
// in scripts/tests/coverage.json behave. Pure functions are tested directly; the
// CLI only for what returns at once (it never runs the whole suite from here,
// which would run this file again).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, tempDir, writeTree } from "./fixtures.mjs";
import {
  parseArgs, pick, nodeProblem, checkCommands, testFiles, modFiles, parseLcov, floor1,
  coverageRows, underThreshold, ratchet, coverageTable, THRESHOLDS, BRANCH_SLACK, withNewModules,
  DRAW_SUFFIX, isDrawTest, splitDraw, drawerNames, drawersCalled,
} from "../../test.mjs";

const NODE = "/opt/node/bin/node";

test("parseArgs: flags, --update-coverage implies --coverage, unknown ones refused", () => {
  assert.deepEqual(parseArgs([]), { coverage: false, update: false, help: false });
  assert.deepEqual(parseArgs(["--coverage"]), { coverage: true, update: false, help: false });
  assert.deepEqual(parseArgs(["--update-coverage"]), { coverage: true, update: true, help: false });
  assert.equal(parseArgs(["-h"]).help, true);
  assert.equal(parseArgs(["--help", "--coverage"]).help, true);
  assert.throws(() => parseArgs(["--coverag"]), /unknown argument: --coverag/);
  assert.throws(() => parseArgs(["scripts/tests"]), /unknown argument/);
});

test("nodeProblem: node 22 only", () => {
  assert.equal(nodeProblem("22.0.0"), null);
  assert.equal(nodeProblem("22.22.2"), null);
  for (const v of ["20.11.0", "23.0.0", "24.1.0", "", "x"]) assert.match(nodeProblem(v), /needs node 22/, v);
  assert.match(nodeProblem("24.1.0"), /this is 24\.1\.0/);
});

test("parseArgs --only: repeatable, never with coverage; pick keeps paths that contain one", () => {
  assert.deepEqual(parseArgs(["--only=threads"]).only, ["threads"]);
  assert.deepEqual(parseArgs(["--only=threads", "--only=check-mcp"]).only, ["threads", "check-mcp"]);
  assert.equal(parseArgs([]).only, undefined, "no --only means the whole run");
  assert.throws(() => parseArgs(["--only="]), /unknown argument: --only=/);
  assert.throws(() => parseArgs(["--only"]), /unknown argument: --only/);
  assert.throws(() => parseArgs(["--only=threads", "--coverage"]), /cannot go with --coverage/);
  assert.throws(() => parseArgs(["--update-coverage", "--only=threads"]), /cannot go with --coverage/);
  const files = ["scripts/check-mcp.js", "scripts/tests/threads/a.test.mjs", "scripts/tests/hire/b.test.mjs"];
  assert.deepEqual(pick(files, undefined), files);
  assert.deepEqual(pick(files, []), files);
  assert.deepEqual(pick(files, ["threads"]), ["scripts/tests/threads/a.test.mjs"]);
  assert.deepEqual(pick(files, ["hire", "check-mcp"]), ["scripts/check-mcp.js", "scripts/tests/hire/b.test.mjs"]);
  assert.deepEqual(pick(files, ["nothing-like-it"]), []);
});

test("checkCommands: every scripts/check-*, sorted, each with the command CI uses", (t) => {
  const dir = tempDir(t);
  writeTree(dir, {
    "scripts/check-b.js": "import { test } from 'node:test';\n",
    "scripts/check-c.js": 'import { test, after } from "node:test";\n',
    "scripts/check-a.js": "import assert from 'node:assert/strict';\n// node:test in a comment is not an import\n",
    "scripts/check-d.mjs": "console.log('d')\n",
    "scripts/check-e.sh": "echo ok\n",
    "scripts/check.js": "",
    "scripts/check-f.txt": "",
    "scripts/other.js": "",
  });
  const got = checkCommands(dir, NODE);
  assert.deepEqual(got.map((c) => c.file), ["scripts/check-a.js", "scripts/check-b.js", "scripts/check-c.js", "scripts/check-d.mjs", "scripts/check-e.sh"]);
  assert.deepEqual(got.map((c) => c.kind), ["script", "node:test", "node:test", "script", "sh"]);
  assert.deepEqual(got[0].cmd, [NODE, "--experimental-default-type=module", "scripts/check-a.js"]);
  assert.deepEqual(got[1].cmd, [NODE, "--test", "--experimental-default-type=module", "scripts/check-b.js"]);
  assert.deepEqual(got[4].cmd, ["sh", "scripts/check-e.sh"]);
});

test("checkCommands on this repo: the checks CI ran before scripts/test.mjs, run the same way", () => {
  const byFile = Object.fromEntries(checkCommands(ROOT, NODE).map((c) => [c.file, c.kind]));
  assert.equal(byFile["scripts/check-logic.js"], "script");
  assert.equal(byFile["scripts/check-process.js"], "script");
  assert.equal(byFile["scripts/check-steering.js"], "script");
  assert.equal(byFile["scripts/check-ask.js"], "node:test");
  assert.equal(byFile["scripts/check-mcp.js"], "node:test");
  assert.equal(byFile["scripts/check-install.sh"], "sh");
});

test("testFiles: only *.test.mjs, nested, sorted, with / separators; none without the folder", (t) => {
  const dir = tempDir(t);
  assert.deepEqual(testFiles(dir), []);
  writeTree(dir, {
    "scripts/tests/threads/b.test.mjs": "",
    "scripts/tests/threads/fixtures.mjs": "",
    "scripts/tests/floor/deep/a.test.mjs": "",
    "scripts/tests/hire/c.test.js": "",
    "scripts/tests/coverage.json": "{}",
    "scripts/tests/a.test.mjs": "",
  });
  assert.deepEqual(testFiles(dir), ["scripts/tests/a.test.mjs", "scripts/tests/floor/deep/a.test.mjs", "scripts/tests/threads/b.test.mjs"]);
});

test("testFiles on this repo includes this file", () => {
  assert.ok(testFiles(ROOT).includes("scripts/tests/runner/test-runner.test.mjs"));
});

test("modFiles: .js and .mjs in each mod and its subfolders, not themes/, nothing else", (t) => {
  const dir = tempDir(t);
  writeTree(dir, {
    "mods/office/main.js": "", "mods/office/mcp/office-say.mjs": "", "mods/office/assets/props/desk.svg": "",
    "mods/office/src/text.js": "", "mods/office/src/ui/draw.js": "", "mods/office/mcp/office-core.mjs": "",
    "mods/office/assets/icons/gear.svg": "", "mods/office/.hidden/x.js": "",
    "mods/office/themes/dark/theme.json": "{}", "mods/office/themes/x.js": "", "mods/office/themes/dark/y.js": "",
    "mods/peek/main.js": "", "mods/loose.js": "",
  });
  assert.deepEqual(modFiles(dir), ["mods/office/main.js", "mods/office/mcp/office-core.mjs", "mods/office/mcp/office-say.mjs", "mods/office/src/text.js", "mods/office/src/ui/draw.js", "mods/peek/main.js"]);
  const real = modFiles(ROOT);
  for (const f of ["mods/office/main.js", "mods/office/mcp/office-mcp.mjs", "mods/office-peek/main.js"]) assert.ok(real.includes(f), f);
});

test("parseLcov: records by path, totals added up, junk ignored", () => {
  const root = "/Users/you/harbor";
  const text = [
    "TN:", `SF:${root}/mods/office/a.js`, "FN:1,x", "LF:10", "LH:7", "BRF:4", "BRH:1", "end_of_record",
    `SF:${root}/mods/office/b.mjs`, "LF:0", "LH:0", "end_of_record",
    "SF:/home/you/elsewhere/c.js", "LF:2", "LH:2", "end_of_record",
    `SF:${root}/mods/office/a.js`, "LF:10", "LH:9", "BRF:4", "BRH:4", "end_of_record",
    "LF:99", "garbage", "LH:not-a-number",
  ].join("\r\n");
  const m = parseLcov(text, root);
  assert.deepEqual(m.get("mods/office/a.js"), { lf: 20, lh: 16, brf: 8, brh: 5 }, "the same file twice adds up");
  assert.deepEqual(m.get("mods/office/b.mjs"), { lf: 0, lh: 0, brf: 0, brh: 0 });
  assert.deepEqual(m.get("/home/you/elsewhere/c.js"), { lf: 2, lh: 2, brf: 0, brh: 0 }, "outside the root keeps its absolute path");
  assert.equal(m.size, 3, "lines outside a record are ignored");
  assert.equal(parseLcov("").size, 0);
  assert.equal(parseLcov(null).size, 0);
});

test("floor1 rounds down to one decimal and survives float noise", () => {
  assert.equal(floor1(88.88), 88.8);
  assert.equal(floor1(66.666666), 66.6);
  assert.equal(floor1(100), 100);
  assert.equal(floor1(0), 0);
  assert.equal(floor1(0.1 + 0.2), 0.3);
  assert.equal(floor1((7 * 100) / 10), 70);
});

const LCOV = new Map([
  ["mods/office/a.js", { lf: 3, lh: 2, brf: 3, brh: 1 }],
  ["mods/office/empty.js", { lf: 0, lh: 0, brf: 0, brh: 0 }],
]);
const MODS = ["mods/office/a.js", "mods/office/empty.js", "mods/office/ui.js"];

test("coverageRows: measured, empty counts as full, unloaded is null", () => {
  const rows = coverageRows(MODS, LCOV);
  assert.deepEqual(rows.map((r) => [r.file, r.loaded, r.lines, r.branches]), [
    ["mods/office/a.js", true, 66.6, 33.3],
    ["mods/office/empty.js", true, 100, 100],
    ["mods/office/ui.js", false, null, null],
  ]);
});

test("underThreshold: under fails, equal passes, an unloaded module counts as 0", () => {
  const rows = coverageRows(MODS, LCOV);
  assert.deepEqual(underThreshold(rows, null), []);
  assert.deepEqual(underThreshold(rows, { modules: {} }), []);
  assert.deepEqual(underThreshold(rows, { modules: { "mods/office/a.js": { lines: 66.6, branches: 33.3 } } }), [], "equal is enough");
  assert.deepEqual(underThreshold(rows, { modules: { "mods/office/a.js": { lines: 66.7, branches: 33.3 } } }), [
    { file: "mods/office/a.js", kind: "lines", got: 66.6, min: 66.7 },
  ]);
  assert.deepEqual(underThreshold(rows, { modules: { "mods/office/ui.js": { lines: 0, branches: 0 } } }), []);
  assert.deepEqual(underThreshold(rows, { modules: { "mods/office/ui.js": { lines: 5 } } }), [
    { file: "mods/office/ui.js", kind: "lines", got: 0, min: 5 },
  ], "a module that stops being loaded fails; a missing kind is no minimum");
  assert.deepEqual(underThreshold(rows, { modules: { "mods/office/gone.js": { lines: 90, branches: 90 } } }), [], "a module that is gone is not measured");
});

test("underThreshold: one more branch found, for the same branches hit, is not a drop (merge noise)", () => {
  assert.equal(BRANCH_SLACK, 1);
  const min = { modules: { "mods/office/me.mjs": { lines: 90, branches: 77.4 } } };
  const run = (brf, brh, lh = 9) => coverageRows(["mods/office/me.mjs"], new Map([["mods/office/me.mjs", { lf: 10, lh, brf, brh }]]));
  assert.deepEqual(underThreshold(run(111, 86), min), [], "86 of 111 is 77.4");
  assert.deepEqual(underThreshold(run(112, 86), min), [], "86 of 112 is 76.7, but 86 of 111 would be 77.4");
  assert.deepEqual(underThreshold(run(113, 86), min), [{ file: "mods/office/me.mjs", kind: "branches", got: 76.1, min: 77.4 }], "two more found is a drop");
  assert.deepEqual(underThreshold(run(112, 85), min).map((f) => f.kind), ["branches"], "one fewer hit is a drop");
  assert.deepEqual(underThreshold(run(111, 86, 8), min).map((f) => f.kind), ["lines"], "lines get no slack");
  const tiny = coverageRows(["mods/office/me.mjs"], new Map([["mods/office/me.mjs", { lf: 1, lh: 1, brf: 1, brh: 0 }]]));
  assert.deepEqual(underThreshold(tiny, { modules: { "mods/office/me.mjs": { lines: 0, branches: 1 } } }).length, 1, "no hits never passes a minimum above 0");
  assert.match(coverageTable(run(112, 86), min), /^\| mods\/office\/me\.mjs \| 90\.0 \| 76\.7 \| 90\.0 \| 77\.4 \|  \|$/m, "the table shows what was measured, without a FAIL");
});

test("withNewModules: a module with no minimum starts at 0, existing ones are kept, sorted", () => {
  const old = { about: "x", modules: { "mods/office/b.js": { lines: 90, branches: 80 }, "mods/office/gone.js": { lines: 5, branches: 5 } } };
  const { added, thresholds } = withNewModules(old, ["mods/office/b.js", "mods/office/a.js", "mods/office/c.mjs"]);
  assert.equal(added, 2);
  assert.equal(thresholds.about, "x");
  assert.deepEqual(thresholds.modules, {
    "mods/office/a.js": { lines: 0, branches: 0 },
    "mods/office/b.js": { lines: 90, branches: 80 },
    "mods/office/c.mjs": { lines: 0, branches: 0 },
    "mods/office/gone.js": { lines: 5, branches: 5 },
  });
  assert.deepEqual(Object.keys(thresholds.modules), [...Object.keys(thresholds.modules)].sort());
  assert.equal(withNewModules(thresholds, ["mods/office/a.js"]).added, 0);
  assert.deepEqual(withNewModules(null, ["mods/x/a.js"]).thresholds.modules, { "mods/x/a.js": { lines: 0, branches: 0 } });
  assert.deepEqual(old.modules["mods/office/a.js"], undefined, "the input is not changed");
});

test("ratchet: raises to what was measured, never lowers, keeps gone modules, sorted", () => {
  const rows = coverageRows(MODS, LCOV);
  const out = ratchet({ modules: {
    "mods/office/a.js": { lines: 80, branches: 10 },
    "mods/office/zz-gone.js": { lines: 50, branches: 50 },
    "mods/office/ui.js": { lines: 3, branches: 0 },
  } }, rows);
  assert.deepEqual(out.modules, {
    "mods/office/a.js": { lines: 80, branches: 33.3 },
    "mods/office/empty.js": { lines: 100, branches: 100 },
    "mods/office/ui.js": { lines: 3, branches: 0 },
    "mods/office/zz-gone.js": { lines: 50, branches: 50 },
  });
  assert.deepEqual(Object.keys(out.modules), [...Object.keys(out.modules)].sort());
  assert.match(out.about, /never lower/);
  assert.deepEqual(ratchet(null, []).modules, {});
  // A ratchet of a ratchet with the same rows changes nothing.
  assert.deepEqual(ratchet(out, rows), out);
});

test("coverageTable: a markdown table with minimums, FAIL and not-loaded marks and a total", () => {
  const rows = coverageRows(MODS, LCOV);
  const table = coverageTable(rows, { modules: { "mods/office/a.js": { lines: 70, branches: 0 } } });
  const lines = table.split("\n");
  assert.match(lines[0], /^\| Module \| Lines % \| Branches % \| Min lines \| Min branches \|/);
  assert.match(lines[1], /^\| --- \| ---: /);
  assert.equal(lines[2], "| mods/office/a.js | 66.6 | 33.3 | 70.0 | 0.0 | FAIL |");
  assert.equal(lines[3], "| mods/office/empty.js | 100.0 | 100.0 | - | - |  |");
  assert.equal(lines[4], "| mods/office/ui.js | - | - | - | - | not loaded |");
  assert.equal(lines[5], "| **all loaded (2 of 3)** | 66.6 | 33.3 | | | |", "the total is over lines, not an average of percents");
  assert.equal(lines.length, 6);
  assert.match(coverageTable([], null), /all loaded \(0 of 0\)\*\* \| 100\.0/);
});

test("the CLI refuses an unknown argument and prints help, at once", () => {
  const bad = spawnSync(process.execPath, [join(ROOT, "scripts/test.mjs"), "--nope"], { encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown argument: --nope/);
  const help = spawnSync(process.execPath, [join(ROOT, "scripts/test.mjs"), "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--coverage/);
  assert.match(help.stdout, /--update-coverage/);
  assert.match(help.stdout, /--only=TEXT/);
  assert.match(help.stdout, /docs\/testing\.md/, "help prints the whole header comment");
  assert.doesNotMatch(help.stdout, /^#!/);
  assert.doesNotMatch(help.stdout, /^import /m);
  const mixed = spawnSync(process.execPath, [join(ROOT, "scripts/test.mjs"), "--only=threads", "--coverage"], { encoding: "utf8" });
  assert.equal(mixed.status, 2);
  assert.match(mixed.stderr, /coverage needs the whole suite/);
});

test("importing scripts/test.mjs runs nothing", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(join(ROOT, "scripts/test.mjs"))}); console.log("quiet")`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "quiet");
});

test("coverage.json has a minimum for every module, each 0 to 100", () => {
  const file = join(ROOT, THRESHOLDS);
  assert.ok(existsSync(file), `${THRESHOLDS} exists`);
  const t = JSON.parse(readFileSync(file, "utf8"));
  for (const f of modFiles(ROOT)) {
    const min = t.modules[f];
    assert.ok(min, `${f} has a minimum (run node scripts/test.mjs --update-coverage)`);
    for (const k of ["lines", "branches"]) assert.ok(min[k] >= 0 && min[k] <= 100 && floor1(min[k]) === min[k], `${f} ${k}`);
  }
  for (const f of Object.keys(t.modules)) assert.ok(existsSync(join(ROOT, f)), `${f} is gone: remove its minimum in the same change`);
});

test("CI runs scripts/test.mjs --coverage on node 22 with read-only permissions", () => {
  const yml = readFileSync(join(ROOT, ".github/workflows/check.yml"), "utf8");
  assert.match(yml, /node scripts\/test\.mjs --coverage/);
  assert.match(yml, /node-version: 22\b/);
  assert.match(yml, /permissions:\s*\n\s*contents: read/);
});

test("splitDraw: *.draw.test.mjs files go to the draw pass, the rest to the coverage pass, each in order", () => {
  const files = ["scripts/tests/a.test.mjs", "scripts/tests/floor/card.draw.test.mjs", "scripts/tests/b.test.mjs", "scripts/tests/x.draw.test.mjs"];
  assert.deepEqual(splitDraw(files), {
    covered: ["scripts/tests/a.test.mjs", "scripts/tests/b.test.mjs"],
    draw: ["scripts/tests/floor/card.draw.test.mjs", "scripts/tests/x.draw.test.mjs"],
  });
  assert.equal(DRAW_SUFFIX, ".draw.test.mjs");
  assert.equal(isDrawTest("draw.test.mjs"), false, "a file named draw.test.mjs is not one");
  assert.deepEqual(splitDraw([]), { covered: [], draw: [] });
});

test("drawersCalled: a call by name or through a module, not a longer name or a mention", () => {
  const names = new Set(["drawFloor", "drawGraph", "cardOverlay"]);
  assert.deepEqual(drawersCalled("const r = D.drawFloor(model, view); drawGraph (v);", names), ["drawFloor", "drawGraph"]);
  assert.deepEqual(drawersCalled("redrawFloor(x); const drawFloorish = 1; // cardOverlay is drawn", names), []);
});

test("on this repo: every test that draws the floor, the card or the graph is a draw test, so none runs under coverage", () => {
  const names = drawerNames(ROOT);
  for (const n of ["drawFloor", "drawGraph", "cardOverlay", "withFloorKeys"]) assert.ok(names.has(n), n);
  const files = testFiles(ROOT);
  const { covered, draw } = splitDraw(files);
  // This file names drawers only in sample text (drawersCalled above).
  const wrong = covered.filter((f) => f !== "scripts/tests/runner/test-runner.test.mjs").map((f) => ({ f, calls: drawersCalled(readFileSync(join(ROOT, f), "utf8"), names) })).filter((x) => x.calls.length);
  assert.deepEqual(wrong, [], `rename these to *${DRAW_SUFFIX}: they draw through src/draw.js or src/graph.js`);
  assert.ok(draw.includes("scripts/tests/floor/card-open.draw.test.mjs"));
  for (const f of draw) assert.ok(drawersCalled(readFileSync(join(ROOT, f), "utf8"), names).length, `${f} draws nothing: a plain *.test.mjs`);
});
