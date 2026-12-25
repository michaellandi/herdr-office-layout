#!/usr/bin/env node
// Records docs/herdr-office.gif from the demo floor.
//
//   HERDR_APP_HOME=/tmp/demo-home node scripts/record-demo.mjs [out.gif]
//
// Run it against a separate Herdr home, never your own: the home must already
// show a layout whose floor block has `"demo": true` and the Threads column
// open (a copy of layouts/office.json with the dock unhidden and the work frame
// hidden, so no real terminal is on screen). The script refuses to start
// otherwise. It plays the demo floor's script (mods/office/src/demo-steps.js) with
// `herdr-app do office.demo-step-N`, takes a screenshot about every 100 ms with
// `herdr-app shot`, and turns the frames into a GIF with ffmpeg's palette
// filters (gifski is not needed). The thread message is written with
// office-say as a made-up sender, so only demo data is on screen.
//
// KEEP_FRAMES=1 keeps the PNG frames so they can be looked at before committing.
//
// Setup it does: office-say demo, step 0 (Cyberpunk). Teardown: the script
// off, the Dark look, office-say demo-clear.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, statSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const say = resolve(here, "../mods/office/mcp/office-say.mjs");
const out = resolve(process.argv[2] || join(here, "../docs/herdr-office.gif"));
const home = process.env.HERDR_APP_HOME;
if (!home || resolve(home) === resolve(process.env.HOME, ".config/herdr-app")) {
  console.error("Set HERDR_APP_HOME to a separate Herdr home that shows the demo floor. Refusing to record your own window.");
  process.exit(1);
}

const WIDTH = 960;
const FPS = 10;
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const doCmd = (name, args) => sh("herdr-app", ["do", name, ...(args ? [JSON.stringify(args)] : [])]);
const step = (n) => doCmd(`office.demo-step-${n}`);
const theme = (id) => doCmd(`office.theme-${id}`);
const office = (...args) => sh(process.execPath, ["--no-warnings", say, ...args]);

const status = JSON.parse(sh("herdr-app", ["status"]));
if (!/demo/.test(String(status.layout))) {
  console.error(`The layout shown is "${status.layout}". Switch the demo home to a demo layout first.`);
  process.exit(1);
}

// [seconds, what happens]. About 26 seconds; the theme changes with the steps
// (mods/office/src/demo-steps.js has the story). The office reads threads every 4 s,
// so a message shows up within about 5 s of being sent.
const ASK = "Can you write the rate limits page for the API reference? Start with the 429 response.";
const RESULT = "Limits page is up: https://example.com/docs/limits";
const TIMELINE = [
  [0.3, () => office("say", "demo-docs-limits", "ask", ASK, "--from", "lead", "--quiet")], // Cyberpunk: the lead asks
  [1.5, () => step(1)], // Bo starts working: the working row, then typing at his desk
  [5, () => step(2)], // Dark: the look changes
  [8, () => step(3)], // a helper is hired and takes a desk, while Dark shows
  [10.3, () => step(4)], // Night office: Ada needs approval and walks up
  [12.8, () => step(5)], // her card opens
  [17.3, () => step(6)], // Starship
  [17.8, () => office("say", "demo-docs-limits", "result", RESULT, "--from", "d6", "--state", "done", "--quiet")], // the helper posts a result with a link
  [20.5, () => step(7)], // the approval clears, Bo goes for coffee
  [23, () => step(8)], // a short hold
];
const END = 25;

const frames = mkdtempSync(join(tmpdir(), "office-frames-"));
try {
  try { office("demo-clear"); } catch { /* nothing to clear */ }
  office("demo");
  step(0);
  await new Promise((r) => setTimeout(r, 7000));

  const start = Date.now();
  const stamps = [];
  const pending = TIMELINE.map(([s, run]) => ({ at: s * 1000, run })).sort((a, b) => a.at - b.at);
  let n = 0;
  while (Date.now() - start < END * 1000) {
    const now = Date.now() - start;
    while (pending.length && pending[0].at <= now) pending.shift().run();
    const file = join(frames, `f${String(n).padStart(5, "0")}.png`);
    sh("herdr-app", ["shot", file]);
    stamps.push(Date.now());
    n += 1;
    await new Promise((r) => setTimeout(r, 60));
  }
  stamps.push(Date.now());

  // Each frame lasts until the next one, so the GIF plays at the speed it happened.
  const list = [];
  for (let i = 0; i < n; i += 1) {
    list.push(`file 'f${String(i).padStart(5, "0")}.png'`, `duration ${((stamps[i + 1] - stamps[i]) / 1000).toFixed(3)}`);
  }
  list.push(`file 'f${String(n - 1).padStart(5, "0")}.png'`);
  writeFileSync(join(frames, "list.txt"), list.join("\n") + "\n");
  const filter = `fps=${FPS},scale=${WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  sh("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"), "-vf", filter, "-loop", "0", out]);
  console.log(`${n} frames, ${(statSync(out).size / 1048576).toFixed(2)} MB: ${out}`);
} finally {
  try { step("off"); } catch { /* ignore */ }
  try { theme("dark"); } catch { /* ignore */ }
  try { office("demo-clear"); } catch { /* ignore */ }
  if (process.env.KEEP_FRAMES) console.log(`frames kept in ${frames}`);
  else if (existsSync(frames)) rmSync(frames, { recursive: true, force: true });
}
