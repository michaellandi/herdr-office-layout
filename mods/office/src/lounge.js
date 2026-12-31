// The lounge's conversations (chatter.js plays them): kept in
// mods/office/lounge/conversations.json so adding one is an edit to a plain
// JSON file, read by the floor when it starts (main.js loadLounge) and checked
// here. docs/details.md, "Adding a lounge conversation", has an example.
//
// The file: { "conversations": [ { "id", "tags"?, "lines" } ] }. A line is
// { "by": 0 or 1, "text" }: two people on the couch take turns, the first one
// (0) starts, four lines each. An empty text is a beat where that person says
// nothing. The order matters: which conversation a pair gets is picked by
// position (chatter.js pickScript).
//
// Pure: checkLounge takes the parsed file and returns the scripts the floor
// plays (the good entries, in order) and what is wrong with the others, each
// message naming the entry and the field. The floor drops a bad entry and
// plays the rest; the test suite fails on any message.

export const LOUNGE_FILE = "lounge/conversations.json";
// Four lines a conversation (chatter.js shows four, then a quiet spell), two people.
export const LINES = 4;
export const SPEAKERS = 2;
// The longest line, in characters: a bubble over a couch seat holds about this much.
export const LINE_MAX = 32;
export const ID_MAX = 40;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ENTRY_KEYS = new Set(["id", "tags", "lines"]);
const LINE_KEYS = new Set(["by", "text"]);
// Capitalised words a line may use. Any other word with a capital first
// letter is refused: it is how a person's real name would come in. Acronyms
// (all capitals: PR, CI) and "I" are fine.
export const CAPITALISED_OK = new Set([
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December",
]);

// What is wrong with one line's text, or null.
export function textProblem(text) {
  if (typeof text !== "string") return "must be a string";
  if (text.length > LINE_MAX) return `is ${text.length} characters, at most ${LINE_MAX}`;
  if (/[\u0000-\u001f\u007f]/.test(text)) return "has a line break or control character";
  if (text.includes("\u2014")) return "has an em dash; use a comma, a period or \"...\"";
  if (/https?:\/\/|www\.|[\w.+-]+@[\w-]+\.\w|\/Users\/|\/home\/|~\//i.test(text)) return "has a link, an email or a home path";
  if (/@\w/.test(text)) return "has an @mention";
  if (/\bt\d+[a-z0-9]*\b/i.test(text)) return "has something that looks like a terminal address";
  for (const w of text.match(/[A-Za-z][A-Za-z']*/g) || []) {
    if (/^[A-Z][a-z]/.test(w) && !CAPITALISED_OK.has(w)) return `has the capitalised word "${w}" (no names; write it in lower case, or add it to CAPITALISED_OK in src/lounge.js if it is a common word)`;
  }
  return null;
}

// { scripts: [[line0, line1, line2, line3]], ids: [id], errors: [message] }.
export function checkLounge(doc) {
  const errors = [];
  const scripts = [];
  const ids = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return { scripts, ids, errors: ["the file must be an object: { \"conversations\": [...] }"] };
  for (const k of Object.keys(doc)) if (k !== "conversations") errors.push(`unknown top-level field "${k}" (only "conversations")`);
  if (!Array.isArray(doc.conversations)) return { scripts, ids, errors: [...errors, "\"conversations\" must be a list"] };
  const seen = new Map();
  doc.conversations.forEach((c, i) => {
    const at = c && typeof c === "object" && typeof c.id === "string" ? `conversations[${i}] "${c.id}"` : `conversations[${i}]`;
    const bad = (field, why) => errors.push(`${at}: ${field} ${why}`);
    const before = errors.length;
    if (!c || typeof c !== "object" || Array.isArray(c)) {
      errors.push(`${at}: must be an object with "id" and "lines"`);
      return;
    }
    for (const k of Object.keys(c)) if (!ENTRY_KEYS.has(k)) bad(`"${k}"`, "is not a field (use id, tags, lines)");
    if (typeof c.id !== "string" || !c.id) bad("id", "is missing or not a string");
    else if (!SLUG.test(c.id) || c.id.length > ID_MAX) bad("id", `must be lower-case words joined by dashes, at most ${ID_MAX} characters`);
    else if (seen.has(c.id)) bad("id", `is used again (first at conversations[${seen.get(c.id)}])`);
    else seen.set(c.id, i);
    if (c.tags !== undefined) {
      if (!Array.isArray(c.tags)) bad("tags", "must be a list of words");
      else c.tags.forEach((t, j) => {
        if (typeof t !== "string" || !SLUG.test(t)) bad(`tags[${j}]`, "must be a lower-case word (dashes allowed)");
        else if (c.tags.indexOf(t) !== j) bad(`tags[${j}]`, `"${t}" is listed twice`);
      });
    }
    if (!Array.isArray(c.lines)) bad("lines", "is missing or not a list");
    else {
      if (c.lines.length !== LINES) bad("lines", `has ${c.lines.length} lines; a conversation has exactly ${LINES}`);
      c.lines.forEach((l, j) => {
        if (!l || typeof l !== "object" || Array.isArray(l)) {
          bad(`lines[${j}]`, "must be { \"by\": 0 or 1, \"text\": \"...\" }");
          return;
        }
        for (const k of Object.keys(l)) if (!LINE_KEYS.has(k)) bad(`lines[${j}].${k}`, "is not a field (use by, text)");
        if (!Number.isInteger(l.by) || l.by < 0 || l.by >= SPEAKERS) bad(`lines[${j}].by`, `must be 0 or 1 (one of the ${SPEAKERS} people), not ${JSON.stringify(l.by)}`);
        else if (l.by !== j % SPEAKERS) bad(`lines[${j}].by`, `is ${l.by}; the two take turns and 0 starts, so line ${j + 1} is by ${j % SPEAKERS}`);
        const why = textProblem(l.text);
        if (why) bad(`lines[${j}].text`, why);
      });
      if (c.lines[0] && typeof c.lines[0].text === "string" && !c.lines[0].text.trim()) bad("lines[0].text", "is empty; the first line starts the conversation");
    }
    if (errors.length === before) {
      scripts.push(c.lines.map((l) => l.text));
      ids.push(c.id);
    }
  });
  return { scripts, ids, errors };
}

// The file's text, parsed and checked; a file that is not JSON is one error.
export function readLounge(text) {
  let doc;
  try {
    doc = JSON.parse(String(text ?? ""));
  } catch (e) {
    return { scripts: [], ids: [], errors: [`${LOUNGE_FILE} is not valid JSON: ${e && e.message ? e.message : e}`] };
  }
  return checkLounge(doc);
}
