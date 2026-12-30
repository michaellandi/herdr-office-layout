import { test } from "node:test";
import assert from "node:assert/strict";
import { settingsValue, fromSettings, SETTINGS_DOC, SETTINGS_V, DOC_NAME } from "../../../mods/office/src/settingsdoc.js";
import { LIMIT_DOC, START_MAX_DOC, HIRE_DEFAULT_DOC, TALK_DEFAULT_DOC } from "../../../mods/office/src/permissions.js";
import { catalog } from "./fixtures.mjs";

const reader = (shared) => (name) => shared[name];

test("the document name is one hc accepts", () => {
  assert.equal(SETTINGS_DOC, "office.settings");
  assert.equal(DOC_NAME.test(SETTINGS_DOC), true);
  for (const ok of ["a", "a.b_c-d", "x".repeat(32), "0"]) assert.equal(DOC_NAME.test(ok), true, ok);
  for (const bad of ["", "x".repeat(33), "office.mcpHires", "has space", "a/b", "UPPER", "a\nb"]) assert.equal(DOC_NAME.test(bad), false, JSON.stringify(bad));
});

test("settingsValue with nothing set is the defaults", () => {
  const v = settingsValue(reader({}), null);
  assert.deepEqual(v, { v: SETTINGS_V, mcpHires: true, send: false, hireLimit: 100, hireStart: 3, hireDefault: "helpers", talkDefault: "family", startPaths: {}, artifactPaths: {}, grants: null, catalog: [], names: {} });
});

test("settingsValue: Office MCP for new hires is off only for exactly false; Answer for me is on only for exactly true", () => {
  assert.equal(settingsValue(reader({ "office.mcpHires": false }), null).mcpHires, false);
  for (const v of [true, undefined, null, 1, "true", "false", "yes", {}]) {
    assert.equal(settingsValue(reader({ "office.mcpHires": v }), null).mcpHires, true, `mcpHires ${JSON.stringify(v)}`);
  }
  assert.equal(settingsValue(reader({ "office.send": true }), null).send, true);
  for (const v of [false, undefined, null, 1, "true", "yes", {}]) {
    assert.equal(settingsValue(reader({ "office.send": v }), null).send, false, `send ${JSON.stringify(v)}`);
  }
});

test("settingsValue cleans numbers and words, and cuts New cards allow to the limit", () => {
  const v = settingsValue(reader({ [LIMIT_DOC]: "8", [START_MAX_DOC]: 20, [HIRE_DEFAULT_DOC]: "everyone", [TALK_DEFAULT_DOC]: "all" }), null);
  assert.equal(v.hireLimit, 8);
  assert.equal(v.hireStart, 8, "never above the limit");
  assert.equal(v.hireDefault, "helpers");
  assert.equal(v.talkDefault, "all");
  assert.equal(settingsValue(reader({ [LIMIT_DOC]: -5 }), null).hireLimit, 100);
  assert.equal(settingsValue(reader({ [LIMIT_DOC]: 5000 }), null).hireLimit, 999);
});

test("settingsValue keeps only absolute start paths", () => {
  const v = settingsValue(reader({ "office.startPaths": { default: "/home/you/code", spaces: { harbor: "/home/you/harbor", web: "relative" } } }), null);
  assert.deepEqual(v.startPaths, { default: "/home/you/code", spaces: { harbor: "/home/you/harbor" } });
  assert.deepEqual(settingsValue(reader({ "office.startPaths": "junk" }), null).startPaths, {});
});

test("settingsValue: grants keep only the known fields, drop junk, and cap at 500 records", () => {
  const grants = {
    t1: { created: 5, hire: "off", talk: "all", max: 4, allowed: true, secret: "no", labels: { x: 1 } },
    t2: { created: null, hire: 7, max: "3", allowed: false },
    t3: null,
    t4: "junk",
    t5: {},
  };
  const v = settingsValue(reader({}), grants);
  assert.deepEqual(v.grants.t1, { created: 5, hire: "off", talk: "all", max: 4, allowed: true });
  assert.deepEqual(v.grants.t2, {}, "wrong types are dropped, null created is dropped");
  assert.equal("t3" in v.grants, false);
  assert.equal("t4" in v.grants, false);
  assert.deepEqual(v.grants.t5, {});
  assert.equal(settingsValue(reader({}), "junk").grants, null);
  const many = Object.fromEntries(Array.from({ length: 800 }, (_, i) => [`t${i}`, { created: i }]));
  assert.equal(Object.keys(settingsValue(reader({}), many).grants).length, 500);
});

test("settingsValue: the catalog keeps key, name, command, match and installed only", () => {
  const messy = [...catalog, { key: "x", run: ["a", 5], extra: "no", installed: "yes" }, { key: "", run: ["a"] }, { key: "y" }, null, { key: "z", run: "a" }];
  const v = settingsValue(reader({ "office.catalog": messy }), null).catalog;
  assert.deepEqual(v.map((a) => a.key), ["kiro", "claude", "codex", "pi", "x"]);
  assert.deepEqual(v[0], { key: "kiro", name: "Kiro", run: ["kiro-cli"], match: ["kiro-cli"], installed: true });
  assert.deepEqual(v[4], { key: "x", name: "x", run: ["a", "5"], installed: false }, "name falls back to the key, installed is exactly true");
  assert.equal(v[2].installed, false);
  assert.equal("extra" in v[4], false);
  assert.deepEqual(settingsValue(reader({ "office.catalog": "junk" }), null).catalog, []);
});

test("settingsValue is JSON safe and holds nothing outside its fields", () => {
  const v = settingsValue(reader({ "office.catalog": catalog, token: "should-not-appear" }), { t1: { created: 1, hire: "off" } });
  assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.doesNotMatch(JSON.stringify(v), /should-not-appear/);
  assert.deepEqual(Object.keys(v).sort(), ["artifactPaths", "catalog", "grants", "hireDefault", "hireLimit", "hireStart", "mcpHires", "names", "send", "startPaths", "talkDefault", "v"]);
});

test("fromSettings reads the document back, for the programs outside the app", () => {
  const doc = settingsValue(reader({ [LIMIT_DOC]: 9, [START_MAX_DOC]: 2, [HIRE_DEFAULT_DOC]: "off", [TALK_DEFAULT_DOC]: "space", "office.mcpHires": true, "office.send": true, "office.catalog": catalog, "office.startPaths": { default: "/home/you/code" } }), { t1: { created: 1, hire: "off", max: 1, talk: "off" } });
  const s = fromSettings(JSON.parse(JSON.stringify(doc)));
  assert.equal(s.mcpHires, true);
  assert.equal(s.send, true);
  assert.deepEqual(s.startPaths, { default: "/home/you/code" });
  assert.deepEqual(s.grants.t1, { created: 1, hire: "off", max: 1, talk: "off" });
  assert.equal(s.catalog.length, 4);
  assert.equal(s.talkDefault, "space");
  assert.equal(s.get(LIMIT_DOC), 9);
  assert.equal(s.get(START_MAX_DOC), 2);
  assert.equal(s.get(HIRE_DEFAULT_DOC), "off");
  assert.equal(s.get(TALK_DEFAULT_DOC), "space");
  assert.equal(s.get("something.else"), undefined);
});

test("fromSettings: no document, another version or junk is null", () => {
  for (const bad of [null, undefined, "x", 5, [], {}, { v: 0 }, { v: 2 }, { v: "1" }]) assert.equal(fromSettings(bad), null, JSON.stringify(bad));
});

test("fromSettings is forgiving about missing or bad fields", () => {
  const s = fromSettings({ v: SETTINGS_V });
  assert.equal(s.mcpHires, false);
  assert.equal(s.send, false);
  assert.deepEqual(s.startPaths, {});
  assert.equal(s.grants, null);
  assert.deepEqual(s.catalog, []);
  assert.equal(s.talkDefault, "family");
  assert.equal(fromSettings({ v: 1, mcpHires: "true" }).mcpHires, false);
  assert.equal(fromSettings({ v: 1, grants: "x" }).grants, null);
  assert.equal(fromSettings({ v: 1, catalog: {} }).catalog.length, 0);
  assert.equal(fromSettings({ v: 1, talkDefault: "nobody" }).talkDefault, "family");
});

test("settingsValue: desk names as the floor shows them, cleaned, and read back", () => {
  const v = settingsValue(reader({}), null, { t1: "  Ada  ", t2: "x".repeat(60), t3: "", t4: 7, t5: null });
  assert.deepEqual(v.names, { t1: "Ada", t2: "x".repeat(40) }, "trimmed, cut to 40, empty and non-strings dropped");
  assert.deepEqual(settingsValue(reader({}), null, "nope").names, {});
  assert.deepEqual(fromSettings(v).names, { t1: "Ada", t2: "x".repeat(40) });
  assert.deepEqual(fromSettings({ ...v, names: undefined }).names, {}, "a document from before names reads as none");
});

test("machineSettings: that machine's records, names and spaces without its prefix; no default folder; its agents and copy", async () => {
  const { machineSettings } = await import("../../../mods/office/src/settingsdoc.js");
  const base = settingsValue(reader({ "office.startPaths": { default: "/Users/you/work", spaces: { "studio/sp1": "/home/you/proj", sp9: "/Users/you/x" } } }),
    { "studio/t1": { created: 1, hire: "helpers", max: 2 }, t1: { created: 1, max: 7 } }, { "studio/t1": "Bo", t1: "Ada" });
  const v = machineSettings(base, "studio", catalog, "/home/you/.local/share/herdr-office/1.4.0/mods/office/office-say");
  assert.deepEqual(v.grants, { t1: { created: 1, hire: "helpers", max: 2 } });
  assert.deepEqual(v.names, { t1: "Bo" });
  assert.deepEqual(v.startPaths, { spaces: { sp1: "/home/you/proj" } });
  assert.equal(v.machine, "studio");
  assert.match(v.say, /herdr-office\/1\.4\.0/);
  assert.equal(fromSettings(v).machine, "studio");
  // Nothing of that machine's, no grants yet, no copy: empty parts, no say.
  const empty = machineSettings(settingsValue(reader({}), null, {}), "loft", null);
  assert.equal(empty.grants, null);
  assert.deepEqual(empty.names, {});
  assert.deepEqual(empty.startPaths, {});
  assert.deepEqual(empty.catalog, []);
  assert.equal("say" in empty, false);
  assert.equal(fromSettings(settingsValue(reader({}), null, {})).machine, null, "this computer's has no machine");
  const odd = machineSettings(null, "loft", []);
  assert.equal(odd.grants, null);
  assert.deepEqual(odd.names, {});
  assert.equal(machineSettings({ ...base, grants: { "studio/": { max: 1 } } }, "studio", []).grants["" ] , undefined, "a prefix alone is no address");
});
