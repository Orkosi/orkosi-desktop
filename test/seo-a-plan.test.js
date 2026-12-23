'use strict';

/**
 * seo-a-plan.test.js — the SEO action plan as a checklist (screens/seo/_seo-plan-model.js): the fixes with ids of
 * their own, their steps, the order, the progress, the one button, the copied brief, and the ticks kept per website
 * and per audit.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/screens/seo/_seo-plan-model.js');

/** A storage of the test's own: the shape of window.localStorage. */
function memoryStore() {
  const m = new Map();
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}

test('the summary splits at its first sentence; the how becomes steps', async () => {
  const { splitSummary, howSteps } = await load();
  assert.deepEqual(splitSummary('Fix the titles first. Then the rest. e.g. the menu.'), {
    headline: 'Fix the titles first.',
    rest: 'Then the rest. e.g. the menu.',
  });
  assert.deepEqual(splitSummary(''), { headline: '', rest: '' });
  assert.deepEqual(howSteps('One line.\n- Two\n3. Three'), ['One line.', 'Two', 'Three']);
  assert.deepEqual(howSteps('1. Open the page. 2. Write a title. 3. Save.'), ['Open the page.', 'Write a title.', 'Save.']);
  assert.deepEqual(howSteps('Write one sentence. Keep it short.'), ['Write one sentence.', 'Keep it short.']);
  assert.deepEqual(howSteps('Use the suggestions in page_rewrites below.'), ['Use the suggestions in the Page rewrites section below.']);
  assert.deepEqual(howSteps(''), []);
});

test('the fixes get ids of their own, levels and whether they are about titles', async () => {
  const { planItems, sortItems, progressOf } = await load();
  const { quick, steps } = planItems({
    quick_wins: [
      { title: 'Describe every page', impact: 'high', effort: 'low', check_ids: ['meta_description_present'], pages: ['https://a.test/x'] },
    ],
    plan: [
      { title: 'Write about brunch', impact: 'medium', effort: 'medium', how: 'One article a week.' },
      { title: 'Write about brunch', impact: 'low', effort: 'high' },
      { title: '  ' },
      null,
    ],
  });
  assert.equal(quick[0].id, 'quick:describe every page');
  assert.equal(quick[0].meta, true);
  assert.equal(steps.length, 2, 'a fix without a title is not one');
  assert.equal(steps[1].id, 'plan:write about brunch#2', 'two fixes of one title keep apart');
  assert.deepEqual(steps[0].steps, ['One article a week.']);
  assert.deepEqual(
    sortItems(steps, 'impact').map((s) => s.impact),
    ['medium', 'low'],
  );
  assert.deepEqual(
    sortItems([...steps].reverse(), 'suggested').map((s) => s.order),
    [0, 1],
  );
  assert.deepEqual(
    sortItems(steps, 'effort').map((s) => s.effort),
    ['medium', 'high'],
  );
  assert.deepEqual(progressOf([...quick, ...steps], new Set([quick[0].id])), { done: 1, total: 3, pct: 33 });
});

test('the one button of the tab, and the brief that is copied', async () => {
  const { planItems, primaryAction, fixBrief } = await load();
  const { quick, steps } = planItems({
    quick_wins: [{ title: 'A', impact: 'high', effort: 'low', why: 'Because.', how: 'Do it. Then that.', pages: ['https://a.test/x'] }],
    plan: [{ title: 'B' }],
  });
  assert.deepEqual(primaryAction(quick, steps, new Set()), { kind: 'item', id: 'quick:a', label: 'Start with the first quick win' });
  assert.deepEqual(primaryAction([], steps, new Set()), { kind: 'item', id: 'plan:b', label: 'Start with the first fix' });
  assert.equal(primaryAction(quick, steps, new Set(['quick:a'])).label, 'Continue with the next fix');
  assert.equal(primaryAction(quick, steps, new Set(['quick:a', 'plan:b'])).kind, 'audit');
  assert.equal(primaryAction([], [], new Set(), 2).kind, 'rewrites');
  assert.equal(primaryAction([], [], new Set(), 0), null);
  const brief = fixBrief({ ...quick[0], meta: true }, { rewrites: [{ url: 'https://a.test/x', title: 'New title', description: null }] });
  assert.equal(
    brief,
    [
      'A',
      'Impact: high. Effort: low.',
      '',
      'Why it matters',
      'Because.',
      '',
      'How to do it',
      '1. Do it.',
      '2. Then that.',
      '',
      'Page',
      'https://a.test/x',
      '',
      'Suggested titles and descriptions',
      '/x',
      'Title: New title',
    ].join('\n'),
  );
});

test('the length of a title or a description against what search results show', async () => {
  const { lengthNote } = await load();
  assert.deepEqual(lengthNote('title', ''), { count: 0, fit: 'empty' });
  assert.deepEqual(lengthNote('title', 'Short'), { count: 5, fit: 'short' });
  assert.equal(lengthNote('title', 'x'.repeat(45)).fit, 'ok');
  assert.equal(lengthNote('title', 'x'.repeat(61)).fit, 'long');
  assert.equal(lengthNote('description', 'x'.repeat(100)).fit, 'ok');
});

test('the ticks are kept per website and per audit; a new audit forgets the old ones', async () => {
  const { planStamp, doneKey, readDone, writeDone, toggleId } = await load();
  assert.equal(planStamp({ action_plan: { generated_at: '2026-12-01' }, finished_at: 'x' }), '2026-12-01');
  assert.equal(planStamp({ finished_at: '2026-12-02' }), '2026-12-02');
  assert.equal(planStamp({ audit_id: 31 }), '31');
  assert.equal(planStamp(null), '');
  assert.equal(doneKey(7, ''), 'orkosi.seo.plan-done.v1:7:plan');
  const store = memoryStore();
  assert.deepEqual(readDone(7, 'a', store), []);
  assert.equal(writeDone(7, 'a', ['x', 'y', 'x'], store), true);
  assert.deepEqual(readDone(7, 'a', store), ['x', 'y']);
  writeDone(7, 'b', ['z'], store);
  assert.deepEqual(readDone(7, 'a', store), [], 'the earlier audit of the website is forgotten');
  assert.deepEqual(readDone(7, 'b', store), ['z']);
  writeDone(8, 'b', ['w'], store);
  assert.deepEqual(readDone(7, 'b', store), ['z'], 'another website keeps its own');
  writeDone(7, 'b', [], store);
  assert.deepEqual(readDone(7, 'b', store), []);
  store.setItem(doneKey(7, 'c'), '{not json');
  assert.deepEqual(readDone(7, 'c', store), []);
  assert.deepEqual(readDone(7, 'c', null), [], 'no storage at all');
  assert.equal(writeDone(7, 'c', ['x'], null), false);
  assert.deepEqual(toggleId(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleId(['a', 'b'], 'a'), ['b']);
});
