// Builds the Starship theme's art from the stock set and a seeded generator:
//
//   node scripts/make-starship-art.mjs
//
// - the people: the same blob in a colored crew tunic, with a comm earpiece and
//   a gold star badge (35 files, from the stock ones)
// - desk-<role>.svg and monitor-<role>.svg: a different console for each station
//   (helm, ops, science, tactical, engineering, comms)
// - backdrop.svg: the bridge deck seen from above, rings in the carpet
// - viewscreen.svg: the big screen at the front, with a starfield and a planet
//
// The furniture (coffee.svg, shelf.svg) and desk.svg in that folder are drawn
// by hand, so this leaves them alone. Rerun it after changing a stock character.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods", "office");
const out = path.join(root, "themes", "starship");
const CAST = ["ada", "bo", "cass", "dev", "ede", "fen", "gus"];
const POSES = ["sit", "type", "wave", "hand", "doze"];
// One tunic color per person, so a row of desks reads like a crew.
const TUNIC = { ada: "#c4443b", bo: "#3b7bd1", cass: "#d9a21b", dev: "#3b7bd1", ede: "#c4443b", fen: "#d9a21b", gus: "#3b7bd1" };

const BODY = /<ellipse cx="40" cy="(\d+)" rx="26" ry="23" fill="[^"]+"\/>/;

function dress(svg, cast) {
  const tunic = TUNIC[cast];
  const worn = [
    `<clipPath id="crew"><ellipse cx="40" cy="58" rx="26" ry="23"/></clipPath>`,
    `<g clip-path="url(#crew)"><rect x="10" y="69" width="60" height="22" fill="${tunic}"/><rect x="10" y="69" width="60" height="2.6" fill="#0b0d1a" opacity="0.45"/></g>`,
    `<path d="M52 72 l1.4 2.6 l2.6 1.4 l-2.6 1.4 l-1.4 2.6 l-1.4 -2.6 l-2.6 -1.4 l2.6 -1.4z" fill="#ffd36a"/>`,
    `<path d="M17 52 Q13 58 19 65" fill="none" stroke="#9fb4ff" stroke-width="2" stroke-linecap="round"/><circle cx="19" cy="65" r="2" fill="#ff9e3d"/>`,
  ].join("\n  ");
  // Sleeping people sit a few pixels lower; the tunic follows the body.
  return svg.replace(BODY, (m, cy) => `${m}\n  <g transform="translate(0 ${Number(cy) - 58})">\n  ${worn}\n  </g>`);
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

// The deck from above: a dark carpet with rings around the command seat, spokes,
// a bulkhead with light strips along the top, and glow strips down the walls.
// Drawn wide and cropped to the office ("slice"), so it fills any pane.
function writeBackdrop() {
  const W = 1600;
  const H = 900;
  const cx = 800;
  const cy = 700;
  const rings = [150, 290, 440, 610, 800].map((r, i) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${i % 2 ? "#2c2766" : "#3a3380"}" stroke-width="${i % 2 ? 2 : 3}" opacity="${0.75 - i * 0.08}"/>`);
  const dashes = `<circle cx="${cx}" cy="${cy}" r="365" fill="none" stroke="#ff9e3d" stroke-width="1.5" stroke-dasharray="3 16" opacity="0.35"/>`;
  const spokes = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    return `<path d="M${(cx + Math.cos(a) * 160).toFixed(0)} ${(cy + Math.sin(a) * 160).toFixed(0)} L${(cx + Math.cos(a) * 900).toFixed(0)} ${(cy + Math.sin(a) * 900).toFixed(0)}"/>`;
  });
  const lights = Array.from({ length: 40 }, (_, i) => `<rect x="${60 + i * 38}" y="76" width="22" height="3" rx="1.5" fill="${i % 7 === 3 ? "#7be0c0" : "#ff9e3d"}" opacity="${i % 7 === 3 ? 0.8 : 0.55}"/>`);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="deck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0b1e"/><stop offset="1" stop-color="#171340"/></linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.78" r="0.55"><stop offset="0" stop-color="#4a3fb0" stop-opacity="0.38"/><stop offset="1" stop-color="#4a3fb0" stop-opacity="0"/></radialGradient>
    <linearGradient id="wall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7be0c0" stop-opacity="0.35"/><stop offset="1" stop-color="#7be0c0" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#deck)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <g stroke="#5a4fc8" stroke-width="1" opacity="0.14">${spokes.join("")}</g>
  ${rings.join("\n  ")}
  ${dashes}
  <circle cx="${cx}" cy="${cy}" r="118" fill="#1a1640" opacity="0.8"/>
  <circle cx="${cx}" cy="${cy}" r="124" fill="none" stroke="#ff9e3d" stroke-width="2.5" opacity="0.7"/>
  <path d="M${cx} ${cy - 84} l22 36 h-44 z" fill="#ff9e3d" opacity="0.22"/>
  <rect width="${W}" height="70" fill="#0b0d22"/>
  <rect y="70" width="${W}" height="3" fill="#ff9e3d" opacity="0.8"/>
  ${lights.join("\n  ")}
  <rect x="0" y="73" width="26" height="${H}" fill="url(#wall)"/>
</svg>
`;
  fs.writeFileSync(path.join(out, "backdrop.svg"), svg);
}

// The viewscreen: a wide bezel with deep space in it. Its own canvas, 5.5 : 1.
function writeViewscreen() {
  const rnd = seeded(11);
  const W = 1100;
  const H = 200;
  const stars = [];
  for (let i = 0; i < 150; i += 1) {
    const x = (24 + rnd() * (W - 48)).toFixed(1);
    const y = (22 + rnd() * (H - 44)).toFixed(1);
    const r = (0.5 + rnd() * rnd() * 1.5).toFixed(2);
    const tint = rnd() < 0.2 ? "#ffd9a0" : rnd() < 0.2 ? "#9fb4ff" : "#ffffff";
    stars.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${tint}" opacity="${(0.3 + rnd() * 0.7).toFixed(2)}"/>`);
  }
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="space" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03040d"/><stop offset="1" stop-color="#0d0a2a"/></linearGradient>
    <radialGradient id="n1" cx="0.25" cy="0.5" r="0.4"><stop offset="0" stop-color="#6a2fc4" stop-opacity="0.6"/><stop offset="1" stop-color="#6a2fc4" stop-opacity="0"/></radialGradient>
    <radialGradient id="n2" cx="0.62" cy="0.6" r="0.35"><stop offset="0" stop-color="#1c7fb8" stop-opacity="0.5"/><stop offset="1" stop-color="#1c7fb8" stop-opacity="0"/></radialGradient>
    <radialGradient id="planet" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="#ffc98a"/><stop offset="0.55" stop-color="#c4643a"/><stop offset="1" stop-color="#34122f"/></radialGradient>
    <clipPath id="glass"><rect x="22" y="20" width="${W - 44}" height="${H - 44}" rx="14"/></clipPath>
  </defs>
  <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="26" fill="#1d1850" stroke="#6a5ad0" stroke-width="3"/>
  <rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="20" fill="#0b0d22" stroke="#34296a" stroke-width="2"/>
  <g clip-path="url(#glass)">
    <rect x="22" y="20" width="${W - 44}" height="${H - 44}" fill="url(#space)"/>
    <rect x="22" y="20" width="${W - 44}" height="${H - 44}" fill="url(#n1)"/>
    <rect x="22" y="20" width="${W - 44}" height="${H - 44}" fill="url(#n2)"/>
    ${stars.join("\n    ")}
    <g transform="translate(820 150) rotate(-14)">
      <ellipse cx="0" cy="0" rx="150" ry="22" fill="none" stroke="#e8c79a" stroke-width="6" opacity="0.28"/>
      <circle cx="0" cy="0" r="70" fill="url(#planet)"/>
      <path d="M-150 0 A150 22 0 0 0 150 0" fill="none" stroke="#f1d9b4" stroke-width="6" opacity="0.75"/>
    </g>
    <path d="M22 20 L330 20 L170 ${H - 24} L22 ${H - 24} Z" fill="#ffffff" opacity="0.035"/>
  </g>
  <rect x="${W / 2 - 90}" y="${H - 20}" width="180" height="5" rx="2.5" fill="#ff9e3d" opacity="0.85"/>
  <rect x="${W / 2 - 150}" y="${H - 20}" width="40" height="5" rx="2.5" fill="#7be0c0" opacity="0.8"/>
  <rect x="${W / 2 + 110}" y="${H - 20}" width="40" height="5" rx="2.5" fill="#6ac4ff" opacity="0.8"/>
</svg>
`;
  fs.writeFileSync(path.join(out, "viewscreen.svg"), svg);
}

// The station kinds on the bridge. Each gets its own desk and monitor, so a
// room reads as helm, ops, science and so on, not a row of the same desk.
const STATIONS = {
  helm: { top: "#3a3180", hi: "#a79cff", front: "#14112f", pills: ["#ff9e3d", "#ffcc99", "#cc99ff", "#99ccff"], layout: "A", bezel: "#1d1850", edge: "#6a5ad0" },
  ops: { top: "#2f3f86", hi: "#9fc0ff", front: "#101636", pills: ["#7be0c0", "#99ccff", "#ffcc99", "#ffd36a"], layout: "B", bezel: "#162a5a", edge: "#5a8ae0" },
  science: { top: "#243f8a", hi: "#8fb8ff", front: "#0c1634", pills: ["#6ac4ff", "#99ccff", "#cc99ff", "#7be0c0"], layout: "C", bezel: "#10265a", edge: "#6ac4ff" },
  tactical: { top: "#7a2a30", hi: "#d9a070", front: "#24120d", pills: ["#ff6a5a", "#ff9e3d", "#ffcc99", "#c4443b"], layout: "D", bezel: "#6b4129", edge: "#d9a21b" },
  engineering: { top: "#1f6a5e", hi: "#7be0c0", front: "#0c2a28", pills: ["#7be0c0", "#ffd36a", "#6ac4ff", "#ff9e3d"], layout: "E", bezel: "#0c3a36", edge: "#7be0c0" },
  comms: { top: "#5a3a8a", hi: "#d4b0ff", front: "#1c1034", pills: ["#cc99ff", "#ff9ecb", "#99ccff", "#ffcc99"], layout: "F", bezel: "#2a1850", edge: "#cc99ff" },
};

function deskSvg(p) {
  const c = p.pills;
  const bits = [];
  if (p.layout === "A") {
    bits.push(`<rect x="4" y="13" width="30" height="18" rx="9" fill="${c[0]}"/>`, `<rect x="37" y="13" width="26" height="8" rx="4" fill="${c[1]}"/>`, `<rect x="37" y="23" width="26" height="8" rx="4" fill="${c[2]}"/>`, `<rect x="66" y="13" width="40" height="8" rx="4" fill="${c[3]}"/>`, `<rect x="66" y="23" width="18" height="8" rx="4" fill="${c[0]}"/>`, `<rect x="87" y="23" width="19" height="8" rx="4" fill="${c[1]}"/>`, `<rect x="109" y="13" width="22" height="18" rx="9" fill="${c[2]}"/>`, `<rect x="134" y="13" width="24" height="8" rx="4" fill="${c[0]}"/>`, `<rect x="134" y="23" width="24" height="8" rx="4" fill="${c[3]}"/>`);
  } else if (p.layout === "B") {
    for (let i = 0; i < 7; i += 1) bits.push(`<rect x="${6 + i * 22}" y="13" width="18" height="8" rx="4" fill="${c[i % 4]}"/>`, `<rect x="${12 + i * 21}" y="23" width="17" height="8" rx="4" fill="${c[(i + 2) % 4]}"/>`);
  } else if (p.layout === "C") {
    bits.push(`<rect x="6" y="13" width="100" height="6" rx="3" fill="${c[0]}"/>`, `<rect x="6" y="22" width="70" height="6" rx="3" fill="${c[1]}"/>`, `<rect x="80" y="22" width="26" height="6" rx="3" fill="${c[2]}"/>`, `<circle cx="126" cy="22" r="9" fill="${c[3]}"/>`, `<circle cx="148" cy="22" r="7" fill="${c[1]}"/>`, `<rect x="6" y="30" width="60" height="2" rx="1" fill="${c[3]}" opacity="0.7"/>`);
  } else if (p.layout === "D") {
    bits.push(`<rect x="50" y="12" width="64" height="20" rx="10" fill="${c[0]}"/>`, `<rect x="58" y="20" width="48" height="4" rx="2" fill="#2a0f14" opacity="0.6"/>`, `<rect x="6" y="13" width="36" height="8" rx="4" fill="${c[1]}"/>`, `<rect x="6" y="23" width="36" height="8" rx="4" fill="${c[2]}"/>`, `<rect x="122" y="13" width="36" height="8" rx="4" fill="${c[1]}"/>`, `<rect x="122" y="23" width="36" height="8" rx="4" fill="${c[3]}"/>`);
  } else if (p.layout === "E") {
    const hs = [9, 14, 7, 17, 11, 15, 8, 12, 18, 10, 14, 7, 16, 11];
    hs.forEach((h, i) => bits.push(`<rect x="${8 + i * 10.6}" y="${31 - h}" width="7" height="${h}" rx="2" fill="${c[i % 3]}"/>`));
    bits.push(`<path d="M6 32.4 H158" stroke="#ffd36a" stroke-width="2" stroke-dasharray="6 4" opacity="0.9"/>`);
  } else {
    for (let row = 0; row < 2; row += 1) for (let i = 0; i < 11; i += 1) bits.push(`<circle cx="${14 + i * 13.4}" cy="${17 + row * 9}" r="3.7" fill="${c[(i + row) % 4]}"/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 34">
  <path d="M5 0 H159 L164 9 H0 Z" fill="${p.top}"/>
  <path d="M5 0 H159 L160 2 H4 Z" fill="${p.hi}" opacity="0.55"/>
  <path d="M0 9 H164 L158 34 H6 Z" fill="${p.front}"/>
  <path d="M0 9 H164 V11 H0 Z" fill="#0b0d1a" opacity="0.5"/>
  ${bits.join("\n  ")}
  <path d="M6 33.4 H158" stroke="${p.edge}" stroke-width="1.2" opacity="0.5"/>
</svg>
`;
}

// Monitors share one frame (the live screen goes in the recess at x 10, y 8,
// 66 by 36) and differ in what is built around it.
function monitorSvg(kind, p) {
  const c = p.pills;
  let extra = "";
  let strip = [
    `<rect x="9" y="46.5" width="26" height="4" rx="2" fill="${c[0]}"/>`,
    `<rect x="37" y="46.5" width="14" height="4" rx="2" fill="${c[1]}"/>`,
    `<rect x="53" y="46.5" width="9" height="4" rx="2" fill="${c[2]}"/>`,
    `<rect x="64" y="46.5" width="14" height="4" rx="2" fill="${c[3]}"/>`,
  ].join("");
  if (kind === "science") {
    extra = `<path d="M4 9 L10 0 H76 L82 9 Z" fill="#06102a" stroke="${p.edge}" stroke-width="1.2"/><rect x="2" y="9" width="7" height="34" rx="2" fill="#06102a"/><rect x="77" y="9" width="7" height="34" rx="2" fill="#06102a"/>`;
  } else if (kind === "tactical") {
    extra = `<ellipse cx="43" cy="3" rx="8" ry="4" fill="#ff3b30" opacity="0.9"/><ellipse cx="43" cy="3" rx="13" ry="6" fill="#ff3b30" opacity="0.2"/>`;
    strip = Array.from({ length: 8 }, (_, i) => `<path d="M${9 + i * 9.4} 50.5 l4 -4 h4 l-4 4 z" fill="${i % 2 ? "#ffd36a" : "#ff6a5a"}"/>`).join("");
  } else if (kind === "engineering") {
    const bars = [14, 22, 10, 18, 26, 12].map((y, i) => `<rect x="4.5" y="${y + i * 2}" width="4" height="2.4" rx="1" fill="${i % 2 ? c[1] : c[0]}"/><rect x="77.5" y="${y + i * 2}" width="4" height="2.4" rx="1" fill="${i % 2 ? c[0] : c[2]}"/>`).join("");
    extra = bars;
  } else if (kind === "comms") {
    extra = `<path d="M70 3 q8 -2 11 6" fill="none" stroke="${c[0]}" stroke-width="1.6" stroke-linecap="round"/><circle cx="81" cy="10" r="1.8" fill="${c[1]}"/><circle cx="6" cy="49" r="3.4" fill="#0b0d22" stroke="${c[0]}" stroke-width="1.2"/>`;
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 86 56">
  <rect x="3" y="3" width="80" height="48" rx="9" fill="${p.bezel}" stroke="${p.edge}" stroke-width="1.5"/>
  <rect x="8" y="6" width="70" height="40" rx="8" fill="#0b0d22"/>
  <rect x="10" y="8" width="66" height="36" rx="6" fill="#04060f"/>
  <path d="M10 8 H34 L18 44 H10 Z" fill="#fff" opacity="0.03"/>
  ${extra}
  ${strip}
</svg>
`;
}

// The tactical station, after the Enterprise-D's aft console: a long curved
// wood rail bowing up in the middle, with brass trim, and one display set into the middle of the rail (the slot at
// x 76 to 192, y 15 to 34, where the office sets the live status line).
// 268 by 96, with the desk's own 164 wide picture at x 52 to 216.
function writeTacticalBank() {
  const arcY = (x) => 14 + 30 * ((x - 134) / 124) ** 2;
  const xs = Array.from({ length: 22 }, (_, i) => 8 + i * ((260 - 8) / 21));
  const top = xs.map((x) => `${x.toFixed(1)},${arcY(x).toFixed(1)}`);
  const bottom = xs.slice().reverse().map((x) => `${x.toFixed(1)},${(arcY(x) + 26).toFixed(1)}`);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 268 96">
  <defs>
    <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#85543a"/><stop offset="1" stop-color="#66402b"/></linearGradient>
  </defs>
  <polygon points="${top.join(" ")} ${bottom.join(" ")}" fill="url(#wood)" stroke="#3a2014" stroke-width="1"/>
  <polyline points="${top.join(" ")}" fill="none" stroke="#d9a21b" stroke-width="2.6" stroke-linejoin="round"/>
  <polyline points="${top.join(" ")}" fill="none" stroke="#fff2b8" stroke-width="0.8" opacity="0.5" transform="translate(0 -0.8)"/>
  <rect x="76" y="15" width="116" height="19" rx="5" fill="#04060f" stroke="#d9a21b" stroke-width="1.6"/>
</svg>
`;
  fs.writeFileSync(path.join(out, "tactical-bank.svg"), svg);
}

// The front stations (helm, ops) are flat consoles with no monitor: a dark slab
// of colored touch panels, with a recess in the middle for the one-line status
// display the office sets in (x 30 to 134, y 14 to 31 of this 164 by 34 picture).
function flatConsoleSvg(p, recess = true) {
  const c = p.pills;
  const middle = recess
    ? `<rect x="29" y="13" width="106" height="19" rx="5" fill="#04060f" stroke="${p.edge}" stroke-width="1.4"/>
  <rect x="31" y="15" width="102" height="15" rx="4" fill="none" stroke="${p.edge}" stroke-opacity="0.3"/>`
    : `<rect x="32" y="14" width="44" height="7" rx="3.5" fill="${c[1]}"/><rect x="32" y="24" width="20" height="7" rx="3.5" fill="${c[2]}"/><rect x="55" y="24" width="21" height="7" rx="3.5" fill="${c[0]}"/><rect x="88" y="14" width="44" height="7" rx="3.5" fill="${c[2]}"/><rect x="88" y="24" width="21" height="7" rx="3.5" fill="${c[3]}"/><rect x="112" y="24" width="20" height="7" rx="3.5" fill="${c[1]}"/>`;
  const slab = [[10, 30], [44, 24], [76, 14], [96, 22], [122, 30]].map(([x, w], i) => `<rect x="${x}" y="2.4" width="${w}" height="2.4" rx="1.2" fill="${c[i % 4]}" opacity="0.85"/>`);
  const left = [`<rect x="5" y="13" width="21" height="8" rx="4" fill="${c[1]}"/>`, `<rect x="5" y="23" width="21" height="8" rx="4" fill="${c[2]}"/>`, `<rect x="5" y="13" width="9" height="18" rx="4.5" fill="${c[0]}" opacity="0.9"/>`];
  const right = [`<rect x="138" y="13" width="21" height="8" rx="4" fill="${c[3]}"/>`, `<rect x="138" y="23" width="21" height="8" rx="4" fill="${c[0]}"/>`, `<rect x="150" y="13" width="9" height="18" rx="4.5" fill="${c[2]}" opacity="0.9"/>`];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 34">
  <path d="M5 0 H159 L164 9 H0 Z" fill="${p.bezel}"/>
  <path d="M5 0 H159 L160 1.6 H4 Z" fill="${p.hi}" opacity="0.6"/>
  ${slab.join("\n  ")}
  <path d="M0 9 H164 L158 34 H6 Z" fill="${p.front}"/>
  <path d="M0 9 H164 V11 H0 Z" fill="#0b0d1a" opacity="0.5"/>
  ${left.join("\n  ")}
  ${right.join("\n  ")}
  ${middle}
  <path d="M6 33.4 H158" stroke="${p.edge}" stroke-width="1.2" opacity="0.5"/>
</svg>
`;
}

function writeStations() {
  writeTacticalBank();
  for (const [role, p] of Object.entries(STATIONS)) {
    fs.writeFileSync(path.join(out, `desk-${role}.svg`), role === "tactical" ? flatConsoleSvg(p, false) : role === "helm" || role === "ops" ? flatConsoleSvg(p) : deskSvg(p));
    fs.writeFileSync(path.join(out, `monitor-${role}.svg`), monitorSvg(role, p));
  }
}

fs.mkdirSync(out, { recursive: true });
writeBackdrop();
writeStations();
writeViewscreen();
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
console.log(`wrote ${made} people, the backdrop and the viewscreen to ${path.relative(process.cwd(), out)}`);
