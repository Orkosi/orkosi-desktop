/**
 * orkosi-product.e2e.mjs — the pages of Product, Connections and Files done by a person: publishing, going back to a
 * deploy, a fix task, the code read and its door to this computer, connecting services and managing files. Each
 * press is checked twice: what Orkosi was asked, and what the screen says after.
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

    // ── preview before the first landing page: Development never shows or links the starter page ────────────────
    const { state } = run.standIn.api;
    const development = async () => {
      // (the page reads the state when it opens)
      await run.open('g-editor', 'environments');
      await run.open('g-editor', 'preview');
      await tab('Development');
    };
    state.pdFirstLanding = { items: [{ key: 'landing_page', state: 'working', task_id: 31 }] };
    await development();
    await says("We're building your landing page");
    assert.equal(await place.getByRole('button', { name: 'Open the site in the browser' }).count(), 0);
    assert.equal(
      await place.getByText('harbor-cafe.dev.orkosi.app', { exact: false }).count(),
      0,
      'the address of the test copy is not shown',
    );
    assert.equal(await place.locator('.pd-shot').count(), 0, 'no picture of the starter page');
    await place.getByRole('button', { name: 'See the task', exact: true }).waitFor();
    await run.shot('preview-landing-being-built');
    state.pdFirstLanding = { items: [{ key: 'landing_page', state: 'stopped', task_id: 31 }], landing_not_built: true };
    await development();
    await says('Your landing page has not been built yet.');
    await says('Your address shows a holding page in your brand until it is.');
    assert.equal(await place.locator('.pd-shot').count(), 0);
    await run.shot('preview-landing-not-built');
    await press('Build the landing page');
    await says("We're building your landing page");
    asked(/POST .*\/first-landing\/build/);
    // (Production keeps its picture and its address: it answers the holding page in the product's brand)
    await tab('Production');
    await place.locator('.pd-shot').first().waitFor();
    await place.getByRole('button', { name: 'Open the site in the browser' }).waitFor();
    // (with its landing page there, Development is shown as before)
    state.pdFirstLanding = null;
    await development();
    await place.locator('.pd-shot').first().waitFor();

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
    // changing the code is done on this computer: the door leads to the Build place, not to a page of Orkosi
    await press('Change it on this computer');
    await shell.waitForSelector('.build');
    assert.equal(await shell.locator('[data-screen="editor"]').count(), 0, "the website's editor is not a screen of the app");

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
    await place.getByRole('button', { name: 'Copy link', exact: true }).waitFor();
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
