import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanTheme, registerThemes, themeIds, themeSpec, themeLabel, hasTheme, fromApp, applyTheme, C, STATUS, COLOR_KEYS, STATUS_KEYS,
  luminance, hostIsLight, defaultThemeId,
  roleArt, isFlat, labelFor, threadsFrame, aftOn, servesNow, propsOn, arrangement, arcDepthNow, hasArt, roomColor, rugFill, art,
  statusOf, clockStatus, officeStatus,
} from "../../../mods/office/src/theme.js";

const DARK = { ...C };
const DARK_STATUS = Object.fromEntries(STATUS_KEYS.map((k) => [k, STATUS[k].fg]));
const reset = () => { registerThemes([]); applyTheme("dark"); };

test("cleanTheme: a typo never breaks it: bad colours and keys are dropped, good ones kept", () => {
  const t = cleanTheme({
    name: "  Sunset  ",
    colors: { floor: "#2a1830", desk: "#8a4a3a88", ink: "red", bg: "#fff", card: "#12345", seat: 5, nonsense: "#000000", chip: null, line: "#ABCDEF" },
    status: { working: "#ffb454", blocked: "orange", bogus: "#000000" },
    assets: ["desk", "*-sit", "bad name", 5, "x".repeat(41), "desk-*", ""],
  }, "sunset", "office-themes/sunset");
  assert.deepEqual(t.c, { floor: "#2a1830", desk: "#8a4a3a88", line: "#ABCDEF" });
  assert.deepEqual(t.s, { working: "#ffb454" });
  assert.deepEqual(t.assets, ["desk", "*-sit", "desk-*"]);
  assert.equal(t.name, "Sunset");
  assert.equal(t.dir, "office-themes/sunset");
});

test("cleanTheme: ids are letters, digits, - and _, up to 32, and start with a letter or digit", () => {
  for (const id of ["a", "dark", "My-Theme_2", "9lives", "x".repeat(32)]) assert.ok(cleanTheme({}, id), id);
  for (const id of ["", "-dark", "_x", "has space", "a/b", "../x", "x".repeat(33), "日本"]) assert.equal(cleanTheme({}, id), null, String(id));
});

test("cleanTheme: not an object is null", () => {
  for (const v of [null, undefined, 5, "x", true]) assert.equal(cleanTheme(v, "ok"), null);
  assert.ok(cleanTheme([], "ok"), "an array is an object with nothing in it");
  assert.deepEqual(cleanTheme([], "ok").c, {});
});

test("cleanTheme: defaults for everything left out", () => {
  const t = cleanTheme({}, "plain");
  assert.equal(t.name, "plain");
  assert.equal(t.light, false);
  assert.equal(t.rugAlpha, 1);
  assert.equal(t.arrange, "grid");
  assert.equal(t.arcDepth, 26);
  assert.equal(t.props, true);
  assert.deepEqual(t.flat, []);
  assert.equal(t.roomMix, null);
  assert.equal(t.aft, false);
  assert.equal(t.serves, "coffee");
  assert.deepEqual(t.labels, {});
  assert.deepEqual(t.swatch, []);
  assert.deepEqual(t.threads, { frame: "plain", bars: [] });
  assert.equal(t.dir, null);
});

test("cleanTheme: name is trimmed and cut at 24; blank falls back to the id", () => {
  assert.equal(cleanTheme({ name: "n".repeat(40) }, "x").name.length, 24);
  assert.equal(cleanTheme({ name: "   " }, "fallback").name, "fallback");
  assert.equal(cleanTheme({ name: 5 }, "fallback").name, "fallback");
});

test("cleanTheme: light only when exactly true", () => {
  assert.equal(cleanTheme({ light: true }, "a").light, true);
  for (const v of ["true", 1, null]) assert.equal(cleanTheme({ light: v }, "a").light, false);
});

test("cleanTheme: scene numbers are range-checked", () => {
  const rug = (v) => cleanTheme({ scene: { rugAlpha: v } }, "a").rugAlpha;
  assert.equal(rug(0), 0);
  assert.equal(rug(0.5), 0.5);
  assert.equal(rug(1), 1);
  assert.equal(rug(-0.1), 1);
  assert.equal(rug(1.1), 1);
  assert.equal(rug("0.5"), 0.5, "numeric strings read as numbers");
  assert.equal(rug("abc"), 1);
  const depth = (v) => cleanTheme({ scene: { arcDepth: v } }, "a").arcDepth;
  assert.equal(depth(0), 0);
  assert.equal(depth(120), 120);
  assert.equal(depth(121), 26);
  assert.equal(depth(-1), 26);
  assert.equal(depth(null), 0, "null is the number zero to Number()");
});

test("cleanTheme: arrange, serves, props, aft", () => {
  assert.equal(cleanTheme({ scene: { arrange: "arc" } }, "a").arrange, "arc");
  assert.equal(cleanTheme({ scene: { arrange: "bridge" } }, "a").arrange, "bridge");
  assert.equal(cleanTheme({ scene: { arrange: "spiral" } }, "a").arrange, "grid");
  for (const s of ["coffee", "noodles", "cocoa"]) assert.equal(cleanTheme({ scene: { serves: s } }, "a").serves, s);
  assert.equal(cleanTheme({ scene: { serves: "tea" } }, "a").serves, "coffee");
  assert.equal(cleanTheme({ scene: { props: false } }, "a").props, false);
  assert.equal(cleanTheme({ scene: { props: 0 } }, "a").props, true, "only false clears the props");
  assert.equal(cleanTheme({ scene: { aft: true } }, "a").aft, true);
  assert.equal(cleanTheme({ scene: { aft: "yes" } }, "a").aft, false);
});

test("cleanTheme: roomMix needs a #rrggbb colour and an amount above 0 up to 1", () => {
  const mix = (m) => cleanTheme({ scene: { roomMix: m } }, "a").roomMix;
  assert.deepEqual(mix({ to: "#eef2f9", amount: 0.82 }), { to: "#eef2f9", amount: 0.82 });
  assert.deepEqual(mix({ to: "#eef2f9", amount: 1 }), { to: "#eef2f9", amount: 1 });
  for (const bad of [{ to: "#eef2f9", amount: 0 }, { to: "#eef2f9", amount: 1.01 }, { to: "#eef2f9", amount: -1 }, { to: "#eef2f9ff", amount: 0.5 }, { to: "eef2f9", amount: 0.5 }, { to: "#eef2f9" }, { amount: 0.5 }, null, "x", 5]) assert.equal(mix(bad), null, JSON.stringify(bad));
});

test("cleanTheme: flat roles are short lower-case words", () => {
  assert.deepEqual(cleanTheme({ scene: { flat: ["helm", "OPS", "tactical", "a b", 5, "x".repeat(17), ""] } }, "a").flat, ["helm", "tactical"]);
  assert.deepEqual(cleanTheme({ scene: { flat: "helm" } }, "a").flat, []);
});

test("cleanTheme: labels: only the lounge, plain text, cut at 20", () => {
  assert.deepEqual(cleanTheme({ labels: { lounge: "Ready Room" } }, "a").labels, { lounge: "Ready Room" });
  assert.deepEqual(cleanTheme({ labels: { lounge: "<b>Bar</b> & Grill!" } }, "a").labels, { lounge: "bBarb & Grill" });
  assert.equal(cleanTheme({ labels: { lounge: "x".repeat(50) } }, "a").labels.lounge.length, 20);
  assert.deepEqual(cleanTheme({ labels: { lounge: "!!!" } }, "a").labels, {}, "nothing left after cleaning");
  assert.deepEqual(cleanTheme({ labels: { lounge: 5 } }, "a").labels, {});
  assert.deepEqual(cleanTheme({ labels: { kitchen: "Galley" } }, "a").labels, {}, "only the lounge can be renamed");
});

test("cleanTheme: swatch keeps up to four valid colours; threads frame needs bars", () => {
  assert.deepEqual(cleanTheme({ swatch: ["#111111", "bad", "#222222", "#333333", "#444444", "#555555"] }, "a").swatch, ["#111111", "#222222", "#333333", "#444444"]);
  assert.deepEqual(cleanTheme({ swatch: "#111111" }, "a").swatch, []);
  assert.deepEqual(cleanTheme({ threads: { frame: "neon", bars: ["#ff00aa", "x"] } }, "a").threads, { frame: "neon", bars: ["#ff00aa"] });
  assert.equal(cleanTheme({ threads: { frame: "neon", bars: [] } }, "a").threads.frame, "plain", "a frame without bars is plain");
  assert.equal(cleanTheme({ threads: { frame: "hologram", bars: ["#ff00aa"] } }, "a").threads.frame, "plain");
  for (const f of ["console", "neon", "crt"]) assert.equal(cleanTheme({ threads: { frame: f, bars: ["#ff00aa"] } }, "a").threads.frame, f);
  assert.equal(cleanTheme({ threads: { frame: "crt", bars: Array(9).fill("#ff00aa") } }, "a").threads.bars.length, 4);
  assert.deepEqual(cleanTheme({ threads: "console" }, "a").threads, { frame: "plain", bars: [] });
});

test("cleanTheme does not change its input", () => {
  const raw = { name: "X", colors: { floor: "#101010", bad: 1 }, assets: ["desk"], scene: { flat: ["helm"] } };
  const before = JSON.stringify(raw);
  cleanTheme(raw, "x");
  assert.equal(JSON.stringify(raw), before);
});

test("registerThemes: dark is always there; auto cannot be registered; the return says whether the list changed", () => {
  reset();
  assert.ok(themeSpec("dark"));
  const a = cleanTheme({ name: "Alpha" }, "alpha");
  const b = cleanTheme({ name: "Bravo" }, "bravo");
  assert.equal(registerThemes([a, b]), true);
  assert.equal(registerThemes([a, b]), false, "the same list again changes nothing");
  assert.equal(registerThemes([a]), true);
  assert.equal(hasTheme("bravo"), false);
  registerThemes([cleanTheme({ name: "Mine" }, "auto")]);
  assert.equal(themeSpec("auto"), null);
  assert.equal(hasTheme("auto"), true);
  registerThemes([null, undefined, {}, { id: "" }]);
  assert.deepEqual(themeIds(), ["auto", "dark"]);
  reset();
});

test("registerThemes: a folder with the id dark replaces the stock dark", () => {
  reset();
  registerThemes([cleanTheme({ name: "My Dark", colors: { floor: "#101010" } }, "dark")]);
  assert.equal(themeSpec("dark").name, "My Dark");
  assert.equal(themeSpec("dark").c.floor, "#101010");
  reset();
});

test("themeIds: auto, then dark, then the rest by name", () => {
  registerThemes([cleanTheme({ name: "Zulu" }, "z"), cleanTheme({ name: "alpha" }, "a"), cleanTheme({ name: "Moss" }, "m")]);
  assert.deepEqual(themeIds(), ["auto", "dark", "a", "m", "z"]);
  reset();
});

test("themeLabel and hasTheme", () => {
  registerThemes([cleanTheme({ name: "Alpha" }, "alpha")]);
  assert.equal(themeLabel("auto"), "Match Herdr");
  assert.equal(themeLabel("alpha"), "Alpha");
  assert.equal(themeLabel("gone"), "Dark");
  assert.equal(themeLabel(undefined), "Dark");
  assert.equal(hasTheme("alpha"), true);
  assert.equal(hasTheme("gone"), false);
  reset();
});

test("applyTheme: puts colours in force; anything the theme leaves out is dark's; returns the id used", () => {
  registerThemes([cleanTheme({ colors: { floor: "#123456" }, status: { working: "#abcdef" } }, "tint")]);
  assert.equal(applyTheme("tint"), "tint");
  assert.equal(C.floor, "#123456");
  assert.equal(C.desk, DARK.desk);
  assert.equal(STATUS.working.fg, "#abcdef");
  assert.equal(STATUS.idle.fg, DARK_STATUS.idle);
  assert.equal(applyTheme("dark"), "dark");
  assert.equal(C.floor, DARK.floor);
  assert.equal(STATUS.working.fg, DARK_STATUS.working);
  reset();
});

test("applyTheme: an unknown theme is dark; the colour keys never go missing", () => {
  assert.equal(applyTheme("gone"), "dark");
  for (const k of COLOR_KEYS) assert.match(C[k], /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, k);
  reset();
});

test("applyTheme: auto maps Herdr's own colours; with none it is dark", () => {
  const app = { canvas: "#101820", surface: "#182030", foreground: "#e0e8f0", border: "#304050", working: "#40c070", unknown: "#a070e0" };
  assert.equal(applyTheme("auto", app), "auto");
  assert.equal(C.bg, "#101820");
  assert.equal(C.ink, "#e0e8f0");
  assert.equal(C.good, "#40c070");
  assert.equal(STATUS.unsure.fg, "#a070e0");
  assert.equal(STATUS.blocked.fg, DARK_STATUS.blocked, "what the app lacks keeps dark's value");
  assert.equal(applyTheme("auto", null), "dark");
  assert.equal(applyTheme("auto", "nope"), "dark");
  reset();
});

test("luminance and hostIsLight: settings.dark wins; a pale canvas is light", () => {
  assert.equal(luminance("#000000"), 0);
  assert.ok(luminance("#ffffff") > 0.99);
  assert.equal(luminance("nope"), null);
  assert.equal(luminance("#fff"), null);
  assert.equal(hostIsLight(null, { dark: false }), true);
  assert.equal(hostIsLight({ canvas: "#fafafa" }, { dark: true }), false);
  assert.equal(hostIsLight({ canvas: "#f4f1ea" }, null), true);
  assert.equal(hostIsLight({ background: "#12161d" }, null), false);
  assert.equal(hostIsLight({ surface: "#eeeeee" }, {}), true);
  assert.equal(hostIsLight({}, null), false);
  assert.equal(hostIsLight("paper", null), false);
});

test("defaultThemeId: a saved look wins; otherwise Light on a light host", () => {
  reset();
  assert.equal(defaultThemeId(undefined, false), "dark");
  assert.equal(defaultThemeId(undefined, true), "dark", "Light is used only once it is registered");
  registerThemes([cleanTheme({ name: "Light", light: true, colors: { floor: "#f3f5f9", desk: "#b9966a" } }, "light")]);
  assert.equal(defaultThemeId(undefined, true), "light");
  assert.equal(defaultThemeId("dark", true), "dark");
  assert.equal(defaultThemeId("auto", true), "auto");
  assert.equal(defaultThemeId("gone", true), "light");
  assert.equal(defaultThemeId("gone", false), "dark");
  reset();
});

test("applyTheme: auto on a light host fills missing keys from Light, not Dark", () => {
  registerThemes([
    cleanTheme({ name: "Light", light: true, colors: { bg: "#e9edf3", floor: "#f3f5f9", desk: "#b9966a", ink: "#1c2433", lounge: "#e6e9f0" }, status: { blocked: "#c77d00" }, assets: ["backdrop"] }, "light", "mods/office/themes/light"),
  ]);
  const paper = { canvas: "#f7f4ee", surface: "#ffffff", foreground: "#25272c", raised: "#f6f6f6", border: "#e4e0d8" };
  assert.equal(applyTheme("auto", paper), "auto");
  assert.equal(C.bg, "#f7f4ee");
  assert.equal(C.ink, "#25272c");
  assert.equal(C.lounge, "#f6f6f6");
  assert.equal(C.desk, "#b9966a", "desk is not in the host theme, so Light's desk is used");
  assert.equal(STATUS.blocked.fg, "#c77d00");
  assert.equal(applyTheme("auto", null), "dark", "no host colours stays dark");
  reset();
});

test("fromApp: maps names, ignores bad colours, null for non-objects", () => {
  assert.equal(fromApp(null), null);
  assert.equal(fromApp("x"), null);
  assert.deepEqual(fromApp({}), { c: {}, s: {}, assets: [], dir: null });
  const r = fromApp({ canvas: "#111111", background: "#222222", foreground: "not a colour", muted: "#333333", dim: "#444444", idle: "#555555", unknown: "#666666" });
  assert.equal(r.c.bg, "#111111", "canvas before background");
  assert.equal(r.c.ink, undefined, "a bad colour is not used");
  assert.equal(r.c.soft, "#333333", "soft falls back to muted");
  assert.equal(r.c.dim, "#444444");
  assert.equal(r.s.idle, "#555555");
  assert.equal(r.s.unsure, "#666666");
  assert.equal(fromApp({ background: "#222222" }).c.bg, "#222222");
});

test("art: a theme's own picture for names it lists, else the stock one", () => {
  registerThemes([cleanTheme({ assets: ["desk", "*-sit", "bo-*"] }, "mine", "office-themes/mine")]);
  applyTheme("mine");
  assert.equal(art("desk"), "office-themes/mine/desk.svg");
  assert.equal(art("ada-sit"), "office-themes/mine/ada-sit.svg");
  assert.equal(art("bo-type"), "office-themes/mine/bo-type.svg");
  assert.equal(art("couch"), "mods/office/assets/props/couch.svg");
  assert.equal(art("ada-type"), "mods/office/assets/cast/ada-type.svg");
  assert.equal(art("desk-helm"), "mods/office/assets/props/desk-helm.svg", "desk does not match desk-helm");
  assert.equal(hasArt("desk"), true);
  assert.equal(hasArt("couch"), false);
  reset();
});

test("art: a pattern's dots and other characters are not wildcards", () => {
  registerThemes([cleanTheme({ assets: ["a-*"] }, "mine", "d")]);
  applyTheme("mine");
  assert.equal(hasArt("a-b"), true);
  assert.equal(hasArt("axb"), false);
  assert.equal(hasArt("A-B"), true, "names are matched without regard to case");
  reset();
});

test("art: without a folder nothing is the theme's", () => {
  registerThemes([cleanTheme({ assets: ["desk"] }, "nodir")]);
  applyTheme("nodir");
  assert.equal(hasArt("desk"), false);
  assert.equal(art("desk"), "mods/office/assets/props/desk.svg");
  reset();
});

test("roleArt: the role's picture, else the plain one, else null", () => {
  registerThemes([cleanTheme({ assets: ["desk", "desk-helm", "monitor-*"] }, "bridge", "t/bridge")]);
  applyTheme("bridge");
  assert.equal(roleArt("desk", "helm"), "t/bridge/desk-helm.svg");
  assert.equal(roleArt("desk", "ops"), "t/bridge/desk.svg");
  assert.equal(roleArt("desk", null), "t/bridge/desk.svg");
  assert.equal(roleArt("monitor", "science"), "t/bridge/monitor-science.svg");
  assert.equal(roleArt("monitor", undefined), null, "no plain monitor: use the stock drawing");
  reset();
});

test("scene getters follow the applied theme and reset with dark", () => {
  registerThemes([cleanTheme({
    labels: { lounge: "Ready Room" },
    threads: { frame: "console", bars: ["#ff9e3d"] },
    scene: { arrange: "bridge", arcDepth: 84, props: false, aft: true, serves: "cocoa", flat: ["helm", "ops"] },
  }, "ship", "t/ship")]);
  applyTheme("ship");
  assert.equal(arrangement(), "bridge");
  assert.equal(arcDepthNow(), 84);
  assert.equal(propsOn(), false);
  assert.equal(aftOn(), true);
  assert.equal(servesNow(), "cocoa");
  assert.equal(isFlat("helm"), true);
  assert.equal(isFlat("comms"), false);
  assert.equal(isFlat(null), false);
  assert.equal(labelFor("lounge", "Lounge"), "Ready Room");
  assert.equal(labelFor("other", "Fallback"), "Fallback");
  assert.deepEqual(threadsFrame(), { frame: "console", bars: ["#ff9e3d"] });
  applyTheme("dark");
  assert.equal(arrangement(), "grid");
  assert.equal(arcDepthNow(), 26);
  assert.equal(propsOn(), true);
  assert.equal(aftOn(), false);
  assert.equal(servesNow(), "coffee");
  assert.equal(isFlat("helm"), false);
  assert.equal(labelFor("lounge", "Lounge"), "Lounge");
  assert.equal(threadsFrame(), null);
  reset();
});

test("a plain Threads frame is reported as none", () => {
  registerThemes([cleanTheme({ threads: { frame: "plain", bars: ["#ff9e3d"] } }, "p")]);
  applyTheme("p");
  assert.equal(threadsFrame(), null);
  reset();
});

test("roomColor: washed toward the theme's colour, alpha kept, untouched without a mix", () => {
  assert.equal(roomColor("#204060"), "#204060");
  registerThemes([cleanTheme({ scene: { roomMix: { to: "#ffffff", amount: 0.5 } } }, "wash")]);
  applyTheme("wash");
  assert.equal(roomColor("#000000"), "#808080");
  assert.equal(roomColor("#000000cc"), "#808080cc");
  assert.equal(roomColor("#ffffff"), "#ffffff");
  assert.equal(roomColor("not a colour"), "not a colour");
  assert.equal(roomColor(undefined), undefined);
  registerThemes([cleanTheme({ scene: { roomMix: { to: "#000000", amount: 1 } } }, "black")]);
  applyTheme("black");
  assert.equal(roomColor("#ff8040"), "#000000");
  reset();
});

test("rugFill: see-through by the theme's rugAlpha, only for plain #rrggbb fills", () => {
  assert.equal(rugFill("#204060"), "#204060");
  registerThemes([cleanTheme({ scene: { rugAlpha: 0.5 } }, "see")]);
  applyTheme("see");
  assert.equal(rugFill("#204060"), "#204060" + "80");
  assert.equal(rugFill("#204060cc"), "#204060cc", "already has alpha: left alone");
  assert.equal(rugFill(undefined), undefined);
  registerThemes([cleanTheme({ scene: { rugAlpha: 0 } }, "gone")]);
  applyTheme("gone");
  assert.equal(rugFill("#204060"), "#20406000");
  registerThemes([cleanTheme({ scene: { rugAlpha: 1 } }, "solid")]);
  applyTheme("solid");
  assert.equal(rugFill("#204060"), "#204060");
  reset();
});

test("status words: statusOf, clockStatus and officeStatus", () => {
  assert.equal(statusOf("working").label, "WORKING");
  assert.equal(statusOf("blocked").label, "NEEDS YOU");
  assert.equal(statusOf("nonsense"), STATUS.unsure);
  assert.equal(statusOf(undefined), STATUS.unsure);
  assert.equal(clockStatus("unsure"), "unknown");
  assert.equal(clockStatus("shell"), "idle");
  for (const s of ["working", "blocked", "idle", "done", "unknown"]) assert.equal(clockStatus(s), s);
  assert.equal(clockStatus("zzz"), "unknown");
  assert.equal(clockStatus(undefined), "unknown");
  for (const s of ["working", "blocked", "idle", "done", "shell"]) assert.equal(officeStatus(s), s);
  assert.equal(officeStatus("unknown"), "unsure");
  assert.equal(officeStatus(null), "unsure");
});
