/**
 * orkosi-hosting.e2e.mjs — the pages of Hosting done by a person: publishing and going back, pausing the live site,
 * a build, the checks, the logs, a job, a variable, a part, the database and its restore, a machine, a domain. Each
 * press that changes something is asked first, and is checked twice: what Orkosi was asked, and what the screen says.
 *
 *   ORKOSI_DESKTOP_DEV_URL=http://localhost:<port> node --test test/e2e/orkosi-hosting.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

test('Hosting as screens of the app', { timeout: 110000 }, async () => {
  // (a file saved in a test run lands in this folder: no dialog of the system opens)
  const saved = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-hosting-saved-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = saved;
  const run = await signedIn({ name: 'hosting' }).finally(() => delete process.env.ORKOSI_DESKTOP_SAVE_DIR);
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
  const dialog = () => shell.getByRole('dialog').last();
  const yes = (name) => press(name, dialog());
  const tab = (name) => place.getByRole('tab', { name, exact: true }).first().click();
  const says = (words) => shell.getByText(words).first().waitFor();
  const row = (name) => place.getByRole('row', { name }).first();
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.includes(route) || all.some((r) => route instanceof RegExp && route.test(r)),
      `${route} was asked: ${JSON.stringify(all)}`,
    );
  };
  const notAsked = (route) => assert.ok(!run.asked().some((r) => route.test(r)), `${route} waits for a yes`);
  const open = async (page) => {
    await run.open('g-hosting', page);
    run.asked();
  };

  try {
    // ── deploys: promote, go back to a version, a gate ──────────────────────────────────────────────────────────
    await open('deploys');
    await press('Promote to live');
    await dialog().waitFor();
    await run.shot('ask-promote');
    notAsked(/^POST/);
    await yes('Promote to live');
    await says('Everything on the test copy is live.');
    asked(/^POST .*\/hosting\/promote$/);
    await row(/The template/).click();
    await says('The site answers: /api/health 200');
    await run.shot('deployment');
    await press('Roll back to this');
    await yes('Roll back');
    await says('Rolling back.');
    asked(/^POST .*\/environments\/prod\/deployments\/900\/rollback$/);
    await open('deploys');
    await place.getByText('Ask for a manual confirmation before promoting').click();
    await shell.waitForTimeout(300);
    asked(/^PUT .*\/pipeline\/gates$/);

    // ── hosting: pause and resume the live site, a rule that would keep the person out ───────────────────────────
    await open('hosting');
    await press('Pause');
    notAsked(/^POST/);
    await yes('Pause');
    await says('Paused.');
    asked(/^POST .*\/environments\/prod\/pause$/);
    await press('Resume');
    await yes('Resume');
    await place.getByRole('button', { name: 'Resume', exact: true }).waitFor({ state: 'detached' });
    asked(/^POST .*\/environments\/prod\/resume$/);
    await press('Show a maintenance page');
    await yes('Show it to visitors');
    asked(/^PUT .*\/access\/maintenance$/);
    await press('End the maintenance');
    await yes('Show the site again');
    await place.getByRole('button', { name: 'Show a maintenance page', exact: true }).waitFor();
    await run.shot('hosting-below');

    // ── builds and the pipeline ─────────────────────────────────────────────────────────────────────────────────
    await open('builds');
    await press('Trigger a build');
    await yes('Start the build');
    await says('Build started for the test copy.');
    asked(/^POST .*\/environments\/dev\/deploy$/);
    await row(/a file the menu page needs/).click();
    await run.shot('build');
    await open('pipeline');
    await press('Run the checks again');
    await yes('Run the checks');
    await says('The checks were asked for.');
    asked(/^POST .*\/pipeline\/run-checks$/);
    await row(/winter menu/).click();
    await says('Frontend tests');
    await run.shot('change');

    // ── logs ────────────────────────────────────────────────────────────────────────────────────────────────────
    await open('logs');
    await says('GET /menu 200');
    await press('Pause');
    await place.getByRole('button', { name: 'Follow', exact: true }).waitFor();
    await tab('Requests');
    await says('/api/newsletter');
    await run.shot('requests');

    // ── jobs: run one, a schedule the server refuses, remove one ────────────────────────────────────────────────
    await open('jobs');
    await press('Run now');
    await yes('Run now');
    await shell.waitForTimeout(300);
    asked(/^POST .*\/jobs\/scheduled\/send-reminders\/run$/);
    await press('Remove clean-old-carts');
    await yes('Remove');
    await row(/clean-old-carts/).waitFor({ state: 'detached' });
    asked(/^DELETE .*\/jobs\/scheduled\/clean-old-carts$/);

    // ── config vars: a secret is written and never shown ────────────────────────────────────────────────────────
    await open('config-vars');
    await press('Add a variable');
    await dialog().getByLabel('Name').fill('MAIL_SECRET');
    await dialog().getByLabel('Value').fill('invented-value');
    if (!(await dialog().getByRole('switch').isChecked())) await dialog().getByText('Secret', { exact: true }).click();
    await run.shot('variable');
    await yes('Add');
    await yes('Add it');
    await row(/MAIL_SECRET/).waitFor();
    asked(/^(PUT|POST|PATCH) .*\/env/);
    assert.ok(!(await place.innerText()).includes('invented-value'), 'the value of a secret is not shown');
    await press('Delete BOOKINGS_PER_HOUR');
    await yes('Delete');
    await row(/BOOKINGS_PER_HOUR/).waitFor({ state: 'detached' });
    asked(/^DELETE /);

    // ── architecture ────────────────────────────────────────────────────────────────────────────────────────────
    await open('architecture');
    await press('Add a part');
    await dialog().getByLabel('Name').fill('worker');
    await yes('Add');
    await press('Open worker');
    asked(/^POST .*\/architecture\/components$/);
    await run.shot('part');
    await place.getByRole('region', { name: 'Production' }).getByRole('button', { name: 'Change where it runs' }).click();
    await yes('Continue');
    await yes('Move it');
    await shell.getByRole('dialog').waitFor({ state: 'detached' });
    asked(/^PATCH .*\/placement$/);

    // ── a variable of that part, read from another one; then what it is for is changed ──────────────────────────
    await open('config-vars');
    await press('Add a variable');
    await dialog().getByLabel('Name').fill('API_ADDRESS');
    await dialog().getByLabel('Part of the product').selectOption('worker');
    await dialog().getByLabel('Its value comes from').selectOption('reference');
    await dialog().getByLabel('Read it from').fill('app');
    await dialog().getByText('Write the part, a dot and the name').waitFor();
    assert.ok(await dialog().getByRole('button', { name: 'Add', exact: true }).isDisabled(), 'half a reference is not sent');
    await dialog().getByLabel('Read it from').fill('app.url');
    await dialog().getByLabel('What it is for').fill('Where the worker finds the site');
    await dialog().getByText('Required', { exact: true }).click();
    await run.shot('variable-reference');
    await yes('Add');
    await yes('Add it');
    await row(/API_ADDRESS.*Where the worker finds the site.*from app\.url.*Required/).waitFor();
    await press('Change API_ADDRESS');
    assert.ok(
      await dialog()
        .getByRole('switch', { name: /Required/ })
        .isChecked(),
      'the form starts with what is kept',
    );
    await dialog().getByLabel('What it is for').fill('The address the worker calls');
    await yes('Save');
    await yes('Save the change');
    await row(/API_ADDRESS.*The address the worker calls.*from app\.url.*Required/).waitFor();
    asked(/^PUT .*\/env-vars\/API_ADDRESS$/);
    await run.shot('variables-of-parts');

    // ── the database: rows, a question, a refusal in the server's words, a restore ──────────────────────────────
    await open('database');
    await row(/orders/).click();
    await says('Cinnamon bun');
    await run.shot('table');
    await open('hosting');
    await open('database');
    await tab('SQL');
    await place.getByRole('textbox', { name: 'SQL' }).fill('delete from orders');
    await press('Run');
    await says('Only a statement that reads can be run here.');
    await run.shot('sql-refused');
    await place.getByRole('textbox', { name: 'SQL' }).fill('select * from orders');
    await press('Run');
    await says('Flat white');
    asked(/^POST .*\/database\/query$/);
    await place.getByRole('textbox', { name: 'SQL' }).fill('select 1 -- not run yet');
    await press('Save as CSV');
    await says('Saved on this computer.');
    asked(/^POST .*\/database\/query\/export$/);
    assert.match(fs.readFileSync(path.join(saved, 'query-prod.csv'), 'utf8'), /^id,item\n1,Flat white\n/);
    await run.shot('sql-saved');
    await tab('Backups');
    await press('Take a backup now');
    await yes('Take the backup');
    await shell.waitForTimeout(300);
    asked(/^POST .*\/backups$/);
    await press('Restore');
    const sure = dialog().getByRole('button', { name: 'Restore the backup', exact: true });
    assert.ok(await sure.isDisabled(), 'a restore waits for the name of the product');
    await dialog()
      .getByLabel(/Type the product name/)
      .fill('Harbor Cafe');
    await run.shot('restore');
    await sure.click();
    await shell.getByRole('dialog').waitFor({ state: 'detached' });
    asked(/^POST .*\/backups\/restore$/);
    await tab('Advice and access');
    await press('Look now');
    await says('orders is searched slowly by booking');
    await run.shot('advice');

    // ── a rented machine ────────────────────────────────────────────────────────────────────────────────────────
    await open('customer-infra');
    await press('Rent a machine');
    await dialog().getByLabel('Name').fill('worker-1');
    await yes('Continue');
    await run.shot('ask-rent');
    notAsked(/^POST/);
    await yes('Confirm and rent');
    await says('worker-1');
    asked(/^POST .*infra/);
    await open('customer-infra');
    await row(/web-1/).click();
    await run.shot('machine');
    await press('Stop');
    await yes('Stop it');
    await shell.waitForTimeout(300);
    asked(/^POST .*\/actions$/);

    // ── domains: one already used is refused, one is connected and shows its records, one is removed ────────────
    await open('hosting-domains');
    await press('Connect a domain');
    await dialog().getByLabel('Domain name').fill('harborcafe.example');
    await yes('Continue');
    await yes('Connect it');
    await says('Domain already registered');
    await run.shot('domain-refused');
    await dialog().getByLabel('Domain name').fill('book.harbor.example');
    await yes('Continue');
    await yes('Connect it');
    await says('book.harbor.example is added');
    await run.shot('domain-added');
    await yes('Close');
    const mine = place.getByRole('region', { name: 'book.harbor.example', exact: true });
    await mine.getByText('sites.orkosi.app').first().waitFor();
    asked(/^POST .*domains$/);
    await run.shot('domain');
    await press('Check again', mine);
    await shell.waitForTimeout(300);
    asked(/domains\/.*(check|verify|refresh)/);
    await press('Remove book.harbor.example');
    await yes('Remove the domain');
    await mine.waitFor({ state: 'detached' });
    asked(/^DELETE .*domains\//);
    await tab('Get a domain');
    await press('Use for this product');
    await yes('Use it');
    await says('harborcoffee.example is being connected.');
    asked(/^POST \/domain-purchases\/7\/connect$/);
    await place.getByLabel('Domain to search').fill('harborbakery');
    await press('Search');
    await says('harborbakery.cafe');
    await run.shot('buy');
    await tab('Transfer a domain');
    await place.getByLabel('Domain to transfer').fill('quaybakery.example');
    await press('Can it move?');
    await says(/Another Registrar/);
    await run.shot('transfer');

    run.clean();
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
    fs.rmSync(saved, { recursive: true, force: true });
  }
});
