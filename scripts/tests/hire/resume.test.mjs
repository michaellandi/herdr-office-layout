import { test } from "node:test";
import assert from "node:assert/strict";
import { withResume, isWrapped, resumePath, RESUME_SCRIPT } from "../../../mods/office/src/resume.js";

const HOME = "/Users/you/.config/herdr-app";
const W = ["sh", `${HOME}/mods/office/claude-resume`];

test("resumePath joins the app home and the wrapper, ignoring trailing slashes", () => {
  assert.equal(resumePath(HOME), `${HOME}/mods/office/claude-resume`);
  assert.equal(resumePath(`${HOME}///`), `${HOME}/mods/office/claude-resume`);
  assert.equal(resumePath(""), "/mods/office/claude-resume");
  assert.equal(resumePath(undefined), "/mods/office/claude-resume");
  assert.equal(RESUME_SCRIPT, "claude-resume");
});

test("withResume wraps a Claude command and keeps every argument", () => {
  assert.deepEqual(withResume(["claude"], { appHome: HOME }), [...W, "claude"]);
  assert.deepEqual(withResume(["claude", "--model", "x"], { appHome: HOME }), [...W, "claude", "--model", "x"]);
  assert.deepEqual(withResume(["/home/you/bin/claude", "chat"], { appHome: HOME }), [...W, "/home/you/bin/claude", "chat"]);
});

test("withResume leaves other agents, remote hires and a missing home alone", () => {
  assert.deepEqual(withResume(["kiro-cli"], { appHome: HOME }), ["kiro-cli"]);
  assert.deepEqual(withResume(["claude-code"], { appHome: HOME }), ["claude-code"], "the program name must be exactly claude");
  assert.deepEqual(withResume(["claude"], { appHome: HOME, remote: true }), ["claude"]);
  assert.deepEqual(withResume(["claude"], { appHome: "" }), ["claude"]);
  assert.deepEqual(withResume(["claude"]), ["claude"]);
  assert.deepEqual(withResume([], { appHome: HOME }), []);
  assert.deepEqual(withResume(null, { appHome: HOME }), []);
  assert.deepEqual(withResume("claude", { appHome: HOME }), []);
});

test("withResume leaves a command alone when it already names a session or runs once", () => {
  for (const flag of ["-c", "--continue", "-r", "--resume", "--session-id", "--fork-session", "-p", "--print"]) {
    assert.deepEqual(withResume(["claude", flag], { appHome: HOME }), ["claude", flag], flag);
  }
  assert.deepEqual(withResume(["claude", "--resume=abc"], { appHome: HOME }), ["claude", "--resume=abc"]);
  assert.deepEqual(withResume(["claude", "--session-id=abc"], { appHome: HOME }), ["claude", "--session-id=abc"]);
  assert.deepEqual(withResume(["claude", "--print=x"], { appHome: HOME }), ["claude", "--print=x"]);
  // A flag that only looks similar does not count.
  assert.deepEqual(withResume(["claude", "--resumeX"], { appHome: HOME }), [...W, "claude", "--resumeX"]);
  assert.deepEqual(withResume(["claude", "-cp"], { appHome: HOME }), [...W, "claude", "-cp"]);
  assert.deepEqual(withResume(["claude", "-x=-p"], { appHome: HOME }), [...W, "claude", "-x=-p"], "only long options take =");
});

test("withResume's flag only counts after the program, and arguments are stringified", () => {
  assert.deepEqual(withResume(["claude", 5], { appHome: HOME }), [...W, "claude", "5"]);
  assert.deepEqual(withResume([7], { appHome: HOME }), ["7"]);
});

test("isWrapped recognises the wrapper's argv only", () => {
  assert.equal(isWrapped(withResume(["claude"], { appHome: HOME })), true);
  assert.equal(isWrapped(["sh", "/anywhere/claude-resume", "claude"]), true);
  assert.equal(isWrapped(["sh", "/anywhere/other", "claude"]), false);
  assert.equal(isWrapped(["bash", "/x/claude-resume"]), false);
  assert.equal(isWrapped(["claude"]), false);
  assert.equal(isWrapped([]), false);
  assert.equal(isWrapped(null), false);
  assert.equal(isWrapped("sh"), false);
});
