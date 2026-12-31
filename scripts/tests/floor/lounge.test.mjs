// The lounge's conversations (mods/office/lounge/conversations.json, checked
// by src/lounge.js, played by src/chatter.js): the shipped file is good, a bad
// file is refused with a message that names the entry and the field, and the
// move out of chatter.js changed nothing on the floor.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { checkLounge, readLounge, LOUNGE_FILE, LINE_MAX } from "../../../mods/office/src/lounge.js";
import { setScripts, scriptsNow, pickScript, chatLine, SLOT_MS } from "../../../mods/office/src/chatter.js";
import { fnv } from "../../../mods/office/src/text.js";
import { copyFiles } from "../../../mods/office/src/remote.js";

const MOD = join(dirname(fileURLToPath(import.meta.url)), "../../../mods/office");
const shipped = () => readFileSync(join(MOD, LOUNGE_FILE), "utf8");

// The list as it was in chatter.js before the move (SCRIPTS, v1.7.0), in order.
const OLD = [
  ["is the build green?", "define green", "it was this morning", "so, no"],
  ["tabs or spaces?", "yes", "...", "fair"],
  ["who broke main?", "not me", "git blame says you", "git blame lies"],
  ["coffee's cold", "like my cache", "", "ba dum tss"],
  ["any tickets?", "shh", "they'll hear us", "too late"],
  ["did you rebase?", "never.", "force push?", "no comment"],
  ["standup at 10?", "it's async now", "since when?", "since standup"],
  ["context at 90%", "time to compact", "what were we saying?", "no idea"],
  ["is it Friday?", "it's always Friday", "", "deploy freeze"],
  ["works on my machine", "ship your machine", "", "on it"],
  ["one more tool call", "you said that 40 calls ago", "", "and I meant it"],
  ["lunch?", "after this PR", "which one?", "...all of them"],
];
// The old pick, as it was: by who the two are and the five-minute epoch.
const oldPick = (a, b, now) => OLD[fnv(`${a}|${b}|${Math.floor(now / (5 * 60 * 1000))}`) % OLD.length];

describe("the shipped file", () => {
  test("is valid: no errors, every entry played", () => {
    const got = readLounge(shipped());
    assert.deepEqual(got.errors, []);
    assert.equal(got.scripts.length, JSON.parse(shipped()).conversations.length);
  });
  test("starts with the conversations chatter.js had, in the same order, word for word", () => {
    assert.deepEqual(readLounge(shipped()).scripts.slice(0, OLD.length), OLD);
  });
  test("with those conversations the floor picks and shows exactly what it did before", () => {
    setScripts(readLounge(shipped()).scripts.slice(0, OLD.length));
    const pairs = [["t1", "t2"], ["t2", "t1"], ["t3", "t9"], ["studio/t1", "t4"], ["a", "b"]];
    for (const [a, b] of pairs) {
      for (let k = 0; k < 40; k++) {
        const now = k * 97 * 60 * 1000 + k * 1234;
        const script = pickScript(a, b, now);
        assert.deepEqual(script, oldPick(a, b, now), `${a}|${b} at ${now}`);
        for (let s = 0; s < 16; s++) {
          const at = now + s * SLOT_MS;
          for (const side of [0, 1]) {
            const line = Math.floor((Math.floor(at / SLOT_MS) % 16) / 2);
            const was = line > 3 || line % 2 !== side ? null : oldPick(a, b, now)[line] || null;
            assert.equal(chatLine(script, side, at), was);
          }
        }
      }
    }
  });
  test("until the file is read, nobody talks (and nothing breaks)", () => {
    setScripts([]);
    assert.equal(pickScript("t1", "t2", 0), null);
    assert.equal(chatLine(null, 0, 0), null);
    setScripts(null);
    assert.deepEqual(scriptsNow(), []);
  });
});

// A good entry to break one field at a time.
const good = (over = {}) => ({
  id: "a-chat",
  lines: [{ by: 0, text: "hi" }, { by: 1, text: "hello" }, { by: 0, text: "" }, { by: 1, text: "bye" }],
  ...over,
});
const errorsOf = (conversations) => checkLounge({ conversations }).errors;
const lines = (...texts) => texts.map((text, i) => ({ by: i % 2, text }));

describe("a bad file is refused, saying which entry and which field", () => {
  test("not JSON, not an object, no list, an unknown top-level field", () => {
    assert.match(readLounge("{ nope")[`errors`][0], /lounge\/conversations\.json is not valid JSON/);
    assert.deepEqual(checkLounge([]).errors, ["the file must be an object: { \"conversations\": [...] }"]);
    assert.deepEqual(checkLounge({}).errors, ["\"conversations\" must be a list"]);
    assert.deepEqual(checkLounge({ conversations: [], extra: 1 }).errors, ["unknown top-level field \"extra\" (only \"conversations\")"]);
  });
  test("required fields: id and lines; unknown fields", () => {
    assert.deepEqual(errorsOf([{ lines: good().lines }]), ["conversations[0]: id is missing or not a string"]);
    assert.deepEqual(errorsOf([{ id: "x" }]), ["conversations[0] \"x\": lines is missing or not a list"]);
    assert.deepEqual(errorsOf([good({ who: 1 })]), ["conversations[0] \"a-chat\": \"who\" is not a field (use id, tags, lines)"]);
    assert.deepEqual(errorsOf(["text"]), ["conversations[0]: must be an object with \"id\" and \"lines\""]);
    assert.deepEqual(errorsOf([good({ lines: [...good().lines.slice(0, 3), { by: 1, text: "x", mood: "sad" }] })]), ["conversations[0] \"a-chat\": lines[3].mood is not a field (use by, text)"]);
  });
  test("ids: a slug, and unique", () => {
    assert.deepEqual(errorsOf([good({ id: "Has Spaces" })]), ["conversations[0] \"Has Spaces\": id must be lower-case words joined by dashes, at most 40 characters"]);
    assert.deepEqual(errorsOf([good(), good({ id: "b" }), good()]), ["conversations[2] \"a-chat\": id is used again (first at conversations[0])"]);
  });
  test("tags: optional, a list of words, each once", () => {
    assert.deepEqual(errorsOf([good({ tags: ["git", "coffee"] })]), []);
    assert.deepEqual(errorsOf([good({ tags: "git" })]), ["conversations[0] \"a-chat\": tags must be a list of words"]);
    assert.deepEqual(errorsOf([good({ tags: ["git", "Git", "git"] })]), ["conversations[0] \"a-chat\": tags[1] must be a lower-case word (dashes allowed)", "conversations[0] \"a-chat\": tags[2] \"git\" is listed twice"]);
  });
  test("four lines, speakers 0 and 1 taking turns, 0 first", () => {
    assert.deepEqual(errorsOf([good({ lines: lines("a", "b", "c") })]), ["conversations[0] \"a-chat\": lines has 3 lines; a conversation has exactly 4"]);
    assert.deepEqual(errorsOf([good({ lines: [{ by: 2, text: "a" }, ...good().lines.slice(1)] })]), ["conversations[0] \"a-chat\": lines[0].by must be 0 or 1 (one of the 2 people), not 2"]);
    assert.deepEqual(errorsOf([good({ lines: [{ by: 0, text: "a" }, { by: 0, text: "b" }, ...good().lines.slice(2)] })]), ["conversations[0] \"a-chat\": lines[1].by is 0; the two take turns and 0 starts, so line 2 is by 1"]);
    assert.deepEqual(errorsOf([good({ lines: [{ text: "a" }, ...good().lines.slice(1)] })]), ["conversations[0] \"a-chat\": lines[0].by must be 0 or 1 (one of the 2 people), not undefined"]);
    assert.deepEqual(errorsOf([good({ lines: ["a", ...good().lines.slice(1)] })]), ["conversations[0] \"a-chat\": lines[0] must be { \"by\": 0 or 1, \"text\": \"...\" }"]);
    assert.deepEqual(errorsOf([good({ lines: lines("", "b", "c", "d") })]), ["conversations[0] \"a-chat\": lines[0].text is empty; the first line starts the conversation"]);
  });
  test("line text: a string, at most LINE_MAX characters, one line, no em dash", () => {
    const long = "x".repeat(LINE_MAX + 1);
    assert.deepEqual(errorsOf([good({ lines: lines("a", long, "c", "d") })]), [`conversations[0] "a-chat": lines[1].text is ${LINE_MAX + 1} characters, at most ${LINE_MAX}`]);
    assert.deepEqual(errorsOf([good({ lines: lines("a", "x".repeat(LINE_MAX), "c", "d") })]), []);
    assert.deepEqual(errorsOf([good({ lines: lines("a", 5, "c", "d") })]), ["conversations[0] \"a-chat\": lines[1].text must be a string"]);
    assert.deepEqual(errorsOf([good({ lines: lines("a", "two\nlines", "c", "d") })]), ["conversations[0] \"a-chat\": lines[1].text has a line break or control character"]);
    assert.deepEqual(errorsOf([good({ lines: lines("wait \u2014 what", "b", "c", "d") })]), ["conversations[0] \"a-chat\": lines[0].text has an em dash; use a comma, a period or \"...\""]);
  });
  test("no real names, mentions, terminal addresses, links, emails or home paths", () => {
    const one = (t) => errorsOf([good({ lines: lines("a", t, "c", "d") })]);
    assert.match(one("ask Robin")[0], /lines\[1\]\.text has the capitalised word "Robin" \(no names/);
    assert.match(one("ping @someone")[0], /has an @mention/);
    assert.match(one("is t7 done?")[0], /looks like a terminal address/);
    assert.match(one("see https://example.com")[0], /a link, an email or a home path/);
    assert.match(one("mail someone@example.com")[0], /a link, an email or a home path/);
    assert.match(one("it's in ~/code")[0], /a link, an email or a home path/);
    assert.deepEqual(one("Monday? I mean it, PR first"), [], "days, I and acronyms are fine");
  });
  test("a bad entry is left out, the good ones still play, in order", () => {
    const got = checkLounge({ conversations: [good({ id: "one" }), good({ id: "two", lines: lines("a") }), good({ id: "three" })] });
    assert.deepEqual(got.ids, ["one", "three"]);
    assert.equal(got.scripts.length, 2);
    assert.equal(got.errors.length, 1);
  });
});

test("the example in docs/details.md (Adding a lounge conversation) passes the check", () => {
  const md = readFileSync(join(MOD, "../../docs/details.md"), "utf8");
  const at = md.indexOf("### Adding a lounge conversation");
  assert.ok(at >= 0, "the section is there");
  const block = /```json\n([\s\S]*?)```/.exec(md.slice(at));
  assert.ok(block, "with a JSON example");
  const got = checkLounge({ conversations: [JSON.parse(block[1])] });
  assert.deepEqual(got.errors, []);
  assert.equal(got.scripts.length, 1);
});

test("the remote copy: worked out from the files on disk, it holds what the remote programs import; the lounge is drawn by this computer's floor only, so neither its file nor chatter.js goes there", () => {
  const read = (f) => {
    try {
      return statSync(join(MOD, f)).isFile() ? readFileSync(join(MOD, f), "utf8") : null;
    } catch {
      return null;
    }
  };
  const { files, missing, outside } = copyFiles(read);
  assert.deepEqual(missing, []);
  assert.deepEqual(outside, []);
  for (const f of ["src/chatter.js", "src/lounge.js", LOUNGE_FILE]) assert.ok(!files.includes(f), f);
  // Every file in the folder is a plain file the floor reads at start, nothing else.
  assert.deepEqual(readdirSync(join(MOD, "lounge")).map((f) => relative(MOD, join(MOD, "lounge", f))), [LOUNGE_FILE]);
});
