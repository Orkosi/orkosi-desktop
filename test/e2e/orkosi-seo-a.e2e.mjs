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
  // a tab that holds more than one part: the tab, then the view in the row under it
  const at = async (group, words, name) => {
    await place.getByRole('tab', { name: group, exact: true }).first().click();
    await place.locator('.se-views').getByRole('tab', { name: words, exact: true }).click();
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
  return { shell, place, modal, press, field, says, look, tab, at, asked, quiet, settled };
}

test('Organic SEO core: the dashboard, the audit, the plan, the pages, the settings and a first run', timeout, async () => {
  const run = await signedIn({ name: 'seo-a' });
  try {
    const { shell, place, modal, press, field, says, look, tab, at, asked, quiet } = hands(run);
    await run.open('g-seo', 'seo');
    await look('a-overview');

    // seven tabs hold the thirteen parts, on one line at this width and at the smallest the window goes
    const row = place.locator('.se-tabs > .ok-tabs');
    assert.equal(await row.getByRole('tab').count(), 7, 'seven tabs');
    assert.deepEqual(
      await place.locator('.se-views [role="tab"]').allInnerTexts(),
      ['Overview', 'History'],
      'Overview holds the overview and the history as its views',
    );
    const oneLine = () =>
      row.evaluate((el) => {
        const tops = new Set([...el.querySelectorAll('[role="tab"]')].map((b) => b.offsetTop));
        return tops.size === 1 && el.scrollWidth <= el.clientWidth;
      });
    assert.ok(await oneLine(), 'the tab row is one line');
    const size = await run.app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const was = win.getSize();
      win.setSize(960, 600);
      return was;
    });
    await shell.waitForTimeout(300);
    assert.ok(await oneLine(), 'the tab row is one line at the smallest window');
    await run.shot('a-tabs-narrow');
    await run.app.evaluate(({ BrowserWindow }, was) => BrowserWindow.getAllWindows()[0].setSize(was[0], was[1]), size);
    await shell.waitForTimeout(300);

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

    // an old tab id still leads to its part: the figure asks for the console (show('console')), now a view of Keywords
    await press('Connect Search Console');
    await place.locator('.se-tabs[data-tab="keywords"][data-view="console"]').waitFor();
    assert.equal(await row.locator('[aria-selected="true"]').innerText(), 'Keywords');
    assert.equal(await place.locator('.se-views [aria-selected="true"]').innerText(), 'Search Console');
    assert.equal(await place.locator('[data-state="disconnected"]').count(), 1, 'the Search Console card is shown');
    await look('a-console-by-old-id');
    // the view is a place of its own: the back arrow returns to the overview
    await shell.click('.rail-icons [aria-label="Back"]');
    await place.locator('.se-tabs[data-tab="overview"][data-view="overview"]').waitFor();
    await says('Needs work');

    // the audit: the checks by section, a failing check's pages and fix, the catalogue of what is checked
    await tab('Site health', 'a-audit');
    await place.locator('.se-tabs[data-view="audit"]').waitFor();
    assert.equal(await place.locator('.se-views [aria-selected="true"]').innerText(), 'Audit', 'Site health opens on the audit');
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
    assert.equal(await place.locator('.se-views').count(), 0, 'a tab with one part has no second row');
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
    await at('Overview', 'History', 'a-history');
    await place.locator('.se-tabs[data-tab="overview"][data-view="history"]').waitFor();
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
    // (a field not touched keeps its value: the page still carries the website's address, and the ceiling was saved)
    await place
      .getByRole('button', { name: /harborcafe\.test/ })
      .first()
      .waitFor();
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
