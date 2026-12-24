/**
 * orkosi-integrations.e2e.mjs — Integrations and Widgets as screens of the app, against the local stand-in: Stripe
 * connected on its own page, a plan, a refund, a payment link and a dispute answered; the tag of another website; apps
 * connected in the browser and with a key; Telegram; API keys, this computer's own among them; and the widgets
 * switched and worded.
 *
 *   node --test test/e2e/orkosi-integrations.e2e.mjs      SHOTS=<dir> keeps pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const G = 'g-integrations';

/** What every run here presses and reads with. */
async function begin(name) {
  const run = await signedIn({ name });
  const { shell, app } = run;
  await app.evaluate(({ shell: system }) => {
    globalThis.opened = [];
    system.openExternal = async (url) => void globalThis.opened.push(url);
  });
  return {
    run,
    shell,
    says: (words) => shell.getByText(words).first().waitFor({ timeout: 15000 }),
    press: (label, exact = true) => shell.locator('.ok-place').getByRole('button', { name: label, exact }).first().click(),
    dialog: () => shell.locator('[role="dialog"]').last(),
    yes: (label) => shell.locator('[role="dialog"]').last().getByRole('button', { name: label, exact: true }).click(),
    opened: () => app.evaluate(() => globalThis.opened.splice(0)),
    gone: () => shell.waitForFunction(() => !document.querySelector('[role="dialog"]')),
    asked: (route) => {
      const all = run.asked();
      assert.ok(
        all.some((a) => route.test(a)),
        `${route} was asked: ${all.join(', ')}`,
      );
    },
  };
}

test('payments: Stripe in the browser, a plan, links, codes, a refund and a dispute', { timeout: 240000 }, async () => {
  const { run, shell, says, press, dialog, yes, opened, gone, asked } = await begin('payments');
  try {
    await run.open(G, 'payments');
    run.asked();
    await press('Connect Stripe in the browser');
    await says('Stripe is open in your browser.');
    assert.deepEqual(await opened(), ['https://connect.stripe.test/setup/harbor']);
    await press('I am done, look again');
    await says('Your clients can pay: checkout, subscriptions and invoices work.');
    asked(/POST .*\/stripe\/express\/refresh/);

    // a plan refused in the server's words, then taken
    await press('Add plan');
    await dialog().locator('[name="name"]').fill('Bean box');
    await dialog().locator('[name="amount"]').fill('0.20');
    await yes('Save plan');
    await says('Stripe takes no price under 0.50.');
    await dialog().locator('[name="amount"]').fill('24');
    await yes('Save plan');
    await gone();
    await says('Bean box');

    // a disputed payment: a draft, corrected, saved, sent only when it is confirmed
    await says('Tom Hale told the bank the goods never arrived.');
    await run.shot('t-payments-connected');
    await press('Open the draft answer');
    await dialog().getByRole('button', { name: 'Write the draft' }).click();
    await dialog().locator('[name="shipping_tracking_number"]').fill('HB-0042');
    await dialog().getByText('You have changes that are not saved.').waitFor();
    assert.ok(await dialog().getByRole('button', { name: 'Send to the bank' }).isDisabled());
    await yes('Save draft');
    await says('Draft saved.');
    await run.shot('t-dispute');
    await yes('Send to the bank');
    await yes('Send the answer to the bank');
    await says('Your answer is with the bank.');
    asked(/POST .*\/disputes\/dp_1\/evidence\/submit/);
    await dialog().getByRole('button', { name: 'Close', exact: true }).click();
    await gone();

    // a payment link and its switch
    await shell.getByRole('tab', { name: 'Payment links' }).click();
    await says('12');
    await press('New payment link');
    await dialog().locator('[name="link-name"]').fill('Terrace table');
    await dialog().locator('[name="link-amount"]').fill('15');
    await run.shot('t-payment-link');
    await yes('Make the link');
    await says('The payment link is made.');
    await says('Terrace table');

    // a promo code that exists is refused in the server's words
    await shell.getByRole('tab', { name: 'Promo codes' }).click();
    await press('New promo code');
    await dialog().locator('[name="promo-code"]').fill('TERRACE10');
    await dialog().locator('[name="promo-percent"]').fill('10');
    await yes('Make the code');
    await says('TERRACE10 is already one of your codes.');
    await dialog().locator('[name="promo-code"]').fill('WINTER15');
    await yes('Make the code');
    await says('WINTER15 works from now on.');

    // a refund of a part, asked with its amount on the button
    await shell.getByRole('tab', { name: 'Payments', exact: true }).click();
    await press('Refund');
    await dialog().locator('[name="refund"]').fill('12');
    await run.shot('t-refund');
    await dialog()
      .getByRole('button', { name: /^Refund .*12/ })
      .click();
    await says('Marta Reis gets the money back in 5 to 10 days.');
    asked(/POST .*\/payments\/pi_1\/refund/);

    await shell.getByRole('tab', { name: 'Subscriptions' }).click();
    await press('End');
    await yes('End the subscription');
    await says('Marta Reis is not charged again.');

    await press('Disconnect Stripe');
    await yes('Disconnect Stripe');
    await says('Nobody can pay yet: connect a Stripe account');
    run.clean();
  } finally {
    await run.done();
  }
});

test('the tag of another website, connected apps and Telegram', { timeout: 240000 }, async () => {
  const { run, shell, says, press, dialog, yes, opened, gone, asked } = await begin('install');
  try {
    let page = await run.open(G, 'install');
    run.asked();
    await page.locator('[name="host"]').fill('nowhere');
    await press('Add the website');
    await says('That is not the address of a website.');
    await page.locator('[name="host"]').fill('quaybooks.test');
    await press('Add the website');
    await says('Waiting for the tag');
    await press('Remove harborcafe.test');
    await yes('Remove');
    await says('harborcafe.test no longer uses the tag.');
    await page.getByRole('region', { name: 'Sign-up form' }).locator('.ok-toggle').click();
    await says('Your website shows the change within 15 minutes.');
    await page.locator('[name="success"]').first().fill('Welcome aboard.');
    await page.getByRole('radio', { name: /Show a notice/ }).click();
    await page.locator('[name="policy_url"]').fill('https://quaybooks.test/privacy');
    await press('Save the cookie notice');
    await says('Notice shown');
    assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0, 'the window itself never scrolls');
    await run.shot('t-install');
    asked(/PATCH .*\/embed\/settings/);
    // the secret: shown when it is asked for, replaced only after a yes
    await press('Create the secret');
    await says('Never put it in the page');
    await press('Replace the secret');
    await yes('Replace the secret');
    await says('The old one no longer signs anyone in.');
    await says(/not-a-real-secret-2/);

    page = await run.open(G, 'settings:tools');
    await press('Connect Notion');
    await says('Notion asks for your consent on its own page');
    assert.deepEqual(await opened(), ['https://vendor.test/consent']);
    await press('I am done, look again');
    await press('Connect Airtable');
    await dialog().locator('[name="token"]').fill('wrong');
    assert.equal(await dialog().locator('[name="token"]').getAttribute('type'), 'password');
    await yes('Save and connect');
    await says('Airtable did not accept that token.');
    await dialog().locator('[name="token"]').fill('patNotReal');
    await run.shot('t-tool-key');
    await yes('Save and connect');
    await gone();
    await says('Airtable is connected.');
    await press('Airtable');
    await says('Only the 1 chosen.');
    await press('Disconnect Airtable');
    await yes('Disconnect');
    await says('Airtable is disconnected.');

    page = await run.open(G, 'settings:channels');
    await press('Connect Telegram');
    await says('Open the bot and tap Start.');
    await run.shot('t-telegram');
    await press('Open @HarborTestBot');
    assert.deepEqual(await opened(), ['https://t.me/HarborTestBot?start=not-a-code']);
    await press('Connect WhatsApp');
    await says('QUAY42');
    await page.locator('[name="bot-token"]').fill('nonsense');
    await says('That does not look like a bot token.');
    await shell.getByRole('tab', { name: 'Cursor' }).click();
    await press('Create a key for my assistant');
    await says('Copy this key now. It is not shown again.');
    assert.match(await page.innerText(), /Bearer ok_test_not_a_real_assistant_key/);
    run.clean();
  } finally {
    await run.done();
  }
});

test("API keys: this computer's own, a new one shown once, automations", { timeout: 240000 }, async () => {
  const { run, says, press, dialog, yes, gone, asked } = await begin('keys');
  try {
    const page = await run.open(G, 'api-keys');
    run.asked();
    await says('This computer');
    await press('Create key');
    await dialog().locator('[name="key-name"]').fill('taken');
    await dialog().locator('[value="tasks:read"]').check();
    await run.shot('t-new-key');
    await yes('Create API key');
    await says('A key of this workspace already has that name.');
    await dialog().locator('[name="key-name"]').fill('Till of the cafe');
    await yes('Create API key');
    await gone();
    await says('ok_test_not_a_real_key_0001');
    await says('Copy this key now. It is not shown again.');
    await press('I stored the key');
    assert.ok(!(await page.innerText()).includes('ok_test_not_a_real_key_0001'));

    await press('New automation');
    await dialog().locator('[name="automation-name"]').fill('Oven alert');
    await dialog().locator('[name="automation-prompt"]').fill('Find out why and tell me.');
    await yes('Create automation');
    await gone();
    await says('The key for Oven alert is shown once.');
    await run.shot('t-automation');
    await press('Pause');
    await says('Paused');
    await press('Delete Oven alert');
    await yes('Delete');
    await says('No automations yet');

    // ending this computer's own key says what stops; a "no" ends nothing
    await press('Revoke CLI', false);
    await dialog().getByText('The Build place of this app will be disconnected').waitFor();
    await run.shot('t-own-key');
    run.asked();
    await yes('Cancel');
    assert.ok(!run.asked().some((a) => a.startsWith('DELETE')));
    await press('Revoke CLI', false);
    await yes('Revoke the key');
    await says('API key revoked.');
    asked(/DELETE \/organizations\/.*\/api-keys\//);
    run.clean();
  } finally {
    await run.done();
  }
});

test('the widgets: a switch asked first, settings and their preview', { timeout: 240000 }, async () => {
  const { run, shell, says, press, yes, asked } = await begin('widgets');
  try {
    // (the eight widgets are cards of the one Widgets page, with no row of their own; a card opens the widget in place)
    const page = await run.open('g-widgets', 'widgets');
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="widget-messenger"]').count(), 0, 'Messenger has no row of its own');
    await page.locator('[data-widget="messenger"]').waitFor();
    await page.getByRole('button', { name: 'Open Messenger' }).click();
    await page.getByRole('heading', { name: 'Messenger' }).waitFor();
    run.asked();
    const greeting = page.getByLabel('Greeting');
    await greeting.fill('test');
    await page.getByRole('button', { name: 'Save', exact: true }).first().click();
    await says('Write a greeting a visitor would answer.');
    await greeting.fill('Ahoy. A table, or beans to take home?');
    await page.getByRole('button', { name: 'Save', exact: true }).first().click();
    await page.locator('.wg-site').getByText('Ahoy. A table, or beans to take home?').waitFor();
    asked(/PATCH .*\/widgets\/messenger/);
    await press('Send a test message');
    await says('Test message sent.');
    await run.shot('t-widget-messenger');

    // back to the cards, then the offer popup's own page from its card
    await page.getByRole('button', { name: 'All widgets' }).click();
    await page.locator('[data-widget="offer-popup"]').waitFor();
    await page.getByRole('button', { name: 'Open Offer popup' }).click();
    await page.getByRole('heading', { name: 'Offer popup' }).waitFor();
    await page.locator('.ok-toggle').first().click();
    await page.locator('input[role="switch"]:checked').first().waitFor({ state: 'attached' });
    await shell.waitForTimeout(300);
    await run.shot('t-widget-popup');
    asked(/PATCH .*\/widgets\/offer-popup/);
    await page.locator('.ok-toggle').first().click();
    await yes('Switch off');
    asked(/PATCH .*\/widgets\/offer-popup/);
    // the website's page is still found by its name, and leads to the widget's own page inside Widgets
    await run.open('g-integrations', 'integrations');
    await shell.click('.rail-icons [aria-label="Go to anything"]');
    await shell.fill('.palette-input', 'Offer popup');
    await shell.click('.palette-item:has-text("Offer popup")');
    await page.getByRole('heading', { name: 'Offer popup' }).waitFor();
    await page.getByRole('button', { name: 'All widgets' }).waitFor();
    run.clean();
  } finally {
    await run.done();
  }
});
