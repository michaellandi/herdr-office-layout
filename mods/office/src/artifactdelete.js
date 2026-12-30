// The person deleting an artifact from the Artifacts view. The same path as
// artifact_delete: office-say artifact rm, run as "you" (the person may delete
// any artifact the office shows; the not_author rule is for agents). Files go,
// a tombstone is left, and the list, badge and chips follow from the index.
// An artifact on another machine is deleted on that machine, through that
// machine's office-say, and its cached copy here (artifactfetch.js) is dropped.
// Pure but for the `run` it is given:
//   run(command, args, { on, timeout }) -> { code, stdout, stderr }   (rejects when it cannot start)

import { REMOTE_ROOT, cachePaths, REMOVE } from "./artifactfetch.js";

// What the confirm offers: one version is only offered when the artifact has
// more than one that is still there, and a link has no versions.
// [{ id: "version" | "all" | "delete", label, version? }].
export function deleteChoices(art) {
  if (!art) return [{ id: "delete", label: "Delete" }];
  const live = (art.versions || []).filter((v) => !v.pruned);
  if (art.kind === "link" || live.length < 2) return [{ id: "delete", label: "Delete" }];
  return [{ id: "version", label: "This version", version: null }, { id: "all", label: "All versions" }];
}

// The choice with the shown version's number in its words: "This version (v2)".
export const choiceLabel = (choice, shown) => (choice.id === "version" && shown ? `This version (v${shown})` : choice.label);

// The arguments for office-say (after its path).
export function deleteArgs({ id, scope, version }) {
  return ["artifact", "rm", String(id), ...(scope === "version" && Number.isInteger(version) ? ["--version", String(version)] : []), "--from", "you"];
}

export function failureWords(kind, machine, detail = "") {
  const where = machine || "that machine";
  return {
    unreachable: `Can't reach ${where} right now, so nothing was deleted. Check that it is connected, then try again.`,
    no_tools: `The office is not set up on ${where} (its office-say is missing), so nothing was deleted.`,
    gone: "It is already gone.",
    failed: `Could not delete it${machine ? ` on ${machine}` : ""}${detail ? ` (${detail})` : ""}. Nothing else was changed.`,
  }[kind] || "Could not delete it.";
}

const firstLine = (s) => String(s || "").trim().split("\n")[0].replace(/^office-say:\s*/, "").slice(0, 140);

// A result of office-say, or the reason it could not run, as { ok } or { error: { kind, message } }.
export function classifyDelete(r, machine) {
  if (r && r.code === 0) return { ok: true };
  const err = `${(r && r.stderr) || ""}\n${(r && r.stdout) || ""}`;
  if (!r || r.code === 4 || /machine_unknown|machine_unreachable|unreachable|not connected/i.test(err)) return { error: { kind: "unreachable", message: failureWords("unreachable", machine) } };
  if (r.code === 127 || /not found|No such file/i.test(err) && !/artifact/i.test(err)) return { error: { kind: "no_tools", message: failureWords("no_tools", machine) } };
  if (/unknown_artifact|no artifact .* that you can see/i.test(err)) return { error: { kind: "gone", message: failureWords("gone", machine) } };
  return { error: { kind: "failed", message: failureWords("failed", machine, firstLine(r.stderr || r.stdout)) } };
}

// The folders of the cached copies of an artifact from another machine: the
// versions asked about (or every one the document lists).
export function cacheDirs(machine, art, scope, version) {
  if (!machine || !art) return [];
  const list = (art.versions || []).filter((v) => scope !== "version" || v.n === version);
  return list.map((v) => cachePaths(machine, art.id, v.n, v.name)).filter(Boolean).map((p) => p.dir);
}

// Delete: on this computer with its own office-say, or on `machine` with that
// machine's (`say` is its path there). `drop` runs a shell script in the app
// home to remove cached copies (the same `run`, with the app home as cwd).
// Resolves { ok: true } or { error }; nothing is dropped here unless the
// deletion worked.
export async function deleteArtifact({ run, runHere = run, machine = null, say, art, scope = "all", version = null }) {
  if (!say) return { error: { kind: "no_tools", message: failureWords("no_tools", machine) } };
  const args = deleteArgs({ id: art.id, scope, version });
  let r = null;
  try {
    r = await run("sh", [say, ...args], { ...(machine ? { on: machine } : {}), timeout: 30_000 });
  } catch {
    return { error: { kind: "unreachable", message: failureWords("unreachable", machine) } };
  }
  const got = classifyDelete(r, machine);
  // Already gone is the result that was wanted: the cached copies still go.
  const done = got.ok || (got.error && got.error.kind === "gone");
  if (!done) return got;
  const dirs = cacheDirs(machine, art, scope, version);
  if (dirs.length) await runHere("sh", ["-c", REMOVE, "x", ...dirs], { timeout: 30_000 }).catch(() => null);
  return got.ok ? { ok: true } : { ok: true, already: true };
}

// The folders a picture shown from the app home was copied to (main.js pictureFor): data/office-view/<id>-v<n>.<ext>.
export const viewCopyGlob = (id) => `${"data/office-view"}/${String(id).replace(/[^A-Za-z0-9._-]/g, "")}-v*`;

export { REMOTE_ROOT };
