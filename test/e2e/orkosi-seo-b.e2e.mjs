/**
 * orkosi-seo-b.e2e.mjs — the research tabs of Organic SEO done by hand in the real app: Keywords (the cells that say
 * what is known, the three ways of finding keywords with a pick, the paid presses that state their price and ask,
 * a position check running and ended, one keyword's detail).
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-seo-b.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };

/** The hands of a test: a button by its words, a field by its label, the window in front, and a look at the page. */
function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words }).first().click();
  const field = (label, within = modal) => within.getByLabel(label).first();
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 8000 });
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
    const more = await place.evaluate((el) => {
      const box = el.closest('main') ?? el.parentElement;
      const left = box.scrollHeight > box.clientHeight + 200;
      box.scrollTop = box.scrollHeight;
      return left;
    });
    if (more) await run.shot(`${name}-end`);
  };
  const tab = async (words, name) => {
    await place.getByRole('tab', { name: words, exact: true }).first().click();
    await shell.waitForTimeout(80);
    await look(name);
  };
  const agree = (words) => press(words, modal);
  const asked = (route) => {
    const all = run.asked();
    assert.ok(all.includes(route), `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`);
  };
  const quiet = () => {
    const changed = run.asked().filter((r) => !r.startsWith('GET'));
    assert.deepEqual(changed, [], 'nothing is changed before the person agrees');
  };
  return { shell, place, modal, press, field, says, look, tab, agree, asked, quiet, settled };
}

test('Organic SEO, Keywords: what is known of each, three ways to find more, paid presses that state their price', timeout, async () => {
  const run = await signedIn({ name: 'seo-b' });
  try {
    const { shell, place, modal, press, field, says, look, tab, agree, asked, quiet } = hands(run);
    const state = run.standIn.api.state;
    await run.open('g-seo', 'seo');
    await tab('Keywords', 'kw-table');

    // the cells say what is known: a position with its move, "not in the top 100", "not checked yet", a figure or none read
    const text = await place.innerText();
    assert.match(text, /9 credits for the 3 followed now/, 'the sentence under the title states the price for the count followed');
    assert.match(text, /Not in the top 100/);
    assert.match(text, /Not checked yet/);
    assert.match(text, /Not read yet/);
    assert.equal(await place.locator('.se-delta.is-up').count(), 1, 'brunch by the harbor moved up 3');
    await shell.waitForTimeout(100);
    run.asked();

    // "Update search data" states its price, asks with it, and "no" asks the server nothing
    await press(/^Update search data/);
    await modal.getByText('Update the search data?').waitFor();
    await modal.getByText('You have 900 credits.').waitFor();
    await run.shot('kw-ask-metrics');
    await agree('Cancel');
    quiet();
    await press(/^Update search data/);
    await modal.locator('button[type="submit"]').click();
    await says('Search data read for 3 keywords.');
    asked('POST /marketing/seo/sites/7/keywords/metrics');

    // research from a word: the button carries its price, the rows are picked, the ones followed already are not
    await press('Research');
    await field('A word to start from').fill('brunch');
    await run.shot('kw-research-ask');
    run.asked();
    await agree(/^Research/);
    await modal.getByText('brunch menu').waitFor();
    assert.equal(await modal.locator('[data-status="estimate"]').count(), 1, 'a figure the assistant guessed is marked');
    assert.equal(await modal.getByText('Followed already').count(), 1, 'brunch by the harbor is followed already');
    await run.shot('kw-research-pick');
    await agree(/^Follow 2 keywords/);
    await says('2 keywords followed.');
    const sent = run.asked();
    for (const route of ['POST /marketing/seo/sites/7/keywords/research', 'POST /marketing/seo/sites/7/keywords'])
      assert.ok(sent.includes(route), `${route} was not asked: ${sent.join(', ')}`);

    // ideas from a competitor's website
    await press('Find ideas');
    await modal.getByRole('tab', { name: 'From a website' }).click();
    await field('A website, for example a competitor').fill('https://www.pier-kitchen.test/menu');
    await agree(/^Find ideas/);
    await modal.getByText('pier-kitchen.test for two').waitFor();
    await modal.getByLabel('Pick pier-kitchen.test for two').check();
    await run.shot('kw-ideas-pick');
    await agree(/^Follow 1 keyword/);
    await says('1 keyword followed.');
    asked('POST /marketing/seo/sites/7/keywords/ideas');

    // from the website's own pages: nothing starts when the window opens; the recommended ones are picked in advance
    await press('Find from the website');
    await modal.locator('[data-state="idle"]').waitFor();
    quiet();
    await agree(/^Find keywords/);
    await modal.getByText('cafe with a view').waitFor();
    assert.ok(await modal.getByLabel('Pick cafe with a view').isChecked(), 'the recommended one is picked');
    assert.ok(!(await modal.getByLabel('Pick harbor coffee roastery').isChecked()));
    await run.shot('kw-discover-pick');
    await agree(/^Follow 1 keyword/);
    await says('1 keyword followed.');
    asked('POST /marketing/seo/sites/7/keywords/discover');
    await look('kw-table-after');

    // a position check under way, then ended: the words come from the server's run
    state.saRun = {
      id: 'r1',
      status: 'running',
      active: true,
      total: 7,
      done: 3,
      charged_cents: 300,
      since: new Date(Date.now() - 120000).toISOString(),
      finished_at: null,
      message: null,
      result: null,
    };
    await tab('Overview', 'kw-away');
    await tab('Keywords', 'kw-running');
    await place.locator('[data-state="running"]').waitFor();
    assert.match(await place.innerText(), /Checking positions: 3 of 7 keywords/);
    assert.ok(await place.getByRole('button', { name: 'Checking positions' }).isDisabled());
    state.saRun = {
      ...state.saRun,
      status: 'done',
      active: false,
      done: 7,
      charged_cents: 600,
      finished_at: new Date().toISOString(),
      result: { updated: 6, failed: 1, capped: false },
    };
    await place.locator('[data-state="done"]').waitFor({ timeout: 8000 });
    assert.match(await place.innerText(), /6 of 7 keywords checked, 1 could not be checked and was not charged, 6 credits used/);
    await run.shot('kw-done');

    // one keyword opened: its position over time, the searches of the last year, who is in the results
    await place.getByText('brunch by the harbor', { exact: true }).first().click();
    await place.getByText('Who is in the results').waitFor();
    await look('kw-detail');
    assert.match(await place.innerText(), /Up 12% over the last three months/);
    await place.getByText('Who is in the results').scrollIntoViewIfNeeded();
    await run.shot('kw-detail-panels');
    run.clean();
  } finally {
    await run.done();
  }
});
