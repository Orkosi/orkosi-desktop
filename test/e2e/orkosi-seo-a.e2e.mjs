/**
 * orkosi-seo-a.e2e.mjs — the core of Organic SEO done by hand in the real app: the Overview read as a dashboard and its
 * authority scores read again, the Audit's checks and the catalogue of what is checked, a fix of the Plan ticked and
 * hidden, the Pages filtered and one opened, the History, the website's settings saved (only what changed is sent,
 * the plan's ceiling holds), and a website analysed for the first time: the start, the four steps, then the dashboard.
 *
 *   node --test test/e2e/orkosi-seo-a.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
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
  const field = (label, within = modal) => within.getByLabel(label).first();
  const says = (words, within = shell) => within.getByText(words).first().waitFor({ timeout: 20000 });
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
  const tab = async (words, name) => {
    await place.getByRole('tab', { name: words, exact: true }).first().click();
    await shell.waitForTimeout(80);
    await look(name);
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(all.includes(route), `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`);
  };
  const quiet = () => {
    const changed = run.asked().filter((r) => !r.startsWith('GET'));
    assert.deepEqual(changed, [], 'nothing is changed before the person agrees');
  };
  return { shell, place, modal, press, field, says, look, tab, asked, quiet, settled };
}

test('Organic SEO core: the dashboard, the audit, the plan, the pages, the settings and a first run', timeout, async () => {
  const run = await signedIn({ name: 'seo-a' });
  try {
    const { shell, place, modal, press, field, says, look, tab, asked, quiet } = hands(run);
    await run.open('g-seo', 'seo');
    await look('a-overview');

    // the dashboard: a verdict, one next step, the figures; nothing is a 0 nobody measured
    await says('Needs work');
    await says(/See what to fix first/);
    const words = await place.innerText();
    assert.ok(!/on 0 pages/.test(words), 'the sentence never names 0 pages');
    assert.ok(/Not connected/.test(words), 'clicks say Search Console is not connected, not 0');
    await press(/^Read the scores/);
    await says(/1 score was read/);
    asked('POST /marketing/seo/sites/7/authority/refresh');
    await look('a-authority-read');

    // the audit: the checks by section, a failing check's pages and fix, the catalogue of what is checked
    await tab('Audit', 'a-audit');
    await says('Titles and descriptions');
    await press(/Affects 3 pages/);
    await says(/70 to 160 characters/);
    await look('a-audit-check');
    await press('What is checked?');
    await says(/15 checks across 7 sections/, modal);
    await run.shot('a-audit-catalogue');
    await shell.keyboard.press('Escape');

    // the plan: a fix ticked is the reader's own checklist; hidden when asked
    await tab('Plan', 'a-plan');
    await says(/0 of 2 fixes done/);
    await place
      .getByLabel(/^Done: /)
      .first()
      .check();
    await says(/1 of 2 fixes done/);
    await look('a-plan-ticked');
    await place.getByText('Hide done', { exact: true }).click();
    await says(/1 done fix is hidden/);
    quiet();

    // the pages: filtered, one opened
    await tab('Pages', 'a-pages');
    await place.getByRole('tab', { name: /^With issues/ }).click();
    await place.getByRole('row').nth(1).click();
    await says(/Main heading/, modal);
    await run.shot('a-page');
    await shell.keyboard.press('Escape');
    await tab('History', 'a-history');
    await says(/78\/100/);

    // the settings: the plan's ceiling holds, only what changed is sent
    await press(/^Settings/);
    await says('Website settings', modal);
    await field('Pages an audit reads').fill('500');
    await says(/A whole number from 1 to 100/, modal);
    await field('Pages an audit reads').fill('60');
    await run.shot('a-settings');
    await modal.locator('button[type="submit"]').click();
    await says('Settings saved.');
    asked('PATCH /marketing/seo/sites/7');
    // (a field not touched keeps its value: the page still carries the website's name, and the ceiling was saved)
    await place.getByRole('heading', { name: 'Harbor Cafe' }).first().waitFor();
    await press(/^Settings/);
    assert.equal(await field('Pages an audit reads').inputValue(), '60');
    await shell.keyboard.press('Escape');

    // a website analysed for the first time: the start, the four steps, then the dashboard
    await shell.click('.rail .nav-product');
    await shell.getByText('Quay Books', { exact: true }).first().click();
    await run.open('g-seo', 'seo');
    await look('a-start');
    await press(/^Options/);
    await says('Find and follow keywords');
    await press(/Analyse the website/);
    await says(/[Ff]rom 75 credits/, modal);
    await run.shot('a-start-ask');
    quiet();
    await modal.locator('button[type="submit"]').click();
    await says(/Getting your data from quaybooks.test/);
    asked('POST /marketing/seo/onboard');
    await run.shot('a-getting-data');
    // (the stand-in moves the run on at each read: keywords, plan, done; the panel goes and the dashboard arrives)
    await says(/Audits/);
    await shell
      .getByText(/Getting your data from/)
      .first()
      .waitFor({ state: 'detached', timeout: 30000 });
    await look('a-first-run-done');
    run.clean();
  } finally {
    await run.done();
  }
});
