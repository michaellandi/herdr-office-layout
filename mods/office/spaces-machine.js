// New space on a machine. Pure.
//
// Herdr's `space.new` takes `machine`: a name from `hc machine ls`, or "" for
// this computer. Its folder, when given, must exist on that machine, and the
// folder the office knows (the header's `spaceFolder`) is this computer's.

// The machine a new space starts on: the shown space's machine (what Herdr
// does for keys and clicks) when it can take a space, else this computer
// (null). `choices` is [{ name, ready }], this computer first with name null.
export function defaultMachine(choices, active) {
  const list = Array.isArray(choices) ? choices : [];
  const hit = list.find((c) => c && c.name === (active ?? null) && c.ready);
  return hit ? hit.name : null;
}

// The arguments for space.new. A folder goes only with a space on this
// computer; a remote space starts in its machine's home.
export function newSpaceArgs({ name, machine, folder }) {
  const args = { machine: machine ?? "" };
  const trimmed = String(name ?? "").trim();
  if (trimmed) args.name = trimmed;
  if ((machine ?? null) === null && typeof folder === "string" && folder) args.folder = folder;
  return args;
}
