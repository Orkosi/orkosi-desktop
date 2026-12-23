'use strict';

/**
 * keys.test.js — the keyboard shortcuts of the Build menu: how one is written and kept, which are refused, and
 * that the person's own takes the place of the standard one until it is given back.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createKeys, cleanKeys, ACTIONS } = require('../src/main/keys');

test('a shortcut is kept in one way, and what is not one is refused', () => {
  assert.equal(cleanKeys('shift+cmd+j'), 'CmdOrCtrl+Shift+J');
  assert.equal(cleanKeys('CmdOrCtrl+Shift+J'), 'CmdOrCtrl+Shift+J');
  assert.equal(cleanKeys('Control + Alt + ]'), 'Ctrl+Alt+]');
  assert.equal(cleanKeys('F5'), 'F5');
  assert.equal(cleanKeys('Shift+F12'), 'Shift+F12');
  assert.equal(cleanKeys('Ctrl+tab'), 'Ctrl+Tab');
  assert.equal(cleanKeys('Alt+Up'), 'Alt+Up');
  for (const not of ['', 'J', 'Shift+J', 'CmdOrCtrl', 'CmdOrCtrl+J+K', 'CmdOrCtrl+Enter', 'CmdOrCtrl+F25', 'CmdOrCtrl+é', null, undefined])
    assert.equal(cleanKeys(not), null, String(not));
  // every standard shortcut is one, and no two actions share one
  const standard = ACTIONS.filter((a) => a.keys).map((a) => a.keys);
  for (const keys of standard) assert.equal(cleanKeys(keys), keys);
  assert.equal(new Set(standard).size, standard.length);
  assert.equal(new Set(ACTIONS.map((a) => a.id)).size, ACTIONS.length);
});

test('the person’s own shortcut takes the place of the standard one, none can be left, and the standard comes back', () => {
  let kept;
  const keys = createKeys({ get: () => kept, set: (next) => (kept = next) });
  assert.equal(keys.of('new-agent'), 'CmdOrCtrl+T');
  assert.equal(keys.of('usage'), null);
  assert.equal(keys.of('no-such'), null);
  assert.deepEqual(keys.list()[0], { id: 'new-agent', label: 'New coding tool session', keys: 'CmdOrCtrl+T', standard: 'CmdOrCtrl+T' });
  assert.equal(keys.list().find((a) => a.id === 'sessions').label, 'Earlier conversations');

  keys.change('usage', 'cmd+shift+u');
  assert.deepEqual(kept, { usage: 'CmdOrCtrl+Shift+U' });
  assert.equal(keys.of('usage'), 'CmdOrCtrl+Shift+U');
  // what another action has, what the system has, and what is no shortcut are refused; nothing is kept of them
  assert.throws(() => keys.change('board', 'CmdOrCtrl+Shift+U'), /already the shortcut of "How much the coding tools were used"/);
  assert.throws(() => keys.change('board', 'CmdOrCtrl+T'), /already the shortcut of "New coding tool session"/);
  assert.throws(() => keys.change('board', 'CmdOrCtrl+Q'), /already used by the system/);
  assert.throws(() => keys.change('board', 'B'), /not a shortcut/);
  assert.throws(() => keys.change('no-such', 'CmdOrCtrl+Shift+U'), /not an action/);
  assert.deepEqual(kept, { usage: 'CmdOrCtrl+Shift+U' });
  // an action left without one; its old shortcut is then free for another
  keys.change('new-agent', '');
  assert.equal(keys.of('new-agent'), null);
  keys.change('board', 'CmdOrCtrl+T');
  assert.equal(keys.of('board'), 'CmdOrCtrl+T');
  // the standard one again: not while another action has it
  assert.throws(() => keys.change('new-agent', null), /now the shortcut of "All the work at a glance": change that one first/);
  keys.change('board', null);
  keys.change('new-agent', null);
  keys.change('usage', null);
  assert.deepEqual(kept, {});
  // the standard one chosen by hand is not kept as the person's own
  keys.change('split', 'CmdOrCtrl+D');
  assert.deepEqual(kept, {});
  // what a file changed by hand says wrongly is passed over
  kept = { split: 'nonsense', board: 12 };
  assert.equal(keys.of('split'), 'CmdOrCtrl+D');
  assert.equal(keys.of('board'), 'CmdOrCtrl+Shift+B');
});
