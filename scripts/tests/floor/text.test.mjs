import { test } from "node:test";
import assert from "node:assert/strict";
import { stripAnsi, width, sanitize, truncate, formatDuration, dirBase, safeId, fnv, keepDashSpaces, ZWNJ } from "../../../mods/office/src/text.js";
import { LINUX_HOME, HOME } from "./fixtures.mjs";

test("stripAnsi: colour and cursor codes go, text stays", () => {
  assert.equal(stripAnsi("\u001b[31mred\u001b[0m"), "red");
  assert.equal(stripAnsi("a\u001b[2Kb\u001b[?25lc"), "abc");
  assert.equal(stripAnsi("plain"), "plain");
  assert.equal(stripAnsi(null), "null");
  assert.equal(stripAnsi(undefined), "undefined");
});

test("width: wide characters count two, combining and joiners none", () => {
  assert.equal(width("abc"), 3);
  assert.equal(width(""), 0);
  assert.equal(width("日本"), 4);
  assert.equal(width("한글"), 4);
  assert.equal(width("e\u0301"), 1, "a combining accent adds nothing");
  assert.equal(width("a\u200db"), 2, "a zero width joiner adds nothing");
  assert.equal(width("\u001b[1mbold\u001b[0m"), 4, "escape codes are not drawn");
  assert.equal(width("🙂"), 2);
  assert.equal(width("ｆ"), 2, "fullwidth form");
});

test("sanitize: control characters become spaces, symbols and emoji go, spaces collapse", () => {
  assert.equal(sanitize("a\tb\nc"), "a b c");
  assert.equal(sanitize("  many   spaces  "), "many spaces");
  assert.equal(sanitize("\u001b[31mred\u001b[0m"), "red");
  assert.equal(sanitize("build ✓ done"), "build done", "symbols in U+2190 to U+2BFF are dropped too");
  assert.equal(sanitize("go → there"), "go there", "arrows (U+2190 to U+2BFF) are dropped");
  assert.equal(sanitize("party 🎉 time"), "party time");
  assert.equal(sanitize("a\u200db\ufe0fc"), "abc", "joiners and variation selectors are dropped");
  assert.equal(sanitize("a\u007fb"), "a b");
  assert.equal(sanitize(""), "");
  assert.equal(sanitize(null), "null");
  assert.equal(sanitize("日本語"), "日本語");
});

test("truncate: fits, cuts with an ellipsis within the width, wide characters respected", () => {
  assert.equal(truncate("hello", 5), "hello");
  assert.equal(truncate("hello", 4), "hel…");
  assert.equal(truncate("hello", 1), "…");
  assert.equal(truncate("hello", 0), "");
  assert.equal(truncate("hello", -3), "");
  assert.equal(truncate("", 5), "");
  assert.equal(truncate("日本語です", 6), "日本…", "two cells each: five used, then the ellipsis");
  assert.ok(width(truncate("日本語です日本語です", 7)) <= 7);
  assert.equal(truncate("日本", 4), "日本");
  assert.equal(truncate("日本", 3), "日…");
  for (let max = 1; max <= 12; max += 1) assert.ok(width(truncate("abc日本語def🙂ghi", max)) <= max, `max ${max}`);
});

test("truncate: never splits a surrogate pair", () => {
  const out = truncate("🙂🙂🙂🙂", 5);
  assert.equal(out, "🙂🙂…");
  assert.doesNotMatch(out, /[\ud800-\udbff](?![\udc00-\udfff])/);
});

test("formatDuration: seconds, minutes and hours, padded", () => {
  assert.equal(formatDuration(0), "0s");
  assert.equal(formatDuration(999), "0s");
  assert.equal(formatDuration(59999), "59s");
  assert.equal(formatDuration(60000), "1m00s");
  assert.equal(formatDuration(61000), "1m01s");
  assert.equal(formatDuration(3599000), "59m59s");
  assert.equal(formatDuration(3600000), "1h00m");
  assert.equal(formatDuration(3600000 + 5 * 60000 + 59000), "1h05m");
  assert.equal(formatDuration(100 * 3600000), "100h00m");
  assert.equal(formatDuration(-5000), "0s", "negative is zero");
});

test("formatDuration: nothing for a missing or non-finite time", () => {
  for (const v of [null, undefined, NaN, Infinity, -Infinity]) assert.equal(formatDuration(v), "", String(v));
});

test("dirBase: only the last segment, never the rest of an absolute path", () => {
  assert.equal(dirBase(`${HOME}/code/harbor`), "harbor");
  assert.equal(dirBase(`${LINUX_HOME}/code/web/`), "web");
  assert.equal(dirBase("C:\\Users\\you\\code\\api"), "api");
  assert.equal(dirBase("/"), "");
  assert.equal(dirBase(""), "");
  assert.equal(dirBase(null), "");
  assert.equal(dirBase("harbor"), "harbor");
  assert.ok(!dirBase(`${HOME}/code/harbor`).includes("you"));
  assert.ok(!dirBase(`${HOME}/code/harbor`).includes("/"));
});

test("dirBase: cleans odd names and cuts long ones to 32", () => {
  assert.equal(dirBase("/a/b\u001b[31mc\u001b[0m"), "bc");
  assert.equal(dirBase("/a/my  \t folder"), "my folder");
  const long = dirBase(`/a/${"x".repeat(100)}`);
  assert.equal(long.length, 32);
  assert.ok(long.endsWith("…"));
  assert.equal(dirBase(`/a/${"x".repeat(32)}`), "x".repeat(32), "32 is exactly kept");
});

test("safeId: only letters, digits, _ and -", () => {
  assert.equal(safeId("studio/t1"), "studio_t1");
  assert.equal(safeId("a b.c"), "a_b_c");
  assert.equal(safeId("ok-1_2"), "ok-1_2");
  assert.equal(safeId(""), "x");
  assert.equal(safeId(null), "x");
  assert.equal(safeId(0), "x", "falsy becomes x");
  assert.equal(safeId("日本"), "__");
});

test("fnv: known values, unsigned 32 bit, stable", () => {
  assert.equal(fnv(""), 2166136261);
  assert.equal(fnv(null), 2166136261);
  assert.equal(fnv("a"), 3826002220);
  assert.equal(fnv("foobar"), 0xbf9cf968);
  for (const k of ["t1", "studio/t9", "日本", "x".repeat(10000)]) {
    const h = fnv(k);
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  }
  assert.notEqual(fnv("t1"), fnv("t2"));
});

test("keepDashSpaces: a space touching a hyphen becomes a no-break space, and a zero-width non-joiner goes between two hyphens; only what is drawn changes", () => {
  const nb = "\u00a0";
  const zw = ZWNJ;
  assert.equal(zw, "\u200c");
  assert.equal(keepDashSpaces("npm test -- --run"), `npm test${nb}-${zw}-${nb}-${zw}-run`);
  assert.equal(keepDashSpaces("a---b"), `a-${zw}-${zw}-b`, "every pair of hyphens is broken");
  assert.equal(keepDashSpaces("--"), `-${zw}-`);
  assert.equal(keepDashSpaces("a - b"), `a${nb}-${nb}b`);
  assert.equal(keepDashSpaces("ls -la"), `ls${nb}-la`);
  assert.equal(keepDashSpaces("well- done"), `well-${nb}done`);
  assert.equal(keepDashSpaces("no dashes here"), "no dashes here");
  assert.equal(keepDashSpaces("a  -b"), `a ${nb}-b`, "only the space beside the dash");
  assert.equal(keepDashSpaces("- item"), `-${nb}item`);
  assert.equal(keepDashSpaces("trailing -"), `trailing${nb}-`);
});

test("keepDashSpaces: ordinary spaces and the rest of the text are untouched; null is empty; it is stable", () => {
  assert.equal(keepDashSpaces(null), "");
  assert.equal(keepDashSpaces(undefined), "");
  assert.equal(keepDashSpaces(""), "");
  assert.equal(keepDashSpaces(42), "42");
  const once = keepDashSpaces("git log --oneline -n 5");
  assert.equal(keepDashSpaces(once), once, "running it twice changes nothing");
  assert.equal(once.replace(/\u00a0/g, " ").split(ZWNJ).join(""), "git log --oneline -n 5", "back to the command as typed");
  assert.equal(keepDashSpaces("日本 - 語"), "日本\u00a0-\u00a0語");
});
