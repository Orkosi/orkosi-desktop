import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';
import { APP } from './api/core.mjs';

async function start(t, role) {
  const run = await signedIn({ name: 'workspace-pages', role });
  t.after(async () => {
    try {
      run.clean();
    } finally {
      await run.done();
    }
  });
  run.shell.setDefaultTimeout(7500);
  await run.app.evaluate(({ shell }) => {
    globalThis.lastBrowserUrl = '';
    shell.openExternal = async (url) => {
      globalThis.lastBrowserUrl = url;
    };
  });
  const press = (name) => run.shell.getByRole('button', { name, exact: true }).first().click();
  return { ...run, press, state: run.standIn.api.state, opened: () => run.app.evaluate(() => globalThis.lastBrowserUrl) };
}

test('Shared code editor opens the chosen product, creates a branch and protects against stale revisions', async (t) => {
  const { open, shell: s, press, opened, state, standIn, shot } = await start(t);
  await open('g-editor', 'editor');
  // the editor opens on the Page tab (the site edited in place); the shared repository is its Files tab
  await s.getByRole('tab', { name: 'Files', exact: true }).click();
  await press('Open on web');
  assert.equal(await opened(), standIn.origin + '/app/' + APP + '/editor');
  await s.fill('[aria-label="New branch name"]', 'update-hours');
  await press('Create branch');
  await s.waitForFunction(() => document.querySelector('select[aria-label="Working branch"]')?.value === 'update-hours');
  await press('Open this branch on web');
  assert.equal(await opened(), standIn.origin + '/app/' + APP + '/editor?branch=update-hours');
  const change = async () => {
    await press('index.html');
    await s.click('.dialog .cm-line');
    await s.keyboard.press('End');
    await s.keyboard.type(' Open');
    await s.getByLabel('Commit message').fill('Opening hours');
  };
  await change();
  await shot('shared-editor');
  await press('Commit change');
  await s.waitForSelector('.dialog', { state: 'detached' });
  assert.equal(state.lastCloudCommit.branch, 'update-hours');
  assert.equal(state.lastCloudCommit.sha, 'a'.repeat(40));
  assert.equal(state.lastCloudCommit.content, '<h1>Welcome</h1> Open');
  await change();
  state.sharedFile.sha = 'c'.repeat(40);
  await press('Commit change');
  await s.getByText('This file changed on another device.').waitFor();
  assert.equal(state.sharedFile.content, '<h1>Welcome</h1> Open');
  assert.match(await s.innerText('.dialog .cm-line'), /Open Open/);
  s.once('dialog', (d) => d.accept());
  await s.locator('.dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await s.selectOption('select[aria-label="Working branch"]', 'main');
  await press('index.html');
  await s.waitForSelector('.dialog .cm-content[contenteditable="false"]');
  assert.equal(await s.getByText('Commit change').count(), 0);
});

test('Editor asks before changes, remembers this device’s branch and can reset to direct preview edits', async (t) => {
  const { open, shell: s, press, state, shot } = await start(t);
  const close = () => s.locator('.dialog').getByRole('button', { name: 'Close', exact: true }).click();
  const switched = () => s.waitForFunction(() => document.querySelector('select[aria-label="Working branch"]')?.value === 'spring');
  const preview = () => s.selectOption('select[aria-label="Working branch"]', 'dev');
  await open('g-editor', 'editor');
  await s.getByRole('tab', { name: 'Files', exact: true }).click();
  await press('index.html');
  await s.getByText('Where should changes go?').waitFor();
  await s.waitForSelector('.dialog .cm-content[contenteditable="false"]');
  await s.fill('[aria-label="Working branch name"]', 'spring');
  await shot('branch-choice');
  await press('Create working branch');
  await switched();
  await s.waitForSelector('.dialog .cm-content[contenteditable="true"]');
  assert.deepEqual(state.branchSettings, { branch_mode: 'branch', working_branch: 'spring' });
  await close();
  await preview();
  await press('index.html');
  await switched();
  await s.waitForSelector('.dialog .cm-content[contenteditable="true"]');
  await close();
  await press('Ask on first edit');
  await s.getByText('Ask on first edit', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal(state.branchSettings.branch_mode, 'ask');
  await preview();
  await press('index.html');
  await press('Edit directly on dev');
  await s.waitForSelector('.dialog .cm-content[contenteditable="true"]');
  assert.equal(state.branchSettings.branch_mode, 'direct');
});

test('Board changes reach the shared canvas and tools run against the registry', async (t) => {
  const { open, shell: s, press, opened, state, standIn, shot } = await start(t);
  await open('g-creative', 'brand-canvas');
  await s.getByLabel('Board name').fill('Opening hours');
  await press('Create board');
  await press('Rename');
  await s.waitForSelector('text=Save name');
  assert.equal(state.sharedBoards[0].product_slug, 'harbor-cafe');
  assert.equal(state.sharedBoards[0].app_id, APP);
  await s.getByLabel('Board name').fill('Weekend hours');
  await press('Save name');
  await press('Weekend hours');
  assert.equal(await opened(), standIn.origin + '/app/' + APP + '/canvas/board-1');
  await shot('canvas');
  await open('g-integrations', 'free-tools');
  await press('Word count');
  await s.getByLabel('Paragraph').fill('One two three');
  await press('Run tool');
  await s.waitForSelector('dd:text-is("3")');
  await shot('tools');
});

test('Preferences, memory, referral, connect branding and export settings share the account', async (t) => {
  const { open, shell: s, press, state, standIn, shot } = await start(t);
  await open('g-settings', 'assistant');
  await s.getByLabel('Reply language').fill('Portuguese');
  await press('Save preferences');
  await s.getByText('Your reply preferences are saved.').waitFor();
  assert.equal(state.parityStyle.language, 'Portuguese');
  await s.getByLabel('Something to remember').fill('We close on Sunday');
  await press('Remember');
  await s.getByText('We close on Sunday').waitFor();
  await shot('assistant');
  await open('g-settings', 'settings:referral');
  assert.equal(await s.inputValue('[aria-label="Referral link"]'), standIn.origin + '/register?ref=REF-00ABCDEF');
  await open('g-whitelabel', 'settings:white-label');
  await s.getByLabel('Product name').fill('Harbor');
  await press('Save connect page');
  await s.getByText('Connect page saved.').waitFor();
  assert.equal(state.connectDesign.app_title, 'Harbor');
  assert.equal(state.connectDesign.texts.title, 'Welcome');
  await open('g-settings', 'settings:danger-zone');
  await press('Sign out everywhere');
  await s.locator('.dialog').getByText('Cancel').click();
  assert.equal(state.endedAll, undefined);
  await press('Sign out everywhere');
  await s.locator('.dialog').getByText('Sign out everywhere', { exact: true }).click();
  await s.waitForSelector('.signin');
  assert.equal(state.endedAll, true);
});
test('A viewer sees tools and preferences without the editor or owner controls', async (t) => {
  const { open, shell: s } = await start(t, 'viewer');
  await open('g-settings', 'assistant');
  for (const id of ['settings:referral', 'settings:danger-zone', 'g-whitelabel'])
    assert.equal(await s.locator('[data-nav-id="' + id + '"]').count(), 0);
  await open('g-editor', 'preview');
  assert.equal(await s.locator('[data-nav-id="editor"]').count(), 0);
  await open('g-integrations', 'free-tools');
});
