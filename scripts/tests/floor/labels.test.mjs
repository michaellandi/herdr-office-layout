import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LABELS_KEY, LABEL_MAX, LABEL_CHARS, LABEL_RE, validLabel, parseLabels, cleanLabel, readLabels, addLabels, removeLabel, labelArg,
  labelTerms, toggleLabelTerm, labelKey, deskLabelFit, DESK_LABEL_ROWS,
} from "../../../mods/office/src/labels.js";

test("the numbers and the key", () => {
  assert.equal(LABELS_KEY, "office.labels");
  assert.equal(LABEL_MAX, 8);
  assert.equal(LABEL_CHARS, 24);
  assert.equal(DESK_LABEL_ROWS, 3);
  assert.ok(LABEL_RE.test("a-b_c9"));
});

test("validLabel: letters, numbers, - and _, up to 24 characters", () => {
  for (const ok of ["a", "Auth", "ui-2", "snake_case", "A".repeat(LABEL_CHARS), "9"]) assert.equal(validLabel(ok), true, ok);
  for (const bad of ["", "has space", "dot.dot", "hash#", "é", "日本", "a".repeat(LABEL_CHARS + 1), "a,b", "new\nline", null, undefined, 5, [], "a/b"]) assert.equal(validLabel(bad), false, String(bad));
});

test("parseLabels: commas split, a leading # goes, bad ones are reported not added", () => {
  assert.deepEqual(parseLabels("auth, #ui ,##api"), { labels: ["auth", "ui", "api"], bad: [] });
  assert.deepEqual(parseLabels("good, not good, also.bad, fine"), { labels: ["good", "fine"], bad: ["not good", "also.bad"] });
  assert.deepEqual(parseLabels(""), { labels: [], bad: [] });
  assert.deepEqual(parseLabels(null), { labels: [], bad: [] });
  assert.deepEqual(parseLabels(" , ,, "), { labels: [], bad: [] });
  assert.deepEqual(parseLabels("#"), { labels: [], bad: [] });
  assert.deepEqual(parseLabels("x".repeat(30)), { labels: [], bad: ["x".repeat(30)] });
  assert.deepEqual(parseLabels("a,a"), { labels: ["a", "a"], bad: [] }, "repeats are addLabels' job");
});

test("cleanLabel: read leniently: spaces become dashes, other characters go, cut at 24", () => {
  assert.equal(cleanLabel("  #Needs Review "), "Needs-Review");
  assert.equal(cleanLabel("a.b/c!d"), "abcd");
  assert.equal(cleanLabel("a   b"), "a-b");
  assert.equal(cleanLabel("x".repeat(40)).length, LABEL_CHARS);
  assert.equal(cleanLabel(null), "");
  assert.equal(cleanLabel("日本"), "");
  assert.equal(cleanLabel("##"), "");
  assert.equal(cleanLabel(42), "42");
});

test("readLabels: from the terminal's labels, cleaned, no repeats in any case, at most eight", () => {
  assert.deepEqual(readLabels({ [LABELS_KEY]: "auth,ui,api" }), ["auth", "ui", "api"]);
  assert.deepEqual(readLabels({ [LABELS_KEY]: "Auth, auth ,AUTH,ui" }), ["Auth", "ui"], "the first spelling stays");
  assert.deepEqual(readLabels({ [LABELS_KEY]: "a b,c.d,,e" }), ["a-b", "cd", "e"]);
  assert.deepEqual(readLabels({ [LABELS_KEY]: Array.from({ length: 20 }, (_, i) => `l${i}`).join(",") }).length, LABEL_MAX);
  for (const t of [null, undefined, {}, { [LABELS_KEY]: 5 }, { [LABELS_KEY]: "" }, { other: "x" }, "x"]) assert.deepEqual(readLabels(t), [], JSON.stringify(t));
});

test("addLabels: no repeats, only valid ones, at most eight", () => {
  assert.deepEqual(addLabels(["a"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(addLabels(["a"], ["A", "b"]), ["a", "b"], "repeat in another case");
  assert.deepEqual(addLabels(["a"], ["bad one", "b"]), ["a", "b"]);
  assert.deepEqual(addLabels(null, null), []);
  assert.deepEqual(addLabels(undefined, ["x"]), ["x"]);
  const full = Array.from({ length: 7 }, (_, i) => `l${i}`);
  assert.equal(addLabels(full, ["x", "y", "z"]).length, LABEL_MAX);
  assert.deepEqual(addLabels(full, ["x", "y", "z"]).slice(-1), ["x"]);
});

test("removeLabel: any case, others stay, nothing to remove is fine", () => {
  assert.deepEqual(removeLabel(["Auth", "ui"], "auth"), ["ui"]);
  assert.deepEqual(removeLabel(["a", "b"], "c"), ["a", "b"]);
  assert.deepEqual(removeLabel(null, "a"), []);
  assert.deepEqual(removeLabel(["a"], null), ["a"]);
});

test("labelArg: the hc label argument, empty to remove", () => {
  assert.equal(labelArg(["a", "b"]), "office.labels=a,b");
  assert.equal(labelArg([]), "office.labels=");
  assert.equal(labelArg(null), "office.labels=");
  assert.equal(labelArg(["only"]), "office.labels=only");
});

test("labels round trip through hc: arg, then back as terminal labels", () => {
  const list = ["auth", "ui-2", "needs_review"];
  const [key, value] = labelArg(list).split(/=(.*)/s);
  assert.deepEqual(readLabels({ [key]: value }), list);
});

test("labelTerms: the filter's #words, lower case, a bare # is not one", () => {
  assert.deepEqual(labelTerms("#Auth #ui api"), ["auth", "ui"]);
  assert.deepEqual(labelTerms("  #a   #b  "), ["a", "b"]);
  assert.deepEqual(labelTerms("# alone"), []);
  assert.deepEqual(labelTerms(""), []);
  assert.deepEqual(labelTerms(null), []);
  assert.deepEqual(labelTerms("a#b"), [], "a # inside a word is not a label term");
});

test("toggleLabelTerm: adds #label, takes it out again, leaves other words alone", () => {
  assert.equal(toggleLabelTerm("", "auth"), "#auth");
  assert.equal(toggleLabelTerm("ada", "Auth"), "ada #auth");
  assert.equal(toggleLabelTerm("ada #auth", "auth"), "ada");
  assert.equal(toggleLabelTerm("#AUTH ada", "auth"), "ada", "any case");
  assert.equal(toggleLabelTerm("ada", ""), "ada");
  assert.equal(toggleLabelTerm("ada", "!!"), "ada", "a label that cleans to nothing");
  assert.equal(toggleLabelTerm(null, "x"), "#x");
  assert.equal(toggleLabelTerm("  a   b ", "x"), "a b #x", "extra spaces are tidied when it changes");
  const there = toggleLabelTerm(toggleLabelTerm("", "a"), "a");
  assert.equal(there, "");
});

test("labelKey: lower case, cleaned", () => {
  assert.equal(labelKey("#Needs Review"), "needs-review");
  assert.equal(labelKey(null), "");
});

test("deskLabelFit: none, a few, and a full desk", () => {
  assert.deepEqual(deskLabelFit([]), { shown: 0, more: 0, rows: 0 });
  assert.deepEqual(deskLabelFit(null), { shown: 0, more: 0, rows: 0 });
  assert.deepEqual(deskLabelFit(undefined), { shown: 0, more: 0, rows: 0 });
  const one = deskLabelFit(["auth"]);
  assert.deepEqual(one, { shown: 1, more: 0, rows: 1 });
  const few = deskLabelFit(["a", "b", "c"]);
  assert.equal(few.more, 0);
  assert.equal(few.rows, 1);
});

test("deskLabelFit: what does not fit in the rows is counted for a +N chip, and the chip fits too", () => {
  const long = Array.from({ length: 8 }, (_, i) => `label-number-${i}`);
  const fit = deskLabelFit(long);
  assert.ok(fit.shown < 8 && fit.shown >= 1);
  assert.equal(fit.shown + fit.more, 8);
  assert.ok(fit.rows <= DESK_LABEL_ROWS);
  const fewer = deskLabelFit(long, 1);
  assert.ok(fewer.shown < fit.shown);
  assert.ok(fewer.rows <= 1);
  const more = deskLabelFit(long, 8);
  assert.equal(more.more, 0, "enough rows: everything fits");
});

test("deskLabelFit: a single huge label still shows, on its own row", () => {
  const f = deskLabelFit(["x".repeat(24)]);
  assert.deepEqual(f, { shown: 1, more: 0, rows: 1 });
});

test("deskLabelFit: never claims to show more than it has; zero rows allowed shows nothing", () => {
  assert.deepEqual(deskLabelFit(["a", "b"], 0), { shown: 0, more: 2, rows: 1 });
  for (let n = 0; n <= 8; n += 1) {
    const labels = Array.from({ length: n }, (_, i) => `lab${i}`);
    for (const rows of [1, 2, 3]) {
      const f = deskLabelFit(labels, rows);
      assert.equal(f.shown + f.more, n);
      assert.ok(f.shown >= 0 && f.shown <= n);
    }
  }
});
