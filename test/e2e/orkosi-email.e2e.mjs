/**
 * orkosi-email.e2e.mjs: the Email group of Orkosi in the real app, by its own buttons against the local stand-in:
 * contacts (add, refuse, import, export, delete), a campaign from its words to its sending, templates, the Mailbox,
 * the sender, the e-mails the product sends itself, prospects and the workspace's own provider.
 *
 *   node --test test/e2e/orkosi-email.e2e.mjs      SHOTS=<dir> keeps pictures; ORKOSI_DESKTOP_DEV_URL: a running `vite`
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';
import { pictureText } from '../../src/renderer/src/orkosi/screens/email/_picture-words.js';

test('Email: contacts, campaigns, templates, the mailbox, the sender, prospects and the provider', { timeout: 240000 }, async () => {
  // the export is saved here and no dialog of the system opens; read by the app at its start
  const saved = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-email-saved-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = saved;
  const run = await signedIn({ name: 'email' }).catch((err) => {
    fs.rmSync(saved, { recursive: true, force: true });
    throw err;
  });
  const { shell } = run;
  const { state } = run.standIn.api;
  shell.setDefaultTimeout(10000);
  const dialog = shell.locator('[role="dialog"]');
  // (a notice at the lower right can lie over a button until it goes away by itself)
  const press = (name, within = shell) => within.getByRole('button', { name, exact: true }).first().click({ timeout: 30000 });
  const said = (words) => shell.getByText(words).first().waitFor();
  const gone = (words, within = shell) => within.getByText(words).first().waitFor({ state: 'detached' });
  const asked = (part) => run.asked().some((route) => route.startsWith(part) || route.includes(part));
  /** The question is on the screen, nothing was sent yet; then its own button answers it. */
  const answer = async (title, yes, route) => {
    const box = shell.getByRole('dialog', { name: title, exact: true });
    await box.waitFor();
    if (route) assert.ok(!asked(route), `${route} waits for the answer`);
    await press(yes, box);
  };

  try {
    // a picture is written into a body as text, whatever its name holds
    const odd = { url: 'https://media.example/a(1).png', alt: 'The "new" [bar] <now>' };
    assert.equal(pictureText(odd, false), '![The "new" bar <now>](https://media.example/a%281%29.png)');
    assert.equal(
      pictureText(odd, true),
      '<img src="https://media.example/a(1).png" alt="The &quot;new&quot; [bar] &lt;now&gt;" width="600">',
    );
    assert.equal(pictureText({ url: 'data:image/png;base64,x' }, false), '');

    // ── contacts ────────────────────────────────────────────────────────────────────────────────────────────────
    const contacts = await run.open('g-email', 'email-contacts');
    await press('Add contact');
    await dialog.getByLabel('E-mail address').fill('marta@example.com');
    await press('Add contact', dialog);
    await said('This address is already in your contacts.');
    await dialog.getByLabel('E-mail address').fill('lena@example.com');
    await dialog.getByLabel('First name').fill('Lena');
    await press('Add contact', dialog);
    await contacts.getByText('lena@example.com').waitFor();
    assert.equal(state.emContacts[0].status, 'not_subscribed', 'nobody is subscribed without having agreed');

    await press('Import');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'regulars.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('email,first name\nolga@example.com,Olga\npaul@example.com,Paul\n'),
    });
    const importing = dialog.getByRole('button', { name: 'Import 2 people', exact: true });
    await importing.waitFor();
    assert.ok(await importing.isDisabled(), 'an import waits for the word that they agreed');
    await dialog.getByRole('checkbox').last().check();
    await run.shot('contacts-import');
    run.asked();
    await importing.click();
    await answer('Import 2 people?', 'Import them', '/contacts/import');
    await said('2 contacts added');
    await press('Close', dialog);
    await contacts.getByText('olga@example.com').waitFor();

    await press('Export');
    await said(/contacts.*\.csv|Saved/i);
    const [csv] = fs.readdirSync(saved);
    assert.match(fs.readFileSync(path.join(saved, csv), 'utf8'), /olga@example\.com/);

    await contacts.getByLabel('Choose olga@example.com').check();
    await contacts.getByLabel('Choose paul@example.com').check();
    run.asked();
    await press('Delete', contacts.getByRole('toolbar'));
    await answer('Delete 2 contacts?', 'Cancel', 'DELETE');
    assert.ok(
      state.emContacts.some((c) => c.email === 'olga@example.com'),
      'Cancel keeps them',
    );
    await press('Delete', contacts.getByRole('toolbar'));
    await answer('Delete 2 contacts?', 'Delete');
    await gone('olga@example.com', contacts);
    assert.ok(!state.emContacts.some((c) => /olga|paul/.test(c.email)));
    await contacts.getByText('marta@example.com').click();
    await contacts.getByRole('heading', { level: 1, name: 'marta@example.com' }).waitFor();
    await run.shot('contact-open');

    await press('Contacts', contacts);
    await contacts.getByText('Add new people to your contacts automatically').click();
    await said('Automatic collection is off.');
    assert.equal(state.emCollect, false);
    assert.equal(await contacts.getByRole('switch').isChecked(), false);

    // ── a campaign: refused in the server's words, then sent to the number of people it says ────────────────────
    const campaigns = await run.open('g-email', 'email-campaigns');
    await campaigns.getByText('Winter menu', { exact: true }).click();
    const sendNow = campaigns.getByRole('button', { name: 'Send now', exact: true });
    await sendNow.waitFor();
    await run.shot('campaign-editor');
    const words = campaigns.locator('textarea');
    await words.evaluate((el) => {
      const at = el.value.indexOf('Hello');
      el.setSelectionRange(at, at);
    });
    run.asked();
    await campaigns
      .locator('input[type="file"]')
      .setInputFiles({ name: 'winter-soup.png', mimeType: 'image/png', buffer: Buffer.from('png') });
    await shell.waitForFunction(() => document.querySelector('[data-screen="email-campaigns"] textarea').value.includes('winter-soup.png'));
    assert.ok(asked('POST /email-marketing/images'));
    assert.match(await words.inputValue(), /menu\n\n!\[winter soup\]\(https:\/\/media\.example\/winter-soup\.png\)\n\nHello/);
    await campaigns
      .locator('input[type="file"]')
      .setInputFiles({ name: 'menu.pdf', mimeType: 'application/pdf', buffer: Buffer.from('pdf') });
    await said('A picture in an e-mail is a JPEG, PNG, GIF or WebP file.');
    await press('Pick from your media', campaigns);
    await dialog.getByText('The bar', { exact: true }).last().waitFor();
    await run.shot('campaign-media');
    const before = await words.inputValue();
    await dialog.locator('.em-media-item').first().click();
    await said('This picture has no public address, so an e-mail cannot show it.');
    assert.equal(await words.inputValue(), before);
    await campaigns.getByRole('textbox', { name: 'Subject', exact: true }).fill('Refused');
    await press('Save', campaigns);
    await shell.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Save' && b.disabled));
    assert.equal(state.emCampaigns.find((c) => c.name === 'Winter menu').subject, 'Refused');
    run.asked();
    await sendNow.click();
    await answer('Send this campaign to 2 people?', 'Send to 2 people', 'POST');
    await said('Your trial cannot send to more than 50 people. Choose a plan to send this campaign.');
    assert.equal(state.emCampaigns.find((c) => c.name === 'Winter menu').status, 'draft');
    await campaigns.getByRole('textbox', { name: 'Subject', exact: true }).fill('Soup is back');
    await sendNow.click();
    await dialog.getByText('"Soup is back" goes to 2 people').waitFor();
    await run.shot('campaign-confirm');
    await press('Send to 2 people', dialog);
    await said('Your campaign is on its way.');
    const sent = state.emCampaigns.find((c) => c.name === 'Winter menu');
    assert.deepEqual([sent.status, sent.subject], ['sending', 'Soup is back']);
    await run.open('g-email', 'email');
    await run.open('g-email', 'email-campaigns');
    await campaigns.getByText('Harbor lights evening').click();
    await campaigns.getByRole('heading', { level: 1, name: 'Harbor lights evening' }).waitFor();
    await shell.waitForTimeout(500);
    await run.shot('campaign-results');

    // ── a template ──────────────────────────────────────────────────────────────────────────────────────────────
    const templates = await run.open('g-email', 'email-templates');
    await press('Change Season news');
    await templates.getByLabel('Name', { exact: true }).fill('Winter news');
    await run.shot('template-editor');
    await press('Save', templates);
    await shell.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Save' && b.disabled));
    assert.ok(state.emTemplates.some((t) => t.name === 'Winter news'));
    await press('Templates', templates);
    run.asked();
    await press('Remove Thank you');
    await answer('Remove this template?', 'Remove template', 'DELETE');
    await gone('Thank you', templates);

    // ── the mailbox: the words of a message are read, its code never runs and is never shown ────────────────────
    const inbox = await run.open('g-email', 'email-inbox');
    await inbox.getByText('A table for eight', { exact: true }).click();
    await inbox.locator('.em-message').getByText('The menu').first().waitFor();
    assert.equal(await shell.evaluate(() => window.ranFromMail), undefined);
    const message = await inbox.locator('.em-message').first().innerText();
    assert.doesNotMatch(message, /ranFromMail|color:red|<p>/);
    assert.equal(await shell.locator('iframe, webview').count(), 0);
    await run.shot('mailbox-thread');
    const ownTime = async (menu, title, yes) => {
      await inbox.getByLabel(menu, { exact: true }).selectOption({ label: 'Pick date and time' });
      const box = shell.getByRole('dialog', { name: title, exact: true });
      const field = box.getByLabel('Date and time');
      await field.fill('2020-01-01T10:00');
      await box.getByText('Choose a time that is still to come.').waitFor();
      assert.ok(await box.getByRole('button', { name: yes, exact: true }).isDisabled(), 'a time gone by is refused');
      await field.fill('2099-03-04T07:35');
      await run.shot(`mailbox-${menu === 'Snooze' ? 'snooze' : 'later'}-own`);
      await press(yes, box);
      return new Date('2099-03-04T07:35').toISOString();
    };
    await press('Reply', inbox);
    await inbox.getByLabel('Message', { exact: true }).last().fill('One moment.');
    const leaves = await ownTime('Send later', 'Send later', 'Go on');
    await dialog.getByRole('button', { name: 'Send later', exact: true }).click();
    await said(/^It leaves /);
    assert.equal(state.emDrafts[0].scheduled_at, leaves);
    state.emDrafts.length = 0;
    await run.open('g-email', 'email');
    await run.open('g-email', 'email-inbox');
    await inbox.getByText('A table for eight', { exact: true }).click();
    await press('Reply', inbox);
    await inbox.getByLabel('Message', { exact: true }).last().fill('Saturday at eight is yours.');
    await run.shot('mailbox-reply');
    run.asked();
    await press('Send', inbox);
    await answer('Send this e-mail to marta@example.com?', 'Send', '/send');
    await said('Sent.');
    assert.equal(state.emDrafts.length, 0);
    await run.open('g-email', 'email');
    await run.open('g-email', 'email-inbox');
    await inbox.getByText('Invoice for the rowing club', { exact: true }).click();
    const back = await ownTime('Snooze', 'Snooze until', 'Snooze');
    await shell.waitForTimeout(300);
    assert.ok(state.emThreads.some((t) => t.snoozed_until === back));
    await run.open('g-email', 'email');
    await run.open('g-email', 'email-inbox');
    await press('New message', inbox);
    await inbox.getByLabel('To', { exact: false }).first().fill('kim@blocked.example');
    await inbox.getByRole('textbox', { name: 'Subject', exact: true }).fill('Hello');
    await inbox.getByLabel('Message', { exact: true }).last().fill('A word from the harbor.');
    await press('Send', inbox);
    await answer('Send this e-mail to kim@blocked.example?', 'Send');
    await said('This address asked not to be written to.');
    assert.equal(state.emDrafts.length, 1, 'what was written is kept');
    await press('Mailbox', inbox);
    await press('Settings', inbox);
    await said('Reading and answering');
    await run.shot('mailbox-settings');

    // ── the sender ──────────────────────────────────────────────────────────────────────────────────────────────
    const sender = await run.open('g-email', 'email-sender');
    await sender.getByLabel('From name').fill('The Harbor Cafe');
    run.asked();
    await press('Save sender', sender);
    await shell.waitForTimeout(400);
    assert.ok(asked('/email-marketing/sender'), 'the sender was saved');
    assert.equal(state.emSender.from_name ?? state.emSender.identity?.from_name, 'The Harbor Cafe');

    // ── what the product sends itself ───────────────────────────────────────────────────────────────────────────
    const own = await run.open('g-email', 'email-transactional');
    await press('Send a test', own);
    await dialog.getByLabel('Send it to').fill('someone@example.com');
    await dialog.locator('button[type="submit"]').click();
    await answer('Send 1 test e-mail?', 'Send the test', 'send-test');
    await said('A test e-mail can only go to your own account address or to a member of this workspace.');
    // the door to the provider still works: it lands on the tab of Sending that holds it now
    await press('Use your own provider', own);
    const sending = shell.locator('[data-screen="email-sender"]');
    await sending.getByRole('tab', { name: 'Your own provider', selected: true }).waitFor();
    await sending.getByLabel('Access key ID').waitFor();
    // the kit is a tab of Transactional: its own row left the bar
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="email-kit"]').count(), 0, 'Transactional kit has no row of its own');
    const kit = await run.open('g-email', 'email-transactional');
    await kit.getByRole('tab', { name: 'Ready-made kit' }).click();
    await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'));
    await kit.getByText('Welcome', { exact: true }).click();
    await kit.getByRole('textbox', { name: 'Subject', exact: true }).fill('Welcome aboard');
    await press('Save', kit);
    await said('Your words are saved.');
    assert.match(JSON.stringify(state.emKit), /Welcome aboard/);
    await run.shot('kit-open');

    // ── prospects: an e-mail leaves only once approved ──────────────────────────────────────────────────────────
    const prospects = await run.open('g-email', 'marketing-prospects');
    for (const [tab, name] of [
      ['Who to look for', 'profiles'],
      ['Sequences', 'sequences'],
      ['To do by hand', 'byhand'],
      ['Lists', 'lists'],
      ['Mailboxes', 'mailboxes'],
      ['Do not contact', 'blocked'],
    ]) {
      await prospects.getByRole('tab', { name: tab }).click();
      await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'));
      assert.equal(await prospects.locator('.ok-failed').count(), 0, `${tab} opens`);
      await run.shot(`prospects-${name}`);
    }
    await prospects.getByRole('tab', { name: /^E-mails/ }).click();
    await prospects.getByRole('button', { name: 'Approve', exact: true }).waitFor();
    await run.shot('prospects-emails');
    run.asked();
    await press('Approve', prospects);
    await answer('Approve 1 e-mail?', 'Approve 1 e-mail', 'POST');
    await prospects.getByRole('button', { name: 'Approve', exact: true }).waitFor({ state: 'detached' });
    assert.ok(state.emMessages.some((m) => m.status === 'approved'));

    // ── the provider, a tab of Sending: a key is written, never shown back ──────────────────────────────────────
    assert.equal(
      await shell.locator('.rail .nav-sub[data-nav-id="settings:email-provider"]').count(),
      0,
      'Email provider has no row of its own',
    );
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="email-sender"] .nav-words').innerText(), 'Sending');
    const provider = await run.open('g-email', 'email-sender');
    await provider.getByRole('tab', { name: 'Your address', selected: true }).waitFor();
    await provider.getByRole('tab', { name: 'Your own provider' }).click();
    await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'));
    const secret = 'invented-secret-of-the-test';
    await provider.getByLabel('Access key ID').fill('AKIAINVENTED');
    await provider.getByLabel('Secret access key').fill(secret);
    await provider.getByLabel('Region').fill('eu-west-1');
    await provider.getByRole('textbox', { name: 'From address', exact: true }).fill('hello@harborcafe.example');
    await provider.getByRole('textbox', { name: 'From address', exact: true }).press('Enter');
    await provider.getByRole('button', { name: 'Send a test', exact: true }).waitFor();
    const shown = await shell.evaluate(() =>
      [document.body.innerHTML, ...[...document.querySelectorAll('input')].map((i) => i.value)].join(' '),
    );
    assert.ok(!shown.includes(secret), 'the secret key is nowhere on the page');
    assert.equal(await provider.getByLabel('Secret access key').inputValue(), '');
    await press('Send a test', provider);
    await answer('Send 1 test e-mail?', 'Send the test');
    await said('The provider refused the key.');
    await run.shot('provider-saved');
    run.asked();
    await press('Remove', provider);
    await answer('Remove your e-mail provider?', 'Remove provider', 'DELETE');
    await said('Provider removed.');
    assert.equal(state.emProvider, null);

    run.clean();
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
    fs.rmSync(saved, { recursive: true, force: true });
  }
});
