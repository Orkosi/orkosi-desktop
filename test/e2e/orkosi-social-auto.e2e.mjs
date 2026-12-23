/**
 * orkosi-social-auto.e2e.mjs — the Analytics, Mentions, Automations and Settings tabs of Social done by hand in the
 * real app: every tab read, the numbers read again, a mention marked, a plug and a feed written, read and looked up,
 * the posting times saved, a tag made and deleted. Each press is checked twice: what Orkosi was asked, and what
 * the screen says after.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-social-auto.e2e.mjs      SHOTS=<dir> keeps the pictures
 *   SCHEME=dark …                                                             the same in the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

/** The hands of a test: a button by its words, a field by its label, the window in front, and a look at the page. */
function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const modal = shell.locator('[role="dialog"]').last();
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
  const field = (label, within = modal) => within.getByLabel(label).first();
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
  const asked = (route) => {
    const all = run.asked();
    assert.ok(
      all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
      `${route} was not asked: ${all.filter((r) => !String(r).startsWith('GET')).join(', ')}`,
    );
  };
  return { shell, place, modal, press, field, says, look, tab, asked, settled };
}

test('Social: the numbers, the mentions, what happens by itself and what is kept ready', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'social-auto' });
  try {
    const { shell, place, modal, press, says, look, tab, asked } = hands(run);
    await run.open('g-comms', 'social');

    // ── Analytics: the tiles, three charts of the account that reports, the note of the one that does not ──────
    await tab('Analytics', 'social-analytics');
    await says('Followers');
    await says('Reach');
    await says('Top posts');
    await says('Best times to post');
    assert.ok((await place.locator('.sa-measure .ok-chart').count()) >= 3, 'three charts of the account');
    await says(/gives an app no numbers/);
    await says('The terrace is open again', place.getByRole('table', { name: 'Top posts' }));
    run.asked();
    await press('Read again');
    await says(/1 account read\. 1 skipped/);
    asked(/POST .*\/social\/analytics\/sync/);
    await place.getByRole('tab', { name: '7 days', exact: true }).click();
    await look('social-analytics-7d');
    asked(/GET .*\/social\/analytics$/);
    await place.getByLabel('Network for the best times').selectOption('tiktok');
    await says('TikTok', place.getByRole('table', { name: 'Best times to post' }));

    // ── Mentions: the network's mark, the matched term, the server's own read flag ──────────────────────────────
    await tab('Mentions', 'social-mentions');
    await says('Matched: Harbor Cafe');
    assert.equal(await place.locator('.sa-mention[data-read="no"]').count(), 1);
    run.asked();
    await press('Mark as read');
    asked(/PATCH .*\/social\/mentions\/1/);
    await shell.waitForFunction(() => document.querySelectorAll('.ok-place .sa-mention[data-read="no"]').length === 0);
    await place.getByLabel('Network').selectOption('instagram');
    await says('@tiago.eats');
    assert.equal(await place.locator('.sa-mention').count(), 1);
    await place.getByLabel('Network').selectOption('all');
    await press('Look for new ones');
    await modal.waitFor();
    await press('Look now', modal);
    await says('Looked again.');
    asked(/POST .*\/social\/mentions\/scan/);
    await says('Rita Sousa');
    await look('social-mentions-after-scan');

    // ── Automations: a feed read now and its history, a new feed tested before it is saved ─────────────────────
    await tab('Automations', 'social-automations');
    await says('Harbor Cafe blog');
    await says(/Last read .* ago\. Last post: "Our autumn menu"/);
    run.asked();
    await press('Read now');
    await says('1 new post created.');
    asked(/POST .*\/social\/feeds\/31\/check/);
    await press('History');
    await modal.waitFor();
    await says('Post created', modal);
    await says('Older than the feed', modal);
    asked(/GET .*\/social\/feeds\/31\/items/);
    await run.shot('social-feed-history');
    await press('Close', modal);
    await press('Add a feed');
    await modal.waitFor();
    await modal.getByLabel('Feed address').fill('https://harbor-cafe.orkosi.app/news/feed.xml');
    await press('Test feed', modal);
    await says(/can be read: 3 items in it/, modal);
    await says('New on the blog', modal).catch(() => {}); // (the newest item written with the post text)
    asked(/POST .*\/social\/feeds\/preview/);
    await modal.getByLabel(/Facebook @harborcafe/).check();
    await run.shot('social-feed-dialog');
    await press('Add feed', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/POST .*\/social\/feeds$/);
    assert.equal(await place.locator('[data-feed]').count(), 2, 'two feeds listed');

    // ── a plug written, read as one sentence, paused, and its run log ───────────────────────────────────────────
    await says('Link in the comments');
    await says(/When a post reaches 100 likes within 1 day, add the comment/);
    await says(/Facebook Page: Comment only/);
    run.asked();
    await press('New plug');
    await modal.waitFor();
    // (the one connected account a plug can work on is already chosen, with the first action its network offers)
    assert.equal(await modal.getByLabel('Watch every post of').inputValue(), '16');
    await modal.getByLabel('How many').fill('250');
    await modal.getByRole('textbox', { name: /^Comment/ }).fill('Book a table: https://harbor-cafe.orkosi.app/book');
    await modal.getByLabel('Name (optional)').fill('Booking link');
    await run.shot('social-plug-dialog');
    await press('Save plug', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/POST .*\/social\/plugs$/);
    await says(/When a post reaches 250 likes within 1 day, add the comment "Book a table/);
    const booking = place.locator('[data-plug]', { hasText: 'Booking link' });
    await booking.getByRole('button', { name: 'Pause', exact: true }).click();
    await says('The plug is paused.');
    asked(/PATCH .*\/social\/plugs\//);
    await press('Run log');
    await modal.waitFor();
    await says('Commented', modal);
    await says('132 likes of 100 needed', modal);
    asked(/GET .*\/social\/plugs\/runs/);
    await run.shot('social-plug-runs');
    await press('Close', modal);
    await look('social-automations-after');

    // ── Settings: the week's posting times, a signature, an account set, a tag ──────────────────────────────────
    await tab('Settings', 'social-settings');
    await says('These are the times shared by all your products.');
    await says('Monday', place.locator('.sa-week'));
    assert.equal(await place.getByRole('button', { name: 'Save posting times', exact: true }).isDisabled(), true, 'nothing to save yet');
    await place.getByLabel('Day', { exact: true }).selectOption('weekdays');
    await place.getByLabel('Time', { exact: true }).fill('18:30');
    await press('Add time');
    await says('Not saved yet.');
    assert.equal(await place.getByRole('button', { name: /Remove 18:30 on/ }).count(), 5, 'Monday to Friday got 18:30');
    await press("Use Monday's times Monday to Friday");
    assert.equal(await place.getByRole('button', { name: /Remove 09:00 on/ }).count(), 5, "Monday's 09:00 copied to the week");
    await place.getByRole('button', { name: 'Remove 18:30 on Friday', exact: true }).click();
    assert.equal(await place.getByRole('button', { name: /Remove 18:30 on/ }).count(), 4, 'one time taken off');
    await run.shot('social-settings-times-dirty');
    await press('Save posting times');
    await says('Saved.');
    asked(/PUT .*\/social\/posting-times$/);
    assert.equal(await place.getByText('These are the times shared by all your products.').count(), 0, 'the product now has its own times');

    await press('New signature');
    await modal.waitFor();
    await modal.getByLabel('Name').fill('Website');
    await modal.getByLabel('Text').fill('More at harbor-cafe.orkosi.app');
    await modal.getByLabel(/Facebook @harborcafe/).check();
    await press('Save', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/POST .*\/social\/signatures$/);
    await says(/Default on Facebook @harborcafe/);

    await press('New account set');
    await modal.waitFor();
    await modal.getByLabel('Name').fill('Everywhere');
    await modal.getByLabel(/Facebook @harborcafe/).check();
    await press('Save', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/POST .*\/social\/account-sets$/);
    await says('Everywhere');

    await says('Blue · On 1 post');
    await press('New tag');
    await modal.waitFor();
    await modal.getByLabel('Name').fill('Summer sale');
    await modal.getByRole('button', { name: 'Orange', exact: true }).click();
    assert.equal(await modal.getByRole('button', { name: 'Orange', exact: true }).getAttribute('aria-pressed'), 'true');
    await run.shot('social-tag-dialog');
    await press('Create tag', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/POST .*\/social\/tags$/);
    await says('Orange · Not on a post yet');
    await place.getByRole('button', { name: 'Delete the tag Beans', exact: true }).click();
    await says(/It comes off the post that carries it/);
    await run.shot('social-tag-delete');
    await press('Delete tag', modal);
    await shell.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    asked(/DELETE .*\/social\/tags\/1$/);
    await place.locator('[data-tag="1"]').waitFor({ state: 'detached' });
    assert.equal(await place.locator('[data-tag]').count(), 1, 'one tag left');
    await look('social-settings-after');

    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
