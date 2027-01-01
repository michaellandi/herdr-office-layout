# Testing

Everything here runs with node 22 and nothing else: no npm, no dependencies, no Herdr app. Checks that need a live Herdr core or app are the `scripts/sim-*.sh` scripts and `herdr-app check`, which stay local steps.

## Run

```sh
node scripts/test.mjs                    # syntax, every scripts/check-*, then scripts/tests/
node scripts/test.mjs --coverage         # the same, plus a per-module coverage table
node scripts/test.mjs --update-coverage  # as --coverage, then raises the minimums
node scripts/test.mjs --only=threads     # while you work: syntax, then only the matching checks and test files
```

`scripts/test.mjs` does what CI does (`.github/workflows/check.yml` runs `node scripts/test.mjs --coverage`):

1. `node --check` on every `.js` and `.mjs` under `mods/`, in subfolders too (`mods/office/src/`, `mods/office/mcp/`), but not in a theme's folder.
2. Every `scripts/check-*` file, each the way it has always run: a `.sh` with `sh`, a file that imports `node:test` with `node --test`, any other with `node --experimental-default-type=module`. A new `scripts/check-*` file is picked up by itself.
3. `node --test` over every `scripts/tests/**/*.test.mjs`, then the draw tests (`*.draw.test.mjs`) in a pass of their own.

Steps 2 and 3 run at the same time: the checks start beside the suite, and each check's output is printed in one piece, in file order, when the suite is done. Every step prints how long it took, and the run ends with its total.

With `--coverage`, the node checks and the suite run once together under `--experimental-test-coverage`. The table lists every module in `mods/`, with its line and branch coverage, its minimum from `scripts/tests/coverage.json`, and **FAIL** on a module under its minimum. A module that no test loads reads **not loaded** (the views that import Herdr's `herdr` module cannot load in plain node). In CI the table also goes in the job summary.

A branch minimum allows one branch of slack in the total found, never in the branches hit. When node merges coverage from several processes (tests that spawn office-say or the MCP server), it sometimes counts one uncovered range as two, so the same run can read 86 of 111 or 86 of 112.

Draw tests (`*.draw.test.mjs`) draw the floor, the card or the Agent Graph and run outside coverage, because drawing runs many functions of `src/draw.js` and `src/graph.js` once each, which lowers their branch percent as it proves more (the runner's tests fail a test that draws without that name).

The minimums only go up. `--update-coverage` raises each one to what was measured, rounded down to one decimal, and never lowers one; commit the changed `coverage.json` with the tests that raised it. A new module has no minimum, so the suite fails until it gets one; `--update-coverage` starts it at 0 before the run and raises it to what was measured. If a change really has to lower one (a module split in two, say), edit the number by hand and say why in the commit.

## Iterating

A whole run takes about 3 to 5 minutes on a busy laptop. Its floor is the slowest test file (`scripts/tests/hire/helpers.test.mjs`, about 2 minutes alone), because files run in parallel but the tests in one file run one after another. Most of the time goes to spawning the fake `hc`: every core call in `office-core` starts a node process, about 40 ms on an idle machine and several times that under load.

While you work, run only what you touch, then the whole thing once before a PR (CI runs `--coverage`, which is always whole):

```sh
node scripts/test.mjs --only=threads                      # the syntax pass, then checks and test files whose path contains "threads"
node scripts/test.mjs --only=check-mcp --only=artifacts   # repeat --only to add more
node scripts/test.mjs                                     # the whole run, before a PR
```

`--only` cannot go with `--coverage`: the minimums are judged against the whole suite. Load on the machine matters as much as the suite: with a load average over 50 on 10 cores every number above roughly doubles, so compare times taken at a similar load (`uptime`).

The same by hand, one area or one file:

```sh
node --test --experimental-default-type=module 'scripts/tests/threads/*.test.mjs'
node --test --experimental-default-type=module scripts/tests/runner/hygiene.test.mjs
node --test --experimental-default-type=module --experimental-test-coverage 'scripts/tests/threads/*.test.mjs'
```

Quote the glob. A bare folder (`scripts/tests/`) does not work: node 22 tries to import it as one module and fails with `ERR_UNSUPPORTED_DIR_IMPORT`.

Node 23 and later reject `--experimental-default-type=module`, and `scripts/test.mjs` says so and stops.

## Layout

| Where | What |
| --- | --- |
| `scripts/check-*.js`, `scripts/check-install.sh` | the older checks. They stay as they are; add new tests beside them, in `scripts/tests/`. |
| `scripts/tests/AREA/*.test.mjs` | the suite, one folder per area: `runner`, `threads`, `hire`, `floor` |
| `scripts/tests/AREA/fixtures.mjs` | that area's fixtures. Areas do not share a fixtures file. |
| `scripts/tests/coverage.json` | the per-module minimums |
| `scripts/fake-hc.mjs` | a stand-in for `hc` that keeps documents, labels and sends in a JSON file |

`scripts/tests/runner/hygiene.test.mjs` guards the whole tree. It fails when a tracked file has an absolute home path other than `/Users/you` or `/home/you`, an email outside `example.com` or GitHub's noreply addresses, something shaped like an AWS, GitHub or Slack key, or a private key block; when a tracked PNG has `tEXt`, `iTXt`, `zTXt` or `eXIf` chunks; when a mod file does not parse; when a shipped theme's `theme.json` is invalid, drops a key, or lists a picture that is not in its folder; when a layout is invalid or names a mod that does not exist; and when `mods/office/mod.json`'s version is not the changelog's top release. A few placeholders in the older check files are allowed by name, in the file they are in; use `/Users/you` in anything new.

## The fake hc, in process and spawned

`scripts/fake-hc.mjs` is one implementation used two ways: run as a program (an `hc` on `HC_BIN`), or called as `fakeHc(argv, { input, env })` in the test's own process. Its state is the files in `FAKE_HC_DIR`, so both ways see the same core.

- Tests that drive `office-core` in their own process give it an in-process transport (`setTransport`): `await inProcess()` in the threads and artifacts tests, and `hire/helpers.test.mjs` sets its own.
- **Test hook, for this suite only:** `OFFICE_HC_TRANSPORT`. A spawned office-say or MCP server has no test process to hand it a function, so `office-core` reads this variable once at start. It must be the absolute path of a `.mjs` file whose default export is a transport (`scripts/fake-hc.mjs`, or `scripts/tests/threads/hc-hook.mjs`, which also keeps the wrapper's `calls.log` and `FAKE_HC_MODE` misbehaviours). Unset or empty, nothing is loaded and nothing changes. Set but unusable (relative, not `.mjs`, missing, throws, no default function), the process exits 2 with the reason; it never falls back to spawning `hc`. It is not a setting for an install and is not in the user docs.
- The threads and artifacts fixtures set it for every child; `check-mcp.js` sets it in `envFor`. A test that must take the real spawn path leaves it out (`{ OFFICE_HC_TRANSPORT: undefined }` in the fixtures, `''` in `check-mcp.js`). These stay on the real path: say-cli "through the launcher with HC_BIN set", threads/mcp "initialize in an office", artifacts/mcp "put, list, get and delete as a model uses them", check-mcp "office-say still works over the shared module", every `FAKE_HC_MODE` misbehaviour, the hire task typer and the detached send.
- `threads/hc-hook.test.mjs` checks the hook itself: unset loads nothing, set loads once and answers every call, unusable exits with the reason.

## Conventions

- Use `node:test` and `node:assert/strict` only.
- Each file passes on its own, in any order, and in parallel with the others (`node --test` runs files at the same time).
- Tests are hermetic: no network, no real `hc` core, no real Herdr app, no real `~/.kiro`, `~/.claude` or `~/.config/herdr-app`. Use `scripts/fake-hc.mjs`, temporary folders from `fs.mkdtemp` under `os.tmpdir()`, and stubs. Remove every temporary folder (`t.after(() => rmSync(dir, { recursive: true, force: true }))`). A test that needs a live core belongs in a `scripts/sim-*.sh` script.
- Do not change product code (`mods/`, `layouts/`) to make a test pass. A test that finds a bug stays, marked `{ todo: "bug: what is wrong, and where" }`, so the suite stays green and the bug stays visible in every run's `# todo` count.
- Test behaviour: edge cases, refusals, upgrade paths from older stored data, malformed input, limits and sizes, clock changes, empty and very large inputs, and what README.md and docs/details.md promise.

## Fake data only

Every name, path and id in a test is invented. Never copy anything from a real machine into a fixture: no real user names, host or machine names, paths under a real home, thread ids, terminal addresses from a real core, tokens, account ids, or company or product names. Do not read a real core, real threads or a real app home to build fixtures.

| Kind | Use |
| --- | --- |
| agents | Ada, Bo, Cass, Dev, Ede, Fen, Gus, lead, api, docs, scout |
| spaces | harbor, lighthouse, web, api, builds |
| machine | studio |
| home folders | `/Users/you`, `/home/you` |
| URLs and emails | `example.com`, `someone@example.com` |
| thread ids | made up: `th-test0001`, `th-test0002`, ... |
| session ids | fake UUIDs, such as `00000000-0000-4000-8000-000000000001` |

A test that must check that a secret is caught builds the secret's shape from pieces at runtime (see `SHAPES` in `scripts/tests/runner/fixtures.mjs`), so the source never holds one.

Before you commit, look through your diff for absolute home paths other than `/Users/you` and `/home/you`, emails other than `example.com` and noreply, key or token shapes, private key blocks, and 12-digit numbers. The hygiene test catches most of these, but not 12-digit numbers or names. Screenshots go through the same PNG check: strip metadata before you add one.

## Add a test

1. Pick the area folder, or make one if none fits, and add `scripts/tests/AREA/NAME.test.mjs`:

   ```js
   import { test } from "node:test";
   import assert from "node:assert/strict";
   import { matches } from "../../../mods/office/src/filter.js";

   test("the filter matches a cast name", () => {
     assert.equal(matches({ name: "Ada" }, "ad"), true);
   });
   ```

2. Shared helpers for that area go in its `fixtures.mjs`.
3. Run the file on its own, then `node scripts/test.mjs --coverage`.
4. If coverage went up, `node scripts/test.mjs --update-coverage` and commit `scripts/tests/coverage.json` with the test.
