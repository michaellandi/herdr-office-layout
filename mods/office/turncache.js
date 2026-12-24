// A cache that lasts one turn of the script (a render, a tick, a timer), for
// Herdr's lists and shared values (source.js). Pure: the clock and the
// end-of-turn hook are passed in, so scripts/check-logic.js can drive them.
//
// Why: Herdr's terminals(), agents(), panes() and shared() are host calls that
// build their result afresh each time. With a few hundred terminals one
// terminals() costs a couple of milliseconds, and code that looked a member up
// with terminals().find per message, member or helper ran into Herdr's script
// budget ("could not be re-rendered ... interrupted").
//
// What it can make stale, and why that is fine: within one turn a value is
// read once, so a change Herdr makes during the turn is only seen in the next
// one. Herdr changes its lists between turns (a turn is synchronous script
// work), and a turn ends at its microtasks (or after maxMs at the latest), so a
// reader is at most one turn behind, as it would be with any read at the start
// of the turn. Changes the office makes itself are never stale: writing a
// shared value forgets that value (forget), and running a command or hc
// (which can start, end or label a terminal) forgets the lists (forgetLists).

// The longest a turn lasts when its microtasks never run. A long synchronous
// run (a tick over hundreds of terminals on a busy machine) stays one turn up
// to this, instead of reading every list again partway through.
export const TURN_MS = 1000;

// { once, keyed, forget, forgetLists }. `now()` is the clock in ms; `later(fn)`
// runs fn once the current turn is over (a microtask).
export function makeTurnCache({ now = () => Date.now(), later = (fn) => Promise.resolve().then(fn), maxMs = TURN_MS } = {}) {
  let turn = null;
  const current = () => {
    const at = now();
    if (turn && at - turn.at < maxMs) return turn;
    const t = { at, values: new Map(), maps: new Map() };
    turn = t;
    later(() => { if (turn === t) turn = null; });
    return t;
  };
  return {
    // read() once per turn under `key`.
    once(key, read) {
      const t = current();
      if (!t.values.has(key)) t.values.set(key, read());
      return t.values.get(key);
    },
    // A value derived from this turn's lists (a Map by address), built once.
    keyed(key, build) {
      const t = current();
      if (!t.maps.has(key)) t.maps.set(key, build());
      return t.maps.get(key);
    },
    // One value is no longer what this turn read: the next read asks again.
    forget(key) {
      if (turn) turn.values.delete(key);
    },
    // The lists (and everything derived from them) may have changed.
    forgetLists(isList = () => true) {
      if (!turn) return;
      for (const k of [...turn.values.keys()]) if (isList(k)) turn.values.delete(k);
      turn.maps.clear();
    },
  };
}
