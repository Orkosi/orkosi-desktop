'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { localAnswers } = require('../src/main/local-answer');
const ws = { id: 'dev:7', taskId: 7, dir: '/test', agent: 'claude', scope: 'team' };
const taken = {
  task_id: 7,
  built_by: { builder: 'own_tool', state: 'sent_back', tool: 'Claude Code', rounds: 1, taken_at: '2026-12-26T12:00:00Z' },
};
const model = 'claude-opus-4-6';
const assistant = { type: 'assistant', session_id: 'current', message: { model, content: [{ type: 'text', text: 'private' }] } };
const result = {
  type: 'result',
  session_id: 'current',
  subtype: 'success',
  is_error: false,
  modelUsage: { [model]: { outputTokens: 20 } },
};
async function setup() {
  let head = 'a'.repeat(40);
  const answers = localAnswers({ run: async ([cmd]) => (cmd === 'status' ? '' : head) });
  await answers.take(ws, taken);
  const observe = answers.attach({ workspaceId: ws.id, agent: 'claude', cwd: ws.dir, sessionId: 'current', wantModel: 'requested' });
  observe('sent');
  head = 'b'.repeat(40);
  return {
    answers,
    observe,
    move: () => {
      head = 'c'.repeat(40);
    },
  };
}
test('only the corroborated answer, take, next round and unchanged commit travel', async () => {
  const { answers, observe, move } = await setup();
  observe(assistant);
  assert.equal(await answers.report(ws), undefined);
  observe(result);
  assert.deepEqual(await answers.report(ws), {
    task_id: 7,
    taken_at: taken.built_by.taken_at,
    round: 2,
    tool: 'Claude Code',
    label: 'Claude Opus 4.6',
    head: 'b'.repeat(40),
  });
  for (const other of [{ taskId: 8 }, { agent: 'codex' }, { scope: 'other' }, { remote: true }])
    assert.equal(await answers.report({ ...ws, ...other }), undefined);
  move();
  assert.equal(await answers.report(ws), undefined);
});
test('mixed, unknown, stale, failed and unfinished turns stay anonymous', async () => {
  for (const events of [
    [result],
    [{ ...assistant, isReplay: true }, result],
    [assistant, { ...result, is_error: true }],
    [assistant, { ...result, modelUsage: { ...result.modelUsage, other: {} } }],
    [assistant, { ...result, session_id: 'old' }],
    [{ ...assistant, message: { model: 'secret' } }, result],
    [assistant, { ...assistant, message: { ...assistant.message, model: 'claude-sonnet-5' } }, result],
    [assistant, result, 'sent'],
  ]) {
    const { answers, observe } = await setup();
    events.forEach(observe);
    assert.equal(await answers.report(ws), undefined);
  }
});
