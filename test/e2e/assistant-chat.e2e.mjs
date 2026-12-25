import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';
import { APP } from './api/core.mjs';

test('Orkosi chat shares history across devices, resumes the chosen chat, and starts a separate product chat on send', async (t) => {
  const run = await signedIn({ name: 'assistant-chat' });
  t.after(() => run.done());
  const s = run.shell;
  s.setDefaultTimeout(7500);
  const state = run.standIn.api.state;
  const [business, personal] = state.sharedChats;
  state.accountSaid[personal.id] = [
    {
      id: '98',
      conversation_id: personal.id,
      sender_type: 'user',
      content: 'Pack my walking shoes',
      created_at: new Date().toISOString(),
    },
  ];
  const press = (name) => s.getByRole('button', { name, exact: true }).click();
  await run.open('g-home', 'dashboard');
  await s.locator('.ok-place .bar [aria-label="Orkosi chat"]').click();
  await s.getByText('My holiday list', { exact: true }).waitFor();
  assert.equal(await s.getByText('Team conversation').count(), 0);
  assert.equal(state.chatQuery.status, 'all');
  await run.shot('assistant-list');
  await s.getByRole('tab', { name: 'Personal' }).click();
  await s.getByText('Cafe schedule').waitFor({ state: 'detached' });
  assert.equal(state.chatQuery.space, 'personal');
  await s.getByLabel('Search conversations').fill('shoes');
  await s.getByText('No conversations match this search.').waitFor();
  await s.getByLabel('Search conversations').fill('holiday');
  await s.getByText('My holiday list').click();
  await s.getByText('Pack my walking shoes').waitFor();
  await s.getByLabel('Message', { exact: true }).fill('What else?');
  await press('Send');
  await s.getByText('tasks waiting for your answer.', { exact: false }).waitFor();
  assert.equal(state.accountSaid[personal.id][1].content, 'What else?');
  assert.equal(state.chatCreate, undefined);
  await run.shot('assistant-resumed');
  await press('Conversations');
  await s.getByRole('tab', { name: 'All', exact: true }).click();
  await s.getByLabel('New chat about').selectOption({ label: 'Harbor Cafe' });
  await press('New chat');
  await s.getByLabel('Message', { exact: true }).fill('What is next?');
  assert.equal(state.chatCreate, undefined);
  const attempts = [];
  const original = run.standIn.api.answer;
  run.standIn.api.answer = async (method, path, request) => {
    if (method === 'POST' && path.endsWith('/messages')) {
      attempts.push({ path, id: request.body.client_message_id });
      if (attempts.length === 1) return { status: 503, body: { error: 'Please try again.' } };
    }
    return original(method, path, request);
  };
  await press('Send');
  await s.waitForFunction(() => document.querySelector('.ac-write textarea')?.value === 'What is next?');
  await press('Send');
  await s.getByText('tasks waiting for your answer.', { exact: false }).waitFor();
  assert.equal(attempts.length, 2);
  assert.ok(attempts[0].id);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(state.sharedChats.length, 4);
  assert.deepEqual(state.chatCreate, { kind: 'assistant', channel: 'in_app', fresh: true, space: 'business', app_id: APP });
  assert.equal(state.accountSaid[state.sharedChats[0].id][0].content, 'What is next?');
  assert.equal(business.status, 'closed');
  await run.shot('assistant-product');
  await press('Conversations');
  await press('Assistant settings');
  await s.getByLabel('Reply language').fill('Spanish');
  await s.locator('.ok-head').getByRole('button', { name: 'Orkosi chat' }).click();
  await press('Assistant settings');
  assert.equal(await s.getByLabel('Reply language').inputValue(), 'Spanish');
  run.clean();
});
