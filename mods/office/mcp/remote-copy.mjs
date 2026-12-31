// The office's copy on another machine, made from the files on disk (the
// floor runs `office-say remote-copy MACHINE NODE ROOT`, so this file is read
// from disk each time too, never from an office that has not reloaded).
//
//   1. The files: what the remote programs import, followed from the files
//      themselves (remote.js copyFiles), and their stamp (version and hash).
//   2. What the machine has (CHECK_SCRIPT): nothing to do when its stamp and
//      "current" match and no file is missing; a missing file under a
//      matching stamp is copied again.
//   3. The copy goes into a staging folder beside the others, is checked there
//      (VERIFY_SCRIPT: sizes, every import resolving inside it, office-say
//      help), and only then takes the version folder's place (SWAP_SCRIPT),
//      after which the stable launcher and "current" are written. A copy that
//      fails on the way leaves the old one in use, and its staging folder is
//      removed.
//
// Prints one JSON line: { state: "ok", version, stamp, copied, had } or
// { state: "error", error, stamp }.

import { readFileSync, existsSync, statSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hcRun } from "./office-core.mjs";
import {
  copyFiles, copyVersion, stampOf, STABLE_LAUNCHER, CHECK_SCRIPT, parseCheck, needsCopy, nothingThere, VERIFY_SCRIPT, RESOLVE_JS, SWAP_SCRIPT,
} from "../src/remote.js";

export const MOD_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const LAUNCHERS = ["office-say", "claude-resume", "node-path"];

// The files, their version and stamp, from `dir` as it is on disk now.
export function copyPlan(dir = MOD_DIR) {
  const read = (f) => {
    const p = join(dir, f);
    try {
      return existsSync(p) && statSync(p).isFile() ? readFileSync(p, "utf8") : null;
    } catch {
      return null;
    }
  };
  const { files, missing, outside } = copyFiles(read);
  if (missing.length || outside.length) return { error: `the office files here are incomplete: ${[...missing.map((f) => `no ${f}`), ...outside].join(", ")}` };
  const hash = createHash("sha256");
  const sizes = {};
  for (const f of files) {
    const buf = readFileSync(join(dir, f));
    sizes[f] = buf.length;
    hash.update(`${f}\n${buf.length}\n`).update(buf);
  }
  let v = "0";
  try {
    v = String(JSON.parse(readFileSync(join(dir, "mod.json"), "utf8")).version || "0");
  } catch {
    v = "0";
  }
  const version = copyVersion(v.replace(/[^0-9A-Za-z._-]/g, "") || "0");
  return { dir, files, sizes, version, stamp: stampOf(version, hash.digest("hex").slice(0, 12)) };
}

const ran = (r) => !!r && r.status === 0;
const why = (r, what) => `${what}: ${String((r && (r.stderr || r.stdout)) || "no answer").trim().split("\n").pop().slice(0, 160)}`;

export function remoteCopy({ machine, node, root, dir = MOD_DIR, run = hcRun }) {
  const plan = copyPlan(dir);
  if (plan.error) return { state: "error", error: plan.error };
  const { files, sizes, version, stamp } = plan;
  const exec = (argv, opts = {}) => run(["exec", "--on", machine, "--", ...argv], { timeout: 60000, ...opts });
  const write = (path, text) => run(["file", "write", "--on", machine, path], { input: text, timeout: 60000 });
  const asked = exec(["sh", "-c", CHECK_SCRIPT, "office-check", root, version, ...files]);
  if (!ran(asked)) return { state: "error", error: why(asked, "could not ask the machine"), stamp };
  const have = parseCheck(asked.stdout);
  const had = nothingThere(have) ? "none" : have.missing.length && have.stamp === stamp ? "partial" : have.stamp === stamp ? "ok" : "old";
  if (!needsCopy(have, stamp, version)) return { state: "ok", version, stamp, copied: false, had };
  const stage = `${root}/.stage-${version}-${randomBytes(4).toString("hex")}`;
  const office = `${stage}/mods/office`;
  const fail = (error) => {
    exec(["rm", "-rf", stage]);
    return { state: "error", error, stamp, had };
  };
  for (const f of files) {
    const r = write(`${office}/${f}`, readFileSync(join(dir, f)));
    if (!ran(r)) return fail(why(r, `could not write ${f}`));
  }
  for (const [path, text] of [[`${office}/.node`, `${node}\n`], [`${stage}/.stamp`, `${stamp}\n`]]) {
    const r = write(path, text);
    if (!ran(r)) return fail(why(r, `could not write ${path.split("/").pop()}`));
  }
  const modes = exec(["chmod", "755", ...LAUNCHERS.filter((f) => files.includes(f)).map((f) => `${office}/${f}`)]);
  if (!ran(modes)) return fail(why(modes, "could not make the launchers executable"));
  const checked = exec(["sh", "-c", VERIFY_SCRIPT, "office-verify", office, node, RESOLVE_JS, ...files.map((f) => `${f}:${sizes[f]}`)]);
  if (!ran(checked)) return fail(why(checked, "the new copy did not check out"));
  const swapped = exec(["sh", "-c", SWAP_SCRIPT, "office-swap", root, version, stage]);
  if (!ran(swapped)) return fail(why(swapped, "could not put the new copy in place"));
  // Only now does anything use it: the stable launcher, then "current".
  for (const [path, text] of [[`${root}/office-say`, STABLE_LAUNCHER], [`${root}/current`, `${version}\n`]]) {
    const r = write(path, text);
    if (!ran(r)) return { state: "error", error: why(r, `could not write ${path.split("/").pop()}`), stamp, had };
  }
  const exe = exec(["chmod", "755", `${root}/office-say`]);
  if (!ran(exe)) return { state: "error", error: why(exe, "could not make the launcher executable"), stamp, had };
  return { state: "ok", version, stamp, copied: true, had };
}
