import { test } from "node:test";
import assert from "node:assert/strict";
import {
  START_DOC, cleanStartPaths, storedStartPaths, withStartPath, parseStartPath, hireStart, withStartFolder,
  spaceMachine, pruneStartPaths, newSpaceId, missingNote, tildePath,
} from "../../../mods/office/src/startpath.js";
import { HOME, LINUX_HOME } from "./fixtures.mjs";

test("the shared document name", () => assert.equal(START_DOC, "office.startPaths"));

test("cleanStartPaths: only absolute paths are kept", () => {
  assert.deepEqual(cleanStartPaths(null), { default: null, spaces: {} });
  assert.deepEqual(cleanStartPaths("x"), { default: null, spaces: {} });
  assert.deepEqual(cleanStartPaths([]), { default: null, spaces: {} });
  const c = cleanStartPaths({ default: `${HOME}/code`, spaces: { harbor: `${HOME}/harbor`, web: "relative/path", api: 5, "": "/x", builds: null } });
  assert.deepEqual(c, { default: `${HOME}/code`, spaces: { harbor: `${HOME}/harbor` } });
  assert.equal(cleanStartPaths({ default: "code" }).default, null);
  assert.equal(cleanStartPaths({ default: "" }).default, null);
  assert.deepEqual(cleanStartPaths({ spaces: [`${HOME}/a`] }).spaces, {}, "an array is not a map of spaces");
  assert.deepEqual(cleanStartPaths({ spaces: "x" }).spaces, {});
});

test("cleanStartPaths: does not change its input, and is idempotent", () => {
  const raw = { default: `${HOME}/code`, spaces: { harbor: `${HOME}/h`, web: "nope" } };
  const before = JSON.stringify(raw);
  const once = cleanStartPaths(raw);
  assert.equal(JSON.stringify(raw), before);
  assert.deepEqual(cleanStartPaths(once), once);
  once.spaces.harbor = "/changed";
  assert.equal(raw.spaces.harbor, `${HOME}/h`);
});

test("storedStartPaths: empty parts are left out", () => {
  assert.deepEqual(storedStartPaths(null), {});
  assert.deepEqual(storedStartPaths({}), {});
  assert.deepEqual(storedStartPaths({ default: `${HOME}/a` }), { default: `${HOME}/a` });
  assert.deepEqual(storedStartPaths({ spaces: { harbor: `${HOME}/h` } }), { spaces: { harbor: `${HOME}/h` } });
  assert.deepEqual(storedStartPaths({ default: "bad", spaces: { harbor: "bad" } }), {});
});

test("withStartPath: set, replace and clear the default and a space", () => {
  let s = withStartPath(null, "default", `${HOME}/code`);
  assert.equal(s.default, `${HOME}/code`);
  s = withStartPath(s, "harbor", `${HOME}/harbor`);
  assert.deepEqual(s, { default: `${HOME}/code`, spaces: { harbor: `${HOME}/harbor` } });
  s = withStartPath(s, "harbor", `${HOME}/harbor2`);
  assert.equal(s.spaces.harbor, `${HOME}/harbor2`);
  s = withStartPath(s, "harbor", "");
  assert.deepEqual(s.spaces, {});
  s = withStartPath(s, "harbor", null);
  s = withStartPath(s, "default", null);
  assert.equal(s.default, null);
  s = withStartPath(s, "web", "relative");
  assert.deepEqual(s.spaces, {}, "a relative path is not stored");
});

test("withStartPath: a space literally named 'default' cannot collide with the default key", () => {
  const s = withStartPath({ default: `${HOME}/code`, spaces: {} }, "default", `${HOME}/other`);
  assert.equal(s.default, `${HOME}/other`);
  assert.deepEqual(s.spaces, {});
});

test("parseStartPath: empty clears", () => {
  for (const v of ["", "   ", null, undefined, '""', "''", '"  "']) assert.deepEqual(parseStartPath(v, HOME), { empty: true }, String(v));
});

test("parseStartPath: absolute paths are normalised", () => {
  assert.deepEqual(parseStartPath("/Users/you/code", HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath("  /Users/you/code/  ", HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath("/Users//you///code", HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath("/Users/you/./code/../lib", HOME), { path: "/Users/you/lib" });
  assert.deepEqual(parseStartPath("/", HOME), { path: "/" });
  assert.deepEqual(parseStartPath("/..", HOME), { path: "/" }, "cannot climb above the root");
  assert.deepEqual(parseStartPath("/a/../../b", HOME), { path: "/b" });
  assert.deepEqual(parseStartPath("/Users/you/my folder", HOME), { path: "/Users/you/my folder" }, "spaces stay");
});

test("parseStartPath: quotes from a drag-and-drop or copy are removed", () => {
  assert.deepEqual(parseStartPath('"/Users/you/my code"', HOME), { path: "/Users/you/my code" });
  assert.deepEqual(parseStartPath("'/Users/you/code'", HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath('" /Users/you/code "', HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath('"/Users/you/code', HOME), { error: "Type a full path, starting with / or ~." }, "an unmatched quote stays");
  assert.deepEqual(parseStartPath('"', HOME), { error: "Type a full path, starting with / or ~." }, "a single quote is not a pair");
});

test("parseStartPath: ~ is the home folder of the machine the path is for", () => {
  assert.deepEqual(parseStartPath("~", HOME), { path: "/Users/you" });
  assert.deepEqual(parseStartPath("~/code", HOME), { path: "/Users/you/code" });
  assert.deepEqual(parseStartPath("~/code", LINUX_HOME), { path: "/home/you/code" });
  assert.deepEqual(parseStartPath("~/code", "/Users/you/"), { path: "/Users/you/code" }, "a trailing slash on home is ignored");
  assert.deepEqual(parseStartPath("~/../../srv/x", HOME), { path: "/srv/x" }, ".. can climb out of home");
  assert.deepEqual(parseStartPath("~", "/"), { path: "/" }, "home is the root");
});

test("parseStartPath: ~ without a known home, ~user, and relative paths are refused with words", () => {
  for (const home of [null, undefined, "", "relative", 5]) assert.match(parseStartPath("~/code", home).error, /home folder/, String(home));
  assert.match(parseStartPath("~bo/code", HOME).error, /Only ~/);
  assert.match(parseStartPath("code", HOME).error, /full path/);
  assert.match(parseStartPath("./code", HOME).error, /full path/);
  assert.match(parseStartPath("../code", HOME).error, /full path/);
  assert.match(parseStartPath("C:\\code", HOME).error, /full path/);
  assert.match(parseStartPath("$HOME/code", HOME).error, /full path/, "no shell expansion");
});

test("parseStartPath: control characters are dropped, never carried into a path", () => {
  assert.deepEqual(parseStartPath("/Users/you/co\u0000de\n", HOME), { path: "/Users/you/code" });
  assert.match(parseStartPath("\u001b[31m/Users/you\u001b[0m", HOME).error, /full path/, "the escape byte goes; what is left is not a path");
  assert.deepEqual(parseStartPath("/a/b\u007f", HOME), { path: "/a/b" });
});

test("parseStartPath: a huge path does not hang", () => {
  const p = `/${"a/".repeat(20000)}end`;
  assert.equal(parseStartPath(p, HOME).path.length, p.length);
});

test("hireStart: a space's own folder wins, then the default (this computer only), then the space's folder", () => {
  const settings = { default: `${HOME}/code`, spaces: { harbor: `${HOME}/harbor` } };
  assert.deepEqual(hireStart({ id: "harbor", machine: null }, settings), { folder: `${HOME}/harbor`, from: "space" });
  assert.deepEqual(hireStart({ id: "web", machine: null, folder: `${HOME}/web` }, settings), { folder: `${HOME}/code`, from: "default" });
  assert.deepEqual(hireStart({ id: "web", machine: null, folder: `${HOME}/web` }, {}), { folder: `${HOME}/web`, from: null });
  assert.deepEqual(hireStart({ id: "web", machine: null }, {}), { folder: null, from: null });
  assert.deepEqual(hireStart({ id: "web" }, settings), { folder: `${HOME}/code`, from: "default" }, "no machine key means this computer");
});

test("hireStart: the default is this computer's and never used for a space on another machine", () => {
  const settings = { default: `${HOME}/code`, spaces: { "studio/sp1": `${LINUX_HOME}/work` } };
  assert.deepEqual(hireStart({ id: "studio/sp2", machine: "studio", folder: `${LINUX_HOME}/web` }, settings), { folder: `${LINUX_HOME}/web`, from: null });
  assert.deepEqual(hireStart({ id: "studio/sp2", machine: "studio" }, settings), { folder: null, from: null });
  assert.deepEqual(hireStart({ id: "studio/sp1", machine: "studio" }, settings), { folder: `${LINUX_HOME}/work`, from: "space" }, "its own setting still applies");
});

test("hireStart: no space known: nothing, not even the default", () => {
  assert.deepEqual(hireStart(null, { default: `${HOME}/code` }), { folder: null, from: null });
  assert.deepEqual(hireStart(undefined, null), { folder: null, from: null });
  assert.deepEqual(hireStart({ machine: null }, { default: `${HOME}/code` }), { folder: `${HOME}/code`, from: "default" }, "a space without an id has no own setting");
});

test("withStartFolder: sets or removes folder and leaves other arguments alone", () => {
  const space = { id: "harbor", machine: null };
  const s = { spaces: { harbor: `${HOME}/harbor` } };
  assert.deepEqual(withStartFolder({ name: "Ada", folder: "/old" }, space, s), { name: "Ada", folder: `${HOME}/harbor` });
  assert.deepEqual(withStartFolder({ name: "Ada", folder: "/old" }, { id: "web" }, {}), { name: "Ada" }, "no choice: the key goes, Herdr picks");
  assert.deepEqual(withStartFolder(undefined, space, s), { folder: `${HOME}/harbor` });
  const args = { name: "Ada" };
  withStartFolder(args, space, s);
  assert.deepEqual(args, { name: "Ada" }, "the input is not changed");
});

test("spaceMachine: the machine part of an id", () => {
  assert.equal(spaceMachine("studio/sp1"), "studio");
  assert.equal(spaceMachine("sp1"), null);
  assert.equal(spaceMachine("/sp1"), null, "a leading slash has no machine");
  assert.equal(spaceMachine("a/b/c"), "a/b", "the last slash splits");
  assert.equal(spaceMachine(""), null);
  assert.equal(spaceMachine(null), null);
  assert.equal(spaceMachine(undefined), null);
});

test("pruneStartPaths: spaces that are gone drop out; the default stays", () => {
  const s = { default: `${HOME}/code`, spaces: { harbor: "/a", web: "/b", "studio/sp1": "/c" } };
  const p = pruneStartPaths(s, ["harbor"]);
  assert.deepEqual(p, { default: `${HOME}/code`, spaces: { harbor: "/a" } });
  assert.deepEqual(pruneStartPaths(s, []).spaces, {});
  assert.deepEqual(pruneStartPaths(s, null).spaces, {});
  assert.deepEqual(pruneStartPaths(null, ["harbor"]), { default: null, spaces: {} });
});

test("pruneStartPaths: a machine that is not ready keeps its entries (its spaces are missing only for now)", () => {
  const s = { spaces: { harbor: "/a", "studio/sp1": "/c", "lab/sp2": "/d" } };
  const p = pruneStartPaths(s, [], new Set(["lab"]));
  assert.deepEqual(Object.keys(p.spaces), ["studio/sp1"], "harbor (here) and lab (ready) are pruned; studio (not ready) is kept");
  assert.deepEqual(Object.keys(pruneStartPaths(s, [], new Set(["studio", "lab"])).spaces), []);
  assert.deepEqual(Object.keys(pruneStartPaths(s, ["harbor"], new Set()).spaces).sort(), ["harbor", "lab/sp2", "studio/sp1"]);
});

test("newSpaceId: the one that was not there before, on that machine", () => {
  const list = [{ id: "harbor", machine: null }, { id: "web", machine: null }, { id: "studio/sp1", machine: "studio" }];
  assert.equal(newSpaceId(["harbor"], list, null), "web");
  assert.equal(newSpaceId(["harbor", "web"], list, "studio"), "studio/sp1");
  assert.equal(newSpaceId(["harbor", "web"], list, null), null, "nothing new here yet");
  assert.equal(newSpaceId([], list, undefined), "harbor", "undefined machine means this computer");
  assert.equal(newSpaceId(null, [], null), null);
  assert.equal(newSpaceId(null, null, null), null);
  assert.equal(newSpaceId([], [null, { id: "" }, { machine: null }, { id: "ok" }], null), "ok", "malformed entries are skipped");
});

test("tildePath: the home folder as ~", () => {
  assert.equal(tildePath("/Users/you/code", HOME), "~/code");
  assert.equal(tildePath("/Users/you", HOME), "~");
  assert.equal(tildePath("/Users/you/", "/Users/you/"), "~/", "trailing slash on the path");
  assert.equal(tildePath("/srv/you-two/code", "/srv/you"), "/srv/you-two/code", "a longer name is not under home");
  assert.equal(tildePath("/tmp/x", HOME), "/tmp/x");
  assert.equal(tildePath("/tmp/x", null), "/tmp/x");
  assert.equal(tildePath("/tmp/x", "/"), "/tmp/x");
  assert.equal(tildePath("/home/you/work", LINUX_HOME), "~/work");
  assert.equal(tildePath(null, HOME), "");
});

test("missingNote: plain, with a machine, and the macOS access hint under protected folders", () => {
  assert.equal(missingNote(`${HOME}/code`, HOME), "No such folder: ~/code");
  assert.equal(missingNote("/srv/app", HOME), "No such folder: /srv/app");
  assert.equal(missingNote(`${LINUX_HOME}/work`, LINUX_HOME, "studio"), "No such folder on studio: ~/work");
  for (const dir of ["Desktop", "Documents", "Downloads"]) {
    const note = missingNote(`${HOME}/${dir}/proj`, HOME);
    assert.match(note, /Full Disk Access/, dir);
    assert.match(note, new RegExp(`^No such folder: ~/${dir}/proj\\.`));
    assert.match(missingNote(`${HOME}/${dir}`, HOME), /Full Disk Access/, `${dir} itself`);
  }
  assert.doesNotMatch(missingNote(`${HOME}/Desktopper`, HOME), /Full Disk Access/, "a name that starts the same");
  assert.doesNotMatch(missingNote(`${HOME}/Desktop/x`, HOME, "studio"), /Full Disk Access/, "never for another machine");
  assert.doesNotMatch(missingNote(`${HOME}/Desktop/x`, null), /Full Disk Access/, "no home known");
  assert.doesNotMatch(missingNote(`${HOME}/code`, HOME), /Full Disk Access/);
});
