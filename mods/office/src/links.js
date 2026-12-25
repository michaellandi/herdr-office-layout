// Links in message text: find http and https URLs, leave trailing punctuation
// out of them, and only ever hand an http(s) URL to the OS. Pure.

const URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const TRAIL = /[.,;:!?'"]$/;
const PAIRS = { ")": "(", "]": "[", "}": "{" };

function count(s, ch) {
  let n = 0;
  for (const c of s) if (c === ch) n += 1;
  return n;
}

// The URL without trailing . , ; : ! ? and quotes, and without a closing
// bracket that has no opening one inside the URL.
function trimUrl(raw) {
  let url = raw;
  for (;;) {
    if (TRAIL.test(url)) {
      url = url.slice(0, -1);
      continue;
    }
    const last = url[url.length - 1];
    if (PAIRS[last] && count(url, last) > count(url, PAIRS[last])) {
      url = url.slice(0, -1);
      continue;
    }
    return url;
  }
}

// The URL as the OS may open it, or null: http or https only.
export function openableUrl(text) {
  const s = String(text || "").trim();
  if (!/^https?:\/\/\S+$/i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? s : null;
  } catch {
    return null;
  }
}

// [{ text }, { text, url }, ...] in order, covering the whole input.
export function splitLinks(input) {
  const text = String(input ?? "");
  const out = [];
  let at = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (!openableUrl(url)) continue;
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ text: url, url });
    at = m.index + url.length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

// The command that opens a URL on a platform ("macos", "linux", "windows"), as
// [program, args], or null for a URL that is not http(s).
export function openCommand(url, platform) {
  const safe = openableUrl(url);
  if (!safe) return null;
  if (platform === "windows") return ["rundll32", ["url.dll,FileProtocolHandler", safe]];
  if (platform === "linux") return ["xdg-open", [safe]];
  return ["open", [safe]];
}
