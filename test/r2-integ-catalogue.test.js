'use strict';

/**
 * r2-integ-catalogue.test.js — the figures of the catalogues of Integrations and Widgets (_r2-integ-catalogue.js):
 * the services on, the widgets by state, the websites of the tag, the connected tools.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/integrations/_r2-integ-catalogue.js');

test('built-in: the server meta first, the rows when it has none; Stripe is the one mark', async () => {
  const m = await load();
  const rows = [
    { id: 'email', on: true },
    { id: 'payments', on: false },
  ];
  const builtIn = {
    fee_pct: 10,
    platforms: [
      { id: 'openai', does: [{ id: 'image' }, { id: 'text' }] },
      { id: 'tavily', does: [{ id: 'search' }] },
    ],
  };
  assert.deepEqual(m.builtInFigures(rows, { total: 6, on: 4 }, builtIn), { total: 6, on: 4, needs: 2, platforms: 2, does: 3, fee: 10 });
  assert.deepEqual(m.builtInFigures(rows, undefined, undefined), { total: 2, on: 1, needs: 1, platforms: 0, does: 0, fee: null });
  assert.equal(m.builtInFigures([], {}, { platforms: [] }).fee, null, 'a fee the answer did not give is not 0');
  assert.equal(m.serviceMark({ id: 'payments' }), 'stripe');
  assert.equal(m.serviceMark({ id: 'email' }), null);
});

test('widgets: on, live on the site, waiting for set-up, not installed', async () => {
  const m = await load();
  const body = {
    data: [
      { id: 'a', installed: true, enabled: true, site: { on_site: true, needs_setup: false, set_up: true } },
      { id: 'b', installed: true, enabled: true, site: { on_site: false, needs_setup: true, set_up: false } },
      { id: 'c', installed: true, enabled: false, site: { on_site: false } },
      { id: 'd', installed: false, enabled: false },
    ],
    meta: { kit_version: '1.4.0' },
  };
  assert.deepEqual(m.widgetFigures(body), { total: 4, installed: 3, on: 2, live: 1, setUp: 1, notInstalled: 1, kit: '1.4.0' });
  assert.equal(m.versionChip({ installed: true, shipping: 'built_in' }), 'built in');
  assert.equal(m.versionChip({ installed: true, shipping: 'platform', version: '2.1' }), 'v2.1');
  assert.equal(m.versionChip({ installed: false, version: '2.1' }), null);
});

test('the websites of the tag and the parts on', async () => {
  const m = await load();
  const embed = {
    sites: [{ installed: true }, { installed: false }],
    sites_limit: 10,
    parts: { analytics: { enabled: true }, chat: { enabled: false }, blog: { element: 'x' } },
  };
  assert.deepEqual(m.sitesFigures(embed), { total: 2, seen: 1, waiting: 1, limit: 10, left: 8, partsOn: 1, parts: 2 });
  assert.equal(m.sitesFigures({}).left, null, 'no limit known: no room figure');
});

test('the tools: connected, to reconnect, and the month over the ones that report it', async () => {
  const m = await load();
  const tools = [
    { connected: true, usage: { calls_month: 12, cost_cents_month: 340 } },
    { connected: false, state: 'expired', usage: { calls_month: 0, cost_cents_month: 0 } },
    { connected: false, state: 'coming_soon' },
  ];
  assert.deepEqual(m.toolFigures(tools), { total: 3, connected: 1, expired: 1, soon: 1, calls: 12, cost: 340 });
  assert.equal(m.toolFigures([{ connected: true }]).calls, null, 'no usage answered: not 0');
});
