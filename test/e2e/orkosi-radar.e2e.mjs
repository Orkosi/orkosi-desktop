/**
 * orkosi-radar.e2e.mjs — the Brand radar done by hand in the real app: the top of the page with its honest scan
 * price, a scan started from the price gate and followed only while it runs, the mentions marked from their rows
 * and from the opened one (which stays open), the set-up form refusing a bad address, the radar before its first
 * scan (no zeros), and a product whose radar is not set up.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-radar.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words }).first().click();
  const says = (words, within = shell) => within.getByText(words).first().waitFor({ timeout: 8000 });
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
    // (what is under the fold is looked at too)
    const scroller = (el) =>
      [el, ...el.querySelectorAll('*')].find(
        (e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      ) ||
      (el.closest('main') ?? el.parentElement);
    const more = await place.evaluate((el, find) => {
      const box = eval(find)(el);
      const left = box.scrollHeight > box.clientHeight + 200;
      box.scrollTop = box.scrollHeight;
      return left;
    }, scroller.toString());
    if (more) await run.shot(`${name}-end`);
    await place.evaluate((el, find) => (eval(find)(el).scrollTop = 0), scroller.toString());
    return text;
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(all.includes(route), `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`);
    return all;
  };
  const quiet = () => {
    const changed = run.asked().filter((r) => !r.startsWith('GET'));
    assert.deepEqual(changed, [], 'nothing is changed before the person agrees');
  };
  return { shell, place, modal, press, says, look, asked, quiet, settled };
}

test('Brand radar: the top, a scan from the price gate, the mentions, the set-up, the first scan, no radar', timeout, async () => {
  const run = await signedIn({ name: 'radar' });
  try {
    const { shell, place, modal, press, says, look, asked, quiet } = hands(run);
    const state = run.standIn.api.state;
    await run.open('g-seo', 'marketing-brand-radar');
    const top = await look('radar-top');

    // the head, the scan sentence with its price and gaps, the figures
    assert.match(top, /Watching Harbor Cafe/);
    assert.match(top, /Scans every week, next /);
    assert.match(top, /The last scan found 2 new mentions, 1 of them harmful\./);
    assert.match(
      top,
      /A scan costs 25 credits, and only when it finds something new\. Web is billed on top for what a scan reads there, new or not: one scan costs at most 70 credits\./,
    );
    assert.match(top, /Reviews: It is not ready yet\./, 'a place that did not answer is named');
    assert.match(top, /Look at these first/);
    assert.match(top, /Positive 50% · Neutral 0% · Negative 50%/, 'the tone bar writes its numbers');
    assert.equal(await place.locator('[data-state="figures"]').count(), 1);

    // the harmful tile narrows the list
    await press('Show only the harmful ones');
    await shell.waitForFunction(() => document.querySelectorAll('.rd-rows > li').length === 1);
    assert.match(await place.locator('.rd-rows').innerText(), /harbor-cafe-offers\.test/);
    assert.ok(await place.getByRole('switch', { name: 'Only the harmful ones' }).isChecked());
    await place.getByText('Only the harmful ones', { exact: true }).click();
    await shell.waitForFunction(() => document.querySelectorAll('.rd-rows > li').length === 2);
    await run.shot('radar-rows');

    // a scan: the button carries its price, the question lists the places billed on top, "no" asks nothing
    const scanButton = place.getByRole('button', { name: /^Scan now/ });
    assert.match(await scanButton.innerText(), /Scan now\s*· at most 70 credits/);
    run.asked();
    await scanButton.click();
    await says('Web: billed on top for what the scan reads there, new or not', modal);
    await says('At most 70 credits', modal);
    await run.shot('radar-ask');
    await press('Cancel', modal);
    quiet();
    await scanButton.click();
    await modal.locator('button[type="submit"]').click();
    await says('The scan has started. What it finds appears here.');
    asked('POST /marketing/brand-radar/monitors/71/scans');
    await place.getByRole('button', { name: /Scanning/ }).waitFor();
    assert.ok(await place.getByRole('button', { name: /Scanning/ }).isDisabled());
    await says('Reading the places you picked. This takes a few minutes.');
    await run.shot('radar-scanning');
    // the scan ends on the server: the page, read again only while it ran, shows the result and stops asking
    Object.assign(state.saScans[0], { status: 'done', added: 1, harmful: 0, charged_cents: 25, finished_at: new Date().toISOString() });
    await place.getByRole('button', { name: /^Scan now/ }).waitFor({ timeout: 20000 });
    await says('The last scan found 1 new mention.');
    run.asked();
    await shell.waitForTimeout(7000);
    assert.deepEqual(
      run.asked().filter((r) => r === 'GET /marketing/brand-radar'),
      [],
      'once the scan is over the page is not read again by itself',
    );

    // the rows: marked without opening
    await press('Mark as reviewed: Ten breakfasts worth the walk');
    await says('Marked as reviewed.');
    asked('PATCH /marketing/brand-radar/mentions/91');
    await press('Dismiss: Ten breakfasts worth the walk');
    await says('Dismissed.');
    await shell.waitForFunction(() => document.querySelectorAll('.rd-rows > li').length === 1);
    await place.getByRole('tab', { name: 'Dismissed' }).click();
    await press('Bring back: Ten breakfasts worth the walk');
    await says('Brought back.');
    await place.getByRole('tab', { name: 'Open' }).click();
    await shell.waitForFunction(() => document.querySelectorAll('.rd-rows > li').length === 2);

    // one mention, opened: who is behind it, looked up again, marked without closing
    await press(/^Ten breakfasts worth the walk/);
    await says('The name is eleven years old.', modal);
    await says('Who is behind', modal);
    await run.shot('radar-mention');
    run.asked();
    await press('Look it up again', modal);
    await shell.waitForTimeout(300);
    assert.ok(run.asked().includes('GET /marketing/brand-radar/mentions/91'), 'the website is looked up again');
    await press('Dismiss', modal);
    await says('Dismissed.');
    await modal.getByRole('button', { name: 'Bring back' }).waitFor();
    assert.equal(await modal.locator('[data-status="dismissed"]').count(), 1, 'the window stays open and says the new state');
    // (a press outside the window closes it; the Escape key pressed inside a window never reaches its listener, Dialogs.jsx)
    await modal.click({ position: { x: 4, y: 4 } });
    await modal.waitFor({ state: 'detached' }).catch(() => {});
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));

    // the set-up form: a bad address is refused with words, a word is added as a chip, the body reaches the server
    await press('Settings');
    await modal.getByLabel('Your website').fill('nope');
    run.asked();
    await modal.locator('button[type="submit"]').click();
    await says('Write the address of your website, like acme.com.', modal);
    quiet();
    await run.shot('radar-setup-refused');
    await modal.getByLabel('Your website').fill('https://www.HarborCafe.test/');
    const chips = modal.getByLabel('Other words to look for (optional)');
    await chips.fill('Harbour Cafe');
    await chips.press('Enter');
    await modal.getByRole('button', { name: 'Remove Harbour Cafe' }).waitFor();
    assert.match(await modal.innerText(), /Every week is at most 5 scans a month: 350 credits a month at most\./);
    await run.shot('radar-setup');
    await modal.locator('button[type="submit"]').click();
    await says('Saved.');
    asked('PUT /marketing/brand-radar/monitor');
    assert.deepEqual(state.saMonitor.terms, ['Harbor Cafe', 'Harbour Cafe']);
    assert.equal(state.saMonitor.url, 'https://www.HarborCafe.test/');

    // a radar whose first scan never ran: no figure is a zero
    state.saScans.splice(0);
    state.saMentions.splice(0);
    await run.open('g-seo', 'seo');
    await run.open('g-seo', 'marketing-brand-radar');
    const first = await look('radar-first');
    assert.equal(await place.locator('[data-state="first-scan-due"]').count(), 1);
    assert.equal((first.match(/After the first scan/g) || []).length, 4);
    assert.match(first, /The first scan has not run yet/);
    assert.match(first, /It runs .*, or press Scan now\./);
    assert.match(first, /No scan has run yet\./);
    assert.doesNotMatch(first, /\b0 found so far\b/);

    // a product with no radar: what it does, and the form opens with the website the server knows
    await shell.click('.rail .nav-product');
    await shell.getByText('Quay Books', { exact: true }).first().click();
    const gate = await look('radar-gate');
    assert.match(gate, /Your brand radar is not set up yet/);
    assert.match(gate, /quaybooks\.test/);
    assert.match(gate, /Finds lookalike websites/);
    await press('Set up your brand radar');
    assert.equal(await modal.getByLabel('Your website').inputValue(), 'https://quaybooks.test');
    assert.match(await modal.innerText(), /A scan costs 25 credits, and only when it finds something new\./);
    await run.shot('radar-gate-setup');
    await press('Cancel', modal);
    run.clean();
  } finally {
    await run.done();
  }
});
