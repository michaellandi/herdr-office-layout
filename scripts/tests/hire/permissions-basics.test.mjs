import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as P from "../../../mods/office/src/permissions.js";
import { useSettings, noSettings, term, L } from "./fixtures.mjs";

beforeEach(() => noSettings());

test("cleanLimit: whole numbers 1..999, everything else is the default", () => {
  assert.equal(P.cleanLimit(5), 5);
  assert.equal(P.cleanLimit("12"), 12);
  assert.equal(P.cleanLimit(" 7 "), 7);
  assert.equal(P.cleanLimit(1), 1);
  assert.equal(P.cleanLimit(999), 999);
  assert.equal(P.cleanLimit(1000), 999, "above the top is cut to it");
  assert.equal(P.cleanLimit(1e9), 999);
  for (const bad of [0, -3, 2.5, NaN, Infinity, "abc", "", null, undefined, {}, [], true]) {
    assert.equal(P.cleanLimit(bad), P.LIMIT_DEFAULT, `${String(bad)} is the default`);
  }
  assert.equal(P.cleanLimit("4abc"), 4, "parseInt reads a leading number");
});

test("maxLimit, startMax, hireDefault, talkDefault: no source means the built-in defaults", () => {
  assert.equal(P.maxLimit(), 100);
  assert.equal(P.startMax(), 3);
  assert.equal(P.hireDefault(), "helpers");
  assert.equal(P.talkDefault(), "family");
});

test("a source is read per call and its failures are swallowed", () => {
  useSettings({ [P.LIMIT_DOC]: 8, [P.START_MAX_DOC]: 2, [P.HIRE_DEFAULT_DOC]: "off", [P.TALK_DEFAULT_DOC]: "space" });
  assert.deepEqual([P.maxLimit(), P.startMax(), P.hireDefault(), P.talkDefault()], [8, 2, "off", "space"]);
  P.setLimitSource(() => { throw new Error("core is gone"); });
  assert.deepEqual([P.maxLimit(), P.startMax(), P.hireDefault(), P.talkDefault()], [100, 3, "helpers", "family"]);
  P.setLimitSource("not a function");
  assert.equal(P.maxLimit(), 100, "a non-function source is ignored");
});

test("cleanStart: 1..limit, unset or bad is 3 cut to the limit", () => {
  assert.equal(P.cleanStart(undefined), 3);
  assert.equal(P.cleanStart("x"), 3);
  assert.equal(P.cleanStart(0), 3, "0 is not a count");
  assert.equal(P.cleanStart(-1), 3);
  assert.equal(P.cleanStart(50), 50);
  assert.equal(P.cleanStart(500, 20), 20, "never above the limit");
  assert.equal(P.cleanStart(undefined, 2), 2, "the default 3 is cut to a limit of 2");
  assert.equal(P.cleanStart(undefined, 1), 1);
  assert.equal(P.cleanStart(5, 0), 1, "a degenerate limit still leaves 1");
  useSettings({ [P.LIMIT_DOC]: 4, [P.START_MAX_DOC]: 9 });
  assert.equal(P.startMax(), 4, "New cards allow is cut to the helper limit in force");
});

test("cleanHireDefault and cleanTalkDefault accept only known words", () => {
  assert.equal(P.cleanHireDefault("off"), "off");
  assert.equal(P.cleanHireDefault("everyone"), "helpers");
  assert.equal(P.cleanHireDefault(undefined), "helpers");
  for (const w of P.TALK) assert.equal(P.cleanTalkDefault(w), w);
  assert.equal(P.cleanTalkDefault("ALL"), "family", "case matters");
  assert.equal(P.cleanTalkDefault(null), "family");
});

test("clampMax: typed numbers go 1..limit, and a helper's ceiling lowers the top", () => {
  assert.equal(P.clampMax(5), 5);
  assert.equal(P.clampMax("5"), 5);
  assert.equal(P.clampMax(0), 1);
  assert.equal(P.clampMax(-4), 1);
  assert.equal(P.clampMax(2.9), 2, "fractions are truncated");
  assert.equal(P.clampMax(1000), 100, "cut to the default limit of 100");
  assert.equal(P.clampMax("abc"), null);
  assert.equal(P.clampMax(""), null);
  assert.equal(P.clampMax(undefined), null);
  assert.equal(P.clampMax(NaN), null);
  assert.equal(P.clampMax(50, 4), 4, "a helper never goes over its inherited limit");
  assert.equal(P.clampMax(2, 4), 2);
  assert.equal(P.clampMax(500, 0), 100, "a top below 1 is ignored");
  assert.equal(P.clampMax(500, 2.5), 100, "a non-integer top is ignored");
  useSettings({ [P.LIMIT_DOC]: 6 });
  assert.equal(P.clampMax(50), 6);
  assert.equal(P.clampMax(50, 9), 6, "the helper limit still wins over a larger top");
});

test("readPerms: defaults, Settings defaults, and unknown values", () => {
  assert.deepEqual(P.readPerms(null), { hire: "helpers", talk: "family", max: 3 });
  assert.deepEqual(P.readPerms({}), { hire: "helpers", talk: "family", max: 3 });
  assert.deepEqual(P.readPerms({ [L.hire]: "off", [L.talk]: "all", [L.max]: "7" }), { hire: "off", talk: "all", max: 7 });
  // An unknown word is off (fail closed), an empty one is "unset".
  assert.equal(P.readPerms({ [L.hire]: "yes" }).hire, "off");
  assert.equal(P.readPerms({ [L.talk]: "everyone" }).talk, "off");
  assert.equal(P.readPerms({ [L.hire]: "" }).hire, "helpers");
  assert.equal(P.readPerms({ [L.talk]: "" }).talk, "family");
  // A bad number falls to the start number.
  for (const bad of ["0", "-2", "x", "", "1.5e3"]) {
    const m = P.readPerms({ [L.max]: bad }).max;
    assert.equal(m, bad === "1.5e3" ? 1 : 3, `max label ${JSON.stringify(bad)}`);
  }
  assert.equal(P.readPerms({ [L.max]: "5000" }).max, 100, "a number over the limit is cut");
  useSettings({ [P.HIRE_DEFAULT_DOC]: "off", [P.TALK_DEFAULT_DOC]: "all", [P.START_MAX_DOC]: 5, [P.LIMIT_DOC]: 20 });
  assert.deepEqual(P.readPerms({}), { hire: "off", talk: "all", max: 5 });
  assert.equal(P.readPerms({ [L.hire]: "helpers" }).hire, "helpers", "a label beats the default");
});

test("narrow and clampPerms take the lower of each switch", () => {
  const a = { hire: "helpers", talk: "all", max: 9 };
  const b = { hire: "helpers", talk: "family", max: 4 };
  assert.deepEqual(P.narrow(a, b), { hire: "helpers", talk: "family", max: 4 });
  assert.deepEqual(P.narrow(b, a), { hire: "helpers", talk: "family", max: 4 }, "symmetric");
  assert.deepEqual(P.clampPerms({ hire: "helpers", talk: "space", max: 2 }, { hire: "off", talk: "off", max: 1 }), { hire: "off", talk: "off", max: 1 });
  assert.equal(P.clampPerms, P.narrow);
  for (const t of P.TALK) assert.deepEqual(P.narrow({ hire: "off", talk: t, max: 3 }, { hire: "off", talk: t, max: 3 }).talk, t);
  // The order is off < family < space < all.
  assert.equal(P.narrow({ hire: "off", talk: "space", max: 1 }, { hire: "off", talk: "family", max: 1 }).talk, "family");
  assert.equal(P.narrow({ hire: "off", talk: "all", max: 1 }, { hire: "off", talk: "space", max: 1 }).talk, "space");
});

test("claimsOf: absent or unknown labels claim nothing", () => {
  assert.deepEqual(P.claimsOf(null), { hire: null, talk: null, max: null });
  assert.deepEqual(P.claimsOf({ [L.hire]: "maybe", [L.talk]: "x", [L.max]: "0" }), { hire: null, talk: null, max: null });
  assert.deepEqual(P.claimsOf({ [L.hire]: "off", [L.talk]: "all", [L.max]: "250" }), { hire: "off", talk: "all", max: 100 });
});

test("limitsOf and recordLimits keep only what a card narrowed", () => {
  assert.deepEqual(P.limitsOf(null), { hire: null, talk: null, max: null });
  assert.deepEqual(P.limitsOf({ hire: "x", talk: "family", max: "3" }), { hire: null, talk: "family", max: 3 });
  assert.deepEqual(P.limitsOf({ max: 0 }), { hire: null, talk: null, max: null });
  const t = term("t2", { created: 42 });
  assert.deepEqual(P.recordLimits(t, null, { hire: "off" }), { created: 42, hire: "off" });
  const old = { created: 42, hire: "off", max: 2, allowed: true };
  assert.deepEqual(P.recordLimits(t, old, { hire: null }), { created: 42, max: 2, allowed: true }, "null un-narrows a field");
  assert.deepEqual(P.recordLimits(t, old, { talk: "off" }), { created: 42, hire: "off", max: 2, talk: "off", allowed: true });
  assert.deepEqual(P.recordLimits(t, old, {}), old, "no change keeps the record");
  assert.equal(P.recordLimits({ address: "t9" }, null, {}).created, null, "no created_ms is null, not undefined");
  assert.deepEqual(old, { created: 42, hire: "off", max: 2, allowed: true }, "the old record is not mutated");
  assert.deepEqual(P.recordLimits(t, "junk", { max: 1 }), { created: 42, max: 1 }, "a non-object old record is ignored");
});

test("cardRecord: matches by address and created_ms, never a newer terminal's", () => {
  const t = term("t1", { created: 10 });
  const grants = { t1: { created: 10, hire: "off", max: 1, talk: "off" } };
  assert.equal(P.cardRecord(grants, t), grants.t1);
  assert.equal(P.cardRecord(grants, term("t1", { created: 11 })), null, "a reused address is not the same card");
  assert.equal(P.cardRecord({ t1: { hire: "off" } }, t) !== null, true, "a record with no created matches");
  assert.equal(P.cardRecord(grants, { address: "t1" }) !== null, true, "a terminal with no created_ms matches by address");
  assert.equal(P.cardRecord(grants, null), null);
  assert.equal(P.cardRecord(null, t), null);
  assert.equal(P.cardRecord({ t1: "junk" }, t), null);
  assert.equal(P.cardRecord(grants, term("t7")), null);
});

test("recordFor writes created and the three switches, plus extras", () => {
  const t = term("t1", { created: 5 });
  assert.deepEqual(P.recordFor(t, { hire: "off", max: 2, talk: "all" }), { created: 5, hire: "off", max: 2, talk: "all" });
  assert.deepEqual(P.recordFor(t, { hire: "helpers", max: 2, talk: "all" }, { allowed: true }).allowed, true);
  assert.equal(P.recordFor(null, { hire: "off", max: 1, talk: "off" }).created, null);
});

test("settle: a label can ask for less than the card, never more", () => {
  const rec = { created: 1, hire: "helpers", max: 4, talk: "space" };
  // Labels equal to the card.
  let r = P.settle({ [L.hire]: "helpers", [L.max]: "4", [L.talk]: "space" }, rec);
  assert.deepEqual(r.perms, { hire: "helpers", max: 4, talk: "space" });
  assert.deepEqual(r.extra, []);
  // Labels asking for less are honoured.
  r = P.settle({ [L.hire]: "off", [L.max]: "2", [L.talk]: "family" }, rec);
  assert.deepEqual(r.perms, { hire: "off", max: 2, talk: "family" });
  assert.deepEqual(r.extra, []);
  // Labels asking for more are not counted, and are named.
  r = P.settle({ [L.hire]: "helpers", [L.max]: "9", [L.talk]: "all" }, rec);
  assert.deepEqual(r.perms, { hire: "helpers", max: 4, talk: "space" });
  assert.deepEqual(r.extra, ["up to 9 helpers", "talk to any agent"]);
  // Hire granted over a card that says off.
  r = P.settle({ [L.hire]: "helpers", [L.max]: "6" }, { created: 1, hire: "off", max: 3, talk: "family" });
  assert.deepEqual(r.perms, { hire: "off", max: 3, talk: "family" });
  assert.deepEqual(r.extra, ["hire up to 6"]);
  // A raised number on a card with hire off is not a grant (hiring stays off, nothing to name).
  r = P.settle({ [L.max]: "9" }, { created: 1, hire: "off", max: 3, talk: "family" });
  assert.deepEqual(r.extra, []);
});

test("settle: missing labels follow the record, so changing a Settings default never moves a card", () => {
  const rec = { created: 1, hire: "off", max: 2, talk: "off" };
  useSettings({ [P.HIRE_DEFAULT_DOC]: "helpers", [P.TALK_DEFAULT_DOC]: "all", [P.START_MAX_DOC]: 9 });
  const r = P.settle({}, rec);
  assert.deepEqual(r.perms, { hire: "off", max: 2, talk: "off" });
  assert.deepEqual(r.extra, [], "missing labels claim nothing");
});

test("settle: no record means the Settings defaults and labels may only lower them", () => {
  useSettings({ [P.HIRE_DEFAULT_DOC]: "helpers", [P.TALK_DEFAULT_DOC]: "family", [P.START_MAX_DOC]: 3 });
  let r = P.settle({ [L.hire]: "helpers", [L.max]: "50", [L.talk]: "all" }, null);
  assert.deepEqual(r.perms, { hire: "helpers", max: 3, talk: "family" }, "self-granted switches are not counted");
  assert.deepEqual(r.extra, ["up to 50 helpers", "talk to any agent"]);
  r = P.settle({ [L.hire]: "off" }, null);
  assert.equal(r.perms.hire, "off");
  r = P.settle({}, null);
  assert.deepEqual(r.perms, { hire: "helpers", max: 3, talk: "family" });
  // A record without switches (a helper's "allowed" record) counts as no record.
  r = P.settle({}, { created: 1, allowed: true });
  assert.deepEqual(r.perms, { hire: "helpers", max: 3, talk: "family" });
});

test("settle: a hire label granted over Default Hire off is named, with the label's own number", () => {
  useSettings({ [P.HIRE_DEFAULT_DOC]: "off" });
  const r = P.settle({ [L.hire]: "helpers", [L.max]: "5" }, null);
  assert.equal(r.perms.hire, "off");
  assert.deepEqual(r.extra, ["hire up to 5"]);
});

test("labels from a lowered limit: numbers in force are cut, records are kept", () => {
  const rec = { created: 1, hire: "helpers", max: 40, talk: "family" };
  useSettings({ [P.LIMIT_DOC]: 10 });
  const r = P.settle({ [L.hire]: "helpers", [L.max]: "40", [L.talk]: "family" }, rec);
  assert.equal(r.perms.max, 10, "cut to the limit");
  assert.equal(rec.max, 40, "the record itself keeps the person's number");
  assert.deepEqual(r.extra, []);
});

test("seedGrants: only terminals with office.* labels get a record", () => {
  const ts = [
    term("t1", { created: 1, labels: { [L.hire]: "off", [L.talk]: "all", [L.max]: "2" } }),
    term("t2", { created: 2, labels: { [L.allowed]: "1" } }),
    term("t3", { created: 3, labels: { [L.hire]: "helpers", [L.allowed]: "1" } }),
    term("t4", { created: 4, labels: { "herdr.space": "harbor" } }),
    term("t5", { created: 5 }),
    null,
    {},
  ];
  const g = P.seedGrants(ts);
  assert.deepEqual(Object.keys(g).sort(), ["t1", "t2", "t3"]);
  assert.deepEqual(g.t1, { created: 1, hire: "off", max: 2, talk: "all" });
  assert.deepEqual(g.t2, { created: 2, allowed: true });
  assert.deepEqual(g.t3, { created: 3, hire: "helpers", max: 3, talk: "family", allowed: true }, "allowed survives a switch record");
  assert.deepEqual(P.seedGrants(null), {});
  assert.deepEqual(P.seedGrants([term("t9", { labels: { [L.talk]: "space" }, created: undefined })]).t9.talk, "space");
});

test("pruneGrants drops gone terminals and reused addresses, and returns the same object when nothing changes", () => {
  const grants = { t1: { created: 1, hire: "off", max: 1, talk: "off" }, t2: { created: 2 }, t3: { created: 3 } };
  const live = [term("t1", { created: 1 }), term("t2", { created: 2 }), term("t3", { created: 99 })];
  const out = P.pruneGrants(grants, live);
  assert.deepEqual(Object.keys(out), ["t1", "t2"], "t3 was reused by a newer terminal");
  assert.notEqual(out, grants);
  const same = P.pruneGrants(out, live);
  assert.equal(same, out, "unchanged: same object, so callers can skip a write");
  assert.equal(P.pruneGrants(grants, []), grants, "an empty terminal list prunes nothing (the core may be mid-start)");
  assert.equal(P.pruneGrants(null, live), null);
  assert.equal(P.pruneGrants(undefined, live), undefined);
});

test("ownForm writes an address as its own core does", () => {
  assert.equal(P.ownForm("studio/t5", "studio/t1"), "t1");
  assert.equal(P.ownForm("studio/t5", "other/t1"), "other/t1");
  assert.equal(P.ownForm("t5", "t1"), "t1");
  assert.equal(P.ownForm("studio/t5", "t1"), "t1");
  assert.equal(P.ownForm("studiox/t5", "studio/t1"), "studio/t1", "a prefix of another machine's name is not the same machine");
  assert.equal(P.ownForm(undefined, undefined), "");
});

test("permTip: each choice's tooltip says what it does, asked and watched, never more than is true", () => {
  assert.equal(P.permTip("hire", "off", { max: 3 }, "end"), "Off: asked not to start helpers; any it starts are ended");
  assert.equal(P.permTip("hire", "helpers", { max: 4 }, "show"), "Helpers: may start up to 4 helpers over its whole tree; extras are flagged");
  assert.match(P.permTip("hire", "off", { max: 1 }, undefined), /flagged$/, "anything but end is shown, not ended");
  assert.equal(P.permTip("talk", "off", {}, "show"), "Off: reports to its parent only. Asked, not enforced: messages cannot be watched");
  assert.match(P.permTip("talk", "family", {}, "show"), /^Family: the desk and every helper\./);
  assert.match(P.permTip("talk", "space", {}, "show"), /^Space: everyone in this space\./);
  assert.match(P.permTip("talk", "all", {}, "show"), /^Anyone: any agent\./);
  assert.equal(P.permTip("talk", "odd", {}, "show"), "odd. Asked, not enforced: messages cannot be watched");
});


test("TALK_WORDS has a phrase for every Talk value", () => {
  for (const w of P.TALK) assert.ok(P.TALK_WORDS[w], w);
});
