// Floor filter. Matches the office's own labels, never a screen scrape.
// A word starting with # must be one of the agent's labels (spaces in a label
// are written as dashes: #code-review); other words match anywhere, labels
// included. Every word has to match.

import { labelKey, labelTerms } from "./labels.js";

export function matches(person, query, status) {
  if (status && person.status !== status) return false;
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const labels = (person.labels || []).map(labelKey);
  if (!labelTerms(q).every((t) => labels.includes(t))) return false;
  const aliases = person.status === "blocked" ? "needs you need" : person.status === "unsure" ? "unknown" : "";
  const hay = [person.name, person.castName, person.programName, person.tabName, person.spaceName, person.status, aliases, person.branch, person.dir, person.model, ...(person.labels || [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  // #label words were checked above; a bare "#" (half typed) matches everyone.
  return q.split(/\s+/).filter((w) => !w.startsWith("#")).every((word) => hay.includes(word));
}
