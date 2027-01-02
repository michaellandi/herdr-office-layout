// The Threads MCP server (mods/office/mcp/office-mcp.mjs) and office-say, both over the
// shared office-core.mjs, against a fake `hc` (scripts/fake-hc.mjs) so no Herdr is needed.
// The server is spoken to as a client would: raw JSON-RPC, one message per line.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, chmodSync, readFileSync, writeFileSync, existsSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { mcpInstructions } from '../mods/office/src/steering.js';
import { effectiveAll, treeBudget, setLimitSource } from '../mods/office/src/permissions.js';
import { hirePlan } from '../mods/office/src/hire.js';
import { settingsValue, machineSettings, DOC_NAME } from '../mods/office/src/settingsdoc.js';

// office.settings as the floor writes it (mirrorSettings), from the shared values it would read.
const settingsDoc = (shared, grants) => ({ value: settingsValue((n) => shared[n], grants), version: 1 });

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
// OFFICE_MODS: another copy of the files to test (such as a remote install), and
// OFFICE_NODE: the node that runs the server and office-say (such as an older one, for the
// version the remote install needs); the stand-in hc keeps the node on PATH.
const MODS = process.env.OFFICE_MODS || here('../mods/office');
const NODE = process.env.OFFICE_NODE || process.execPath;
const SERVER = `${MODS}/mcp/office-mcp.mjs`;
const SAY = `${MODS}/mcp/office-say.mjs`;
const LAUNCHER = `${MODS}/office-say`;
const FAKE = here('./fake-hc.mjs');
const TERMINALS = {
  t1: { name: 'lead' },
  t2: { name: 'alice', parent: 't1' },
  t3: { name: 'docs', parent: 't1' },
  t5: { name: 'loner', talk: 'off' },
};

let dir;
// HERDR_APP_HOME is always a throwaway folder; every core document name asked for is logged to FAKE_HC_DOCLOG.
// OFFICE_HC_TRANSPORT (a test hook, docs/testing.md): each child answers hc with fake-hc.mjs in its own process.
const envFor = (me, extra = {}) => ({ ...process.env, HC_BIN: FAKE, OFFICE_HC_TRANSPORT: FAKE, FAKE_HC_DIR: dir, FAKE_HC_DOCLOG: `${dir}/docnames.log`, FAKE_HC_TERMINALS: JSON.stringify(TERMINALS), HERDR_APP_HOME: `${dir}/app-home`, HC_TERMINAL_ID: me, ...extra });
const sent = () => (existsSync(`${dir}/sent.log`) ? readFileSync(`${dir}/sent.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const settle = async (n) => { for (let i = 0; i < 100 && sent().length < n; i += 1) await new Promise((r) => setTimeout(r, 20)); };

// A client for one server process.
// A test's fake core folder, removed once nothing writes to it any more. Each
// hire (one `hc run` in runs.log) starts a task waiter (hire-wait.mjs) that
// goes on calling hc, and so writing into the folder, after the hire returns;
// fake-hc logs each waiter's pid in waiters.log. So wait until there is a
// waiter for every hire and all of them have exited, then remove it. The one
// bound is for a waiter that never starts: 60 s, as the helpers tests use.
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const linesOf = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : []);
async function removeCore(own) {
  const t0 = Date.now();
  for (;;) {
    const hires = linesOf(`${own}/runs.log`).length;
    const pids = [...new Set(linesOf(`${own}/waiters.log`).map(Number))];
    if (pids.length >= hires && !pids.some(alive)) break;
    if (Date.now() - t0 > 60000) assert.fail(`${own}: ${hires} hire(s), ${pids.length} task waiter(s) seen, ${pids.filter(alive).length} still running after 60 s`);
    await new Promise((r) => setTimeout(r, 50));
  }
  rmSync(own, { recursive: true, force: true });
}

function client(me, extra) {
  const p = spawn(NODE, ['--no-warnings', SERVER], { env: envFor(me, extra), stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiting.get(msg.id)?.(msg);
    }
  });
  let n = 0;
  const request = (method, params) => new Promise((resolve) => {
    n += 1;
    waiting.set(n, resolve);
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
  });
  const call = async (name, args) => (await request('tools/call', { name, arguments: args })).result;
  return { p, request, call, raw: (s) => p.stdin.write(s), close: () => p.kill() };
}

const data = (r) => r.structuredContent;
const say = (me, ...args) => {
  const opts = typeof args.at(-1) === 'object' ? args.pop() : {};
  return spawnSync(NODE, ['--no-warnings', SAY, ...args], { env: envFor(me), encoding: 'utf8', ...opts });
};

// office-say with the test hook off (empty is unset), for the one test that keeps the real spawn path.
const sayReal = (me, ...args) => {
  const opts = typeof args.at(-1) === 'object' ? args.pop() : {};
  return say(me, ...args, { env: envFor(me, { OFFICE_HC_TRANSPORT: '' }), ...opts });
};

// The office is running: the floor has mirrored its settings (else the server stays quiet).
before(() => {
  dir = mkdtempSync(`${tmpdir()}/office-mcp-`);
  writeFileSync(`${dir}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc({}, null) }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('initialize negotiates the version and carries the guidance under 2 KB', async () => {
  const c = client('t1');
  const a = (await c.request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } })).result;
  assert.equal(a.protocolVersion, '2024-11-05');
  assert.ok(a.capabilities.tools);
  assert.equal(a.serverInfo.name, 'herdr-office');
  assert.ok(a.instructions.length > 500 && a.instructions.length < 2048, `instructions are ${a.instructions.length} characters`);
  assert.ok(/quotes or backticks/.test(a.instructions));
  assert.ok(/flagged/.test(a.instructions) && /split: true/.test(a.instructions));
  assert.equal(a.instructions, mcpInstructions(), 'the guidance is steering.js, one source');
  assert.ok(/office_me/.test(a.instructions) && /hc run --bg/.test(a.instructions), 'Threads and Helpers both');
  const l1 = JSON.parse(readFileSync(`${dir}/labels.json`, 'utf8')).t1 || {};
  assert.ok(Number(l1['office.mcp']) > 0, 'initialize labels the caller office.mcp');
  assert.ok(!l1['office.briefed'], 'not office.briefed, which means told about office-say');
  const b = (await c.request('initialize', { protocolVersion: '2099-01-01' })).result;
  assert.equal(b.protocolVersion, '2025-06-18', 'an unknown version gets our newest');
  c.close();
});

test('"office-say mcp" starts the server through a linked folder, as an install has it', () => {
  // install.sh links mods/office into the Herdr home; the launcher must still start the server there.
  const home = mkdtempSync(`${tmpdir()}/office-mcp-home-`);
  symlinkSync(here('../mods/office'), `${home}/office`);
  const r = spawnSync('sh', [`${home}/office/office-say`, 'mcp'], { input: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' }) + '\n', encoding: 'utf8', env: envFor('t1') });
  rmSync(home, { recursive: true, force: true });
  assert.equal(r.stdout.trim(), '{"jsonrpc":"2.0","id":7,"result":{}}', r.stderr);
});

test('quiet outside an office terminal: no tools, one line, and no hc call', async () => {
  // Kiro's entry is global, so a kiro-cli session outside Herdr starts the server too.
  const own = mkdtempSync(`${tmpdir()}/office-quiet-`);
  for (const [who, extra, why] of [['', {}, 'no HC_TERMINAL_ID'], ['t1', {}, 'no office.settings: the office is not running']]) {
    const c = client(who, { FAKE_HC_DIR: own, FAKE_HC_DOCLOG: `${own}/docnames.log`, ...extra });
    const a = (await c.request('initialize', { protocolVersion: '2025-06-18' })).result;
    assert.equal(a.instructions, 'Herdr office tools: only inside a Herdr office terminal.', why);
    assert.deepEqual((await c.request('tools/list')).result.tools, [], why);
    const r = await c.request('tools/call', { name: 'thread_list', arguments: {} });
    assert.match(r.error.message, /only inside a Herdr office terminal/);
    assert.deepEqual((await c.request('ping')).result, {});
    c.close();
    if (!who) assert.ok(!existsSync(`${own}/docnames.log`), 'outside Herdr it asks hc nothing (hc could start a core)');
  }
  assert.ok(!existsSync(`${own}/labels.json`), 'and labels nothing');
  // Through the launcher, as kiro-cli starts it, with no Herdr in the environment: nothing on stderr.
  const lines = [JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }), JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })].join('\n') + '\n';
  const bare = { HOME: own, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` };
  const q = spawnSync('sh', [here('../mods/office/office-say'), 'mcp'], { input: lines, encoding: 'utf8', env: bare });
  assert.equal(q.stderr, '', 'quiet: nothing logged');
  assert.deepEqual(q.stdout.trim().split('\n').map((l) => JSON.parse(l).result.tools || null), [null, []]);
  await removeCore(own);
});

test('ping, unknown methods, notifications and bad JSON', async () => {
  const c = client('t1');
  assert.deepEqual((await c.request('ping')).result, {});
  assert.equal((await c.request('nope')).error.code, -32601);
  c.raw(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
  c.raw('{not json\n');
  assert.deepEqual((await c.request('ping')).result, {}, 'still answering after both');
  assert.equal((await c.request('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
  c.close();
});

test('tools/list: office_me, the helper_ tools, the six thread_ tools and the six artifact_ tools, with object schemas', async () => {
  const c = client('t1');
  const { tools } = (await c.request('tools/list')).result;
  assert.deepEqual(tools.map((t) => t.name), ['office_me', 'helper_hire', 'helper_list', 'helper_done', 'thread_list', 'thread_show', 'thread_new', 'thread_say', 'thread_rename', 'thread_owner', 'artifact_put', 'artifact_list', 'artifact_get', 'artifact_share', 'artifact_attach', 'artifact_delete']);
  const hire = tools.find((t) => t.name === 'helper_hire');
  assert.ok(!('argv' in hire.inputSchema.properties) && hire.inputSchema.additionalProperties === false, 'no raw argv');
  for (const t of tools) {
    assert.equal(t.inputSchema.type, 'object');
    assert.ok(t.description.length > 20);
  }
  const say_ = tools.find((t) => t.name === 'thread_say');
  assert.deepEqual(say_.inputSchema.properties.kind.enum, ['ask', 'question', 'answer', 'status', 'note', 'result']);
  assert.deepEqual(say_.inputSchema.properties.state.enum, ['done', 'failed', 'blocked']);
  assert.ok(!('from' in say_.inputSchema.properties), 'no from argument: the caller is the environment');
  c.close();
});

test('thread_new, thread_say, thread_show: the happy path, as the environment says', async () => {
  const lead = client('t1');
  const made = await lead.call('thread_new', { topic: '  Fix   login ', to: ['alice'], text: 'Please fix login.', from: 't3' });
  assert.ok(!made.isError, JSON.stringify(made));
  const id = data(made).id;
  assert.match(id, /^th-/);
  assert.equal(data(made).topic, 'Fix login');
  assert.equal(data(made).owner, 't1', 'the owner is HC_TERMINAL_ID; a from argument is ignored');
  assert.deepEqual(data(made).members, ['t1', 't2']);
  await settle(1);
  assert.equal(sent().length, 1);
  assert.equal(sent()[0].to, 't2');
  assert.ok(sent()[0].text.startsWith(`[office thread ${id} "Fix login"] ask from t1: Please fix login.`));
  assert.ok(sent()[0].text.includes(`Reply with: ${LAUNCHER} say ${id} `), 'the office-say footer stays, for recipients without the server');
  assert.ok(sent()[0].text.includes("This is the Herdr office layout's Threads"), 'first contact carries the steering, as office-say does');
  assert.equal(JSON.parse(readFileSync(`${dir}/labels.json`, 'utf8')).t2['office.briefed'] > 0, true, 'and marks the recipient told');

  const alice = client('t2', { HERDR_THREAD: id });
  const status = await alice.call('thread_say', { kind: 'status', text: 'Found it.' });
  assert.equal(data(status).state, 'open');
  const waiting = await alice.call('thread_say', { kind: 'question', text: 'Which browser?' });
  assert.equal(data(waiting).state, 'waiting');
  const res = await alice.call('thread_say', { kind: 'result', state: 'done', text: 'Fixed.', links: ['https://example.com/pr/1'] });
  assert.equal(data(res).state, 'done');
  await settle(4);
  assert.deepEqual(sent().slice(1).map((s) => s.to), ['t1', 't1', 't1'], 'replies reach the owner');

  const shown = data(await lead.call('thread_show', { id, last: 2 }));
  assert.equal(shown.state, 'done');
  assert.equal(shown.messages, 4);
  assert.equal(shown.omitted, 2);
  assert.deepEqual(shown.shown.map((m) => m.kind), ['question', 'result']);
  assert.equal(shown.shown[1].state, 'done');
  assert.deepEqual(shown.shown[1].links, ['https://example.com/pr/1']);
  assert.equal(shown.shown[1].from, 't2');
  assert.equal(shown.shown[1].name, 'alice');

  const listed = data(await alice.call('thread_list', { mine: true }));
  assert.equal(listed.count, 1);
  assert.equal(listed.threads[0].id, id);
  lead.close();
  alice.close();
});

test('mentions reach and add terminals; quoted ones are ignored', async () => {
  const lead = client('t1');
  const id = data(await lead.call('thread_new', { topic: 'Mentions', text: 'Starting.' })).id;
  const before_ = sent().length;
  const r = data(await lead.call('thread_say', { id, kind: 'ask', text: 'Please help @docs, but not "@nobody" or `@nobody`.' }));
  assert.match(r.delivery[0], /delivering to t3/);
  await settle(before_ + 1);
  assert.equal(sent().at(-1).to, 't3');
  const t = data(await lead.call('thread_show', { id }));
  assert.ok(t.members.includes('t3'), 'a mentioned terminal joins');
  lead.close();
});

test('errors are results with isError and a clear reason', async () => {
  const lead = client('t1');
  const id = data(await lead.call('thread_new', { topic: 'Errors', text: 'x' })).id;
  const kinds = async (args) => { const r = await lead.call('thread_say', args); assert.ok(r.isError, JSON.stringify(args)); return r; };

  let r = await kinds({ id, kind: 'note', text: 'x'.repeat(4001) });
  assert.equal(data(r).error.code, 'too_long');
  assert.equal(data(r).error.limit, 4000);
  assert.match(r.content[0].text, /^ERROR: .*4001.*4000/);
  const ok = await lead.call('thread_say', { id, kind: 'note', text: 'y'.repeat(4000) });
  assert.ok(!ok.isError, 'exactly the limit is fine');
  assert.equal(data(await lead.call('thread_show', { id, last: 1 })).shown[0].text.length, 4000, 'stored whole, not cut');

  r = await kinds({ id: 'th-nonexistent', kind: 'note', text: 'hi' });
  assert.equal(data(r).error.code, 'unknown_thread');
  r = await kinds({ id: 'Not A Thread', kind: 'note', text: 'hi' });
  assert.equal(data(r).error.code, 'unknown_thread');
  r = await kinds({ id, kind: 'note', text: 'ping @ghost' });
  assert.equal(data(r).error.code, 'unknown_mention');
  assert.deepEqual(data(r).error.missing, ['ghost']);
  r = await kinds({ id, kind: 'shout', text: 'hi' });
  assert.match(r.content[0].text, /kind must be one of/);
  r = await kinds({ id, kind: 'note', state: 'done', text: 'hi' });
  assert.match(r.content[0].text, /state is only for kind result/);
  r = await kinds({ id, kind: 'result', text: 'done' });
  assert.match(r.content[0].text, /needs state/);
  r = await kinds({ id, kind: 'note', text: '   ' });
  assert.match(r.content[0].text, /empty/);
  r = await kinds({ kind: 'note', text: 'no id and no HERDR_THREAD' });
  assert.match(r.content[0].text, /no thread id/);

  const n = data(await lead.call('thread_show', { id })).messages;
  assert.equal(n, 2, 'only the first message and the one good note were stored');

  r = await lead.call('thread_new', { topic: 'Bad to', to: ['ghost'], text: 'x' });
  assert.ok(r.isError && /Nothing was created/.test(r.content[0].text));
  r = await lead.call('thread_new', { topic: 't', text: 'x', kind: 'result' });
  assert.ok(r.isError);
  r = await lead.call('thread_show', { id: 'th-nonexistent' });
  assert.equal(data(r).error.code, 'unknown_thread');
  lead.close();

  const nobody = client('');
  r = await nobody.call('thread_new', { topic: 'x', text: 'y' });
  assert.equal(data(r).error.code, 'no_identity');
  nobody.close();
});

test('thread_say split: true posts numbered parts; flags are returned, not blocking', async () => {
  const lead = client('t1');
  const id = data(await lead.call('thread_new', { topic: 'Split', to: ['alice'], text: 'go' })).id;
  const text = Array.from({ length: 90 }, (_, i) => `line ${i} ${'z'.repeat(80)}`).join('\n');
  assert.ok(text.length > 4000);
  const r = data(await lead.call('thread_say', { id, kind: 'result', state: 'done', text, split: true }));
  assert.equal(r.parts, 3);
  assert.equal(r.state, 'done');
  const shown = data(await lead.call('thread_show', { id, last: 3 }));
  assert.deepEqual(shown.shown.map((m) => m.kind), ['status', 'status', 'result']);
  assert.ok(shown.shown.every((m) => m.text.length <= 4000));
  assert.equal(shown.shown.map((m) => m.text.replace(/\n\(\d\/3\)$/, '')).join('\n'), text, 'nothing lost between parts');
  // A lead (t1) with Talk off mentioning a terminal outside its tree: delivered, flagged.
  const off = client('t5');
  const id2 = data(await off.call('thread_new', { topic: 'Flags', text: 'hi' })).id;
  const f = await off.call('thread_say', { id: id2, kind: 'note', text: 'see @docs' });
  assert.ok(!f.isError);
  assert.deepEqual(data(f).flags, ['@docs: outside office.talk=off']);
  assert.match(data(f).warning, /delivered, but flagged/);
  assert.match(data(f).delivery[0], /delivering to t3/);
  off.close();
  lead.close();
});

test('office_me: the same switches and budget as the card (effectiveAll, treeBudget), read only', async () => {
  // A desk with a card record (helpers, 2, family), two helpers and a grandchild: 3 in use of 2.
  const own = mkdtempSync(`${tmpdir()}/office-me-`);
  const tree = {
    t1: { name: 'ada', labels: { 'office.root': 't1', 'office.hire': 'helpers', 'office.hire_max': '2', 'office.talk': 'family', 'herdr.space': 'sp1' }, created: 1, where: 'harbor / main' },
    t2: { name: 'ben', parent: 't1', labels: { 'office.root': 't1', 'office.hire': 'helpers', 'office.hire_max': '9' }, created: 2, where: 'harbor / main' },
    t3: { name: 'cy', parent: 't1', labels: { 'office.root': 't1' }, created: 3, where: 'harbor / main' },
    t4: { name: 'dee', parent: 't2', labels: { 'office.root': 't1' }, created: 4, where: 'harbor / main' },
    t9: { name: 'other', labels: { 'office.root': 't9' }, created: 9, where: 'elsewhere / x' },
  };
  const grants = { t1: { created: 1, hire: 'helpers', max: 2, talk: 'family' } };
  const docs = { 'office.settings': settingsDoc({ 'office.send': true }, grants), 'office.threads': { value: { ids: ['th-me1'] }, version: 1 },
    'office.thread.th-me1': { value: { id: 'th-me1', topic: 'Port it', from: 't1', members: ['t1', 't4'], created: 1, messages: [] }, version: 1 } };
  writeFileSync(`${own}/docs.json`, JSON.stringify(docs));
  const before = readFileSync(`${own}/docs.json`, 'utf8');
  const c = client('t4', { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree) });
  const r = await c.call('office_me', {});
  c.close();
  assert.ok(!r.isError, JSON.stringify(r));
  const me = data(r);
  // What the floor computes from the same inputs.
  const list = Object.entries(tree).map(([address, t]) => ({ address, name: t.name, parent: t.parent || null, state: 'live', labels: t.labels, created_ms: t.created }));
  setLimitSource(() => undefined);
  const desks = new Set(['t1', 't9']);
  const e = effectiveAll(list, grants, { desks }).get('t4');
  const b = treeBudget(list, grants, 't1', { desks });
  assert.equal(me.hire.switch, e.perms.hire);
  assert.equal(me.hire.limit, e.perms.max);
  assert.equal(me.talk.switch, e.perms.talk);
  assert.equal(me.tree_budget.used, b.used);
  assert.equal(me.tree_budget.limit, b.max);
  assert.equal(me.tree_budget.left, Math.max(0, b.max - b.used));
  assert.equal(me.tree_budget.over, b.over.length);
  assert.equal(me.tree_budget.you_are_over, b.over.includes('t4'), 'the newest is the one over');
  assert.deepEqual([me.hire.limit, me.tree_budget.used, me.tree_budget.left, me.tree_budget.you_are_over], [2, 3, 0, true]);
  assert.equal(me.hire.from, 'inherited from ada');
  assert.equal(me.talk.from, 'inherited from ada');
  assert.deepEqual(me.desk, { address: 't1', name: 'ada', you: false });
  assert.deepEqual(me.parent, { address: 't2', name: 'ben' });
  assert.equal(me.depth, 2);
  assert.deepEqual(me.space, { id: null, name: 'harbor', tab: 'main' });
  assert.equal(me.machine, 'this machine');
  assert.equal(me.answer_for_me, true);
  assert.deepEqual(me.threads, [{ id: 'th-me1', topic: 'Port it', state: 'open', owner: 'ada' }]);
  assert.deepEqual(me.labels, { 'office.root': 't1' });
  assert.ok(!JSON.stringify(me).includes('other'), 'nothing about agents outside its tree');
  // The desk itself: its own card.
  const d = client('t1', { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree) });
  const dm = data(await d.call('office_me', {}));
  d.close();
  assert.equal(dm.hire.from, 'set on its own card');
  assert.equal(dm.desk.you, true);
  assert.equal(dm.space.id, 'sp1');
  // A helper with no office.root label: promoted or not is unknown, so it says so instead of guessing.
  const bare = { ...tree, t5: { name: 'eve', parent: 't1', labels: {}, created: 5, where: 'harbor / main' } };
  const u = client('t5', { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(bare) });
  const um = await u.call('office_me', {});
  u.close();
  assert.ok(!um.isError, JSON.stringify(um));
  assert.match(data(um).unknown, /no office\.root label/);
  assert.match(data(um).unknown, /helper of ada or a desk of your own/);
  assert.deepEqual([data(um).hire, data(um).talk, data(um).tree_budget], [null, null, null], 'no guessed switches');
  assert.deepEqual(data(um).parent, { address: 't1', name: 'ada' });
  assert.equal(data(um).answer_for_me, true);
  assert.ok(!('unknown' in me) && !('unknown' in dm), 'labelled terminals have no such note');
  assert.equal(readFileSync(`${own}/docs.json`, 'utf8'), before, 'no document written');
  assert.ok(!existsSync(`${own}/labels.json`) && !existsSync(`${own}/sent.log`), 'no label written, nothing sent');
  await removeCore(own);
});

test('on another machine: its own office.settings (machineSettings) and bare addresses', async () => {
  // The Mac's card records: studio/t1 (a desk on studio) and its own t1, a different desk.
  const own = mkdtempSync(`${tmpdir()}/office-remote-`);
  const grants = { 'studio/t1': { created: 1, hire: 'helpers', max: 2, talk: 'family' }, t1: { created: 1, hire: 'helpers', max: 7, talk: 'all' } };
  const shared = { 'office.startPaths': { default: '/Users/you/work', spaces: { 'studio/sp1': '/home/you/proj', sp9: '/Users/you/x' } } };
  const catalog = [{ key: 'kiro', name: 'Kiro', run: ['kiro-cli'], installed: true }];
  const value = machineSettings(settingsValue((n) => shared[n], grants), 'studio', catalog);
  assert.deepEqual(value.grants, { t1: grants['studio/t1'] }, 'only that machine\'s records, without the machine');
  assert.deepEqual(value.startPaths, { spaces: { sp1: '/home/you/proj' } }, 'no default: that is a folder on this computer');
  assert.deepEqual(value.catalog.map((a) => a.key), ['kiro']);
  // As studio's own core sees it: bare addresses.
  const tree = {
    t1: { name: 'bo', labels: { 'office.root': 't1', 'herdr.space': 'sp1' }, created: 1, where: 'studio-room / 1' },
    t2: { name: 'cy', parent: 't1', labels: { 'office.root': 't1' }, created: 2, where: 'studio-room / 1' },
  };
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': { value, version: 1 } }));
  const c = client('t2', { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree) });
  const me = data(await c.call('office_me', {}));
  c.close();
  assert.equal(me.machine, 'studio');
  assert.equal(me.address, 't2');
  assert.deepEqual(me.desk, { address: 't1', name: 'bo', you: false });
  assert.equal(me.hire.limit, 2, 'studio/t1\'s card, not this computer\'s t1');
  assert.equal(me.talk.switch, 'family');
  assert.deepEqual([me.tree_budget.used, me.tree_budget.left], [1, 1]);
  await removeCore(own);
});

test('a thread with an agent on another machine is kept there, read and written from here', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-cross-`);
  const tree = {
    t1: { name: 'ada' },
    'studio/t1': { name: 'bo' },
    'loft/t1': { name: 'cy' },
  };
  const studioSay = '/home/you/.local/share/herdr-office/1.4.0/mods/office/office-say';
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc({}, null), 'studio:office.settings': { value: { v: 1, say: studioSay }, version: 1 } }));
  const env = { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree), FAKE_HC_MACHINES: JSON.stringify(['studio', 'loft']) };
  const sentHere = () => (existsSync(`${own}/sent.log`) ? readFileSync(`${own}/sent.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const c = client('t1', env);
  const made = data(await c.call('thread_new', { topic: 'Port it', to: ['studio/t1'], text: 'please port @bo' }));
  assert.ok(made.id, JSON.stringify(made));
  const docs = () => JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'));
  // Kept on studio, in studio's own addresses: its terminal bare, this computer's as office:t1.
  const stored = docs()[`studio:office.thread.${made.id}`].value;
  assert.equal(docs()[`office.thread.${made.id}`], undefined, 'not on this computer');
  assert.equal(stored.from, 'office:t1');
  assert.deepEqual(stored.members.sort(), ['office:t1', 't1']);
  assert.deepEqual(docs()['studio:office.threads'].value.ids, [made.id]);
  for (let i = 0; i < 100 && !sentHere().length; i += 1) await new Promise((r) => setTimeout(r, 20));
  const toBo = sentHere().find((x) => x.to === 'studio/t1');
  assert.ok(toBo, 'delivered from here with hc send studio/t1');
  assert.ok(toBo.text.includes(`Reply with: ${studioSay} say ${made.id} `), 'with the office-say copy on studio');
  // A thread id that is not here is found on its machine; members read back in this computer's view.
  const shown = data(await c.call('thread_show', { id: made.id }));
  assert.equal(shown.owner, 't1');
  assert.deepEqual(shown.members.sort(), ['studio/t1', 't1']);
  const said = data(await c.call('thread_say', { id: made.id, kind: 'note', text: 'thanks' }));
  assert.equal(said.id, made.id);
  assert.equal(docs()[`studio:office.thread.${made.id}`].value.messages.length, 2);
  // Two other machines in one thread: refused, nothing written.
  const before = JSON.stringify(docs());
  const two = await c.call('thread_new', { topic: 'Three', to: ['studio/t1', 'loft/t1'], text: 'hi' });
  assert.equal(two.isError, true);
  assert.equal(two.structuredContent.error.code, 'cross_machine');
  assert.match(two.content[0].text, /not two other machines/);
  const into = await c.call('thread_say', { id: made.id, kind: 'note', text: 'and @cy' });
  assert.equal(into.isError, true, 'a mention on a third machine is refused');
  assert.equal(into.structuredContent.error.code, 'other_machine');
  assert.equal(JSON.stringify(docs()), before);
  // A thread here cannot take an agent on another machine: start one there instead.
  const here = data(await c.call('thread_new', { topic: 'Local', to: [], text: 'notes' }));
  const mixed = await c.call('thread_say', { id: here.id, kind: 'note', text: 'see @bo' });
  assert.equal(mixed.structuredContent.error.code, 'other_machine');
  assert.match(mixed.content[0].text, /lives on studio/);
  c.close();
  // office-say --on reads it there too.
  const show = spawnSync(NODE, ['--no-warnings', SAY, 'show', made.id, '--on', 'studio'], { env: envFor('t1', env), encoding: 'utf8' });
  assert.equal(show.status, 0, show.stderr);
  assert.match(show.stdout, /Port it/);
  assert.match(show.stdout, /studio\/t1/);
  await removeCore(own);
});

test('helper_hire, helper_list, helper_done: the floor\'s rules, its launch, and the subtree guard', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-helpers-`);
  // ada is a desk whose card allows 4 helpers; ben (Kiro) and eve are two of them. ivy is a desk with Hire off; eve has no office.root.
  const tree = {
    t1: { name: 'ada', labels: { 'office.root': 't1', 'herdr.space': 'sp1' }, created: 1 },
    t2: { name: 'ben', parent: 't1', labels: { 'office.root': 't1' }, created: 2, agent: 'kiro-cli', cwd: '/home/ben', argv: ['kiro-cli', 'chat'] },
    t5: { name: 'eve', parent: 't1', labels: {}, created: 5 },
    t9: { name: 'ivy', labels: { 'office.root': 't9' }, created: 9, agent: 'kiro-cli' },
  };
  const grants = { t1: { created: 1, hire: 'helpers', max: 4, talk: 'family' }, t9: { created: 9, hire: 'off', max: 3, talk: 'family' } };
  const catalog = [
    { key: 'kiro', name: 'Kiro', run: ['kiro-cli'], match: ['kiro-cli'], installed: true },
    { key: 'claude', name: 'Claude Code', run: ['claude'], match: ['claude-code'], installed: true },
    { key: 'codex', name: 'Codex', run: ['codex', '--no-daemon'], installed: false },
  ];
  const startPaths = { spaces: { sp1: '/work/harbor' } };
  const shared = { 'office.catalog': catalog, 'office.mcpHires': true, 'office.startPaths': startPaths };
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc(shared, grants) }));
  // Stand-ins for the agents, in a folder only the caller's PATH has (the fake core runs nothing).
  const bin = `${own}/bin`;
  mkdirSync(bin);
  for (const c of ['claude', 'kiro-cli']) { writeFileSync(`${bin}/${c}`, '#!/bin/sh\nexit 0\n'); chmodSync(`${bin}/${c}`, 0o755); }
  const env = { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree), HERDR_APP_HOME: '/h/app', OFFICE_HIRE_WAIT_MS: '5000', PATH: `/usr/bin:/bin:${bin}:${process.env.PATH}` };
  const opened = [];
  const as = (who) => { const c = client(who, env); opened.push(c); return c; };
  const runs = () => (existsSync(`${own}/runs.log`) ? readFileSync(`${own}/runs.log`, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const sends = () => (existsSync(`${own}/sent.log`) ? readFileSync(`${own}/sent.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const err = async (c, tool, args, code) => {
    const r = await c.call(tool, args);
    assert.ok(r.isError, `${tool} ${JSON.stringify(args)} should be refused`);
    assert.equal(data(r).error.code, code, r.content[0].text);
    return r.content[0].text;
  };
  const ben = as('t2');
  const space = { id: 'sp1', machine: null };
  // A Claude hire with Office MCP on: the same argv and folder as the floor's + Hire (hire.js hirePlan).
  await err(ben, 'helper_hire', { name: 'rev-c', task: 'x', agent: 'claude', thread: 'th-nope' }, 'unknown_thread');
  const mine = data(await ben.call('thread_new', { topic: 'Cache review', text: 'Starting the review.', kind: 'note' })).id;
  const c1 = await ben.call('helper_hire', { name: 'rev-c', task: 'Review src/cache.ts. Report in a thread.', agent: 'claude', thread: mine });
  assert.ok(!c1.isError, JSON.stringify(c1));
  const plan = hirePlan(catalog[1], { mcp: true, appHome: '/h/app', space, startPaths });
  assert.deepEqual(plan.argv.slice(0, 3), ['sh', '/h/app/mods/office/claude-resume', 'claude'], 'a Claude hire goes through claude-resume (resume.js)');
  assert.deepEqual(runs()[0].argv, ['sh', '/h/app/mods/office/claude-resume', `${bin}/claude`, ...plan.argv.slice(3)], 'the floor\'s argv, Claude itself resolved on the caller\'s PATH inside the wrap');
  assert.equal(data(c1).command, `${bin}/claude`);
  assert.ok(plan.argv.some((a) => a.startsWith('--mcp-config=')) && plan.gets, 'a Claude hire gets the server');
  assert.ok(!runs()[0].argv.some((a) => /trust/.test(a)), 'no trust flags');
  assert.ok(existsSync(`${own}/kept.log`), 'started with --keep, so it comes back after a core restart');
  assert.deepEqual([runs()[0].parent, runs()[0].cwd, runs()[0].name], ['t2', '/work/harbor', 'rev-c'], 'a helper of the caller, in the start folder of its desk\'s space');
  assert.deepEqual([data(c1).name, data(c1).agent, data(c1).budget_left, data(c1).gets_server], ['rev-c', 'claude', 1, true]);
  assert.deepEqual([data(c1).thread, data(c1).thread_from], [mine, 'the thread you passed'], 'the thread passed in');
  assert.equal(data(c1).thread_made, false, 'thread_made, as before: no thread made');
  const joined = JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'))[`office.thread.${mine}`].value;
  assert.ok(joined.members.includes(data(c1).address), 'the helper joins the passed thread');
  assert.deepEqual(JSON.parse(readFileSync(`${own}/labels.json`, 'utf8'))[data(c1).address], { 'office.root': 't1', 'office.thread': mine }, 'its desk and report thread, never herdr.space (Herdr opens a tab for it, and the helper becomes a desk)');
  await err(ben, 'helper_hire', { name: 'rev-c', task: 'again', agent: 'claude' }, 'name_taken');
  await err(ben, 'helper_hire', { name: 'Bad Name', task: 'x' }, 'bad_input');
  await err(ben, 'helper_hire', { name: 'ok', task: '  ' }, 'bad_input');
  assert.match(await err(ben, 'helper_hire', { name: 'cx', task: 'x', agent: 'codex' }, 'bad_agent'), /kiro, claude/, 'only installed agents');
  await err(ben, 'helper_hire', { name: 'cx', task: 'x', agent: 'sh -c rm' }, 'bad_agent');
  // A command the caller's PATH does not have: refused, nothing started.
  // Node's own directory often also holds claude, so the stand-in hc gets a
  // directory that contains only node.
  const nodeOnly = `${own}/nodebin`;
  mkdirSync(nodeOnly);
  symlinkSync(process.execPath, `${nodeOnly}/node`);
  const ghostEnv = { ...env, PATH: `${nodeOnly}:/usr/bin:/bin` };
  const ghost = client('t2', ghostEnv);
  opened.push(ghost);
  const before = runs().length;
  assert.match(await err(ghost, 'helper_hire', { name: 'gh', task: 'x', agent: 'claude' }, 'not_found'), /cannot find the command claude/);
  assert.equal(runs().length, before, 'no terminal started');
  await err(ben, 'helper_hire', { name: 'raw', task: 'x', argv: ['sh', '-c', 'id'] }, 'bad_input');
  // The default agent is the caller's own CLI.
  const k1 = await ben.call('helper_hire', { name: 'fix-a', task: 'Fix the flaky login test.' });
  assert.ok(!k1.isError, JSON.stringify(k1));
  assert.deepEqual(hirePlan(catalog[0], { mcp: true, appHome: '/h/app', space, startPaths }).argv, ['kiro-cli'], 'Kiro: the catalog command as is');
  assert.deepEqual(runs()[1].argv, [`${bin}/kiro-cli`], 'and absolute when started');
  assert.equal(data(k1).budget_left, 0);
  assert.match(await err(ben, 'helper_hire', { name: 'more', task: 'x' }, 'no_budget'), /4 of 4/);
  const ivy = as('t9');
  await err(ivy, 'helper_hire', { name: 'h', task: 'x' }, 'hire_off');
  const eve = as('t5');
  await err(eve, 'helper_hire', { name: 'h', task: 'x' }, 'refused');
  // The task is typed in once the helper is idle.
  for (let i = 0; i < 100 && sends().length < 2; i += 1) await new Promise((r) => setTimeout(r, 50));
  const byTo = Object.fromEntries(sends().map((x) => [x.to, x.text]));
  // Every hire's task ends with where and how to report: its thread, with the tools or office-say.
  const say = '/h/app/mods/office/office-say';
  const line = (id) => `Report in thread ${id}: thread_say with id ${id} (a result with state done when finished), or, if you have no herdr-office thread_ tools, ${say} say ${id} result "TEXT" --state done (use - as the text for long reports).`;
  assert.equal(byTo[data(c1).address], `Review src/cache.ts. Report in a thread.\n\n${line(data(c1).thread)}\n`);
  assert.equal(byTo[data(k1).address], `Fix the flaky login test.\n\n${line(data(k1).thread)}\n`);
  assert.ok(Object.values(byTo).every((t) => !/hc send/.test(t)), 'never hc send to report');
  // No thread given and none of its own: ben's team thread is made, with the helper in it.
  assert.match(data(k1).thread_from, /new team thread/);
  const made = JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'))[`office.thread.${data(k1).thread}`].value;
  assert.deepEqual([made.from, made.members, made.topic], ['t2', ['t2', data(k1).address], "ben's team"]);
  assert.ok(JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'))['office.threads'].value.ids.includes(data(k1).thread), 'listed');
  // helper_list: the caller's own subtree.
  const l = data(await ben.call('helper_list', {}));
  assert.deepEqual(l.helpers.map((h) => h.name).sort(), ['fix-a', 'rev-c']);
  assert.ok(l.helpers.every((h) => h.parent === 'ben' && h.depth === 1 && h.status === 'idle' && !h.flag));
  assert.deepEqual(l.budget, { used: 4, limit: 4, left: 0 });
  // A caller named with a machine is refused here: the copy on that machine serves it, against its own core.
  const far = client('studio/t3', { ...env, FAKE_HC_TERMINALS: JSON.stringify({ ...tree, 'studio/t3': { name: 'far', labels: { 'office.root': 'studio/t3' }, created: 3 } }) });
  assert.match(await err(far, 'helper_hire', { name: 'h', task: 'x' }, 'remote'), /this computer's core/);
  far.close();
  // The person lowers the limit to 3: the newest helper is over, as on the card.
  const dj = JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'));
  dj['office.settings'].value.grants.t1.max = 3;
  writeFileSync(`${own}/docs.json`, JSON.stringify(dj));
  const al = data(await as('t1').call('helper_list', {}));
  assert.deepEqual(al.helpers.map((h) => [h.name, h.depth]).sort(), [['ben', 1], ['eve', 1], ['fix-a', 2], ['rev-c', 2]], 'theirs too');
  assert.deepEqual(al.helpers.filter((h) => h.flag).map((h) => [h.name, h.flag]), [['fix-a', 'over_budget']], 'four of three: the newest is flagged');
  // helper_done: only below the caller.
  await err(ben, 'helper_done', { address: 't1' }, 'not_yours');
  await err(ben, 'helper_done', { address: 't2' }, 'not_yours');
  await err(ben, 'helper_done', { address: 't9' }, 'not_yours');
  await err(ivy, 'helper_done', { address: data(k1).address }, 'not_yours');
  const d1 = data(await ben.call('helper_done', { address: 'fix-a' }));
  assert.deepEqual(d1.removed, [data(k1).address]);
  assert.match(d1.note, /no helpers of its own/);
  // Ending ben from ada takes ben's own helper with it.
  const d2 = data(await as('t1').call('helper_done', { address: 't2' }));
  assert.deepEqual(d2.removed.sort(), ['t2', data(c1).address].sort());
  assert.match(d2.note, /ended with it and were removed/);
  assert.deepEqual(readFileSync(`${own}/kills.log`, 'utf8').trim().split('\n'), [data(k1).address, 't2'], 'only what was asked');
  for (const c of opened) c.close();
  await removeCore(own);
});

test('Settings come only from office.settings, which the floor mirrors; without it the office is not open', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-settings-`);
  const tree = {
    t1: { name: 'ada', labels: { 'office.root': 't1', 'office.hire': 'helpers', 'office.hire_max': '5' }, created: 1 },
    t2: { name: 'ben', parent: 't1', labels: { 'office.root': 't1' }, created: 2, agent: 'kiro-cli', cwd: '/home/ben' },
  };
  const env = { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree), OFFICE_HIRE_WAIT_MS: '1000' };
  // No document: the office is not open. office_me says so and goes by labels; helper_hire refuses.
  let c = client('t2', env);
  const closed = data(await c.call('office_me', {}));
  assert.match(closed.office, /the office isn't open/);
  assert.equal(closed.answer_for_me, null, 'not known, not guessed false');
  const h0 = await c.call('helper_hire', { name: 'rev', task: 'x', agent: 'claude' });
  assert.equal(data(h0).error.code, 'office_closed');
  assert.match(data(await c.call('helper_list', {})).office, /isn't open/);
  c.close();
  // The floor's mirror: Office MCP for new hires on, a card record, the catalog.
  const shared = { 'office.mcpHires': true, 'office.send': true, 'office.hireLimit': 50, 'office.talkDefault': 'space', 'office.catalog': [{ key: 'claude', name: 'Claude Code', run: ['claude'], installed: true }] };
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc(shared, { t1: { created: 1, hire: 'helpers', max: 4, talk: 'family' } }) }));
  const bin = `${own}/bin`;
  mkdirSync(bin);
  writeFileSync(`${bin}/claude`, '#!/bin/sh\nexit 0\n');
  chmodSync(`${bin}/claude`, 0o755);
  c = client('t2', { ...env, HERDR_APP_HOME: '/h/app', PATH: `${bin}:${process.env.PATH}` });
  const me = data(await c.call('office_me', {}));
  assert.ok(!('office' in me));
  assert.deepEqual([me.hire.switch, me.hire.limit, me.talk.switch, me.answer_for_me], ['helpers', 4, 'family', true], 'the card record, not the labels');
  const h = data(await c.call('helper_hire', { name: 'rev', task: 'Review it.', agent: 'claude' }));
  assert.equal(h.gets_server, true, 'Office MCP for new hires, from office.settings');
  const run = JSON.parse(readFileSync(`${own}/runs.log`, 'utf8').trim());
  assert.ok(run.argv[3].startsWith('--mcp-config=') && run.argv[3].includes('/h/app/mods/office/office-say'), 'the server flags kept inside the claude-resume wrap');
  assert.equal(run.argv[2], `${bin}/claude`);
  c.close();
  await removeCore(own);
});

test('office-core asks the core only for valid document names', async () => {
  // hc refuses names with capitals; the app's own shared names (office.mcpHires) are never read through the core.
  const core = await import('../mods/office/mcp/office-core.mjs');
  assert.throws(() => core.getDoc('office.mcpHires'), /not a core document name/);
  assert.throws(() => core.getDoc('x'.repeat(33)), /not a core document name/);
  const names = readFileSync(`${dir}/docnames.log`, 'utf8').trim().split('\n');
  assert.ok(names.length > 20, 'the checks above asked for documents');
  const bad = [...new Set(names.filter((n) => !DOC_NAME.test(n)))];
  assert.deepEqual(bad, [], 'every name the server and office-say asked for is a valid core name');
});

test('first contact: no office-say block for a recipient with office.mcp, the block for one without', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-mcp-label-`);
  const tree = { t1: { name: 'lead' }, t2: { name: 'has-tools', labels: { 'office.mcp': '1' } }, t3: { name: 'no-tools' } };
  const c = client('t1', { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree) });
  const r = await c.call('thread_new', { topic: 'Both', to: ['has-tools', 'no-tools'], text: 'Hello both.' });
  assert.ok(!r.isError, JSON.stringify(r));
  const log = () => (existsSync(`${own}/sent.log`) ? readFileSync(`${own}/sent.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  for (let i = 0; i < 100 && log().length < 2; i += 1) await new Promise((res) => setTimeout(res, 20));
  const to = Object.fromEntries(log().map((x) => [x.to, x.text]));
  const block = "This is the Herdr office layout's Threads";
  assert.ok(!to.t2.includes(block), 'the server already told it, with the tools');
  assert.ok(to.t3.includes(block), 'office-say users still get it');
  assert.ok(to.t2.includes('Reply with: '), 'the reply footer stays for both');
  c.close();
  await removeCore(own);
});

test('one report thread per coordinator: team thread, inheritance, a split, and the defaults', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-team-`);
  const bin = `${own}/bin`;
  mkdirSync(bin);
  writeFileSync(`${bin}/kiro-cli`, '#!/bin/sh\nexit 0\n');
  chmodSync(`${bin}/kiro-cli`, 0o755);
  const tree = { t1: { name: 'ada', labels: { 'office.root': 't1' }, created: 1, agent: 'kiro-cli', cwd: '/w' } };
  const catalog = [{ key: 'kiro', name: 'Kiro', run: ['kiro-cli'], match: ['kiro-cli'], installed: true }];
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc({ 'office.catalog': catalog }, { t1: { created: 1, hire: 'helpers', max: 9, talk: 'family' } }) }));
  const env = { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree), HERDR_APP_HOME: '/h/app', OFFICE_HIRE_WAIT_MS: '1000', PATH: `${bin}:${process.env.PATH}` };
  const opened = [];
  const as = (who) => { const c = client(who, env); opened.push(c); return c; };
  const labels = () => JSON.parse(readFileSync(`${own}/labels.json`, 'utf8'));
  const doc = (id) => JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'))[`office.thread.${id}`].value;
  const ada = as('t1');
  // 3. Nothing passed and no report thread: one team thread, owned by ada, set as her office.thread.
  const h1 = data(await ada.call('helper_hire', { name: 'one', task: 'Look up A.' }));
  assert.match(h1.thread_from, /new team thread/);
  assert.equal(h1.thread_made, true);
  const team = h1.thread;
  assert.deepEqual([doc(team).from, doc(team).topic], ['t1', "ada's team"]);
  assert.equal(labels().t1['office.thread'], team, 'the caller now reports in its team thread');
  // 2. The next hire reuses it.
  const h2 = data(await ada.call('helper_hire', { name: 'two', task: 'Look up B.' }));
  assert.deepEqual([h2.thread, h2.thread_from], [team, 'your report thread (office.thread)']);
  assert.equal(h2.thread_made, false);
  assert.ok([h1.address, h2.address].every((a) => doc(team).members.includes(a) && labels()[a]['office.thread'] === team), 'each helper joins it and has it as office.thread');
  // 1. An explicit split.
  const side = data(await ada.call('thread_new', { topic: 'Side quest', text: 'x', kind: 'note' })).id;
  const h3 = data(await ada.call('helper_hire', { name: 'three', task: 'Look up C.', thread: side }));
  assert.deepEqual([h3.thread, h3.thread_from], [side, 'the thread you passed']);
  assert.equal(labels()[h3.address]['office.thread'], side);
  assert.ok(!doc(team).members.includes(h3.address), 'not in the team thread');
  // Down two levels: helper one's own hire goes to its report thread, the team thread.
  const one = as(h1.address);
  const g = data(await one.call('helper_hire', { name: 'grand', task: 'Look up A2.' }));
  assert.deepEqual([g.thread, g.thread_from], [team, 'your report thread (office.thread)'], 'a subtree reports in one place');
  const grand = as(g.address);
  const gg = data(await grand.call('helper_hire', { name: 'great', task: 'Look up A3.' }));
  assert.equal(gg.thread, team, 'and one level further down');
  // office_me: the report thread, and where it came from.
  assert.deepEqual(data(await ada.call('office_me', {})).report_thread, { id: team, topic: "ada's team", from: 'a team thread you own' });
  assert.deepEqual(data(await one.call('office_me', {})).report_thread, { id: team, topic: "ada's team", from: 'given by ada' });
  assert.deepEqual(data(await grand.call('office_me', {})).report_thread, { id: team, topic: "ada's team", from: 'inherited from ada' });
  // thread_say with no id posts to the report thread; thread_show and thread_list know it.
  const r = await one.call('thread_say', { kind: 'result', state: 'done', text: 'A is 42.' });
  assert.ok(!r.isError, JSON.stringify(r));
  assert.equal(data(r).id, team);
  assert.equal(doc(team).messages.at(-1).text, 'A is 42.');
  assert.equal(data(await one.call('thread_show', {})).id, team);
  const l = data(await one.call('thread_list', {}));
  assert.equal(l.report_thread, team);
  assert.ok(l.threads.find((t) => t.id === team).report_thread);
  const { teamTopic } = await import('../mods/office/mcp/office-helpers.mjs');
  assert.equal(teamTopic('ada', 'x'), "ada's team");
  assert.equal(teamTopic(['', null, 't7'], 'Look up three things.\nDetails'), "t7's team", 'an unnamed coordinator: its address, not the task');
  // An explicit id still wins.
  assert.equal(data(await ada.call('thread_show', { id: side })).id, side);
  for (const c of opened) c.close();
  await removeCore(own);
});

test('sub-teams: team: true, one budget for the tree, and the depth cap', async () => {
  const own = mkdtempSync(`${tmpdir()}/office-subteam-`);
  const bin = `${own}/bin`;
  mkdirSync(bin);
  writeFileSync(`${bin}/kiro-cli`, '#!/bin/sh\nexit 0\n');
  chmodSync(`${bin}/kiro-cli`, 0o755);
  // ada's desk may have 3 helpers in its whole tree. d1..d7 is a chain six levels deep.
  const tree = { t1: { name: 'ada', labels: { 'office.root': 't1' }, created: 1, agent: 'kiro-cli', cwd: '/w' } };
  for (let i = 1; i <= 7; i += 1) tree[`d${i}`] = { name: `deep${i}`, ...(i > 1 ? { parent: `d${i - 1}` } : {}), labels: { 'office.root': 'd1' }, created: 10 + i, agent: 'kiro-cli', cwd: '/w' };
  const catalog = [{ key: 'kiro', name: 'Kiro', run: ['kiro-cli'], match: ['kiro-cli'], installed: true }];
  const grants = { t1: { created: 1, hire: 'helpers', max: 3, talk: 'family' }, d1: { created: 11, hire: 'helpers', max: 50, talk: 'family' } };
  writeFileSync(`${own}/docs.json`, JSON.stringify({ 'office.settings': settingsDoc({ 'office.catalog': catalog }, grants) }));
  const env = { FAKE_HC_DIR: own, FAKE_HC_TERMINALS: JSON.stringify(tree), HERDR_APP_HOME: '/h/app', OFFICE_HIRE_WAIT_MS: '1000', PATH: `${bin}:${process.env.PATH}` };
  const opened = [];
  const as = (who) => { const c = client(who, env); opened.push(c); return c; };
  const labels = () => JSON.parse(readFileSync(`${own}/labels.json`, 'utf8'));
  const doc = (id) => JSON.parse(readFileSync(`${own}/docs.json`, 'utf8'))[`office.thread.${id}`].value;
  const sends = () => (existsSync(`${own}/sent.log`) ? readFileSync(`${own}/sent.log`, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  const ada = as('t1');
  // ada hires a sub-coordinator: it gets a team thread of its own, and reports in ada's.
  const sub = data(await ada.call('helper_hire', { name: 'cover', task: 'Increase test coverage of the parser. You coordinate this; hire as needed within the budget.', team: true }));
  const top = sub.thread;
  assert.ok(sub.team_thread && sub.team_thread !== top);
  assert.deepEqual([doc(top).from, doc(sub.team_thread).from], ['t1', sub.address], 'ada owns the top thread; the sub-coordinator owns its team thread');
  assert.deepEqual([labels()[sub.address]['office.thread'], labels()[sub.address]['office.report']], [sub.team_thread, top], 'two labels: its team, and where it reports');
  assert.ok(doc(top).members.includes(sub.address) && !doc(sub.team_thread).members.includes('t1'), 'it joins ada\'s thread; ada is not in its team thread');
  for (let i = 0; i < 60 && !sends().some((x) => x.to === sub.address); i += 1) await new Promise((r) => setTimeout(r, 50));
  const typed = sends().find((x) => x.to === sub.address).text;
  assert.ok(typed.includes(`You coordinate this part`) && typed.includes(`team thread ${sub.team_thread}`) && typed.includes(`Post one summary in thread ${top}`), typed);
  // Its workers go to its team thread, not ada's.
  const cover = as(sub.address);
  const w1 = data(await cover.call('helper_hire', { name: 'w-one', task: 'Tests for the lexer.' }));
  const w2 = data(await cover.call('helper_hire', { name: 'w-two', task: 'Tests for the printer.' }));
  assert.deepEqual([w1.thread, w2.thread], [sub.team_thread, sub.team_thread]);
  assert.ok(!doc(top).members.includes(w1.address), 'the top thread stays the desk\'s and the sub-coordinator\'s');
  // One budget for the whole tree: cover and its two workers use ada's 3.
  const over = await ada.call('helper_hire', { name: 'more', task: 'x' });
  assert.equal(data(over).error.code, 'no_budget');
  assert.match(data(over).error.message, /3 of 3/);
  assert.equal(data(await as(w1.address).call('office_me', {})).tree_budget.left, 0, 'the worker sees the same budget');
  // Workers report in the team thread, the summary lands in ada's.
  assert.equal(data(await as(w1.address).call('thread_say', { kind: 'result', state: 'done', text: 'Lexer at 95%.' })).id, sub.team_thread);
  const summary = await cover.call('thread_say', { kind: 'result', state: 'done', text: 'Parser coverage 62% to 91%.' });
  assert.equal(data(summary).id, top, 'with no id, its report thread');
  assert.equal(doc(top).messages.at(-1).text, 'Parser coverage 62% to 91%.');
  const me = data(await cover.call('office_me', {}));
  assert.deepEqual([me.report_thread.id, me.report_thread.from, me.team_thread.id], [top, 'given by ada', sub.team_thread]);
  // The depth cap: d7 is 6 levels below its desk; a helper of it would be 7.
  const deep = await as('d7').call('helper_hire', { name: 'too-deep', task: 'x' });
  assert.equal(data(deep).error.code, 'depth_cap');
  assert.match(data(deep).error.message, /7 levels below your desk, and the office allows 6/);
  assert.ok(!data(await as('d6').call('helper_hire', { name: 'just-fits', task: 'x' })).error, 'six levels is allowed');
  assert.equal(data(await ada.call('helper_hire', { name: 'x', task: 'x', team: 'yes' })).error.code, 'bad_input');
  for (const c of opened) c.close();
  await removeCore(own);
});

test('thread_rename and thread_owner', async () => {
  const lead = client('t1');
  const id = data(await lead.call('thread_new', { topic: 'Old', to: ['alice'], text: 'hi' })).id;
  let r = await lead.call('thread_rename', { id, topic: 'z'.repeat(81) });
  assert.equal(data(r).error.code, 'too_long');
  r = data(await lead.call('thread_rename', { id, topic: 'New topic' }));
  assert.equal(r.topic, 'New topic');
  assert.ok(r.delivery.length, 'members are told');
  r = await lead.call('thread_owner', { id, owner: 'ghost' });
  assert.equal(data(r).error.code, 'unknown_mention');
  r = data(await lead.call('thread_owner', { id, owner: 'docs' }));
  assert.equal(r.owner, 't3');
  assert.ok(r.members.includes('t3'));
  const shown = data(await lead.call('thread_show', { id }));
  assert.equal(shown.owner, 't3');
  assert.match(shown.shown.at(-1).text, /made t3 the owner/);
  lead.close();
});

test('thread_list limits and orders by activity', async () => {
  const lead = client('t1');
  const l = data(await lead.call('thread_list', { limit: 2 }));
  assert.equal(l.count, 2);
  assert.ok(l.threads[0].last_at >= l.threads[1].last_at);
  lead.close();
});

test('office-say still works over the shared module, same output', async () => {
  // The real spawn path: OFFICE_HC_TRANSPORT empty, so office-say starts fake-hc per call.
  const say = sayReal;
  const made = say('t1', 'new', 'CLI topic', '--to', 'alice');
  assert.equal(made.status, 0, made.stderr);
  const id = made.stdout.trim();
  assert.match(id, /^th-/);
  const r = say('t2', 'say', id, 'answer', 'hello @ghost and @lead');
  assert.equal(r.status, 0, r.stderr);
  const had = sent().length;
  assert.equal(r.stdout, 'no terminal @ghost\ndelivering to t1\n');
  await settle(had + 1);
  assert.ok(sent().at(-1).text.includes('Reply with: '), 'office-say keeps its footer');
  const long = say('t2', 'say', id, 'note', 'x'.repeat(4100), '--quiet');
  assert.equal(long.status, 1, 'too long is an error now, not a quiet cut');
  assert.equal(long.stderr, 'office-say: the text is 4100 characters and the limit is 4000; nothing was sent: shorten it, or add --split to send it in numbered parts\n');
  const shown = say('t2', 'show', id);
  assert.match(shown.stdout, new RegExp(`^${id}  \\[open\\]  CLI topic  \\(t1, t2\\)`));
  assert.ok(!shown.stdout.includes('x'.repeat(100)), 'nothing of it was stored');
  const para = (c) => `${c.repeat(60)}\n`.repeat(40);
  const parts = say('t2', 'say', id, 'result', '-', '--split', '--quiet', '--state', 'done', '--link', 'https://example.com/r', { input: para('a') + '\n' + para('b') + '\n' + para('c') });
  assert.equal(parts.status, 0, parts.stderr);
  const t = JSON.parse(readFileSync(`${dir}/docs.json`, 'utf8'))[`office.thread.${id}`].value;
  const split = t.messages.slice(-3);
  assert.deepEqual(split.map((m) => m.kind), ['status', 'status', 'result'], 'earlier parts are status; the result closes once');
  assert.deepEqual(split.map((m) => m.text.slice(-5)), ['(1/3)', '(2/3)', '(3/3)']);
  assert.ok(split.every((m, i) => m.text.startsWith('abc'[i])), 'cut at the blank lines, paragraphs whole');
  assert.ok(split.every((m) => m.text.length <= 4000));
  assert.equal(split[2].state, 'done');
  assert.deepEqual(split[2].links, ['https://example.com/r']);
  assert.ok(!split[0].links);
  assert.equal(say('t2', 'say', 'th-nonexistent', 'note', 'back').stdout, 'delivering to t1\n', 'a missing thread comes back, owned by the parent, as before');
  const bad = say('t2', 'say', id, 'shout', 'x');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /^office-say: usage: office-say say/);
  assert.equal(say('t2', 'rename', id, 'Renamed').stdout.split('\n')[0], `${id} is now "Renamed"`);
  assert.equal(say('t2', 'owner', id, 'docs').stdout.split('\n')[0], `${id} is now owned by t3`);
  assert.equal(say('t2', 'rm', id).stdout, `removed ${id}\n`);
});
