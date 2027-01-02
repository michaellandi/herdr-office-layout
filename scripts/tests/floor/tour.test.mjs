// tour.js: when the tour opens by itself (first install, then only when TOUR_VERSION goes up), "Don't show this again", and the cards.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as T from "../../../mods/office/src/tour.js";

test("a first install opens the tour once; the state keeps the tour version", () => {
  assert.equal(T.TOUR_VERSION, 1);
  const p = T.tourPlan(null);
  assert.equal(p.open, true);
  assert.deepEqual(p.state, { seen: 1, never: false });
  assert.equal(T.tourPlan(p.state).open, false, "not again on the next start");
});

test("an office update does not open it; a newer tour does, once", () => {
  assert.equal(T.tourPlan({ seen: 1 }).open, false, "same tour, whatever the office version");
  const p = T.tourPlan({ seen: 1 }, { tour: 2 });
  assert.deepEqual([p.open, p.state.seen], [true, 2]);
  assert.equal(T.tourPlan(p.state, { tour: 2 }).open, false, "not again until the tour changes");
  assert.equal(T.tourPlan({ seen: 3 }, { tour: 2 }).open, false, "a newer seen (a downgrade) does not open it");
});

test("an old state that kept an office version counts as tour 1 seen", () => {
  assert.deepEqual(T.cleanTour({ seen: "1.7.0" }), { seen: 1, never: false });
  assert.equal(T.tourPlan({ seen: "1.7.0" }).open, false, "an office that showed the old tour does not show tour 1 again");
  assert.equal(T.tourPlan({ seen: "1.7.0" }, { tour: 2 }).open, true, "but does show tour 2");
  assert.deepEqual(T.tourPlan({ seen: "1.6.0", label: { version: "1.7.0", since: 5 } }).state, { seen: 1, never: false }, "the older label fields are dropped");
});

test("quiet: the demo floor, test homes, and 'Don't show this again'", () => {
  assert.equal(T.tourPlan(null, { quiet: true }).open, false);
  assert.equal(T.tourPlan({ seen: 1, never: true }, { tour: 2 }).open, false, "never wins over a newer tour");
  assert.equal(T.tourPlan({ never: true }).open, false);
  for (const p of ["/tmp/x", "/private/tmp/x", "/var/folders/ab/T/x", "/private/var/folders/ab/T/x", ""]) assert.equal(T.quietHome(p), true, p);
  for (const p of ["/Users/you/.config/herdr-app", "/home/you/.config/herdr-app"]) assert.equal(T.quietHome(p), false, p);
});

test("tourDone: opened marks this tour seen, never is kept and never cleared", () => {
  assert.deepEqual(T.tourDone({ seen: "1.6.0" }), { seen: 1, never: false });
  assert.deepEqual(T.tourDone({}, { never: true }), { seen: 1, never: true });
  assert.deepEqual(T.tourDone({ never: true }, { never: false }), { seen: 1, never: true }, "an untick on a later open does not clear it");
  assert.deepEqual(T.tourDone({ seen: 3 }, { tour: 2 }), { seen: 3, never: false }, "never goes back");
  assert.deepEqual(T.tourDone(null, { tour: 2 }), { seen: 2, never: false });
});

test("cleanTour drops odd values", () => {
  assert.deepEqual(T.cleanTour(null), { seen: null, never: false });
  assert.deepEqual(T.cleanTour({ seen: 0, never: "yes" }), { seen: null, never: false });
  assert.deepEqual(T.cleanTour({ seen: 1.5 }), { seen: null, never: false });
  assert.deepEqual(T.cleanTour({ seen: "", never: true }), { seen: null, never: true });
  assert.deepEqual(T.cleanTour({ seen: 2, never: true }), { seen: 2, never: true });
});

test("buttons: Back from the second card, Next until the last, Got it on it, Skip tour until it", () => {
  const two = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(T.tourButtons(0, two), { back: false, next: true, nextLabel: "Next", done: false, skip: true, counter: "1 of 2" });
  assert.deepEqual(T.tourButtons(1, two), { back: true, next: false, nextLabel: "Next", done: true, skip: false, counter: "2 of 2" });
  assert.deepEqual(T.tourButtons(0, [{ id: "a" }]), { back: false, next: false, nextLabel: "Next", done: true, skip: false, counter: "1 of 1" });
});

test("the cover: Show me and Skip tour, no Back and no count; the how-to cards count 1 of 3 to 3 of 3", () => {
  assert.deepEqual(T.tourButtons(0), { back: false, next: true, nextLabel: "Show me", done: false, skip: true, counter: null });
  assert.deepEqual([1, 2, 3].map((i) => T.tourButtons(i).counter), ["1 of 3", "2 of 3", "3 of 3"]);
  assert.deepEqual([1, 2, 3].map((i) => T.tourButtons(i).nextLabel), ["Next", "Next", "Next"]);
  assert.equal(T.tourButtons(1).back, true, "Back from Hire goes to the cover");
  assert.equal(T.tourButtons(3).done, true);
  assert.equal(T.CARDS.filter((c) => c.cover).length, 1, "one cover");
  assert.equal(T.WELCOME, undefined, "the cover replaces the welcome line");
});

test("the cards: the cover, then Hire, helpers and the Agent Graph, with t81's text, and their GIFs ship in the mod at the size each card says, under 1 MB", () => {
  assert.deepEqual(T.CARDS.map((c) => c.id), ["cover", "hire", "helpers", "graph"]);
  assert.deepEqual(T.CARDS.map((c) => c.title), ["Want to run a team of agents?", "Hire an agent", "Let it hire helpers", "Open the Agent Graph"]);
  assert.equal(T.CARDS[0].body, "Here's how to hand out work, in three quick stops.");
  assert.equal(T.REOPEN, "You can reopen the tour from Settings.");
  assert.deepEqual(T.CARDS.map((c) => [c.w, c.h]), [[480, 300], [480, 300], [480, 300], [480, 300]], "each picture is 480x300");
  assert.deepEqual(T.PICTURE, { w: 480, h: 300 }, "the box is as big as the tallest picture, so the card does not jump");
  for (const c of T.CARDS) {
    assert.match(c.gif, /^mods\/office\/assets\/tour\/[a-z]+\.gif$/, "a path inside the mod: image() draws nothing from an absolute path");
    const file = fileURLToPath(new URL(`../../../${c.gif}`, import.meta.url));
    assert.ok(existsSync(file), `${c.gif} exists`);
    assert.ok(statSync(file).size < 1024 * 1024, `${c.gif} is under 1 MB`);
    const head = readFileSync(file).subarray(0, 10);
    assert.deepEqual([head.toString("latin1", 0, 6), head.readUInt16LE(6), head.readUInt16LE(8)], ["GIF89a", c.w, c.h], `${c.gif} is ${c.w}x${c.h}`);
    assert.ok(!/—/.test(c.body + c.title), "no em dashes");
  }
});
