// An HTML artifact (kind "page") drawn by the text view. Mods have no web view
// and no script ever runs here: before the page is drawn it is cleaned of
// everything that is not plain text and markup (scripts, styles, frames,
// objects, event attributes, javascript: and data: addresses, images, which
// are shown as their alt text), and a big page is drawn in pieces so the
// render stays inside its budget. Pure.

// Elements removed with everything in them.
const DROP = ["script", "style", "noscript", "iframe", "frame", "frameset", "object", "applet", "template", "svg", "math", "canvas", "video", "audio", "head", "title", "picture", "select", "textarea", "button", "datalist"];
// Elements removed on their own (they hold no text).
const VOID_DROP = ["link", "meta", "base", "source", "track", "input", "param", "col", "colgroup", "embed"];
const VOID = new Set(["br", "hr", "img", "wbr", ...VOID_DROP, "area"]);


// Is this address one the office opens from a page? (http, https and mailto only.)
// Character references are read first (&#58; &#x3a; &colon; are a colon), so
// an encoded "javascript:" is seen as one.
const decodeRefs = (v) => v
  .replace(/&#x([0-9a-f]+);?/gi, (_m, h) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
  .replace(/&#(\d+);?/g, (_m, d) => String.fromCodePoint(Math.min(Number(d), 0x10ffff)))
  .replace(/&colon;/gi, ":").replace(/&tab;/gi, "\t").replace(/&newline;/gi, "\n");
export function safeHref(value) {
  const v = decodeRefs(String(value ?? "")).replace(/[\u0000-\u0020\u007f]/g, "").trim();
  if (!v) return false;
  if (v.startsWith("#")) return true;
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(v);
  if (!m) return true; // a relative address: nothing to fetch, nothing to run
  return ["http", "https", "mailto"].includes(m[1].toLowerCase());
}

const attrRe = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>`]+)))?/g;

// One tag's attributes kept only when they are harmless: no on* handlers, no
// style, no src, and an href only to an address safeHref allows.
function cleanAttrs(raw) {
  const kept = [];
  let m;
  attrRe.lastIndex = 0;
  while ((m = attrRe.exec(raw)) !== null) {
    const name = m[1].toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    if (name.startsWith("on") || name === "style" || name === "src" || name === "srcset" || name === "srcdoc" || name === "formaction" || name === "action" || name === "background" || name === "xlink:href") continue;
    if (name === "href" && !safeHref(value)) continue;
    if (name === "id" || name === "class" || name === "href" || name === "colspan" || name === "rowspan" || name === "alt" || name === "title" || name === "start") kept.push(`${name}="${value.replace(/"/g, "&quot;")}"`);
  }
  return kept.length ? ` ${kept.join(" ")}` : "";
}

// The page's own title, from its <title>, or "".
export function htmlTitle(html) {
  const m = /<\s*title\b[^>]*>([\s\S]*?)<\s*\/\s*title\s*>/i.exec(String(html ?? ""));
  return m ? m[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim().slice(0, 120) : "";
}

// Built once: one pass each over the page, not one per element name (a big
// page in the app's script engine ran past its render budget otherwise).
const DROP_ALL = new RegExp(`<\\s*(${DROP.join("|")})\\b[^>]*>[\\s\\S]*?<\\s*/\\s*\\1\\s*>`, "gi");
const DROP_REST = /<\s*(?:script|style|iframe|object|noscript|head|svg)\b[\s\S]*$/i;
const DROP_TAGS = new RegExp(`<\\s*/?\\s*(?:${[...DROP, ...VOID_DROP].join("|")})\\b[^>]*>`, "gi");
const JUNK = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>/g;
const BODY = /<\s*body\b[^>]*>/i;
const BODY_END = /<\s*\/\s*body\s*>/i;

// The page cleaned: only the body, with the elements above gone, comments gone,
// images as [alt text], links that may not be followed as their text, and
// every remaining tag with safe attributes only.
export function sanitizeHtml(html) {
  let s = String(html ?? "");
  const open = BODY.exec(s);
  if (open) {
    s = s.slice(open.index + open[0].length);
    const close = BODY_END.exec(s);
    if (close) s = s.slice(0, close.index);
  }
  // Until nothing more changes: removing one thing can join the pieces of another (<scr<script>ipt>).
  for (let i = 0; i < 6; i += 1) {
    const before = s;
    // An element opened and never closed: from its start to the end of the page is gone with it.
    // (embed has no closing tag: only its own tag goes.)
    s = s.replace(JUNK, "").replace(DROP_ALL, "").replace(DROP_REST, "").replace(DROP_TAGS, "");
    if (s === before) break;
  }
  // Images as their alt text.
  s = s.replace(/<\s*img\b([^>]*)>/gi, (_all, attrs) => {
    const a = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const alt = a ? (a[1] ?? a[2] ?? a[3] ?? "").trim() : "";
    return alt ? `<em>[${alt.replace(/[<>]/g, "")}]</em>` : "";
  });
  // A link with nowhere safe to go is its text: the text view would still draw it as a link.
  s = s.replace(/<\s*a\b([^>]*)>([\s\S]*?)<\s*\/\s*a\s*>/gi, (all, attrs, inner) => {
    const h = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    return h && safeHref(h[1] ?? h[2] ?? h[3] ?? "") ? all : inner;
  });
  // Every tag left, with safe attributes only; a stray < or > that is not a tag stays text.
  s = s.replace(/<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g, (_all, close, name, attrs) => (close ? `</${name.toLowerCase()}>` : `<${name.toLowerCase()}${cleanAttrs(attrs.replace(/\/\s*$/, ""))}>`));
  return s.trim();
}

// A big page is drawn a part at a time: the file is cut into windows of about
// RAW_PIECE characters, and only the shown one is cleaned and drawn (cut to
// PAGE_PIECE, and to MAX_SEGMENTS pieces with its tables), so a 400 KiB page
// costs what one part costs. A window never starts inside a script, style or
// head, so their text never shows. { html, part, parts, cut }: `parts` is how
// many windows the file has, `cut` that the shown one was cut short.
export const RAW_PIECE = 12 * 1024;
export const MAX_SEGMENTS = 80;
const HIDDEN = ["script", "style", "head", "noscript", "svg", "iframe", "object", "template"];
// The window boundary at or after `at` that is not inside one of the HIDDEN elements.
// `low` is the page in lower case, made once by the caller.
function safeStart(s, low, at) {
  let b = at;
  for (let guard = 0; guard < 8; guard += 1) {
    if (b <= 0) return 0;
    if (b >= s.length) return s.length;
    let moved = false;
    for (const name of HIDDEN) {
      const open = low.lastIndexOf(`<${name}`, b - 1);
      if (open < 0 || open < low.lastIndexOf(`</${name}`, b - 1)) continue;
      const close = low.indexOf(`</${name}`, b);
      const end = close < 0 ? s.length : (s.indexOf(">", close) + 1 || s.length);
      if (end > b) {
        b = end;
        moved = true;
      }
    }
    // Not inside a tag either: on past the tag it is in.
    const lt = s.lastIndexOf("<", b - 1);
    const gt = s.lastIndexOf(">", b - 1);
    if (lt > gt) {
      const nx = s.indexOf(">", b);
      b = nx < 0 ? s.length : nx + 1;
      moved = true;
    }
    if (!moved) return b;
  }
  return b;
}
export function partCount(raw) {
  return Math.max(1, Math.ceil(String(raw ?? "").length / RAW_PIECE));
}
export function pagePart(raw, part = 1) {
  const s = String(raw ?? "");
  const parts = partCount(s);
  const k = Math.min(Math.max(1, part), parts);
  const low = s.toLowerCase();
  const start = safeStart(s, low, (k - 1) * RAW_PIECE);
  const end = k === parts ? s.length : Math.max(start, safeStart(s, low, k * RAW_PIECE));
  const capped = capHtml(sanitizeHtml(s.slice(start, end)), PAGE_PIECE);
  return { html: capped.html, part: k, parts, cut: capped.more > 0 };
}

// A cleaned page as pieces to draw: html, and tables apart ({ t: "table",
// head, rows }, cells as plain text), so they take the theme's colours as the
// markdown tables do (the text view's own tables keep dark cells in Light).
const cellText = (h) => h.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/\s+/g, " ").trim();
export function htmlSegments(html, maxRows = 200, maxSegments = MAX_SEGMENTS) {
  const s = String(html ?? "");
  const out = [];
  const re = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let at = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    if (m.index > at && s.slice(at, m.index).trim()) out.push({ t: "html", html: s.slice(at, m.index) });
    // Split, not matched with look-aheads: those crawl in the app's script engine.
    const rows = [];
    for (const r of m[1].split(/<tr\b[^>]*>/i).slice(1)) {
      const body = r.split(/<\/tr\s*>/i)[0];
      const cells = [];
      for (const piece of body.split(/<(?=t[hd]\b)/i).slice(1)) {
        const gt = piece.indexOf(">");
        if (gt < 0) continue;
        cells.push({ head: piece[1].toLowerCase() === "h", text: cellText(piece.slice(gt + 1).split(/<\/t[hd]\s*>/i)[0]) });
      }
      if (cells.length) rows.push(cells);
    }
    if (rows.length) {
      const width = Math.max(...rows.map((r) => r.length));
      const pad = (r) => [...r.map((c) => c.text), ...Array(width - r.length).fill("")];
      const hasHead = rows[0].every((c) => c.head);
      // head is null when the first row is not all header cells.
      out.push({ t: "table", head: hasHead ? pad(rows[0]) : null, rows: (hasHead ? rows.slice(1) : rows).slice(0, maxRows).map(pad) });
    }
    at = m.index + m[0].length;
  }
  if (s.slice(at).trim()) out.push({ t: "html", html: s.slice(at) });
  // Past the cap the rest of the part is dropped: the browser has it.
  return out.length > maxSegments ? Object.assign(out.slice(0, maxSegments), { dropped: out.length - maxSegments }) : out;
}

// The first `limit` characters of a cleaned page, cut at a tag boundary and
// with what is still open closed, so a big page can be drawn in pieces.
// { html, more } (`more`: what was left out, in characters).
export function capHtml(html, limit) {
  const s = String(html ?? "");
  if (s.length <= limit) return { html: s, more: 0 };
  // The last place at or before the limit that is not inside a tag: inside
  // one, back to just before it (or, for a tag that starts the page, on to its
  // end, so a piece is never empty); in a text run, at the limit.
  let cut = limit - 1;
  const gt = s.lastIndexOf(">", limit - 1);
  const lt = s.lastIndexOf("<", limit - 1);
  if (lt > gt) cut = lt > 0 ? lt - 1 : Math.max(s.indexOf(">", limit), limit - 1);
  const head = s.slice(0, cut + 1);
  const stack = [];
  const re = /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9-]*)[^>]*>/g;
  let m;
  while ((m = re.exec(head)) !== null) {
    const name = m[2].toLowerCase();
    if (VOID.has(name)) continue;
    if (m[1]) {
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
    } else stack.push(name);
  }
  return { html: head + stack.reverse().map((n) => `</${n}>`).join(""), more: s.length - head.length };
}

// How much of a page file is read (the rest is the browser's), and the drawn
// size: a piece of a page is this many characters, and each "Show more" adds one.
export const PAGE_READ = 2 * 1024 * 1024;
export const PAGE_PIECE = 24 * 1024;
