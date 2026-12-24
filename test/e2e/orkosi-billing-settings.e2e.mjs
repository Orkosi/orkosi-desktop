/**
 * orkosi-billing-settings.e2e.mjs — Billing and ten pages of Settings as screens of the app, against the local
 * stand-in: credits bought in the browser, plans, budgets, refunds and an invoice kept; the person, the second step,
 * the devices, the workspace and its team; models, webhooks, notices and instructions; and the danger zone, where
 * nothing goes without its words typed and a yes.
 *
 *   node --test test/e2e/orkosi-billing-settings.e2e.mjs      SHOTS=<dir> keeps pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

const B = 'g-billing';
const S = 'g-settings';

/** What every run here presses and reads with. */
async function begin(name) {
  const run = await signedIn({ name });
  const { shell, app } = run;
  await app.evaluate(({ shell: system }) => {
    globalThis.opened = [];
    system.openExternal = async (url) => void globalThis.opened.push(url);
  });
  const dialog = () => shell.locator('[role="dialog"]').last();
  return {
    run,
    shell,
    dialog,
    says: (words) => shell.getByText(words).first().waitFor({ timeout: 15000 }),
    press: (label, exact = true) => shell.locator('.ok-place').getByRole('button', { name: label, exact }).first().click(),
    yes: (label) => dialog().getByRole('button', { name: label, exact: true }).click(),
    tab: (label) => shell.getByRole('tab', { name: label, exact: true }).click(),
    pick: (label, value) => shell.getByLabel(label, { exact: true }).selectOption(value),
    opened: () => app.evaluate(() => globalThis.opened.splice(0)),
    gone: () => shell.waitForFunction(() => !document.querySelector('[role="dialog"]')),
    asked: (route) => {
      const all = run.asked();
      assert.ok(
        all.some((a) => route.test(a)),
        `${route} was asked: ${all.join(', ')}`,
      );
    },
    /** A "no" to a question changes nothing. */
    not: (method) =>
      assert.deepEqual(
        run.asked().filter((a) => a.startsWith(method)),
        [],
      ),
  };
}

/** A run that keeps files: they go to a folder of its own. */
async function keeping(name, body) {
  const saved = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-billing-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = saved;
  const t = await begin(name).finally(() => delete process.env.ORKOSI_DESKTOP_SAVE_DIR);
  try {
    await body(t, saved);
    t.run.clean();
  } finally {
    await t.run.done();
    fs.rmSync(saved, { recursive: true, force: true });
  }
}

test('billing: a plan, a product, a budget, credits, a refund and an invoice', { timeout: 240000 }, () =>
  keeping('billing', async ({ run, shell, dialog, says, press, yes, tab, pick, opened, gone, asked, not }, saved) => {
    // the plan: refused in the server's words, then changed at the price of the server's preview
    await run.open(B, 'plan');
    await tab('Yearly');
    await press('Choose Pro');
    await dialog().getByText('$36.90, $6.90 tax included').waitFor();
    await run.shot('t-plan-change');
    run.asked();
    await yes('Pay $36.90 now');
    await says('Your card was declined. Nothing was charged.');
    asked(/POST \/billing\/change-plan/);
    await yes('Cancel');
    await tab('Monthly');
    await press('Choose Pro');
    await yes('Pay $36.90 now');
    await says('You are on Pro.');
    await gone();

    // paying is a page of the provider, in the browser
    await press('Billing portal');
    await says('The billing portal is open in your browser.');
    assert.deepEqual(await opened(), ['https://pay.example/portal']);
    await run.shot('t-pay-page');
    await press('I am done, look again');
    await shell.getByText('is open in your browser.').waitFor({ state: 'detached' });

    // one product's own plan, with the yes carrying the price that was shown
    await tab('Products');
    await pick('Plan of Quay Books', 'starter');
    await dialog().getByText('Start Starter for Quay Books?').waitFor();
    await run.shot('t-product-plan');
    await yes('Pay $30.75 now');
    await says('Quay Books is on Starter. $30.75 was charged to your card today.');
    await gone();
    await run.shot('t-plan-products');

    // a task held by the budget: refused while it is reached, let go when it is raised
    await tab('Budgets');
    await press('Resume task 5531');
    await says('The budget is still reached. Raise it, then resume the task.');
    await run.shot('t-plan-budgets');
    await shell.getByLabel('Per month').fill('9000');
    await press('Save budget');
    await says('Budget saved. 1 held task resumed.');
    await says('No task is waiting for budget.');
    await tab('Meter');
    await says('Build minutes');
    await run.shot('t-plan-meter');

    // the subscription is cancelled at the end of what is paid, and kept again
    await press('Cancel subscription');
    await dialog().getByLabel('It costs too much').check();
    await run.shot('t-cancel-why');
    await yes('Continue');
    await dialog().getByLabel('Everything').check();
    await dialog().getByText('This cancels the subscription of every product in the workspace.').waitFor();
    await run.shot('t-cancel-what');
    run.asked();
    await yes('Keep my plan');
    not('POST');
    await press('Cancel subscription');
    await yes('Skip');
    await dialog().getByLabel('Everything').check();
    await yes('Cancel subscription');
    await says('Your plan ends on');
    await press('Keep my plan');
    await says('Your plan continues.');

    // credits: bought in the browser, there after "look again"
    await run.open(B, 'credits');
    await says('48,200');
    await press('Buy in the browser', false);
    await says('The payment page is open in your browser.');
    assert.deepEqual(await opened(), ['https://pay.example/checkout/cs_test_1']);
    await press('I am done, look again');
    await says('50,200');
    asked(/GET \/billing\/checkout\/verify/);
    await shell.getByRole('article', { name: '5,000 credits' }).getByRole('button').click();
    await says('You started several payments already. Wait a minute and try again.');
    await shell.locator('.ok-toggle', { hasText: 'Refill my credits automatically' }).click();
    await press('Save', false);
    await dialog().getByText('is charged to your card each time').waitFor();
    await run.shot('t-refill');
    await yes('Turn on');
    await says('Auto top-up is on.');
    for (const [label, words] of [
      ['Credit history', 'Chat with the assistant'],
      ['Transactions', 'Starter plan: credits of the month'],
      ['Per task', 'Fix the opening hours'],
    ]) {
      await tab(label);
      await says(words);
      await run.shot(`t-credits-${label.toLowerCase().replaceAll(' ', '-')}`);
    }

    // a refund is asked with its amount; one the team looks at is an answer, not a failure
    await run.open(B, 'invoices');
    await press('Refund in full');
    await run.shot('t-refund');
    run.asked();
    await yes('Cancel');
    not('POST');
    await press('Refund in full');
    await yes('Refund $25.00');
    await says('$25.00 is on its way back to your card.');
    await press('Ask for a refund');
    await yes('Send the request');
    await says('Your request is with the team. They answer within a working day.');
    await says('Partly refunded');
    await shell.getByText('HARBOR-0012').first().click();
    await says('1 × Orkosi Starter (at $25.00 / month)');
    await run.shot('t-invoice');
    await press('Save the PDF');
    await says('The PDF is saved.');
    assert.match(fs.readFileSync(path.join(saved, 'invoice-HARBOR-0012.pdf'), 'utf8'), /^%PDF/);
  }),
);

test('the person, the second step, the devices, the workspace and its team', { timeout: 240000 }, async () => {
  const { run, dialog, says, press, yes, pick, gone, asked, not } = await begin('person');
  try {
    let page = await run.open(S, 'settings:profile');
    const name = page.locator('[name="display_name"]');
    await name.fill('Orkosi');
    await press('Save name');
    await says('This name is kept for Orkosi itself. Choose another.');
    await name.fill('Ana Reis');
    run.asked();
    await press('Save name');
    await says('Your name is saved.');
    asked(/PATCH \/profile/);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNkYPhfz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC',
      'base64',
    );
    await page.locator('input[type="file"]').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
    await says('Your picture is changed.');
    await press('Change e-mail');
    await dialog().locator('[name="new_email"]').fill('ana.reis@harbor.test');
    const secret = dialog().locator('[name="current_password"]');
    assert.equal(await secret.getAttribute('type'), 'password');
    await secret.fill('wrong');
    await yes('Send the link');
    await says('Current password is incorrect');
    assert.equal(await secret.inputValue(), '', 'a password is not kept after its request');
    await secret.fill('right-password');
    await run.shot('t-new-email');
    await yes('Send the link');
    await says('Waiting for ana.reis@harbor.test.');
    await run.shot('t-profile');

    // two-step verification, with the key in letters and the codes to keep
    page = await run.open(S, 'settings:security');
    await press('Turn on');
    await dialog().getByText('HARBORTESTKEY234').waitFor();
    await dialog().locator('[name="code"]').fill('000000');
    assert.ok(await dialog().getByRole('button', { name: 'Turn on', exact: true }).isDisabled());
    await dialog().getByLabel('I saved the backup codes. They are not shown again.').check();
    await run.shot('t-two-step');
    await yes('Turn on');
    await says('That code is not right. Check the clock of your phone.');
    await dialog().locator('[name="code"]').fill('123456');
    await yes('Turn on');
    await says('Two-step verification is on.');
    await press('Turn off');
    await dialog().locator('[name="code"]').fill('123456');
    await yes('Turn off');
    await says('Two-step verification is off.');
    await gone();
    run.asked();
    await press('Sign out Chrome on Windows');
    await yes('Cancel');
    not('DELETE');
    await press('Sign out Chrome on Windows');
    await yes('Sign out');
    await says('Chrome on Windows was signed out.');
    asked(/DELETE \/account\/sessions\/s-2/);

    page = await run.open(S, 'settings:organization');
    await page.locator('[name="org_slug"]').fill('quay');
    await press('Save organization');
    await says('Another organization uses this short name.');
    await page.locator('[name="org_slug"]').fill('harbor-lisbon');
    await press('Save organization');
    await says('Organization updated.');
    await page.locator('[name="timezone"]').selectOption('Europe/Madrid');
    await press('Save workspace settings');
    await says('Workspace settings updated.');
    await press('Leave workspace');
    await yes('Leave workspace');
    await says('You are the only owner. Make someone else an owner first.');

    await run.open(S, 'team');
    await press('Invite someone');
    await dialog().locator('input[type="email"]').fill('bruno@harbor.test');
    await yes('Send invitation');
    await says('This person is already a member of this organization.');
    await dialog().locator('input[type="email"]').fill('eva@harbor.test');
    await dialog().getByLabel('Role').selectOption('viewer');
    await run.shot('t-invite');
    await yes('Send invitation');
    await says('The invitation is on its way to eva@harbor.test.');
    await gone();
    await press('Cancel the invitation of duarte@harbor.test');
    await yes('Cancel invitation');
    await says('The invitation is cancelled.');
    await pick('Role of Bruno', 'admin');
    await says('Bruno is admin now.');
    run.asked();
    await pick('Role of Bruno', 'owner');
    await yes('Cancel');
    not('PATCH');
    await press('Remove carla');
    await yes('Remove');
    await says('carla is removed.');
    asked(/DELETE \/organizations\/.*\/members\/79/);

    await run.open(S, 'settings:referral');
    await says(/\/register\?ref=REF-HARBOR01/);
    run.clean();
  } finally {
    await run.done();
  }
});

test('models, webhooks, notices and instructions', { timeout: 240000 }, async () => {
  const { run, shell, dialog, says, press, yes, pick, gone, asked } = await begin('models');
  try {
    let page = await run.open(S, 'settings:models');
    await press('Best quality', false);
    await dialog().getByText('Now:').first().waitFor();
    await run.shot('t-models-default');
    await yes('Change to Best quality');
    await says('The default is Best quality now.');
    await gone();
    // a model the plan does not include is listed with its reason and cannot be picked (the server would refuse it)
    const tasks = shell.getByLabel('Tasks (code)', { exact: true });
    const opus = tasks.locator('option', { hasText: 'Claude Opus 5' });
    assert.equal(await opus.isDisabled(), true);
    assert.match(await opus.textContent(), /not in your plan: move to a higher one to use it/);
    const key = shell.getByLabel('OpenRouter key', { exact: true });
    assert.equal(await key.getAttribute('type'), 'password');
    await key.fill('nonsense');
    await press('Check and save');
    await says('OpenRouter did not accept this key.');
    assert.equal(await key.inputValue(), '', 'a key is not kept after its request');
    await key.fill('sk-or-not-a-real-key');
    await press('Check and save');
    await says('Your OpenRouter key works and is in use.');
    await press('Pause this key');
    await says('Your key is paused.');
    await shell.getByText('Your own keys').scrollIntoViewIfNeeded();
    await run.shot('t-models-key');
    await press('Remove key');
    await yes('Remove key');
    await says('Your OpenRouter key is removed.');

    // a webhook: refused, made, its secret shown once, tried, and a failed delivery sent again
    page = await run.open(S, 'settings:webhooks');
    await press('Create webhook');
    await dialog().getByLabel('Name', { exact: false }).first().fill('Till');
    await dialog().getByPlaceholder('https://example.com/hooks/orkosi').fill('https://internal.harbor.test/hook');
    await yes('Create webhook');
    await dialog().getByText('Choose at least one event, or every event.').waitFor();
    await dialog().getByText('A task was finished.').click();
    await run.shot('t-webhook-form');
    await yes('Create webhook');
    await says('The address must be reachable from the internet.');
    await dialog().getByPlaceholder('https://example.com/hooks/orkosi').fill('https://till.harbor.test/hook');
    await yes('Create webhook');
    await says('whsec_not_a_real_secret_0001');
    await run.shot('t-webhook-secret');
    await yes('I have copied the secret');
    await gone();
    assert.ok(!(await page.innerText()).includes('whsec_'));
    await page.getByText('Order system').first().click();
    await says('Delivery log');
    await run.shot('t-webhook');
    await shell.getByRole('row', { name: /message\.received/ }).click();
    await says('The order system is down.');
    await run.shot('t-delivery');
    await yes('Send again');
    await says('Sent again. This is the new delivery.');
    await yes('Cancel');
    await press('Send a test event');
    await yes('Send the test');
    await says('Your server accepted the test.');
    await run.shot('t-webhook-test');
    await yes('Cancel');
    await press('New signing secret');
    await yes('Make a new secret');
    await says('whsec_not_a_real_secret_0002');
    await yes('I have copied the secret');
    await press('Delete');
    await yes('Delete webhook');
    await says('Order system is deleted.');
    await press('Log');
    await dialog().getByText('HTTP 200').waitFor();
    await run.shot('t-older-log');
    await yes('Done');

    page = await run.open(S, 'settings:notifications');
    run.asked();
    await page.getByRole('button', { name: 'Show 2 notifications' }).first().click();
    await pick('Task completed by e-mail', 'daily');
    await says('1 rule changed');
    await shell.getByText('What you get').scrollIntoViewIfNeeded();
    await run.shot('t-notifications');
    await press('Save rules');
    await says('Your rules are saved.');
    asked(/PUT \/notifications\/preferences/);
    await press('Essentials only');
    await yes('Essentials only');
    await says('Your Telegram rules are changed.');
    await press('Stop e-mail');
    await yes('Stop');
    await says('E-mail notifications are stopped.');
    await run.shot('t-notifications-channels');
    await press('Turn on e-mail');
    await says('E-mail notifications go to ana@harbor.test.');

    await run.open(S, 'settings:ai-instructions');
    await shell.getByLabel('New instruction: Every product').fill('Never name a competitor.');
    await press('Add instruction');
    await says('Instruction added.');
    await shell.getByLabel('New instruction: Only Harbor Cafe').fill('Use the green\nof the logo.');
    await shell.getByRole('button', { name: 'Add instruction' }).last().click();
    await says('Use the green of the logo.');
    await press('Delete');
    await yes('Delete');
    await says('Instruction removed.');
    run.clean();
  } finally {
    await run.done();
  }
});

test('the danger zone, then a new password', { timeout: 240000 }, () =>
  keeping('danger', async ({ run, shell, dialog, says, press, yes, asked, not }, saved) => {
    await run.open(S, 'settings:danger-zone');
    await press('Export data');
    await says('Your data is saved in 2 files.');
    assert.equal(fs.readdirSync(saved).filter((f) => f.startsWith('orkosi-data-export-')).length, 2);

    // a product: its name typed as it is, then a yes; a "no" deletes nothing
    await press('Delete Harbor Cafe');
    const typed = dialog().locator('input');
    await typed.fill('harbor');
    const button = dialog().getByRole('button', { name: 'Delete in 7 days', exact: true });
    assert.ok(await button.isDisabled());
    await typed.fill('Harbor Cafe');
    await run.shot('t-delete-product');
    run.asked();
    await button.click();
    await yes('Cancel');
    not('POST');
    await press('Delete Harbor Cafe');
    await dialog().locator('input').fill('Harbor Cafe');
    await yes('Delete in 7 days');
    await yes('Delete in 7 days');
    await says('Harbor Cafe is waiting to be deleted');
    asked(/POST \/products\/harbor-cafe\/deletion$/);
    await run.shot('t-danger-waiting');
    await press('Restore');
    await says('Harbor Cafe is restored. Nothing was removed.');

    await press('Delete account');
    assert.ok(await dialog().getByRole('button', { name: 'Continue' }).isDisabled());
    await dialog().locator('input').fill('delete my account');
    await run.shot('t-delete-account');
    await yes('Continue');
    await yes('Delete my account');
    await says('You are the only owner of Harbor. Give it another owner before you delete your account.');
    asked(/DELETE \/settings\/account/);

    // a new password ends every session: the app goes back to its sign-in
    const page = await run.open(S, 'settings:security');
    const now = page.locator('[name="current"]');
    await now.fill('wrong');
    await page.locator('[name="new"]').fill('Not-A-Real-1');
    await page.locator('[name="again"]').fill('Not-A-Real-1');
    await press('Change password');
    await yes('Change password');
    await says('Current password is incorrect');
    assert.equal(await now.inputValue(), '');
    await run.shot('t-password');
    await now.fill('right-password');
    await press('Change password');
    await yes('Change password');
    await shell.waitForSelector('.signin');
  }),
);
