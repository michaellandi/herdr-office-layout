#!/usr/bin/env node
// Runs every check the way CI does, then the node:test suite in scripts/tests/.
//
//   node scripts/test.mjs                    syntax, every scripts/check-*, and scripts/tests/
//   node scripts/test.mjs --coverage         the same, with a per-module coverage table for mods/,
//                                            failing when a module drops under scripts/tests/coverage.json
//   node scripts/test.mjs --update-coverage  as --coverage, then raises the minimums to what was
//                                            measured (never lowers one) and writes the file
//   Draw tests (scripts/tests/**/*.draw.test.mjs) draw the office's views and run
//   their handlers; they run in a pass of their own, never under coverage.
//   node scripts/test.mjs --only=TEXT        while you work: the syntax pass, then only the checks and
//                                            test files whose path contains TEXT (repeat to add more).
//                                            A partial run; run the whole thing before a PR.
//
// The checks run at the same time as the suite; each check's output is printed
// in one piece when the suite is done, in file order. Every step prints its time.
//
// Needs node 22: the checks use --experimental-default-type=module, which later
// versions reject. No dependencies. See docs/testing.md.
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, appendFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const THRESHOLDS = "scripts/tests/coverage.json";
const MODULE_FLAG = "--experimental-default-type=module";

// --- Arguments -------------------------------------------------------------

export function parseArgs(argv) {
  const opts = { coverage: false, update: false, help: false };
  const only = [];
  for (const a of argv) {
    if (a.startsWith("--only=") && a.length > 7) only.push(a.slice(7));
    else if (a === "--coverage") opts.coverage = true;
    else if (a === "--update-coverage") opts.coverage = opts.update = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else throw new Error(`unknown argument: ${a} (try --help)`);
  }
  // A coverage run is judged against every module's minimum, so it is always whole.
  if (only.length && opts.coverage && !opts.help) throw new Error("--only cannot go with --coverage or --update-coverage: coverage needs the whole suite");
  if (only.length) opts.only = only;
  return opts;
}

// The items whose path contains one of the --only texts; all of them without any.
export function pick(files, only) {
  return only && only.length ? files.filter((f) => only.some((o) => f.includes(o))) : files;
}

// The checks need node 22 (see the top of this file). Returns an error text or null.
export function nodeProblem(version = process.versions.node) {
  const major = Number(String(version).split(".")[0]);
  return major === 22 ? null : `scripts/test.mjs needs node 22 (this is ${version}): the checks use ${MODULE_FLAG}, which node 23 and later reject`;
}

// --- What to run -----------------------------------------------------------

// Every scripts/check-* file, sorted, with the command CI runs it with: a shell
// script with sh, a file that uses node:test with node --test, any other with node.
export function checkCommands(root = ROOT, node = process.execPath) {
  const dir = join(root, "scripts");
  return readdirSync(dir)
    .filter((f) => /^check-.+\.(js|mjs|sh)$/.test(f))
    .sort()
    .map((f) => {
      const file = `scripts/${f}`;
      if (f.endsWith(".sh")) return { file, kind: "sh", cmd: ["sh", file] };
      const src = readFileSync(join(dir, f), "utf8");
      const usesTest = /from\s+["']node:test["']/.test(src);
      return usesTest
        ? { file, kind: "node:test", cmd: [node, "--test", MODULE_FLAG, file] }
        : { file, kind: "script", cmd: [node, MODULE_FLAG, file] };
    });
}

// The suite's files: scripts/tests/**/*.test.mjs, sorted, relative to the root.
export function testFiles(root = ROOT) {
  const base = join(root, "scripts", "tests");
  if (!existsSync(base)) return [];
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".test.mjs")) out.push(relative(root, p).split(sep).join("/"));
    }
  };
  walk(base);
  return out;
}

// Draw tests draw the floor's views for real (the floor, the card, the Agent
// Graph: src/draw.js and src/graph.js) through the host stand-in and call their
// handlers. They run in their own pass without coverage: drawing runs many
// functions of those big modules once each, and the branches of every function
// run are counted, so their branch percent would drop as more of them is
// proved. A draw test is named *.draw.test.mjs.
export const DRAW_SUFFIX = ".draw.test.mjs";
export const isDrawTest = (file) => String(file).endsWith(DRAW_SUFFIX);
// The suite split into the coverage pass and the draw pass, each in order.
export function splitDraw(files) {
  return { covered: files.filter((f) => !isDrawTest(f)), draw: files.filter(isDrawTest) };
}
// The view drawers of src/draw.js and src/graph.js: their exported functions
// named draw..., plus cardOverlay and withFloorKeys.
export function drawerNames(root = ROOT) {
  const names = new Set();
  for (const f of ["mods/office/src/draw.js", "mods/office/src/graph.js"]) {
    const p = join(root, f);
    if (!existsSync(p)) continue;
    for (const m of readFileSync(p, "utf8").matchAll(/^export function (\w+)/gm)) if (/^draw[A-Z]/.test(m[1]) || m[1] === "cardOverlay" || m[1] === "withFloorKeys") names.add(m[1]);
  }
  return names;
}
// The drawers a test's source calls (name( or X.name().
export function drawersCalled(src, names) {
  return [...names].filter((n) => new RegExp(`(^|[^\\w$])${n}\\s*\\(`).test(String(src))).sort();
}

// Every module under mods/ (.js and .mjs in each mod, its subfolders too, such
// as src/ or mcp/), sorted, relative to the root. A mod's themes/ folder is data
// (a theme's own files), never a module, and is left out.
export function modFiles(root = ROOT) {
  const out = [];
  const mods = join(root, "mods");
  const walk = (dir, rel, top) => {
    for (const f of readdirSync(dir).sort()) {
      const full = join(dir, f);
      if (statSync(full).isDirectory()) {
        if (!(top && f === "themes") && f !== "node_modules" && !f.startsWith(".")) walk(full, `${rel}/${f}`, false);
      } else if (/\.(js|mjs)$/.test(f)) out.push(`${rel}/${f}`);
    }
  };
  for (const mod of readdirSync(mods).sort()) {
    const dir = join(mods, mod);
    if (statSync(dir).isDirectory()) walk(dir, `mods/${mod}`, true);
  }
  return out.sort();
}

// --- Coverage --------------------------------------------------------------

// lcov text -> Map(path relative to root -> { lf, lh, brf, brh }). Records for
// files outside the root are kept with their absolute path.
export function parseLcov(text, root = ROOT) {
  const out = new Map();
  let cur = null;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("SF:")) {
      const abs = line.slice(3);
      const rel = relative(root, abs).split(sep).join("/");
      const key = rel.startsWith("..") ? abs : rel;
      cur = out.get(key) || { lf: 0, lh: 0, brf: 0, brh: 0 };
      out.set(key, cur);
    } else if (cur && /^(LF|LH|BRF|BRH):\d+$/.test(line)) {
      const [k, v] = line.split(":");
      cur[k.toLowerCase()] += Number(v);
    } else if (line === "end_of_record") cur = null;
  }
  return out;
}

// One decimal, rounded down, so a stored minimum is never above what was measured.
export const floor1 = (x) => Math.floor(x * 10 + 1e-9) / 10;
const pct = (hit, found) => (found ? (hit * 100) / found : 100);

// One row per module: measured lines and branches (null when no test loaded it).
export function coverageRows(modules, lcov) {
  return modules.map((file) => {
    const r = lcov.get(file);
    if (!r) return { file, loaded: false, lines: null, branches: null };
    return { file, loaded: true, lines: floor1(pct(r.lh, r.lf)), branches: floor1(pct(r.brh, r.brf)), raw: r };
  });
}

// When node merges V8 coverage from several processes (a test that spawns
// office-say or the MCP server), the number of branches found can differ by one
// from run to run for the same branches hit: an uncovered range is sometimes
// counted as two. So a branch minimum is met when it would be with up to this
// many branches fewer found. Branches hit get no slack, and lines none.
export const BRANCH_SLACK = 1;

// A row's branch percent with the slack above, for comparing with a minimum.
const branchesWithSlack = (row) => {
  if (!row.raw) return row.branches;
  const { brh, brf } = row.raw;
  if (!brf) return row.branches;
  return Math.max(row.branches, floor1(pct(brh, Math.max(brh, brf - BRANCH_SLACK, 1))));
};

// Rows that fall under their minimum. A module no test loads counts as 0.
export function underThreshold(rows, thresholds) {
  const mins = (thresholds && thresholds.modules) || {};
  const out = [];
  for (const row of rows) {
    const min = mins[row.file];
    if (!min) continue;
    for (const k of ["lines", "branches"]) {
      if (typeof min[k] !== "number") continue;
      const got = row.loaded ? row[k] : 0;
      const judged = !row.loaded ? 0 : k === "branches" ? branchesWithSlack(row) : got;
      if (judged < min[k]) out.push({ file: row.file, kind: k, got, min: min[k] });
    }
  }
  return out;
}

// The minimums raised to what was measured; never lowered, and kept for
// modules that are gone so a rename is noticed in review.
export function ratchet(thresholds, rows) {
  const mods = { ...((thresholds && thresholds.modules) || {}) };
  for (const row of rows) {
    const old = mods[row.file] || { lines: 0, branches: 0 };
    const lines = row.loaded ? row.lines : 0;
    const branches = row.loaded ? row.branches : 0;
    mods[row.file] = { lines: Math.max(old.lines || 0, lines), branches: Math.max(old.branches || 0, branches) };
  }
  const sorted = Object.fromEntries(Object.keys(mods).sort().map((k) => [k, mods[k]]));
  return {
    about: "Per-module minimum line and branch coverage (percent) for node scripts/test.mjs --coverage. Raise with --update-coverage; never lower by hand.",
    modules: sorted,
  };
}

// The minimums with a 0/0 entry for each module that has none yet, so a new
// module passes the "every module has a minimum" test in the --update-coverage
// run that then raises it to what was measured. Existing entries are kept.
export function withNewModules(thresholds, modules) {
  const mods = { ...((thresholds && thresholds.modules) || {}) };
  let added = 0;
  for (const f of modules) if (!mods[f]) { mods[f] = { lines: 0, branches: 0 }; added += 1; }
  return { added, thresholds: { ...(thresholds || {}), modules: Object.fromEntries(Object.keys(mods).sort().map((k) => [k, mods[k]])) } };
}

// A markdown table (it reads fine in a terminal too): the measured numbers, the
// minimums, and a mark on the rows that fail. Ends with a total over loaded modules.
export function coverageTable(rows, thresholds) {
  const mins = (thresholds && thresholds.modules) || {};
  const bad = new Set(underThreshold(rows, thresholds).map((f) => f.file));
  const fmt = (v) => (v == null ? "-" : v.toFixed(1));
  const lines = [
    "| Module | Lines % | Branches % | Min lines | Min branches | |",
    "| --- | ---: | ---: | ---: | ---: | --- |",
  ];
  let lf = 0, lh = 0, brf = 0, brh = 0;
  for (const row of rows) {
    const min = mins[row.file];
    const mark = bad.has(row.file) ? "FAIL" : row.loaded ? "" : "not loaded";
    lines.push(`| ${row.file} | ${fmt(row.lines)} | ${fmt(row.branches)} | ${fmt(min ? min.lines : null)} | ${fmt(min ? min.branches : null)} | ${mark} |`);
    if (row.raw) { lf += row.raw.lf; lh += row.raw.lh; brf += row.raw.brf; brh += row.raw.brh; }
  }
  const loaded = rows.filter((r) => r.loaded).length;
  lines.push(`| **all loaded (${loaded} of ${rows.length})** | ${fmt(floor1(pct(lh, lf)))} | ${fmt(floor1(pct(brh, brf)))} | | | |`);
  return lines.join("\n");
}

// --- Running ---------------------------------------------------------------

const shown = (cmd) => cmd.map((c) => (c === process.execPath ? "node" : c)).join(" ");
const secs = (ms) => `${(ms / 1000).toFixed(1)} s`;

// Runs a command. With live, its output goes straight to this terminal; without,
// it is kept and returned, to be printed in one piece. Resolves { ok, out, ms }.
function run(cmd, live) {
  return new Promise((done) => {
    const t0 = Date.now();
    let out = "";
    const p = spawn(cmd[0], cmd.slice(1), { cwd: ROOT, stdio: live ? "inherit" : ["ignore", "pipe", "pipe"] });
    if (!live) { p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d)); }
    p.on("error", (e) => (out += `${e.message}\n`));
    p.on("close", (code) => done({ ok: code === 0, out, ms: Date.now() - t0 }));
  });
}

// node --check on every mod file, a few at a time. Returns the files that fail.
async function syntaxFailures(files) {
  const bad = [];
  let next = 0;
  const one = () => new Promise((done) => {
    const f = files[next++];
    if (!f) return done(false);
    const p = spawn(process.execPath, ["--check", f], { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => { if (code !== 0) bad.push({ f, err }); done(true); });
  });
  const worker = async () => { while (await one()); };
  await Promise.all(Array.from({ length: 8 }, worker));
  return bad;
}

async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  if (opts.help) {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1).filter((l, i, a) => a.slice(0, i + 1).every((x) => x.startsWith("//"))).join("\n").replace(/^\/\/ ?/gm, ""));
    return;
  }
  const problem = nodeProblem();
  if (problem) { console.error(problem); process.exit(2); }
  // No test asks a real kiro-cli for its sessions: a Kiro hire in a test that
  // names no kiro-cli of its own would run the one on PATH where there is one
  // (a developer's computer) and find none on CI, so kiro-session.mjs took
  // different branches on each. A kiro-cli that is not there, the same on both;
  // a test that wants one sets OFFICE_KIRO_BIN, or puts one on PATH and deletes it.
  process.env.OFFICE_KIRO_BIN ??= join(tmpdir(), "hol-no-kiro-cli", "kiro-cli");

  const failed = [];
  const t0 = Date.now();
  console.log("=== Syntax of every mod file");
  const mods = modFiles();
  const bad = await syntaxFailures(mods);
  for (const b of bad) console.error(`${b.f}:\n${b.err}`);
  console.log(`${mods.length - bad.length} of ${mods.length} parse (${secs(Date.now() - t0)})`);
  if (bad.length) failed.push("syntax");

  const checks = checkCommands().filter((c) => pick([c.file], opts.only).length);
  const { covered: tests, draw: drawTests } = splitDraw(pick(testFiles(), opts.only));
  if (opts.only) console.log(`\n--only ${opts.only.join(", ")}: ${checks.length} check(s) and ${tests.length + drawTests.length} test file(s). A partial run.`);
  // The checks start now, beside the suite, and are printed when it is done.
  // With coverage, the node checks run inside the one covered node --test run
  // below (the same files and flags), so they are not run twice.
  const side = checks.filter((c) => !opts.coverage || c.kind === "sh").map((c) => ({ c, r: run(c.cmd, false) }));

  if (!opts.coverage) {
    if (tests.length) {
      const cmd = [process.execPath, "--test", MODULE_FLAG, ...tests];
      console.log(`\n=== scripts/tests/ (${side.length} check(s) running beside it)\n$ ${shown(cmd)}`);
      const r = await run(cmd, true);
      console.log(`=== scripts/tests/: ${r.ok ? "passed" : "FAILED"} (${secs(r.ms)})`);
      if (!r.ok) failed.push("scripts/tests/");
    }
  } else {
    const thresholdPath = join(ROOT, THRESHOLDS);
    if (opts.update) {
      const before = existsSync(thresholdPath) ? JSON.parse(readFileSync(thresholdPath, "utf8")) : { modules: {} };
      const { added, thresholds: seeded } = withNewModules(before, mods);
      if (added) {
        mkdirSync(dirname(thresholdPath), { recursive: true });
        writeFileSync(thresholdPath, JSON.stringify(seeded, null, 2) + "\n");
        console.log(`\n${THRESHOLDS}: ${added} new module(s) start at 0`);
      }
    }
    const tmp = mkdtempSync(join(tmpdir(), "office-cov-"));
    try {
      const lcovFile = join(tmp, "lcov.info");
      const files = [...checks.filter((c) => c.kind !== "sh").map((c) => c.file), ...tests];
      const cmd = [
        process.execPath, "--test", MODULE_FLAG, "--experimental-test-coverage", "--test-coverage-include=mods/**",
        "--test-reporter=spec", "--test-reporter-destination=stdout",
        "--test-reporter=lcov", `--test-reporter-destination=${lcovFile}`,
        ...files,
      ];
      console.log(`\n=== checks and scripts/tests/, with coverage (${side.length} check(s) running beside it)\n$ ${shown(cmd)}`);
      const r = await run(cmd, true);
      console.log(`=== checks and scripts/tests/, with coverage: ${r.ok ? "passed" : "FAILED"} (${secs(r.ms)})`);
      const ok = r.ok;
      if (!ok) failed.push("tests (coverage run)");
      const lcov = existsSync(lcovFile) ? parseLcov(readFileSync(lcovFile, "utf8")) : new Map();
      const rows = coverageRows(mods, lcov);
      let thresholds = existsSync(thresholdPath) ? JSON.parse(readFileSync(thresholdPath, "utf8")) : { modules: {} };
      if (opts.update && ok) {
        thresholds = ratchet(thresholds, rows);
        mkdirSync(dirname(thresholdPath), { recursive: true });
        writeFileSync(thresholdPath, JSON.stringify(thresholds, null, 2) + "\n");
        console.log(`\nwrote ${THRESHOLDS}`);
      }
      const table = coverageTable(rows, thresholds);
      console.log(`\n=== Coverage of mods/ (minimums from ${THRESHOLDS})\n${table}`);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Coverage of mods/\n\n${table}\n`);
      const under = underThreshold(rows, thresholds);
      for (const u of under) console.error(`coverage: ${u.file} ${u.kind} ${u.got.toFixed(1)}% is under its minimum ${u.min.toFixed(1)}%`);
      if (under.length) failed.push("coverage minimums");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  // The draw tests, in every run, never under coverage (DRAW_SUFFIX says why).
  if (drawTests.length) {
    const cmd = [process.execPath, "--test", MODULE_FLAG, ...drawTests];
    console.log(`\n=== draw tests (*${DRAW_SUFFIX}), outside coverage\n$ ${shown(cmd)}`);
    const r = await run(cmd, true);
    console.log(`=== draw tests, outside coverage: ${r.ok ? "passed" : "FAILED"} (${secs(r.ms)})`);
    if (!r.ok) failed.push("draw tests");
  }

  for (const { c, r } of side) {
    const res = await r;
    console.log(`\n=== ${c.file}\n$ ${shown(c.cmd)}`);
    process.stdout.write(res.out);
    console.log(`=== ${c.file}: ${res.ok ? "passed" : "FAILED"} (${secs(res.ms)})`);
    if (!res.ok) failed.push(c.file);
  }
  console.log(`\ntotal ${secs(Date.now() - t0)}`);

  if (failed.length) {
    console.error(`\nFAILED: ${failed.join(", ")}`);
    process.exit(1);
  }
  console.log(opts.only ? `\npassed, but only --only ${opts.only.join(", ")}: run the whole thing before a PR` : "\nall checks passed");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
