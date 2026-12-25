// Builds the Holiday theme's art:
//
//   node scripts/make-holiday-art.mjs
//
// - the people: the stock blobs in a striped scarf, each with something festive
//   of their own: Santa hats (Bo, Dev), antlers and a red nose (Cass), holly
//   (Ede), candy-cane ears (Fen), a star on the antenna (Gus), a red bow (Ada)
// - backdrop.svg: a snowy night over pine-covered hills, a moon and a village
// - desk.svg: a wooden desk with a garland and string lights
// - coffee.svg: a hot cocoa urn with a mug and a candy cane
// - shelf.svg: a decorated tree with presents under it
//
// The stars, snow, hills and trees come from a seeded generator, so a rerun
// gives the same pictures. Rerun after changing a stock character.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "mods", "office");
const out = path.join(root, "themes", "holiday");
const CAST = ["ada", "bo", "cass", "dev", "ede", "fen", "gus"];
const POSES = ["sit", "type", "wave", "hand", "doze"];
const RED = "#d42a3a";
const DEEP_RED = "#a81e2c";
const GREEN = "#1f6b35";
const LEAF = "#2e8a45";
const GOLD = "#f1c24d";
const CREAM = "#fbf3e4";
const SNOW = "#eef4fb";

const BODY = /<ellipse cx="40" cy="(\d+)" rx="26" ry="23" fill="[^"]+"\/>/;
const HIGHLIGHT = /<ellipse cx="34" cy="\d+" rx="10" ry="7" fill="#fff" opacity="0.2"\/>/;
// The stock head pieces this script changes, so a changed stock character fails
// loudly instead of coming out half-dressed.
const BEANIE = /<path d="M18 42 Q40 14 62 42" fill="#3E4C63"\/><rect x="16" y="36" width="48" height="8" rx="3" fill="#3E4C63"\/><circle cx="40" cy="16" r="5" fill="#E8EEF6"\/>/;
const BOW = /<path d="M40 34 L26 24 L28 40 Z" fill="#E25B84"\/><path d="M40 34 L54 24 L52 40 Z" fill="#E25B84"\/><circle cx="40" cy="34" r="4" fill="#C43B68"\/>/;
const CAT_EARS = /<path d="M24 42 L14 18 L34 38 Z" fill="#F0A9C8"\/>/;
const LEAVES = /<ellipse cx="32" cy="24" rx="9" ry="5" fill="#6EAF62"\/><ellipse cx="48" cy="22" rx="9" ry="5" fill="#8FCB78"\/>/;
const BUNNY_EARS = /<ellipse cx="16" cy="34" rx="9" ry="16" fill="#C5D48A"\/><ellipse cx="64" cy="34" rx="9" ry="16" fill="#C5D48A"\/>/;
const ANTENNA_BALL = /<circle cx="40" cy="12" r="6" fill="#F07A3A"\/>/;

function must(svg, pattern, who) {
  if (!pattern.test(svg)) throw new Error(`${who}: a stock piece changed, update ${pattern.source.slice(0, 30)}... in this script`);
}

// A Santa hat on top of the head: the red cap flopping to the left (clear of a
// raised right hand), a white pom-pom at its tip and a white brim.
const SANTA_HAT = [
  `<path d="M23 35 C24 21 35 12 47 13 C55 14 59 23 57 35 Z" fill="${RED}"/>`,
  `<path d="M38 14.5 C29 13 20 17 16 27 L21.5 28.5 C24.5 22 30 19.5 39 20.5 Z" fill="${DEEP_RED}"/>`,
  `<rect x="20" y="31.5" width="40" height="9" rx="4.5" fill="${CREAM}"/>`,
  `<circle cx="17.5" cy="28" r="4.6" fill="${CREAM}"/>`,
].join("");

// Five points around (cx, cy).
function star(cx, cy, outer, inner) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
}

function dress(svg, cast) {
  const cy = Number((svg.match(BODY) || [])[1]);
  if (!cy) return svg;
  // The body (and the top of the head) sits lower in the doze pose; the face
  // does not move.
  const dy = cy - 58;
  const onHead = [];
  const onFace = [];
  if (cast === "bo") {
    must(svg, BEANIE, cast);
    svg = svg.replace(BEANIE, "");
    onHead.push(SANTA_HAT);
  }
  if (cast === "dev") onHead.push(SANTA_HAT);
  if (cast === "ada") {
    must(svg, BOW, cast);
    svg = svg.replace(BOW, `<path d="M40 34 L26 24 L28 40 Z" fill="${RED}"/><path d="M40 34 L54 24 L52 40 Z" fill="${RED}"/><circle cx="40" cy="34" r="4" fill="${GOLD}"/>`);
  }
  if (cast === "cass") {
    // Reindeer antlers behind the cat ears, and Rudolph's nose.
    must(svg, CAT_EARS, cast);
    const antlers = `<path d="M30 36 L26 14 M27 22 L19 16 M26 15 L22 8 M28 28 L34 20 M50 36 L54 14 M53 22 L61 16 M54 15 L58 8 M52 28 L46 20" fill="none" stroke="#8a5a36" stroke-width="3" stroke-linecap="round"/>`;
    svg = svg.replace(CAT_EARS, (ears) => antlers + ears);
    onFace.push(`<circle cx="40" cy="61.5" r="2.7" fill="#e0262f"/><circle cx="39.1" cy="60.5" r="0.9" fill="#fff" opacity="0.7"/>`);
  }
  if (cast === "ede") {
    // The sprout turns to holly, with berries.
    must(svg, LEAVES, cast);
    svg = svg.replace(LEAVES, `<ellipse cx="32" cy="24" rx="9" ry="5" fill="${GREEN}"/><ellipse cx="48" cy="22" rx="9" ry="5" fill="${LEAF}"/><circle cx="37.5" cy="21.5" r="2.6" fill="${RED}"/><circle cx="42.5" cy="20.5" r="2.6" fill="#e0384a"/><circle cx="40" cy="25" r="2.4" fill="${DEEP_RED}"/>`);
  }
  if (cast === "fen") {
    // Candy-cane ears: red, with white stripes kept inside each ear.
    must(svg, BUNNY_EARS, cast);
    svg = svg.replace(BUNNY_EARS, [
      `<defs><clipPath id="ear-l"><ellipse cx="16" cy="34" rx="9" ry="16"/></clipPath><clipPath id="ear-r"><ellipse cx="64" cy="34" rx="9" ry="16"/></clipPath></defs>`,
      `<ellipse cx="16" cy="34" rx="9" ry="16" fill="${RED}"/><ellipse cx="64" cy="34" rx="9" ry="16" fill="${RED}"/>`,
      `<g clip-path="url(#ear-l)" stroke="${CREAM}" stroke-width="3.6"><path d="M4 30 L28 18 M4 40 L28 28 M4 50 L28 38 M4 60 L28 48"/></g>`,
      `<g clip-path="url(#ear-r)" stroke="${CREAM}" stroke-width="3.6"><path d="M52 18 L76 30 M52 28 L76 40 M52 38 L76 50 M52 48 L76 60"/></g>`,
    ].join(""));
  }
  if (cast === "gus") {
    // A star on top of the antenna.
    must(svg, ANTENNA_BALL, cast);
    svg = svg.replace(ANTENNA_BALL, `<polygon points="${star(40, 11, 8, 3.4)}" fill="${GOLD}" stroke="#d99a1e" stroke-width="0.8" stroke-linejoin="round"/><circle cx="38.6" cy="9.4" r="1.1" fill="#fff" opacity="0.8"/>`);
  }
  // Hats sit on the head, over the body but under the arms and the face.
  if (onHead.length) {
    must(svg, HIGHLIGHT, cast);
    svg = svg.replace(HIGHLIGHT, (h) => `${h}\n  <g transform="translate(0 ${dy})">${onHead.join("")}</g>`);
  }
  // Everyone wears a red scarf with white stripes, its end hanging at the right.
  const scarf = [
    `<path d="M19 78 Q40 92 61 78" fill="none" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`,
    `<path d="M19 78 Q40 92 61 78" fill="none" stroke="${CREAM}" stroke-width="6" stroke-dasharray="2.2 5.6"/>`,
    `<rect x="47" y="82" width="7" height="12" rx="2" fill="${RED}"/><rect x="47" y="86" width="7" height="2" fill="${CREAM}"/>`,
    `<path d="M48.2 93.5 v2.2 M50.5 93.5 v2.2 M52.8 93.5 v2.2" stroke="${RED}" stroke-width="1.2" stroke-linecap="round"/>`,
  ].join("\n  ");
  return svg.replace("</svg>", `  <g transform="translate(0 ${dy})">\n  ${scarf}\n  </g>\n  ${onFace.join("")}\n</svg>`);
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

// A rolling ridge across the picture: its outline as a path, and its height at x.
function ridge(seed, base, amp, step, W, H) {
  const r = seeded(seed);
  const pts = [];
  // Past both edges by two steps, so the curve (through the midpoints) reaches them.
  for (let x = -2 * step; x <= W + 2 * step; x += step) pts.push([x, base - amp * r()]);
  const mids = [];
  for (let i = 1; i < pts.length; i += 1) mids.push([(pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2]);
  let d = `M${pts[0][0]} ${H} L${mids[0][0]} ${mids[0][1].toFixed(0)}`;
  for (let i = 1; i < mids.length; i += 1) d += ` Q${pts[i][0]} ${pts[i][1].toFixed(0)} ${mids[i][0]} ${mids[i][1].toFixed(0)}`;
  d += ` L${pts[pts.length - 1][0]} ${H} Z`;
  const at = (x) => {
    for (let i = 1; i < mids.length; i += 1) {
      if (x <= mids[i][0]) {
        const t = (x - mids[i - 1][0]) / (mids[i][0] - mids[i - 1][0]);
        const [x0, y0] = mids[i - 1];
        const [cx, cy] = pts[i];
        const [x1, y1] = mids[i];
        void x0; void x1; void cx;
        return (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
      }
    }
    return base;
  };
  return { d, at };
}

// A pine standing on (x, y): three tiers, each with snow on its tip.
function pine(x, y, s, fill) {
  const h = 60 * s;
  const w = 36 * s;
  const parts = [`<rect x="${(x - 2.2 * s).toFixed(1)}" y="${(y - 8 * s).toFixed(1)}" width="${(4.4 * s).toFixed(1)}" height="${(10 * s).toFixed(1)}" fill="#3a2416"/>`];
  for (const [up, wf] of [[0, 1], [0.3, 0.78], [0.56, 0.55]]) {
    const by = y - 6 * s - up * h;
    const th = 0.46 * h;
    const hw = (w * wf) / 2;
    parts.push(`<polygon points="${(x - hw).toFixed(1)},${by.toFixed(1)} ${(x + hw).toFixed(1)},${by.toFixed(1)} ${x.toFixed(1)},${(by - th).toFixed(1)}" fill="${fill}"/>`);
    parts.push(`<polygon points="${(x - hw * 0.34).toFixed(1)},${(by - th * 0.66).toFixed(1)} ${(x + hw * 0.34).toFixed(1)},${(by - th * 0.66).toFixed(1)} ${x.toFixed(1)},${(by - th).toFixed(1)}" fill="${SNOW}"/>`);
  }
  return parts.join("");
}

// A little house with a snowy roof and lit windows.
function house(x, y, s) {
  const w = 54 * s;
  const h = 34 * s;
  return [
    `<rect x="${(x - w / 2).toFixed(1)}" y="${(y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${(h + 6).toFixed(1)}" fill="#3a2a3a"/>`,
    `<polygon points="${(x - w / 2 - 6 * s).toFixed(1)},${(y - h).toFixed(1)} ${(x + w / 2 + 6 * s).toFixed(1)},${(y - h).toFixed(1)} ${x.toFixed(1)},${(y - h - 26 * s).toFixed(1)}" fill="${SNOW}"/>`,
    `<rect x="${(x - w / 2 + 8 * s).toFixed(1)}" y="${(y - h + 9 * s).toFixed(1)}" width="${(11 * s).toFixed(1)}" height="${(10 * s).toFixed(1)}" fill="#ffd27a"/>`,
    `<rect x="${(x + w / 2 - 19 * s).toFixed(1)}" y="${(y - h + 9 * s).toFixed(1)}" width="${(11 * s).toFixed(1)}" height="${(10 * s).toFixed(1)}" fill="#ffd27a"/>`,
    `<rect x="${(x - 5 * s).toFixed(1)}" y="${(y - 14 * s).toFixed(1)}" width="${(10 * s).toFixed(1)}" height="${(14 * s).toFixed(1)}" fill="#6a3a24"/>`,
  ].join("");
}

// A snowy night: stars and a moon over blue hills, a village and pines on the
// snow, big pines at the edges, and snow falling over everything.
function backdrop() {
  const W = 1600;
  const H = 900;
  const rnd = seeded(1225);
  const stars = Array.from({ length: 140 }, () => `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * H * 0.55).toFixed(0)}" r="${(0.6 + rnd() * 1.4).toFixed(1)}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}"/>`);
  const far = ridge(11, 560, 90, 240, W, H);
  const mid = ridge(23, 650, 50, 200, W, H);
  const near = ridge(37, 770, 40, 280, W, H);
  const r = seeded(4);
  const farTrees = [];
  for (let x = 10; x < W; x += 28 + r() * 40) farTrees.push(pine(x, far.at(x) + 6, 0.45 + r() * 0.35, "#173a3a"));
  const houses = [260, 520, 1060, 1330].map((x, i) => house(x, mid.at(x) + 8, 0.8 + (i % 2) * 0.2));
  const midTrees = [];
  for (let x = 30; x < W; x += 70 + r() * 90) if (![260, 520, 1060, 1330].some((hx) => Math.abs(hx - x) < 60)) midTrees.push(pine(x, mid.at(x) + 10, 0.9 + r() * 0.45, "#13402b"));
  const bigTrees = [60, 190, 1430, 1560].map((x, i) => pine(x, near.at(x) + 14, 2.2 + (i % 2) * 0.5, "#0f3a26"));
  const snow = Array.from({ length: 260 }, () => `<circle cx="${(rnd() * W).toFixed(0)}" cy="${(rnd() * H).toFixed(0)}" r="${(1 + rnd() * 2.4).toFixed(1)}" opacity="${(0.3 + rnd() * 0.6).toFixed(2)}"/>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#071022"/><stop offset="0.6" stop-color="#10264a"/><stop offset="1" stop-color="#1c3f63"/></linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#fff4d6" stop-opacity="0.45"/><stop offset="1" stop-color="#fff4d6" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <g fill="#ffffff">${stars.join("")}</g>
  <circle cx="1280" cy="160" r="170" fill="url(#halo)"/>
  <circle cx="1280" cy="160" r="62" fill="#fff4d6"/>
  <path d="${far.d}" fill="#243f66"/>
  <g>${farTrees.join("")}</g>
  <path d="${mid.d}" fill="#7f97b6"/>
  <g>${houses.join("")}</g>
  <g>${midTrees.join("")}</g>
  <path d="${near.d}" fill="#9cb1cc"/>
  <g>${bigTrees.join("")}</g>
  <g fill="#ffffff">${snow.join("")}</g>
</svg>
`;
}

// A wooden desk with a garland along its front, string lights hanging from it
// and a red bow in the middle.
function desk() {
  const peaks = Array.from({ length: 7 }, (_, i) => 6 + (i * 152) / 6);
  let garland = `M${peaks[0]} 10`;
  const lights = [];
  const BULBS = [RED, GOLD, "#3fb6ff", "#59d36a"];
  for (let i = 1; i < peaks.length; i += 1) {
    const mid = (peaks[i - 1] + peaks[i]) / 2;
    garland += ` Q${mid.toFixed(1)} 18 ${peaks[i].toFixed(1)} 10`;
    const c = BULBS[(i - 1) % BULBS.length];
    lights.push(`<circle cx="${mid.toFixed(1)}" cy="16.6" r="4.2" fill="${c}" opacity="0.3"/><circle cx="${mid.toFixed(1)}" cy="16.6" r="2.3" fill="${c}"/>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 164 34">
  <rect x="0" y="0" width="164" height="9" rx="2" fill="#8a5a34"/>
  <rect x="0" y="0" width="164" height="2.5" rx="1.2" fill="#a8743f"/>
  <rect x="6" y="9" width="152" height="25" fill="#5e3a20"/>
  <rect x="14" y="21" width="56" height="10" rx="1.5" fill="none" stroke="#4a2c16" stroke-width="1.4"/>
  <rect x="94" y="21" width="56" height="10" rx="1.5" fill="none" stroke="#4a2c16" stroke-width="1.4"/>
  <circle cx="42" cy="26" r="1.6" fill="${GOLD}"/><circle cx="122" cy="26" r="1.6" fill="${GOLD}"/>
  <path d="${garland}" fill="none" stroke="${GREEN}" stroke-width="4.5" stroke-linecap="round"/>
  <path d="${garland}" fill="none" stroke="${LEAF}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3 3"/>
  ${lights.join("\n  ")}
  <path d="M82 11 L74 6 L75 15 Z M82 11 L90 6 L89 15 Z" fill="${RED}"/><circle cx="82" cy="11" r="2.4" fill="${DEEP_RED}"/>
</svg>
`;
}

// A hot cocoa urn on the lounge table, a mug of cocoa with marshmallows, and a
// candy cane hooked on the urn.
function coffee() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58 70">
  <rect x="12" y="12" width="28" height="40" rx="6" fill="${RED}"/>
  <rect x="12" y="12" width="9" height="40" rx="4" fill="#ffffff" opacity="0.12"/>
  <rect x="14" y="8" width="24" height="6" rx="3" fill="${GOLD}"/>
  <circle cx="26" cy="6.5" r="2.6" fill="${GOLD}"/>
  <rect x="15" y="26" width="22" height="11" rx="2" fill="${CREAM}"/>
  <rect x="21" y="28.5" width="9" height="6" rx="1.5" fill="#6b3f24"/>
  <path d="M30 29.5 h1.6 a2 2 0 0 1 0 4 h-1.6" fill="none" stroke="#6b3f24" stroke-width="1.2"/>
  <rect x="23" y="47" width="6" height="6" rx="1" fill="${GOLD}"/>
  <rect x="25" y="52" width="2" height="3" fill="${GOLD}"/>
  <rect x="10" y="52" width="32" height="4" rx="1.5" fill="#4a2c16"/>
  <path d="M44 54 V26 Q44 20 49 20 Q54 20 54 25" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>
  <path d="M44 54 V26 Q44 20 49 20 Q54 20 54 25" fill="none" stroke="${RED}" stroke-width="3" stroke-dasharray="2.5 3"/>
  <rect x="20" y="56" width="18" height="10" rx="2" fill="${RED}"/>
  <rect x="22" y="57" width="14" height="3" fill="#6b3f24"/>
  <rect x="23.5" y="54.6" width="3.4" height="3.4" rx="1" fill="#ffffff"/><rect x="29" y="54" width="3.4" height="3.4" rx="1" fill="#ffffff"/>
  <path d="M38 58 h4 a4 4 0 0 1 0 8 h-4" fill="none" stroke="${RED}" stroke-width="2"/>
</svg>
`;
}

// A decorated tree, a star on top and presents under it, in the bookshelf's place.
function shelf() {
  const baubles = [[22, 30, RED], [35, 27, GOLD], [17, 47, "#3fb6ff"], [30, 45, RED], [41, 50, GOLD], [13, 70, GOLD], [25, 66, "#ffffff"], [37, 70, RED], [47, 67, "#3fb6ff"]];
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 58 96">
  <rect x="25" y="78" width="8" height="10" fill="#5a3620"/>
  <polygon points="29,40 6,80 52,80" fill="${GREEN}"/>
  <polygon points="29,22 11,57 47,57" fill="#237a3c"/>
  <polygon points="29,9 15,35 43,35" fill="${LEAF}"/>
  <path d="M15 34 Q29 40 43 32 M12 56 Q29 63 46 54 M8 78 Q29 86 50 76" fill="none" stroke="${GOLD}" stroke-width="1.6" stroke-dasharray="1.5 2.5" stroke-linecap="round"/>
  ${baubles.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="2.7" fill="${c}"/><circle cx="${x - 0.8}" cy="${y - 0.9}" r="0.8" fill="#ffffff" opacity="0.7"/>`).join("")}
  <polygon points="${star(29, 9, 7, 3)}" fill="${GOLD}" stroke="#d99a1e" stroke-width="0.8" stroke-linejoin="round"/>
  <rect x="5" y="80" width="17" height="12" rx="1.5" fill="${RED}"/>
  <rect x="12" y="80" width="3" height="12" fill="${GOLD}"/><rect x="5" y="84.5" width="17" height="3" fill="${GOLD}"/>
  <rect x="36" y="83" width="16" height="9" rx="1.5" fill="${LEAF}"/>
  <rect x="42.5" y="83" width="3" height="9" fill="${RED}"/><rect x="36" y="86" width="16" height="3" fill="${RED}"/>
  <path d="M13.5 80 Q9 76 11 75 Q14 75 13.5 80 Q18 76 16 75 Q13 75 13.5 80" fill="none" stroke="${GOLD}" stroke-width="1.3"/>
</svg>
`;
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "backdrop.svg"), backdrop());
fs.writeFileSync(path.join(out, "desk.svg"), desk());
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
