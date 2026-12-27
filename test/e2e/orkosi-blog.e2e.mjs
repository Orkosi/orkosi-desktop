/**
 * orkosi-blog.e2e.mjs — the Blog done by hand in the real app: the list with its runs and where articles appear,
 * an article written with the toolbar and scored as it is typed, where a published one went, a draft asked of
 * Orkosi and followed to the end, the calendar, the autopilot, the places articles go and how they are written.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-blog.e2e.mjs      SHOTS=<dir> keeps the pictures, SCHEME=dark the dark look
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
  // (exact: "Link" must not reach the page's own "Copy link to this page" button)
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
  const field = (label, within = place) => within.getByLabel(label).first();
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
    const more = await place.evaluate((el) => {
      const all = [el, ...el.querySelectorAll('*')].find(
        (e) => e.scrollHeight > e.clientHeight + 200 && /auto|scroll/.test(getComputedStyle(e).overflowY),
      );
      const box = all || (el.closest('main') ?? el.parentElement);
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

test('Blog: the article editor scores, formats and says where the article is', timeout, async () => {
  const run = await signedIn({ name: 'blog-editor' });
  try {
    const { shell, place, modal, press, says, look, agree, asked, quiet } = hands(run);
    await run.open('g-seo', 'blog');
    await look('blog-list');

    // a published article: its score, its address, where it went, and a failed delivery tried again
    await place.getByRole('button', { name: 'Five tables with a view', exact: true }).first().click();
    await look('blog-article-published');
    const ring = place.locator('[role="meter"][aria-label="Article score"]');
    await ring.waitFor();
    assert.ok(Number(await ring.getAttribute('aria-valuenow')) > 0, 'the score is counted from the article');
    await says('harbor-cafe.orkosi.app › blog › five-tables-with-a-view');
    await place.getByText("Your site's blog").waitFor();
    await place.getByText('Webflow').first().waitFor();
    run.asked();
    await press('Try again: WordPress');
    await says('It is being sent again.');
    asked('POST /marketing/blog/deliveries/1/retry');
    assert.equal(await place.locator('[data-status="saved"]').count(), 1, 'the chip says the article is saved');

    // a new article: the toolbar writes Markdown around the words, the score follows, the save is honest
    await press('Articles');
    await press('Write an article');
    await look('blog-article-new');
    assert.equal(await place.locator('[data-status="new"]').count(), 1);
    await place.getByLabel('Title', { exact: true }).fill('A table for two by the harbor window');
    const body = place.locator('textarea.is-body');
    await body.fill('Where to sit\n\nThe tables by the window look at the boats.');
    // No delay between edits. Each action must hand back the right selection
    // before another button can act on the next one.
    const select = (from, to) => body.evaluate((el, [a, b]) => el.setSelectionRange(a, b), [from, to]);
    const selected = () => body.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
    await select(0, 11);
    await press('Heading');
    assert.equal(await selected(), '## Where to sit');
    await select(35, 41);
    await press('Bold');
    assert.equal(await selected(), 'window');
    assert.equal(await body.inputValue(), '## Where to sit\n\nThe tables by the **window** look at the boats.');
    assert.equal(await place.locator('[data-status="unsaved"]').count(), 1, 'the chip says there is unsaved work');
    await press('Link');
    await modal.getByLabel('Address').fill('https://harborcafe.test/menu');
    await agree('Add it');
    assert.match(await body.inputValue(), /\*\*\[window\]\(https:\/\/harborcafe\.test\/menu\)\*\*/, 'the link wraps the selected word');
    await place.getByLabel('Keyword to be found for').fill('harbor window');
    await place.getByLabel('Title in the results').fill('A'.repeat(65));
    await says('65 of 70');
    await place.getByLabel('Last part of the link').fill('table for two');
    await says('harbor-cafe.orkosi.app › blog › table-for-two');
    await run.shot('blog-article-typed');
    await place.getByRole('tab', { name: 'Read it' }).click();
    assert.equal(await place.locator('.ok-prose .chat-h2').count(), 1, 'the heading reads as one');
    assert.equal(await place.locator('.ok-prose strong').count(), 1, 'the bold word reads as one');
    await look('blog-article-read');
    run.asked();
    await press('Save the draft');
    await says('Kept as a draft.');
    asked('POST /marketing/blog');
    await place.locator('[data-status="saved"]').waitFor();
    await place.getByText('Where it is published').waitFor();
    await place.getByText('Not published').waitFor();

    // publishing asks first; "no" asks the server nothing
    await press('Publish');
    await modal.getByText(/Everyone can read it/).waitFor();
    quiet();
    await agree('Cancel');
    await press('Publish');
    await agree('Publish it');
    await place.getByRole('button', { name: 'Unpublish' }).waitFor();
    await look('blog-article-after-publish');
    run.clean();
    await shell.waitForTimeout(50);
  } finally {
    await run.done();
  }
});

test('Blog: an article drafted by Orkosi is a run with stages, priced before it starts', timeout, async () => {
  const run = await signedIn({ name: 'blog-generate' });
  try {
    const { shell, place, modal, press, look, asked, quiet } = hands(run);
    await run.open('g-seo', 'blog');
    await look('blog-list');
    await press('Draft it for me');
    await modal.getByRole('tab', { name: 'Your own words' }).click();
    await modal.getByLabel('What is the article about?').fill('A table for two by the harbor window');
    await modal.getByText(/Written as "How they are written" says: medium length/).waitFor();
    await modal.getByText(/Costs 20 credits for the article, 25 credits for its cover/).waitFor();
    const button = modal.getByRole('button', { name: /Write the article/ });
    await button.waitFor();
    assert.equal(await button.getAttribute('data-price-state'), 'priced', 'the price is on the button');
    await shell.waitForTimeout(80);
    await run.shot('blog-generate-form');

    // the press asks first, with the price and the balance; "no" asks the server nothing
    run.asked();
    await button.click();
    const ask = shell.getByRole('dialog').last();
    await ask.getByText('Write this article?').waitFor();
    await ask.getByText('About 127 credits').waitFor();
    await ask.getByText(/You have 48,200 credits/).waitFor();
    await run.shot('blog-generate-ask');
    quiet();
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await button.click();
    await shell.getByRole('dialog').last().getByRole('button', { name: 'Write it' }).click();

    // the run: queued, then each phase as the server says it, then the article
    const stage = shell.locator('.bl-stage[data-run]');
    await stage.waitFor();
    asked('POST /marketing/blog/generate');
    await shell.getByText('Writing your article').waitFor();
    await run.shot('blog-generate-run');
    await shell.getByText('The article is written').waitFor({ timeout: 30000 });
    assert.equal(await stage.getAttribute('data-run'), 'done');
    await run.shot('blog-generate-done');
    await shell.getByRole('button', { name: 'Read the article' }).click();
    await place.getByRole('heading', { name: 'A table for two by the harbor window' }).waitFor();
    await look('blog-generate-article');
    await press('Articles');
    await place.getByText('A table for two by the harbor window').first().waitFor();
    await look('blog-list-after-run');
  } finally {
    await run.done();
  }
});

test('Blog: the calendar, the autopilot and where articles go', timeout, async () => {
  const run = await signedIn({ name: 'blog-plan' });
  try {
    const { shell, place, modal, press, look, tab, agree, asked, quiet } = hands(run);
    await run.open('g-seo', 'blog');
    await look('blog-list');

    // the calendar: the legend counts what the month holds, a draft without a date is given one
    await tab('Calendar', 'blog-calendar');
    await place.getByText('1 published').waitFor();
    await place.getByText('1 planned by autopilot').waitFor();
    await place.getByText('Drafts without a date').waitFor();
    run.asked();
    await press('Schedule: What we bake on Sundays');
    await modal.getByRole('button', { name: 'Schedule it' }).waitFor();
    quiet();
    await agree('Schedule it');
    await shell.getByText('Scheduled.').first().waitFor();
    asked('POST /marketing/blog/82/schedule');
    await place.getByText('2 scheduled').waitFor();
    await look('blog-calendar-scheduled');

    // the autopilot: the price and the most a month can come to stand above the button; turning it on asks first
    await tab('Autopilot', 'blog-autopilot');
    await place.getByText('Autopilot is off').first().waitFor();
    await place.getByText(/Autopilot is off: nothing is written and nothing is charged/).waitFor();
    await place.getByText('Write and schedule articles for me').click();
    assert.equal(await place.getByLabel('Write and schedule articles for me').isChecked(), true);
    await place.getByText(/Up to \d+ articles a month, about [\d,]+ credits\./).waitFor();
    await place.getByLabel('My own monthly limit').fill('1.5');
    await place.getByText('Enter a whole number, or leave it empty.').waitFor();
    await place.getByLabel('My own monthly limit').fill('2');
    await place.getByText('Up to 2 articles a month, about 104 credits.').waitFor();
    await run.shot('blog-autopilot-form');
    run.asked();
    await press('Turn on autopilot');
    await modal.getByText('Turn autopilot on?').waitFor();
    quiet();
    await agree('Turn it on');
    await shell.getByText('Autopilot is on.').first().waitFor();
    asked('PUT /marketing/blog/autopilot');
    await place.getByText('Autopilot is on').first().waitFor();
    await look('blog-autopilot-on');

    // where they go: the test's answer stays on the row, a delivery that failed is tried again
    await tab('Where they go', 'blog-where');
    await place.getByText("This product's own blog").waitFor();
    await place.getByText('Content systems').waitFor();
    await press(/WordPress/);
    await modal.getByLabel('Address of the blog').fill('https://blog.harborcafe.test');
    await modal.getByLabel('User name').fill('ana');
    await modal.getByLabel('Application password').fill('right');
    await modal.locator('button[type="submit"]').click();
    await shell.getByText('WordPress is connected.').first().waitFor();
    await place.getByText('Connected').first().waitFor();
    await press('Test');
    await place.getByText('WordPress answers.').waitFor();
    await place.getByText('Trying again').or(place.getByText('Failed')).first().waitFor();
    await press('Try again');
    await shell.getByText('It is being sent again.').first().waitFor();
    asked('POST /marketing/blog/deliveries/1/retry');
    await look('blog-where-connected');
  } finally {
    await run.done();
  }
});

test('Blog: how they are written keeps to the limits and names the accounts that share', timeout, async () => {
  const run = await signedIn({ name: 'blog-settings' });
  const { place, shell, press, field, tab, asked, look } = hands(run);
  try {
    await run.open('g-seo', 'blog');
    await tab('How they are written', 'blog-settings');
    await place.getByText('33 of 4,000').waitFor();
    await field('Name of the blog').fill('Harbor notes');
    await place.getByText('12 of 120').waitFor();
    await place.getByText('Changes not saved yet.').waitFor();

    // sharing: the accounts are listed, one that must be reconnected cannot be ticked, none ticked is refused here
    await place.getByText('Draft social posts').click();
    await place.getByText('Facebook', { exact: true }).waitFor();
    assert.equal(await place.getByText('@harborcafe', { exact: true }).count(), 2, 'both accounts are named by their handle');
    await place.getByText('X, reconnect it in Social first').waitFor();
    const expired = place.locator('.bl-account.is-off input');
    assert.equal(await expired.isDisabled(), true);
    await press('Save');
    await place.getByText('Tick at least one account, or switch this off.').waitFor();
    assert.ok(!run.asked().includes('PUT /marketing/blog/settings'), 'nothing is sent while the form has a problem');
    await run.shot('blog-settings-problem');
    await place.locator('.bl-account:not(.is-off) input').first().check();
    await place.getByText('Tick at least one account, or switch this off.').waitFor({ state: 'hidden' });
    await press('Save');
    await shell.getByText('Saved.').first().waitFor();
    asked('PUT /marketing/blog/settings');
    await place.getByText(/^Saved /).waitFor();
    await look('blog-settings-saved');
  } finally {
    await run.done();
  }
});
