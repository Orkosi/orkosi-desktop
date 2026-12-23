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
  const press = (words, within = place) => within.getByRole('button', { name: words }).first().click();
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
    // (the toolbar gives the selection back a frame after each press: the next one is set after that frame)
    const select = async (from, to) => {
      await shell.waitForTimeout(80);
      await body.evaluate((el, [a, b]) => el.setSelectionRange(a, b), [from, to]);
    };
    await select(0, 11);
    await press('Heading');
    await select(35, 41);
    await press('Bold');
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
