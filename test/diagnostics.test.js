'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createDiagnostics, describe, SEND_ROUTE, WINDOW_LINES_A_MINUTE } = require('../src/main/diagnostics');
const { exportName } = require('../src/main/diagnostics-ipc');
const { createStore } = require('../src/main/store');

const KEY = `ak_${'ab12'.repeat(12)}`;
const EMAIL = 'planted.person@example.test';

function setUp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-diag-'));
  const store = createStore({ dir });
  store.set({
    appearance: 'dark',
    hookToken: KEY,
    accounts: [{ email: EMAIL }],
    workspaces: [{ id: 'a', kind: 'task', title: 'Add hours' }],
  });
  let clock = Date.parse('2026-12-26T14:32:10.000Z');
  const diag = createDiagnostics({
    dir,
    version: '0.15.4',
    platform: 'darwin',
    arch: 'arm64',
    packaged: true,
    versions: { electron: '45.0.0', chrome: '140.0', node: '24.0' },
    home: '/Users/person',
    store,
    about: () => ({ stage: 'production', locale: 'en-GB' }),
    now: () => new Date(clock),
  });
  return { dir, store, diag, tick: (ms) => (clock += ms) };
}

test('an error is one redacted line; the state says how big the log is and what it last said', async () => {
  const { dir, diag, tick } = setUp();
  assert.deepEqual(diag.state(), {
    folder: path.join(dir, 'logs'),
    bytes: 0,
    files: 0,
    last: null,
    crash: null,
    lastCrashAt: null,
    sendRoute: SEND_ROUTE,
    crashReports: false,
  });
  const err = Object.assign(new Error(`Orkosi refused the key ${KEY} of ${EMAIL} in /Users/person/x`), { code: 'FORBIDDEN' });
  diag.error('app', err, { kind: 'uncaught' });
  tick(5000);
  diag.log('warn', 'app', 'something odd');
  const lines = fs
    .readFileSync(path.join(dir, 'logs', 'app.log'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].message, 'Orkosi refused the key [token] of [e-mail] in ~/x');
  assert.deepEqual(
    [lines[0].level, lines[0].source, lines[0].detail.code, lines[0].detail.kind],
    ['error', 'app', 'FORBIDDEN', 'uncaught'],
  );
  assert.match(lines[0].detail.stack, /^Error: Orkosi refused the key \[token\]/);
  assert.equal(lines[0].detail.stack.includes('/Users/person'), false);
  const state = diag.state();
  assert.ok(state.bytes > 100);
  assert.equal(state.files, 1);
  assert.deepEqual(state.last, { at: '2026-12-26T14:32:15.000Z', level: 'warn', source: 'app', message: 'something odd' });
  // what is thrown but is not an Error is still a line
  assert.deepEqual(describe('plain words'), { message: 'plain words', stack: null });
  assert.deepEqual(describe({ a: 1 }), { message: '{"a":1}', stack: null });
  assert.equal(describe(new Error('x')).code, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the export is one zip of redacted files; a planted key, e-mail and title are nowhere in it', async () => {
  const { readZip } = await import('./e2e/zip-read.mjs');
  const { dir, diag, store } = setUp();
  diag.error('window', new Error(`window broke with ${KEY}`), { kind: 'error' });
  // the terminals' process writes its own log beside the app's
  fs.writeFileSync(path.join(dir, 'logs', 'terminals.log'), `${JSON.stringify({ at: 'x', level: 'error', message: `pty ${EMAIL}` })}\n`);
  diag.crashed({ kind: 'window', reason: 'crashed', exitCode: 11 });
  const out = path.join(dir, 'out', 'diag.zip');
  const saved = diag.exportTo(out);
  assert.deepEqual(saved, {
    file: out,
    bytes: fs.statSync(out).size,
    entries: ['README.txt', 'about.json', 'settings.json', 'logs/app.log', 'logs/terminals.log', 'crash.json'],
  });
  const files = readZip(fs.readFileSync(out));
  assert.deepEqual([...files.keys()], saved.entries);
  const whole = [...files.values()].map((b) => b.toString('utf8')).join('\n');
  for (const planted of [KEY, EMAIL, 'Add hours', '/Users/person'])
    assert.equal(whole.includes(planted), false, `${planted} is not in the zip`);
  const about = JSON.parse(files.get('about.json').toString());
  assert.deepEqual(about, {
    app: 'Orkosi for desktop',
    version: '0.15.4',
    packaged: true,
    platform: 'darwin',
    arch: 'arm64',
    electron: '45.0.0',
    chrome: '140.0',
    node: '24.0',
    openSeconds: 0,
    exportedAt: '2026-12-26T14:32:10.000Z',
    stage: 'production',
    locale: 'en-GB',
  });
  const settings = JSON.parse(files.get('settings.json').toString());
  assert.deepEqual(settings, {
    environment: 'production',
    customOrigin: '',
    workspaceRoot: '',
    tab: 'orkosi',
    defaultAgent: '',
    appearance: 'dark',
    window: null,
    folders: { count: 1, task: 1 },
  });
  assert.match(files.get('logs/app.log').toString(), /"message":"window broke with \[token\]"/);
  assert.match(files.get('logs/app.log').toString(), /"message":"The window stopped working\."/);
  assert.match(files.get('logs/terminals.log').toString(), /pty \[e-mail\]/);
  assert.deepEqual(JSON.parse(files.get('crash.json').toString()), {
    at: '2026-12-26T14:32:10.000Z',
    kind: 'window',
    reason: 'crashed',
    exitCode: 11,
    seen: false,
  });
  assert.match(files.get('README.txt').toString(), /no key, token or password/);
  // the crash is offered until it is put away, and the report for the service carries the same facts
  assert.deepEqual(diag.state().crash, { at: '2026-12-26T14:32:10.000Z', reason: 'crashed' });
  const report = diag.report();
  assert.equal(JSON.stringify(report).includes(KEY), false);
  assert.deepEqual(Object.keys(report), ['about', 'crash', 'settings', 'log']);
  diag.dismissCrash();
  assert.equal(diag.state().crash, null);
  assert.equal(diag.state().lastCrashAt, '2026-12-26T14:32:10.000Z');
  assert.equal(store.get('lastCrash').seen, true);
  // a helper process gone is a line, never "the window"
  diag.crashed({ kind: 'GPU', reason: 'killed' });
  assert.equal(diag.state().crash, null);
  assert.match(diag.state().last.message, /A helper process ended: GPU\./);
  // emptied
  diag.clear();
  assert.equal(diag.state().bytes, 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the window’s lines are kept to sixty a minute; a crash report is sent only with the switch on and a route', async () => {
  const { dir, diag, store, tick } = setUp();
  for (let i = 0; i < WINDOW_LINES_A_MINUTE + 5; i += 1)
    diag.fromWindow({ level: 'error', message: `e${i}`, stack: 'at x\nat y', kind: 'error' });
  let lines = fs
    .readFileSync(path.join(dir, 'logs', 'app.log'), 'utf8')
    .trim()
    .split('\n');
  assert.equal(lines.length, WINDOW_LINES_A_MINUTE + 1);
  assert.match(lines[lines.length - 1], /More errors this minute were not written/);
  assert.deepEqual(JSON.parse(lines[0]).detail, { stack: 'at x\nat y', kind: 'error' });
  tick(61000);
  assert.equal(diag.fromWindow({ message: 'again' }), true);
  assert.equal(diag.fromWindow(), true, 'nothing said is still a line');
  lines = fs
    .readFileSync(path.join(dir, 'logs', 'app.log'), 'utf8')
    .trim()
    .split('\n');
  assert.equal(JSON.parse(lines[lines.length - 1]).message, 'An error without a message');
  assert.equal(JSON.parse(lines[lines.length - 1]).level, 'error');
  // the switch is off by default, and the service has no route yet: nothing is posted
  const posted = [];
  const post = async (route, body) => posted.push({ route, body });
  assert.equal(await diag.send({ post }), false);
  store.set({ crashReports: true });
  assert.equal(diag.state().crashReports, true);
  assert.equal(await diag.send({ post }), Boolean(SEND_ROUTE));
  assert.equal(posted.length, SEND_ROUTE ? 1 : 0);
  assert.equal(SEND_ROUTE, null, 'the website has no route for a desktop crash report yet (docs/api/ROUTES.md)');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('attached to the processes: an uncaught error, the window gone and opened again, a helper gone, the quit', () => {
  const { dir, diag, store } = setUp();
  const proc = new EventEmitter();
  const app = new EventEmitter();
  const contents = new EventEmitter();
  const waited = [];
  let reloaded = 0;
  diag.attach({ proc, app, contents, reload: () => (reloaded += 1), wait: (fn, ms) => (waited.push(ms), fn()) });
  proc.emit('uncaughtException', new Error('boom'));
  proc.emit('unhandledRejection', 'left over');
  contents.emit('render-process-gone', {}, { reason: 'clean-exit', exitCode: 0 });
  assert.equal(reloaded, 0, 'a clean exit is not a crash');
  contents.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 5 });
  assert.deepEqual([reloaded, waited], [1, [300]]);
  app.emit('child-process-gone', {}, { type: 'GPU', reason: 'killed', exitCode: 9 });
  app.emit('child-process-gone', {}, { type: 'Utility', reason: 'clean-exit' });
  app.emit('will-quit');
  const lines = fs
    .readFileSync(path.join(dir, 'logs', 'app.log'), 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  assert.deepEqual(
    lines.map((l) => [l.level, l.source, l.message]),
    [
      ['info', 'app', 'Orkosi for desktop 0.15.4 started.'],
      ['error', 'app', 'boom'],
      ['error', 'app', 'left over'],
      ['error', 'app', 'The window stopped working.'],
      ['error', 'app', 'A helper process ended: GPU.'],
      ['info', 'app', 'Quit.'],
    ],
  );
  assert.deepEqual(lines[3].detail, { kind: 'window', reason: 'crashed', exitCode: 5 });
  assert.equal(store.get('lastCrash').reason, 'crashed');
  assert.equal(exportName(new Date(2026, 11, 26, 9, 5)), 'Orkosi-diagnostics-2026-12-26-0905.zip');
  fs.rmSync(dir, { recursive: true, force: true });
});
