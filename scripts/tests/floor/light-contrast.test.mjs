// The Light look is readable: each label the floor draws meets about 4.5:1
// against what it sits on (WCAG AA for text), and the palette keys added for
// that keep Dark exactly as it was. Colours come from the shipped theme.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanTheme, registerThemes, applyTheme, C, STATUS, luminance, roomColor, roomEdge, rugFill } from "../../../mods/office/src/theme.js";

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
