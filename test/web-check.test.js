/**
 * web-check.test.js — the two checks that say whether the app is in step with the website (`npm run web:check`):
 * what the website's bar changed since the copy, and whether the service still answers a route a screen asks.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const scripts = path.join(__dirname, '..', 'scripts');
const load = (name) => import(require('node:url').pathToFileURL(path.join(scripts, name)).href);

const bar = () => ({
  sections: [{ id: 'grow', label: 'Grow' }],
  groups: [{ id: 'g-ads', label: 'Paid Ads', section: 'grow', icon: 'megaphone' }],
  pages: [
    { id: 'ads', label: 'Ads', group: 'g-ads', icon: 'megaphone', scope: 'product', path: '/ads' },
    { id: 'ads-tracking', label: 'Pixel & tracking', group: 'g-ads', icon: 'target', scope: 'product', path: '/ads/tracking' },
  ],
});

test('the same bar has nothing to say', async () => {
  const { diffNav } = await load('nav-diff.mjs');
  assert.deepEqual(diffNav(bar(), bar()), []);
});

test('a page the website gained, lost, renamed or moved is named', async () => {
  const { diffNav } = await load('nav-diff.mjs');
  const web = bar();
  web.pages.push({ id: 'ads-keywords', label: 'Keywords', group: 'g-ads', icon: 'search', scope: 'product', path: '/ads/keywords' });
  web.pages[1].label = 'Tracking';
  web.pages[0].path = '/paid-ads';
  const lines = diffNav(bar(), web);
  assert.ok(lines.includes('new page on the website: ads-keywords (Keywords)'));
  assert.ok(lines.some((l) => l.startsWith('page ads-tracking changed its label (Pixel & tracking → Tracking)')));
  assert.ok(lines.some((l) => l.startsWith('page ads changed its path (/ads → /paid-ads)')));
  const lost = bar();
  lost.pages.pop();
  assert.deepEqual(diffNav(bar(), lost), ['page gone from the website: ads-tracking (Pixel & tracking)']);
});

test('the same pages in another order are named once', async () => {
  const { diffNav } = await load('nav-diff.mjs');
  const web = bar();
  web.pages.reverse();
  assert.deepEqual(diffNav(bar(), web), ['the pages stand in another order on the website']);
});

test('an icon the website gained, redrew or dropped is named', async () => {
  const { diffIcons } = await load('nav-diff.mjs');
  const copy = { house: ['#.'], bell: ['.#'] };
  assert.deepEqual(diffIcons(copy, { house: ['#.'], bell: ['.#'] }), []);
  assert.deepEqual(diffIcons(copy, { house: ['##'], star: ['#.'] }), [
    'icon redrawn on the website: house',
    'new icon on the website: star',
    'icon gone from the website: bell',
  ]);
});

test("the copy of the bar remembers the website's commit it was taken from", () => {
  const nav = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'src', 'orkosi', 'nav.json'), 'utf8'));
  assert.match(nav.source.commit, /^[0-9a-f]{7,40}$/);
  assert.ok(!Number.isNaN(Date.parse(nav.source.date)));
});

test("a route is read from the service's inventory and found for what a screen asks", async () => {
  const { parseRoutes, answeredBy, callOf } = await load('api-match.mjs');
  const routes = parseRoutes(
    [
      '| Method | Path | Route guards | Public |',
      '|---|---|---|---|',
      '| GET | `/api/tasks/dashboard` | — |  |',
      '| GET | `/api/products/:id/domains` | — |  |',
      '| POST | `/api/ads/campaigns/:id/${action}` | — |  |',
      '| ALL | `/api/hooks/:name` | — | **public** |',
    ].join('\n'),
  );
  assert.equal(routes.length, 4);
  assert.deepEqual(callOf('GET /products/:app/domains'), { method: 'GET', path: '/api/products/:app/domains' });
  // the name of a part is free: :app meets :id
  assert.ok(answeredBy(routes, callOf('GET /products/:app/domains')));
  // a fixed word of the app meets a part the service leaves open
  assert.ok(answeredBy(routes, callOf('POST /ads/campaigns/:id/pause')));
  assert.ok(answeredBy(routes, callOf('PUT /hooks/stripe')));
  // a value the app sends never meets a fixed word of the service alone
  assert.equal(answeredBy(routes, callOf('GET /tasks/:id')), null);
  // another method, another length: not answered
  assert.equal(answeredBy(routes, callOf('DELETE /products/:id/domains')), null);
  assert.equal(answeredBy(routes, callOf('GET /products/:id/domains/:domain')), null);
});

test('a route the inventory writes another way carries its proof', () => {
  const { why, routes } = JSON.parse(fs.readFileSync(path.join(scripts, 'api-unlisted.json'), 'utf8'));
  assert.ok(why.length > 80);
  assert.ok(routes.length > 0);
  for (const line of routes) {
    assert.match(line.route, /^(GET|POST|PUT|PATCH|DELETE) \//);
    const byFile = typeof line.file === 'string' && typeof line.find === 'string' && line.find.length >= 8;
    const byRoutes = Array.isArray(line.stands_for) && line.stands_for.length > 0;
    assert.ok(byFile !== byRoutes, `${line.route} says where it is declared, or which routes it stands for (one of the two)`);
  }
  assert.equal(new Set(routes.map((r) => r.route)).size, routes.length, 'no route is listed twice');
});
