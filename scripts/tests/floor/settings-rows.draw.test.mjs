// Settings (draw.js drawSettings), drawn against the host stand-in: every row
// is one line, its title and its value, SETTING_ROW high, with what it means
// as the row's tooltip and no grey hint line under the title; a title is
// never cut; and the popup main.js opens is tall enough for every row.
// In Dark and in Cyberpunk. Every name is invented.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { registerHostStub, walk } from "../artifacts/hoststub.mjs";

globalThis.__ov = { opened: [] };
registerHostStub({ herdr: {
  spaces: "() => []", terminals: "() => []", agents: "() => []", panes: "() => []", machines: "() => []", knownAgents: "() => []", settings: "() => ({})",
  props: "() => ({ role: 'settings' })", home: "() => '/home/you'", appHome: "() => '/home/you/.config/herdr-app'",
  openOverlay: "(o) => { globalThis.__ov.opened.push(o); return 'ov-1'; }",
} });
const D = await import("../../../mods/office/src/draw.js");
const TH = await import("../../../mods/office/src/theme.js");
const { default: Office } = await import("../../../mods/office/main.js");
const { K: TH_K } = await import("../../../mods/office/src/scale.js");

const idOf = (n) => n.calls.find((c) => c.m === "id")?.a[0];
const byId = (root, id) => walk(root).find((n) => idOf(n) === id);
// Texts under an element (as drawn) or a recorded node (as byId finds it).
const texts = (x) => walk(x && x.__node ? x : { __node: x }).flatMap((n) => n.children.filter((c) => typeof c === "string"));
const tipOf = (n) => n.calls.find((c) => c.m === "tooltip")?.a[0];
const has = (n, m, ...a) => n.calls.some((c) => c.m === m && a.every((x, k) => c.a[k] === x));

function useTheme(id) {
  if (id === "dark") { TH.registerThemes([]); TH.applyTheme("dark"); return; }
  const raw = JSON.parse(readFileSync(new URL(`../../../mods/office/themes/${id}/theme.json`, import.meta.url), "utf8"));
  TH.registerThemes([TH.cleanTheme(raw, id, `mods/office/themes/${id}`)]);
  TH.applyTheme(id);
}
const view = () => Object.assign(Object.create(Office.prototype), { role: "settings", catalog: [], updateNotice: () => ({ available: false }) });

// [row id, title, the words its tooltip starts with]
const ROWS = [
  ["switch-send", "Answer for me", "Card buttons type into agents"],
  ["hire-limit", "Helper limit", "The most any card may allow"],
  ["hire-start", "New cards allow", "Helpers a new card starts with"],
  ["hire-default", "Default Hire", "Hire switch a new card starts with"],
  ["talk-default", "Default Talk", "Talk switch a new card starts with"],
  ["switch-enforce", "End extra helpers", "Instead of only flagging them"],
  ["switch-mcp", "Office MCP for new hires", "Claude and Pi hires start with the office tools"],
  ["default-start", "Default start folder", "Not set: new hires start in their space's folder"],
  ["default-artifacts", "Artifacts folder", "New artifacts are stored in ~/.config/herdr-app/data/office-artifacts (not set)."],
  ["switch-updates", "Check for updates", "Asks GitHub once a day"],
  ["settings-tour", "Show the tour", "Hire, helpers and the Agent Graph"],
];

for (const theme of ["dark", "cyberpunk"]) {
  describe(`Settings rows, ${theme}`, () => {
    beforeEach(() => useTheme(theme));

    test("every row is one line: the title and its value, one height, the meaning as its tooltip", () => {
      const root = D.drawSettings(view());
      for (const [id, title, tip] of ROWS) {
        const row = byId(root, id);
        assert.ok(row, id);
        assert.ok(has(row, "h", D.SETTING_ROW), `${id} is one line high`);
        assert.ok(String(tipOf(row)).startsWith(tip), `${id}: ${tipOf(row)}`);
        const words = texts(row);
        assert.equal(words[0], title, id);
        assert.ok(!words.some((w) => w.startsWith(tip.slice(0, 12))), `${id} draws no hint line`);
        // The title is never cut: no truncate on it, and it does not wrap.
        const label = walk({ __node: row }).find((n) => n.children.includes(title));
        assert.ok(!has(label, "truncate") && has(label, "whitespace_nowrap"), `${id}'s title is whole`);
      }
    });

    test("no grey hint text anywhere in Settings", () => {
      const all = texts(D.drawSettings(view()));
      for (const [, , tip] of ROWS) assert.ok(!all.includes(tip), tip);
      assert.ok(!all.some((w) => /^Not set:/.test(w)), "no hint sentence");
    });

    test("a folder that is not set says so on the row, dim, beside the gear", () => {
      const root = D.drawSettings(view());
      for (const id of ["default-start", "default-artifacts"]) {
        const row = byId(root, id);
        assert.ok(texts(row).includes("Not set"), id);
        const chip = walk({ __node: row }).find((n) => n.children.includes("Not set"));
        assert.ok(chip.calls.some((c) => c.m === "text_color" && c.a[0] === TH.C.dim), `${id}: dim`);
        assert.ok(walk({ __node: row }).some((n) => n.calls.some((c) => c.m === "svg" || (c.m === "size" && c.a[0] === 13))), `${id}: the gear`);
      }
    });

    test("a set folder shows its own name on the row, the whole path in the tooltip", () => {
      globalThis.__shared["office.startPaths"] = { default: "/home/you/work/harbor" };
      try {
        const row = byId(D.drawSettings(view()), "default-start");
        assert.ok(texts(row).includes("harbor") && !texts(row).includes("Not set"));
        assert.equal(tipOf(row), "New hires start in ~/work/harbor, unless their space sets one");
      } finally {
        delete globalThis.__shared["office.startPaths"];
      }
    });
  });
}

test("Kiro's status stays, on its own line under the MCP row, with Remove", () => {
  useTheme("dark");
  globalThis.__shared["office.kiroTools"] = { state: "ok" };
  try {
    const v = view();
    v.catalog = [{ key: "kiro", installed: true }];
    const root = D.drawSettings(v);
    const line = byId(root, "kiro-tools-line");
    assert.ok(line && texts(line).some((w) => /^Kiro set up/.test(w)) && byId(root, "kiro-tools-remove"));
  } finally {
    delete globalThis.__shared["office.kiroTools"];
  }
});

test("the popup's height is the rows Settings draws: each row counted, nothing cut off, no dead space", () => {
  useTheme("dark");
  globalThis.__ov.opened = [];
  const v = view();
  v.openSettings();
  const o = globalThis.__ov.opened.at(-1);
  assert.equal(o.props.role, "settings");
  const drawnRows = walk(D.drawSettings(v)).filter((n) => n.calls.some((c) => c.m === "h" && c.a[0] === D.SETTING_ROW)).length;
  assert.equal(drawnRows, 11);
  const base = D.settingsHeight(v);
  assert.equal(base, 6 * 24 + drawnRows * (D.SETTING_ROW + 2) + 5 * 9 + 14, "heads, the rows drawn, the rules, the padding");
  assert.equal(o.height, Math.round(base * TH_K));
  // A row that only sometimes shows is counted when it does.
  const withUpdate = { ...v, updateNotice: () => ({ available: true, version: "9.9.9", url: null }) };
  Object.setPrototypeOf(withUpdate, Object.getPrototypeOf(v));
  assert.ok(D.settingsHeight(withUpdate) > base, "the update row");
  globalThis.__shared["office.kiroTools"] = { state: "ok" };
  try {
    const k = view();
    k.catalog = [{ key: "kiro", installed: true }];
    assert.equal(D.settingsHeight(k), base + 20, "Kiro's line");
  } finally {
    delete globalThis.__shared["office.kiroTools"];
  }
});

test("two rows added to a group are counted: the popup fits every row, with no empty space", async () => {
  useTheme("dark");
  // A copy of draw.js with two more rows in the Hiring group, as another
  // branch adds them (a switch and a chip row), beside the original.
  const src = readFileSync(new URL("../../../mods/office/src/draw.js", import.meta.url), "utf8");
  const anchor = "      row(hireLimitRow(view)),\n";
  assert.ok(src.includes(anchor), "the Hiring group still starts with the helper limit row");
  const extra = `${anchor}      row(switchRow(view, "todos-open", "Extra switch", "A row added to Hiring", false)),\n      row(settingRow("todos-hour", "Extra chip row", "Another row added to Hiring", valueChip("1 hour"), () => {})),\n`;
  // The copy goes in a folder of its own, never in mods/office/src: every
  // draw test reads that folder when it starts (hoststub.mjs hostNames), and
  // one that listed the copy as it was removed stopped with ENOENT. Its
  // imports point back at src, so it shares the same modules.
  const srcDir = new URL("../../../mods/office/src/", import.meta.url);
  const dir = mkdtempSync(join(tmpdir(), "settings-rows-"));
  const copy = pathToFileURL(join(dir, "draw-extra-rows.js"));
  try {
    writeFileSync(copy, src.replace(anchor, extra).replace(/from "\.\/([^"]+)"/g, (_m, f) => `from "${new URL(f, srcDir).href}"`));
    const X = await import(copy.href);
    const v = view();
    const drawn = (D_) => walk(D_.drawSettings(v)).filter((n) => n.calls.some((c) => c.m === "h" && c.a[0] === D.SETTING_ROW)).length;
    assert.equal(drawn(D), 11);
    assert.equal(drawn(X), 13, "both added rows are drawn");
    assert.ok(byId(X.drawSettings(v), "switch-todos-open") && byId(X.drawSettings(v), "todos-hour"));
    const grown = X.settingsHeight(v);
    assert.equal(grown, 6 * 24 + 13 * (D.SETTING_ROW + 2) + 5 * 9 + 14, "heads, every row drawn, the rules, the padding: nothing missing, nothing spare");
    assert.equal(grown - D.settingsHeight(v), 2 * (D.SETTING_ROW + 2), "exactly the two added rows");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
