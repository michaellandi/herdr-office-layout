// Builds the backdrops for the Light, Retro terminal and Night office themes.
//
//   node scripts/make-theme-backdrops.mjs
//
// Each is drawn on a 1600 by 900 canvas and scaled to cover the office. Dark is
// the plain one on purpose: no backdrop, just the colors. Rerunning gives the
// same pictures (the stars and windows come from a seeded generator).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const themes = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods", "office", "themes");
const W = 1600;
const H = 900;
const head = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`;

function seeded(start) {
  let seed = start;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Daylight: pale floor tiles with sun coming in through tall windows.
function light() {
  const tiles = [];
  for (let x = 0; x <= W; x += 100) tiles.push(`<path d="M${x} 0 V${H}"/>`);
  for (let y = 0; y <= H; y += 100) tiles.push(`<path d="M0 ${y} H${W}"/>`);
  const panes = [0, 1, 2, 3].map((i) => `<polygon points="${120 + i * 330},0 ${330 + i * 330},0 ${900 + i * 330},${H} ${690 + i * 330},${H}" fill="#ffffff" opacity="${0.3 - i * 0.04}"/>`);
  return `${head}
  <defs>
    <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8fafd"/><stop offset="1" stop-color="#e1e7f0"/></linearGradient>
    <radialGradient id="vig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stop-color="#9fb0c8" stop-opacity="0"/><stop offset="1" stop-color="#9fb0c8" stop-opacity="0.35"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#floor)"/>
  <g stroke="#b9c4d6" stroke-width="1" opacity="0.45">${tiles.join("")}</g>
  ${panes.join("\n  ")}
  <rect width="${W}" height="${H}" fill="url(#vig)"/>
</svg>
`;
}

// Retro terminal: a green phosphor grid receding to a horizon, scanlines, and a
// darkened tube edge.
function retro() {
  const lines = [];
  const vx = 800;
  const vy = 280;
  for (let i = -16; i <= 16; i += 1) lines.push(`<path d="M${vx} ${vy} L${(vx + i * 150).toFixed(0)} ${H}"/>`);
  for (let i = 1; i <= 14; i += 1) {
    const y = vy + (H - vy) * (i / 14) ** 2;
    lines.push(`<path d="M0 ${y.toFixed(1)} H${W}"/>`);
  }
  return `${head}
  <defs>
    <radialGradient id="glow" cx="0.5" cy="0.35" r="0.6"><stop offset="0" stop-color="#1b7a3a" stop-opacity="0.45"/><stop offset="1" stop-color="#1b7a3a" stop-opacity="0"/></radialGradient>
    <radialGradient id="tube" cx="0.5" cy="0.5" r="0.78"><stop offset="0.55" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.7"/></radialGradient>
    <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#000" opacity="0.28"/></pattern>
  </defs>
  <rect width="${W}" height="${H}" fill="#020a04"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <g stroke="#2fd05a" stroke-width="1.2" opacity="0.28">${lines.join("")}</g>
  <path d="M0 ${vy} H${W}" stroke="#6dff8f" stroke-width="2" opacity="0.35"/>
  <rect width="${W}" height="${H}" fill="url(#scan)"/>
  <rect width="${W}" height="${H}" fill="url(#tube)"/>
</svg>
`;
}

// Night office: the city through the glass, a moon, lit windows.
function night() {
  const rnd = seeded(23);
  const stars = Array.from({ length: 110 }, () => `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * H * 0.5).toFixed(0)}" r="${(0.5 + rnd() * 1.1).toFixed(2)}" fill="#fff" opacity="${(0.25 + rnd() * 0.6).toFixed(2)}"/>`);
  const layer = (seed, baseY, minH, maxH, fill, lit) => {
    const r = seeded(seed);
    const out = [];
    let x = -20;
    while (x < W) {
      const w = 60 + r() * 110;
      const h = minH + r() * (maxH - minH);
      out.push(`<rect x="${x.toFixed(0)}" y="${(baseY - h).toFixed(0)}" width="${w.toFixed(0)}" height="${(h + 400).toFixed(0)}" fill="${fill}"/>`);
      if (lit) {
        for (let wy = baseY - h + 14; wy < baseY - 8; wy += 22) {
          for (let wx = x + 10; wx < x + w - 14; wx += 18) {
            if (r() < 0.34) out.push(`<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="7" height="10" fill="${r() < 0.8 ? "#ffd9a0" : "#9fd4ff"}" opacity="${(0.45 + r() * 0.5).toFixed(2)}"/>`);
          }
        }
      }
      x += w + 4 + r() * 10;
    }
    return out.join("");
  };
  return `${head}
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060f"/><stop offset="0.7" stop-color="#121a3a"/><stop offset="1" stop-color="#1d2650"/></linearGradient>
    <radialGradient id="moon" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff6da" stop-opacity="0.5"/><stop offset="1" stop-color="#fff6da" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  ${stars.join("\n  ")}
  <circle cx="1290" cy="150" r="130" fill="url(#moon)"/>
  <circle cx="1290" cy="150" r="38" fill="#fff6da"/>
  <g>${layer(5, 700, 120, 300, "#0e1330", false)}</g>
  <g>${layer(9, 820, 160, 380, "#080b1f", true)}</g>
  <rect y="800" width="${W}" height="${H - 800}" fill="#05060f" opacity="0.6"/>
</svg>
`;
}

const files = { light: light(), retro: retro(), night: night() };
for (const [id, svg] of Object.entries(files)) {
  const dir = path.join(themes, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "backdrop.svg"), svg);
}
console.log(`wrote backdrops for ${Object.keys(files).join(", ")}`);
