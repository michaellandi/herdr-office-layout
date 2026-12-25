// Builds the Cyberpunk theme's art:
//
//   node scripts/make-cyberpunk-art.mjs
//
// - the people: the stock blobs with a neon visor and a glowing collar (35 files)
// - backdrop.svg: a rainy neon city under a banded sun, with a grid below
// - desk.svg, monitor.svg: dark consoles with neon edges and an angular display
// - coffee.svg, shelf.svg: a noodle-bar vending machine and a lit server rack
//
// The stars, rain and windows come from a seeded generator, so a rerun gives the
// same pictures. Rerun after changing a stock character.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods", "office");
const out = path.join(root, "themes", "cyberpunk");
const CAST = ["ada", "bo", "cass", "dev", "ede", "fen", "gus"];
const POSES = ["sit", "type", "wave", "hand", "doze"];
const PINK = "#ff2e93";
const CYAN = "#00e5ff";
const YELLOW = "#fcee09";
// One visor tint per person, so a row of desks does not look cloned.
const VISOR = { ada: CYAN, bo: CYAN, cass: YELLOW, dev: CYAN, ede: PINK, fen: YELLOW, gus: CYAN };

const BODY = /<ellipse cx="40" cy="(\d+)" rx="26" ry="23" fill="[^"]+"\/>/;
// Bo's beanie and pom-pom in the stock blobs. In this city Bo has a mohawk instead.
const BEANIE = /<path d="M18 42 Q40 14 62 42" fill="#3E4C63"\/><rect x="16" y="36" width="48" height="8" rx="3" fill="#3E4C63"\/><circle cx="40" cy="16" r="5" fill="#E8EEF6"\/>/;
// Spikes along the top of the head, drawn behind the body so their roots tuck in.
const MOHAWK = "M31 42 L32 25 L35.5 33 L36.5 17 L39 31 L40 11 L41 31 L43.5 17 L44.5 33 L48 25 L49 42 Z";

function mohawk(dy) {
  return `<g transform="translate(0 ${dy})"><path d="${MOHAWK}" fill="${PINK}" opacity="0.35" stroke="${PINK}" stroke-width="3" stroke-linejoin="round"/><path d="${MOHAWK}" fill="${PINK}"/><path d="M40 13 L40.6 30" stroke="#ffd1ea" stroke-width="1" stroke-linecap="round" opacity="0.8"/></g>`;
}

function dress(svg, cast) {
  const cy = Number((svg.match(BODY) || [])[1]);
  if (!cy) return svg;
  const dy = cy - 58;
  const tint = VISOR[cast];
  if (cast === "bo") {
    if (!BEANIE.test(svg)) throw new Error("bo: the beanie changed, update BEANIE in this script");
    svg = svg.replace(BEANIE, mohawk(dy));
  }
  const worn = [
    // The glowing collar, along the bottom of the body.
    `<path d="M20 79 Q40 91 60 79" fill="none" stroke="${PINK}" stroke-width="3" stroke-linecap="round" opacity="0.35"/>`,
    `<path d="M20 79 Q40 91 60 79" fill="none" stroke="${PINK}" stroke-width="1.4" stroke-linecap="round"/>`,
    // The visor across the eyes.
    `<rect x="22" y="48.5" width="36" height="14" rx="6.5" fill="${tint}" opacity="0.32"/>`,
    `<rect x="22" y="48.5" width="36" height="14" rx="6.5" fill="none" stroke="${tint}" stroke-width="1.6"/>`,
    `<path d="M26 52 H34" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>`,
    // A small antenna light.
    `<path d="M58 53 l5 -4" stroke="${tint}" stroke-width="1.4" stroke-linecap="round"/><circle cx="63.5" cy="48.5" r="1.8" fill="${PINK}"/>`,
  ].join("\n  ");
  return svg.replace("</svg>", `  <g transform="translate(0 ${dy})">\n  ${worn}\n  </g>\n</svg>`);
}

function seeded(start) {
  let seed = start;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A rainy neon city: a banded sun on the horizon, two layers of towers with lit
// windows and vertical signs, a cyan grid on the ground, rain over it all.
function backdrop() {
  const W = 1600;
  const H = 900;
  const horizon = 600;
  const rnd = seeded(77);
  const layer = (seed, base, minH, maxH, fill, windows, signs) => {
    const r = seeded(seed);
    const parts = [];
    let x = -30;
    while (x < W) {
      const w = 50 + r() * 100;
      const h = minH + r() * (maxH - minH);
      parts.push(`<rect x="${x.toFixed(0)}" y="${(base - h).toFixed(0)}" width="${w.toFixed(0)}" height="${(h + 200).toFixed(0)}" fill="${fill}"/>`);
      if (windows) {
        for (let wy = base - h + 12; wy < base - 6; wy += 20) {
          for (let wx = x + 8; wx < x + w - 12; wx += 15) {
            if (r() < 0.3) parts.push(`<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="6" height="9" fill="${[CYAN, PINK, YELLOW][Math.floor(r() * 3)]}" opacity="${(0.35 + r() * 0.55).toFixed(2)}"/>`);
          }
        }
      }
      if (signs && r() < 0.32) {
        const c = r() < 0.5 ? PINK : CYAN;
        const sh = 50 + r() * 70;
        const sx = x + w - 16;
        parts.push(`<rect x="${sx.toFixed(0)}" y="${(base - h + 20).toFixed(0)}" width="9" height="${sh.toFixed(0)}" rx="2" fill="${c}" opacity="0.28"/>`, `<rect x="${(sx + 3).toFixed(0)}" y="${(base - h + 22).toFixed(0)}" width="3" height="${(sh - 4).toFixed(0)}" rx="1.5" fill="${c}"/>`);
      }
      x += w + 3 + r() * 8;
    }
    return parts.join("");
  };
  const sunBands = Array.from({ length: 7 }, (_, i) => `<rect x="540" y="${300 + i * 36 + i * i * 2}" width="520" height="${3 + i * 2.4}" fill="#12052a"/>`);
  const grid = [];
  for (let i = -18; i <= 18; i += 1) grid.push(`<path d="M800 ${horizon} L${(800 + i * 170).toFixed(0)} ${H}"/>`);
  for (let i = 1; i <= 9; i += 1) grid.push(`<path d="M0 ${(horizon + (H - horizon) * (i / 9) ** 2).toFixed(0)} H${W}"/>`);
  const rain = Array.from({ length: 170 }, () => {
    const x = rnd() * W;
    const y = rnd() * H;
    const len = 14 + rnd() * 26;
    return `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l-${(len * 0.18).toFixed(1)} ${len.toFixed(1)}" opacity="${(0.1 + rnd() * 0.22).toFixed(2)}"/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05020f"/><stop offset="0.55" stop-color="#1b0638"/><stop offset="0.67" stop-color="#3d0a55"/><stop offset="1" stop-color="#0b0420"/></linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${YELLOW}"/><stop offset="0.5" stop-color="${PINK}"/><stop offset="1" stop-color="#7a1fd0"/></linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${PINK}" stop-opacity="0.5"/><stop offset="1" stop-color="${PINK}" stop-opacity="0"/></radialGradient>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0638"/><stop offset="1" stop-color="#07030f"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <circle cx="800" cy="420" r="420" fill="url(#halo)"/>
  <circle cx="800" cy="420" r="230" fill="url(#sun)"/>
  ${sunBands.join("\n  ")}
  <g>${layer(31, horizon, 100, 260, "#1a0a38", false, false)}</g>
  <g>${layer(47, horizon + 20, 150, 330, "#0d0522", true, true)}</g>
  <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#ground)"/>
  <path d="M0 ${horizon} H${W}" stroke="${CYAN}" stroke-width="2" opacity="0.75"/>
  <g stroke="${CYAN}" stroke-width="1.2" opacity="0.32">${grid.join("")}</g>
  <g stroke="#bfe9ff" stroke-width="1" stroke-linecap="round">${rain.join("")}</g>
</svg>
`;
}

// A dark console with a neon top edge, an underglow, and a holo strip.
function desk() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 34">
  <path d="M5 0 H159 L164 9 H0 Z" fill="#1f0f3d"/>
  <path d="M5 0 H159" stroke="${PINK}" stroke-width="3" opacity="0.35"/>
  <path d="M5 0.8 H159" stroke="${PINK}" stroke-width="1.4"/>
  <path d="M0 9 H164 L158 34 H6 Z" fill="#0c0620"/>
  <path d="M0 9 H164" stroke="${CYAN}" stroke-width="1" opacity="0.55"/>
  <path d="M14 14 H46 L42 22 H10 Z" fill="${PINK}" opacity="0.85"/>
  <path d="M50 14 H78 L74 22 H46 Z" fill="${CYAN}" opacity="0.8"/>
  <path d="M86 14 H114 L110 22 H82 Z" fill="${YELLOW}" opacity="0.8"/>
  <path d="M118 14 H150 L146 22 H114 Z" fill="${PINK}" opacity="0.85"/>
  <rect x="22" y="25" width="120" height="3" rx="1.5" fill="${CYAN}" opacity="0.35"/>
  <rect x="30" y="25.6" width="46" height="1.8" rx="0.9" fill="${CYAN}"/>
  <rect x="96" y="25.6" width="30" height="1.8" rx="0.9" fill="${PINK}"/>
  <path d="M6 33.4 H158" stroke="${CYAN}" stroke-width="3" opacity="0.3"/>
  <path d="M6 33.4 H158" stroke="${CYAN}" stroke-width="1.2"/>
</svg>
`;
}

// An angular floating display: chamfered corners, neon frame, no stand.
function monitor() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 86 56">
  <polygon points="11,3 75,3 83,11 83,43 75,51 11,51 3,43 3,11" fill="#0c0620" stroke="${CYAN}" stroke-width="1.6"/>
  <polygon points="11,3 75,3 83,11 83,43 75,51 11,51 3,43 3,11" fill="none" stroke="${CYAN}" stroke-width="4" opacity="0.18"/>
  <rect x="8" y="6" width="70" height="40" rx="3" fill="#05030f"/>
  <rect x="10" y="8" width="66" height="36" rx="2" fill="#03020a"/>
  <path d="M3 11 L11 3" stroke="${PINK}" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M83 43 L75 51" stroke="${PINK}" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="14" y="47" width="22" height="2.6" rx="1.3" fill="${PINK}"/>
  <rect x="38" y="47" width="14" height="2.6" rx="1.3" fill="${YELLOW}"/>
  <rect x="54" y="47" width="18" height="2.6" rx="1.3" fill="${CYAN}"/>
  <rect x="30" y="52.6" width="26" height="2" rx="1" fill="${CYAN}" opacity="0.65"/>
</svg>
`;
}

// A noodle-bar vending machine: a lit window, a neon sign, a steaming cup.
function coffee() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58 70">
  <rect x="8" y="10" width="36" height="46" rx="4" fill="#150a2e" stroke="${PINK}" stroke-width="1.6"/>
  <rect x="8" y="10" width="36" height="46" rx="4" fill="none" stroke="${PINK}" stroke-width="4" opacity="0.18"/>
  <rect x="13" y="15" width="26" height="6" rx="2" fill="${CYAN}" opacity="0.9"/>
  <rect x="13" y="24" width="26" height="14" rx="2" fill="#07031a" stroke="${CYAN}" stroke-width="1"/>
  <rect x="16" y="28" width="9" height="6" fill="${PINK}" opacity="0.8"/><rect x="28" y="28" width="8" height="6" fill="${YELLOW}" opacity="0.8"/>
  <circle cx="17" cy="45" r="2" fill="${YELLOW}"/><circle cx="24" cy="45" r="2" fill="${CYAN}"/><circle cx="31" cy="45" r="2" fill="${PINK}"/>
  <rect x="16" y="50" width="20" height="4" rx="1" fill="#07031a"/>
  <rect x="20" y="56" width="18" height="10" rx="2" fill="#e8f7ff"/>
  <rect x="23" y="58" width="12" height="4" fill="${PINK}"/>
  <path d="M38 58 h4 a4 4 0 0 1 0 8 h-4" fill="none" stroke="#e8f7ff" stroke-width="2"/>
</svg>
`;
}

// A server rack with neon strips and blinking lights.
function shelf() {
  const rows = [12, 30, 48, 66].map((y, i) => `<rect x="12" y="${y}" width="34" height="14" rx="1" fill="#120826" stroke="${i % 2 ? PINK : CYAN}" stroke-width="0.9" stroke-opacity="0.8"/><circle cx="17" cy="${y + 7}" r="2" fill="${[CYAN, PINK, YELLOW, CYAN][i]}"/><circle cx="24" cy="${y + 7}" r="2" fill="${[PINK, CYAN, CYAN, YELLOW][i]}"/><rect x="31" y="${y + 5}" width="11" height="4" rx="1" fill="${i % 2 ? CYAN : PINK}" opacity="0.8"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58 96">
  <rect x="6" y="4" width="46" height="88" rx="3" fill="#0c0620" stroke="${CYAN}" stroke-width="1.4"/>
  <rect x="6" y="4" width="46" height="88" rx="3" fill="none" stroke="${CYAN}" stroke-width="4" opacity="0.15"/>
  <rect x="10" y="8" width="38" height="78" fill="#05030f"/>
  ${rows.join("\n  ")}
  <rect x="9" y="88" width="40" height="2" rx="1" fill="${PINK}" opacity="0.8"/>
</svg>
`;
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "backdrop.svg"), backdrop());
fs.writeFileSync(path.join(out, "desk.svg"), desk());
fs.writeFileSync(path.join(out, "monitor.svg"), monitor());
fs.writeFileSync(path.join(out, "coffee.svg"), coffee());
fs.writeFileSync(path.join(out, "shelf.svg"), shelf());
let made = 0;
for (const cast of CAST) {
  for (const pose of POSES) {
    const src = fs.readFileSync(path.join(root, "assets", "cast", `${cast}-${pose}.svg`), "utf8");
    const next = dress(src, cast);
    if (next === src) throw new Error(`${cast}-${pose}.svg: the body shape changed, update BODY in this script`);
    fs.writeFileSync(path.join(out, `${cast}-${pose}.svg`), next);
    made += 1;
  }
}
console.log(`wrote ${made} people and the scenery to ${path.relative(process.cwd(), out)}`);
