'use strict';

/**
 * radar-model.test.js — the Brand radar's figures and sentences (screens/seo/_radar-model.js): a first scan still
 * due is never a zero, the scan sentence and its gaps, the tone shares, the honest price of a scan with the places
 * billed on top, a schedule's monthly ceiling, and the facts read from a website's public records.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/seo/_radar-model.js');

test('no finished scan: the figures are due, not zero; a scan that failed or found nothing is a result', async () => {
  const { firstScanDue, firstScanWords } = await model();
  const monitor = { is_active: true, schedule: 'weekly', next_scan_at: '2026-12-29T06:00:00Z', paused_reason: null };
  assert.deepEqual(firstScanDue({ monitor, scans: [] }), { busy: false, byItself: true, nextAt: '2026-12-29T06:00:00Z' });
  assert.deepEqual(firstScanDue({ monitor, scans: [{ status: 'running' }], running: { status: 'running' } }), {
    busy: true,
    byItself: true,
    nextAt: null,
  });
  assert.deepEqual(firstScanDue({ monitor: { ...monitor, schedule: 'manual' }, scans: [] }), {
    busy: false,
    byItself: false,
    nextAt: null,
  });
  assert.deepEqual(firstScanDue({ monitor: { ...monitor, paused_reason: 'No credits' }, scans: [] }), {
    busy: false,
    byItself: false,
    nextAt: null,
  });
  assert.equal(firstScanDue({ monitor, scans: [{ status: 'failed' }] }), null);
  assert.equal(firstScanDue({ monitor, scans: [{ status: 'done', added: 0 }] }), null);
  assert.equal(firstScanDue(null), null);
  assert.equal(firstScanWords({ busy: true }).title, 'Reading the places you picked');
  assert.match(firstScanWords({ busy: false, byItself: false }).hint, /^Press Scan now/);
  assert.match(
    firstScanWords({ busy: false, byItself: true }, '29 Dec 2026, 06:00').hint,
    /^It runs 29 Dec 2026, 06:00, or press Scan now/,
  );
  assert.match(firstScanWords({ busy: false, byItself: true }, null).hint, /^It runs on its schedule/);
});

test('the scan sentence, the places that did not answer, and the tone shares', async () => {
  const { scanSentence, scanGaps, toneShares } = await model();
  assert.equal(scanSentence(null), 'No scan has run yet.');
  assert.equal(scanSentence({ status: 'running' }), 'Reading the places you picked. This takes a few minutes.');
  assert.equal(scanSentence({ status: 'failed', error: 'X did not answer.' }), 'X did not answer.');
  assert.equal(scanSentence({ status: 'failed' }), 'The last scan did not finish. Nothing was charged.');
  assert.equal(scanSentence({ status: 'done', added: 0 }), 'The last scan found nothing new.');
  assert.equal(scanSentence({ status: 'done', added: 1 }), 'The last scan found 1 new mention.');
  assert.equal(scanSentence({ status: 'done', added: 3, harmful: 1 }), 'The last scan found 3 new mentions, 1 of them harmful.');
  assert.deepEqual(
    scanGaps({
      sources: [
        { id: 'web', status: 'ok' },
        { id: 'reddit', status: 'failed', reason: 'Reddit did not answer in time.' },
        { id: 'x', label: 'X (Twitter)', status: 'skipped' },
        { id: 'youtube', status: 'failed' },
      ],
    }),
    ['Reddit: Reddit did not answer in time.', 'X (Twitter): skipped', 'YouTube: did not answer'],
  );
  assert.deepEqual(scanGaps(null), []);
  assert.deepEqual(toneShares({ positive: 2, neutral: 2, negative: 1 }), { positive: 40, neutral: 40, negative: 20, total: 5 });
  assert.deepEqual(toneShares({ positive: 1, neutral: 1, negative: 1 }), { positive: 33, neutral: 34, negative: 33, total: 3 });
  assert.deepEqual(toneShares(null), { positive: 0, neutral: 0, negative: 0, total: 0 });
});

const radar = {
  price: { credits: 25 },
  monitor: { sources: ['web', 'x'] },
  sources: [
    { id: 'web', paid: false },
    { id: 'x', label: 'X (Twitter)', paid: true, available: true, price: { credits: 45, basis: 'at_most', units: 20 } },
    { id: 'news', label: 'News index', paid: true, available: true, price: { credits: 3, basis: 'from' } },
    { id: 'youtube', label: 'YouTube', paid: true, available: false, price: { credits: 9, basis: 'at_most' } },
  ],
};

test('the price of one scan counts the places billed on top; a "from" place leaves the total open', async () => {
  const { scanPrice, monthlyMost, scanCostWords, scheduleCostWords, onTopWords, placePriceWords, scanEffects, gatePrice } = await model();
  const full = scanPrice(radar);
  assert.deepEqual(gatePrice(full), { credits: 70, ceiling: true });
  assert.deepEqual(gatePrice(scanPrice(radar, ['web'])), { credits: 25, ceiling: true });
  assert.deepEqual(gatePrice(scanPrice(radar, ['x', 'news'])), { credits: 25, open: true });
  assert.equal(gatePrice(null), null);
  assert.deepEqual(full, {
    scan: 25,
    places: [{ id: 'x', label: 'X (Twitter)', credits: 45, basis: 'at_most', units: 20 }],
    most: 70,
    open: false,
  });
  assert.equal(scanPrice({ price: { credits: null } }), null);
  assert.deepEqual(scanPrice(radar, ['web']), { scan: 25, places: [], most: 25, open: false });
  assert.equal(scanPrice(radar, ['web', 'x', 'news']).most, null);
  assert.equal(scanPrice(radar, ['web', 'youtube']).places.length, 0, 'a place that cannot be read is not charged');
  assert.deepEqual(monthlyMost('weekly', 25), { scans: 5, credits: 125 });
  assert.deepEqual(monthlyMost('daily', 70), { scans: 31, credits: 2170 });
  assert.equal(monthlyMost('manual', 25), null);
  assert.equal(monthlyMost('weekly', null), null);
  assert.equal(scanCostWords({ credits: 25 }), 'A scan costs 25 credits, and only when it finds something new.');
  assert.equal(scanCostWords(null), 'A scan is charged only when it finds something new.');
  assert.equal(
    scanCostWords({ credits: 25 }, full),
    'A scan costs 25 credits, and only when it finds something new. X (Twitter) is billed on top for what a scan reads there, new or not: one scan costs at most 70 credits.',
  );
  assert.match(
    onTopWords(scanPrice(radar, ['x', 'news'])),
    /X \(Twitter\) and News index are billed on top .* so a scan can cost more than that\.$/,
  );
  assert.equal(onTopWords(scanPrice(radar, ['web'])), '');
  assert.equal(
    scheduleCostWords({ credits: 25 }, 'weekly'),
    'A scan costs 25 credits, and only when it finds something new. Every week is at most 5 scans a month: 125 credits a month at most.',
  );
  assert.match(scheduleCostWords({ credits: 25 }, 'weekly', full), /350 credits a month at most\.$/);
  assert.match(scheduleCostWords({ credits: 25 }, 'daily', scanPrice(radar, ['x', 'news'])), /Every day is at most 31 scans a month\.$/);
  assert.match(scheduleCostWords({ credits: 25 }, 'manual'), /Nothing is charged until you start one\.$/);
  assert.equal(placePriceWords({ credits: 45, basis: 'at_most', units: 20 }), 'At most 45 credits a scan on top (20 posts).');
  assert.equal(placePriceWords({ credits: 1, basis: 'at_most' }), 'At most 1 credit a scan on top.');
  assert.equal(placePriceWords({ credits: 3, basis: 'from' }), 'From 3 credits a scan on top.');
  assert.equal(placePriceWords(null), '');
  assert.deepEqual(scanEffects(full), [
    'The scan itself costs 25 credits, and only when it finds something new',
    'X (Twitter): billed on top for what the scan reads there, new or not',
    'It runs in the background and takes a few minutes',
  ]);
  assert.equal(scanEffects(scanPrice(radar, ['web'])).length, 2);
});

test("a website's public records as facts; one still being read is said so, never 'could not'", async () => {
  const { siteFacts, ageWords, threatWords, siteBeingRead, siteSettled } = await model();
  assert.deepEqual(
    siteFacts({
      registration: { age_days: 3300, registrar: 'Gandi' },
      network: { hosting_provider: 'Hetzner', country: 'DE' },
      certificate: { trusted: true },
      threats: { flagged: false, asked: ['Google Safe Browsing', 'URLhaus'] },
      mail: { spf: true, dmarc: 'reject' },
      technologies: [{ name: 'WordPress' }, 'Cloudflare', null],
    }),
    [
      ['Registered', '9 years ago'],
      ['Registrar', 'Gandi'],
      ['Hosted by', 'Hetzner'],
      ['Country', 'DE'],
      ['Certificate', 'Valid'],
      ['Threat lists', 'Not listed (Google Safe Browsing, URLhaus)'],
      ['E-mail protection', 'SPF and DMARC'],
      ['Built with', 'WordPress, Cloudflare'],
    ],
  );
  assert.deepEqual(siteFacts({ certificate: { trusted: false, error: 'expired' }, mail: { spf: false, dmarc: 'none' } }), [
    ['Certificate', 'Not valid: expired'],
    ['E-mail protection', 'no SPF, DMARC none'],
  ]);
  assert.deepEqual(siteFacts(null), []);
  assert.equal(ageWords(6), '6 days');
  assert.equal(ageWords(1), '1 day');
  assert.equal(ageWords(200), '6 months');
  assert.equal(ageWords(null), null);
  assert.equal(threatWords({ flagged: true, by: ['URLhaus'], asked: ['URLhaus'] }), 'Listed by URLhaus');
  assert.equal(threatWords({ flagged: false, asked: [] }), null, 'silence is never shown as not listed');
  assert.equal(siteBeingRead({ pending: true }), true);
  assert.equal(siteBeingRead({ pending: true, checked_at: '2026-12-01' }), false);
  assert.equal(siteSettled({ pending: true }), null);
  assert.deepEqual(siteSettled({ pending: true, checked_at: 'x', risk: 'low' }), { checked_at: 'x', risk: 'low' });
  assert.deepEqual(siteSettled({ risk: 'low' }), { risk: 'low' });
});
