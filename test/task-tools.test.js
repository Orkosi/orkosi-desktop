'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTaskTools } = require('../src/main/task-tools');

function fixture() {
  const ws = { id: 'dev:7', revision: 'first', taskId: 7, state: 'building', kind: 'task', scope: 'workspace-a', product: 'one' };
  const agent = { id: 'local', revision: ws.revision, kind: 'agent', running: true, workspaceId: ws.id };
  const workspaces = [ws];
  const requests = [];
  const api = {
    integrationStatus: async (id) => {
      requests.push(id);
      return { task_id: id, enabled: true };
    },
    integrationCall: async (id, body) => {
      requests.push([id, body]);
      return { ok: true };
    },
  };
  const tools = createTaskTools({ workspaces: { list: () => workspaces }, agents: () => [agent], api });
  const token = tools.env(ws).ORKOSI_TASK_ACCESS;
  return { agent, ws, workspaces, requests, tools, token, api };
}

test('Tool requests stay inside the active build, even if an agent names another task or account', async () => {
  for (const change of [
    (f) => f.workspaces.pop(),
    (f) => (f.ws.state = 'handed_back'),
    (f) => (f.ws.kind = 'folder'),
    (f) => (f.ws.scope = 'workspace-b'),
    (f) => (f.ws.revision = 'retaken'),
    (f) => (f.ws.taskId = 9),
    (f) => (f.agent.kind = 'shell'),
    (f) => (f.agent.running = false),
    (f) => (f.agent.revision = 'earlier'),
    (f) => (f.token = 'other'),
  ]) {
    const f = fixture();
    change(f);
    assert.equal((await f.tools.ask('local', [f.token, 'status'])).ok, false);
    assert.deepEqual(f.requests, []);
  }
});

test('The bridge accepts only the expected verbs, provider, action and JSON object', async () => {
  const { tools, requests, token } = fixture();
  for (const args of [
    ['status', '7'],
    ['describe', '../other'],
    ['call', 'mail', 'send', '[]'],
    ['call', 'mail', 'delete', '{'],
    ['call', 'mail', 'send', '{}', 'extra'],
  ]) {
    assert.equal((await tools.ask('local', [token, ...args])).ok, false);
  }
  assert.deepEqual(requests, []);
  assert.equal((await tools.ask('local', [token, 'describe', 'mail'])).ok, true);
  assert.equal((await tools.ask('local', [token, 'call', 'mail', 'read', '{"limit":3}'])).ok, true);
  assert.deepEqual(requests, [
    [7, { provider: 'mail', action: 'describe', input: {} }],
    [7, { provider: 'mail', action: 'read', input: { limit: 3 } }],
  ]);
});

test('An answer after a hand-back is discarded', async () => {
  const { ws, api, tools, token } = fixture();
  api.integrationStatus = async () => {
    ws.state = 'handed_back';
    return { connected: ['private-name'] };
  };
  const answer = await tools.ask('local', [token, 'status']);
  assert.equal(answer.ok, false);
  assert.doesNotMatch(answer.text, /private-name/);
});
