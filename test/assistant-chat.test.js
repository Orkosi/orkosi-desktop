const test = require('node:test');
const assert = require('node:assert/strict');

const model = import('../src/renderer/src/orkosi/screens/settings/_conversations.js');
const id = '0a1b2c3d-0000-4000-8000-000000000101';
const products = [
  { id: '101', name: 'Cafe', appId: id },
  { id: '102', name: 'Books' },
];

test('the assistant list includes previous chats, searches the selected space, and keeps persona rooms out', async () => {
  const { historyQuery, isAssistant, scopeName } = await model;
  assert.deepEqual(historyQuery('all', ' '), { status: 'all', limit: 100 });
  assert.equal(historyQuery('personal', 'a'.repeat(220)).q.length, 200);
  assert.deepEqual(historyQuery('business', '  book '), { status: 'all', limit: 100, space: 'business', q: 'book' });
  assert.equal(isAssistant({ kind: 'assistant', id, status: 'closed' }), true);
  assert.equal(isAssistant({ kind: 'assistant', id, metadata: { persona_room: 'direct' } }), false);
  assert.equal(isAssistant({ kind: 'support', id }), false);
  assert.equal(isAssistant({ kind: 'assistant', id: '../other' }), false);
  assert.equal(scopeName({ product_id: 101 }, products), 'Cafe');
  assert.equal(scopeName({ space: 'personal', product_id: 101 }, products), 'Personal');
});

test('retrying a first message reuses the thread and never starts a second chat', async () => {
  const { startOnce, destinations } = await model;
  const options = destinations(products);
  assert.deepEqual(
    options.map((p) => p.name),
    ['Workspace', 'Personal', 'Cafe'],
  );
  const calls = [];
  const begin = startOnce(options[2], async (body) => {
    calls.push(body);
    return { id, kind: 'assistant', space: 'business', product_id: 101 };
  });
  assert.equal(calls.length, 0);
  assert.deepEqual(await Promise.all([begin(), begin()]), [id, id]);
  assert.equal(await begin(), id);
  assert.deepEqual(calls, [{ channel: 'in_app', kind: 'assistant', fresh: true, space: 'business', app_id: id }]);
});

test('a failed creation can be retried, a fallback to the wrong product or space cannot receive the message', async () => {
  const { startOnce, destinations } = await model;
  const options = destinations(products);
  let attempts = 0;
  const begin = startOnce(options[1], async () => {
    attempts += 1;
    return { id, kind: 'assistant', space: attempts === 1 ? 'business' : 'personal', product_id: null };
  });
  await assert.rejects(begin(), /Could not open/);
  assert.equal(await begin(), id);
  await assert.rejects(startOnce(options[2], async () => ({ id, kind: 'assistant', space: 'business' }))(), /Could not open/);
});
