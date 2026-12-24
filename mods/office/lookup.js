// Lookups by key over Herdr's lists, built once instead of a find per item
// (source.js termOf, agentOf, paneOfTerminal, paneById). Pure.

// A Map of `list` by key(item), the first item for each key winning, as a
// find would. Items, and keys that are missing or empty, are skipped.
export function indexBy(list, key) {
  const out = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    if (!item) continue;
    const k = key(item);
    if (k !== undefined && k !== null && k !== "" && !out.has(k)) out.set(k, item);
  }
  return out;
}
