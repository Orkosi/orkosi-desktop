'use strict';

/**
 * seo-b-explorer.test.js — the pure part of the Backlinks and Competitors tabs of SEO: a typed address as a domain,
 * the numbers of a report read for its tiles, which refusal is which, how fresh a kept report is, the picks.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/seo/_seo-explorer-model.js');

test('a pasted address becomes the bare domain, and only a domain is worth asking about', async () => {
  const { cleanDomainInput, looksLikeDomain, linkParts, safeHref } = await model();
  assert.equal(cleanDomainInput(' https://www.Example.com:443/menu?x=1#top '), 'example.com');
  assert.equal(cleanDomainInput('//cdn.example.co.uk.'), 'cdn.example.co.uk');
  assert.equal(cleanDomainInput(''), '');
  assert.ok(looksLikeDomain('pier-kitchen.test'));
  assert.ok(!looksLikeDomain('pier kitchen'));
  assert.ok(!looksLikeDomain('localhost'));
  assert.deepEqual(linkParts('https://www.morning.test/ten-breakfasts?page=2'), { host: 'morning.test', path: '/ten-breakfasts?page=2' });
  assert.deepEqual(linkParts('https://morning.test/'), { host: 'morning.test', path: '' });
  assert.deepEqual(linkParts('not an address'), { host: 'not an address', path: '' });
  assert.equal(safeHref('javascript:alert(1)'), null);
  assert.equal(safeHref('https://a.test/b'), 'https://a.test/b');
});

test('the numbers of a report: followed share, the spread of positions and where a website stands', async () => {
  const { dofollowPercent, positionSpread, spreadReading, organicStanding, historySeries } = await model();
  assert.equal(dofollowPercent({ dofollow_share: 0.734 }), 73);
  assert.equal(dofollowPercent({ backlinks: 40, dofollow_backlinks: 10 }), 25);
  assert.equal(dofollowPercent({ backlinks: 0, dofollow_backlinks: 0 }), null);
  assert.equal(dofollowPercent({}), null);
  const spread = positionSpread({ top_3: 2, top_10: 6, top_20: 2, top_100: 10 });
  assert.equal(spread.total, 20);
  assert.equal(spread.bands[1].percent, 30);
  assert.equal(positionSpread(null).known, false);
  const reading = spreadReading(spread);
  assert.equal(reading.firstPage, 8);
  assert.equal(reading.share, 40);
  assert.equal(reading.largest.key, 'top_100');
  assert.equal(reading.most, false);
  assert.equal(spreadReading(positionSpread(null)), null);
  assert.equal(organicStanding({ keywords: 0 }).stage, 'unseen');
  assert.equal(organicStanding({ keywords: 4, traffic: 12, positions: { top_3: 1 } }).stage, 'early');
  assert.equal(organicStanding({ keywords: 90, traffic: 1200, positions: { top_3: 3, top_10: 9 } }).stage, 'established');
  assert.equal(organicStanding({}).stage, null);
  const history = historySeries([
    { date: '2026-11-01', new_backlinks: 3, lost_backlinks: null },
    { date: 'soon', new_backlinks: 9 },
    { date: '2026-10-01', new_backlinks: 1, lost_backlinks: 2 },
  ]);
  assert.deepEqual(
    history.rows.map((r) => r.date),
    ['2026-10-01', '2026-11-01'],
  );
  assert.equal(history.gained, 4);
  assert.equal(history.lost, 2);
  assert.equal(history.empty, false);
  assert.equal(historySeries([{ date: '2026-10-01' }]).empty, true);
});

test('a refusal is one of five kinds, each with calm words; a kept report says when it is old', async () => {
  const { errorKind, REFUSAL_WORDS, freshnessWords } = await model();
  assert.equal(errorKind({ code: 'PROVIDER_NOT_CONFIGURED', status: 424 }), 'gate');
  assert.equal(errorKind({ code: 'SEO_BACKLINKS_NOT_ENABLED' }), 'not_enabled');
  assert.equal(errorKind({ status: 429 }), 'busy');
  assert.equal(errorKind({ code: 'INVALID_DOMAIN' }), 'input');
  assert.equal(errorKind({ status: 500 }), 'other');
  assert.equal(errorKind(null), null);
  for (const kind of ['gate', 'not_enabled', 'busy', 'input', 'other']) assert.ok(kind in REFUSAL_WORDS);
  assert.equal(REFUSAL_WORDS.not_enabled.retry, false);
  assert.match(freshnessWords({ outdated: true }), /past its keeping time/);
  assert.match(freshnessWords({ stale: true }), /older copy/);
  assert.equal(freshnessWords({ fetched_at: 'x' }), '');
  assert.equal(freshnessWords(null), '');
});

test('the picks: one spelling per keyword, followed ones left out, all or none, and the ones to send', async () => {
  const { trackedKeys, pickableRows, togglePicked, toggleAllPicked, keywordsToTrack, toggleCompetitor, trackedSentence } = await model();
  const tracked = trackedKeys([
    { keyword: 'Harbor  Cafe', is_tracking: true },
    { keyword: 'old', is_tracking: false },
  ]);
  assert.ok(tracked.has('harbor cafe'));
  assert.ok(!tracked.has('old'));
  const rows = [{ keyword: 'harbor cafe' }, { keyword: 'Pier brunch' }, { keyword: 'pier brunch ' }, { keyword: 'old' }];
  assert.deepEqual(
    pickableRows(rows, tracked).map((r) => r.keyword),
    ['Pier brunch', 'old'],
  );
  let picked = togglePicked(new Set(), 'Pier brunch');
  assert.ok(picked.has('pier brunch'));
  picked = toggleAllPicked(picked, rows, tracked);
  assert.deepEqual([...picked].sort(), ['old', 'pier brunch']);
  assert.deepEqual(keywordsToTrack(picked, rows, tracked), ['Pier brunch', 'old']);
  assert.deepEqual([...toggleAllPicked(picked, rows, tracked)], []);
  assert.deepEqual(toggleCompetitor([], 'https://www.pier-kitchen.test/x', { own: 'harborcafe.test' }), {
    list: ['pier-kitchen.test'],
    refused: null,
  });
  assert.equal(toggleCompetitor(['a.test'], 'harborcafe.test', { own: 'https://harborcafe.test' }).refused, 'own');
  assert.equal(toggleCompetitor(['a.test', 'b.test', 'c.test'], 'd.test').refused, 'full');
  assert.equal(toggleCompetitor(['a.test'], 'nope').refused, 'invalid');
  assert.deepEqual(toggleCompetitor(['a.test'], 'a.test').list, []);
  assert.equal(trackedSentence({ added: 2, existing: 1 }), '2 keywords now followed, 1 already there.');
  assert.equal(trackedSentence({ added: 0, existing: 2 }), 'Those keywords were followed already.');
  assert.equal(trackedSentence({}, 3), '3 keywords sent to be followed.');
});
