// Scheduled prompts: a prompt typed into an existing desk at set times. Pure.
//
// Runs only while Herdr shows the office (the floor's tick in main.js drives
// stepSchedules). Nothing runs while the app is closed, and nothing is caught
// up: a run that came due while it was closed is marked "missed" and the next
// run is counted from now.
//
// Stored in the shared document SCHEDULES_DOC (shared.json, so it survives a
// restart and an update), made safe on read by cleanSchedules:
//   { v: 1, paused: bool, seen: ms, list: [schedule] }
// `seen` is when the office last stepped the list (at most once a minute), so
// a restart of the mod (a layout switch, an update) is told apart from Herdr
// having been closed: see closedSince.
//   schedule: { id, on, target, prompt, spec, anchor, next, last, pending }
//
// The target is a desk (a terminal with a pane: an agent, or a plain shell).
// It is identified by its terminal address plus the terminal's creation time,
// with its name and machine as a fallback (resolveTarget). Addresses come
// from herdr-core: they survive an app restart and a core restart (a kept
// terminal resumes under the same address), and the core never hands an old
// address to a new terminal. The creation time catches the one case that
// breaks that, a core whose state was wiped and that counts from t1 again.
// When the address is gone, a single live desk with the same name on the same
// machine takes over (a desk closed and opened again under its name). Two
// desks with that name, or none, and the target is gone: nothing is sent.
//
// Times are local. Presets other than "every N minutes" are cron lines, and a
// cron line is matched on the wall clock (localAt): a time the spring change
// skips (02:30 when clocks go from 02:00 to 03:00) runs at the first minute
// after the change, and a time the autumn change repeats runs once, at its
// first occurrence. "Every N minutes" counts real minutes from when the
// schedule was saved, so a clock change neither adds nor drops a run.

export const SCHEDULES_DOC = "office.schedules";
export const SCHEDULES_V = 1;
export const EVERY_MIN = 5;
export const EVERY_MAX = 1440;
export const PROMPT_MAX = 4000;
export const LIST_MAX = 50;
// A run more than this late (the app was closed, or the computer asleep) is
// missed instead of sent.
export const GRACE_MS = 2 * 60000;
const MIN = 60000;
const DAY = 86400000;

export const KINDS = ["every", "hourly", "daily", "weekdays", "weekly", "cron"];
export const KIND_WORDS = {
  every: "Every N minutes",
  hourly: "Every hour",
  daily: "Daily",
  weekdays: "Weekdays",
  weekly: "Weekly",
  cron: "Custom (cron)",
};
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY3 = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MONTH3 = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const int = (v) => (Number.isInteger(v) ? v : null);
const ms = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null);
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : null);
const pad2 = (n) => String(n).padStart(2, "0");

// ---- cron -----------------------------------------------------------------

const FIELDS = [
  { name: "minute", lo: 0, hi: 59 },
  { name: "hour", lo: 0, hi: 23 },
  { name: "day of month", lo: 1, hi: 31 },
  { name: "month", lo: 1, hi: 12, names: MONTH3 },
  { name: "day of week", lo: 0, hi: 7, names: DAY3 },
];

function atom(text, f) {
  const t = text.toLowerCase();
  if (/^\d+$/.test(t)) return Number(t);
  if (f.names) {
    const i = f.names.indexOf(t);
    if (i >= 0) return i + f.lo;
  }
  return null;
}

// One field: *, a, a-b, any of those /step, comma lists. Returns
// { set, star } or { error }.
function parseField(text, f) {
  const set = new Set();
  let star = false;
  for (const part of text.split(",")) {
    const m = /^([^/]+)(?:\/(\d+))?$/.exec(part);
    if (!m) return { error: `${f.name}: "${part}" is not valid` };
    const step = m[2] !== undefined ? Number(m[2]) : 1;
    if (!(step >= 1)) return { error: `${f.name}: step must be 1 or more` };
    let lo;
    let hi;
    if (m[1] === "*") {
      lo = f.lo;
      hi = f.hi;
      if (m[2] === undefined) star = true;
    } else {
      const r = m[1].split("-");
      if (r.length > 2) return { error: `${f.name}: "${part}" is not valid` };
      lo = atom(r[0], f);
      hi = r.length === 2 ? atom(r[1], f) : lo;
      if (lo === null || hi === null) return { error: `${f.name}: "${part}" is not valid` };
      if (r.length === 1 && m[2] !== undefined) hi = f.hi;
      if (lo < f.lo || hi > f.hi) return { error: `${f.name}: ${part} is outside ${f.lo}-${f.hi}` };
      if (lo > hi) return { error: `${f.name}: ${part} runs backwards` };
    }
    for (let v = lo; v <= hi; v += step) set.add(f.name === "day of week" && v === 7 ? 0 : v);
  }
  return { set, star };
}

// A 5-field cron line (minute hour day-of-month month day-of-week). As in
// Vixie cron, when both day fields are restricted a day matching either runs.
// Returns { ok: true, cron } or { ok: false, error }.
export function parseCron(text) {
  const line = String(text ?? "").trim();
  if (!line) return { ok: false, error: "Type five fields: minute hour day month weekday" };
  const parts = line.split(/\s+/);
  if (parts.length !== 5) return { ok: false, error: `Five fields needed (minute hour day month weekday), got ${parts.length}` };
  const out = [];
  for (let i = 0; i < 5; i++) {
    const r = parseField(parts[i], FIELDS[i]);
    if (r.error) return { ok: false, error: r.error };
    out.push(r);
  }
  return {
    ok: true,
    cron: {
      text: parts.join(" "),
      minute: [...out[0].set].sort((a, b) => a - b),
      hour: [...out[1].set].sort((a, b) => a - b),
      dom: out[2].set,
      month: out[3].set,
      dow: out[4].set,
      domStar: out[2].star,
      dowStar: out[4].star,
    },
  };
}

function dayMatches(c, y, mo, d, wd) {
  if (!c.month.has(mo + 1)) return false;
  if (c.domStar && c.dowStar) return true;
  if (c.domStar) return c.dow.has(wd);
  if (c.dowStar) return c.dom.has(d);
  return c.dom.has(d) || c.dow.has(wd);
}

const wallKey = (t) => {
  const x = new Date(t);
  return Date.UTC(x.getFullYear(), x.getMonth(), x.getDate(), x.getHours(), x.getMinutes());
};

// The instant the local wall clock first reads y-mo-d h:mi. A time skipped
// by a spring change gives the first minute after the change; a repeated
// autumn time gives its first occurrence. Checked by hand so it does not
// depend on how the JS engine resolves those times.
export function localAt(y, mo, d, h, mi) {
  const want = Date.UTC(y, mo, d, h, mi);
  const t = new Date(y, mo, d, h, mi, 0, 0).getTime();
  if (wallKey(t) === want) {
    for (const back of [60, 30]) {
      const e = t - back * MIN;
      if (wallKey(e) === want) return e;
    }
    return t;
  }
  // Skipped: the first minute whose wall time is past the one asked for.
  for (let s = t - 3 * 60 * MIN; s <= t + 3 * 60 * MIN; s += MIN) {
    if (wallKey(s) >= want) return s;
  }
  return t;
}

// The first run of a parsed cron strictly after `after` (ms), within about
// eight years (a 29 February line), else null.
export function cronNext(c, after) {
  const start = new Date(after);
  const base = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12);
  for (let i = 0; i < 366 * 8 + 2; i++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i, 12);
    const y = day.getFullYear();
    const mo = day.getMonth();
    const d = day.getDate();
    if (!dayMatches(c, y, mo, d, day.getDay())) continue;
    // Skip whole days that end before `after` quickly.
    if (localAt(y, mo, d, 23, 59) <= after) continue;
    for (const h of c.hour) {
      for (const mi of c.minute) {
        const t = localAt(y, mo, d, h, mi);
        if (t > after) return t;
      }
    }
  }
  return null;
}

// ---- schedule specs -------------------------------------------------------

// The cron line a preset stands for; null for "every" (counted in real minutes).
export function specCron(spec) {
  if (!isObj(spec)) return null;
  const { kind, hour, minute, day } = spec;
  if (kind === "hourly") return `${minute} * * * *`;
  if (kind === "daily") return `${minute} ${hour} * * *`;
  if (kind === "weekdays") return `${minute} ${hour} * * 1-5`;
  if (kind === "weekly") return `${minute} ${hour} * * ${day}`;
  if (kind === "cron") return spec.cron;
  return null;
}

// A spec made safe: only the fields its kind uses, in range; else null.
export function cleanSpec(raw) {
  if (!isObj(raw) || !KINDS.includes(raw.kind)) return null;
  const k = raw.kind;
  if (k === "every") {
    const n = int(raw.n);
    return n !== null && n >= EVERY_MIN && n <= EVERY_MAX ? { kind: k, n } : null;
  }
  if (k === "cron") {
    const r = parseCron(raw.cron);
    return r.ok ? { kind: k, cron: r.cron.text } : null;
  }
  const minute = int(raw.minute);
  if (minute === null || minute < 0 || minute > 59) return null;
  if (k === "hourly") return { kind: k, minute };
  const hour = int(raw.hour);
  if (hour === null || hour < 0 || hour > 23) return null;
  if (k === "weekly") {
    const day = int(raw.day);
    return day !== null && day >= 0 && day <= 6 ? { kind: k, day, hour, minute } : null;
  }
  return { kind: k, hour, minute };
}

// The first run strictly after `after`. `anchor` is where "every" counts from.
export function nextRun(spec, after, anchor) {
  const s = cleanSpec(spec);
  if (!s) return null;
  if (s.kind === "every") {
    const step = s.n * MIN;
    const a = ms(anchor) ?? after;
    if (after < a) return a;
    return a + (Math.floor((after - a) / step) + 1) * step;
  }
  const r = parseCron(specCron(s));
  return r.ok ? cronNext(r.cron, after) : null;
}

export function nextRuns(spec, after, count = 3, anchor) {
  const out = [];
  let t = after;
  for (let i = 0; i < count; i++) {
    const n = nextRun(spec, t, anchor);
    if (n === null) break;
    out.push(n);
    t = n;
  }
  return out;
}

export const clock = (hour, minute) => `${hour}:${pad2(minute)}`;

// The schedule in words: "Weekdays at 9:00".
export function describeSpec(spec) {
  const s = cleanSpec(spec);
  if (!s) return "Not a valid schedule";
  if (s.kind === "every") return `Every ${s.n} minutes`;
  if (s.kind === "hourly") return `Every hour at :${pad2(s.minute)}`;
  if (s.kind === "daily") return `Daily at ${clock(s.hour, s.minute)}`;
  if (s.kind === "weekdays") return `Weekdays at ${clock(s.hour, s.minute)}`;
  if (s.kind === "weekly") return `Weekly on ${DAYS[s.day]} at ${clock(s.hour, s.minute)}`;
  return `Cron ${s.cron}`;
}

// What the form's boxes say, as a spec: { spec } or { error }.
// form: { kind, every, minute (":05" or "5"), time ("9:00"), day (0-6), cron }
export function specFromForm(form) {
  const f = form || {};
  const kind = KINDS.includes(f.kind) ? f.kind : "daily";
  if (kind === "every") {
    const t = String(f.every ?? "").trim();
    const n = /^\d+$/.test(t) ? Number(t) : NaN;
    if (!Number.isInteger(n)) return { error: "Minutes must be a whole number" };
    if (n < EVERY_MIN) return { error: `At least every ${EVERY_MIN} minutes` };
    if (n > EVERY_MAX) return { error: `At most every ${EVERY_MAX} minutes (a day)` };
    return { spec: { kind, n } };
  }
  if (kind === "cron") {
    const r = parseCron(f.cron);
    if (!r.ok) return { error: r.error };
    if (cronNext(r.cron, Date.now()) === null) return { error: "That line never runs" };
    return { spec: { kind, cron: r.cron.text } };
  }
  if (kind === "hourly") {
    const t = String(f.minute ?? "").trim().replace(/^:/, "");
    if (!/^\d{1,2}$/.test(t) || Number(t) > 59) return { error: "Minute past the hour: 0 to 59, like :05" };
    return { spec: { kind, minute: Number(t) } };
  }
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(f.time ?? "").trim());
  if (!m || Number(m[1]) > 23 || (m[2] !== undefined && Number(m[2]) > 59)) return { error: "Time as HH:MM, 24-hour, like 9:00 or 17:30" };
  const spec = { kind, hour: Number(m[1]), minute: m[2] !== undefined ? Number(m[2]) : 0 };
  if (kind === "weekly") {
    const day = int(f.day);
    if (day === null || day < 0 || day > 6) return { error: "Pick a day" };
    spec.day = day;
  }
  return { spec };
}

// The form's boxes for a stored spec (edit).
export function formFromSpec(spec) {
  const s = cleanSpec(spec) || { kind: "weekdays", hour: 9, minute: 0 };
  return {
    kind: s.kind,
    every: s.kind === "every" ? String(s.n) : "30",
    minute: s.kind === "hourly" ? `:${pad2(s.minute)}` : ":00",
    time: "hour" in s ? clock(s.hour, s.minute) : "9:00",
    day: s.kind === "weekly" ? s.day : 1,
    cron: specCron(s) || "0 9 * * 1-5",
  };
}

// ---- the stored document --------------------------------------------------

export function cleanPrompt(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .trim()
    .slice(0, PROMPT_MAX);
}

function cleanTarget(raw) {
  if (!isObj(raw)) return null;
  const address = str(raw.address, 80);
  if (!address || !/^[A-Za-z0-9._/-]+$/.test(address)) return null;
  return {
    address,
    created: ms(raw.created),
    name: str(raw.name, 40) || null,
    machine: str(raw.machine, 80) || null,
  };
}

const LAST = ["sent", "gone", "missed", "failed"];

function cleanLast(raw) {
  if (!isObj(raw) || !LAST.includes(raw.kind) || !ms(raw.at)) return null;
  const out = { kind: raw.kind, at: ms(raw.at) };
  if (raw.kind === "sent") out.waited = Math.max(0, int(raw.waited) ?? 0);
  if (raw.kind === "missed") out.closed = raw.closed === true;
  const rep = int(raw.replaced);
  if (rep && rep > 0) out.replaced = rep;
  return out;
}

function cleanPending(raw) {
  if (!isObj(raw) || !ms(raw.due)) return null;
  const out = { due: ms(raw.due), replaced: Math.max(0, int(raw.replaced) ?? 0) };
  if (raw.now === true) out.now = true;
  return out;
}

export function cleanSchedule(raw) {
  if (!isObj(raw)) return null;
  const id = str(raw.id, 40);
  if (!id || !/^sc-[a-z0-9]+$/.test(id)) return null;
  const target = cleanTarget(raw.target);
  const spec = cleanSpec(raw.spec);
  const prompt = cleanPrompt(raw.prompt);
  if (!target || !spec || !prompt) return null;
  return {
    id,
    on: raw.on !== false,
    target,
    prompt,
    spec,
    anchor: ms(raw.anchor),
    next: ms(raw.next),
    last: cleanLast(raw.last),
    pending: cleanPending(raw.pending),
  };
}

// The document made safe: a newer version than this office knows is read as
// empty (and never written over: see storedSchedules' caller).
export function cleanSchedules(raw) {
  const out = { v: SCHEDULES_V, paused: false, seen: null, list: [] };
  if (!isObj(raw) || raw.v !== SCHEDULES_V) return out;
  out.paused = raw.paused === true;
  out.seen = ms(raw.seen);
  const seen = new Set();
  for (const item of Array.isArray(raw.list) ? raw.list : []) {
    const s = cleanSchedule(item);
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    out.list.push(s);
    if (out.list.length >= LIST_MAX) break;
  }
  return out;
}

// On the office's first step since it started: was it away (Herdr closed,
// or the computer off) long enough that waiting runs are stale? A mod restart
// within GRACE_MS (a layout switch, a reload) is not "closed".
export function closedSince(input, now) {
  const seen = cleanSchedules(input).seen;
  return !seen || now - seen > GRACE_MS;
}

// A document from a newer office (a higher v) must not be overwritten.
export const foreignVersion = (raw) => isObj(raw) && typeof raw.v === "number" && raw.v > SCHEDULES_V;

export function newScheduleId(now, rand) {
  return `sc-${Math.floor(now).toString(36)}${Math.floor((rand ?? 0) * 1e6).toString(36)}`;
}

// ---- targets and idle -----------------------------------------------------

// desks: [{ address, created, name, machine, status, shell }] where status
// is the agent's (idle, done, working, blocked, unsure) or "shell", and shell
// says the pane's foreground program is the shell itself.
// Returns { desk, rebind } or null when the target is gone.
export function resolveTarget(target, desks) {
  const list = Array.isArray(desks) ? desks : [];
  const t = target || {};
  const same = list.find((d) => d.address === t.address);
  if (same && (!t.created || !same.created || same.created === t.created)) return { desk: same, rebind: false };
  if (!t.name) return null;
  const named = list.filter((d) => d !== same && d.name === t.name && (d.machine || null) === (t.machine || null));
  return named.length === 1 ? { desk: named[0], rebind: true } : null;
}

// Idle, for delivery: an agent that reports "idle", or "done" (it finished
// its turn and waits for the next one; done only means nobody has looked yet).
// A plain shell counts as idle only while the shell itself is in the
// foreground (no command running). Working, blocked (waiting on a person's
// answer: typing a prompt into it would answer the question) and an unknown
// status all wait. This is brief.js's rule (status "idle") plus "done" and
// shells, which a hire's first message never needed.
export function isIdle(desk) {
  if (!desk) return false;
  if (desk.status === "idle" || desk.status === "done") return true;
  if (desk.status === "shell") return desk.shell === true;
  return false;
}

// ---- the delivery state machine -------------------------------------------
//
// Each schedule, every tick:
//   off (or Pause all): no next run, any waiting run dropped. "Run now" still
//     goes through (pending.now).
//   no next run yet: count it from now.
//   next run due: within GRACE_MS it becomes the waiting run, replacing one
//     that is still waiting (counted in `replaced`); later than that it is
//     missed. Either way the next run is counted from now.
//   a waiting run: target gone -> dropped, "target gone"; target's machine not
//     ready -> keeps waiting; target idle -> sent; else keeps waiting.
// `first`: the first tick since the office started. A run that was due or
// waiting before then is missed (no catch-up), shown as "missed while closed".
// ready(machine) says whether that machine's desks are known (null = here).
// Returns { doc, sends: [{ id, address, text }], changed }.
export function stepSchedules(input, now, desks, opts = {}) {
  const doc = cleanSchedules(input);
  const ready = typeof opts.ready === "function" ? opts.ready : () => true;
  const sends = [];
  const before = JSON.stringify(doc);
  for (const s of doc.list) {
    const live = s.on && !doc.paused;
    if (opts.first && s.pending) {
      s.last = { kind: "missed", at: s.pending.due, closed: true };
      s.pending = null;
    }
    if (!live) {
      s.next = null;
      if (s.pending && !s.pending.now) s.pending = null;
    } else {
      if (s.next === null) s.next = nextRun(s.spec, now, s.anchor);
      if (s.next !== null && s.next <= now) {
        if (now - s.next > GRACE_MS) {
          s.last = { kind: "missed", at: s.next, closed: opts.first === true };
        } else {
          const replaced = s.pending ? s.pending.replaced + 1 : 0;
          s.pending = { due: s.next, replaced };
        }
        s.next = nextRun(s.spec, now, s.anchor);
      }
    }
    if (!s.pending) continue;
    if (!ready(s.target.machine)) continue;
    const found = resolveTarget(s.target, desks);
    if (!found) {
      s.last = { kind: "gone", at: now };
      if (s.pending.replaced) s.last.replaced = s.pending.replaced;
      s.pending = null;
      continue;
    }
    const d = found.desk;
    if (found.rebind || d.name !== s.target.name || (d.created && d.created !== s.target.created)) {
      s.target = { address: d.address, created: d.created || null, name: d.name || null, machine: d.machine || null };
    }
    if (!isIdle(d)) continue;
    sends.push({ id: s.id, address: d.address, text: s.prompt });
    s.last = { kind: "sent", at: now, waited: Math.max(0, Math.floor((now - s.pending.due) / MIN)) };
    if (s.pending.replaced) s.last.replaced = s.pending.replaced;
    s.pending = null;
  }
  if (doc.list.length && (!doc.seen || now - doc.seen >= MIN || now < doc.seen)) doc.seen = now;
  return { doc, sends, changed: JSON.stringify(doc) !== before };
}

// A send that hc refused: the schedule's last result says so.
export function markFailed(input, id, now) {
  const doc = cleanSchedules(input);
  const s = doc.list.find((x) => x.id === id);
  if (s) s.last = { kind: "failed", at: now };
  return doc;
}

// How many runs are waiting for their desk (the header's badge).
export function waitingCount(input) {
  return cleanSchedules(input).list.filter((s) => s.pending).length;
}

// ---- edits from the panel -------------------------------------------------

export function withSchedule(input, item, now) {
  const doc = cleanSchedules(input);
  const i = doc.list.findIndex((s) => s.id === item.id);
  const old = i >= 0 ? doc.list[i] : null;
  const s = cleanSchedule({
    ...(old || {}),
    ...item,
    on: old ? old.on : true,
    // A changed schedule counts again from now.
    anchor: now,
    next: null,
    pending: old ? old.pending : null,
    last: old ? old.last : null,
  });
  if (!s) return doc;
  if (i >= 0) doc.list[i] = s;
  else if (doc.list.length < LIST_MAX) doc.list.push(s);
  return doc;
}

export function withoutSchedule(input, id) {
  const doc = cleanSchedules(input);
  doc.list = doc.list.filter((s) => s.id !== id);
  return doc;
}

export function toggled(input, id) {
  const doc = cleanSchedules(input);
  const s = doc.list.find((x) => x.id === id);
  if (s) {
    s.on = !s.on;
    s.next = null;
    if (!s.on && s.pending && !s.pending.now) s.pending = null;
  }
  return doc;
}

export function pausedAll(input, paused) {
  const doc = cleanSchedules(input);
  doc.paused = paused === true;
  for (const s of doc.list) s.next = null;
  return doc;
}

// "Run now": a waiting run due now, sent once the desk is idle, even when the
// schedule is off or everything is paused. It replaces one already waiting.
export function runNow(input, id, now) {
  const doc = cleanSchedules(input);
  const s = doc.list.find((x) => x.id === id);
  if (s) s.pending = { due: now, replaced: s.pending ? s.pending.replaced + 1 : 0, now: true };
  return doc;
}

// ---- words for the panel --------------------------------------------------

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// "today 9:00", "tomorrow 9:00", "Wed 9:00" (within a week), "12 Mar 9:00".
export function whenWords(t, now) {
  if (!ms(t)) return "";
  const d = new Date(t);
  const n = new Date(now);
  const hm = clock(d.getHours(), d.getMinutes());
  if (sameDay(d, n)) return `today ${hm}`;
  const tomorrow = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 12);
  if (sameDay(d, tomorrow)) return `tomorrow ${hm}`;
  if (t > now && t - now < 6 * DAY) return `${DAYS[d.getDay()].slice(0, 3)} ${hm}`;
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1, 12);
  if (sameDay(d, yesterday)) return `yesterday ${hm}`;
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]} ${hm}`;
}

const minutes = (n) => (n === 1 ? "1 min" : `${n} min`);

// The row's result line: what happened last, or what is waiting.
// Returns { text, tone } with tone "good", "wait", "bad" or "dim".
export function resultWords(s, now, paused) {
  if (s.pending) {
    const since = Math.max(0, Math.floor((now - s.pending.due) / MIN));
    const rep = s.pending.replaced ? ` · ${s.pending.replaced} replaced` : "";
    return { text: `${since ? `waiting for idle · ${minutes(since)}` : "waiting for idle"}${rep}`, tone: "wait" };
  }
  const l = s.last;
  const extra = l && l.replaced ? ` · ${l.replaced} replaced` : "";
  if (!l) return { text: "not run yet", tone: "dim" };
  if (l.kind === "sent") return { text: `sent ${whenWords(l.at, now)}${l.waited ? ` · waited ${minutes(l.waited)}` : ""}${extra}`, tone: "good" };
  if (l.kind === "gone") return { text: `target gone ${whenWords(l.at, now)} · nothing sent`, tone: "bad" };
  if (l.kind === "missed") return { text: `missed while ${l.closed ? "closed" : "asleep"} · ${whenWords(l.at, now)}`, tone: "wait" };
  return { text: `send failed ${whenWords(l.at, now)}`, tone: "bad" };
}

// The row's next-run line.
export function nextWords(s, now, paused) {
  if (paused) return "paused";
  if (!s.on) return "off";
  const t = s.next ?? nextRun(s.spec, now, s.anchor);
  return t ? `next ${whenWords(t, now)}` : "never runs";
}
