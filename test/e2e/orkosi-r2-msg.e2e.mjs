/**
 * orkosi-r2-msg.e2e.mjs — Phone numbers, WhatsApp and iMessage at the website's level: the figures and the usage
 * charts of the numbers, the list with its search, chips and the one sentence that blocks a number, one number in
 * full; a WhatsApp template drawn as it looks on a phone; a line's use today against its limits. Every figure shown
 * is one the stand-in answered (test/e2e/api/comms-numbers.mjs, in the real server's shapes).
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-msg.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Phone numbers, WhatsApp and iMessage as screens of the app', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-msg' });
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const modal = () => shell.getByRole('dialog').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  /** Looks at the screen: no raw value, nothing refused, nothing wider than the window; then a picture. */
  const look = async (name) => {
    await settled();
    const text = await place.innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  const tab = async (words) => {
    await place.getByRole('tab', { name: words, exact: true }).first().click();
    await settled();
  };
  try {
    // ── Phone > Numbers: the tiles and the charts are the server's figures ──────────────────────────────────────
    await run.open('g-comms', 'marketing-phone');
    const tiles = place.locator('.ok-stats .ok-stat');
    await tiles.first().waitFor();
    const tileWords = await tiles.allInnerTexts();
    assert.equal(tileWords.length, 6, 'numbers, active, a month, billed by carrier, calls, texts');
    assert.match(tileWords[0], /Numbers\s+2/);
    assert.match(tileWords[1], /Active\s+1/, 'the US number waits for its registration');
    assert.match(tileWords[2], /A month\s+\$4\.50/, '300 + 150 credits, said as the area says credits');
    assert.match(tileWords[4], /Calls\s+4\s+In 30 days/, 'the sum of the two numbers: 4 + 0');
    assert.match(tileWords[5], /Texts\s+11\s+In 30 days/);
    const charts = place.locator('[data-r2="usage"] .ok-chart');
    assert.equal(await charts.count(), 2, 'calls and texts per number');
    assert.equal(await charts.first().locator('.ok-chart-bar').count(), 2, 'one bar per number');
    // the list: chips, the blocker sentence, the summary line
    const rows = place.getByRole('table', { name: 'Your phone numbers' }).locator('tbody tr');
    assert.equal(await rows.count(), 2);
    assert.deepEqual(await rows.first().locator('.r2-chip').allInnerTexts(), ['Texts', 'Calls']);
    const us = rows.nth(1);
    await us.locator('[data-blocker="registration_required"]').waitFor();
    assert.match(await us.innerText(), /Cannot text yet\. It needs a texting registration first\. Calls already work\./);
    assert.match(await place.locator('[data-r2="summary"]').innerText(), /^2 numbers · 1 active · \$4\.50 a month from your balance$/);
    await look('phone-numbers');
    // the search narrows the list without asking the server
    run.asked();
    await place.getByPlaceholder('Search numbers, countries or status').fill('portugal');
    await shell.waitForTimeout(400);
    assert.equal(await rows.count(), 1);
    assert.match(await rows.first().innerText(), /\+351210000000/);
    assert.ok(!run.asked().some((r) => /overview/.test(r)), 'the search is on what was read');
    await place.getByPlaceholder('Search numbers, countries or status').fill('');
    await shell.waitForTimeout(400);
    // the fix of the blocker opens the registration part
    await us.getByRole('button', { name: 'Texting registration' }).click();
    await place.getByRole('tab', { name: 'Text messages in the US', selected: true }).waitFor();
    await tab('Numbers');
    // one number in full: what it can do, each channel with its state, cost, use
    await rows.first().click();
    const one = modal();
    await one.getByRole('heading', { name: '+351210000000' }).waitFor();
    assert.deepEqual(
      await one.locator('.r2-abilities li').evaluateAll((els) => els.map((el) => `${el.dataset.ability}:${el.dataset.can}`)),
      ['voice:yes', 'sms:yes', 'mms:no'],
    );
    const channels = one.locator('.r2-channel');
    assert.equal(await channels.count(), 3);
    assert.match(await channels.nth(2).innerText(), /WhatsApp[\s\S]*Not connected[\s\S]*Connect WhatsApp/);
    assert.match(await one.innerText(), /4 calls, the last on/);
    assert.match(await one.innerText(), /11 texts, the last on/);
    assert.match(await one.innerText(), /Next payment on/);
    await run.shot('phone-number');
    await one.getByRole('button', { name: 'Close' }).click();

    // ── Phone > Calls: the day range asks the server, a call's steps and its ID ──────────────────────────────────
    await tab('Calls');
    run.asked();
    await place.getByLabel('From', { exact: true }).fill('2026-12-01');
    await place.getByLabel('To', { exact: true }).fill('2026-12-31'); // (exact: not "Copy link to this page")
    await settled();
    // (the stand-in records the path without its query: the list was asked again once the range was whole)
    assert.ok(run.asked().includes('GET /marketing/telephony/calls'), 'the range is asked of the server');
    await place.getByRole('table', { name: 'Calls' }).locator('tbody tr').first().click();
    const callOpen = modal();
    await callOpen.locator('[data-r2="call-id"]').waitFor();
    assert.match(
      await callOpen.innerText(),
      /Step by step[\s\S]*Call started\. Your phone \+351210000000 was rung first[\s\S]*Ended: answered, 2 min 5 s[\s\S]*\$0\.12 charged/,
    );
    await run.shot('phone-call');
    await callOpen.getByRole('button', { name: 'Close' }).click();
    await tab('Numbers');

    // ── WhatsApp > Overview: the senders with their mark, limit, account ID and the filters ────────────────────
    await run.open('g-comms', 'marketing-whatsapp');
    const senders = place.getByRole('table', { name: 'WhatsApp senders' }).locator('tbody tr');
    assert.equal(await senders.count(), 2, 'the shared test number and the number of your own');
    const own = senders.filter({ hasText: 'Harbor Cafe' });
    assert.match(await own.innerText(), /Business[\s\S]*On[\s\S]*High[\s\S]*1,000 people a day[\s\S]*Live[\s\S]*20777/);
    assert.equal((await own.locator('.r2-sender svg, .r2-sender img').count()) > 0, true, 'the mark of WhatsApp');
    assert.match(await place.locator('[data-r2="senders-foot"]').innerText(), /^1 number of your own$/);
    await place.getByLabel('Type of sender').selectOption('sandbox');
    assert.equal(await senders.count(), 1);
    assert.match(await senders.first().innerText(), /Shared test number/);
    await place.getByLabel('Type of sender').selectOption('');
    await look('wa-senders');

    // ── WhatsApp > Templates: quality, the rejected reason, the footer, and a template as a phone shows it ──────
    await tab('Templates');
    const templates = place.getByRole('table', { name: 'Templates' }).locator('tbody tr');
    assert.equal(await templates.count(), 3);
    const rejected = templates.filter({ hasText: 'late_notice' });
    assert.match(await rejected.innerText(), /Rejected[\s\S]*The message reads like a promotion\./);
    assert.match(await templates.filter({ hasText: 'table_ready' }).innerText(), /High/, "Meta's rating of the template");
    assert.match(await templates.filter({ hasText: 'order_ready' }).innerText(), /Not rated yet/);
    assert.match(await place.locator('[data-r2="templates-foot"]').innerText(), /^3 templates\. Not read from Meta yet\.$/);
    await look('wa-templates');
    await templates.filter({ hasText: 'table_ready' }).click();
    const phone = modal().locator('[data-r2="preview"]');
    await phone.waitFor();
    assert.match(
      await phone.locator('.r2-bubble-body').innerText(),
      /^Hi Ana, your table for Friday is ready\.$/,
      'the samples in place of the values',
    );
    assert.match(await phone.locator('.r2-phone-top').innerText(), /Harbor Cafe/);
    await run.shot('wa-template');
    await modal().getByRole('button', { name: 'Close' }).click();
    // reading from Meta says how many were read
    run.asked();
    await place.getByRole('button', { name: 'Read from Meta' }).click();
    await place.locator('[data-r2="synced"]').waitFor();
    assert.match(await place.locator('[data-r2="synced"]').innerText(), /^Read 3 templates from Meta\.$/);
    assert.ok(run.asked().includes('POST /marketing/whatsapp/templates/sync'));

    // ── iMessage: the tiles are counts, the lines a table, a line's use today against its limits ─────────────────
    await run.open('g-comms', 'marketing-imessage');
    const im = await place.locator('.ok-stats .ok-stat').allInnerTexts();
    assert.match(im[0], /Can be written to\s+1/);
    assert.match(im[1], /Have not confirmed\s+0/, 'a counted zero is a zero');
    const linesTable = place.getByRole('table', { name: 'iMessage lines' });
    await linesTable.waitFor();
    assert.match(await linesTable.innerText(), /Counter[\s\S]*\+1 202 555 0144[\s\S]*Active[\s\S]*\$99\.00 a month/);
    await look('imessage');
    await linesTable.locator('tbody tr').first().click();
    const line = modal();
    const meters = line.locator('[data-r2="used"]');
    await meters.first().waitFor();
    assert.deepEqual(await meters.allInnerTexts().then((t) => t.map((s) => s.replace(/\s+/g, ' ').trim())), [
      'First messages today 3 of 50 today',
      'Follow-ups today 8 of 200 today',
    ]);
    assert.equal(await meters.first().locator('[role="meter"]').getAttribute('aria-valuenow'), '6');
    assert.match(await line.innerText(), /People\s+2/, 'the count of the line as the server answers it');
    await run.shot('imessage-line');
    await line.getByRole('button', { name: 'Close' }).click();
    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
