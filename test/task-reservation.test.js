const test = require('node:test');
const assert = require('node:assert/strict');
const { createApi } = require('../src/main/api');

function fixture(...responses) {
  const calls = [];
  const api = createApi({
    base: () => 'https://example.invalid',
    key: () => 'fixture',
    fetch: async (url, options) => {
      calls.push({ path: new URL(url).pathname, body: JSON.parse(options.body) });
      return responses.shift();
    },
  });
  return { calls, api };
}

const input = { product: 'cafe', title: 'Update menu', description: 'List prices', tool: 'Codex' };
const remote = { product_slug: 'cafe', title: input.title, description: input.description };
const local = { ...remote, builder: 'own_tool', output_type: 'code', tool: 'Codex' };

test('retry a refused local reservation without silently dispatching remote work', async () => {
  const { calls, api } = fixture(
    Response.json({ error: { code: 'OWN_BUILD_SWITCH_OFF', message: 'Enable the tool first' } }, { status: 403 }),
    Response.json({ data: { id: 21, take: { task_id: 21 } } }, { status: 201 }),
  );
  const ask = () => api.createTask({ ...input, here: true });
  await assert.rejects(ask, { code: 'OWN_BUILD_SWITCH_OFF' });
  assert.equal(calls.length, 1);
  assert.equal((await ask()).id, 21);
  assert.deepEqual(calls, Array(2).fill({ path: '/tasks', body: local }));
});

test('a remote task never inherits the installed tool', async () => {
  const { calls, api } = fixture(Response.json({ data: { id: 22 } }));
  await api.createTask(input);
  assert.deepEqual(calls, [{ path: '/tasks', body: remote }]);
});
