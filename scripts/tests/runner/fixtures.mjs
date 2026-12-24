// Fixtures for the runner area (scripts/tests/runner/). Everything here is
// invented: no real names, paths, ids or keys. Shapes that a hygiene scanner
// must catch are built at runtime from pieces, so this file never holds one.
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

// A temp folder that is removed when the test ends: t.after(cleanup).
export function tempDir(t, prefix = "office-runner-") {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Write files into a folder: { "a/b.txt": "text" }.
export function writeTree(dir, files) {
  for (const [name, body] of Object.entries(files)) {
    const p = join(dir, name);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
  }
}

// --- PNG -------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function pngChunk(type, data = Buffer.alloc(0)) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
  return Buffer.concat([head, data, crc]);
}

// A 1x1 PNG with any extra chunks put before IDAT: makePng([["tEXt", "Comment\0hi"]]).
export function makePng(extra = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; ihdr[9] = 0;
  const idat = Buffer.from([0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", ihdr),
    ...extra.map(([type, data]) => pngChunk(type, Buffer.from(data, "latin1"))),
    pngChunk("IDAT", idat),
    pngChunk("IEND"),
  ]);
}

// --- Shapes the scanner must catch, built from pieces ------------------------

const j = (...parts) => parts.join("");
export const SHAPES = {
  homeMac: j("/Us", "ers/", "zed-quill", "/notes.txt"),
  homeLinux: j("/ho", "me/", "zed-quill", "/notes.txt"),
  homeWindows: j("C:", "\\", "Us", "ers", "\\", "zed-quill", "\\notes.txt"),
  email: j("zed", "@", "quill-mail", ".test"),
  awsKey: j("AK", "IA", "Q".repeat(16)),
  githubToken: j("gh", "p_", "a1B2".repeat(9)),
  githubPat: j("github", "_pat_", "a1B2c3".repeat(11)),
  slackToken: j("xo", "xb-", "1234567890-abcdefghij"),
  slackWebhook: j("hooks.", "slack.com/services/", "TQQQQ", "/BQQQQ", "/aaaabbbbcccc"),
  privateKey: j("-----BEGIN ", "OPENSSH ", "PRIVATE ", "KEY-----"),
  privateKeyPlain: j("-----BEGIN ", "PRIVATE ", "KEY-----"),
};

// Look-alikes the scanner must leave alone.
export const SAFE = [
  "/Users/you/projects/harbor",
  "/home/you/.config/herdr-app",
  '"$T/home/layouts/office.json"',
  "${T}/home/mods",
  "~/Users/notes is text on a screen, not a path",
  "https://example.com/home/page",
  "someone@example.com",
  "12345+someone@users.noreply.github.com",
  "@docs and @api-2 are mentions",
  "git@github.com:someone/harbor.git",
  "ssh://git@github.com/someone/harbor",
  "import x from '@scope/pkg'",
  "AKIA is just a word here",
  "ghp_ too short",
  "-----BEGIN PUBLIC KEY-----",
];
