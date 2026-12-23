'use strict';

/**
 * r2-prod-health-model.test.js — what the Product health dashboard decides without React: the one count of a report
 * and its groups, the score of each section, the words of the dial, the bars of the runs, the wait after a 429 and
 * the speed and search signals.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/product/r2-prod-health-model.js');

const rule = (id, section, status, extra = {}) => ({ id, section, status, owner: 'customer', ...extra });
const REPORT = {
  rules: [
    rule('privacy', 'launch', 'fail'),
    rule('favicon', 'launch', 'pass'),
    rule('images', 'speed', 'warn'),
    rule('cache', 'speed', 'fail', { owner: 'platform' }),
    rule('contrast', 'accessibility', 'pass'),
    rule('title', 'seo', 'pass'),
    rule('tests', 'code', 'skip'),
    rule('headers', 'security', 'unavailable'),
  ],
};

test('the one count: every check in one group, the groups add up, the percent is ready out of judged', async () => {
  const { readyCount } = await model();
  const c = readyCount(REPORT);
  assert.deepEqual(c, { ready: 3, total: 8, failed: 1, warn: 1, ours: 1, unavailable: 1, notChecked: 1, checked: 5, percent: 60 });
  assert.equal(c.ready + c.failed + c.warn + c.ours + c.unavailable + c.notChecked, c.total);
  // without rules, the stored counts; the total is at least the registry's floor
  const stored = readyCount({ pass_count: 18, fail_count: 2 });
  assert.equal(stored.percent, 90);
  assert.equal(stored.total, 100);
  // nothing judged is not 0%
  assert.equal(readyCount({ rules: [rule('a', 'launch', 'skip')] }).percent, null);
  assert.equal(readyCount(null).percent, null);
});

test('a score per section, only for sections with a rule; a platform row is counted apart', async () => {
  const { sectionScores } = await model();
  const scores = sectionScores(REPORT.rules);
  assert.deepEqual(
    scores.map((s) => [s.id, s.percent, s.tone, s.ours]),
    [
      ['launch', 50, 'bad', 0],
      ['speed', 0, 'warn', 1],
      ['accessibility', 100, 'ok', 0],
      ['seo', 100, 'ok', 0],
      ['security', null, 'muted', 0],
      ['code', null, 'muted', 0],
    ],
  );
  assert.deepEqual(sectionScores([]), []);
  assert.equal(sectionScores([rule('x', 'mystery', 'pass')])[0].id, 'other');
});

test('the dial says why when there is no number to say', async () => {
  const { dialWords, readyCount, healthVerdict } = await model();
  assert.equal(dialWords(REPORT, readyCount(REPORT)), null);
  assert.equal(dialWords({ ...REPORT, site_online: false }, readyCount(REPORT)).title, 'Not online yet');
  assert.equal(dialWords({ ...REPORT, paused: { since: '2026-12-01' } }, readyCount(REPORT)).title, 'Paused');
  assert.equal(dialWords({ rules: [] }, readyCount({ rules: [] })).title, 'Not scored yet');
  assert.deepEqual(healthVerdict(95), { label: 'Healthy', tone: 'ok' });
  assert.deepEqual(healthVerdict(60), { label: 'Needs work', tone: 'warn' });
  assert.deepEqual(healthVerdict(12), { label: 'In poor shape', tone: 'bad' });
  assert.equal(healthVerdict(null).tone, 'muted');
});

test('the words of the last run: who ran it, how long it took, whether it was the short run', async () => {
  const { lastRunWords, timingWords, partialRunWords } = await model();
  const ago = () => '3 minutes ago';
  assert.equal(lastRunWords({ checked_at: '2026-12-23T10:00:00Z', source: 'auto' }, ago), 'Checked 3 minutes ago, by itself.');
  assert.equal(lastRunWords({ checked_at: '2026-12-23T10:00:00Z', source: 'manual' }, ago), 'Checked 3 minutes ago, asked by a person.');
  assert.equal(lastRunWords({ checked_at: '2026-12-23T10:00:00Z' }, ago), 'Checked 3 minutes ago.');
  assert.equal(lastRunWords(null, ago), '');
  const bytes = (n) => `${Math.round(n / 1024)} KB`;
  assert.equal(timingWords({ seconds: 34.4, bytes: 812000 }, bytes), 'The run took 34 s and read 793 KB.');
  assert.equal(timingWords({ seconds: 12 }, bytes), 'The run took 12 s.');
  assert.equal(timingWords(null, bytes), '');
  assert.match(partialRunWords(20, 107), /held 20 of the 107 checks/);
  assert.equal(partialRunWords(107, 107), '');
  assert.equal(partialRunWords(null, 107), '');
});

test('the bars of the runs: oldest first, toned by the worst result', async () => {
  const { trendBars, barWords } = await model();
  const bars = trendBars([
    { id: 3, checked_at: '2026-12-23T12:00:00Z', status: 'pass', pass: 9, fail: 0, warn: 0 },
    { id: 2, checked_at: '2026-12-23T11:00:00Z', status: 'error', pass: 0, fail: 0 },
    { id: 1, checked_at: '2026-12-23T10:00:00Z', status: 'fail', pass: 7, fail: 1, warn: 1, source: 'manual' },
  ]);
  assert.deepEqual(
    bars.map((b) => [b.id, b.tone]),
    [
      [1, 'fail'],
      [2, 'none'],
      [3, 'pass'],
    ],
  );
  assert.equal(barWords(bars[0]), '7 ready, 1 to fix, 1 worth a look');
  assert.equal(barWords(bars[1]), 'the check could not run');
  assert.equal(trendBars([{ id: 5, status: 'pass', pass: 1, fail: 0, warn: 2 }])[0].tone, 'warn');
  assert.deepEqual(trendBars(null), []);
});

test('the wait after a refusal, and its words', async () => {
  const { waitSeconds, nextAllowedOf, runRefusalWords, usualRunSeconds, failedRunIsNews } = await model();
  const now = Date.parse('2026-12-23T10:00:00Z');
  assert.equal(waitSeconds('2026-12-23T10:00:45Z', now), 45);
  assert.equal(waitSeconds('2026-12-23T09:00:00Z', now), 0);
  assert.equal(waitSeconds(null, now), 0);
  assert.equal(waitSeconds('garbage', now), 0);
  assert.equal(nextAllowedOf({ details: [{ next_allowed_at: '2026-12-23T10:05:00Z' }] }), '2026-12-23T10:05:00Z');
  assert.equal(nextAllowedOf({ message: 'no' }), null);
  assert.match(runRefusalWords({ code: 'RATE_LIMITED' }), /checked a moment ago/);
  assert.match(runRefusalWords({ code: 'PRODUCT_PAUSED' }), /paused/);
  assert.match(runRefusalWords({ code: 'NOT_LIVE' }), /no published address/);
  assert.equal(runRefusalWords({ code: 'OTHER' }), null);
  assert.equal(usualRunSeconds(44.6), 45);
  assert.equal(usualRunSeconds(null), 30);
  assert.equal(failedRunIsNews({ status: 'failed', started_at: '2026-12-23T11:00:00Z' }, { checked_at: '2026-12-23T10:00:00Z' }), true);
  assert.equal(failedRunIsNews({ status: 'failed', started_at: '2026-12-23T09:00:00Z' }, { checked_at: '2026-12-23T10:00:00Z' }), false);
  assert.equal(failedRunIsNews({ status: 'done' }, null), false);
});

test('speed and search signals: the figures, their verdicts, and what is not measured', async () => {
  const { seoSignalsSummary } = await model();
  assert.equal(seoSignalsSummary(null), null);
  const s = seoSignalsSummary({
    checked_at: '2026-12-23T09:00:00Z',
    pagespeed: { status: 'ok', performance_score: 91, lcp_ms: 1900, cls: 0.02, inp_ms: 320 },
    search_console: {
      status: 'ok',
      days: 28,
      clicks: 84,
      impressions: 2310,
      ctr: 0.036,
      position: 11.2,
      top_queries: [{ query: 'a', clicks: 1 }, null],
    },
  });
  assert.deepEqual(s.speed.badge, { label: 'Fast', tone: 'ok' });
  assert.equal(s.speed.lcp, '1.9 s');
  assert.equal(s.speed.lcpGood, true);
  assert.equal(s.speed.cls, '0.02');
  assert.equal(s.speed.inp, '320 ms');
  assert.equal(s.speed.inpGood, false);
  assert.equal(s.search.clicks, 84);
  assert.equal(s.search.topQueries.length, 1);
  const slow = seoSignalsSummary({ pagespeed: { status: 'ok', performance_score: 40, lcp_ms: null, cls: null, inp_ms: null } });
  assert.equal(slow.speed.badge.label, 'Slow');
  assert.equal(slow.speed.lcp, null);
  assert.equal(slow.speed.lcpGood, null);
  const none = seoSignalsSummary({
    pagespeed: { status: 'unavailable' },
    search_console: { status: 'not_connected', next_step: 'Connect it.' },
  });
  assert.equal(none.speed.available, false);
  assert.equal(none.speed.badge, null);
  assert.match(none.speed.note, /not measured yet/);
  assert.equal(none.search.note, 'Connect it.');
});
