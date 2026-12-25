// Labels on an agent: free words for grouping, several per agent, unlike its
// one tab. Saved on the agent's terminal as `office.labels`, comma-separated,
// so they last, and the agent itself can read them (hc get $HC_TERMINAL_ID).
// Pure: the caller passes the terminal's labels and does the writing.

export const LABELS_KEY = "office.labels";
export const LABEL_MAX = 8;
export const LABEL_CHARS = 24;

// A label is one word of letters, numbers, - and _ (so the card, the desks
// and the filter's #word show it the same way), at most LABEL_CHARS.
export const LABEL_RE = /^[A-Za-z0-9_-]+$/;
export const LABEL_RULE = "letters, numbers, - and _";

export function validLabel(text) {
  return typeof text === "string" && text.length <= LABEL_CHARS && LABEL_RE.test(text);
}

// What was typed in a label box: labels split by commas (a leading # is
// dropped), and the ones that break the rule, which are not added.
export function parseLabels(text) {
  const parts = String(text ?? "").split(",").map((p) => p.trim().replace(/^#+/, "")).filter(Boolean);
  return { labels: parts.filter(validLabel), bad: parts.filter((p) => !validLabel(p)) };
}

// A stored label, read leniently (labels saved before the rule, or by an
// agent): spaces as dashes, other characters dropped.
export function cleanLabel(text) {
  return String(text ?? "").replace(/^\s*#+/, "").trim().replace(/\s+/g, "-").replace(/[^A-Za-z0-9_-]/g, "").slice(0, LABEL_CHARS);
}

export function readLabels(terminalLabels) {
  const raw = terminalLabels && typeof terminalLabels[LABELS_KEY] === "string" ? terminalLabels[LABELS_KEY] : "";
  return dedupe(raw.split(",").map(cleanLabel).filter(Boolean)).slice(0, LABEL_MAX);
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((l) => {
    const k = l.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Labels already checked (parseLabels) added to a list: no repeats, at most
// LABEL_MAX.
export function addLabels(list, labels) {
  return dedupe([...(list || []), ...(labels || []).filter(validLabel)]).slice(0, LABEL_MAX);
}

export function removeLabel(list, label) {
  const k = String(label || "").toLowerCase();
  return (list || []).filter((l) => l.toLowerCase() !== k);
}

// The `hc label` argument: `office.labels=a,b`, or `office.labels=` to remove.
export function labelArg(list) {
  return `${LABELS_KEY}=${(list || []).join(",")}`;
}

// The filter's #words: `#auth #ui` shows agents with both labels. Toggling a
// label adds `#label` to the query or takes it out, leaving other words alone.
export function labelTerms(query) {
  return String(query || "").split(/\s+/).filter((w) => w.startsWith("#") && w.length > 1).map((w) => w.slice(1).toLowerCase());
}

export function toggleLabelTerm(query, label) {
  const k = labelKey(label);
  if (!k) return String(query || "");
  const words = String(query || "").split(/\s+/).filter(Boolean);
  const has = words.some((w) => w.toLowerCase() === `#${k}`);
  const next = has ? words.filter((w) => w.toLowerCase() !== `#${k}`) : [...words, `#${k}`];
  return next.join(" ");
}

// A label as the filter's #word sees it: lowercase.
export function labelKey(label) {
  return cleanLabel(label).toLowerCase();
}

// Desk chips: how many of a desk's labels fit in its few lines (about 5px a
// character at 8px, plus the chip's padding and gap; names are cut at 14).
// When they do not all fit, the last line keeps room for a "+N" chip.
export const DESK_LABEL_ROWS = 3;
const DESK_LABEL_W = 160;
const chipW = (text) => Math.min(15, String(text).length + 1) * 5 + 11;

function rowsFor(widths) {
  if (!widths.length) return 0;
  let rows = 1;
  let used = 0;
  for (const w of widths) {
    if (used && used + w > DESK_LABEL_W) { rows += 1; used = 0; }
    used += w;
  }
  return rows;
}

export function deskLabelFit(labels, maxRows = DESK_LABEL_ROWS) {
  const list = Array.isArray(labels) ? labels : [];
  const widths = list.map(chipW);
  for (let shown = list.length; shown > 0; shown -= 1) {
    const more = list.length - shown;
    const row = widths.slice(0, shown);
    if (more) row.push(chipW(`+${more}`));
    const rows = rowsFor(row);
    if (rows <= maxRows) return { shown, more, rows };
  }
  return { shown: 0, more: list.length, rows: list.length ? 1 : 0 };
}
