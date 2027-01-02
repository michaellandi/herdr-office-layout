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
// KEEP_ZOOM=1 leaves a tour's 80% zoom on afterwards (for recording both in a row).
//
// The office tour's pictures (mods/office/src/tour.js), from the same demo floor:
//
//   HERDR_APP_HOME=/tmp/demo-home node scripts/record-demo.mjs --tour cover
//   HERDR_APP_HOME=/tmp/demo-home node scripts/record-demo.mjs --tour hire
//   HERDR_APP_HOME=/tmp/demo-home node scripts/record-demo.mjs --tour helpers
//   HERDR_APP_HOME=/tmp/demo-home node scripts/record-demo.mjs --tour graph
//
// write mods/office/assets/tour/cover.gif, hire.gif, helpers.gif and graph.gif
// (480x300), about 8 to 17 seconds each, cut from a 1280x820 window at the
// app's 80% zoom (the script sets it, and resets it after). Each cut is in
// screenshot pixels and changes at the timeline's marks (one part of the
// window, or parts stacked, { stack }); CROP=w:h:x:y overrides it. They use
// the demo steps 12, 13 and 15 to 26 (demo-steps.js, in the Cyberpunk look)
// and the Graph view. No pointer is drawn: a step can open the Team menu or
// the Hire window (open) and ring one element (mark). Hire: the Team menu
// with + Hire marked, the Hire window (Hire into, Name and Labels, the tiles) with Kiro marked, then a new desk
// appears with its agent seated and working. Helpers: Ada's card opens with
// hire and talk Off, they flip to Helpers (3) and Family, and a helper
// joins. Cover: a busy floor, Cass walking to the front, needing you.
// Graph: the header's Graph button marked, the cut to the graph, Dev
// with three helpers, then one of them needs you.
//
// Setup it does: office-say demo, step 0 (Cyberpunk). Teardown: the script
// off, the Dark look, office-say demo-clear (a tour: the script off and Dark).

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, statSync, rmSync, existsSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const say = resolve(here, "../mods/office/mcp/office-say.mjs");
const tourAt = process.argv.indexOf("--tour");
const TOUR = tourAt >= 0 ? process.argv[tourAt + 1] : null;
if (TOUR && !["cover", "hire", "helpers", "graph"].includes(TOUR)) {
  console.error(`--tour takes cover, hire, helpers or graph, not ${TOUR}`);
  process.exit(2);
}
const positional = process.argv.slice(2).filter((a, i, all) => a !== "--tour" && all[i - 1] !== "--tour");
const out = resolve(positional[0] || (TOUR ? join(here, `../mods/office/assets/tour/${TOUR}.gif`) : join(here, "../docs/herdr-office.gif")));
const home = process.env.HERDR_APP_HOME;
if (!home || resolve(home) === resolve(process.env.HOME, ".config/herdr-app")) {
  console.error("Set HERDR_APP_HOME to a separate Herdr home that shows the demo floor. Refusing to record your own window.");
  process.exit(1);
}

const WIDTH = TOUR ? 480 : 960;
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
const END_README = 25;

// The tour's pictures: [seconds, what happens], and the parts of the
// window kept: [from the timeline entry with this mark, crop w:h:x:y] (the
// first one from the start), in screenshot pixels of the
// 1280x820 window at 2x and 80% zoom, each 16:10 and on whole things.
// The helpers card's parts, in screenshot pixels at 80% zoom: its
// permissions block with hire and talk Off, the same block once they are on
// (a line taller, the budget line under hire), and its helper list.
const PERMS_OFF = "464:164:2058:488";
const GRAPH_HEADER = { stack: ["384:72:2166:2"], scale: 2.4, top: 214, bg: "0x0d0720" };
const PERMS_ON = "464:204:2058:488";
const HELPER_LIST = "464:96:2058:1000";
const CARD_STACK = { scale: 1.75, gap: 24, top: 24, bg: "0x120826" };
const zoom80 = () => {
  if (Math.abs(Number(JSON.parse(sh("herdr-app", ["status"])).zoom) - 0.8) < 0.01) return;
  doCmd("app.zoom_reset"); doCmd("app.zoom_out"); doCmd("app.zoom_out");
};
const TOURS = {
  cover: {
    // Step 25 starts over with all of Harbor at work, two rows of desks (and
    // Lighthouse beside it, so Harbor keeps four to a row). Step 26: Cass
    // needs you, and walks from her desk across the floor to the front.
    before: async () => { zoom80(); doCmd("office.view-office"); step(25); await settle(4000); },
    timeline: [
      [2.5, () => step(26)], // Cass turns amber and walks to the front
    ],
    end: 7,
    size: [480, 300],
    // Harbor only, in one piece: both rows of desks and the floor in front
    // of them, where Cass stops with "needs your OK".
    crops: [[null, "1420:888:480:112"]],
  },
  helpers: {
    // Ada alone in Harbor, at the first desk.
    before: () => { zoom80(); doCmd("office.view-office"); step(15); },
    timeline: [
      [2, () => step(16), "card"], // her card opens: hire Off, talk Off
      [6, () => step(17), "flip"], // hire to Helpers, 3, and talk to Family
      [10, () => step(18), "helper"], // a helper joins: the card lists it, 1 of 3 helpers
    ],
    end: 17,
    size: [480, 300],
    // Close on Ada's desk; then, large, the card's permissions block alone
    // (the Off one is shorter than the Helpers one, with its budget line);
    // then that block over the card's "helpers of Ada" list. The rows
    // between them (threads, branch and so on) are left out.
    crops: [
      [null, "560:350:482:140"],
      ["card", { stack: [PERMS_OFF], ...CARD_STACK }],
      ["flip", { stack: [PERMS_ON], ...CARD_STACK }],
      ["helper", { stack: [PERMS_ON, HELPER_LIST], ...CARD_STACK }],
    ],
  },
  hire: {
    // Step 9 starts over (seats, spots and status times of the made-up people),
    // so the new desk takes the next free slot with its agent already seated:
    // nobody walks in and no desk moves over. Lighthouse is not on the floor.
    // Step 19 is step 9 again; 20 opens the Team menu with + Hire marked.
    before: async () => { zoom80(); doCmd("office.view-office"); step(19); await settle(5000); step(20); },
    timeline: [
      [3, () => step(21), "hire"], // the Hire window: Into, and Open with, Kiro marked
      [6.5, () => step(22), "desk"], // the window goes: Bo's desk, the slot beside it empty
      [9.5, () => step(23)], // a new desk appears there, its agent seated and working
    ],
    end: 14,
    size: [480, 300],
    crops: [
      // The Team menu over its Team button on the rail.
      [null, { stack: ["480:350:542:1290"], scale: 1.714, top: 0, bg: "0x120826" }],
      // The Hire window in one piece: Hire into harbor and Closed, the Name
      // and Labels fields, and the tiles (Terminal, Kiro marked, Claude Code,
      // Codex).
      ["hire", { stack: ["1000:330:770:625"], scale: 0.96, top: 135, bg: "0x120826" }],
      // Bo and the new desk beside him, close.
      ["desk", "730:456:1196:100"],
    ],
  },
  graph: {
    // Step 24 is step 12 with the header's Graph button marked; the graph
    // fits the forest again.
    before: () => { zoom80(); doCmd("office.view-office"); step(24); },
    timeline: [
      [2.5, () => doCmd("office.view-graph"), "graph"], // the cut to the graph
      [7, () => step(13)], // a helper needs you: it turns amber, and the rail lists it
    ],
    end: 12.5,
    size: [480, 300],
    crops: [
      // The header's right end: Graph (marked), the look, Schedules, Settings.
      [null, GRAPH_HEADER],
      // The rail and Dev's tree, Dev and its three helpers, close.
      ["graph", "740:462:910:171"],
    ],
    after: () => doCmd("office.view-office"),
  },
};
const tour = TOUR ? TOURS[TOUR] : null;

// The ffmpeg arguments for one cut, into a frame twice `size`. A string
// "w:h:x:y" is one part of the window scaled to the frame. An object
// { stack: [cuts], scale, gap, top, bg } puts parts of the window one under
// the other, each `scale` times its size, `gap` apart, centred across and
// `top` from the top, on `bg` (the helpers card's switches and its helper
// list, without the rows between them).
function cutArgs(cut, size) {
  const [W, H] = [size[0] * 2, size[1] * 2];
  if (typeof cut === "string") return ["-vf", `crop=${cut},scale=${W}:${H}:flags=lanczos`];
  const { stack, scale, gap = 0, top = 0, bg } = cut;
  const k = stack.length;
  const parts = stack.map((c, i) => `[a${i}]crop=${c},scale=iw*${scale}:-2:flags=lanczos${i < k - 1 && gap ? `,pad=iw:ih+${gap}:0:0:color=${bg}` : ""}[s${i}]`);
  const join = k > 1 ? `${stack.map((_, i) => `[s${i}]`).join("")}vstack=${k}[v]` : "[s0]copy[v]";
  return ["-filter_complex", `[0]split=${k}${stack.map((_, i) => `[a${i}]`).join("")};${parts.join(";")};${join};[v]pad=${W}:${H}:(ow-iw)/2:${top}:color=${bg}`];
}

// Wait for the floor to settle. A window in the back may not draw until it is
// shot, so a tour shoots it (and throws the shots away) while it waits: the
// first kept frame is then the settled floor, not desks halfway to new places.
async function settle(ms) {
  const until = Date.now() + ms;
  const junk = join(tmpdir(), `office-settle-${process.pid}.png`);
  while (Date.now() < until) {
    if (TOUR) sh("herdr-app", ["shot", junk]);
    await new Promise((r) => setTimeout(r, 1000));
  }
  rmSync(junk, { force: true });
}

// Herdr's "This view could not be re-rendered" banner: a full-width amber rule
// under the header (y 60-110 of a 2560-wide shot, at 80% or 100% zoom).
function interrupted(file) {
  const W = 2560, H = 50;
  const raw = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-vf", `crop=${W}:${H}:0:60`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 24 });
  for (let y = 0; y < H; y += 1) {
    let amber = 0, seen = 0;
    for (let x = 200; x < W - 200; x += 8) {
      const o = (y * W + x) * 3;
      seen += 1;
      if (raw[o] > 200 && raw[o + 1] > 140 && raw[o + 2] < 100) amber += 1;
    }
    if (amber / seen > 0.8) return true;
  }
  return false;
}
const END = tour ? tour.end : END_README;

const frames = mkdtempSync(join(tmpdir(), "office-frames-"));
try {
  if (tour) {
    await tour.before();
  } else {
    try { office("demo-clear"); } catch { /* nothing to clear */ }
    office("demo");
    step(0);
  }
  // The floor settles after the zoom and the steps (longer under load).
  await settle(tour ? 20000 : 7000);

  const start = Date.now();
  const stamps = [];
  const pending = (tour ? tour.timeline : TIMELINE).map(([s, run, mark]) => ({ at: s * 1000, run, mark })).sort((a, b) => a.at - b.at);
  const marks = {}; // mark: the first frame taken after its entry ran
  let n = 0;
  while (Date.now() - start < END * 1000) {
    const now = Date.now() - start;
    while (pending.length && pending[0].at <= now) {
      const e = pending.shift();
      e.run();
      if (e.mark) marks[e.mark] = { frame: n, at: Date.now() };
    }
    const file = join(frames, `f${String(n).padStart(5, "0")}.png`);
    sh("herdr-app", ["shot", file]);
    stamps.push(Date.now());
    n += 1;
    await new Promise((r) => setTimeout(r, 60));
  }
  stamps.push(Date.now());

  // Each frame lasts until the next one, so the GIF plays at the speed it happened.
  // A tour leaves out frames with Herdr's "could not be re-rendered" banner (a
  // render cut short under load), and the view switching at a mark (until two
  // frames and 2 s after it, when the new view is drawn, even under load): the frame before
  // lasts longer instead, so the cut changes on a whole new view.
  const settled = (m, i) => i >= m.frame + 2 && stamps[i] - m.at >= 2000;
  const switching = (i) => Object.values(marks).some((m) => i >= m.frame && !settled(m, i));
  const keep = [];
  for (let i = 0; i < n; i += 1) {
    if (tour && (switching(i) || interrupted(join(frames, `f${String(i).padStart(5, "0")}.png`)))) continue;
    keep.push(i);
  }
  if (!keep.length) throw new Error("every frame shows the 'could not be re-rendered' banner; try again when the machine is less busy");
  if (keep.length < n) console.log(`${n - keep.length} of ${n} frames left out: the "could not be re-rendered" banner, or the view switching`);
  const list = [];
  keep.forEach((i, k) => {
    const next = k + 1 < keep.length ? keep[k + 1] : n;
    list.push(`file 'f${String(i).padStart(5, "0")}.png'`, `duration ${((stamps[next] - stamps[k === 0 ? 0 : i]) / 1000).toFixed(3)}`);
  });
  list.push(`file 'f${String(keep[keep.length - 1]).padStart(5, "0")}.png'`);
  writeFileSync(join(frames, "list.txt"), list.join("\n") + "\n");
  // A tour cuts each frame first (its cut can change at a mark), at twice
  // the picture's size, then the palette pass scales it down.
  if (tour) {
    // A cut starts once its mark's view is drawn (frames in between are left out).
    const crops = process.env.CROP ? [[null, process.env.CROP]] : tour.crops;
    for (let i = 0; i < n; i += 1) {
      const cut = crops.filter(([m]) => m === null || (m in marks && settled(marks[m], i))).pop()[1];
      const f = join(frames, `f${String(i).padStart(5, "0")}.png`);
      sh("ffmpeg", ["-y", "-loglevel", "error", "-i", f, ...cutArgs(cut, tour.size), f + ".c.png"]);
      renameSync(f + ".c.png", f);
    }
  }
  const cut = tour ? "" : process.env.CROP || "";
  const filter = `fps=${FPS},${cut ? `crop=${cut},` : ""}scale=${WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`;
  sh("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", join(frames, "list.txt"), "-vf", filter, "-loop", "0", out]);
  console.log(`${n} frames, ${(statSync(out).size / 1048576).toFixed(2)} MB: ${out}`);
} finally {
  try { if (tour && tour.after) tour.after(); } catch { /* ignore */ }
  try { if (tour && !process.env.KEEP_ZOOM) doCmd("app.zoom_reset"); } catch { /* ignore */ }
  try { step("off"); } catch { /* ignore */ }
  try { theme("dark"); } catch { /* ignore */ }
  if (!tour) { try { office("demo-clear"); } catch { /* ignore */ } }
  if (process.env.KEEP_FRAMES) console.log(`frames kept in ${frames}`);
  else if (existsSync(frames)) rmSync(frames, { recursive: true, force: true });
}
