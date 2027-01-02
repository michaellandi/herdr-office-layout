// hire-wait.mjs as the program helper_hire starts: it types a new helper's task in once
// the helper is idle. Run against scripts/fake-hc.mjs (through an sh hc that logs each
// call), so these are the spawn-path tests of the typer. Every name here is made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { scratch, script, FAKE_HC, readLog, sleep } from "./fixtures.mjs";

const TYPER = new URL("../../../mods/office/mcp/hire-wait.mjs", import.meta.url).pathname;

// A world: a fake hc folder with the desk ada (t1) and her new helper rev-a (t100).
function world(helper) {
  const box = scratch("hol-hirewait-");
  const hc = `${box.dir}/hc`;
  // Each call is logged once it has been answered, so a test that waits for a call
  // knows the typer already has that answer.
  script(hc, `"${process.execPath}" "${FAKE_HC}" "$@"; rc=$?\necho "$1" >> "${box.dir}/calls.log"\nexit $rc`);
  const terminals = { t1: { name: "ada", created: 1 }, t100: { name: "rev-a", parent: "t1", created: 2, ...helper } };
  writeFileSync(`${box.dir}/docs.json`, JSON.stringify({}));
  const env = { ...process.env, HC_BIN: hc, FAKE_HC_DIR: box.dir, FAKE_HC_TERMINALS: JSON.stringify(terminals) };
  for (const k of ["OFFICE_HIRE_TASK", "OFFICE_HIRE_THREAD", "OFFICE_HIRE_FROM", "OFFICE_HIRE_NAME", "OFFICE_HIRE_WAIT_MS", "HC_TERMINAL_ID", "OFFICE_HC_TRANSPORT"]) delete env[k];
  const calls = () => (existsSync(`${box.dir}/calls.log`) ? readFileSync(`${box.dir}/calls.log`, "utf8").split("\n").filter(Boolean) : []);
  // The typer as helper_hire starts it; resolves with its exit code.
  const run = (extra = {}) => {
    const p = spawn(process.execPath, ["--no-warnings", TYPER, "t100"], { env: { ...env, ...extra }, stdio: "ignore" });
    return { done: new Promise((r) => p.on("exit", (code) => r(code))), kill: () => p.kill() };
  };
  return { dir: box.dir, calls, run, sent: () => readLog(`${box.dir}/sent.log`), docs: () => JSON.parse(readFileSync(`${box.dir}/docs.json`, "utf8")), cleanup: box.cleanup };
}

test("hire-wait: with no task it ends at once and asks hc nothing", async (t) => {
  const w = world({ status: "idle" });
  t.after(w.cleanup);
  assert.equal(await w.run().done, 0);
  assert.deepEqual(w.calls(), []);
  assert.deepEqual(w.sent(), []);
});

test("hire-wait: a helper still working is waited for, then its task is typed in once", async (t) => {
  // The status as an object, the way hc reports it; and no OFFICE_HIRE_WAIT_MS, so the brief's own 90 s window.
  const w = world({ status: { state: "working" } });
  t.after(w.cleanup);
  const typer = w.run({ OFFICE_HIRE_TASK: "Review src/cache.ts.\n" });
  t.after(() => typer.kill());
  // Turn it idle only after the typer has its first answer (working), so it always takes the wait.
  while (!w.calls().includes("get")) await sleep(20);
  assert.deepEqual(w.sent(), [], "nothing is typed into a working helper");
  const changed = { t100: { name: "rev-a", parent: "t1", created: 2, status: { state: "idle" } } };
  writeFileSync(`${w.dir}/terminals.json`, JSON.stringify(changed));
  assert.equal(await typer.done, 0);
  assert.ok(w.calls().filter((c) => c === "get").length >= 2, "it looked again after waiting");
  assert.deepEqual(w.sent().map((s) => s.to), ["t100"]);
  assert.match(w.sent()[0].text, /^Review src\/cache\.ts\.\n/);
});

test("hire-wait: a helper that already exited gets a note in its thread, named by address when it has no name", async (t) => {
  const w = world({ state: "finished", exit_code: 127, screen: "env: node: No such file or directory" });
  t.after(w.cleanup);
  const thread = { id: "th-hirewait1", topic: "ada's team", from: "t1", members: ["t1", "t100"], created: 1000, messages: [] };
  writeFileSync(`${w.dir}/docs.json`, JSON.stringify({ "office.thread.th-hirewait1": { value: thread, version: 1 } }));
  assert.equal(await w.run({ OFFICE_HIRE_TASK: "x\n", OFFICE_HIRE_THREAD: "th-hirewait1", OFFICE_HIRE_FROM: "t1" }).done, 0);
  assert.deepEqual(w.sent(), [], "nothing is typed into a helper that is gone");
  const notes = w.docs()["office.thread.th-hirewait1"].value.messages.filter((m) => m.kind === "note");
  assert.equal(notes.length, 1);
  assert.match(notes[0].text, /t100/, "no OFFICE_HIRE_NAME: the note names the address");
});

test("hire-wait: answers from hc it cannot read are asked again, and the task still goes in", async (t) => {
  // hc whose first two gets print something else (a core mid-restart, a read
  // caught halfway), then answer: the helper is idle and gets its task.
  const w = world({ status: "idle" });
  t.after(w.cleanup);
  const odd = `${w.dir}/hc-odd`;
  script(odd, `if [ "$1" = get ]; then n=$(cat "${w.dir}/odd.n" 2>/dev/null || echo 0); echo $((n+1)) > "${w.dir}/odd.n"; if [ "$n" -lt 2 ]; then echo "hc: starting"; exit 0; fi; fi\nexec "${process.execPath}" "${FAKE_HC}" "$@"`);
  assert.equal(await w.run({ HC_BIN: odd, OFFICE_HIRE_TASK: "Review src/cache.ts.\n", OFFICE_HIRE_THREAD: "th-hirewait2", OFFICE_HIRE_FROM: "t1" }).done, 0);
  assert.deepEqual(w.sent().map((x) => x.to), ["t100"], "typed once hc answered");
  assert.equal(readFileSync(`${w.dir}/odd.n`, "utf8").trim(), "3", "asked three times");
  assert.equal(w.docs()["office.thread.th-hirewait2"], undefined, "no note: it never said the helper was gone");
});

test("hire-wait: a terminal hc does not know is gone: one note, nothing typed", async (t) => {
  const w = world({ status: "idle" });
  t.after(w.cleanup);
  const thread = { id: "th-hirewait3", topic: "ada's team", from: "t1", members: ["t1", "t100"], created: 1000, messages: [] };
  writeFileSync(`${w.dir}/docs.json`, JSON.stringify({ "office.thread.th-hirewait3": { value: thread, version: 1 } }));
  const p = spawn(process.execPath, ["--no-warnings", TYPER, "t404"], { env: { ...process.env, HC_BIN: `${w.dir}/hc`, FAKE_HC_DIR: w.dir, FAKE_HC_TERMINALS: JSON.stringify({ t1: { name: "ada", created: 1 } }), OFFICE_HIRE_TASK: "x\n", OFFICE_HIRE_THREAD: "th-hirewait3", OFFICE_HIRE_FROM: "t1", OFFICE_HIRE_NAME: "rev-b", OFFICE_HC_TRANSPORT: "" }, stdio: "ignore" });
  assert.equal(await new Promise((r) => p.on("exit", r)), 0);
  assert.deepEqual(w.sent(), []);
  assert.equal(w.docs()["office.thread.th-hirewait3"].value.messages.filter((m) => m.kind === "note").length, 1);
});

test("hire-wait: no readable answer for the whole window: nothing typed, no note", async (t) => {
  const w = world({ status: "idle" });
  t.after(w.cleanup);
  const odd = `${w.dir}/hc-odd`;
  script(odd, `if [ "$1" = get ]; then echo "hc: starting"; exit 0; fi\nexec "${process.execPath}" "${FAKE_HC}" "$@"`);
  assert.equal(await w.run({ HC_BIN: odd, OFFICE_HIRE_TASK: "x\n", OFFICE_HIRE_THREAD: "th-hirewait4", OFFICE_HIRE_FROM: "t1", OFFICE_HIRE_WAIT_MS: "2000" }).done, 0);
  assert.deepEqual(w.sent(), []);
  assert.equal(w.docs()["office.thread.th-hirewait4"], undefined);
});
