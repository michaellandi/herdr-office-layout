// Display helpers ported from herdr-office src/text.mjs (MIT).
// The GUI does not draw a cell grid, but notices and directory labels still
// go through sanitize so a weird glyph in a folder name cannot leak through
// as a surprise, and so the notice line stays short.

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

const WIDE_RANGES = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f9ff],
  [0x20000, 0x3fffd],
];

export function stripAnsi(str) {
  return String(str).replace(ANSI, "");
}

function charWidth(cp) {
  if (cp === 0x200d || cp === 0xfe0f || (cp >= 0x0300 && cp <= 0x036f)) return 0;
  for (const [lo, hi] of WIDE_RANGES) if (cp >= lo && cp <= hi) return 2;
  return 1;
}

export function width(str) {
  let total = 0;
  for (const ch of stripAnsi(str)) total += charWidth(ch.codePointAt(0));
  return total;
}

export function sanitize(str) {
  let out = "";
  for (const ch of stripAnsi(String(str))) {
    const cp = ch.codePointAt(0);
    if (cp < 0x20 || cp === 0x7f) {
      out += " ";
      continue;
    }
    if (cp === 0xfe0f || cp === 0x200d) continue;
    if (cp >= 0x2190 && cp <= 0x2bff) continue;
    if (cp >= 0x1f000) continue;
    out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

export function truncate(str, max) {
  if (max <= 0) return "";
  if (width(str) <= max) return str;
  let out = "";
  let used = 0;
  for (const ch of str) {
    const w = charWidth(ch.codePointAt(0));
    if (used + w > max - 1) break;
    out += ch;
    used += w;
  }
  return `${out}…`;
}

export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return "";
  const secs = Math.max(0, Math.floor(ms / 1000));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m${String(secs % 60).padStart(2, "0")}s`;
  const hours = Math.floor(mins / 60);
  return `${hours}h${String(mins % 60).padStart(2, "0")}m`;
}

// Last path segment only. A working directory is an absolute path under
// somebody's home, and this window gets looked at. Never return the rest.
export function dirBase(cwd) {
  const parts = String(cwd || "").split(/[/\\]/).filter(Boolean);
  return truncate(sanitize(parts.pop() || ""), 32);
}

export function safeId(value) {
  return String(value || "x").replace(/[^A-Za-z0-9_-]/g, "_");
}

export function fnv(id) {
  let h = 2166136261;
  const s = String(id || "");
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

// Geist Mono (the copy Herdr ships) has a ligature that draws " --" as one
// glyph in the dashes' cell, so the space before the dashes disappears and
// `npm test -- --run` reads `npm test----run` (#62). A no-break space is not
// part of that ligature, so spaces that touch a hyphen are drawn as no-break
// spaces. Only what is drawn changes; the command itself is kept as it is.
// In Herdr 0.1.21 the "--" ligature still swallows the space before it, a
// no-break one too, so a zero-width non-joiner also goes between two hyphens:
// that breaks the ligature, and the space shows.
export const ZWNJ = "\u200c";
export function keepDashSpaces(str) {
  return String(str ?? "").replace(/ (?=-)|(?<=-) /g, "\u00a0").replace(/-(?=-)/g, `-${ZWNJ}`);
}

// What a folded message shows: its parsed lines (draw.js parseLines: text,
// item and gap entries) cut to `maxLines` lines and `maxChars` characters,
// whichever comes first. A text cut mid-way ends at a word, with an ellipsis.
// Herdr lays out each character a bubble shows within its render budget, so
// a thread of long one-line reports needs the character cap as much as the
// line cap. { shown, lines, chars, cut }: `lines` and `chars` are the whole
// message's, `cut` whether anything was left out.
export const CHARS_SHOWN = 700;
export function foldLines(lines, maxLines, maxChars = CHARS_SHOWN) {
  const all = Array.isArray(lines) ? lines : [];
  const lineCount = all.reduce((n, l) => n + (l.kind === "text" ? l.body.split("\n").length : 1), 0);
  const chars = all.reduce((n, l) => n + (l.body ? l.body.length : 0), 0);
  if (lineCount <= maxLines && chars <= maxChars) return { shown: all, lines: lineCount, chars, cut: false };
  const shown = [];
  let left = maxLines;
  let room = maxChars;
  for (const l of all) {
    if (left <= 0 || room <= 0) break;
    if (l.kind === "gap") {
      shown.push(l);
      continue;
    }
    let body = l.body;
    if (l.kind === "text") {
      const parts = body.split("\n");
      if (parts.length > left) body = parts.slice(0, left).join("\n");
      left -= Math.min(parts.length, left);
    } else left -= 1;
    if (body.length > room) {
      const cut = body.slice(0, room);
      const at = cut.lastIndexOf(" ");
      body = `${(at > room / 2 ? cut.slice(0, at) : cut).trimEnd()}…`;
    }
    room -= body.length;
    shown.push(body === l.body ? l : { ...l, body });
  }
  return { shown, lines: lineCount, chars, cut: true };
}
