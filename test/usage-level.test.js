'use strict';

/**
 * usage-level.test.js — the words and levels of the plan meter: a share's level in a word, "in 6d 16h" until a
 * reset, the age of a figure, the window that stands for a tool, what a narrow bar shows, the credits.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/usage-level.js');
const NOW = Date.UTC(2026, 11, 26, 19, 30);

test('a share’s level is a word as well as a colour', async () => {
  const { levelOf, LEVEL_WORDS, percentWords } = await load();
  assert.deepEqual(
    [{ used: 0 }, { used: 36 }, { used: 79.9 }, { used: 80 }, { used: 99 }, { used: 100 }, { used: 42, reached: true }, null, {}].map(
      levelOf,
    ),
    ['normal', 'normal', 'normal', 'near', 'near', 'at', 'at', null, null],
  );
  assert.deepEqual(LEVEL_WORDS, { normal: 'OK', near: 'Near the limit', at: 'At the limit' });
  assert.deepEqual([36, 36.4, 36.5, 0, 100].map(percentWords), ['36%', '36%', '37%', '0%', '100%']);
});

test('until a reset, and how old a figure is', async () => {
  const { spanWords, untilWords, agoWords } = await load();
  const h = 3600 * 1000;
  assert.deepEqual([6 * 24 * h + 16 * h + 5 * 60000, 2 * h + 5 * 60000, 4 * 60000, 30000, 0, -5].map(spanWords), [
    '6d 16h',
    '2h 05m',
    '4 min',
    'under a minute',
    'under a minute',
    'under a minute',
  ]);
  assert.deepEqual(
    [NOW + 6 * 24 * h + 16 * h, NOW + 59000, NOW - 1000, null, 0].map((t) => untilWords(t, NOW)),
    ['in 6d 16h', 'now', 'now', '', ''],
  );
  assert.deepEqual(
    [NOW, NOW - 30000, NOW - 2 * 60000, NOW - 3 * h, NOW - 26 * h, NOW - 4 * 24 * h, null].map((t) => agoWords(t, NOW)),
    ['just now', 'just now', '2 min ago', '3 h ago', 'yesterday', '4 days ago', ''],
  );
});

test('the window that stands for a tool, the bar, and a narrow bar', async () => {
  const { headline, barOf, creditWords } = await load();
  const claude = {
    tool: 'claude',
    name: 'Claude Code',
    windows: [
      { id: 'five_hour', name: '5-hour', used: 31 },
      { id: 'seven_day', name: 'Weekly', used: 9 },
    ],
  };
  const codex = { tool: 'codex', name: 'Codex', windows: [{ id: 'seven_day', name: 'Weekly', used: 36 }] };
  const cursor = {
    tool: 'cursor',
    name: 'Cursor Agent',
    windows: [],
    why: 'Cursor Agent names its plan but does not report how much of it is used.',
  };
  const full = { tool: 'gemini', name: 'X', windows: [{ id: 'five_hour', name: '5-hour', used: 100, reached: true }] };
  assert.equal(headline(claude).id, 'five_hour');
  assert.equal(headline(cursor), null);
  assert.equal(headline(null), null);
  assert.deepEqual(
    barOf([claude, codex, cursor]).map((t) => [t.tool, t.used, t.level]),
    [
      ['claude', 31, 'normal'],
      ['codex', 36, 'normal'],
    ],
  );
  const narrow = barOf([claude, codex, cursor, full], true);
  assert.deepEqual([narrow.tool, narrow.used, narrow.level, narrow.count], ['gemini', 100, 'at', 3]);
  assert.equal(barOf([cursor], true), null);
  assert.deepEqual(barOf([], false), []);
  assert.equal(
    creditWords({ balance: 62500, unlimited: false }),
    `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(62500)} credits available`,
  );
  assert.equal(creditWords({ balance: null, unlimited: true }), 'Unlimited credits');
  assert.equal(creditWords({ balance: null, unlimited: false }), '');
  assert.equal(creditWords(null), '');
});
