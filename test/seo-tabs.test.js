'use strict';

/**
 * seo-tabs.test.js — the seven tabs of Organic SEO and the thirteen parts they hold (_seo-tabs.js): every old tab id
 * still leads to its part, every tab has a first view, the tab and the view come from the page's params, and no
 * part the page imports is left out of the views it draws (seo.jsx).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const OLD_TABS = [
  'overview',
  'audit',
  'plan',
  'pages',
  'keywords',
  'opportunities',
  'backlinks',
  'competitors',
  'ai',
  'meta',
  'files',
  'console',
  'history',
];

const seoDir = path.join(__dirname, '..', 'src', 'renderer', 'src', 'orkosi', 'screens', 'seo');

test('seo tabs: seven tabs, each with a first view, and every one of the thirteen old tab ids leads to its part', async () => {
  const { SEO_TABS, SEO_VIEW_IDS, SEO_HOME, seoPlaceOf } = await import('../src/renderer/src/orkosi/screens/seo/_seo-tabs.js');
  assert.equal(SEO_TABS.length, 7, 'about seven tabs, each a topic a person looks for');
  assert.equal(new Set(SEO_TABS.map((t) => t.id)).size, 7, 'tab ids are unique');
  for (const tab of SEO_TABS) {
    assert.match(tab.id, /^[a-z0-9-]+$/, `${tab.id}: a tab id is written as an id`);
    assert.ok(tab.label && tab.label === tab.label.trim(), `${tab.id}: a tab has a name`);
    assert.ok(tab.views.length >= 1, `${tab.id}: a tab has a first view`);
    assert.deepEqual(seoPlaceOf(tab.id), { tab: tab.id, view: tab.views[0].id }, `${tab.id}: the tab's id opens its first view`);
    for (const view of tab.views) assert.ok(view.id && view.label, `${tab.id}: a view has an id and a name`);
  }
  assert.deepEqual([...SEO_VIEW_IDS].sort(), [...OLD_TABS].sort(), 'the thirteen parts, each under its old tab id, and nothing else');
  assert.equal(new Set(SEO_VIEW_IDS).size, 13, 'a part is in one tab only');
  for (const id of OLD_TABS) {
    const place = seoPlaceOf(id);
    assert.ok(place, `${id}: an old tab id still leads somewhere`);
    assert.equal(place.view, id, `${id}: the old tab id is the view it lands on`);
    const tab = SEO_TABS.find((t) => t.id === place.tab);
    assert.ok(tab && tab.views.some((v) => v.id === id), `${id}: its tab holds it`);
  }
  // a tab that keeps its name keeps its id; a group has a new id
  assert.deepEqual(seoPlaceOf('console'), { tab: 'keywords', view: 'console' });
  assert.deepEqual(seoPlaceOf('meta'), { tab: 'health', view: 'meta' });
  assert.deepEqual(seoPlaceOf('files'), { tab: 'health', view: 'files' });
  assert.deepEqual(seoPlaceOf('history'), { tab: 'overview', view: 'history' });
  assert.deepEqual(seoPlaceOf('competitors'), { tab: 'authority', view: 'competitors' });
  assert.deepEqual(seoPlaceOf('opportunities'), { tab: 'keywords', view: 'opportunities' });
  for (const id of ['overview', 'plan', 'pages', 'keywords', 'ai']) assert.equal(seoPlaceOf(id).tab, id, `${id}: keeps its id`);
  assert.equal(seoPlaceOf('nowhere'), null);
  assert.equal(seoPlaceOf(42), null);
  assert.equal(seoPlaceOf(undefined), null);
  assert.deepEqual(SEO_HOME, { tab: 'overview', view: 'overview' });
});

test('seo tabs: the tab and the view come from what the page was opened with, an old tab id included', async () => {
  const { seoPlace } = await import('../src/renderer/src/orkosi/screens/seo/_seo-tabs.js');
  assert.deepEqual(
    seoPlace({ tab: 'console' }),
    { tab: 'keywords', view: 'console' },
    "go('seo', { tab: 'console' }) lands on Search Console",
  );
  assert.deepEqual(seoPlace({ tab: 'keywords', view: 'console' }), { tab: 'keywords', view: 'console' });
  assert.deepEqual(
    seoPlace({ tab: 'keywords', view: 'nowhere' }),
    { tab: 'keywords', view: 'keywords' },
    'a view the tab lacks: its first',
  );
  assert.deepEqual(
    seoPlace({ tab: 'keywords', view: 'audit' }),
    { tab: 'keywords', view: 'keywords' },
    "another tab's view: the tab's first",
  );
  assert.deepEqual(seoPlace({ tab: 'health' }), { tab: 'health', view: 'audit' });
  assert.deepEqual(seoPlace({ tab: 'health', view: 'files' }), { tab: 'health', view: 'files' });
  assert.deepEqual(seoPlace({ tab: 'overview', view: 'history' }), { tab: 'overview', view: 'history' });
  assert.deepEqual(seoPlace({ tab: 'history' }), { tab: 'overview', view: 'history' });
  assert.deepEqual(seoPlace({}), { tab: 'overview', view: 'overview' });
  assert.deepEqual(seoPlace(null), { tab: 'overview', view: 'overview' });
  assert.deepEqual(seoPlace(undefined), { tab: 'overview', view: 'overview' });
  assert.deepEqual(seoPlace({ tab: 'nowhere' }), { tab: 'overview', view: 'overview' });
  assert.deepEqual(seoPlace({ tab: 42, view: 'console' }), { tab: 'overview', view: 'overview' }, 'a param that is not words');
  assert.deepEqual(seoPlace({ tab: 'Console' }), { tab: 'overview', view: 'overview' }, 'ids are exact');
});

test('seo tabs: the page draws a part for every view, and every part it imports is a view (none is left unreachable)', async () => {
  const { SEO_VIEW_IDS } = await import('../src/renderer/src/orkosi/screens/seo/_seo-tabs.js');
  const page = fs.readFileSync(path.join(seoDir, 'seo.jsx'), 'utf8');
  const views = page.match(/const VIEWS = \{([^}]*)\}/);
  assert.ok(views, 'seo.jsx keeps the part of each view in VIEWS');
  const drawn = Object.fromEntries([...views[1].matchAll(/^\s*([a-z]+):\s*([A-Za-z]+Tab),?$/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(Object.keys(drawn).sort(), [...SEO_VIEW_IDS].sort(), 'a part for every view, and only those');
  const imported = [...page.matchAll(/\b([A-Z][A-Za-z]*Tab)\b/g)].map((m) => m[1]).filter((name, n, all) => all.indexOf(name) === n);
  const parts = imported.filter((name) => new RegExp(`import[^;]*\\b${name}\\b[^;]*from '\\./_seo-`).test(page));
  assert.equal(parts.length, 13, `thirteen parts are imported: ${parts.join(', ')}`);
  assert.deepEqual(
    parts.filter((name) => !Object.values(drawn).includes(name)),
    [],
    'every imported part is drawn by a view',
  );
  assert.equal(new Set(Object.values(drawn)).size, 13, 'no part is drawn twice');
  assert.ok(!/useTab\(/.test(page), 'the tab and the view are read through seoPlace, not useTab');
});
