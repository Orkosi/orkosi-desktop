'use strict';

/** notices.test.js — when a notice of the system is shown and how, and which folders are marked as not seen yet. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createNotices, createUnread } = require('../src/main/notices');

const memory = (kept = {}) => ({ get: (k) => kept[k], set: (v) => Object.assign(kept, v) });

test('a notice follows the switch, the sound and the folder’s mute', () => {
  const store = memory();
  const folders = { site: { id: 'site' }, shop: { id: 'shop', muted: true } };
  const shown = [];
  let supported = true;
  let pressed = null;
  const notices = createNotices({
    store,
    supported: () => supported,
    folder: (id) => folders[id] || null,
    make: (options) => ({ on: (event, fn) => (pressed = [event, fn]), show: () => shown.push(options) }),
  });
  const tell = (workspaceId) => notices.tell({ title: 'Claude Code has finished', body: 'my-site', workspaceId, onClick: () => 'opened' });

  assert.equal(tell('site'), true);
  assert.deepEqual(
    shown.pop(),
    { title: 'Claude Code has finished', body: 'my-site', silent: false },
    'with a sound unless told otherwise',
  );
  assert.equal(pressed[0], 'click');
  assert.equal(pressed[1](), 'opened');
  store.set({ noticeSound: false });
  assert.equal(tell('site'), true);
  assert.equal(shown.pop().silent, true);

  assert.equal(tell('shop'), false, 'a muted folder announces nothing');
  assert.equal(tell(null), true, 'a notice that is about no folder is not held back by one');
  folders.shop.muted = false;
  assert.equal(tell('shop'), true);
  shown.length = 0;

  store.set({ notices: false });
  assert.equal(tell('site'), false);
  store.set({ notices: true });
  supported = false;
  assert.equal(tell('site'), false);
  assert.deepEqual(shown, []);
});

test('a folder is unread from the moment its tool finished or asked elsewhere until it is opened', () => {
  const store = memory();
  const folders = new Set(['site', 'shop']);
  const told = [];
  const make = () => createUnread({ store, exists: (id) => folders.has(id), onChange: (now) => told.push(now) });
  const unread = make();
  unread.inFront('site');
  assert.deepEqual(told, [], 'nothing changed: nothing is said');

  unread.heard({ workspaceId: 'site', activity: 'waiting', why: 'done' });
  assert.deepEqual(unread.list(), {}, 'the folder in front is seen as it happens');
  unread.heard({ workspaceId: 'shop', activity: 'working', why: null });
  assert.deepEqual(unread.list(), {}, 'work is no news');
  unread.heard({ workspaceId: 'shop', activity: 'waiting', why: 'asks' });
  unread.heard({ workspaceId: 'shop', activity: 'waiting', why: 'asks' });
  assert.deepEqual(told, [{ shop: 'asks' }], 'said once');
  // what the tool does next does not make it seen
  unread.heard({ workspaceId: 'shop', activity: 'working', why: null });
  unread.heard({ workspaceId: 'shop', activity: 'waiting', why: 'done' });
  unread.heard({ workspaceId: 'shop', activity: 'idle', why: null });
  assert.deepEqual(unread.list(), { shop: 'done' });

  // the window went behind others: the folder drawn in it is not in front of the person any more
  unread.inFront(null);
  unread.heard({ workspaceId: 'site', activity: 'waiting', why: null });
  assert.deepEqual(unread.list(), { shop: 'done', site: 'waits' });

  // the app opened again still knows
  const again = make();
  assert.deepEqual(again.list(), { shop: 'done', site: 'waits' });
  again.inFront('shop');
  assert.deepEqual(again.list(), { site: 'waits' });
  assert.deepEqual(told.at(-1), { site: 'waits' });
  // a folder that is gone is in no list
  folders.delete('site');
  assert.deepEqual(again.list(), {});
  again.heard({ workspaceId: 'site', activity: 'waiting', why: 'done' });
  assert.deepEqual(again.list(), {});
});
