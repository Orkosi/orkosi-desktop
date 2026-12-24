'use strict';

/**
 * r2-brand-templates-model.test.js — a template tile's kind, the ratio of its first format, and the needs the product
 * does not meet: required first, met ones silent, no sentence twice, each with the page where it is added.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/creative/r2-brand-templates-model.js');
const mascot = {
  id: 'mascot',
  ok: false,
  required: false,
  line: 'The example has a mascot. Add yours or it is made without one.',
  action: { label: 'Add a mascot', target: 'brand_look' },
};
const site = {
  id: 'live_site',
  ok: false,
  required: true,
  line: 'It records your live site, so publish your product first.',
  action: { label: 'Publish your product', target: 'publish' },
};

test('kind and ratio from the template, needs from the studio options', async () => {
  const { tileOf } = await load();
  const template = { id: 'walkthrough', kind: 'video', use_case: 'app_walkthrough', formats: ['landscape'] };
  const studios = {
    video: {
      use_cases: [
        {
          id: 'app_walkthrough',
          requirements: [mascot, site, { ...mascot, line: 'the example has a mascot. add yours or it is made without one' }],
        },
      ],
    },
  };
  const tile = tileOf(template, studios);
  assert.deepEqual([tile.kind, tile.ratio], ['Clip', '16:9']);
  assert.deepEqual(
    tile.needs.map((n) => n.id),
    ['live_site', 'mascot'],
    'required first, the same sentence once',
  );
  assert.equal(tileOf({ kind: 'image', use_case: 'og_thumbnail', formats: ['og'] }, null).ratio, '1.91:1');
  assert.deepEqual(tileOf({ kind: 'image', use_case: 'og_thumbnail', formats: ['og'] }, { image: { use_cases: [] } }).needs, []);
});

test('a met requirement is silent; an unknown format has no ratio', async () => {
  const { unmet, ratioOf } = await load();
  assert.deepEqual(unmet([{ ...site, ok: true }, null, { id: 'x', ok: false, required: true, line: '' }]), []);
  assert.deepEqual(unmet(undefined), []);
  assert.equal(ratioOf({ formats: ['odd'] }), '');
});

test('where a missing thing is added, in the app', async () => {
  const { pageFor } = await load();
  assert.deepEqual(pageFor(mascot.action), { page: 'brand', params: { view: 'ads' } });
  assert.deepEqual(pageFor(site.action), { page: 'deploys' });
  // (the design canvas is not a page of the app: a board's picture has no door here)
  assert.equal(pageFor({ label: 'Select a picture', target: 'board' }), null);
  assert.equal(pageFor({ label: 'Add a product photo', target: 'product_photos' }), null);
  assert.equal(pageFor(null), null);
});
