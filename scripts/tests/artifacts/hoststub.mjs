// A stand-in for the app's host modules (gpui-kit, gpui-base, herdr), so a view
// module (artifactview.js) can be drawn in node and its element tree read.
// Every export the office's modules import from them exists here: element
// makers give a recorder that keeps each call ({ m, a }) and its children;
// `when(cond, fn)` runs fn only when cond holds, as the real one does; herdr's
// shared() reads globalThis.__shared. Register with registerHostStub() before
// importing the module under test.
import { register } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../mods/office");
const HOSTS = ["gpui-kit", "gpui-base", "herdr"];

// The names imported from each host across the office's code.
export function hostNames() {
  const files = [join(ROOT, "main.js"), ...readdirSync(join(ROOT, "src")).filter((f) => /\.m?js$/.test(f)).map((f) => join(ROOT, "src", f))];
  const names = Object.fromEntries(HOSTS.map((h) => [h, new Set()]));
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*["'](gpui-kit|gpui-base|herdr)["']/g)) {
      for (const part of m[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (name) names[m[2]].add(name);
      }
    }
    for (const m of src.matchAll(/(\w+)\.(\w+)\(/g)) if (m[1] === "herdr" || m[1] === "herdrApi") names.herdr.add(m[2]);
  }
  return names;
}

// The element recorder, shared by every stub module through globalThis.
export function makeRecorder() {
  const el = (kind, args) => {
    const node = { kind, args, calls: [], children: [] };
    const proxy = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "__node") return node;
        if (prop === "then") return undefined;
        return (...a) => {
          if (prop === "when") {
            if (a[0]) a[1](proxy);
            return proxy;
          }
          if (prop === "child") node.children.push(a[0]);
          else if (prop === "children") node.children.push(...(Array.isArray(a[0]) ? a[0] : []));
          else node.calls.push({ m: String(prop), a });
          return proxy;
        };
      },
    });
    return proxy;
  };
  return el;
}

// `herdr`: source text for herdr calls that must answer something, by name
// (e.g. { spaces: "() => []" }); every other herdr call gives null.
export function registerHostStub({ herdr = {} } = {}) {
  globalThis.__el = makeRecorder();
  globalThis.__shared = globalThis.__shared || {};
  const names = hostNames();
  const sources = {};
  for (const h of HOSTS) {
    const lines = [...names[h]].map((n) => {
      if (h === "herdr" && herdr[n]) return `export const ${n} = ${herdr[n]};`;
      if (h === "herdr" && n === "shared") return "export const shared = (k) => globalThis.__shared[k];";
      if (h === "herdr") return `export const ${n} = () => null;`;
      if (n === "TextView") return "export const TextView = { html: (...a) => globalThis.__el('TextView.html', a), markdown: (...a) => globalThis.__el('TextView.markdown', a) };";
      if (/^[A-Z]/.test(n)) return `export const ${n} = new Proxy(function () {}, { get: (_t, p) => (...a) => globalThis.__el('${n}.' + String(p), a), construct: () => ({}) });`;
      return `export const ${n} = (...a) => globalThis.__el('${n}', a);`;
    });
    sources[h] = `${lines.join("\n")}\nexport default {};\n`;
  }
  const hooks = `
const S = ${JSON.stringify(sources)};
export async function resolve(spec, ctx, next) { if (spec in S) return { url: "stub:" + spec, shortCircuit: true }; return next(spec, ctx); }
export async function load(url, ctx, next) { if (url.startsWith("stub:")) return { format: "module", source: S[url.slice(5)], shortCircuit: true }; return next(url, ctx); }
`;
  register(`data:text/javascript,${encodeURIComponent(hooks)}`, pathToFileURL("./"));
}

// Every node under `root` (depth first), and the text children (strings) under it.
export function walk(root, out = []) {
  const n = root && root.__node;
  if (!n) return out;
  out.push(n);
  for (const c of n.children) walk(c, out);
  return out;
}
export const has = (node, m, pred = () => true) => node.calls.some((c) => c.m === m && pred(c.a));
