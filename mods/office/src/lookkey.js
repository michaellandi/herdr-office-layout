// The floor's tokens (each desk and each person) slide to a new place when their place changes:
// Herdr animates `left` and `top` of an element it has seen before, found by its id. A theme switch
// moves every desk and person at once (a grid becomes the bridge or back), and the slide then starts
// from the old place: in a window that is not being presented, a screenshot or the first frame
// shows the new theme's rooms and art with desks and people still at the old theme's places.
// So an id carries the look it was drawn for: a switch makes new elements, which start where they
// belong, and moves within a look (a dragged desk, someone walking) still slide.

// "-<theme>" for a token id, or "" for no look. Only letters, digits, - and _ (ids are element names).
export function lookSuffix(themeId) {
  const id = String(themeId || "").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  return id ? `-${id}` : "";
}

// The id of a token for `base` ("desk-t1", "who-t3") drawn for theme `themeId`.
export const tokenId = (base, themeId) => `${base}${lookSuffix(themeId)}`;
