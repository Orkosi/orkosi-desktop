'use strict';

/**
 * r2-prod-conn-model.test.js — what the Connections list decides without React: the mark of a row, the three figures
 * of the head and the tabs of the families.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/connections/r2-prod-conn-model.js');

test('the mark of a row: platform, ad provider, channel kind, app slug, or the service in its title', async () => {
  const { markIdOf, adsMarkOf } = await model();
  assert.equal(markIdOf({ platform: 'instagram' }), 'instagram');
  assert.equal(markIdOf({ provider: 'meta' }), 'meta_ads');
  assert.equal(markIdOf({ provider: 'google_ads' }), 'google_ads');
  assert.equal(markIdOf({ kind: 'whatsapp' }), 'whatsapp');
  assert.equal(markIdOf({ slug: 'gmail' }), 'gmail');
  assert.equal(markIdOf({ title: 'Stripe' }), 'stripe');
  assert.equal(markIdOf({ title: 'Google Search Console' }), 'google_search_console');
  assert.equal(markIdOf({ title: 'API keys' }), null);
  assert.equal(markIdOf(null), null);
  assert.equal(adsMarkOf(''), null);
  assert.equal(adsMarkOf('microsoft_advertising'), 'microsoft_advertising');
});

test('the head counts connected, attention and to connect; rows of other pages count in neither', async () => {
  const { headFigures } = await model();
  const rows = [
    { state: ['Connected', 'ok'], button: 'Manage' },
    { state: ['Login expired', 'bad'], button: 'Manage' },
    { state: ['Finish setup', 'warn'], button: 'Choose accounts' },
    { button: 'Connect' },
    { button: 'Connect another' },
    { state: ['Soon', 'muted'] },
    { button: 'Open' },
  ];
  assert.deepEqual(headFigures(rows), { connected: 1, attention: 2, toConnect: 2 });
  assert.deepEqual(headFigures([]), { connected: 0, attention: 0, toConnect: 0 });
  assert.deepEqual(headFigures(null), { connected: 0, attention: 0, toConnect: 0 });
});

test('the strip: All first with the sum, then every family with its icon and count', async () => {
  const { familyTabs } = await model();
  const tabs = familyTabs(
    [
      { id: 'social', label: 'Social media' },
      { id: 'ads', label: 'Ad accounts' },
      { id: 'mystery', label: 'Mystery' },
    ],
    (id) => ({ social: 5, ads: 2, mystery: 0 })[id],
  );
  assert.deepEqual(
    tabs.map((t) => [t.id, t.icon, t.count]),
    [
      ['all', 'layout-grid', 7],
      ['social', 'share-2', 5],
      ['ads', 'megaphone', 2],
      ['mystery', 'layout-grid', 0],
    ],
  );
});
