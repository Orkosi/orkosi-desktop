import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launch, close, removeFixture } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signInFixture } from './orkosi-helper.mjs';

test('local folders, selection and new tasks stay with their product after a switch and restart', { timeout: 90000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-product-work-'));
  const stand = await startStandIn({ dir });
  const userData = path.join(dir, 'profile');
  const fixture = {
    userData,
    account: true,
    env: { ORKOSI_DESKTOP_ORIGIN: stand.origin, ORKOSI_DESKTOP_WORKSPACES: path.join(dir, 'workspaces') },
  };
  const folder = path.join(dir, 'coffee-notes');
  fs.mkdirSync(folder);
  fs.mkdirSync(userData);
  const legacy = { kind: 'folder', id: 'folder:' + dir, dir, title: 'Earlier work', state: 'local' };
  fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ workspaces: [legacy], tab: 'build' }));
  stand.api.state.storage = {
    'cup.svg': {
      type: 'image/svg+xml',
      data: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="teal"/><path fill="white" d="M6 9h16v3h5v7h-5q0 5-8 5T6 19z"/><path fill="teal" d="M22 14h3v3h-3z"/></svg>',
    },
  };
  stand.api.state.products[0].logo_path = '/storage/cup.svg';
  // The test server deliberately returns mixed products even on a scoped request.
  stand.tasks.push({ ...stand.tasks[0], id: '901', title: 'Book list', product_slug: 'quay-books' });
  let run = await launch(fixture);
  const switchTo = async (name) => {
    await run.shell.click('.rail button.nav-product');
    await run.shell.locator('.ok-menu-row').filter({ hasText: name }).click();
    await run.shell.waitForSelector('.agent-group[data-name="' + name + '"]');
  };
  const shot = async (name) => {
    if (process.env.SHOTS) {
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await run.shell.locator('.rail').screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
    }
  };
  try {
    const { shell, app } = run;
    await signInFixture(shell);
    await shell.waitForFunction(() => document.querySelector('.agent-face img.nav-mark')?.naturalWidth > 0);
    await shell.waitForSelector('.rail .task-take');
    await app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, folder);
    await shell.click('#new-chat-toggle');
    await shell.waitForSelector('.ws-row.is-active:has-text("coffee-notes")');
    assert.doesNotMatch(await shell.innerText('.nav-work'), /Book list|Earlier work/);
    await shot('coffee');
    await switchTo('Quay Books');
    await shell.waitForSelector('.rail .task-title:has-text("Book list")');
    assert.equal(await shell.innerText('[data-group="you"] .agent-letter'), 'QB');
    assert.equal(await shell.locator('.ws-row.is-active,.need-row').count(), 0);
    assert.doesNotMatch(await shell.innerText('.nav-work'), /coffee-notes|opening hours|Earlier work/);
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.fill('[aria-label="Title of the task"]', 'Add book covers');
    await shell.click('[aria-label="New task"] button:has-text("Create the task")');
    await shell.waitForSelector('.rail .task-title:has-text("Add book covers")');
    assert.equal(stand.tasks.at(-1).product_slug, 'quay-books');
    await shot('books');
    // Choosing another owner in the new-task form also switches the list.
    await shell.click('.rail .nav-actions >> text=New task');
    await shell.selectOption('[aria-label="Product of the task"]', 'harbor-cafe');
    await shell.fill('[aria-label="Title of the task"]', 'Add a takeaway menu');
    await shell.click('[aria-label="New task"] button:has-text("Create the task")');
    await shell.waitForSelector('.rail .task-title:has-text("Add a takeaway menu")');
    assert.equal(stand.tasks.at(-1).product_slug, 'harbor-cafe');
    assert.doesNotMatch(await shell.innerText('.nav-work'), /book covers|Book list/);
    await switchTo('Quay Books');
    await shell.waitForSelector('.rail .task-title:has-text("Add book covers")');
    await close(app);
    run = await launch(fixture);
    await run.shell.waitForSelector('.rail .task-title:has-text("Add book covers")');
    assert.doesNotMatch(await run.shell.innerText('.nav-work'), /coffee-notes|opening hours|Earlier work/);
    await switchTo('Harbor Cafe');
    await run.shell.waitForSelector('.ws-row:has-text("coffee-notes")');
    assert.equal(await run.shell.locator('.ws-row.is-active').count(), 0);
    assert.doesNotMatch(await run.shell.innerText('.nav-work'), /book covers|Book list/);
    await run.shell.getByRole('button', { name: 'Unassigned', exact: true }).click();
    await run.shell.waitForSelector('.ws-row:has-text("Earlier work")');
    assert.equal(await run.shell.innerText('.rail .nav-product .nav-words'), 'Unassigned');
    assert.doesNotMatch(await run.shell.innerText('.nav-work'), /coffee-notes|opening hours|Book list/);
  } finally {
    await close(run.app);
    await stand.close();
    removeFixture(dir);
  }
});
