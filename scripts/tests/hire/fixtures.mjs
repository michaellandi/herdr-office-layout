// Fixtures for the hire tests: invented terminals, trees, catalogs and a
// throwaway fake-hc folder. Every name here is made up (agents Ada, Bo, Cass...;
// spaces harbor, lighthouse...; machine "studio"; homes /Users/you, /home/you).
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { setLimitSource, LABEL } from "../../../mods/office/src/permissions.js";
import { settingsValue } from "../../../mods/office/src/settingsdoc.js";

export const OFFICE = fileURLToPath(new URL("../../../mods/office/", import.meta.url));
export const FAKE_HC = fileURLToPath(new URL("../../fake-hc.mjs", import.meta.url));

// A live terminal as hc lists it.
export const term = (address, o = {}) => ({ address, state: "live", created_ms: o.created ?? Number(String(address).replace(/\D/g, "") || 0), ...o });

// Settings values as the floor's shared documents would hold them.
export const useSettings = (values = {}) => setLimitSource((name) => values[name]);
export const noSettings = () => setLimitSource(undefined);

// A desk "ada" with helpers in a chain: ada(t1) > bo(t2) > cass(t3) > dev(t4) ...
export const chain = (n, labelsFor = () => ({})) =>
  Array.from({ length: n }, (_, i) => term(`t${i + 1}`, { name: ["ada", "bo", "cass", "dev", "ede", "fen", "gus"][i] || `h${i}`, parent: i ? `t${i}` : undefined, labels: labelsFor(i) }));

// A desk with `k` direct helpers (created in order, oldest first).
export const fan = (k, deskLabels = {}, helperLabels = {}) => [
  term("t1", { name: "ada", labels: deskLabels }),
  ...Array.from({ length: k }, (_, i) => term(`t${i + 2}`, { name: `h${i + 1}`, parent: "t1", labels: helperLabels })),
];

export const L = LABEL;

// The agent catalog the floor mirrors into settings.
export const catalog = [
  { key: "kiro", name: "Kiro", run: ["kiro-cli"], match: ["kiro-cli"], installed: true },
  { key: "claude", name: "Claude Code", run: ["claude"], match: ["claude-code"], installed: true },
  { key: "codex", name: "Codex", run: ["codex", "--no-daemon"], installed: false },
  { key: "pi", name: "Pi", run: ["/opt/tools/pi", "--fast"], installed: true },
];

// office.settings as the floor writes it.
export const settingsDoc = (shared = {}, grants = null, names = {}) => ({ value: settingsValue((n) => shared[n], grants, names), version: 1 });

// A throwaway folder, removed by cleanup().
export function scratch(prefix = "hol-hire-") {
  const dir = mkdtempSync(`${tmpdir()}/${prefix}`);
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// An executable file with the given sh body.
export function script(path, body) {
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
}

export const readLog = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) return v;
    await sleep(20);
  }
}
export { mkdirSync, writeFileSync };
