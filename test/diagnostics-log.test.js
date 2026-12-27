'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createLogFile, fileNames, MOST_LINE } = require('../src/daemon/log-file');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-log-'));

test('a log is lines of JSON with their time, cleaned before they land, and never bigger than its cap', (t) => {
  const writes = t.mock.method(fs, 'appendFileSync');
  const dir = temp();
  let tick = 0;
  const log = createLogFile({
    dir: path.join(dir, 'logs'),
    name: 'app',
    maxBytes: 600,
    keep: 2,
    now: () => new Date(1767000000000 + (tick += 1000)),
    clean: (text) => text.replace(/secret-\w+/g, '[redacted]'),
  });
  assert.equal(log.size(), 0);
  assert.equal(log.last(), null);
  assert.equal(log.read(), '');
  assert.deepEqual(log.files(), []);
  assert.equal(log.write({ level: 'info', source: 'app', message: 'started with secret-abc' }), true);
  const first = JSON.parse(fs.readFileSync(log.file, 'utf8').trim());
  assert.deepEqual(first, { at: '2025-12-29T09:20:01.000Z', level: 'info', source: 'app', message: 'started with [redacted]' });
  // Windows exposes the writable bit but not POSIX owner permissions. Verify
  // the creation request on all platforms and the permissions the OS exposes.
  assert.equal(writes.mock.calls[0].arguments[2].mode, 0o600);
  if (process.platform === 'win32') fs.accessSync(log.file, fs.constants.R_OK | fs.constants.W_OK);
  else assert.equal(fs.statSync(log.file).mode & 0o777, 0o600);
  // many lines: the file turns over, the older ones shift, the one past `keep` goes
  for (let i = 0; i < 40; i += 1) log.write({ level: 'error', source: 'app', message: `line ${i} ${'x'.repeat(40)}` });
  const files = log.files();
  assert.deepEqual(files, fileNames(path.join(dir, 'logs'), 'app', 2));
  for (const f of files) assert.ok(fs.statSync(f).size <= 600, `${path.basename(f)} is within the cap`);
  assert.ok(log.size() <= 3 * 600);
  // read: oldest first, every file; the last line is the newest
  const lines = log.read().trim().split('\n');
  assert.ok(lines.length < 41, 'the oldest lines are gone');
  assert.equal(JSON.parse(lines[lines.length - 1]).message, `line 39 ${'x'.repeat(40)}`);
  assert.equal(log.last().message, `line 39 ${'x'.repeat(40)}`);
  for (let i = 1; i < lines.length; i += 1) assert.ok(JSON.parse(lines[i - 1]).at < JSON.parse(lines[i]).at, 'in order');
  // the end of it only, cut at a line
  const tail = log.read(200);
  assert.ok(tail.length <= 200);
  assert.doesNotThrow(() => JSON.parse(tail.trim().split('\n')[0]));
  log.clear();
  assert.deepEqual(log.files(), []);
  assert.equal(log.size(), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('one huge line is cut, and a disk that refuses does not throw', () => {
  const dir = temp();
  const log = createLogFile({ dir: path.join(dir, 'logs'), name: 'terminals' });
  assert.equal(log.write({ level: 'error', message: 'y'.repeat(100000) }), true);
  const written = fs.readFileSync(log.file, 'utf8');
  assert.ok(written.length <= MOST_LINE + 8);
  // (the cut falls inside the last field, the message, and the line is closed after it: still a line of JSON)
  assert.equal(log.last().level, 'error');
  assert.match(log.last().message, /^y+…$/);
  // the folder of the log is a file: nothing can be written there, and nothing is thrown
  fs.writeFileSync(path.join(dir, 'blocked'), '');
  const refused = createLogFile({ dir: path.join(dir, 'blocked'), name: 'app' });
  assert.equal(refused.write({ level: 'info', message: 'x' }), false);
  assert.equal(refused.size(), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
