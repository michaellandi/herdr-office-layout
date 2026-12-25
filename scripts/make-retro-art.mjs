// Builds the Retro terminal theme's people:
//
//   node scripts/make-retro-art.mjs
//
// The stock blobs with 80s hair, each their own: a hi-top fade for Bo (in place
// of his beanie), Doc Brown's wild white hair around Dev's headphones, teased
// volume and a side ponytail with a scrunchie for Ada, a big perm for Cass, a
// mullet for Ede, teased bangs and a neon sweatband for Fen, and a glam-rock
// mane for Gus. Their bows, sprouts, ears and antennas stay on top. Cass and
// Dev wear thick old-school glasses (Cass's replace her round ones). Retro's
// backdrop, desk and CRT monitor come from scripts/make-theme-backdrops.mjs.
//
// The curls and spikes come from a seeded generator, so a rerun gives the same
// pictures. Rerun after changing a stock character.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods", "office");
const out = path.join(root, "themes", "retro");
const CAST = ["ada", "bo", "cass", "dev", "ede", "fen", "gus"];
const POSES = ["sit", "type", "wave", "hand", "doze"];
const NEON_PINK = "#ff4fb0";
const NEON_TEAL = "#21e6c1";

const BODY = /<ellipse cx="40" cy="(\d+)" rx="26" ry="23" fill="[^"]+"\/>/;
const SHADOW = /<ellipse cx="40" cy="90" rx="18" ry="4" fill="#000" opacity="0.18"\/>/;
const HIGHLIGHT = /<ellipse cx="34" cy="\d+" rx="10" ry="7" fill="#fff" opacity="0.2"\/>/;
const BEANIE = /<path d="M18 42 Q40 14 62 42" fill="#3E4C63"\/><rect x="16" y="36" width="48" height="8" rx="3" fill="#3E4C63"\/><circle cx="40" cy="16" r="5" fill="#E8EEF6"\/>/;
const ROUND_GLASSES = /<circle cx="30" cy="57" r="7" fill="none" stroke="#2C3138" stroke-width="2"\/><circle cx="50" cy="57" r="7" fill="none" stroke="#2C3138" stroke-width="2"\/><path d="M37 57 h6" stroke="#2C3138" stroke-width="2"\/>/;

// Thick dark frames over the eyes, with short temples and a glint on each lens.
const GLASSES = [
  `<rect x="24.5" y="50" width="15" height="12" rx="3.2" fill="#ffffff" opacity="0.14"/>`,
  `<rect x="40.5" y="50" width="15" height="12" rx="3.2" fill="#ffffff" opacity="0.14"/>`,
  `<rect x="24.5" y="50" width="15" height="12" rx="3.2" fill="none" stroke="#1d1a17" stroke-width="3"/>`,
  `<rect x="40.5" y="50" width="15" height="12" rx="3.2" fill="none" stroke="#1d1a17" stroke-width="3"/>`,
  `<path d="M39 54.5 h2" stroke="#1d1a17" stroke-width="2.6"/>`,
  `<path d="M24.5 53.5 L20 52.5 M55.5 53.5 L60 52.5" stroke="#1d1a17" stroke-width="2.4" stroke-linecap="round"/>`,
  `<path d="M27.5 53 L30.5 51.5 M43.5 53 L46.5 51.5" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>`,
].join("");

function seeded(start) {
  let seed = start;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const deg = (d) => (d * Math.PI) / 180;
const f = (n) => n.toFixed(1);

// Curls along an arc around the top of the head (270 degrees is straight up),
// a darker layer under them for depth, and stray strands sticking out.
function cloud(r, { radius, from, to, count, size, color, shade, strands = 0, reach = 6 }) {
  const curls = [];
  for (let i = 0; i < count; i += 1) {
    const a = deg(from + (to - from) * (count > 1 ? i / (count - 1) : 0.5) + (r() - 0.5) * 8);
    curls.push([40 + radius * Math.cos(a), 50 + radius * Math.sin(a), size[0] + r() * (size[1] - size[0]), a]);
  }
  const parts = [];
  for (const [x, y, s] of curls) parts.push(`<circle cx="${f(x)}" cy="${f(y + 1.6)}" r="${f(s)}" fill="${shade}"/>`);
  for (const [x, y, s] of curls) parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(s - 0.9)}" fill="${color}"/>`);
  for (let i = 0; i < strands; i += 1) {
    const [x, y, s, a] = curls[Math.floor(r() * curls.length)];
    const sx = x + s * 0.7 * Math.cos(a);
    const sy = y + s * 0.7 * Math.sin(a);
    const len = reach * (0.6 + r() * 0.7);
    const turn = a + (r() - 0.5) * 0.9;
    const ex = sx + len * Math.cos(turn);
    const ey = sy + len * Math.sin(turn);
    const bend = (r() - 0.5) * 12;
    parts.push(`<path d="M${f(sx)} ${f(sy)} Q${f((sx + ex) / 2 + bend * Math.sin(turn))} ${f((sy + ey) / 2 - bend * Math.cos(turn))} ${f(ex)} ${f(ey)}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>`);
  }
  return parts.join("");
}

// Spikes standing out from the head along an arc, over a filled base.
function spikes(r, { radius, from, to, count, length, half, color, shade }) {
  const tips = [];
  for (let i = 0; i < count; i += 1) {
    const a = deg(from + (to - from) * (count > 1 ? i / (count - 1) : 0.5) + (r() - 0.5) * 6);
    const len = length[0] + r() * (length[1] - length[0]);
    const h = deg(half);
    const p = (ang, rad) => `${f(40 + rad * Math.cos(ang))},${f(50 + rad * Math.sin(ang))}`;
    tips.push(`${p(a - h, radius)} ${p(a, radius + len)} ${p(a + h, radius)}`);
  }
  return [
    `<circle cx="40" cy="50" r="${radius + 2}" fill="${shade}"/>`,
    ...tips.map((t) => `<polygon points="${t}" fill="${shade}" stroke="${shade}" stroke-width="2" stroke-linejoin="round"/>`),
    ...tips.map((t) => `<polygon points="${t}" fill="${color}"/>`),
    `<circle cx="40" cy="50" r="${radius}" fill="${color}"/>`,
  ].join("");
}

// Each person's hair, drawn behind the head; and anything worn on the head itself.
const STYLE = {
  // A hi-top fade: a tall flat-topped box of hair, with a little texture.
  bo: () => [
    `<path d="M23.5 40 L22.5 15 Q22.5 7.5 30 7.5 L50 7.5 Q57.5 7.5 57.5 15 L56.5 40 Z" fill="#2b1a10"/>`,
    `<path d="M24.6 40 L23.8 15.5 Q23.8 9 30 9 L50 9 Q56.2 9 56.2 15.5 L55.4 40 Z" fill="#4a2e1a"/>`,
    `<path d="M28 11.6 H52" stroke="#7a5236" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>`,
    `<path d="M30 20 q2 -2 4 0 M44 18 q2 -2 4 0 M36 27 q2 -2 4 0 M48 28 q2 -2 4 0 M28 31 q2 -2 4 0" fill="none" stroke="#2b1a10" stroke-width="1.2" stroke-linecap="round"/>`,
  ].join(""),
  // Doc Brown: wild white tufts at the sides and the back, strands everywhere.
  dev: (r) => [
    cloud(r, { radius: 26, from: 160, to: 228, count: 6, size: [6, 9], color: "#eceef2", shade: "#aeb4bf", strands: 6, reach: 11 }),
    cloud(r, { radius: 26, from: 312, to: 380, count: 6, size: [6, 9], color: "#eceef2", shade: "#aeb4bf", strands: 6, reach: 11 }),
    cloud(r, { radius: 20, from: 240, to: 300, count: 4, size: [6, 8], color: "#eceef2", shade: "#aeb4bf", strands: 3, reach: 9 }),
  ].join(""),
  // Teased volume, and a curly side ponytail with a neon scrunchie (on the left,
  // clear of a raised right hand).
  ada: (r) => [
    `<circle cx="11.5" cy="30" r="6.4" fill="#6e2a12"/><circle cx="6.5" cy="37" r="6.8" fill="#6e2a12"/><circle cx="5" cy="45" r="6.2" fill="#6e2a12"/><circle cx="6.5" cy="52.5" r="5.2" fill="#6e2a12"/><circle cx="9.5" cy="58.5" r="4" fill="#6e2a12"/>`,
    `<circle cx="11.5" cy="29" r="5.6" fill="#a3401e"/><circle cx="6.5" cy="36" r="6" fill="#a3401e"/><circle cx="5" cy="44" r="5.4" fill="#a3401e"/><circle cx="6.5" cy="51.5" r="4.4" fill="#a3401e"/><circle cx="9.5" cy="57.5" r="3.2" fill="#a3401e"/>`,
    cloud(r, { radius: 21, from: 195, to: 345, count: 11, size: [7, 10], color: "#a3401e", shade: "#6e2a12", strands: 3, reach: 6 }),
    `<circle cx="17" cy="29.5" r="4.8" fill="${NEON_TEAL}"/><circle cx="17" cy="29.5" r="2.2" fill="#0f8f78"/><circle cx="14.6" cy="27.6" r="1.1" fill="#ffffff" opacity="0.6"/>`,
  ].join(""),
  // A big perm all round, the cat ears standing out of it.
  cass: (r) => cloud(r, { radius: 22, from: 170, to: 370, count: 16, size: [6, 9], color: "#f1e6c8", shade: "#c2b38a", strands: 5, reach: 6 }),
  // A mullet: short spiky on top, long at the back, hanging past both sides.
  ede: (r) => [
    `<path d="M20 36 C10 44 7 58 8 76 L14.5 74.5 C14.5 61 16.5 49 24 40 Z" fill="#9c5418"/><path d="M60 36 C70 44 73 58 72 76 L65.5 74.5 C65.5 61 63.5 49 56 40 Z" fill="#9c5418"/>`,
    `<path d="M21 37 C12 45 9.5 58 10 74 L14 73 C14 61 16.5 50 24.5 41 Z" fill="#d97a2b"/><path d="M59 37 C68 45 70.5 58 70 74 L66 73 C66 61 63.5 50 55.5 41 Z" fill="#d97a2b"/>`,
    `<path d="M9 75 q-3 3 -1 6 M13 74 q1 4 4 5 M71 75 q3 3 1 6 M67 74 q-1 4 -4 5" fill="none" stroke="#d97a2b" stroke-width="2" stroke-linecap="round"/>`,
    spikes(r, { radius: 19, from: 205, to: 335, count: 7, length: [6, 9], half: 7, color: "#d97a2b", shade: "#9c5418" }),
  ].join(""),
  // Teased bangs puffed up between the ears (the sweatband is in `onHead`).
  fen: (r) => cloud(r, { radius: 20, from: 226, to: 314, count: 8, size: [6, 9], color: "#b08a62", shade: "#7a5c40", strands: 4, reach: 7 }),
  // A glam-rock mane: big teased spikes all round, dyed purple.
  gus: (r) => spikes(r, { radius: 20, from: 160, to: 380, count: 15, length: [11, 17], half: 8, color: "#7a5aa0", shade: "#4a3468" }),
};

// Worn on the head itself (over the body, under the face), moving with it.
const ON_HEAD = {
  fen: `<path d="M16 45.5 Q40 31 64 45.5" fill="none" stroke="${NEON_PINK}" stroke-width="6.5" stroke-linecap="round"/><path d="M17 45 Q40 31.5 63 45" fill="none" stroke="#ffffff" stroke-width="1.3" opacity="0.55"/>`,
};

const GLASSES_ON = new Set(["cass", "dev"]);

function must(svg, pattern, who) {
  if (!pattern.test(svg)) throw new Error(`${who}: a stock piece changed, update ${pattern.source.slice(0, 30)}... in this script`);
}

function dress(svg, cast) {
  const cy = Number((svg.match(BODY) || [])[1]);
  if (!cy) return svg;
  const dy = cy - 58;
  if (cast === "bo") {
    must(svg, BEANIE, cast);
    svg = svg.replace(BEANIE, "");
  }
  if (cast === "cass") {
    must(svg, ROUND_GLASSES, cast);
    svg = svg.replace(ROUND_GLASSES, "");
  }
  // The hair goes right after the floor shadow: behind the head, and behind
  // whatever the character wears on top (bow, sprout, ears, antenna, headphones).
  const r = seeded([...cast].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7));
  must(svg, SHADOW, cast);
  svg = svg.replace(SHADOW, (s) => `${s}\n  <g>${STYLE[cast](r)}</g>`);
  if (ON_HEAD[cast]) {
    must(svg, HIGHLIGHT, cast);
    svg = svg.replace(HIGHLIGHT, (h) => `${h}\n  <g transform="translate(0 ${dy})">${ON_HEAD[cast]}</g>`);
  }
  return GLASSES_ON.has(cast) ? svg.replace("</svg>", `  ${GLASSES}\n</svg>`) : svg;
}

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
console.log(`wrote ${made} people to ${path.relative(process.cwd(), out)}`);
