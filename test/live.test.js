'use strict';

/**
 * live.test.js — the live connection to Orkosi (src/main/live.js) without Electron, without a network: sockets
 * and timers are stand-ins. What is held: three sockets for one person in one workspace, the session as the one
 * subprotocol entry; a change told once by kind; a frame of an older scope never told; a change of scope closing
 * everything; the wait before a try again; a refused socket asking for a new token once; a quiet tasks socket
 * made anew; stop.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { createLive, changeOf, feedMark, socketOrigin, waitOf } = require('../src/main/live');

/** Timers a test runs by hand: `run(ms)` runs the ones set for that many milliseconds, `run()` every one. */
function fakeTimers() {
  let seq = 0;
  const due = new Map();
  return {
    setTimeout: (fn, ms) => {
      seq += 1;
      due.set(seq, { fn, ms });
      return seq;
    },
    clearTimeout: (id) => due.delete(id),
    run(ms = null) {
      const now = [...due.entries()].filter(([, t]) => ms === null || t.ms === ms);
      for (const [id] of now) due.delete(id);
      for (const [, t] of now) t.fn();
      return now.length;
    },
    pending: () => [...due.values()].map((t) => t.ms),
  };
}

/** Sockets a test opens, speaks through and closes by hand. */
function fakeSockets() {
  const made = [];
  const pathOf = (ws) => new URL(ws.url).pathname;
  return {
    made,
    make: (url, protocols) => {
      const ws = { url, protocols, readyState: 0, sent: [], closed: false };
      ws.send = (text) => ws.sent.push(JSON.parse(text));
      ws.close = () => {
        ws.closed = true;
        ws.readyState = 3;
      };
      ws.open = () => {
        ws.readyState = 1;
        ws.onopen?.();
      };
      ws.say = (frame) => ws.onmessage?.({ data: typeof frame === 'string' ? frame : JSON.stringify(frame) });
      ws.drop = () => {
        ws.readyState = 3;
        ws.onclose?.();
      };
      made.push(ws);
      return ws;
    },
    of: (path) => made.filter((ws) => pathOf(ws) === path),
    last: (path) => made.filter((ws) => pathOf(ws) === path).at(-1),
  };
}

function setup({ scope: first = { id: '77', tenant: 'harbor' } } = {}) {
  const timers = fakeTimers();
  const sockets = fakeSockets();
  const events = [];
  const states = [];
  const refreshes = [];
  const deps = { scope: first, token: 'tok-1', origin: 'https://orkosi.test', fresh: 'tok-2' };
  const live = createLive({
    origin: () => deps.origin,
    token: () => deps.token,
    scope: () => deps.scope,
    refresh: async () => {
      refreshes.push(deps.token);
      deps.token = deps.fresh;
      return deps.fresh;
    },
    makeSocket: sockets.make,
    onEvent: (e) => events.push(e),
    onState: (s) => states.push(s),
    timers,
    random: () => 0.5, // no jitter
  });
  return { live, timers, sockets, events, states, refreshes, deps };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
const TASKS = '/ws/tasks/harbor';

test('the words: the socket address of a stage, the mark of a snapshot, the wait before a try again', () => {
  assert.equal(socketOrigin('https://orkosi.com'), 'wss://orkosi.com');
  assert.equal(socketOrigin('http://localhost:4321/'), 'ws://localhost:4321');
  assert.equal(socketOrigin('ftp://x'), null);
  assert.equal(socketOrigin('not an address'), null);
  const a = feedMark({ active: [{ id: 1, status: 'in_progress', step: 'build', title: 'A' }], counts: { done: 1 } });
  const b = feedMark({ active: [{ id: 1, status: 'in_progress', step: 'build', title: 'A (renamed)' }], counts: { done: 1 } });
  const c = feedMark({ active: [{ id: 1, status: 'review', step: 'build' }], counts: { done: 1 } });
  assert.equal(a, b, 'a title is not a change of state');
  assert.notEqual(a, c);
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6, 9].map((n) => waitOf(n, () => 0.5)),
    [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000],
  );
  assert.equal(
    waitOf(0, () => 0),
    800,
  );
  assert.equal(
    waitOf(0, () => 1),
    1200,
  );
});

test('a frame of each socket: what change it tells, and what it does not', () => {
  const memory = {};
  assert.deepEqual(changeOf('status', { type: 'live_status', kind: 'task', id: 12 }, memory), { kind: 'task', id: '12' });
  assert.deepEqual(changeOf('status', { type: 'live_status', kind: 'credit', balance_cents: 100 }, memory), { kind: 'credit', id: null });
  assert.equal(changeOf('status', { type: 'live_status', kind: 'probe', nonce: 'x' }, memory), null, 'the service checking itself');
  assert.equal(changeOf('status', { type: 'live_status', kind: 'made-up' }, memory), null);
  assert.deepEqual(changeOf('status', { type: 'notification', data: { id: 9, title: 'Paid' } }, memory), { kind: 'notification', id: '9' });
  assert.deepEqual(changeOf('status', { type: 'notification:unread_count', count: 3 }, memory), { kind: 'notification', id: null });
  assert.equal(changeOf('status', { type: 'live_snapshot' }, memory), null);
  // the tasks socket: the first snapshot is news, the same again is not, a different one is
  const feed = (active) => ({ type: 'task_feed', data: { active, counts: {} } });
  assert.deepEqual(changeOf('tasks', feed([{ id: 1, status: 'in_progress' }]), memory), { kind: 'task', id: null });
  assert.equal(changeOf('tasks', feed([{ id: 1, status: 'in_progress' }]), memory), null);
  assert.deepEqual(changeOf('tasks', feed([{ id: 1, status: 'done' }]), memory), { kind: 'task', id: null });
  assert.equal(changeOf('tasks', { type: 'live_status', kind: 'task' }, memory), null);
  // messages: a message, a conversation that changed, a reply done, a card; not a keystroke, not the greeting
  assert.deepEqual(changeOf('messages', { type: 'message', conversation_id: 'c1', message: {} }, memory), { kind: 'message', id: 'c1' });
  assert.deepEqual(changeOf('messages', { type: 'conversation', conversation_id: 'c1' }, memory), { kind: 'message', id: 'c1' });
  assert.deepEqual(changeOf('messages', { type: 'done', conversation_id: 'c1' }, memory), { kind: 'message', id: 'c1' });
  assert.equal(changeOf('messages', { type: 'typing', conversation_id: 'c1' }, memory), null);
  assert.equal(changeOf('messages', { type: 'delta', conversation_id: 'c1', text: 'a' }, memory), null);
  assert.equal(changeOf('messages', { type: 'hello', actor: {} }, memory), null);
  assert.equal(changeOf('messages', 'not a frame', memory), null);
  assert.equal(changeOf('elsewhere', { type: 'message' }, memory), null);
});

test('three sockets for the person and their workspace, the session as the one subprotocol entry; changes told once by kind', () => {
  const { live, timers, sockets, events, states } = setup();
  live.start();
  assert.deepEqual(
    sockets.made.map((ws) => ws.url),
    ['wss://orkosi.test/ws', 'wss://orkosi.test/ws/tasks/harbor', 'wss://orkosi.test/ws/messaging'],
  );
  assert.ok(sockets.made.every((ws) => ws.protocols.length === 1 && ws.protocols[0] === 'tok-1'));
  assert.equal(live.connected(), false);
  for (const ws of sockets.made) ws.open();
  assert.equal(live.connected(), true);
  assert.deepEqual(states.at(-1), { connected: true, channels: { status: true, tasks: true, messages: true } });
  // the general socket asks for the unread count once open; the messages socket keeps itself alive
  assert.deepEqual(sockets.last('/ws').sent, [{ type: 'subscribe', topic: 'notification:unread_count' }]);
  assert.equal(timers.run(20000), 1);
  assert.deepEqual(sockets.last('/ws/messaging').sent, [{ type: 'ping' }]);
  assert.ok(timers.pending().includes(20000), 'and again after the next twenty seconds');

  // frames arriving together are one event a kind, with the ids they named
  const status = sockets.last('/ws');
  status.say({ type: 'live_status', kind: 'task', id: 5 });
  status.say({ type: 'live_status', kind: 'task', id: 6 });
  status.say({ type: 'live_status', kind: 'notification' });
  status.say({ type: 'pong' });
  assert.deepEqual(events, [], 'not yet: told a moment later, together');
  assert.equal(timers.run(250), 1);
  assert.deepEqual(events, [
    { kind: 'task', ids: ['5', '6'] },
    { kind: 'notification', ids: [] },
  ]);
  events.length = 0;
  const messages = sockets.last('/ws/messaging');
  messages.say({ type: 'message', conversation_id: 'c9', message: { id: 1 } });
  messages.say('not json at all');
  timers.run(250);
  assert.deepEqual(events, [{ kind: 'message', ids: ['c9'] }]);
  // the same state is not told twice
  assert.equal(states.filter((s) => s.connected).length, 1);
});

test('the scope changes (another workspace, a sign-out): every socket closes, what was queued is dropped, an old frame is never told', () => {
  const { live, timers, sockets, events, states, deps } = setup();
  live.start();
  for (const ws of sockets.made) ws.open();
  const old = [...sockets.made];
  old[0].say({ type: 'live_status', kind: 'credit' }); // queued, not told yet
  deps.scope = { id: '77', tenant: 'quay' };
  live.look();
  assert.ok(
    old.every((ws) => ws.closed),
    'the three sockets of Harbor were closed',
  );
  assert.equal(states.at(-1).connected, false);
  timers.run(250);
  assert.deepEqual(events, [], 'the change of Harbor queued before the switch was dropped');
  // the sockets of Quay open; a late frame from a Harbor socket is never told
  const fresh = sockets.made.slice(3);
  assert.deepEqual(
    fresh.map((ws) => ws.url),
    ['wss://orkosi.test/ws', 'wss://orkosi.test/ws/tasks/quay', 'wss://orkosi.test/ws/messaging'],
  );
  for (const ws of fresh) ws.open();
  old[0].say({ type: 'live_status', kind: 'task', id: 1 });
  timers.run(250);
  assert.deepEqual(events, []);
  fresh[0].say({ type: 'live_status', kind: 'task', id: 2 });
  timers.run(250);
  assert.deepEqual(events, [{ kind: 'task', ids: ['2'] }]);
  // signed out: nothing is open, nothing is tried
  deps.scope = null;
  live.look();
  assert.ok(fresh.every((ws) => ws.closed));
  assert.equal(sockets.made.length, 6);
  assert.equal(timers.run(), 0, 'no timer of a socket survives the sign-out');
  assert.equal(sockets.made.length, 6, 'no socket for nobody');
  assert.deepEqual(live.state(), { connected: false, channels: { status: false, tasks: false, messages: false } });
  // another stage of Orkosi is another scope too
  deps.scope = { id: '77', tenant: 'quay' };
  deps.origin = 'http://localhost:4000';
  live.look();
  assert.equal(sockets.last('/ws').url, 'ws://localhost:4000/ws');
});

test('a socket that closes comes back with a growing wait; one refused before it opened asks for a new token once per streak', async () => {
  const { live, timers, sockets, refreshes, states } = setup();
  live.start();
  for (const ws of sockets.made) ws.open();
  // the general socket drops: 1 s before the try; the others stay
  sockets.last('/ws').drop();
  assert.deepEqual(states.at(-1).channels, { status: false, tasks: true, messages: true });
  assert.ok(timers.pending().includes(1000));
  assert.equal(timers.run(1000), 1);
  assert.equal(sockets.of('/ws').length, 2, 'tried again');
  sockets.last('/ws').open();
  sockets.last('/ws').drop();
  assert.ok(timers.pending().includes(1000), 'a socket that had opened starts the waits over');
  timers.run(1000);
  const refusedOnce = sockets.last('/ws');
  refusedOnce.drop(); // closed before it opened: refused
  await tick();
  assert.deepEqual(refreshes, ['tok-1'], 'a new token was asked for, once');
  await tick();
  const withFresh = sockets.last('/ws');
  assert.notEqual(withFresh, refusedOnce, 'tried again at once with the new token');
  assert.deepEqual(withFresh.protocols, ['tok-2']);
  withFresh.drop(); // refused again: no second refresh in the same streak, the wait grows instead
  await tick();
  assert.equal(refreshes.length, 1);
  assert.ok(timers.pending().includes(2000));
  timers.run(2000);
  sockets.last('/ws').drop();
  await tick();
  assert.equal(refreshes.length, 1);
  assert.ok(timers.pending().includes(4000));
  timers.run(4000);
  sockets.last('/ws').open();
  assert.equal(live.connected(), true);
  // once it opened, the next refusal asks again
  sockets.last('/ws').drop();
  timers.run(1000);
  sockets.last('/ws').drop();
  await tick();
  assert.equal(refreshes.length, 2);
  // without a token (the session is gone for a moment) nothing is tried until later
  const without = setup();
  without.deps.token = null;
  without.live.start();
  assert.equal(without.sockets.made.length, 0);
  assert.deepEqual(without.timers.pending(), [1000, 1000, 1000]);
});

test('the tasks socket speaks every few seconds: one quiet for too long is made anew; stop closes everything', () => {
  const { live, timers, sockets, states, events } = setup();
  live.start();
  for (const ws of sockets.made) ws.open();
  const tasks = sockets.last(TASKS);
  // a snapshot arms the watch again; 45 s of silence and the socket is closed and opened anew
  tasks.say({ type: 'task_feed', data: { active: [], counts: {} } });
  assert.equal(timers.pending().filter((ms) => ms === 45000).length, 1);
  timers.run(250);
  assert.deepEqual(events, [{ kind: 'task', ids: [] }], 'the first snapshot is a change: the list is read');
  timers.run(45000);
  assert.equal(tasks.closed, true);
  const again = sockets.last(TASKS);
  assert.notEqual(again, tasks);
  assert.equal(live.connected(), false);
  again.open();
  assert.equal(live.connected(), true);
  live.stop();
  assert.ok(sockets.made.every((ws) => ws.closed));
  assert.equal(states.at(-1).connected, false);
  assert.equal(timers.run(), 0, 'no timer survives a stop');
  live.look();
  assert.equal(sockets.made.length, 4, 'stopped: nothing connects until started again');
});
