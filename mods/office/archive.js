// Archived spaces. Archiving puts a space's tabs away (tab.settle) and the
// office stops drawing it; its terminals keep running, so restoring it brings
// everything back as it was. After ARCHIVE_DAYS the floor closes it for good.
//
// The list is shared state ("office.archive": [{ id, name, at }]) so the
// picker popup and the floor agree; the floor keeps it in local storage.
// These helpers are pure: the caller passes the list, spaces and the time.

export const ARCHIVE_DAYS = 30;
const DAY_MS = 86400000;

export function archiveList(value) {
  return Array.isArray(value) ? value.filter((e) => e && typeof e.id === "string" && Number.isFinite(e.at)) : [];
}

export function archivedIds(list) {
  return new Set(archiveList(list).map((e) => e.id));
}

export function withArchived(list, space, now) {
  const rest = archiveList(list).filter((e) => e.id !== space.id);
  return [...rest, { id: space.id, name: space.name || "", at: now }];
}

export function without(list, id) {
  return archiveList(list).filter((e) => e.id !== id);
}

// Whole days until it is deleted, never below 0.
export function daysLeft(entry, now) {
  return Math.max(0, Math.ceil((entry.at + ARCHIVE_DAYS * DAY_MS - now) / DAY_MS));
}

// What the floor should do this tick: entries past the limit to close, entries
// to bring back because an agent there needs you, and the list that remains
// (spaces that no longer exist drop out).
export function sweep(list, spaces, agents, now) {
  const live = new Map((spaces || []).map((s) => [s.id, s]));
  const asking = new Set((agents || []).filter((a) => a.status === "blocked").map((a) => a.space));
  const expire = [];
  const wake = [];
  const keep = [];
  for (const entry of archiveList(list)) {
    if (!live.has(entry.id)) continue;
    if (now >= entry.at + ARCHIVE_DAYS * DAY_MS) expire.push(entry);
    else if (asking.has(entry.id)) wake.push(entry);
    else keep.push(entry);
  }
  return { expire, wake, keep };
}
