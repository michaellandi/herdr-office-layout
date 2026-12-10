// The person's two switches, kept in Herdr shared documents instead of the
// layout file, so an update that replaces the layout file never resets them:
//
//   office.send     true: card buttons type answers into agents
//   office.enforce  "end": helpers started against their parent's permissions are ended
//
// The floor block's props (`send`, `enforce`) are only the defaults: they
// seed a document that is not set yet (first run, so an existing "send": true
// carries over), and are not read again after that. The demo floor never
// stores or uses `send`.

export const SEND_DOC = "office.send";
export const ENFORCE_DOC = "office.enforce";
export const ENFORCE = ["show", "end"];

const goodEnforce = (v) => ENFORCE.includes(v);

// stored: { send, enforce } as read from the shared documents (undefined when
// unset); given: the floor block's props. Returns the values in force, and
// `seed`, the documents to write because they were unset.
export function resolveSettings(stored, given) {
  const s = stored || {};
  const g = given || {};
  const seed = {};
  let send = s.send;
  if (typeof send !== "boolean") {
    send = g.send === true;
    if (g.demo !== true) seed.send = send;
  }
  let enforce = s.enforce;
  if (!goodEnforce(enforce)) {
    enforce = g.enforce === "end" ? "end" : "show";
    seed.enforce = enforce;
  }
  return { send, enforce, seed };
}

// What the rest of the office reads as "may type into agents": never on the demo floor.
export const sendAllowed = (send, demo) => send === true && demo !== true;
