// The rail's left side (draw.js drawRail), drawn against the host stand-in:
// Team and Threads first, then the filter, which
// takes the rest of the row at a normal width and is an icon when narrow.
// The order drawn is the order on screen and the order Tab moves through.
// In Dark and in Cyberpunk. Every name is invented.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

registerHostStub({ herdr: {
  spaces: "() => [{ id: 'sp-h', name: 'harbor', active: true, tabs: [{ id: 'tb-1', name: 'api', active: true }] }]",
  terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
} });
const D = await import("../../../mods/office/src/draw.js");
const TH = await import("../../../mods/office/src/theme.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
function useTheme(id) {
  if (id === "dark") { TH.registerThemes([]); TH.applyTheme("dark"); return; }
  const raw = JSON.parse(readFileSync(new URL(`../../../mods/office/themes/${id}/theme.json`, import.meta.url), "utf8"));
  TH.registerThemes([TH.cleanTheme(raw, id, `mods/office/themes/${id}`)]);
  TH.applyTheme(id);
}
const view = (railW, over = {}) => ({ railW, filterInput: {}, filterOpen: false, access: null, railResized() {}, openTeam() {}, teamAt() {}, toggleThreads() {}, toggleRailFilter() {}, artifactsShown: () => false, toggleArtifacts() {}, unseenArtifacts: () => 0, ...over });
// The rail's own children, in order, by id ("spacer" for the unnamed flex_1).
function order(root) {
  const rail = walk(root).find((n) => idOf(n) === "office-rail");
  return rail.children.map((c) => {
    const n = c.__node;
    const id = idOf(n);
    if (id) return id;
    if (n.calls.some((x) => x.m === "flex_1")) return "spacer";
    return walk(c).map(idOf).find(Boolean) || "?";
  });
}

for (const theme of ["dark", "cyberpunk"]) {
  describe(`the rail's order, ${theme}`, () => {
    beforeEach(() => useTheme(theme));

    test("normal width: Team, Threads, then the filter taking the rest; no spacer before the panel keys", () => {
      const o = order(D.drawRail(view(900)));
      assert.deepEqual(o.slice(0, 3), ["team-btn", "threads-btn", "office-filter"], o.join(" "));
      assert.ok(!o.includes("spacer"), "the filter box is the flexible part");
      const rail = walk(D.drawRail(view(900))).find((n) => idOf(n) === "office-filter");
      assert.ok(rail.calls.some((c) => c.m === "flex_1") && !rail.calls.some((c) => c.m === "max_w"), "it takes the rest, no cap");
    });

    test("narrower: Team and Threads as icons, the filter box after them; narrow, the filter icon then a spacer", () => {
      const mid = order(D.drawRail(view(600)));
      assert.deepEqual(mid.slice(0, 3), ["team-btn", "threads-btn", "office-filter"], mid.join(" "));
      const o = order(D.drawRail(view(460)));
      assert.deepEqual(o.slice(0, 3), ["team-btn", "threads-btn", "filter-btn"], o.join(" "));
      assert.ok(o.includes("spacer"));
    });

    test("narrow with the filter open: the box and its close key, as before", () => {
      const o = order(D.drawRail(view(460, { filterOpen: true })));
      assert.deepEqual(o.slice(0, 3), ["office-filter", "filter-close", "spacer"], o.join(" "));
    });
  });
}
