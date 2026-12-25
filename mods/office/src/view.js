// Which view the main area shows: "office" (the floor, as always) or "graph"
// (the Agent Graph drawn in the floor's place). Kept in the shared document
// below, so the header's switch, the floor block and the rail all agree, and
// the choice survives a restart (Herdr saves shared state). One choice for the
// whole app, not per window.

import { shared } from "herdr";

export const VIEW_DOC = "office.view";
export const viewNow = () => (shared(VIEW_DOC) === "graph" ? "graph" : "office");
