'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { zipOf, crc32, dosTime } = require('../src/main/zip');

test('a zip written in memory is read back whole, entry by entry, stored or deflated', async () => {
  const { readZip } = await import('./e2e/zip-read.mjs');
  const long = 'the same words again and again '.repeat(200);
  const bytes = Buffer.from([0, 255, 1, 254, 2, 253, 3, 252]); // too small and too random to shrink: stored as it is
  const zip = zipOf([
    { name: 'README.txt', data: 'hello' },
    { name: 'logs/app.log', data: long, at: new Date(2026, 11, 26, 14, 32, 10) },
    { name: '/bytes.bin', data: bytes },
    { name: 'empty.txt', data: '' },
    { name: 'nøme ünicode.txt', data: 'ü' },
  ]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  const files = readZip(zip);
  assert.deepEqual([...files.keys()], ['README.txt', 'logs/app.log', 'bytes.bin', 'empty.txt', 'nøme ünicode.txt']);
  assert.equal(files.get('README.txt').toString(), 'hello');
  assert.equal(files.get('logs/app.log').toString(), long);
  assert.deepEqual([...files.get('bytes.bin')], [...bytes]);
  assert.equal(files.get('empty.txt').length, 0);
  assert.equal(files.get('nøme ünicode.txt').toString(), 'ü');
  // the long entry shrank
  assert.ok(zip.length < long.length / 2, `the zip (${zip.length} bytes) should be far smaller than its text (${long.length})`);
  // the checksum and the time are the ones of the format
  assert.equal(crc32(Buffer.from('hello')), 0x3610a686);
  assert.deepEqual(dosTime(new Date(2026, 11, 26, 14, 32, 10)), { time: (14 << 11) | (32 << 5) | 5, day: (46 << 9) | (12 << 5) | 26 });
  assert.deepEqual(dosTime(new Date('not a date')), dosTime(new Date(1980, 0, 1)));
  // the system's own unzip agrees, where there is one
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-zip-')), 'a.zip');
  fs.writeFileSync(file, zip);
  const unzip = spawnSync('unzip', ['-t', file], { encoding: 'utf8' });
  if (unzip.error?.code !== 'ENOENT') assert.match(unzip.stdout, /No errors detected/);
  fs.rmSync(path.dirname(file), { recursive: true, force: true });
});
