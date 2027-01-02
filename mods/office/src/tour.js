// The tour: a few cards, each a picture and a few lines, in a dialog
// in the middle of the window. Pure: main.js keeps the state in the floor's
// store (TOUR_STORE) and asks tourPlan what to do; draw.js drawTour draws it.
//
// When it shows:
// - It opens by itself on first install, and again only when the tour itself
//   changes (TOUR_VERSION goes up), not on every office update.
// - Never on the demo floor, in a test or throwaway home (quietHome), or once
//   "Don't show this again" was ticked. Settings → Help → Show the tour and the
//   office.tour command open it any time, those included.

export const TOUR_STORE = "office.tour.v1";
// The tour's own version: raise it when the cards change enough to show
// again, and it opens once more for everyone who has not ticked "Don't show
// this again".
export const TOUR_VERSION = 1;
// Shared between the floor (which keeps the state) and the dialog: what an
// opened or closed dialog leaves for the floor to keep ({ at, never }).
export const TOUR_ACT_DOC = "office.tourAct";

// Each card's picture is an animated GIF inside the mod (a GIF plays in a
// mod dialog), drawn at its own size (w, h in the card) and centred in a box
// as big as the tallest picture (PICTURE), so the text and buttons stay put
// from card to card and as a picture loads.
// The dialog, in window points: the picture plus room for the text and buttons.
export const TOUR_DIALOG = { w: 530, h: 590 };

export const REOPEN = "You can reopen the tour from Settings.";
// The first card is the cover (cover: true): it asks, and the how-to cards
// after it show how. Only the how-to cards are counted ("1 of 3").
export const CARDS = [
  {
    id: "cover",
    cover: true,
    title: "Want to run a team of agents?",
    body: "Here's how to hand out work, in three quick stops.",
    gif: "mods/office/assets/tour/cover.gif",
    w: 480,
    h: 300,
  },
  {
    id: "hire",
    title: "Hire an agent",
    body: "Open Team on the rail and choose + Hire. Pick the space beside Hire into, then click an agent, or Terminal for a plain shell. It starts at once and gets a desk; name it and add labels on its card.",
    gif: "mods/office/assets/tour/hire.gif",
    w: 480,
    h: 300,
  },
  {
    id: "helpers",
    title: "Let it hire helpers",
    body: "Double-click an agent's desk for its card. Under permissions, set hire to Helpers and a number with \u2212 and +, and talk to Family. Then it can hire helpers, and they sit by its desk.",
    gif: "mods/office/assets/tour/helpers.gif",
    w: 480,
    h: 300,
  },
  {
    id: "graph",
    title: "Open the Agent Graph",
    body: "Click Graph in the header to see every agent as a tree. An amber glow means it needs you, and the bar at the top lists them. Click a desk to jump to its terminal.",
    gif: "mods/office/assets/tour/graph.gif",
    w: 480,
    h: 300,
  },
];
export const PICTURE = { w: Math.max(...CARDS.map((c) => c.w)), h: Math.max(...CARDS.map((c) => c.h)) };

// The stored state, cleaned: { seen: the version last shown, or null;
// never: "Don't show this again" }.
export function cleanTour(v) {
  const o = v && typeof v === "object" ? v : {};
  // seen: the tour version last shown. An older state kept the office
  // version it was shown for (a string such as "1.7.0"): that was tour 1.
  const seen = Number.isInteger(o.seen) && o.seen >= 1 ? o.seen : typeof o.seen === "string" && o.seen ? 1 : null;
  return { seen, never: o.never === true };
}

// A home that is not the person's own: a test or throwaway one (the tests,
// sim-upgrade, the recorder and screenshots all use /tmp or the system's temp
// folders). The tour stays quiet there.
export function quietHome(path) {
  const p = String(path || "");
  return /^(\/private)?\/tmp\//.test(p) || /^(\/private)?\/var\/folders\//.test(p) || p === "";
}

// What to do now, and the state to keep. The tour opens when it has not
// been shown yet (a first install, and an office used before the tour
// existed), or when `tour` (TOUR_VERSION) is newer than the one last shown.
export function tourPlan(state, { tour = TOUR_VERSION, quiet = false } = {}) {
  const s = cleanTour(state);
  if (quiet || s.never || (s.seen !== null && s.seen >= tour)) return { open: false, state: s };
  return { open: true, state: { ...s, seen: tour } };
}

// The tour was opened (by itself, from Settings or the command) or closed:
// this tour version counts as seen, so it opens by itself again only when
// TOUR_VERSION goes up. "Don't show this again" is kept when ticked, and
// never cleared by closing.
export function tourDone(state, { tour = TOUR_VERSION, never = false } = {}) {
  const s = cleanTour(state);
  return { seen: Math.max(tour, s.seen || 0), never: s.never || never === true };
}

// The dialog's buttons for card i of `cards`: Back from the second card, Next
// until the last, which has Got it; Skip tour until the last. The cover's
// Next reads "Show me". counter: "k of m" over the how-to cards only, null on
// the cover.
export function tourButtons(i, cards = CARDS) {
  const n = cards.length;
  const last = i >= n - 1;
  const cover = !!cards[i]?.cover;
  const steps = cards.filter((c) => !c.cover);
  const k = steps.indexOf(cards[i]);
  return {
    back: i > 0, next: !last, nextLabel: cover ? "Show me" : "Next", done: last, skip: !last,
    counter: k < 0 ? null : `${k + 1} of ${steps.length}`,
  };
}
