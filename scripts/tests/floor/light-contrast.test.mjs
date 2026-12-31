// The Light look is readable: each label the floor draws meets about 4.5:1
// against what it sits on (WCAG AA for text), and the palette keys added for
// that keep Dark exactly as it was. Colours come from the shipped theme.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { cleanTheme, registerThemes, applyTheme, autoBase, lightDerived, themeSpec, themeIds, C, STATUS, luminance, roomColor, roomEdge, rugFill } from "../../../mods/office/src/theme.js";

const LIGHT = JSON.parse(readFileSync(new URL("../../../mods/office/themes/light/theme.json", import.meta.url), "utf8"));
const ROOM_TINTS = ["#243044", "#2c2838", "#24342f", "#34282e", "#2e3224", "#322e26", "#222a38"];
const ROOM_EDGES = ["#4d647e", "#635878", "#4e6e62", "#6e5360", "#5e6844", "#6a624c", "#3c4a60"];

const ratio = (a, b) => {
  const [x, y] = [luminance(a.slice(0, 7)), luminance(b.slice(0, 7))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
// An #rrggbbaa colour drawn over an opaque one.
const over = (fg, bg) => {
  if (fg.length === 7) return fg;
  const a = parseInt(fg.slice(7, 9), 16) / 255;
  const ch = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(ch(fg, i) * a + ch(bg, i) * (1 - a)).toString(16).padStart(2, "0")).join("")}`;
};
const useLight = () => {
  registerThemes([cleanTheme(LIGHT, "light", "mods/office/themes/light")]);
  applyTheme("light");
};
const reset = () => { registerThemes([]); applyTheme("dark"); };

test("Dark keeps the exact colours the new keys replaced", () => {
  reset();
  assert.deepEqual(
    { tag: C.tag, tagFocus: C.tagFocus, label: C.label, paneBar: C.paneBar, alertInk: C.alertInk, conflict: C.conflict, headCalm: C.headCalm, headFilling: C.headFilling, headHot: C.headHot, headBrim: C.headBrim },
    { tag: "#141a24", tagFocus: "#3a2c18", label: "#10141bcc", paneBar: "#141a22", alertInk: "#ffb4b4", conflict: "#ef6b43", headCalm: "#4a5566", headFilling: "#a89060", headHot: "#d1934f", headBrim: "#ef6b43" },
  );
  assert.equal(roomEdge("#4d647e"), "#4d647e", "no room wash in Dark");
});

test("Light: name pills, helper labels, the pane bar and card warnings meet 4.5:1", (t) => {
  useLight();
  t.after(reset);
  // The room fills, and a room as measured on screen with Light's backdrop picture behind it
  // (#dadee5, darker than the fill alone).
  const rooms = [...ROOM_TINTS.map((h) => over(rugFill(h), C.floor)), "#dadee5"];
  const pairs = [];
  // Name pills: the name in soft (ink when selected) on the pill, and on the focused one.
  pairs.push(["name on pill", C.soft, C.tag], ["selected name", C.ink, C.chip], ["focused name", C.soft, C.tagFocus]);
  // Helper labels: idle in dim, busy and blocked in their status colours, on the label over any room.
  for (const room of rooms) {
    const label = over(C.label, room);
    pairs.push(["idle helper label", C.dim, label], ["busy helper label", STATUS.working.fg, label], ["blocked helper label", STATUS.blocked.fg, label]);
  }
  // The pane title bar: the name, branch, folder, counts and every status and context tint.
  for (const ink of [C.ink, C.soft, C.dim, C.conflict, C.headCalm, C.headFilling, C.headHot, C.headBrim]) pairs.push(["pane bar text", ink, C.paneBar]);
  for (const s of Object.values(STATUS)) pairs.push([`pane bar ${s.label}`, s.fg, C.paneBar]);
  // Text on cards and menus, and labels on the floor and in rooms (zZ, #tab, room names).
  pairs.push(["card warning", C.alertInk, C.card], ["menu heading", C.faint, C.card]);
  for (const back of [C.floor, ...rooms]) pairs.push(["dim on the floor or a room", C.dim, back], ["soft on the floor or a room", C.soft, back]);
  const low = pairs.filter(([, fg, bg]) => ratio(fg, bg) < 4.5).map(([what, fg, bg]) => `${what}: ${fg} on ${bg} is ${ratio(fg, bg).toFixed(2)}`);
  assert.deepEqual(low, []);
});

test("Light: room outlines stand off the floor; the fill stays pale", (t) => {
  useLight();
  t.after(reset);
  for (const edge of ROOM_EDGES) assert.ok(ratio(roomEdge(edge), C.floor) >= 2.4, `${edge} -> ${roomEdge(edge)} on ${C.floor}`);
  for (const fill of ROOM_TINTS) assert.ok(ratio(over(rugFill(fill), C.floor), C.floor) < 1.5, `${fill} fill stays pale`);
  assert.notEqual(roomEdge("#4d647e"), roomColor("#4d647e"), "the edge is washed less than the fill");
});

test("roomEdge: the theme's edge amount, else its fill amount; untouched without a mix", (t) => {
  t.after(reset);
  registerThemes([cleanTheme({ scene: { roomMix: { to: "#ffffff", amount: 0.5, edge: 0.25 } } }, "edged"), cleanTheme({ scene: { roomMix: { to: "#ffffff", amount: 0.5, edge: 7 } } }, "badedge")]);
  applyTheme("edged");
  assert.equal(roomEdge("#000000"), "#404040");
  assert.equal(roomColor("#000000"), "#808080");
  applyTheme("badedge");
  assert.equal(roomEdge("#000000"), "#808080", "an edge outside 0..1 is ignored");
});

// ---- Match Herdr follows Herdr's Appearance; light looks without the new keys ----

const NEW_KEYS = ["tag", "tagFocus", "label", "paneBar", "alertInk", "conflict", "headCalm", "headFilling", "headHot", "headBrim"];
const DARK_VALUES = { tag: "#141a24", tagFocus: "#3a2c18", label: "#10141bcc", paneBar: "#141a22", alertInk: "#ffb4b4", conflict: "#ef6b43", headCalm: "#4a5566", headFilling: "#a89060", headHot: "#d1934f", headBrim: "#ef6b43" };
// A host in Paper-like colours (light canvas), and one in Ink-like colours (dark).
const PAPER = { canvas: "#f4f2ee", surface: "#fbfaf8", chrome: "#ebe8e2", foreground: "#1d1b18", muted: "#57534c", border: "#d6d2ca", raised: "#e7e3dc" };
const INK = { canvas: "#12161d", surface: "#1a2030", chrome: "#161b24", foreground: "#e7eef8", muted: "#b7c3d4", border: "#2c3548", raised: "#2a3344" };
const pick = (keys) => Object.fromEntries(keys.map((k) => [k, C[k]]));

test("autoBase: Herdr's Appearance (settings.dark) decides when set, the host's colours otherwise", (t) => {
  useLight();
  t.after(reset);
  assert.equal(autoBase(PAPER, { dark: false }).id, "light");
  assert.equal(autoBase(PAPER, { dark: true }).id, "dark", "Appearance Dark wins over a light host theme");
  assert.equal(autoBase(INK, { dark: false }).id, "light", "Appearance Light wins over a dark host theme");
  assert.equal(autoBase(PAPER, {}).id, "light", "no Appearance: the host canvas is read");
  assert.equal(autoBase(PAPER, null).id, "light");
  assert.equal(autoBase(INK, undefined).id, "dark");
  assert.equal(autoBase(PAPER, { dark: "no" }).id, "light", "only a boolean counts");
});

test("Match Herdr in Light: Light's pills, labels and pane bar under the host's colours; Appearance Dark keeps Dark's", (t) => {
  useLight();
  t.after(reset);
  assert.equal(applyTheme("auto", PAPER, { dark: false }), "auto");
  assert.deepEqual(pick(NEW_KEYS), Object.fromEntries(NEW_KEYS.map((k) => [k, LIGHT.colors[k]])));
  assert.equal(C.floor, PAPER.surface, "the host's own colours still lay over the base");
  applyTheme("auto", PAPER, { dark: true });
  assert.deepEqual(pick(NEW_KEYS), DARK_VALUES);
});

test("Match Herdr before Light is registered falls back to Dark, and the next apply after it registers is Light", (t) => {
  t.after(reset);
  registerThemes([]);
  applyTheme("auto", PAPER, { dark: false });
  assert.equal(C.tag, DARK_VALUES.tag, "no Light theme yet: Dark's pill");
  // The floor rescans themes every 5 s and render() applies the look on every draw.
  registerThemes([cleanTheme(LIGHT, "light", "mods/office/themes/light")]);
  applyTheme("auto", PAPER, { dark: false });
  assert.equal(C.tag, LIGHT.colors.tag);
  assert.equal(C.paneBar, LIGHT.colors.paneBar);
});

test("a light look that does not set the new keys gets them from its own colours, readable", (t) => {
  t.after(reset);
  const own = { ...LIGHT, name: "Mine", colors: Object.fromEntries(Object.entries(LIGHT.colors).filter(([k]) => !NEW_KEYS.includes(k))) };
  registerThemes([cleanTheme(own, "mine", "office-themes/mine")]);
  applyTheme("mine");
  assert.equal(C.tag, own.colors.card, "the pill is the look's card colour");
  assert.equal(C.label, `${own.colors.card}eb`);
  assert.equal(C.paneBar, own.colors.header);
  assert.notEqual(C.tagFocus, DARK_VALUES.tagFocus);
  const rooms = ROOM_TINTS.map((h) => over(rugFill(h), C.floor));
  const pairs = [[C.soft, C.tag], [C.ink, C.chip], [C.soft, C.tagFocus], [C.ink, C.paneBar], [C.soft, C.paneBar], [C.dim, C.paneBar], [C.alertInk, C.card]];
  for (const room of rooms) pairs.push([C.dim, over(C.label, room)], [STATUS.working.fg, over(C.label, room)]);
  for (const [fg, bg] of pairs) assert.ok(ratio(fg, bg) >= 4.5, `${fg} on ${bg} is ${ratio(fg, bg).toFixed(2)}`);
  // A key the look does set is kept; the rest are still derived.
  registerThemes([cleanTheme({ ...own, colors: { ...own.colors, tag: "#fff8e8" } }, "mine", "office-themes/mine")]);
  applyTheme("mine");
  assert.equal(C.tag, "#fff8e8");
  assert.equal(C.paneBar, own.colors.header);
});

test("every shipped dark look keeps Dark's values for the new keys, exactly", (t) => {
  t.after(reset);
  const dir = new URL("../../../mods/office/themes/", import.meta.url);
  const ids = readdirSync(dir).filter((d) => existsSync(new URL(`${d}/theme.json`, dir)));
  const specs = ids.map((id) => cleanTheme(JSON.parse(readFileSync(new URL(`${id}/theme.json`, dir), "utf8")), id, `mods/office/themes/${id}`));
  registerThemes(specs);
  const dark = specs.filter((s) => !s.light).map((s) => s.id);
  assert.ok(dark.length >= 6, `the shipped dark looks: ${dark.join(", ")}`);
  for (const id of dark) {
    applyTheme(id);
    assert.deepEqual(pick(NEW_KEYS), DARK_VALUES, id);
  }
});

test("lightDerived: from the look's own colours, alpha dropped; Dark's values where a colour is missing or not one", () => {
  const got = lightDerived({ card: "#fafafa80", header: "#eeeeee", bad: "#aa2222", dim: "#445566" }, { blocked: "#885500" });
  assert.deepEqual(got, { tag: "#fafafa", tagFocus: "#f4e4d2", label: "#fafafaeb", paneBar: "#eeeeee", alertInk: "#aa2222", conflict: "#aa2222", headCalm: "#445566", headFilling: "#885500", headHot: "#885500", headBrim: "#aa2222" });
  const none = lightDerived({ card: "white", header: 5, bad: null }, {});
  assert.equal(none.tag, "#ffffff", "no card colour: white");
  assert.equal(none.label, "#ffffffeb");
  assert.equal(none.paneBar, "#ffffff", "no header: the card colour");
  for (const k of ["alertInk", "conflict", "headCalm", "headFilling", "headHot", "headBrim"]) assert.equal(none[k], DARK_VALUES[k], k);
});

// The registered looks by id (themeIds lists "auto" first, which is never registered).
const themeIdsNow = () => Object.fromEntries(themeIds().filter((id) => id !== "auto").map((id) => [id, themeSpec(id)]));

test("registerThemes: no list, or entries that are not looks (and 'auto', which is not a theme), leave only Dark", (t) => {
  t.after(reset);
  registerThemes(null);
  assert.deepEqual(Object.keys(themeIdsNow()), ["dark"]);
  registerThemes([null, {}, { id: "" }, { id: "auto", name: "Fake" }]);
  assert.deepEqual(Object.keys(themeIdsNow()), ["dark"]);
});
