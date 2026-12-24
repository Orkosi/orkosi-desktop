'use strict';

/**
 * r2-acct-settings.test.js — what the Settings pages work out themselves (screens/settings/r2-acct-settings.js and
 * _models.js): the team's tiles, a device's place in words, the repositories as a share, a locked model listed
 * disabled with its reason.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/settings/r2-acct-settings.js');
const models = () => import('../src/renderer/src/orkosi/screens/settings/_models.js');

test('the team tiles: people, owners, invitations still open', async () => {
  const { teamTiles } = await load();
  assert.deepEqual(
    teamTiles([{ role: 'owner' }, { role: 'member' }], [{ status: 'pending' }, { status: 'accepted' }, { status: 'pending' }]),
    { members: 2, pending: 2, owners: 1 },
  );
  assert.deepEqual(teamTiles(null, undefined), { members: 0, pending: 0, owners: 0 });
});

test('where a device is: a region in words, never a code', async () => {
  const { regionName, whereWords } = await load();
  const country = (c) => ({ PT: 'Portugal', ES: 'Spain' })[c] || '';
  assert.equal(regionName('Lisboa'), 'Lisboa');
  assert.equal(regionName('11'), '');
  assert.equal(regionName('MD'), '');
  assert.equal(regionName('Area 51'), '');
  assert.equal(whereWords({ region: 'Lisboa', country: 'PT' }, country), 'Lisboa, Portugal');
  assert.equal(whereWords({ region: '11', country: 'PT' }, country), 'Portugal');
  assert.equal(whereWords({ region: 'Madrid' }, country), 'Madrid');
  assert.equal(whereWords({}, country), 'Place not known');
});

test('the repositories as a share, with the words', async () => {
  const { reposMeter } = await load();
  assert.deepEqual(reposMeter({ total: 1, open: 1, failed: 0 }), {
    total: 1,
    open: 1,
    failed: 0,
    share: 1,
    words: 'Your repository is open.',
  });
  assert.deepEqual(reposMeter({ total: 4, open: 4 }), { total: 4, open: 4, failed: 0, share: 1, words: 'All 4 repositories are open.' });
  const some = reposMeter({ total: 4, open: 1, failed: 1 });
  assert.equal(some.share, 0.25);
  assert.equal(some.words, '1 of 4 repositories open. 1 could not be opened.');
  assert.equal(reposMeter({ total: 0 }).share, null);
  assert.equal(reposMeter(null).words, 'No repository to open yet.');
  assert.equal(reposMeter({ total: 2, open: 5 }).open, 2);
});

test('a model the plan does not include is listed, disabled, with the reason', async () => {
  const { choiceOptions } = await models();
  const doc = { default: { preset: 'balanced' }, presets: [{ id: 'balanced', label: 'Balanced' }] };
  const use = {
    choice: { mode: 'follow' },
    options: [
      { model_id: 'm/opus', name: 'Claude Opus 5', vendor: 'Anthropic', included: false },
      { model_id: 'm/flash', name: 'DeepSeek V4 Flash', vendor: 'DeepSeek', included: true },
    ],
  };
  const out = choiceOptions(doc, use);
  assert.deepEqual(out[0], ['follow', 'The default (Balanced)']);
  assert.deepEqual(out[1], ['preset:balanced', 'Balanced']);
  assert.deepEqual(out[2], ['model:m/flash', 'DeepSeek V4 Flash, DeepSeek', false]);
  assert.deepEqual(out[3], ['model:m/opus', 'Claude Opus 5, Anthropic (not in your plan: move to a higher one to use it)', true]);
});
