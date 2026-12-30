// The office's settings as one herdr-core document, for programs outside the
// app (the MCP server, office-say). Herdr keeps setShared values in the app
// home's shared.json, where nothing outside the app can see them, and core
// document names may not have capitals (office.mcpHires could never be one).
// So the floor mirrors what those programs need into `office.settings`: once
// at start, and again whenever a value changes. Pure: the floor passes the
// values in; office-me.mjs reads them back with `fromSettings`.
//
// Nothing secret goes in: switches, numbers, start folders, artifact folders, the card records
// ({ created, hire, max, talk, allowed } per address), the agent catalog
// entries (key, name, command, match names), and each desk's name on the floor
// (its pane name, else its cast name), so a team thread can be named after it.

import { LIMIT_DOC, START_MAX_DOC, HIRE_DEFAULT_DOC, TALK_DEFAULT_DOC, cleanLimit, cleanStart, cleanHireDefault, cleanTalkDefault } from "./permissions.js";
import { storedStartPaths } from "./startpath.js";
import { mcpOn } from "./mcp.js";

export const SETTINGS_DOC = "office.settings";
export const SETTINGS_V = 1;

// A core document name hc accepts: 1 to 32 of a-z, 0-9, ".", "_" and "-".
export const DOC_NAME = /^[a-z0-9._-]{1,32}$/;

const cleanGrants = (g) => {
  const out = {};
  if (!g || typeof g !== "object") return null;
  for (const [address, r] of Object.entries(g).slice(0, 500)) {
    if (!r || typeof r !== "object") continue;
    const e = {};
    if (r.created != null) e.created = r.created;
    for (const k of ["hire", "talk"]) if (typeof r[k] === "string") e[k] = r[k];
    if (Number.isFinite(r.max)) e.max = r.max;
    if (r.allowed === true) e.allowed = true;
    out[String(address)] = e;
  }
  return out;
};

const cleanCatalog = (list) => (Array.isArray(list) ? list : [])
  .filter((a) => a && a.key && Array.isArray(a.run))
  .map((a) => ({ key: String(a.key), name: String(a.name || a.key), run: a.run.map(String), ...(Array.isArray(a.match) ? { match: a.match.map(String) } : {}), installed: a.installed === true }));

// Desk names as the floor shows them: { address: name }, 500 at most, each
// trimmed to 40 characters; anything else is dropped.
const cleanNames = (n) => {
  const out = {};
  if (!n || typeof n !== "object") return out;
  for (const [address, name] of Object.entries(n).slice(0, 500)) {
    const v = typeof name === "string" ? name.trim().slice(0, 40) : "";
    if (v) out[String(address)] = v;
  }
  return out;
};

// The document's value from the floor's shared values. `read(name)` is
// shared(); `grants` is the card records (cardGrants), null before they exist;
// `names` is each desk's floor name by address.
export function settingsValue(read, grants, names) {
  const limit = cleanLimit(read(LIMIT_DOC));
  return {
    v: SETTINGS_V,
    mcpHires: mcpOn(read("office.mcpHires")),
    send: read("office.send") === true,
    hireLimit: limit,
    hireStart: cleanStart(read(START_MAX_DOC), limit),
    hireDefault: cleanHireDefault(read(HIRE_DEFAULT_DOC)),
    talkDefault: cleanTalkDefault(read(TALK_DEFAULT_DOC)),
    startPaths: storedStartPaths(read("office.startPaths")),
    // Where artifacts are stored: the same shape as startPaths (a default, and a folder per space).
    artifactPaths: storedStartPaths(read("office.artifactPaths")),
    grants: cleanGrants(grants),
    catalog: cleanCatalog(read("office.catalog")),
    names: cleanNames(names),
  };
}

// The values back, or null when there is no document (the office is not
// running, or never ran on this core). `get(name)` gives a permissions.js
// source for setLimitSource.
export function fromSettings(value) {
  if (!value || typeof value !== "object" || value.v !== SETTINGS_V) return null;
  const docs = {
    [LIMIT_DOC]: value.hireLimit,
    [START_MAX_DOC]: value.hireStart,
    [HIRE_DEFAULT_DOC]: value.hireDefault,
    [TALK_DEFAULT_DOC]: value.talkDefault,
  };
  return {
    mcpHires: value.mcpHires === true,
    send: value.send === true,
    startPaths: value.startPaths || {},
    artifactPaths: value.artifactPaths || {},
    grants: value.grants && typeof value.grants === "object" ? value.grants : null,
    catalog: Array.isArray(value.catalog) ? value.catalog : [],
    names: cleanNames(value.names),
    talkDefault: cleanTalkDefault(value.talkDefault),
    machine: typeof value.machine === "string" && value.machine ? value.machine : null,
    get: (name) => docs[name],
  };
}

// The document for another machine's core (the floor mirrors it there with
// doc.set "on"): the same switches and numbers, but only that machine's own
// card records, desk names and space start folders, with its machine prefix taken off,
// since its programs see bare addresses ("t1", not "studio/t1"); no default
// start folder (that one is a folder on this computer); and the agents that
// machine has (`catalog`, from knownAgents on it). `machine` names it, so
// office_me can say where the agent is; `say` is the office-say copy there,
// for the reply line of a message this computer delivers to an agent there.
export function machineSettings(value, machine, catalog, say = null) {
  const pre = `${machine}/`;
  const strip = (obj) => {
    const out = {};
    for (const [k, v] of Object.entries(obj && typeof obj === "object" ? obj : {})) if (k.startsWith(pre) && k.length > pre.length) out[k.slice(pre.length)] = v;
    return out;
  };
  const spaces = strip(value && value.startPaths && value.startPaths.spaces);
  const artSpaces = strip(value && value.artifactPaths && value.artifactPaths.spaces);
  return {
    ...value,
    machine: String(machine),
    startPaths: Object.keys(spaces).length ? { spaces } : {},
    // Like the start folders: only that machine's spaces, never this computer's default.
    artifactPaths: Object.keys(artSpaces).length ? { spaces: artSpaces } : {},
    grants: value && value.grants ? strip(value.grants) : null,
    names: strip(value && value.names),
    catalog: cleanCatalog(catalog),
    ...(say ? { say: String(say) } : {}),
  };
}
