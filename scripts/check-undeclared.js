// Every name the mods' code reads or assigns must be declared where it is
// used: in its function, block or module, an import, or a global of the
// runtime the file runs in. A name that is not (a variable from another
// function, a typo) is a ReferenceError only when that line runs, and the
// office's handlers catch it: Space settings' Save said "Could not save. Try
// again." for every space because saveSpaceSettings used createSpace's
// artOnly and artGot (v1.6.0).
//
// The parser is the acorn that node itself ships (its REPL uses it), reached
// with --expose-internals, so the check needs nothing installed. This file runs
// itself again with that flag. Scopes are worked out here: var and function
// declarations go to their function (or the module), let, const, class and
// block functions to their block, parameters and a named function
// expression's own name to the function, catch parameters to the catch.
//
//   node scripts/check-undeclared.js    the checker's own cases, then the mods
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(import.meta.url);
const ROOT = join(dirname(HERE), "..");

if (!process.execArgv.includes("--expose-internals")) {
  const r = spawnSync(process.execPath, ["--expose-internals", "--experimental-default-type=module", HERE, ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}

// Node's own acorn is not a public API: a node that moved or dropped it gets a
// clear failure, not a stack trace. The check is written for node 22 (what CI
// runs, and what scripts/test.mjs needs).
const ACORN = "internal/deps/acorn/acorn/dist/acorn";
let acorn;
try {
  acorn = createRequire(import.meta.url)(ACORN);
  if (typeof acorn.parse !== "function") throw new Error("it has no parse()");
} catch (e) {
  console.error(`check-undeclared: this node (${process.version}) has no usable ${ACORN} (${String(e && e.message || e).split("\n")[0]}).`);
  console.error("The check parses with the acorn node ships, reached with --expose-internals. Run it with node 22, or give it another parser.");
  process.exit(1);
}

// Globals every ECMAScript runtime has (QuickJS included).
const ES = [
  "Object", "Function", "Array", "Number", "parseFloat", "parseInt", "Infinity", "NaN", "undefined", "Boolean", "String", "Symbol",
  "Date", "Promise", "RegExp", "Error", "AggregateError", "EvalError", "RangeError", "ReferenceError", "SyntaxError", "TypeError",
  "URIError", "globalThis", "JSON", "Math", "Intl", "ArrayBuffer", "SharedArrayBuffer", "Atomics", "Uint8Array", "Int8Array",
  "Uint16Array", "Int16Array", "Uint32Array", "Int32Array", "Float32Array", "Float64Array", "Uint8ClampedArray", "BigUint64Array",
  "BigInt64Array", "DataView", "Map", "BigInt", "Set", "WeakMap", "WeakSet", "Proxy", "Reflect", "FinalizationRegistry", "WeakRef",
  "decodeURI", "decodeURIComponent", "encodeURI", "encodeURIComponent", "escape", "unescape", "eval", "isFinite", "isNaN",
  "console", "queueMicrotask",
];
// What Herdr's script engine adds (gpui-kit.d.ts declares window, localStorage,
// sessionStorage, fetch and process; URL, Buffer and setTimeout were checked
// with typeof in the app, 0.1.21). TextDecoder, TextEncoder and structuredClone
// are NOT there.
const HERDR = ["window", "localStorage", "sessionStorage", "fetch", "process", "URL", "Buffer", "setTimeout"];
// What node adds, for the files that run in node (the MCP servers, the CLIs).
const NODE = ["process", "Buffer", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
  "URL", "URLSearchParams", "TextEncoder", "TextDecoder", "fetch", "AbortController", "AbortSignal", "structuredClone", "performance",
  "atob", "btoa"];

const FN = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

// The names a binding pattern declares (const { a, b: [c] } = ... declares a and c).
export function patternNames(p, out = []) {
  if (!p) return out;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") for (const q of p.properties) patternNames(q.type === "RestElement" ? q.argument : q.value, out);
  else if (p.type === "ArrayPattern") for (const q of p.elements) patternNames(q, out);
  else if (p.type === "RestElement") patternNames(p.argument, out);
  else if (p.type === "AssignmentPattern") patternNames(p.left, out);
  return out;
}

// The `var` names in a function body or the module, not those of nested functions.
function varNames(node, out = []) {
  if (!node || typeof node.type !== "string") return out;
  if (node.type === "VariableDeclaration" && node.kind === "var") for (const d of node.declarations) patternNames(d.id, out);
  for (const k of Object.keys(node)) {
    if (k === "type" || k === "start" || k === "end" || k === "loc") continue;
    const v = node[k];
    for (const c of Array.isArray(v) ? v : [v]) {
      // Not into functions, nor class bodies (their methods are functions).
      if (c && typeof c.type === "string" && !FN.has(c.type) && c.type !== "ClassDeclaration" && c.type !== "ClassExpression") varNames(c, out);
    }
  }
  return out;
}

const scope = (parent) => ({ parent, names: new Set() });
const resolves = (s, name) => {
  for (let x = s; x; x = x.parent) if (x.names.has(name)) return true;
  return false;
};

// let, const, class and function declarations directly in a list of statements.
function hoistLexical(list, s) {
  for (const st of list || []) {
    const d = st.type === "ExportNamedDeclaration" || st.type === "ExportDefaultDeclaration" ? st.declaration : st;
    if (!d) continue;
    if (d.type === "VariableDeclaration" && d.kind !== "var") for (const v of d.declarations) for (const n of patternNames(v.id)) s.names.add(n);
    if ((d.type === "FunctionDeclaration" || d.type === "ClassDeclaration") && d.id) s.names.add(d.id.name);
    if (st.type === "ImportDeclaration") for (const sp of st.specifiers) s.names.add(sp.local.name);
  }
}

// The names used in `src` that nothing declares: [{ name, line }].
export function undeclared(src, globals) {
  const ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module", locations: true, allowHashBang: true });
  const top = scope({ parent: null, names: new Set(globals) });
  const found = [];
  const ref = (id, s) => {
    if (!resolves(s, id.name)) found.push({ name: id.name, line: id.loc.start.line });
  };
  const module = scope(top);
  for (const n of varNames(ast)) module.names.add(n);
  hoistLexical(ast.body, module);
  const work = ast.body.map((n) => [n, module]).reverse();
  // A pattern that declares: only its defaults and computed keys are read.
  const pattern = (p, s) => {
    if (!p) return;
    if (p.type === "ObjectPattern") for (const q of p.properties) {
      if (q.type === "RestElement") pattern(q.argument, s);
      else { if (q.computed) work.push([q.key, s]); pattern(q.value, s); }
    } else if (p.type === "ArrayPattern") for (const q of p.elements) pattern(q, s);
    else if (p.type === "RestElement") pattern(p.argument, s);
    else if (p.type === "AssignmentPattern") { pattern(p.left, s); work.push([p.right, s]); }
    else if (p.type !== "Identifier") work.push([p, s]);
  };
  const fn = (node, s) => {
    const f = scope(s);
    if (node.type === "FunctionExpression" && node.id) f.names.add(node.id.name);
    if (node.type !== "ArrowFunctionExpression") f.names.add("arguments");
    for (const p of node.params) for (const n of patternNames(p)) f.names.add(n);
    if (node.body.type === "BlockStatement") {
      for (const n of varNames(node.body)) f.names.add(n);
      hoistLexical(node.body.body, f);
      for (let i = node.body.body.length - 1; i >= 0; i--) work.push([node.body.body[i], f]);
    } else work.push([node.body, f]);
    for (const p of node.params) pattern(p, f);
  };
  // Children of a node, in a stack (no recursion through the whole tree).
  const kids = (node, s) => {
    for (const k of Object.keys(node)) {
      if (k === "type" || k === "start" || k === "end" || k === "loc") continue;
      const v = node[k];
      const list = Array.isArray(v) ? v : [v];
      for (let i = list.length - 1; i >= 0; i--) if (list[i] && typeof list[i].type === "string") work.push([list[i], s]);
    }
  };
  while (work.length) {
    const [node, s] = work.pop();
    switch (node.type) {
      case "Identifier": ref(node, s); break;
      case "ImportDeclaration": break;
      case "MetaProperty": break;
      case "LabeledStatement": work.push([node.body, s]); break;
      case "BreakStatement": case "ContinueStatement": break;
      case "MemberExpression": work.push([node.object, s]); if (node.computed) work.push([node.property, s]); break;
      case "Property":
        if (node.computed) work.push([node.key, s]);
        work.push([node.value, s]);
        break;
      case "MethodDefinition": case "PropertyDefinition":
        if (node.computed) work.push([node.key, s]);
        if (node.value) work.push([node.value, s]);
        break;
      case "PrivateIdentifier": break;
      case "ExportNamedDeclaration":
        if (node.declaration) work.push([node.declaration, s]);
        else if (!node.source) for (const sp of node.specifiers) ref(sp.local, s);
        break;
      case "ExportAllDeclaration": break;
      case "VariableDeclaration":
        for (const d of node.declarations) { pattern(d.id, s); if (d.init) work.push([d.init, s]); }
        break;
      case "FunctionDeclaration": case "FunctionExpression": case "ArrowFunctionExpression": fn(node, s); break;
      case "ClassDeclaration": case "ClassExpression": {
        const c = scope(s);
        if (node.id) c.names.add(node.id.name);
        if (node.superClass) work.push([node.superClass, s]);
        work.push([node.body, c]);
        break;
      }
      case "BlockStatement": case "StaticBlock": {
        const b = scope(s);
        hoistLexical(node.body, b);
        for (let i = node.body.length - 1; i >= 0; i--) work.push([node.body[i], b]);
        break;
      }
      case "SwitchStatement": {
        work.push([node.discriminant, s]);
        const b = scope(s);
        hoistLexical(node.cases.flatMap((c) => c.consequent), b);
        for (let i = node.cases.length - 1; i >= 0; i--) work.push([node.cases[i], b]);
        break;
      }
      case "ForStatement": case "ForInStatement": case "ForOfStatement": {
        const b = scope(s);
        const head = node.type === "ForStatement" ? node.init : node.left;
        if (head && head.type === "VariableDeclaration" && head.kind !== "var") for (const d of head.declarations) for (const n of patternNames(d.id)) b.names.add(n);
        kids(node, b);
        break;
      }
      case "CatchClause": {
        const b = scope(s);
        if (node.param) { for (const n of patternNames(node.param)) b.names.add(n); pattern(node.param, b); }
        work.push([node.body, b]);
        break;
      }
      default: kids(node, s);
    }
  }
  return found;
}

// The checker's own cases: what it must catch, and what it must leave alone.
function selfCheck() {
  const bad = (src, names) => {
    const got = undeclared(src, ES).map((f) => f.name).sort();
    if (JSON.stringify(got) !== JSON.stringify([...names].sort())) throw new Error(`expected ${JSON.stringify(names)}, got ${JSON.stringify(got)} for:\n${src}`);
  };
  bad("class A { save() { if (!artOnly) use(artGot.path); } make() { const artOnly = 1, artGot = {}; return [artOnly, artGot]; } }\nfunction use() {}", ["artOnly", "artGot"]);
  bad("export function f() { return g(); }", ["g"]);
  bad("let a = 1; a = b;", ["b"]);
  bad("for (const x of []) {} x;", ["x"]);
  bad("try {} catch (e) {} e;", ["e"]);
  bad("{ const inner = 1; } inner;", ["inner"]);
  bad("import { a } from 'm'; export { a }; export { a as b }; export * from 'n';", []);
  bad("const o = { a: 1, b() { return this.a; }, [Symbol.iterator]: 1 }; o.c.d; const { a: x, ...r } = o; [x, r];", []);
  bad("function f() { return arguments.length + v; var v = 1; } f(); const g = function h(n) { return n ? h(n - 1) : 0; }; g(1);", []);
  bad("function outer() { inner(); function inner() {} } outer(); class C { #p = 1; static s = C; m() { return this.#p; } } new C();", []);
  bad("lbl: for (;;) { break lbl; } switch (1) { case 1: { const k = 1; k; } } (async () => { await 1; })(); function n() { return new.target; } n();", []);
  bad("const f = ({ a = d, [e]: g }) => a + g;", ["d", "e"]);
  bad("x = 1;", ["x"]);
}

// Which files, and in which runtime: the office's view code runs in Herdr's
// script engine; its MCP servers and CLIs (.mjs) in node. src/artifacts.js is
// both: mcp/artifact-core.mjs imports it, and its isText and guessKind (the
// TextDecoder) only run there.
const BOTH = new Set(["office/src/artifacts.js"]);
function targets() {
  const out = [];
  for (const mod of readdirSync(join(ROOT, "mods"))) {
    const dir = join(ROOT, "mods", mod);
    const app = [...ES, ...HERDR];
    if (existsSync(join(dir, "main.js"))) out.push({ file: join(dir, "main.js"), globals: app });
    if (existsSync(join(dir, "src"))) for (const f of readdirSync(join(dir, "src")).sort()) if (f.endsWith(".js")) out.push({ file: join(dir, "src", f), globals: BOTH.has(`${mod}/src/${f}`) ? [...app, ...NODE] : app });
    if (existsSync(join(dir, "mcp"))) for (const f of readdirSync(join(dir, "mcp")).sort()) if (f.endsWith(".mjs")) out.push({ file: join(dir, "mcp", f), globals: [...ES, ...NODE] });
  }
  return out;
}

selfCheck();
const problems = [];
for (const { file, globals } of targets()) {
  for (const f of undeclared(readFileSync(file, "utf8"), globals)) problems.push(`${relative(ROOT, file)}:${f.line}: ${f.name} is not declared here`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} undeclared name(s). Declare them where they are used (or, for a real global of the runtime, add it to the list in scripts/check-undeclared.js).`);
  process.exit(1);
}
console.log(`undeclared ok (${targets().length} files)`);
