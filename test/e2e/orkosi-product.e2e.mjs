/**
 * orkosi-product.e2e.mjs — the pages of Product, Connections and Files done by a person: publishing, going back to a
 * deploy, a fix task, changing a file and being refused, accepting what the assistant wrote, connecting services and
 * managing files. Each press is checked twice: what Orkosi was asked, and what the screen says after.
 *
 *   ORKOSI_DESKTOP_DEV_URL=http://localhost:<port> node --test test/e2e/orkosi-product.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

test('Product, Connections and Files as screens of the app', { timeout: 110000 }, async () => {
  // a file kept on this computer lands here, and no dialog of the system opens; read by the app at its start
  const saved = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-product-saved-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = saved;
  const run = await signedIn({ name: 'product' }).catch((err) => {
    fs.rmSync(saved, { recursive: true, force: true });
    throw err;
  });
  const { shell, app } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
  const dialog = () => shell.getByRole('dialog').last();
  const yes = (name) => press(name, dialog());
  const tab = (name) => place.getByRole('tab', { name }).first().click();
  const says = (words) => shell.getByText(words).first().waitFor();
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
      `${route} was asked: ${JSON.stringify(all)}`,
    );
  };
  try {
    // (a page of another service opens in the browser: here it is only written down)
    await app.evaluate(({ shell: os }) => {
      globalThis.opened = [];
      os.openExternal = async (url) => void globalThis.opened.push(url);
    });
    const opened = () => app.evaluate(() => globalThis.opened.splice(0));

    // ── preview ─────────────────────────────────────────────────────────────────────────────────────────────────
    await run.open('g-editor', 'preview');
    await press('Open the site in the browser');
    await shell.waitForTimeout(200);
    assert.deepEqual(await opened(), ['https://harbor-cafe.orkosi.app/']);
    await press('Update');
    await yes('Update');
    await says('Update to version 2.9.0');
    asked(/POST .*\/template\/upgrade/);
    await press('Pause');
    await yes('Pause');
    await says('Production is paused');
    asked(/POST .*\/environments\/prod\/pause/);
    await press('Resume');
    await says('Production is live');

    // ── environments: publish, look at a deploy, go back to it ──────────────────────────────────────────────────
    await run.open('g-editor', 'environments');
    await press('Publish 1 change');
    await says('It costs no credits');
    await yes('Publish now');
    await says('Production and Development run the same version.');
    asked(/POST .*\/hosting\/promote/);
    await place.getByRole('row', { name: /The template/ }).click();
    await says('The site answers');
    await run.shot('deploy');
    await press('Go back to this version');
    await yes('Go back to it');
    await place.getByRole('cell', { name: 'Went back to an earlier version' }).waitFor();
    asked(/POST .*\/deployments\/900\/rollback/);

    // ── code ────────────────────────────────────────────────────────────────────────────────────────────────────
    await run.open('g-editor', 'code');
    await press('README.md');
    await place.locator('.cm-content', { hasText: 'The website of the cafe' }).waitFor();
    await tab('Branches');
    await place.getByRole('cell', { name: 'edit/menu' }).waitFor();
    await tab('Commits');
    await says('Change the headline');
    await tab('Issues');
    await press('Make it a task');
    await yes('Create the task');
    await says('Task #58: Queued');
    asked(/POST .*\/github-issues\/12\/task/);
    await tab('Pull requests');
    await press('Apply');
    await yes('Apply');
    await says('Nothing is waiting');
    asked(/POST .*\/pending-changes\/12\/apply/);

    // ── product health ──────────────────────────────────────────────────────────────────────────────────────────
    await run.open('g-editor', 'launch-readiness');
    await press('Check now');
    await says('Opening the site on a phone.');
    asked(/POST .*\/launch-readiness\/run/);
    await place.locator('[data-rule="launch_privacy_page"] button').first().click();
    await run.shot('health-rule');
    await press('Create a fix task');
    await says(/about 70 to 180 credits/);
    await yes('Create the task');
    await shell.waitForSelector('[data-screen="tasks"]');
    asked(/POST .*\/launch-readiness\/fix(?!\/)/);

    // ── the editor: a file refused, then saved; the assistant; the page; the versions ───────────────────────────
    await run.open('g-editor', 'editor');
    await place.getByRole('treeitem', { name: 'README.md' }).click();
    const code = place.locator('.cm-content');
    await code.click();
    await shell.keyboard.type('REFUSE ');
    await press('Save');
    await says('This file has a key in it. Keep it in the config vars.');
    for (let i = 0; i < 7; i += 1) await shell.keyboard.press('Backspace').catch(() => {});
    await code.click();
    await shell.keyboard.press('ControlOrMeta+a');
    await shell.keyboard.type('# Harbor Cafe, open all year');
    await run.shot('editor-file');
    await press('Save');
    await says(/Saved to dev as version/);
    asked(/PUT .*\/editor\/file/);
    await place
      .locator('input[type="file"]')
      .setInputFiles({ name: 'robots.txt', mimeType: 'text/plain', buffer: Buffer.from('User-agent: *') });
    await place.getByRole('treeitem', { name: 'robots.txt' }).waitFor();
    asked(/POST .*\/editor\/upload/);

    await press('Start the live preview');
    await says('The live preview shows dev.');
    await press('Open it in the browser');
    await shell.waitForTimeout(200);
    assert.deepEqual(await opened(), ['https://harbor-cafe.preview.orkosi.test/']);

    await tab('Page and texts');
    await place.getByRole('radio', { name: /Centred/ }).click();
    await press('Save design');
    await says('The page is saved.');
    asked(/PUT .*\/landing-design/);
    await place.getByLabel('The words on the page now').fill('Coffee by the water');
    await press('Find them');
    await place.getByLabel('The new words').fill('Coffee on the quay');
    await run.shot('editor-page');
    await press('Change the words');
    await says('The words are changed.');
    asked(/POST .*\/visual-edit/);

    await tab('Assistant');
    await place.getByLabel('What to change').fill('Something expensive');
    await press('Ask');
    await says('You need 50 credits for a change and have 12.');
    await place.getByRole('button', { name: /Make the opening hours stand out/ }).click();
    await place.getByRole('button', { name: 'client/src/parts/Hours.jsx' }).click();
    await place.locator('.cm-deletedChunk').first().waitFor();
    await run.shot('editor-assistant');
    await press('Accept the change');
    await says('The change is in your code.');
    asked(/POST .*\/proposals\/7\/accept/);

    await tab('Versions');
    await place.locator('li', { hasText: 'Change the headline' }).getByRole('button', { name: 'Go back' }).click();
    await says('client/src/pages/Home.jsx');
    await yes('Go back to it');
    await place.locator('li', { hasText: 'Go back to an earlier version' }).getByText('Now').waitFor();
    asked(/POST .*\/versions\/2+\/restore/);

    // ── connections: a sign-in in the browser, a key refused then taken, a channel, a disconnect ────────────────
    await run.open('g-connections', 'marketing-connections');
    assert.equal(await place.getByText('Threads').count(), 0, 'what is not open yet is not shown');
    await press('Connect: Instagram');
    await yes('Continue in the browser');
    await yes('I am done, look again');
    await says('Instagram is not connected yet. Finish in the browser first.');
    await run.shot('connections-sign-in');
    assert.deepEqual(await opened(), ['https://connect.orkosi.test/c/abc']);
    await yes('I am done, look again');
    await says('Harbor on Instagram');
    asked(/POST .*\/white-label\/links/);

    await press('Connect: Airtable');
    await dialog().getByLabel('Personal access token').fill('wrong');
    await yes('Connect');
    await says('Airtable did not accept that token.');
    await dialog().getByLabel('Personal access token').fill('pat-harbor');
    await yes('Connect');
    await place.getByRole('button', { name: 'Manage: Airtable' }).waitFor();

    await press('Choose accounts: LinkedIn Ads');
    await dialog()
      .getByLabel(/Harbor Cafe/)
      .check();
    await yes('Use these');
    await says('Harbor on LinkedIn');
    asked(/POST .*\/ads\/accounts\/choose/);

    await press('Connect: Slack');
    await dialog().getByLabel('Bot token').fill('xoxb-harbor');
    await dialog().getByLabel('Signing secret').fill('harbor');
    await run.shot('connections-slack');
    await yes('Connect');
    await says('Slack accepted the token.');
    await yes('Done');
    await says('Not receiving yet');

    await press('Manage: Harbor on X');
    await yes('Disconnect');
    await says('Disconnect Harbor on X?');
    await yes('Disconnect');
    await place.locator('[data-connection="social:17"]').waitFor({ state: 'detached' });
    asked(/DELETE .*\/social\/accounts\/17/);

    // ── files: one added from this computer, one kept on it, a name that is taken, a new name, a delete, a folder ─
    await run.open('g-files', 'files');
    await press('Add files');
    await dialog()
      .getByLabel('Files to add', { exact: true })
      .first()
      .setInputFiles({ name: 'opening hours.txt', mimeType: 'text/plain', buffer: Buffer.from('Open 8 to 18') });
    await yes('Add');
    await says('opening hours.txt added to Harbor Cafe.');
    asked(/GET .*\/customer-files\/upload-url/);
    const { storage } = run.standIn.api.state;
    assert.equal(storage['harbor-cafe/opening_hours.txt'].data.toString(), 'Open 8 to 18', 'the file is in storage, as it was');
    assert.equal(storage['harbor-cafe/opening_hours.txt'].type, 'text/plain');
    await place.getByRole('row', { name: /opening_hours\.txt/ }).click();
    await press('Save on this computer');
    await says('opening_hours.txt was saved on this computer.');
    assert.equal(fs.readFileSync(path.join(saved, 'opening_hours.txt'), 'utf8'), 'Open 8 to 18');
    await press('Files');
    await place.getByRole('row', { name: /menu-winter\.pdf/ }).click();
    await press('Rename');
    await dialog().getByLabel('Name').fill('terrace.png');
    await yes('Rename');
    await says('A file with that name is in this folder already.');
    await dialog().getByLabel('Name').fill('menu.pdf');
    await yes('Rename');
    await place.getByRole('row', { name: /menu\.pdf/ }).click();
    await place.getByRole('button', { name: 'Copy link' }).waitFor();
    await run.shot('file');
    await press('Delete');
    await yes('Delete file');
    await place.getByRole('row', { name: /menu\.pdf/ }).waitFor({ state: 'detached' });
    asked(/DELETE .*\/customer-files/);
    await place.getByRole('row', { name: /Reports/ }).click();
    await place.getByRole('row', { name: /visits\.csv/ }).click();
    await says('Made by a task. It stays with the task and cannot be renamed or deleted here.');
    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    delete process.env.ORKOSI_DESKTOP_SAVE_DIR;
    fs.rmSync(saved, { recursive: true, force: true });
    await run.done();
  }
});
