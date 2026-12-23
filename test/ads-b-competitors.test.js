// The words around an ad of a public library (screens/ads/_competitors-model.js), without the screen.
const test = require('node:test');
const assert = require('node:assert/strict');

const TODAY = '2026-12-23';

test('how long an ad ran, and the mark of one that ran for months', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_competitors-model.js');
  const running = { started_at: '2026-10-01', stopped_at: null, active: true };
  assert.equal(m.statusOf(running, TODAY), 'running');
  assert.equal(m.runLengthText(running, TODAY), 'Running for 84 days');
  assert.equal(m.ranLong(running, TODAY), false);
  const old = { started_at: '2025-01-15', active: true };
  assert.equal(m.runLengthText(old, TODAY), 'Running for 23 months');
  assert.equal(m.ranLong(old, TODAY), true);
  const stopped = { started_at: '2026-11-01', stopped_at: '2026-11-10', active: false };
  assert.equal(m.statusOf(stopped, TODAY), 'stopped');
  assert.equal(m.runLengthText(stopped, TODAY), 'Ran for 10 days');
  assert.equal(m.runText(stopped, TODAY), 'Ran from 2026-11-01 to 2026-11-10');
  const saved = { started_at: '2026-06-01', saved_at: '2026-12-01' };
  assert.equal(m.statusOf(saved, TODAY), null);
  assert.match(m.runLengthText(saved, TODAY), /^Had run for 6 months when you saved it$/);
  const savedWhileRunning = { ...saved, active: true }; // (the search's snapshot, kept with the ad)
  assert.equal(m.statusOf(savedWhileRunning, TODAY), null);
  assert.match(m.runLengthText(savedWhileRunning, TODAY), /^Had run for 6 months when you saved it$/);
  assert.equal(m.runLength({ started_at: null }), null);
});

test('the facts of a card, the library, the texts and the brief for one own version', async () => {
  const m = await import('../src/renderer/src/orkosi/screens/ads/_competitors-model.js');
  const ad = {
    source: 'meta',
    page_name: 'Dock Bakery',
    started_at: '2026-10-01',
    active: true,
    platforms: ['facebook', 'instagram'],
    reach: 12400,
    format: 'video',
    paid_by: 'Dock Holdings',
    titles: ['Weekend tables', 'Sunday tables'],
    bodies: ['Warm bread from seven in the morning.'],
  };
  assert.deepEqual(m.factsOf(ad, TODAY), [
    'Running since 2026-10-01',
    'Running for 84 days',
    'A video ad',
    'On Facebook, Instagram',
    'Seen by 12,400 people in the European Union',
    'Paid for by Dock Holdings',
  ]);
  assert.equal(m.sourceName('linkedin'), 'LinkedIn');
  assert.equal(m.sourceName(undefined), 'Meta');
  assert.equal(m.impressionsText({ impressions: { from: 1000, to: 5000 } }), 'Shown 1,000 to 5,000 times');
  const t = m.textsOf(ad);
  assert.equal(t.headline, 'Weekend tables');
  assert.deepEqual(t.otherHeadlines, ['Sunday tables']);
  assert.equal(m.hasNoWords({ bodies: [], titles: [] }), true);
  assert.match(
    m.remixBrief(ad),
    /^An ad in the spirit of one by Dock Bakery whose headline was "Weekend tables" and which said: "Warm bread/,
  );
  assert.deepEqual(m.textToTags('Offer, question first, offer, '), ['offer', 'question first']);
  assert.equal(m.tagsToText(['a', 'b']), 'a, b');
});
