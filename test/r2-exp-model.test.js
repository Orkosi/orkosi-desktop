'use strict';

/**
 * r2-exp-model.test.js — the pure words of Explore, App health and Resource usage (screens/analytics/r2-exp-model.js):
 * the heat of a country and the legend, what a change is against, a figure nobody measured, the resolution of the
 * usage readings, the mark of a source, a device and a browser.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/analytics/r2-exp-model.js');

test('the heat of a country follows the website’s five steps', async () => {
  const m = await load();
  assert.equal(m.heatStep(0, 100), 0);
  assert.equal(m.heatStep(5, 0), 0);
  assert.equal(m.heatStep(5, 100), 1);
  assert.equal(m.heatStep(10, 100), 2);
  assert.equal(m.heatStep(25, 100), 3);
  assert.equal(m.heatStep(50, 100), 4);
  assert.equal(m.heatStep(80, 100), 5);
  assert.equal(m.heatStep(100, 100), 5);
  assert.equal(m.heatOf(100, 100), 100);
  assert.equal(m.heatOf(1, 100), 30);
  assert.equal(m.LEGEND.length, 6);
  assert.deepEqual(
    m.LEGEND.map((l) => l.step),
    [0, 1, 2, 3, 4, 5],
  );
});

test('a change is said against the period before it', async () => {
  const m = await load();
  assert.equal(m.previousWords('30d'), 'vs previous 30 days');
  assert.equal(m.previousWords('7d'), 'vs previous 7 days');
  assert.equal(m.previousWords('all'), 'vs previous period');
  assert.equal(m.previousWords(null), 'vs previous period');
});

test('a figure nobody measured says so, never 0', async () => {
  const m = await load();
  const n = (v) => String(v);
  assert.equal(m.measured(12, n), '12');
  assert.equal(m.measured(0, n), '0');
  assert.equal(m.measured(null, n), 'Not measured');
  assert.equal(m.measured(undefined, n), 'Not measured');
  assert.equal(m.measured('', n, 'None yet'), 'None yet');
  assert.equal(m.shareWords(0.553), '55%');
  assert.equal(m.shareWords(0), '0%');
  assert.equal(m.shareWords(undefined), 'Not measured');
});

test('the resolution of the usage readings is said in minutes or hours', async () => {
  const m = await load();
  assert.equal(m.resolutionWords(60), '1 min resolution');
  assert.equal(m.resolutionWords(300), '5 min resolution');
  assert.equal(m.resolutionWords(3600), '1 h resolution');
  assert.equal(m.resolutionWords(10800), '3 h resolution');
  assert.equal(m.resolutionWords(null), '');
  assert.equal(m.resolutionWords(0), '');
});

test('a source gets the network’s mark when the server names one, else its group’s glyph', async () => {
  const m = await load();
  assert.deepEqual(m.sourceMarkOf({ host: 'google.com', group: 'search', brand: 'google' }), { mark: 'google' });
  assert.deepEqual(m.sourceMarkOf({ host: 'chatgpt.com', group: 'ai', brand: 'chatgpt' }), { mark: 'openai' });
  assert.deepEqual(m.sourceMarkOf({ host: 'bing.com', group: 'search', brand: 'bing' }), { mark: 'microsoft' });
  assert.deepEqual(m.sourceMarkOf({ host: 'duckduckgo.com', group: 'search', brand: null }), { icon: 'search' });
  assert.deepEqual(m.sourceMarkOf({ host: '(direct)', group: 'direct', brand: null }), { icon: 'door-open' });
  assert.deepEqual(m.sourceMarkOf({ host: null }), { icon: 'door-open' });
  assert.deepEqual(m.sourceMarkOf({ host: 'example.org' }), { icon: 'link-2' });
  assert.deepEqual(m.sourceMarkOf({ source: 'newsletter', group: 'email' }), { icon: 'mail' });
  assert.deepEqual(m.sourceMarkOf({ host: 'x.com', group: 'social', brand: 'nobody-knows' }), { icon: 'share-2' });
});

test('a device and a browser get their glyph or mark', async () => {
  const m = await load();
  assert.equal(m.deviceIconOf('desktop'), 'monitor');
  assert.equal(m.deviceIconOf('Mobile'), 'smartphone');
  assert.equal(m.deviceIconOf('tablet'), 'tablet');
  assert.equal(m.deviceIconOf('bot'), 'bot');
  assert.equal(m.deviceIconOf(null), 'monitor-smartphone');
  assert.deepEqual(m.browserMarkOf('Chrome'), { mark: 'google' });
  assert.deepEqual(m.browserMarkOf('Edge'), { mark: 'microsoft' });
  assert.deepEqual(m.browserMarkOf('Safari'), { icon: 'compass' });
  assert.deepEqual(m.browserMarkOf('Samsung Internet'), { icon: 'smartphone' });
  assert.deepEqual(m.browserMarkOf('Firefox'), { icon: 'globe' });
  assert.deepEqual(m.browserMarkOf(null), { icon: 'globe' });
});
