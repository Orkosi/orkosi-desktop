/**
 * orkosi-r2-send.e2e.mjs: the sending side of E-mail in the real app against the local stand-in: the sender on a
 * domain bought here (its managed records by purpose, state and reason), the send log with its count tiles and a
 * limit the server did not count, the kit's e-mail drawn in its sandboxed frame in the product's brand, and
 * Prospects whose figures were refused while its views still work.
 *
 *   node --test test/e2e/orkosi-r2-send.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('E-mail: the sender, the send log, the kit frame and Prospects at the level of the website', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-send' });
  const { shell } = run;
  const { state } = run.standIn.api;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const dialog = shell.locator('[role="dialog"]');
  const press = (name, within = place) => within.getByRole('button', { name, exact: true }).first().click({ timeout: 30000 });
  const said = (words, within = shell) => within.getByText(words).first().waitFor({ timeout: 20000 });
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  /** The screen is settled, says nothing broken, fits the window; then its picture. */
  const look = async (name) => {
    await settled();
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
    );
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  const tile = (label) => place.locator('.ok-stat', { has: shell.locator('.ok-stat-label', { hasText: label }) }).locator('strong');

  try {
    // ── the sender: a domain bought here shows what we published, what we kept and what needs the person ──────
    const sender = await run.open('g-email', 'email-sender');
    await sender.getByText('1 of 2 found').waitFor();
    await look('send-sender');
    await press('Use this domain for e-mail', sender);
    await dialog.getByRole('button', { name: 'Use this domain', exact: true }).click();
    await said('We published the records for you');
    await said('One record below still needs you.');
    const records = sender.locator('.r2-dns > li');
    assert.equal(await records.count(), 5, 'every managed record is listed');
    assert.equal(await records.filter({ hasText: 'Signature' }).count(), 2);
    await sender.locator('.r2-dns [data-status="conflict"]', { hasText: 'Needs you' }).waitFor();
    await said('A domain can have only one SPF record.');
    await sender.locator('.r2-dns > li', { hasText: 'Policy' }).getByText('Yours, kept').waitFor();
    assert.equal(await sender.getByText('Not checked').count(), 0, 'a managed record is never "Not checked"');
    assert.equal(await sender.getByText('0 of 0 found').count(), 0);
    await look('send-sender-managed');
    await press('Check again', sender);
    await said('The DNS records were not found yet.');

    // ── the send log: its count tiles, the opened send with its id, and a limit the provider keeps ────────────
    const own = await run.open('g-email', 'email-transactional');
    assert.equal(await tile('Sent').innerText(), '4');
    assert.equal(await tile('Delivered').innerText(), '1');
    assert.equal(await tile('Bounced').innerText(), '1');
    assert.equal(await tile('Failed').innerText(), '1');
    await said('4 e-mails', own);
    await said('500 recipients in 24 hours, for the whole workspace', own);
    await look('send-transactional');
    await own.locator('.ok-table tbody tr', { hasText: 'old-address@example.com' }).click();
    await said('The address does not exist.', dialog);
    await said('0102018c-5a0c-4b09-7d0c-3a1908c0d7e0-000000', dialog);
    await look('send-transactional-open');
    await press('Close', dialog);
    // with the workspace's own provider the server counts nothing: that is said, never a 0
    state.emProvider = { provider: 'ses', from_email: 'hello@harborcafe.example', enabled: true, credentials: {} };
    await run.open('g-email', 'email');
    const theirs = await run.open('g-email', 'email-transactional');
    await said('Set by your provider', theirs);
    await said('Counted by your provider', theirs);
    assert.equal(await theirs.getByText(/^0 of/).count(), 0, 'no "0 of" nobody counted');
    assert.equal(await theirs.locator('[role="meter"]').count(), 0, 'no meter without a limit');
    await look('send-transactional-own-provider');
    // the provider, a tab of Sending, says where the workspace's e-mail stands in one word
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="settings:email-provider"]').count(), 0, 'no row of its own');
    const provider = await run.open('g-email', 'email-sender');
    await provider.getByRole('tab', { name: 'Your own provider' }).click();
    await provider.locator('.ok-badge[data-status="saved"]', { hasText: 'Saved, send a test to verify' }).waitFor();
    await said('hello@harborcafe.example', provider);
    await look('send-provider-saved');
    state.emProvider = null;
    await run.open('g-email', 'email');
    const noProvider = await run.open('g-email', 'email-sender');
    await noProvider.getByRole('tab', { name: 'Your own provider' }).click();
    await noProvider.locator('.ok-badge[data-status="orkosi"]', { hasText: 'Orkosi sends for you' }).waitFor();
    await look('send-provider-none');

    // ── the kit: found under its website name from "Go to anything", it opens as its tab of Transactional ────
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="email-kit"]').count(), 0, 'no row of its own');
    await run.app.evaluate(({ Menu }) => {
      const build = Menu.getApplicationMenu().items.find((item) => item.label === 'Build');
      build.submenu.items.find((item) => item.label === 'Go to anything…').click();
    });
    await shell.waitForSelector('.palette');
    await shell.fill('.palette-input', 'Transactional kit');
    await shell.click('.palette-item:has-text("Transactional kit")');
    await shell.waitForSelector('.palette', { state: 'detached' });
    const kit = shell.locator('[data-screen="email-transactional"]');
    await kit.getByRole('tab', { name: 'Ready-made kit', selected: true }).waitFor();
    await settled();
    await look('send-kit');
    // ── the e-mail drawn in its sandboxed frame, in the product's brand, on a computer and on a phone ──────────
    await kit.getByText('Welcome', { exact: true }).click();
    const frame = kit.locator('[data-testid="kit-preview-frame"]');
    await frame.waitFor();
    assert.equal(await frame.getAttribute('sandbox'), '', 'the frame runs nothing and reaches nothing');
    const inside = shell.frameLocator('[data-testid="kit-preview-frame"]');
    await inside.getByText('Your account is ready.').waitFor();
    await inside.getByText('Hello Marta,').waitFor();
    // the brand is the e-mail's alone: the page around it keeps the app's own background
    const [frameBg, pageBg] = await Promise.all([
      inside.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor),
      place.evaluate((el) => getComputedStyle(el).backgroundColor),
    ]);
    assert.notEqual(frameBg, pageBg, 'the customer colour stays inside the frame');
    assert.equal(await place.locator('.em-mail').count(), 0, 'no second, text-only copy');
    await look('send-kit-frame');
    await kit.getByRole('button', { name: 'Phone', exact: true }).click();
    assert.equal(await frame.getAttribute('data-device'), 'phone');
    const width = await frame.evaluate((el) => el.getBoundingClientRect().width);
    assert.ok(width <= 390 && width > 300, `a phone-wide frame, not ${width}`);
    await look('send-kit-phone');
    // the words typed are drawn in the frame a moment later
    await kit.getByLabel('First sentence').fill('Your table by the window is kept.');
    await inside.getByText('Your table by the window is kept.').waitFor();

    // ── the mailbox: the address to copy, bold unread folders, a change taken back, no answer from Spam ───────
    const inbox = await run.open('g-email', 'email-inbox');
    await inbox.getByRole('button', { name: 'Copy the address', exact: true }).waitFor();
    assert.ok(await inbox.locator('.em-folders button.r2-unread', { hasText: 'Inbox' }).count(), 'an unread Inbox reads bold');
    await look('send-mailbox');
    await inbox.getByText('A table for eight', { exact: true }).click();
    await inbox.locator('.em-message').first().waitFor();
    await press('Archive', inbox);
    await inbox.locator('.r2-undo').getByText('Conversation archived.').waitFor();
    assert.equal(state.emThreads.find((t) => t.id === 21).archived, true);
    await look('send-mailbox-undo');
    await press('Undo', inbox.locator('.r2-undo'));
    await said('Undone.');
    assert.equal(state.emThreads.find((t) => t.id === 21).archived, false, 'the archive was taken back');
    await inbox.locator('.r2-undo').waitFor({ state: 'detached' });
    await inbox.locator('.em-folders button', { hasText: 'Spam' }).click();
    await inbox.getByText('You have won', { exact: true }).click();
    await said('Move it out of Spam to answer.', inbox);
    assert.equal(await inbox.getByRole('button', { name: 'Reply', exact: true }).count(), 0, 'no answer from Spam');
    await look('send-mailbox-spam');

    // ── prospects: the figures refused, the views still work ──────────────────────────────────────────────────
    state.emOverviewDown = true;
    const prospects = await run.open('g-email', 'marketing-prospects');
    await said('The figures could not be read. The figures service did not answer. The views below still work.', prospects);
    assert.equal(await prospects.locator('.ok-stat').count(), 0);
    assert.equal(await prospects.locator('.ok-failed').count(), 0, 'the screen is not replaced');
    await prospects.getByRole('tab', { name: 'Lists' }).click();
    await settled();
    await prospects.getByRole('tab', { name: 'Mailboxes' }).click();
    await settled();
    assert.equal(await prospects.locator('.ok-failed').count(), 0, 'the views open with the figures down');
    await look('send-prospects-figures-down');
    state.emOverviewDown = false;
    await press('Try again', prospects);
    await prospects.locator('.ok-stat').first().waitFor();
    assert.equal(await prospects.locator('.r2-tiles-failed').count(), 0);
    await look('send-prospects');

    run.clean();
  } catch (err) {
    await run.shot('r2-send-failed');
    throw err;
  } finally {
    await run.done();
  }
});
