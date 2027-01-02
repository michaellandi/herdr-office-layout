// The desk card's space row shows the space and nothing to press: hiring into a
// space is the room's + HIRE and the Into picker in Team > + Hire. draw.js imports
// Herdr's modules, so this reads its source.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const DRAW = readFileSync(new URL("../../../mods/office/src/draw.js", import.meta.url), "utf8");

test("the desk card's space row has no + Hire here key", () => {
  assert.doesNotMatch(DRAW, /Hire here/);
  assert.doesNotMatch(DRAW, /card-hire-/);
  const row = DRAW.slice(DRAW.indexOf('.child("space"))'), DRAW.indexOf(".child(line(\"status\""));
  assert.ok(row.length > 0 && row.length < 400, "the space row is found");
  assert.doesNotMatch(row, /openHire|smallKey/);
});

test("a room still has its + HIRE, which opens Hire into that room's space", () => {
  assert.match(DRAW, /\.child\("\+ HIRE"\)/);
  assert.match(DRAW, /openHire\(/);
});
