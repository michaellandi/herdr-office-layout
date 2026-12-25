// Every theme that ships in mods/office/themes is complete and valid against
// what the mod reads (theme.js cleanTheme). Files are read from the repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanTheme, COLOR_KEYS, STATUS_KEYS, SERVES, registerThemes, applyTheme, C, STATUS, themeIds, hasArt, art } from "../../../mods/office/src/theme.js";
import { CAST_IDS, POSES } from "./fixtures.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "mods", "office", "themes");
const ids = readdirSync(ROOT).filter((d) => statSync(join(ROOT, d)).isDirectory()).sort();
const raw = Object.fromEntries(ids.map((id) => [id, JSON.parse(readFileSync(join(ROOT, id, "theme.json"), "utf8"))]));
const files = (id) => readdirSync(join(ROOT, id)).filter((f) => f.endsWith(".svg")).map((f) => f.slice(0, -4));
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h) => {
  const [r, g, b] = rgb(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const ruleOf = (pattern) => new RegExp(`^${pattern.replace(/\*/g, "[a-z0-9-]*")}$`, "i");
// The parts of a theme a scene may carry, as theme.js reads them.
const SCENE_KEYS = ["rugAlpha", "arrange", "arcDepth", "roomMix", "props", "aft", "serves", "flat"];
const ROOT_KEYS = ["name", "swatch", "light", "colors", "status", "labels", "threads", "scene", "assets"];
const OPTIONAL_COLORS = ["accent", "accentInk", "aft", "aftTrim", "aftGlow"];

test("the shipped themes are the ones the docs name", () => {
  assert.deepEqual(ids, ["cyberpunk", "dark", "holiday", "light", "night", "retro", "starship"]);
});

for (const id of ids) {
  const t = raw[id];

  test(`${id}: theme.json is valid and cleanTheme drops nothing from it`, () => {
    const c = cleanTheme(t, id, `mods/office/themes/${id}`);
    assert.ok(c, "accepted");
    assert.equal(c.id, id);
    assert.equal(c.name, t.name);
    assert.ok(c.name.length > 0 && c.name.length <= 24, "name fits the menu");
    assert.deepEqual(Object.keys(t).filter((k) => !ROOT_KEYS.includes(k)), [], "no unknown top-level keys");
    assert.deepEqual(Object.keys(c.c).sort(), Object.keys(t.colors || {}).sort(), "every colour was kept");
    assert.deepEqual(Object.keys(c.s).sort(), Object.keys(t.status || {}).sort(), "every status colour was kept");
    assert.deepEqual(c.assets, t.assets || [], "every asset pattern was kept");
    assert.equal(c.light, t.light === true);
    assert.deepEqual(c.swatch, t.swatch || [], "swatch kept");
    assert.deepEqual(Object.keys(t.scene || {}).filter((k) => !SCENE_KEYS.includes(k)), [], "no unknown scene keys");
    if (t.labels) assert.deepEqual(c.labels, t.labels);
    if (t.scene?.rugAlpha !== undefined) assert.equal(c.rugAlpha, t.scene.rugAlpha);
    if (t.scene?.arrange) assert.equal(c.arrange, t.scene.arrange);
    if (t.scene?.arcDepth !== undefined) assert.equal(c.arcDepth, t.scene.arcDepth);
    if (t.scene?.roomMix) assert.deepEqual(c.roomMix, t.scene.roomMix);
    if (t.scene?.serves) assert.equal(c.serves, t.scene.serves);
    if (t.scene?.flat) assert.deepEqual(c.flat, t.scene.flat);
    if (t.threads) assert.equal(c.threads.frame, t.threads.frame, "its Threads frame is one the mod knows");
  });

  test(`${id}: every colour is #rrggbb or #rrggbbaa and every key is one the mod reads`, () => {
    for (const [k, v] of Object.entries(t.colors || {})) {
      assert.ok(COLOR_KEYS.includes(k), `colour key ${k}`);
      assert.match(v, HEX, `${k}: ${v}`);
    }
    for (const [k, v] of Object.entries(t.status || {})) {
      assert.ok(STATUS_KEYS.includes(k), `status key ${k}`);
      assert.match(v, HEX, `${k}: ${v}`);
    }
  });

  test(`${id}: all six statuses have a hue, and they are told apart`, () => {
    assert.deepEqual(Object.keys(t.status || {}).sort(), [...STATUS_KEYS].sort());
    const hues = STATUS_KEYS.map((k) => t.status[k].toLowerCase());
    assert.equal(new Set(hues).size, hues.length, "no two statuses share a colour");
  });

  test(`${id}: room, text and status colours are readable on the floor`, () => {
    const dark = { ...(raw.dark.colors) };
    const col = { ...dark, ...t.colors };
    assert.ok(contrast(col.ink.slice(0, 7), col.bg.slice(0, 7)) >= 4.5, `ink on bg: ${contrast(col.ink.slice(0, 7), col.bg.slice(0, 7)).toFixed(2)}`);
    assert.ok(contrast(col.ink.slice(0, 7), col.floor.slice(0, 7)) >= 4.5, "ink on floor");
    assert.ok(contrast(col.ink.slice(0, 7), col.card.slice(0, 7)) >= 4.5, "ink on card");
    assert.ok(contrast(col.bubbleInk.slice(0, 7), col.bubble.slice(0, 7)) >= 4.5, "bubble text on the bubble");
    if (col.accent && col.accentInk) assert.ok(contrast(col.accentInk.slice(0, 7), col.accent.slice(0, 7)) >= 3, "text on a go button");
    for (const k of STATUS_KEYS) assert.ok(contrast(t.status[k].slice(0, 7), col.floor.slice(0, 7)) >= 2.5, `${k} status on the floor`);
  });

  test(`${id}: "light" says what the background is`, () => {
    const bg = { ...raw.dark.colors, ...t.colors }.bg;
    assert.equal(t.light === true, lum(bg.slice(0, 7)) > 0.4, `bg ${bg}`);
  });

  test(`${id}: every asset it lists exists, and every picture in the folder is listed`, () => {
    const present = files(id);
    const rules = (t.assets || []).map((p) => [p, ruleOf(p)]);
    for (const [pattern, rule] of rules) assert.ok(present.some((f) => rule.test(f)) || /^\*-/.test(pattern), `asset "${pattern}" matches a file in the folder`);
    for (const f of present) assert.ok(rules.some(([, r]) => r.test(f)), `${f}.svg is not listed in assets, so it is never used`);
  });

  test(`${id}: every picture is an SVG with a viewBox, no script, no remote links`, () => {
    for (const f of readdirSync(join(ROOT, id)).filter((x) => x.endsWith(".svg"))) {
      const text = readFileSync(join(ROOT, id, f), "utf8");
      assert.match(text, /<svg[\s>]/, f);
      assert.match(text, /viewBox="[^"]+"/, `${f} has a viewBox`);
      assert.doesNotMatch(text, /<script/i, `${f}: no script`);
      assert.doesNotMatch(text, /(href|src)=["']https?:/i, `${f}: no remote pictures`);
      assert.doesNotMatch(text, /\son\w+=/i, `${f}: no event handlers`);
      assert.ok(text.length < 400000, `${f} is a sensible size`);
    }
  });

  test(`${id}: applying it puts its colours in force and falls back to dark for the rest`, () => {
    const dark = cleanTheme(raw.dark, "dark", "mods/office/themes/dark");
    registerThemes([dark, cleanTheme(t, id, `mods/office/themes/${id}`)]);
    try {
      assert.equal(applyTheme(id), id);
      for (const k of COLOR_KEYS) assert.match(C[k], HEX, k);
      for (const [k, v] of Object.entries(t.colors || {})) assert.equal(C[k], v);
      for (const k of STATUS_KEYS) assert.equal(STATUS[k].fg, t.status[k]);
      if (id !== "dark") assert.equal(hasArt("backdrop"), (t.assets || []).includes("backdrop"));
    } finally {
      applyTheme("dark");
    }
  });
}

test("dark lists every colour a theme can set, except the optional ones, as the README promises", () => {
  assert.deepEqual(COLOR_KEYS.filter((k) => !(k in raw.dark.colors) && !OPTIONAL_COLORS.includes(k)), []);
});

test("every theme with its own people has all seven, in all five poses", () => {
  for (const id of ids) {
    const list = raw[id].assets || [];
    const own = list.some((a) => a.endsWith("-sit") || a === "*-sit" || CAST_IDS.some((p) => a.startsWith(`${p}-`)));
    if (!own) continue;
    const present = new Set(files(id));
    for (const who of CAST_IDS) for (const pose of POSES) assert.ok(present.has(`${who}-${pose}`), `${id}: ${who}-${pose}.svg`);
  }
});

test("a theme that arranges a bridge has a viewscreen and a chair, and a picture or fallback for every role it flattens", () => {
  for (const id of ids) {
    const t = raw[id];
    if (t.scene?.arrange !== "bridge") continue;
    const present = new Set(files(id));
    for (const need of ["viewscreen", "chair", "desk", "monitor"]) assert.ok(present.has(need), `${id}: ${need}.svg`);
    const roles = ["helm", "ops", "tactical", "science", "engineering", "comms"];
    for (const r of roles) {
      assert.ok(present.has(`desk-${r}`), `${id}: desk-${r}.svg`);
      assert.ok(present.has(`monitor-${r}`), `${id}: monitor-${r}.svg`);
    }
    for (const r of t.scene.flat || []) assert.ok(roles.includes(r), `flat role ${r} is a real role`);
    assert.ok(t.scene.arcDepth >= 0 && t.scene.arcDepth <= 120);
  }
});

test("themes that wash the rooms toward a colour give a valid colour and an amount in (0, 1]", () => {
  for (const id of ids) {
    const m = raw[id].scene?.roomMix;
    if (!m) continue;
    assert.match(m.to, /^#[0-9a-f]{6}$/i, id);
    assert.ok(m.amount > 0 && m.amount <= 1, id);
  }
});

test("see-through rooms: a theme with a backdrop sets rugAlpha so the picture shows", () => {
  for (const id of ids) {
    const t = raw[id];
    if (!(t.assets || []).includes("backdrop")) continue;
    assert.ok(t.scene && t.scene.rugAlpha < 1, `${id} lists a backdrop but its rooms are solid`);
  }
});

test("names are unique and short; swatches, serves and Threads frames are valid", () => {
  const names = ids.map((id) => raw[id].name);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
  for (const id of ids) {
    const t = raw[id];
    if (t.swatch) {
      assert.ok(t.swatch.length >= 1 && t.swatch.length <= 4, id);
      for (const s of t.swatch) assert.match(s, HEX);
    }
    if (t.scene?.serves) assert.ok(SERVES.includes(t.scene.serves), `${id} serves`);
    if (t.threads) {
      assert.ok(["console", "neon", "crt"].includes(t.threads.frame), `${id} frame`);
      assert.ok(t.threads.bars.length >= 1 && t.threads.bars.length <= 4);
      for (const b of t.threads.bars) assert.match(b, HEX);
    }
    if (t.labels) for (const [k, v] of Object.entries(t.labels)) {
      assert.equal(k, "lounge");
      assert.match(v, /^[A-Za-z0-9 '&-]{1,20}$/);
    }
  }
});

test("registering every shipped theme lists them all, auto first and dark second", () => {
  registerThemes(ids.map((id) => cleanTheme(raw[id], id, `mods/office/themes/${id}`)));
  const list = themeIds();
  assert.equal(list[0], "auto");
  assert.equal(list[1], "dark");
  assert.deepEqual([...list.slice(2)].sort(), ids.filter((i) => i !== "dark"));
  registerThemes([]);
});

test("a theme's art path points into its own folder and the file is there", () => {
  for (const id of ids) {
    registerThemes([cleanTheme(raw.dark, "dark", "mods/office/themes/dark"), cleanTheme(raw[id], id, `mods/office/themes/${id}`)]);
    applyTheme(id);
    try {
      for (const name of files(id)) {
        if (!hasArt(name)) continue;
        const p = art(name);
        assert.equal(p, `mods/office/themes/${id}/${name}.svg`);
        assert.ok(existsSync(join(ROOT, "..", "..", "..", p)), p);
      }
    } finally {
      applyTheme("dark");
    }
  }
});
