import { test } from "node:test";
import assert from "node:assert/strict";
import { dropdownAt, GAP, menuHeight, fitSize, LINE } from "../../../mods/office/src/dropdown.js";

// The rail's Team ▾ button: 24 px high, its top at 380 in an 820 px window.
const button = { x: 424, y: 380, h: 24 };

test("opens below the button, left edges aligned, a small gap under it", () => {
  const at = dropdownAt(button, 104, 820);
  assert.deepEqual(at, { x: 424, y: 380 + 24 + GAP });
  assert.ok(at.y > button.y + button.h, "never covers the button");
});

test("below even when it runs over the terminal pane, as long as the window has room", () => {
  assert.deepEqual(dropdownAt(button, 400, 820), { x: 424, y: 408 });
  assert.deepEqual(dropdownAt(button, 412, 820), { x: 424, y: 408 }, "exactly fits");
});

test("flips above the button when there is no room below", () => {
  // A rail near the bottom of the window: 728 + 104 runs past 820.
  const low = dropdownAt({ x: 424, y: 700, h: 24 }, 104, 820);
  assert.deepEqual(low, { x: 424, y: 700 - GAP - 104 });
  const short = dropdownAt({ x: 10, y: 300, h: 24 }, 104, 400);
  assert.deepEqual(short, { x: 10, y: 300 - GAP - 104 });
  assert.ok(short.y + 104 < 300, "the flipped menu ends above the button");
});

test("stays below when it fits neither way (Herdr keeps the popup inside the window)", () => {
  assert.deepEqual(dropdownAt({ x: 10, y: 50, h: 24 }, 300, 200), { x: 10, y: 78 });
});

test("an unknown window height opens below", () => {
  assert.deepEqual(dropdownAt(button, 104, null), { x: 424, y: 408 });
  assert.deepEqual(dropdownAt(button, 104, undefined), { x: 424, y: 408 });
});

test("whole pixels, never left of the window, a custom gap", () => {
  assert.deepEqual(dropdownAt({ x: -3.4, y: 100.4, h: 28.8 }, 50, 1000), { x: 0, y: 133 });
  assert.deepEqual(dropdownAt(button, 104, 820, 0), { x: 424, y: 404 });
});

test("no usable anchor gives null (the caller opens at the pointer)", () => {
  assert.equal(dropdownAt(null, 104, 820), null);
  assert.equal(dropdownAt({ x: 1, y: 2 }, 104, 820), null);
  assert.equal(dropdownAt({ x: NaN, y: 2, h: 3 }, 104, 820), null);
  assert.deepEqual(dropdownAt(button, -5, 820), { x: 424, y: 408 }, "a bad height counts as 0");
});

test("menuHeight: the Team menu's three rows with their hints, growing with the office's and the app's zoom", () => {
  // Measured in the app at zoom 1 and K 1.15: the three-row menu is about 174 points.
  assert.equal(menuHeight(3, 1.15, 1), 174);
  assert.equal(menuHeight(3, 1.15, 1.25), Math.ceil((1.15 * 49 + 3 * 24 * LINE + 2) * 1.25));
  assert.ok(menuHeight(3, 1.15, 1.25) > menuHeight(3, 1.15, 1));
  assert.ok(menuHeight(2) < menuHeight(3));
  assert.equal(menuHeight(0), menuHeight(1));
  assert.equal(menuHeight(3, 1.15, 0), menuHeight(3, 1.15, 1), "an unknown zoom is 1");
  // The flip uses it: a menu that would run past the window opens above.
  const button = { x: 20, y: 700, h: 28 };
  assert.ok(dropdownAt(button, menuHeight(3, 1.15, 1.25), 820).y < button.y);
  assert.equal(dropdownAt(button, menuHeight(3, 1.15, 1), 1000).y, 700 + 28 + GAP);
});

test("fitSize: what a dialog wants, no wider than the window has room for", () => {
  assert.equal(fitSize(640, 1600), 640);
  assert.equal(fitSize(640, 600), 552, "24 points each side");
  assert.equal(fitSize(640, 200), 280, "never under the least");
  assert.equal(fitSize(200, 100), 200, "a small want stays");
  assert.equal(fitSize(640, null), 640);
  assert.equal(fitSize(640, 0), 640);
});
