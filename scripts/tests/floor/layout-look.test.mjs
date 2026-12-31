// The office layouts follow Herdr's light and dark appearance: Paper in light,
// Ink in dark, and theme colour names rather than dark hex overrides that
// would stay dark when the host is light.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const HEX = /#[0-9a-fA-F]{3,8}\b/g;

for (const name of ["office.json", "office-demo.json"]) {
  test(`layout ${name}: theme follows appearance and colours are theme names`, () => {
    const layout = JSON.parse(readFileSync(join(ROOT, "layouts", name), "utf8"));
    assert.deepEqual(layout.theme, { light: "paper", dark: "ink" });
    assert.equal(layout.background, "canvas");
    assert.deepEqual(layout.colors, { accent: "#e0a15a" });
    const hex = JSON.stringify(layout).match(HEX) || [];
    assert.deepEqual(hex, ["#e0a15a"], `${name} still has dark hex colours: ${hex.join(", ")}`);
  });
}
