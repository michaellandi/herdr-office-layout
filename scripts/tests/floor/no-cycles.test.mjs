// The floor's `Null"null"` (v1.6.0): "This view could not be re-rendered;
// showing the last version that worked", with nothing but Null"null" as
// details, after the office had been open for some hours.
//
// Cause: Herdr's script engine (QuickJS in the app) frees garbage by reference
// counting only; a reference cycle is never freed. An inner function that
// calls itself is a cycle (it holds its own binding), so every call of the
// function around it leaked that closure and everything it captured.
// subtree.js descendants ran many times a tick (once or twice per helper, from
// helperMap, helperCards, readBlocked), and permissions.js effectiveAll leaked
// its whole memo each pass. In a throwaway office with the owner's terminal tree the
// mod's free memory fell about 3 MB a minute; once it was gone an allocation
// failed with no error object to throw, QuickJS threw a bare null, and every
// render of the floor showed Null"null". Measured in the app: 3,000
// self-calling closures a tick used up all ~170 MB in a minute; the same work
// as a loop left it flat.
//
// The bad input is the shape of the code, so the test reads the code: no
// function nested inside another in the office mod may call itself. Use a
// loop with an explicit stack, or a function at the top of the module that is
// handed what it needs. The walks that were rewritten keep their order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { descendants } from "../../../mods/office/src/subtree.js";
import { helpersAfterParents } from "../../../mods/office/src/threads.js";
import { buildForest } from "../../../mods/office/src/graph-layout.js";
import { effectiveAll, treeBudget } from "../../../mods/office/src/permissions.js";

const MOD = join(dirname(fileURLToPath(import.meta.url)), "../../../mods/office");

// Inner functions (indented, so nested in another function or method) that
// call their own name. Returns ["file:line name"].
export function selfCallingInner(source, file = "") {
  const lines = source.split("\n");
  const found = [];
  const starts = [
    /^\s*(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*=>/,
    /^\s*(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?function\b/,
    /^\s*(?:async\s+)?function\s*\*?\s*(\w+)\s*\(/,
  ];
  lines.forEach((line, i) => {
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent === 0) return;
    const m = starts.map((re) => re.exec(line)).find(Boolean);
    if (!m) return;
    const name = m[1];
    const body = [line.slice(line.indexOf(name) + name.length)];
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (l.trim() && l.match(/^(\s*)/)[1].length <= indent) break;
      body.push(l);
    }
    // A call of the name itself, not a method of the same name (backend.get(...)).
    if (new RegExp(`(?<![.\\w$])${name}\\s*\\(`).test(body.join("\n"))) found.push(`${file}:${i + 1} ${name}`);
  });
  return found;
}

test("the finder sees a self-calling inner function and leaves the safe shapes alone", () => {
  const bad = ["export function walk(kids, root) {", "  const out = [];", "  const visit = (a) => {", "    out.push(a);", "    for (const k of kids.get(a) || []) visit(k);", "  };", "  visit(root);", "  return out;", "}"].join("\n");
  assert.deepEqual(selfCallingInner(bad, "x.js"), ["x.js:3 visit"]);
  const inner = ["function outer() {", "  function grow(n) {", "    return n ? grow(n - 1) : 0;", "  }", "}"].join("\n");
  assert.deepEqual(selfCallingInner(inner), [":2 grow"]);
  const top = ["function grow(n) {", "  return n ? grow(n - 1) : 0;", "}"].join("\n");
  assert.deepEqual(selfCallingInner(top), []);
  const method = ["function make(backend) {", "  const get = (name) => backend.get(name) || null;", "  return get;", "}"].join("\n");
  assert.deepEqual(selfCallingInner(method), []);
});

test("no inner function in the office mod calls itself (Herdr never frees the cycle)", () => {
  const files = ["main.js", ...readdirSync(join(MOD, "src")).filter((f) => f.endsWith(".js")).map((f) => `src/${f}`)];
  const found = files.flatMap((f) => selfCallingInner(readFileSync(join(MOD, f), "utf8"), f));
  assert.deepEqual(found, [], "rewrite these as a loop or a top-level function");
});

// A tree like the one on the floor when it broke: a desk (t7) with re-hired helpers that have
// their own, a finished old root with the same names, a loop, a remote desk.
const kidsOf = (pairs) => {
  const m = new Map();
  for (const [p, a] of pairs) {
    if (!m.has(p)) m.set(p, []);
    m.get(p).push({ address: a });
  }
  return m;
};

test("descendants: depth first in list order, each once, cut at the cap, a loop ends", () => {
  const kids = kidsOf([["t7", "t8"], ["t7", "t9"], ["t8", "t10"], ["t10", "t11"], ["t9", "t12"], ["t11", "t8"], ["t12", "t7"]]);
  const got = descendants(kids, "t7").map((d) => `${d.node.address}@${d.depth}`);
  assert.deepEqual(got, ["t8@1", "t10@2", "t11@3", "t9@1", "t12@2"]);
  assert.deepEqual(descendants(kids, "t7", 2).map((d) => d.node.address), ["t8", "t10", "t9", "t12"]);
  assert.deepEqual(descendants(kids, "nobody"), []);
  // A chain deeper than any real tree: no stack to overflow, and the cap holds.
  const chain = kidsOf(Array.from({ length: 5000 }, (_, i) => [`c${i}`, `c${i + 1}`]));
  assert.equal(descendants(chain, "c0", 10000).length, 5000);
  assert.equal(descendants(chain, "c0").length, 6);
});

test("helpersAfterParents: each helper after its parent, deeper ones after theirs, others keep their place", () => {
  const parent = { t9: "t8", t10: "t8", t11: "t9", t12: "gone" };
  const list = ["t11", "t1", "t10", "t8", "t12", "t9"];
  assert.deepEqual(helpersAfterParents(list, (a) => parent[a] || null), ["t1", "t8", "t10", "t9", "t11", "t12"]);
  const loop = { a: "b", b: "a" };
  assert.deepEqual(helpersAfterParents(["a", "b"], (x) => loop[x]).sort(), ["a", "b"]);
});

test("buildForest: the graph's trees and counts are as before for a nested tree past the cap", () => {
  const terminals = [
    { address: "t7", state: "live" },
    { address: "t8", parent: "t7", created_ms: 1, state: "live" },
    { address: "t9", parent: "t7", created_ms: 2, state: "live" },
    { address: "t10", parent: "t8", created_ms: 3, state: "live" },
    { address: "t11", parent: "t10", created_ms: 4, state: "live" },
  ];
  const forest = buildForest({ desks: [{ address: "t7", machine: null, space: "s", spaceName: "S" }], terminals, panes: [{ terminal: "t7" }], cap: 2 });
  const root = forest[0].spaces[0].roots[0];
  assert.equal(root.address, "t7");
  assert.equal(root.below, 4);
  assert.deepEqual(root.children.map((c) => c.address), ["t8", "t9"]);
  const t10 = root.children[0].children[0];
  assert.equal(t10.address, "t10");
  assert.equal(t10.hidden, 1);
  assert.deepEqual(t10.children, []);
});

test("effectiveAll and treeBudget: helpers take their parent's switches, a loop counts as off", () => {
  const labels = { "office.hire": "on", "office.max": "3", "office.talk": "team" };
  const terminals = [
    { address: "t7", state: "live", labels },
    { address: "t8", parent: "t7", state: "live", labels: {} },
    { address: "t10", parent: "t8", state: "live", labels: {} },
    { address: "x1", parent: "x2", state: "live", labels: {} },
    { address: "x2", parent: "x1", state: "live", labels: {} },
  ];
  const eff = effectiveAll(terminals, undefined, { desks: new Set(["t7"]) });
  assert.equal(eff.get("t10").root, "t7");
  assert.equal(eff.get("t10").depth, 2);
  assert.deepEqual(eff.get("t10").perms, eff.get("t7").perms);
  assert.equal(eff.get("x1").perms.hire, "off");
  const budget = treeBudget(terminals, undefined, "t7", { desks: new Set(["t7"]) });
  assert.ok(budget, "a budget for the desk");
});
