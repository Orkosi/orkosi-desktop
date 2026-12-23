'use strict';

/**
 * attachments.test.js — a picture pasted into a chat becomes a file the coding tool is given the path of.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAttachments, MAX_BYTES } = require('../src/main/attachments');

test('a pasted picture is kept as a file of its terminal, and goes with it', () => {
  const dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-attach-'))), 'attachments');
  let clock = 1000;
  const attachments = createAttachments({ dir, now: () => clock });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

  const one = attachments.save('t-1', 'image/png', png);
  const two = attachments.save('t-1', 'image/jpeg', png.buffer);
  assert.equal(path.dirname(one), path.join(dir, 't-1'));
  assert.match(path.basename(one), /^pasted-1000-1\.png$/);
  assert.match(path.basename(two), /^pasted-1000-2\.jpg$/);
  assert.deepEqual([...fs.readFileSync(one)], [...png]);
  assert.deepEqual([...fs.readFileSync(two)], [...png]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(one).mode & 0o777, 0o600, 'for this person only');

  // only pictures, of a size a tool can take, for a terminal with a plain name
  assert.throws(() => attachments.save('t-1', 'text/html', png), /Only a picture/);
  assert.throws(() => attachments.save('t-1', 'image/svg+xml', png), /Only a picture/);
  assert.throws(() => attachments.save('../t-1', 'image/png', png), /Only a picture/);
  assert.throws(() => attachments.save('t-1', 'image/png', new Uint8Array(0)), /empty/);
  assert.throws(() => attachments.save('t-1', 'image/png', new Uint8Array(MAX_BYTES + 1)), /too large/);

  // another terminal's pictures stay when one is closed
  const other = attachments.save('t-2', 'image/webp', png);
  attachments.forget('t-1');
  assert.equal(fs.existsSync(one), false);
  assert.equal(fs.existsSync(other), true);
  attachments.forget('../..'); // a name that is not a terminal's removes nothing
  assert.equal(fs.existsSync(other), true);

  // what a crash left behind goes after a week
  assert.equal(attachments.sweep(), 0);
  clock = Date.now() + 8 * 24 * 3600 * 1000;
  assert.equal(attachments.sweep(), 1);
  assert.equal(fs.existsSync(other), false);
  assert.equal(createAttachments({ dir: path.join(dir, 'none') }).sweep(), 0);
});
