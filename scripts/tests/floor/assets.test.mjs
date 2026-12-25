// Every picture the office names exists. Herdr resolves svg() and image()
// paths against the app home (never the file that asks), and a path to a file
// that is not there draws nothing, with no error in `herdr-app status`. So a
// renamed or moved picture is only caught here:
// - every "mods/office/....svg" written in a module (svg(), image(), icon: ...);
// - every stock picture theme.js art() is asked for (each look in each pose,
//   coffee, shelf), resolved through art() itself, with no theme set;
// - every picture a shipped theme lists in its own folder.
// A stock picture that nothing names is reported, not failed (couch.svg: the
// couch is drawn from shapes in the same colours).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { art } from "../../../mods/office/src/theme.js";
import { CAST } from "../../../mods/office/src/identity.js";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const MOD = join(ROOT, "mods/office");
// The poses a look is drawn in (draw.js, graph.js): sitting, typing, dozing, a raised hand, waving.
export const POSES = ["sit", "type", "doze", "hand", "wave"];
// Stock pictures art() is asked for by a fixed name; theme-only ones
// (backdrop, chair, viewscreen, tactical-bank) are asked for only after hasArt().
export const STOCK_ART = ["coffee", "shelf"];

// Every file under a folder, leaving out themes/ (each theme is checked on its own).
const walk = (dir) => readdirSync(dir).flatMap((f) => {
  const full = join(dir, f);
  if (!statSync(full).isDirectory()) return [full];
  return f === "themes" ? [] : walk(full);
});

// Every app-home picture path written in the given modules, with where.
export function namedPaths(files) {
  const out = [];
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(/["'`](mods\/office\/[A-Za-z0-9_./-]+\.svg)["'`]/g)) out.push({ path: m[1], in: relative(ROOT, f) });
  }
  return out;
}

const code = walk(MOD).filter((f) => /\.m?js$/.test(f));
const castIds = CAST.map((c) => (typeof c === "string" ? c : c.id));
const stockNames = [...castIds.flatMap((id) => POSES.map((p) => `${id}-${p}`)), ...STOCK_ART];

test("every picture path written in a module is a file", () => {
  const named = namedPaths(code);
  assert.ok(named.length > 20, "the modules name their icons");
  const missing = named.filter((n) => !existsSync(join(ROOT, n.path))).map((n) => `${n.in}: ${n.path}`);
  assert.deepEqual(missing, []);
});

test("every stock picture art() is asked for resolves to a file", () => {
  assert.equal(castIds.length, 7);
  const missing = stockNames.map((n) => [n, art(n)]).filter(([, p]) => !existsSync(join(ROOT, p))).map(([n, p]) => `art("${n}") -> ${p}`);
  assert.deepEqual(missing, []);
});

test("every picture a shipped theme lists is in its folder", () => {
  const themes = join(MOD, "themes");
  const missing = [];
  for (const id of readdirSync(themes).filter((d) => existsSync(join(themes, d, "theme.json")))) {
    const t = JSON.parse(readFileSync(join(themes, id, "theme.json"), "utf8"));
    for (const a of t.assets || []) if (!String(a).includes("*") && !existsSync(join(themes, id, `${a}.svg`))) missing.push(`${id}: ${a}.svg`);
  }
  assert.deepEqual(missing, []);
});

test("stock pictures nothing names are listed (a note, not a failure)", (t) => {
  const named = new Set([...namedPaths(code).map((n) => n.path), ...stockNames.map((n) => art(n))]);
  const orphans = walk(MOD).filter((f) => f.endsWith(".svg")).map((f) => relative(ROOT, f)).filter((p) => !named.has(p));
  if (orphans.length) t.diagnostic(`not named by any module (kept, check after a rename): ${orphans.join(", ")}`);
  assert.ok(orphans.length < 5, `too many unnamed pictures: ${orphans.join(", ")}`);
});
