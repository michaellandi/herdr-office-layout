import { test } from "node:test";
import assert from "node:assert/strict";
import { CAST, castIndex, helperCast, castByIndex, assignCasts, pickCast } from "../../../mods/office/src/identity.js";
import { fnv } from "../../../mods/office/src/text.js";
import { CAST_IDS } from "./fixtures.mjs";

const names = (n, prefix = "t") => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

test("the cast: seven people, in the order the art and the docs use", () => {
  assert.deepEqual(CAST.map((c) => c.id), CAST_IDS);
  assert.deepEqual(CAST.map((c) => c.name), ["Ada", "Bo", "Cass", "Dev", "Ede", "Fen", "Gus"]);
  for (const c of CAST) {
    assert.match(c.body, /^#[0-9A-Fa-f]{6}$/);
    assert.equal(c.name.toLowerCase(), c.id);
  }
  assert.equal(new Set(CAST.map((c) => c.body)).size, CAST.length, "every body colour is different");
});

test("castIndex: the FNV-1a hash of the key, mod seven, stable", () => {
  assert.equal(fnv(""), 2166136261);
  assert.equal(fnv("a"), 0xe40c292c);
  assert.equal(castIndex("t1"), fnv("t1") % 7);
  assert.equal(castIndex("t1"), castIndex("t1"));
  for (const k of ["", "t1", "studio/t9", "日本", null, undefined]) {
    const i = castIndex(k);
    assert.ok(Number.isInteger(i) && i >= 0 && i < 7, String(k));
  }
});

test("castByIndex: wraps in both directions; junk is the first of the cast", () => {
  assert.equal(castByIndex(0), CAST[0]);
  assert.equal(castByIndex(6), CAST[6]);
  assert.equal(castByIndex(7), CAST[0]);
  assert.equal(castByIndex(-1), CAST[6]);
  assert.equal(castByIndex(-8), CAST[6]);
  assert.equal(castByIndex(15), CAST[1]);
  for (const v of [1.5, NaN, "2", null, undefined, Infinity]) assert.equal(castByIndex(v), CAST[0], String(v));
});

test("helperCast: its own hash, walking forward past a parent's look", () => {
  const own = CAST[castIndex("t5")];
  assert.equal(helperCast("t5", new Set()), own);
  assert.equal(helperCast("t5", own.id), CAST[(castIndex("t5") + 1) % 7], "a string is one look to avoid");
  assert.equal(helperCast("t5", new Set([own.id])), CAST[(castIndex("t5") + 1) % 7]);
  const two = new Set([own.id, CAST[(castIndex("t5") + 1) % 7].id]);
  assert.equal(helperCast("t5", two), CAST[(castIndex("t5") + 2) % 7]);
});

test("helperCast: avoids every taken look while one is free", () => {
  for (let k = 0; k < 6; k += 1) {
    const taken = new Set(CAST_IDS.slice(0, k));
    const got = helperCast("t9", taken);
    assert.ok(!taken.has(got.id) || k >= 7, `${k} taken`);
  }
  const six = new Set(CAST_IDS.filter((id) => id !== "dev"));
  assert.equal(helperCast("anything", six).id, "dev", "the one free look is found");
});

test("helperCast: when every look is taken it still answers, with its own", () => {
  const all = new Set(CAST_IDS);
  assert.equal(helperCast("t5", all), CAST[castIndex("t5")]);
});

test("assignCasts: up to seven agents all look different", () => {
  for (let n = 1; n <= 7; n += 1) {
    for (const prefix of ["t", "agent-", "studio/t"]) {
      const out = assignCasts(names(n, prefix));
      assert.equal(new Set(Object.values(out)).size, n, `${n} agents, prefix ${prefix}`);
      assert.deepEqual(Object.keys(out).sort(), names(n, prefix).sort());
    }
  }
});

test("assignCasts: more than seven agents reuse looks, and everyone gets one", () => {
  const out = assignCasts(names(20));
  assert.equal(Object.keys(out).length, 20);
  assert.ok(Object.values(out).every((i) => Number.isInteger(i) && i >= 0 && i < 7));
  assert.equal(new Set(Object.values(out)).size, 7, "all seven are used");
});

test("assignCasts: the result does not depend on the order the addresses arrive in", () => {
  const a = assignCasts(["t3", "t1", "t2", "t4"]);
  const b = assignCasts(["t4", "t2", "t1", "t3"]);
  assert.deepEqual(a, b);
});

test("assignCasts: a saved look sticks, and a new agent never repaints the people already there", () => {
  const first = assignCasts(["t1", "t2", "t3"]);
  const second = assignCasts(["t1", "t2", "t3", "t4"], first);
  for (const a of ["t1", "t2", "t3"]) assert.equal(second[a], first[a], a);
  assert.ok(!Object.values(first).includes(second.t4), "the new one takes a free look");
  const third = assignCasts(["t1", "t2", "t3", "t4", "t5", "t6", "t7"], second);
  for (const a of ["t1", "t2", "t3", "t4"]) assert.equal(third[a], second[a]);
  assert.equal(new Set(Object.values(third)).size, 7);
});

test("assignCasts: someone who left is forgotten and their look is free again", () => {
  const first = assignCasts(["t1", "t2", "t3"]);
  const second = assignCasts(["t1", "t3"], first);
  assert.deepEqual(Object.keys(second).sort(), ["t1", "t3"]);
  assert.equal(second.t1, first.t1);
  assert.equal(second.t3, first.t3);
});

test("assignCasts: saved looks that clash are sorted out once there is room, and kept when the floor is busy", () => {
  const roomy = assignCasts(["t1", "t2"], { t1: 3, t2: 3 });
  assert.notEqual(roomy.t1, roomy.t2, "two agents cannot share while there is room");
  assert.equal(roomy.t1, 3, "the first keeps it (in saved order)");
  const busy = assignCasts(names(9), Object.fromEntries(names(9).map((a) => [a, 3])));
  assert.ok(Object.values(busy).filter((i) => i === 3).length > 1, "on a busy floor, repeats are kept");
  assert.equal(Object.keys(busy).length, 9);
});

test("assignCasts: saved indexes out of range wrap; junk is ignored", () => {
  const out = assignCasts(["t1", "t2", "t3"], { t1: 9, t2: "4", t3: 1.5, ghost: 2 });
  assert.equal(out.t1, 2, "9 mod 7");
  assert.notEqual(out.t2, "4");
  assert.ok(Number.isInteger(out.t2) && Number.isInteger(out.t3));
  assert.equal(out.ghost, undefined);
  assert.deepEqual(assignCasts([], { t1: 1 }), {});
  assert.deepEqual(assignCasts(["t1"], null).t1 >= 0, true);
  assert.deepEqual(assignCasts(["t1"], undefined), assignCasts(["t1"], {}));
});

test("assignCasts: does not change the saved map it is given", () => {
  const saved = { t1: 2, t2: 2 };
  const before = JSON.stringify(saved);
  assignCasts(["t1", "t2", "t3"], saved);
  assert.equal(JSON.stringify(saved), before);
});

test("assignCasts: a negative saved index is kept as a number inside range", { todo: "bug: assignCasts does index % 7 on a saved negative index, so -1 stays -1 and CAST[-1] is undefined (castByIndex wraps it, assignCasts does not)" }, () => {
  const out = assignCasts(["t1"], { t1: -1 });
  assert.ok(out.t1 >= 0 && out.t1 < 7, `got ${out.t1}`);
});

test("pickCast: the chosen agent gets the look; whoever had it loses it", () => {
  const saved = { t1: 2, t2: 5, t3: 0 };
  const next = pickCast(saved, "t1", 5);
  assert.equal(next.t1, 5);
  assert.equal(next.t2, undefined, "t2 had it and loses it");
  assert.equal(next.t3, 0);
  assert.deepEqual(saved, { t1: 2, t2: 5, t3: 0 }, "the input is not changed");
});

test("pickCast: indexes wrap, an agent picking its own look changes nothing, junk is tolerated", () => {
  assert.equal(pickCast({}, "t1", 9).t1, 2);
  assert.equal(pickCast({}, "t1", -1).t1, 6);
  assert.deepEqual(pickCast({ t1: 3 }, "t1", 3), { t1: 3 });
  assert.deepEqual(pickCast(null, "t1", 1), { t1: 1 });
  assert.deepEqual(pickCast(undefined, "t1", 1), { t1: 1 });
  assert.doesNotThrow(() => pickCast({}, "t1", "x"));
});

test("pickCast then assignCasts: the displaced agent gets a free look on the next pass", () => {
  const first = assignCasts(["t1", "t2", "t3"]);
  const picked = pickCast(first, "t1", first.t2);
  const next = assignCasts(["t1", "t2", "t3"], picked);
  assert.equal(next.t1, first.t2);
  assert.equal(new Set(Object.values(next)).size, 3);
});
