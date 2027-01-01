/**
 * orkosi-social-series.e2e.mjs — the Series tab of Social, done by a person in the real app against the stand-in:
 * the series of the product with its figures and its pieces, the forms a new one can take, a series set up from a
 * suggested subject with its cost read before anything is saved, saved off, a switch-on refused with everything
 * that is missing said at once, switched on once it has an account and a ceiling, the words of its next piece, and
 * the series removed.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-social-series.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Social: a series from its form to its first words', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'social-series' });
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const look = async (name) => {
    await settled();
    const text = await shell.locator('body').innerText();
    assert.ok(
      !/undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT/.test(text),
      `${name}: ${text.match(/.{0,60}(undefined|\[object|NaN|Invalid Date|\d{4}-\d\d-\d\dT).{0,40}/s)?.[0]}`,
    );
    assert.equal(await place.locator('.ok-failed').count(), 0, `${name}: something was refused`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: wider than the window by ${wide}`);
    await run.shot(name);
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.includes(route),
      `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ') || all.slice(-8).join(', ')}`,
    );
    return all;
  };
  try {
    await run.open('g-comms', 'social');
    await place.getByRole('tab', { name: 'Series' }).click();
    const board = place.locator('[data-series="board"]');

    // ── the series the product has: on, its next day, its figures; the ten forms under it ─────────────────────────
    const kept = board.locator('[data-series-card="31"]');
    await kept.getByText('Coffee, a fact a day').waitFor();
    assert.equal(await kept.getAttribute('data-status'), 'on');
    await kept.getByText(/^Next piece /).waitFor();
    await kept.locator('[data-fact="rhythm"]').getByText('Every day, on Mon, Wed and Fri').waitFor();
    await kept.locator('[data-fact="mode"]').getByText('Wait for approval').waitFor();
    assert.equal(await board.locator('[data-series="forms"] [data-form]').count(), 10);
    assert.equal(await place.getByRole('region', { name: 'Social autopilot' }).count(), 0, 'the autopilot strip is not over Series');
    await look('series-board');

    // ── its pieces: what became of each, and of its post ─────────────────────────────────────────────────────────
    await kept.locator('[data-series="pieces-toggle"]').click();
    await kept.locator('[data-piece="71"]').getByText('Waits for approval').waitFor();
    await kept.locator('[data-piece="70"]').getByText('No page that can be named supports it.').waitFor();
    await kept.locator('[data-piece="71"]').getByText('Source: museum.example').waitFor();
    await kept.locator('[data-piece="71"]').getByText('Figures: 1652 from museum.example (undated)').waitFor();
    // the subjects a run tried and gave up on are said under the piece that was not made
    await kept.locator('[data-piece="70"]').getByText('Also tried: Coffee rations of the navy; The galley stove.').waitFor();
    // a piece on two networks: its picture, and each post with what became of it
    const twice = kept.locator('[data-piece="72"]');
    await twice.getByRole('button', { name: 'Open the picture of this piece' }).locator('img').waitFor();
    assert.equal(await twice.locator('[data-series="piece-posts"] [data-post]').count(), 2);
    await twice.locator('[data-post="502"]').getByText('Posted').waitFor();
    await twice
      .locator('[data-post="502"]')
      .getByText(/^Instagram/)
      .waitFor();
    await twice.locator('[data-post="503"]').getByText('Scheduled').waitFor();
    await twice
      .locator('[data-post="503"]')
      .getByText(/^TikTok/)
      .waitFor();
    assert.equal(await kept.locator('[data-piece="71"] [data-series="piece-made"]').count(), 0, 'no picture where the post holds none');
    asked('GET /marketing/social/series/31/pieces');
    await look('series-pieces');
    await kept.locator('[data-series="pieces-toggle"]').click();

    // ── a new series of a form: a subject the model suggests, the cost read before anything is saved ─────────────
    run.asked();
    await board.locator('[data-form="trade_tip"]').click();
    await modal.getByRole('heading', { name: 'New series: Tip of the trade' }).waitFor();
    await modal.locator('[data-series="suggest"]').click();
    await modal.locator('[data-series="suggestions"]').getByText('Keeping beans fresh at home').waitFor();
    asked('POST /marketing/social/series/suggestions');
    await modal.getByRole('button', { name: /^Use this subject: How the morning queue/ }).click();
    assert.equal(
      await modal.getByRole('textbox', { name: /^Subject/ }).inputValue(),
      'How the morning queue at a small cafe is kept short',
    );
    // the length starts on what the plan renders, and the longer ones are said under the plan that renders them
    await modal.locator('[data-series="cost-lines"] [data-medium="video"]').getByText('10 seconds').waitFor();
    assert.equal(await modal.locator('[data-series="length-plan"]').innerText(), '30, 45 and 60 seconds: from the Enterprise plan.');
    await modal.locator('[data-series="length-plan"]').scrollIntoViewIfNeeded();
    await look('series-length');
    assert.match(await modal.locator('[data-cost="week"]').innerText(), /\d/);
    asked('POST /marketing/social/series/estimate');
    assert.deepEqual(
      run.asked().filter((r) => /^(POST|PATCH) \/marketing\/social\/series(\/\d+)?$/.test(r)),
      [],
      'nothing is saved while the cost is read',
    );
    await look('series-setup');
    // what a piece carries of the brand: the logo is off until asked for, a video ends on the brand until switched off
    const brand = modal.locator('[data-series="brand"]');
    const logo = brand.getByRole('switch', { name: /^Your logo on it/ });
    const endCard = brand.getByRole('switch', { name: /^A video ends on your brand/ });
    assert.deepEqual([await logo.isChecked(), await endCard.isChecked()], [false, true]);
    await modal.getByText('What is said, lettered as it is said, in the typeface and colours of your brand kit.').waitFor();
    await logo.check({ force: true });
    await endCard.uncheck({ force: true });
    // a narrated video can carry a music bed of the list, none until one is picked; the headline switch is for a picture
    const music = modal.getByRole('combobox', { name: 'Music under a narrated video' });
    assert.equal(await music.inputValue(), '');
    assert.deepEqual(await music.locator('option').allInnerTexts(), ['No music', 'Made for your brand, $0.08 a video', 'Calm piano']);
    assert.equal(await brand.getByRole('switch', { name: /^The headline on the picture/ }).count(), 0);
    await music.selectOption('calm-piano');
    await brand.scrollIntoViewIfNeeded();
    await look('series-brand');
    await modal.getByRole('button', { name: 'Save series, off' }).click();
    const made = board.locator('[data-series-card="32"]');
    await made.getByText('Tip of the trade').first().waitFor();
    assert.equal(await made.getAttribute('data-status'), 'off');
    asked('POST /marketing/social/series');
    await made.getByText('Choose at least one account for the series to post to.').waitFor();

    // ── switched on at its card: refused, and the setup opens with every missing thing ───────────────────────────
    await made.getByRole('switch').click({ force: true });
    await modal.locator('[data-series="refused"]').waitFor();
    assert.deepEqual(await modal.locator('[data-missing]').evaluateAll((items) => items.map((li) => li.getAttribute('data-missing'))), [
      'SERIES_ACCOUNTS',
      'SERIES_CEILING',
    ]);
    asked('PATCH /marketing/social/series/32');
    // the saved series came back with the two switches as they were set
    assert.deepEqual(
      [
        await modal.getByRole('switch', { name: /^Your logo on it/ }).isChecked(),
        await modal.getByRole('switch', { name: /^A video ends on your brand/ }).isChecked(),
      ],
      [true, false],
    );
    assert.equal(await modal.getByRole('combobox', { name: 'Music under a narrated video' }).inputValue(), 'calm-piano');
    await look('series-refused');
    await modal.locator('[data-account="22"]').getByRole('checkbox').check();
    await modal.locator('[data-series="ceiling-suggested"]').click();
    await modal.getByRole('button', { name: 'Save and switch on' }).click();
    await made
      .locator('[data-series="detail"]')
      .getByText(/^Next piece /)
      .waitFor();
    assert.equal(await made.getAttribute('data-status'), 'on');
    asked('PATCH /marketing/social/series/32');
    await look('series-on');

    // ── the words of its next piece: written on the press, nothing made or posted ────────────────────────────────
    await made.locator('[data-series="preview"]').click();
    await modal.getByText('Press "Write the words"').waitFor();
    assert.ok(!run.asked().some((r) => r.includes('next-piece')), 'nothing is written before the press');
    await modal.locator('[data-series="write"]').click();
    await modal.locator('[data-series="next-written"]').getByText('Take the order at the door, not at the till.').waitFor();
    await modal.locator('[data-caption="tiktok"]').getByText('The queue trick every small cafe can use.').waitFor();
    await modal.locator('[data-series="next-figures"]').getByText('the business’s own record, no source').waitFor();
    asked('POST /marketing/social/series/32/next-piece');
    await look('series-next-piece');
    await modal.getByRole('button', { name: 'Close' }).click();

    // ── removed, after a yes ─────────────────────────────────────────────────────────────────────────────────────
    await made.locator('[data-series="remove"]').click();
    await modal.getByRole('button', { name: 'Remove series' }).click();
    await made.waitFor({ state: 'detached' });
    asked('DELETE /marketing/social/series/32');
    await look('series-removed');

    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
