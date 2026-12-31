// hireinto.js: which space a hire or re-hire goes into, the picker's choices,
// and what is shown after it lands. Made-up spaces harbor, reef, lighthouse.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as H from "../../../mods/office/src/hireinto.js";

const spaces = [
  { id: "sp-harbor", name: "harbor", machine: null, active: true },
  { id: "sp-reef", name: "reef", machine: null, active: false },
  { id: "sp-old", name: "attic", machine: null, active: false },
  { id: "sp-studio", name: "workbench", machine: "studio", active: false },
];
const hidden = new Set(["sp-old"]);

test("hireTarget: the room or card it was opened from, else the selected space", () => {
  assert.equal(H.hireTarget({ from: "sp-reef", spaces, hidden }), "sp-reef", "opened from reef's room or a desk card there");
  assert.equal(H.hireTarget({ from: null, spaces, hidden }), "sp-harbor", "from Team: Herdr's selected space");
  assert.equal(H.hireTarget({ from: "sp-old", spaces, hidden }), "sp-harbor", "an archived space is passed over");
  assert.equal(H.hireTarget({ from: "sp-gone", spaces, hidden }), "sp-harbor");
  assert.equal(H.hireTarget({ spaces: spaces.map((s) => ({ ...s, active: false })) }), "sp-harbor", "none selected: the first");
  assert.equal(H.hireTarget({ spaces: [] }), null);
  assert.equal(H.hireTarget(), null);
});

test("pickable: the spaces in Herdr's order, archived left out, optionally one machine", () => {
  assert.deepEqual(H.pickable(spaces, hidden).map((s) => s.id), ["sp-harbor", "sp-reef", "sp-studio"]);
  assert.deepEqual(H.pickable(spaces, hidden, null).map((s) => s.id), ["sp-harbor", "sp-reef"]);
  assert.deepEqual(H.pickable(spaces, hidden, "studio").map((s) => s.id), ["sp-studio"]);
  assert.deepEqual(H.pickable(null), []);
  assert.equal(H.spaceLabel(spaces[3]), "workbench · on studio");
  assert.equal(H.spaceLabel(spaces[0]), "harbor");
  assert.equal(H.spaceLabel(null), "no space");
  assert.equal(H.spaceLabel({ id: "x" }), "space");
});

test("rehireTarget and intoText: back where it was, or the picked space, or the selected one when its space is gone", () => {
  const e = { space: "sp-reef", spaceName: "reef", tabName: "release-notes", machine: null };
  const back = H.rehireTarget(e, { spaces, hidden });
  assert.deepEqual(back, { space: "sp-reef", moved: false, picked: false });
  assert.equal(H.intoText(e, back, spaces), "into reef › release-notes");
  const other = H.rehireTarget(e, { picked: "sp-harbor", spaces, hidden });
  assert.deepEqual(other, { space: "sp-harbor", moved: false, picked: true });
  assert.equal(H.intoText(e, other, spaces), "into harbor", "into another space: no old tab name");
  const gone = H.rehireTarget({ ...e, space: "sp-deleted" }, { spaces, hidden });
  assert.deepEqual(gone, { space: "sp-harbor", moved: true, picked: false });
  assert.equal(H.intoText({ ...e, space: "sp-deleted" }, gone, spaces), "into harbor (reef is gone)");
  const archived = H.rehireTarget({ ...e, space: "sp-old" }, { spaces, hidden });
  assert.equal(archived.moved, true, "an archived space counts as gone");
  // On another machine: only that machine's spaces.
  const far = H.rehireTarget({ space: "sp-x", machine: "studio" }, { spaces, hidden });
  assert.deepEqual(far, { space: "sp-studio", moved: true, picked: false });
  assert.deepEqual(H.rehireTarget({ space: "sp-x", machine: "elsewhere" }, { spaces, hidden }), { space: null, moved: true, picked: false });
  assert.equal(H.intoText(e, { space: null }, spaces), "No space to go into on its machine");
  assert.equal(H.intoText({ ...e, tabName: "3" }, back, spaces), "into reef", "an unnamed tab's number is not a name");
  assert.equal(H.intoText({ space: "sp-deleted" }, gone, spaces), "into harbor (its space is gone)");
  assert.deepEqual(H.rehireTarget(null, { spaces }), { space: "sp-harbor", moved: true, picked: false });
});

test("afterLanding: highlight with every space shown or in the shown one; a note otherwise", () => {
  assert.deepEqual(H.afterLanding("sp-reef", { view: "all", shown: "sp-harbor", spaces }), { highlight: true, note: null });
  assert.deepEqual(H.afterLanding("sp-harbor", { view: "one", shown: "sp-harbor", spaces }), { highlight: true, note: null });
  const n = H.afterLanding("sp-reef", { view: "one", shown: "sp-harbor", spaces });
  assert.equal(n.highlight, false);
  assert.deepEqual(n.note, { title: "Hired into reef", body: "Click to show that space", space: "sp-reef" });
  assert.equal(H.afterLanding("sp-x", { view: "one", shown: "sp-harbor", spaces }).note.title, "Hired into another space");
  assert.equal(H.afterLanding("sp-reef").highlight, true);
  assert.equal(H.afterLanding("sp-reef", { view: "one", shown: "sp-harbor", spaces: [{ id: "sp-reef" }] }).note.title, "Hired into a space");
  const now = 1000;
  assert.equal(H.landedNow({ address: "t5", until: now + 1 }, "t5", now), true);
  assert.equal(H.landedNow({ address: "t5", until: now }, "t5", now), false);
  assert.equal(H.landedNow({ address: "t5", until: now + 1 }, "t6", now), false);
  assert.equal(H.landedNow(null, "t5", now), false);
});
