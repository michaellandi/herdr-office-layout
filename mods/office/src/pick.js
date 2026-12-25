// Which conversation a Threads view acts on: the one it shows. Pure.
//
// The docked column and the floating window are separate views over the same
// list. The docked one shows `dockedOn` (office.threadDockedOn), or its list
// when that is unset; the window shows `chosen` (office.threadChosen, else the
// view's own pick), else the newest. Delete, reply, the @ list and Pop out must
// use the same thread the view draws, or a press can land on another thread.
export function shownThread(list, { docked = false, dockedOn = null, chosen = null } = {}) {
  const threads = Array.isArray(list) ? list : [];
  if (docked) return threads.find((t) => t && t.id === dockedOn) || null;
  return threads.find((t) => t && t.id === chosen) || threads[0] || null;
}
