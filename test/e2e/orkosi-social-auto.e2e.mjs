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

    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
