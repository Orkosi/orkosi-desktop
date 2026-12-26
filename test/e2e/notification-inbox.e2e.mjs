import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

async function start(t, role) {
  const run = await signedIn({ name: 'inbox', role });
  t.after(async () => {
    try {
      run.clean();
    } finally {
      await run.done();
    }
  });
  const s = run.shell;
  s.setDefaultTimeout(5000);
  const press = (name) => s.locator('.dialog').getByRole('button', { name, exact: true }).click();
  const pick = (name, v) => s.locator('.dialog').getByLabel(name, { exact: true }).selectOption(v);
  const bell = (n) =>
    s.locator('.ok-place > .bar').getByRole('button', { name: 'Notification inbox, ' + n + ' unread, 1 awaiting an answer' });
  return { ...run, s, bell, pick, press, state: run.standIn.api.state };
}
test('An owner filters notices, marks one or a category read, and sees questions after clearing the inbox', async (t) => {
  const { open, s, bell, pick, press, state, shot } = await start(t);
  const page = await open('g-settings', 'settings:notifications');
  await page.getByRole('button', { name: /Notification inbox, 3 unread/ }).click();
  await s.getByText('Which photograph should we use?', { exact: true }).waitFor();
  await s.getByText('Needs your answer', { exact: true }).waitFor();
  assert.equal(await s.locator('.notice-items .notice-row').count(), 25);
  await shot('inbox');
  await press('Next');
  await s.getByText('Earlier notice 21', { exact: true }).waitFor();
  await pick('Delivery channel', 'email');
  await s.getByText('New browser signed in', { exact: true }).waitFor();
  assert.equal(await s.locator('.notice-row').count(), 1);
  assert.equal(await s.getByText('Mark all read').count(), 0);
  await press('Mark read');
  await bell(2).waitFor();
  assert.equal(state.noticeHistory.find((n) => n.id === 13).read, true);
  await pick('Delivery channel', '');
  await pick('Notification category', 'billing');
  await press('Mark this category read');
  await bell(1).waitFor();
  assert.equal(state.noticeHistory.find((n) => n.id === 12).read, true);
  await pick('Notification category', '');
  await pick('Read status', 'true');
  await s.getByText('Task completed', { exact: true }).first().waitFor();
  await s.waitForFunction(
    () =>
      document.querySelectorAll('.notice-row').length === 1 && document.querySelector('.notice-row')?.innerText.includes('Task completed'),
  );
  assert.equal(await s.locator('.notice-row .ok-out').count(), 0);
  await press('Mark all read');
  await bell(0).waitFor();
  await s.getByText('No unread notifications').waitFor();
  await pick('Read status', '');
  await s.getByText('Needs your answer', { exact: true }).waitFor();
  await press('Close');
  await bell(0).click();
  await s.getByText('Needs your answer', { exact: true }).waitFor();
  await press('Close');
});
test('Viewers have a personal inbox without admin settings and a failed request leaves their unread count unchanged', async (t) => {
  const { open, s, bell, pick, press, state } = await start(t, 'viewer');
  await open('g-settings', 'assistant');
  await bell(3).click();
  await pick('Notification category', 'security');
  await s.getByText('New browser signed in', { exact: true }).waitFor();
  assert.equal(await s.locator('.dialog').getByText('Preferences').count(), 0);
  state.missingNotice = true;
  await press('Mark read');
  await s.getByText('Notification not found', { exact: true }).waitFor();
  await bell(3).waitFor();
  assert.equal(state.noticeHistory.find((n) => n.id === 13).read, false);
});

test('notifications change the destination even when the same screen is already open', async (t) => {
  const { open, s, state, shot } = await start(t);
  const links = {
    'Budget reached': '/app/billing?tab=budgets',
    'Fix deployed': '/app/bugs?report=71',
    'New reply': '/app/user-chats?c=c2',
  };
  Object.entries(links).forEach(([title, link], i) => {
    Object.assign(
      state.noticeHistory.find((row) => row.id === 11 + i),
      { title, link },
    );
  });
  const follow = async (title, label) => {
    await s
      .locator('.ok-place > .bar')
      .getByRole('button', { name: /^Notification inbox/ })
      .click();
    const row = s.locator('.notice-row').filter({ hasText: title });
    await row.getByRole('button', { name: 'Open ' + label, exact: true }).click();
    await s.locator('.notice-items').waitFor({ state: 'detached' });
  };

  const plan = await open('g-billing', 'plan');
  await plan.getByRole('tab', { name: 'Plans', selected: true }).waitFor();
  await follow('Budget reached', 'Plan');
  await plan.getByRole('tab', { name: 'Budgets', selected: true }).waitFor();

  const reports = await open('g-settings', 'reports');
  await reports.getByText('Prices show no comma').first().click();
  await reports.getByRole('heading', { name: 'Prices show no comma' }).waitFor();
  await follow('Fix deployed', 'Problem reports');
  await reports.getByRole('heading', { name: 'The booking form does not send' }).waitFor();
  await reports.getByRole('button', { name: 'Problem reports', exact: true }).click();
  await follow('Fix deployed', 'Problem reports');
  await reports.getByRole('heading', { name: 'The booking form does not send' }).waitFor();

  const chats = await open('g-comms', 'user-chats');
  await chats.getByText('Marta Reis').first().click();
  await chats.getByRole('region', { name: 'Conversation with Marta Reis' }).waitFor();
  await follow('New reply', 'Chats');
  await chats
    .getByRole('region', { name: /Conversation with/ })
    .getByText('When do you open?')
    .waitFor();
  assert.equal(await chats.getByRole('region', { name: 'Conversation with Marta Reis' }).count(), 0);
  assert.equal(state.noticeHistory.filter((n) => !n.read).length, 0);
  await shot('inbox-same-page-chat');
});
