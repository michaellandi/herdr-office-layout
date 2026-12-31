// The threads tests' hc transport, for office-core's OFFICE_HC_TRANSPORT test
// hook (a spawned office-say or MCP server loads this file) and for tests that
// drive office-core in their own process (fixtures.mjs inProcess). It answers
// with scripts/fake-hc.mjs as a function and logs calls.log, as the hc wrapper
// in fixtures.mjs does. A misbehaviour (FAKE_HC_MODE) lives in that wrapper, so
// a call made in a mode goes the spawned way, through the wrapper.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fakeHc } from "../../fake-hc.mjs";

export function transportVia(wrapper) {
  return (args, opts = {}) => {
    if (process.env.FAKE_HC_MODE) return spawnSync(wrapper(), args, { encoding: "utf8", ...opts });
    const dir = process.env.FAKE_HC_DIR;
    if (dir && existsSync(dir)) appendFileSync(join(dir, "calls.log"), `${args[0]}\n`);
    const r = fakeHc(args, { input: opts.input ?? "", env: process.env });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
}

// As the hook in a spawned child: its wrapper is the HC_BIN it was given.
export default transportVia(() => process.env.HC_BIN);
