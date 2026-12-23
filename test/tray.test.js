'use strict';

/**
 * tray.test.js — Orkosi in the menu bar: it says how many coding tools wait and work, lists the ones that wait by
 * their folder, takes the person to one, and is there only while it is wanted. The system's item is a stand-in.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createTray, trayOf, trayMenuOf } = require('../src/main/tray');

const tool = (id, activity, more = {}) => ({
  id,
  workspaceId: 'w1',
  title: 'Claude Code',
  kind: 'agent',
  running: true,
  activity,
  why: null,
  ...more,
});

test('what the item says: the tools that wait, the tools at work, never a plain terminal or one that ended', () => {
  assert.deepEqual(trayOf([]), {
    tooltip: 'Orkosi: No coding tool at work',
    title: '',
    line: 'No coding tool at work',
    asking: [],
    more: 0,
  });
  const said = trayOf(
    [
      tool('a', 'waiting', { why: 'asks' }),
      tool('b', 'working'),
      tool('c', 'working', { workspaceId: 'w2' }),
      tool('d', 'waiting', { running: false }), // it ended
      { ...tool('e', 'waiting'), kind: 'shell' }, // a plain terminal
      tool('f', 'waiting', { why: 'done', workspaceId: 'w9', title: 'Codex' }),
    ],
    (id) => ({ w1: 'my-site', w2: 'shop' })[id] || null,
  );
  assert.equal(said.line, '2 coding tools wait for you, 2 coding tools at work');
  assert.equal(said.title, '2');
  assert.deepEqual(said.asking, [
    { id: 'a', workspaceId: 'w1', label: 'my-site · Claude Code asks for you' },
    { id: 'f', workspaceId: 'w9', label: 'A folder · Codex has finished' },
  ]);
  assert.equal(trayOf([tool('a', 'working')]).line, '1 coding tool at work');
  // many that wait: eight are named, the rest counted
  const many = trayOf(Array.from({ length: 11 }, (_, i) => tool(`t${i}`, 'waiting')));
  assert.deepEqual([many.asking.length, many.more, many.title], [8, 3, '11']);
  assert.deepEqual(
    trayMenuOf(many, {}).map((line) => line.label || line.type),
    [
      '11 coding tools wait for you',
      ...many.asking.map((a) => a.label),
      'and 3 more',
      'separator',
      'Open Orkosi',
      'Settings…',
      'separator',
      'Quit Orkosi',
    ],
  );
});

test('the item is there while wanted, follows the terminals, and each line does its one thing', () => {
  let wanted = true;
  let sessions = [tool('a', 'working')];
  const made = [];
  const did = [];
  const tray = createTray({
    make: () => {
      const item = { tips: [], titles: [], menus: 0, dead: false };
      item.setToolTip = (tip) => item.tips.push(tip);
      item.setTitle = (title) => item.titles.push(title);
      item.setContextMenu = () => (item.menus += 1);
      item.isDestroyed = () => item.dead;
      item.destroy = () => (item.dead = true);
      made.push(item);
      return item;
    },
    menu: (template) => template,
    wanted: () => wanted,
    sessions: () => sessions,
    titleOf: () => 'my-site',
    platform: 'darwin',
    on: {
      show: (a) => did.push(['show', a.id, a.workspaceId]),
      open: () => did.push(['open']),
      settings: () => did.push(['settings']),
      quit: () => did.push(['quit']),
    },
  });
  assert.equal(tray.state().shown, false);
  tray.look();
  assert.deepEqual([made.length, made[0].tips, made[0].titles, made[0].menus], [1, ['Orkosi: 1 coding tool at work'], [''], 1]);
  tray.look(); // nothing changed: the system is not told again
  assert.equal(made[0].menus, 1);
  sessions = [tool('a', 'waiting', { why: 'asks' })];
  tray.look();
  assert.deepEqual([made[0].tips.at(-1), made[0].titles.at(-1), made[0].menus], ['Orkosi: 1 coding tool waits for you', ' 1', 2]);
  assert.equal(tray.press('my-site · Claude Code asks for you'), true);
  assert.equal(tray.press('Open Orkosi') && tray.press('Settings…') && tray.press('Quit Orkosi'), true);
  assert.equal(tray.press('1 coding tool waits for you'), false, 'the line that counts does nothing');
  assert.deepEqual(did, [['show', 'a', 'w1'], ['open'], ['settings'], ['quit']]);
  // turned off in Settings: taken away; on again: a new one
  wanted = false;
  tray.look();
  assert.deepEqual([made[0].dead, tray.state().shown, tray.press('Open Orkosi')], [true, false, false]);
  wanted = true;
  tray.look();
  assert.deepEqual([made.length, tray.state().shown], [2, true]);
  tray.stop();
  assert.equal(made[1].dead, true);
  // a system with no place for it: the app goes on without
  const none = createTray({
    make: () => {
      throw new Error('no tray here');
    },
    menu: (t) => t,
    wanted: () => true,
    sessions: () => [],
    titleOf: () => null,
    on: {},
  });
  none.look();
  assert.equal(none.state().shown, false);
});
