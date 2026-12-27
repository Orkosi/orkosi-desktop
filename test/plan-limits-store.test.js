'use strict';

/**
 * plan-limits-store.test.js — the one reader of the limits answer (orkosi/plan-limits-store.js): read once and
 * shared, read again on a bump, told to its listeners; an older server (404) asked once and remembered; a failed
 * read that keeps what is shown; a reset for another person.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/renderer/src/orkosi/plan-limits-store.js');

const FREE = {
  data: {
    plan: { slug: 'free', name: 'Free forever', free: true },
    limits: [{ key: 'credits', label: 'Credits', figure: 150, remaining: 212 }],
  },
};
const PAID = {
  data: { plan: { slug: 'starter', name: 'Starter', free: false }, limits: [{ key: 'credits', label: 'Credits', figure: null }] },
};

/** A server whose answers are given in order; `asked` counts the reads. */
function server(answers) {
  const asked = [];
  const read = () => {
    asked.push(Date.now());
    const next = answers.shift();
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  };
  return { read, asked };
}

test('read once, shared by whoever asks; read again on a bump; listeners told each time', async () => {
  const { createPlanLimitsStore } = await load();
  const { read, asked } = server([FREE, PAID]);
  const store = createPlanLimitsStore(read);
  const told = [];
  store.listen((s) => told.push(s.answer?.plan.slug ?? s.answer));
  assert.deepEqual(store.get(), { answer: undefined, absent: false });
  const [a, b] = await Promise.all([store.load(), store.load()]);
  assert.equal(asked.length, 1, 'two screens asking at once make one read');
  assert.equal(a, b);
  assert.equal(a.plan.free, true);
  assert.equal(await store.load(), a, 'a third asks nothing new');
  assert.equal(asked.length, 1);
  store.bump();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(asked.length, 2);
  assert.equal(store.get().answer.plan.slug, 'starter');
  assert.deepEqual(told, ['free', 'starter']);
});

test('an older server: 404 once, then nothing is asked again until a reset', async () => {
  const { createPlanLimitsStore } = await load();
  const gone = Object.assign(new Error('Orkosi has nothing at that place.'), { status: 404, code: 'NOT_FOUND' });
  const { read, asked } = server([gone, FREE]);
  const store = createPlanLimitsStore(read);
  assert.equal(await store.load(), null);
  assert.deepEqual(store.get(), { answer: null, absent: true });
  store.bump();
  assert.equal(await store.load({ force: true }), null);
  assert.equal(asked.length, 1, 'the missing route is not asked for again');
  store.reset();
  assert.deepEqual(store.get(), { answer: undefined, absent: false });
  assert.equal((await store.load()).plan.slug, 'free');
  assert.equal(asked.length, 2);
});

test('a body in another shape is an older server too; a failed read keeps what is shown', async () => {
  const { createPlanLimitsStore } = await load();
  const other = createPlanLimitsStore(server([{ data: { balance_cents: 10 } }]).read);
  assert.equal(await other.load(), null);
  assert.equal(other.get().absent, true);

  const offline = Object.assign(new Error('Orkosi could not be reached.'), { status: 0, code: 'NETWORK' });
  const { read, asked } = server([FREE, offline, PAID]);
  const store = createPlanLimitsStore(read);
  await store.load();
  await store.load({ force: true });
  assert.equal(store.get().answer.plan.slug, 'free', 'what was shown stays');
  assert.equal(store.get().absent, false);
  await store.load({ force: true });
  assert.equal(store.get().answer.plan.slug, 'starter');
  assert.equal(asked.length, 3);
  // a first read that fails for want of a network: nothing is drawn, and the next read is allowed
  const cold = createPlanLimitsStore(server([offline, FREE]).read);
  assert.equal(await cold.load(), null);
  assert.equal(cold.get().absent, false);
  assert.equal((await cold.load({ force: true })).plan.slug, 'free');
});

test('late answers and refusals cannot replace a different account or its pending read', async () => {
  const { createPlanLimitsStore } = await load();
  for (const refuse of [true, false]) {
    const first = Promise.withResolvers(),
      second = Promise.withResolvers();
    const { read, asked } = server([first.promise, second.promise]);
    const store = createPlanLimitsStore(read);
    const old = store.load();
    store.reset();
    const current = store.load();
    if (refuse) first.reject({ status: 404 });
    else first.resolve(PAID);
    assert.equal(await old, null);
    assert.equal(store.get().answer, undefined);
    assert.equal(store.load(), current);
    second.resolve(FREE);
    assert.equal((await current).plan.slug, 'free');
    assert.equal(asked.length, 2);
  }
});
