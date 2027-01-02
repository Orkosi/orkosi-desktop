'use strict';

/**
 * first-landing.test.js — the pure part of Preview's first-landing state (screens/product/_first-landing.js): while
 * a new product's first landing page is not there, the Development tab never shows the template's starter page; it
 * says the page is being built, what the task needs, or that it was never built, in the website's own words.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/product/_first-landing.js');
const tasks = (state, extra = {}, more = {}) => ({ items: [{ key: 'landing_page', state, task_id: 514900, ...extra }], ...more });

test('an open landing task is being built; the server says not built; anything else shows the site', async () => {
  const { firstLandingState } = await load();
  for (const state of ['planned', 'queued', 'working', 'attention']) assert.equal(firstLandingState(tasks(state)), 'building', state);
  assert.equal(firstLandingState(tasks('stopped', {}, { landing_not_built: true })), 'not_built');
  for (const state of ['done', 'skipped', 'stopped']) assert.equal(firstLandingState(tasks(state)), null, state);
  assert.equal(firstLandingState({ items: [{ key: 'logo', state: 'working' }] }), null, 'a product with no landing task');
  assert.equal(firstLandingState(null), null);
});

test('not built: the agreed words and the one press', async () => {
  const { firstLandingWords } = await load();
  const words = firstLandingWords(tasks('stopped', {}, { landing_not_built: true }));
  assert.equal(words.title, 'Your landing page has not been built yet.');
  assert.equal(words.text, 'Your address shows a holding page in your brand until it is.');
  assert.equal(words.label, 'Build the landing page');
  assert.equal(words.action, 'build');
});

test('being built: the words follow the task, and none says the template is on screen', async () => {
  const { firstLandingWords } = await load();
  const queued = firstLandingWords(tasks('queued'));
  assert.equal(queued.title, "We're building your landing page");
  assert.match(queued.text, /queued and starts on its own/);
  assert.deepEqual([queued.action, queued.label, queued.taskId], ['task', 'See the task', 514900]);
  assert.match(firstLandingWords(tasks('working')).text, /written from your description/);

  const credits = firstLandingWords(tasks('attention', { waits_for: 'credits' }));
  assert.equal(credits.title, 'Your landing page is waiting for credits');
  assert.deepEqual([credits.action, credits.label], ['credits', 'Add credits or pick a plan']);

  const answer = firstLandingWords(tasks('attention', { status: 'waiting_for_user' }));
  assert.equal(answer.title, 'Your landing page needs you');
  assert.match(answer.text, /waiting for your answer/);
  const failed = firstLandingWords(tasks('attention', { status: 'failed' }));
  assert.match(failed.text, /Open it to see what it needs/);
  assert.equal(failed.label, 'Open the task');

  for (const state of ['planned', 'queued', 'working', 'attention']) assert.doesNotMatch(firstLandingWords(tasks(state)).text, /template/);
  assert.equal(firstLandingWords(tasks('done')), null);
});
