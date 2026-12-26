const test = require('node:test');
const assert = require('node:assert/strict');
const lib = import('../src/renderer/src/orkosi/notifications.js');

test('only signed-in app links can be opened from notification content', async () => {
  const { notificationTarget } = await lib;
  const origin = 'https://orkosi.example';
  const open = (link) => notificationTarget(link, origin, { appId: 'abc' });
  for (const link of [
    undefined,
    '',
    '/admin',
    'javascript:alert(1)',
    '//elsewhere.test/app/',
    'https://other.example/app',
    'https://other@orkosi.example/app',
    '/app/../admin',
    '/application',
    'file:///app/',
  ])
    assert.equal(open(link), null, link);
  assert.deepEqual(open('/app/abc/tasks/22'), { task: 22 });
  assert.deepEqual(open('/app/tasks/9'), { task: 9 });
  for (const link of ['/app/else/tasks/11', '/app/abc/tasks/22?mode=all', '/app/abc/tasks/22#details', '/app/settings/security'])
    assert.deepEqual(open(link), { href: origin + link });
});
test('waiting questions appear once and never displace filtered results', async () => {
  const { inboxRows } = await lib;
  const history = [{ id: 2 }, { id: 1 }],
    questions = [{ id: '1', waiting: true }];
  assert.deepEqual(inboxRows(history, questions, true), [questions[0], history[0]]);
  assert.deepEqual(inboxRows(history, questions, false), history);
});
test('notification routes preserve product, permissions and exact parameters', async () => {
  const { notificationTarget } = await lib;
  const origin = 'https://orkosi.example';
  const open = (url, allowed) => notificationTarget(url, origin, { appId: 7 }, allowed);
  assert.deepEqual(open('/tasks/37?need=1'), { task: 37 });
  assert.deepEqual(open('/app/7/bugs?report=44'), { page: 'reports', params: { report: 44 } });
  assert.deepEqual(open('/app/7/user-chats?c=abc'), { page: 'user-chats', params: { chat: 'abc' } });
  assert.deepEqual(open('/app/7/team'), { page: 'team', params: {} });
  assert.deepEqual(open('/app/billing?tab=budgets'), { page: 'plan', params: { tab: 'budgets' } });
  assert.equal(
    open('/tasks/37?need=1', () => false),
    null,
  );
  for (const link of [
    '/app/8/team',
    '/app/7/bugs?report=0',
    '/app/7/bugs?report=1&report=2',
    '/app/7/user-chats?c=../x',
    '/app/7/tasks/22?mode=all',
  ])
    assert.deepEqual(open(link), { href: origin + link });
  assert.deepEqual(
    open('/app/7/team', () => false),
    { href: origin + '/app/7/team' },
  );
});
