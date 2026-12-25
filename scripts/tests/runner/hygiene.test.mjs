// Repo hygiene: nothing personal or secret in any tracked file, PNGs carry no
// metadata, every mod file parses, every shipped theme and layout is valid,
// and the mod's version matches the changelog. The scanners match shapes only:
// the shapes they must catch are built from pieces in fixtures.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, SHAPES, SAFE, makePng, PNG_SIGNATURE } from "./fixtures.mjs";
import { modFiles } from "../../test.mjs";
import { cleanTheme, COLOR_KEYS, STATUS_KEYS } from "../../../mods/office/src/theme.js";
import { CAST } from "../../../mods/office/src/identity.js";
import { FRONT_ROLES, WALL_ROLES } from "../../../mods/office/src/place.js";

// --- Scanners --------------------------------------------------------------

// An absolute home folder: a name under the root's Users or home folder, or
// under a Windows drive's Users folder. Only the invented "you" is allowed. Not
// a match when glued to something before it (a shell variable, "~", a URL host).
// A dot that ends a sentence is not part of the name.
const HOME_RE = /(?<![\w$}~./\\-])(\/(?:Users|home)\/)([A-Za-z0-9._-]+)/g;
const WIN_HOME_RE = /\b[A-Za-z]:\\\\?Users\\\\?([^\\\s"'`]+)/g;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
const EMAIL_OK = (domain) => /^(?:.+\.)?example\.com$/i.test(domain) || /^(?:users\.)?noreply\.github\.com$/i.test(domain);
// GitHub's shared SSH user, as in a remote URL (git@github.com:owner/repo.git): no one's email.
const NOT_EMAIL = ["git@github.com"];
const KEY_RES = [
  ["AWS access key id", /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|AIPA)[A-Z0-9]{16}\b/g],
  ["AWS secret key", /aws_secret_access_key\s*[=:]\s*["']?[A-Za-z0-9/+]{40}\b/gi],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g],
  ["GitHub fine-grained token", /\bgithub_pat_[A-Za-z0-9_]{50,}\b/g],
  ["Slack token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ["Slack app token", /\bxapp-\d-[A-Za-z0-9-]{10,}/g],
  ["Slack webhook", /hooks\.slack\.com\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]+/g],
  ["private key block", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g],
];

// Placeholders the older check files already use. Each is invented and
// allowed only in the file it is in today, so a new one anywhere still fails.
// New tests use the home folders named "you". Built from pieces so this file
// does not hold the shapes it looks for.
const MAC = "/Us" + "ers/", LINUX = "/ho" + "me/", AT_B = "a" + "@" + "b.com";
const LEGACY = {
  "scripts/check-logic.js": [MAC + "secret-name", LINUX + "remote", LINUX + "me", MAC + "youx", LINUX + "x", AT_B],
  "scripts/check-mcp.js": [LINUX + "ben"],
  "scripts/check-process.js": [MAC + "someone"],
  "mods/office/src/threads.js": [AT_B],
};

// Every finding in a text: [{ kind, match, line }].
export function scanText(text) {
  const out = [];
  const lineOf = (i) => text.slice(0, i).split("\n").length;
  for (const m of text.matchAll(HOME_RE)) {
    const name = m[2].replace(/\.+$/, "");
    if (name && name !== "you") out.push({ kind: "home path", match: m[1] + name, line: lineOf(m.index) });
  }
  for (const m of text.matchAll(WIN_HOME_RE)) {
    const name = m[1].replace(/\.+$/, "");
    if (name && name !== "you") out.push({ kind: "home path", match: m[0].replace(/\.+$/, ""), line: lineOf(m.index) });
  }
  for (const m of text.matchAll(EMAIL_RE)) if (!EMAIL_OK(m[1]) && !NOT_EMAIL.includes(m[0].toLowerCase())) out.push({ kind: "email", match: m[0], line: lineOf(m.index) });
  for (const [kind, re] of KEY_RES) for (const m of text.matchAll(re)) out.push({ kind, match: m[0].slice(0, 12) + "…", line: lineOf(m.index) });
  return out;
}

// A PNG's chunk types, in order. Throws on a file that is not a whole PNG.
export function pngChunks(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error("no PNG signature");
  const types = [];
  let i = 8;
  while (i < buf.length) {
    if (i + 12 > buf.length) throw new Error("truncated chunk");
    const len = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) throw new Error(`bad chunk type at ${i}`);
    if (i + 12 + len > buf.length) throw new Error(`chunk ${type} runs past the end`);
    types.push(type);
    i += 12 + len;
  }
  if (types[0] !== "IHDR" || types[types.length - 1] !== "IEND") throw new Error("IHDR must be first and IEND last");
  return types;
}
const METADATA_CHUNKS = ["tEXt", "iTXt", "zTXt", "eXIf"];

// --- What is tracked -------------------------------------------------------

// The tracked files (git ls-files), or every file under the root outside .git
// and node_modules when this is not a git checkout.
function trackedFiles() {
  const r = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
  if (r.status === 0 && r.stdout) return r.stdout.split("\0").filter(Boolean).filter((f) => existsSync(join(ROOT, f)));
  const out = [];
  const walk = (rel) => {
    for (const name of readdirSync(join(ROOT, rel))) {
      if (name === ".git" || name === "node_modules") continue;
      const p = rel ? `${rel}/${name}` : name;
      if (statSync(join(ROOT, p)).isDirectory()) walk(p); else out.push(p);
    }
  };
  walk("");
  return out;
}
const FILES = trackedFiles();
const isBinary = (buf) => buf.subarray(0, 8000).includes(0);

// --- The scanners themselves -----------------------------------------------

test("the scanner catches every shape it is for", () => {
  for (const [name, shape] of Object.entries(SHAPES)) {
    const found = scanText(`before ${shape} after\n`);
    assert.ok(found.length >= 1, `${name} was not caught`);
  }
});

test("the scanner leaves look-alikes alone", () => {
  for (const text of SAFE) assert.deepEqual(scanText(text), [], text);
  assert.deepEqual(scanText(""), []);
  assert.equal(scanText("zed" + "@github.com").length, 1, "only GitHub's SSH user is not an email, not every address there");
});

test("a home path is caught by name, not by prefix", () => {
  const y = "/Users/you";
  assert.deepEqual(scanText(`${y}/a`), []);
  assert.equal(scanText(`${y}x/a`).length, 1, "youx is not you");
  assert.equal(scanText(`"${"/ho" + "me/"}ada"`).length, 1, "a quoted path counts");
  assert.equal(scanText(`(${"/Us" + "ers/"}bo)`).length, 1, "a path in brackets counts");
  assert.deepEqual(scanText(`Use ${"/ho" + "me/"}you.`), [], "a full stop after you is not part of the name");
  assert.deepEqual(scanText(`C:${"\\"}Users${"\\"}you.`), []);
  assert.deepEqual(scanText(`Ask ${"/Us" + "ers/"}zed.`).map((f) => f.match), [`${"/Us" + "ers/"}zed`], "the dot is dropped, the name still caught");
  assert.deepEqual(scanText(`${"/Us" + "ers/"}zed.notes`).map((f) => f.match), [`${"/Us" + "ers/"}zed.notes`], "a dot inside a name stays");
});

// The guard's own files are scanned whether or not git tracks them yet, so a
// shape written into them fails before the commit, not after.
test("the runner area's own files hold none of the shapes they look for", () => {
  const dir = join(ROOT, "scripts/tests/runner");
  const problems = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".mjs"))) {
    for (const p of scanText(readFileSync(join(dir, f), "utf8"))) problems.push(`${f}:${p.line}: ${p.kind} ${p.match}`);
  }
  for (const f of ["scripts/test.mjs", "docs/testing.md"]) {
    for (const p of scanText(readFileSync(join(ROOT, f), "utf8"))) problems.push(`${f}:${p.line}: ${p.kind} ${p.match}`);
  }
  assert.deepEqual(problems, []);
});

test("the scanner reports the line a finding is on", () => {
  const found = scanText(`one\ntwo\n${SHAPES.email}\n`);
  assert.deepEqual(found.map((f) => [f.kind, f.line]), [["email", 3]]);
});

test("the PNG reader finds metadata chunks and refuses broken files", () => {
  assert.deepEqual(pngChunks(makePng()), ["IHDR", "IDAT", "IEND"]);
  for (const type of METADATA_CHUNKS) {
    const types = pngChunks(makePng([[type, "Comment\0made up"]]));
    assert.ok(types.includes(type), type);
  }
  const whole = makePng();
  assert.throws(() => pngChunks(whole.subarray(0, whole.length - 3)), /truncated|past the end/);
  assert.throws(() => pngChunks(Buffer.from("not a png")), /signature/);
  assert.throws(() => pngChunks(Buffer.concat([PNG_SIGNATURE])), /IHDR/);
});

// --- The tree ---------------------------------------------------------------

test("tracked files are found", () => {
  assert.ok(FILES.length > 50, `only ${FILES.length} files`);
  for (const f of ["README.md", "mods/office/mod.json", "layouts/office.json"]) assert.ok(FILES.includes(f), f);
});

test("no tracked file has a home path, a real email, a key or a private key", () => {
  const problems = [];
  for (const f of FILES) {
    const buf = readFileSync(join(ROOT, f));
    if (isBinary(buf)) continue;
    const allowed = LEGACY[f] || [];
    for (const p of scanText(buf.toString("utf8"))) {
      if (allowed.includes(p.match)) continue;
      problems.push(`${f}:${p.line}: ${p.kind} ${p.match}`);
    }
  }
  assert.deepEqual(problems, [], "use /Users/you, /home/you and someone@example.com in fixtures");
});

test("the legacy placeholders are still where the allowlist says (drop them when they go)", () => {
  const stale = [];
  for (const [f, list] of Object.entries(LEGACY)) {
    const text = existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : "";
    for (const s of list) if (!text.includes(s)) stale.push(`${f}: ${s}`);
  }
  assert.deepEqual(stale, []);
});

test("no tracked PNG carries text or EXIF metadata", () => {
  const pngs = FILES.filter((f) => readFileSync(join(ROOT, f)).subarray(0, 8).equals(PNG_SIGNATURE));
  assert.ok(pngs.length > 0, "there are PNGs to check");
  const problems = [];
  for (const f of pngs) {
    let types;
    try { types = pngChunks(readFileSync(join(ROOT, f))); } catch (e) { problems.push(`${f}: ${e.message}`); continue; }
    const meta = types.filter((t) => METADATA_CHUNKS.includes(t));
    if (meta.length) problems.push(`${f}: ${[...new Set(meta)].join(", ")}`);
  }
  assert.deepEqual(problems, [], "strip PNG metadata before committing (see docs/testing.md)");
});

// --- Mod files parse ------------------------------------------------------

// The same list scripts/test.mjs checks and measures: every mod's .js and .mjs,
// subfolders (src/, mcp/) included, themes/ left out.
const modScripts = () => modFiles(ROOT);

function run(cmd, args) {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => done({ code, err }));
  });
}

test("every .js and .mjs in mods/ parses, subfolders included", async () => {
  const files = modScripts();
  assert.ok(files.length > 30);
  const bad = [];
  for (let i = 0; i < files.length; i += 8) {
    const batch = files.slice(i, i + 8);
    const results = await Promise.all(batch.map((f) => run(process.execPath, ["--check", f])));
    results.forEach((r, k) => { if (r.code !== 0) bad.push(`${batch[k]}: ${r.err.split("\n").slice(0, 5).join(" ")}`); });
  }
  assert.deepEqual(bad, []);
});

test("the shell launchers in mods/office parse", async () => {
  for (const f of ["mods/office/office-say", "mods/office/claude-resume"]) {
    const r = await run("sh", ["-n", f]);
    assert.equal(r.code, 0, `${f}: ${r.err}`);
  }
});

// --- Themes ----------------------------------------------------------------

const THEMES = join(ROOT, "mods/office/themes");
const themeIds = readdirSync(THEMES).filter((f) => statSync(join(THEMES, f)).isDirectory()).sort();
const POSES = ["sit", "type", "wave", "hand", "doze"];
const ROLES = [...FRONT_ROLES, "tactical", ...WALL_ROLES];
// Every picture name the office may ask a theme for.
const stockSvgs = ["cast", "icons", "props"].flatMap((d) => readdirSync(join(ROOT, "mods/office/assets", d))).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
const ART_NAMES = [...new Set([
  ...stockSvgs, "backdrop", "viewscreen", "chair", "tactical-bank", "monitor", "desk", "coffee", "shelf",
  ...CAST.flatMap((c) => POSES.map((p) => `${c.id}-${p}`)),
  ...ROLES.flatMap((r) => [`desk-${r}`, `monitor-${r}`]),
])];
// The same rule theme.js builds from an `assets` entry.
const ruleOf = (pattern) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[a-z0-9-]*")}$`, "i");

test("the stock themes are there", () => {
  for (const id of ["dark", "light", "night", "retro", "starship", "cyberpunk", "holiday"]) assert.ok(themeIds.includes(id), id);
});

for (const id of themeIds) {
  test(`theme ${id}: theme.json is valid and every picture it lists exists`, () => {
    assert.match(id, /^[a-z0-9][a-z0-9_-]{0,31}$/i, "the folder name is the id");
    const dir = join(THEMES, id);
    const file = join(dir, "theme.json");
    assert.ok(existsSync(file), "has a theme.json");
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const t = cleanTheme(raw, id, `mods/office/themes/${id}`);
    assert.ok(t, "cleanTheme accepts it");
    assert.ok(typeof raw.name === "string" && raw.name.trim() && raw.name.trim().length <= 24, "a name of 1 to 24 characters");
    assert.equal(typeof raw.light, "boolean", "says whether it is light");
    // Nothing is dropped silently: every key and asset survives cleanTheme.
    assert.deepEqual(Object.keys(t.c).sort(), Object.keys(raw.colors || {}).sort(), "every color is a known key with a valid hex");
    assert.deepEqual(Object.keys(t.s).sort(), Object.keys(raw.status || {}).sort(), "every status is a known key with a valid hex");
    assert.deepEqual(t.assets, raw.assets || [], "every asset entry is a valid pattern");
    const files = new Set(readdirSync(dir).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4)));
    const used = new Set();
    for (const pattern of t.assets) {
      const rule = ruleOf(pattern);
      const wanted = ART_NAMES.filter((n) => rule.test(n));
      assert.ok(wanted.length > 0, `asset ${pattern} matches no picture the office draws`);
      // A listed name is drawn from the theme folder (theme.js art()), so each must be there.
      const missing = wanted.filter((n) => !files.has(n));
      assert.deepEqual(missing, [], `asset ${pattern} would point at missing files`);
      for (const n of wanted) used.add(n);
    }
    const orphans = [...files].filter((f) => !used.has(f));
    assert.deepEqual(orphans, [], "every SVG in the folder is one the theme lists");
    for (const f of files) {
      const svg = readFileSync(join(dir, `${f}.svg`), "utf8");
      assert.match(svg, /<svg[\s>]/, `${f}.svg is an SVG`);
      assert.match(svg.trimEnd(), /<\/svg>$/, `${f}.svg ends with </svg>`);
    }
  });
}

test("dark/theme.json lists every status key (themes/README: start there)", () => {
  const raw = JSON.parse(readFileSync(join(THEMES, "dark/theme.json"), "utf8"));
  assert.deepEqual(Object.keys(raw.status).sort(), [...STATUS_KEYS].sort());
});

test("dark/theme.json lists every color key but the accent pair (themes/README: start there)", {
  todo: "bug: mods/office/themes/README.md says dark/theme.json lists every key; it lacks aft, aftTrim and aftGlow (only Starship sets them)",
}, () => {
  const raw = JSON.parse(readFileSync(join(THEMES, "dark/theme.json"), "utf8"));
  const missing = COLOR_KEYS.filter((k) => !(k in raw.colors) && k !== "accent" && k !== "accentInk");
  assert.deepEqual(missing, []);
});

// --- Layouts ---------------------------------------------------------------

// Mods Herdr ships itself, which a layout may use without this repo having them.
const HERDR_MODS = ["files", "changes"];
const layouts = readdirSync(join(ROOT, "layouts")).filter((f) => f.endsWith(".json")).sort();

test("the stock layouts are there", () => {
  assert.ok(layouts.includes("office.json") && layouts.includes("office-demo.json"));
});

for (const name of layouts) {
  test(`layout ${name}: valid JSON, unique ids, mods and preview exist`, () => {
    const layout = JSON.parse(readFileSync(join(ROOT, "layouts", name), "utf8"));
    assert.equal(typeof layout, "object");
    const ids = [];
    const mods = new Set();
    const walk = (node, path) => {
      assert.ok(node && typeof node === "object", `${path} is an object`);
      assert.ok(["column", "row", "block", "stack"].includes(node.type), `${path} has a known type (${node.type})`);
      if (node.id !== undefined) ids.push(node.id);
      if (node.content && node.content.mod) mods.add(node.content.mod);
      if (node.children !== undefined) {
        assert.ok(Array.isArray(node.children), `${path}.children is a list`);
        node.children.forEach((c, i) => walk(c, `${path}.children[${i}]`));
      }
    };
    walk(layout, name);
    assert.equal(new Set(ids).size, ids.length, `ids are unique: ${ids.filter((x, i) => ids.indexOf(x) !== i)}`);
    for (const m of mods) assert.ok(HERDR_MODS.includes(m) || existsSync(join(ROOT, "mods", m, "main.js")), `mod ${m} is Herdr's own or has a main.js here`);
    if (layout.preview) assert.ok(existsSync(join(ROOT, layout.preview)), `preview ${layout.preview} exists`);
  });
}

// --- Versions --------------------------------------------------------------

// The first `## X.Y.Z` heading, below any `## Unreleased`.
export function topRelease(changelog) {
  for (const line of changelog.split("\n")) {
    const m = /^## (.+?)\s*$/.exec(line);
    if (!m || /^unreleased$/i.test(m[1])) continue;
    return m[1];
  }
  return null;
}

test("topRelease skips Unreleased and reads the first version", () => {
  assert.equal(topRelease("# C\n\n## Unreleased\n\n- x\n\n## 2.0.1\n\n## 2.0.0\n"), "2.0.1");
  assert.equal(topRelease("## 1.0.0\n"), "1.0.0");
  assert.equal(topRelease("# nothing\n"), null);
});

test("mod.json's version is the CHANGELOG's top released version", () => {
  const mod = JSON.parse(readFileSync(join(ROOT, "mods/office/mod.json"), "utf8"));
  const top = topRelease(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"));
  assert.match(mod.version, /^\d+\.\d+\.\d+$/);
  assert.equal(mod.version, top);
});

test("CHANGELOG releases are versions, newest first, each once", () => {
  const heads = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8").split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3).trim());
  const versions = heads.filter((h) => !/^unreleased$/i.test(h));
  for (const v of versions) assert.match(v, /^\d+\.\d+\.\d+$/);
  const key = (v) => v.split(".").map(Number).reduce((a, n) => a * 1000 + n, 0);
  for (let i = 1; i < versions.length; i += 1) assert.ok(key(versions[i - 1]) > key(versions[i]), `${versions[i - 1]} before ${versions[i]}`);
  assert.ok(heads.filter((h) => /^unreleased$/i.test(h)).length <= 1);
  if (heads.some((h) => /^unreleased$/i.test(h))) assert.match(heads[0], /^unreleased$/i, "Unreleased comes first");
});

test("every mod's mod.json is valid JSON with a version", () => {
  for (const m of readdirSync(join(ROOT, "mods"))) {
    const p = join(ROOT, "mods", m, "mod.json");
    if (!existsSync(p)) continue;
    const mod = JSON.parse(readFileSync(p, "utf8"));
    assert.match(String(mod.version), /^\d+\.\d+\.\d+$/, m);
    assert.ok(existsSync(join(ROOT, "mods", m, "main.js")), `${m} has a main.js`);
  }
});
