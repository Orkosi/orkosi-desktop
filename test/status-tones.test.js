'use strict';

/**
 * status-tones.test.js — one map from a status word of the API to its tone and its words (kit.jsx StatusBadge):
 * the website's map, an unknown status in its own words on the muted tone, and the words always in sentence case.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

test('every status of the website’s map has its tone here; a status nobody listed is muted', async () => {
  const { STATUS_TONES, statusTone } = await import('../src/renderer/src/orkosi/status-tones.js');
  const expected = {
    muted: ['draft', 'local', 'pending', 'queued', 'cancelled', 'skipped', 'archived'],
    info: ['running', 'scheduled', 'publishing', 'processing', 'syncing', 'in_review', 'pending_review'],
    ok: ['active', 'published', 'synced', 'done', 'completed', 'fulfilled', 'connected', 'configured', 'pass'],
    warn: ['paused', 'warn', 'warning', 'expired', 'partial', 'needs_attention'],
    bad: ['failed', 'error', 'fail', 'disconnected', 'missing', 'disapproved'],
  };
  for (const [tone, words] of Object.entries(expected)) for (const word of words) assert.equal(statusTone(word), tone, word);
  assert.ok(Object.keys(STATUS_TONES).length >= 35, 'about 35 statuses');
  for (const tone of Object.values(STATUS_TONES)) assert.ok(['muted', 'info', 'ok', 'warn', 'bad'].includes(tone), tone);
  assert.equal(statusTone('something_new'), 'muted');
  assert.equal(statusTone(null), 'muted');
  assert.equal(statusTone(undefined), 'muted');
});

test('a status is looked up however it is written, and shown in sentence case', async () => {
  const { statusTone, statusLabel } = await import('../src/renderer/src/orkosi/status-tones.js');
  assert.equal(statusTone('Scheduled'), 'info');
  assert.equal(statusTone('In review'), 'info');
  assert.equal(statusTone('needs-attention'), 'warn');
  assert.equal(statusTone(' CONNECTED '), 'ok');
  assert.equal(statusLabel('in_review'), 'In review');
  assert.equal(statusLabel('needs_attention'), 'Needs attention');
  assert.equal(statusLabel('something_new'), 'Something new');
  assert.equal(statusLabel('Pending-Review'), 'Pending review');
  assert.equal(statusLabel(''), 'Draft', 'no status is a draft, as on the website');
  assert.equal(statusLabel(null), 'Draft');
});
