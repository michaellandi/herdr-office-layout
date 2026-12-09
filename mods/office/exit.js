// What Exit agent does to a desk agent. Pure: the caller passes the person
// (looked up fresh by address) and spaces().
//
// - pane: close its pane (pane.close), which ends its terminal.
// - space: it is the last pane in its space. pane.close would have to close
//   the space, and Herdr refuses that without `confirmed` (from a command it
//   errors, it does not ask), so the card says the space closes too and the
//   office closes it with space.close { confirmed: true } after that press.
// - terminal: no pane known; stop and remove the terminal (hc kill, hc rm).
//
// A space with no tab list (missing or empty) is not the last pane. Treating
// it as one would close every pane in the space, and `confirmed: true` skips
// Herdr's own dialog. pane.close will not take the space with it, so an
// unknown count stays a pane close.
export function exitPlan(person, spaces) {
  if (!person || !person.address) return null;
  if (!person.pane) return { kind: "terminal", address: String(person.address) };
  const space = (spaces || []).find((s) => s.id === person.space);
  const tabs = space && Array.isArray(space.tabs) ? space.tabs : null;
  if (!tabs || tabs.length === 0 || !space.id) return { kind: "pane", pane: person.pane };
  const total = tabs.reduce((n, t) => n + (Number.isFinite(t.panes) ? t.panes : 1), 0);
  if (total <= 1) return { kind: "space", id: space.id, name: space.name || "" };
  return { kind: "pane", pane: person.pane };
}

// The second press may run `fresh` only when it is no more destructive than
// the plan the confirm showed. Closing a space is the step up: it ends every
// pane there, and `confirmed: true` skips Herdr's dialog. pane.close and
// hc kill / hc rm only end this agent, which is what "Exit (ends its terminal)"
// already said, so a fresh plan that dropped from a space close down to one
// of those still runs.
//
// `rearm` means show the confirm again with `fresh` (the space warning) and
// do not act. `drop` means there is nothing to do.
export function exitCommit(shown, fresh) {
  if (!fresh) return { action: "drop" };
  if (fresh.kind === "space") {
    const warned = shown?.kind === "space" && shown.id && shown.id === fresh.id;
    if (!warned) return { action: "rearm", plan: fresh };
  }
  return { action: "run", plan: fresh };
}
