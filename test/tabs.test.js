'use strict';

/**
 * tabs.test.js — which tab a tabbed screen shows (kit.jsx useTab, through tabs.js): the one the page was opened
 * with when it names a tab of the list, else the screen's default, else the first; the list written any way.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

test('the tab comes from the params when they name one, else the default, else the first', async () => {
  const { tabOf, tabIdOf } = await import('../src/renderer/src/orkosi/tabs.js');
  const rows = [
    ['campaigns', 'Campaigns', () => null],
    ['creatives', 'Creatives', () => null],
    ['results', 'Results', () => null],
  ];
  assert.equal(tabOf(rows, 'results', 'campaigns'), 'results');
  assert.equal(tabOf(rows, 'nowhere', 'campaigns'), 'campaigns', 'a tab the list does not have: the default');
  assert.equal(tabOf(rows, undefined, 'campaigns'), 'campaigns');
  assert.equal(tabOf(rows, null, 'creatives'), 'creatives');
  assert.equal(tabOf(rows, 'nowhere', 'also-nowhere'), 'campaigns', 'a default the list does not have: the first');
  assert.equal(tabOf(rows, 'results'), 'results', 'no default given');
  assert.equal(tabOf(rows), 'campaigns');
  assert.equal(tabOf(rows, 42, 'results'), 'results', 'a param that is not words');
  assert.equal(tabOf(rows, ['results'], 'campaigns'), 'campaigns');
  assert.equal(tabOf(rows, 'Results', 'campaigns'), 'campaigns', 'ids are exact');

  // the list written as ids or as items
  assert.equal(tabOf(['overview', 'keywords'], 'keywords', 'overview'), 'keywords');
  assert.equal(tabOf([{ id: 'overview' }, { id: 'keywords', label: 'Keywords' }], 'none', 'keywords'), 'keywords');
  assert.equal(tabIdOf(['a', 'A']), 'a');
  assert.equal(tabIdOf({ id: 'b' }), 'b');
  assert.equal(tabIdOf('c'), 'c');

  // nothing to choose from
  assert.equal(tabOf([], 'x', 'y'), undefined);
  assert.equal(tabOf(null, 'x', 'y'), undefined);
});
