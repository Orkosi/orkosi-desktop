/**
 * orkosi-social-cal.e2e.mjs — the Social calendar and the Posts list done by a person: the month with its dots and
 * the chosen day's posts, the week and the day hour by hour, a scheduled post moved through the Move dialog, the
 * tag filter, then the list with the networks' marks, the failed line, the filters and a row's menu (a post copied
 * and opened). Each press is checked twice: what Orkosi was asked, and what the screen says after. The pictures are
 * taken in the light look and in the dark one.
 *
 *   SHOTS=/tmp/shots node --test --test-concurrency=1 test/e2e/orkosi-social-cal.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

test('Social: the calendar in three views, a post moved, the posts list with its marks and menu', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'social-cal' });
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
  const dialog = () => shell.getByRole('dialog').last();
  const settled = () => shell.waitForFunction(() => !document.querySelector('.ok-place [data-state="loading"]'), null, { timeout: 15000 });
  /** Every one of `routes` was asked since the last look (one look: the list is emptied by reading it). */
  const asked = (...routes) => {
    const all = run.asked();
    for (const route of routes)
      assert.ok(
        all.some((r) => route.test(r)),
        `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
      );
  };
  const look = async (scheme, name) => {
    await shell.emulateMedia({ colorScheme: scheme });
    await run.shot(`${name}-${scheme}`);
    await shell.emulateMedia({ colorScheme: 'light' });
  };
  try {
    await run.open('g-comms', 'social');

    // ── the calendar: the month opens on today, with the count of its posts and a dot per post ──────────────────────
    await place.getByRole('tab', { name: 'Calendar' }).click();
    await settled();
    // (the stand-in records the path; the range is checked by what the month shows)
    asked(/GET .*\/social\/calendar$/, /GET .*\/social\/tags$/, /GET .*\/social\/post-tags$/);
    const calendar = place.getByRole('region', { name: 'Calendar' });
    await calendar.locator('[data-view="month"]').waitFor();
    const today = dayKey(new Date());
    await calendar.locator(`[data-day="${today}"].is-today`).waitFor();
    // the scheduled post of tomorrow has a dot in its cell; pressing the cell lists it under the grid
    const tomorrow = dayKey(new Date(Date.now() + 1500 * 60000));
    const cell = calendar.locator(`[data-day="${tomorrow}"]`);
    await cell.locator('.sc-dot').first().waitFor();
    await cell.click();
    const chip = calendar.locator('[data-post="1"][data-variant="row"]');
    await chip.waitFor();
    await chip.locator('.ok-mark[data-mark="instagram"]').waitFor();
    await chip.locator('.ok-badge[data-status="scheduled"]').waitFor();
    await chip.locator('[data-tags]').waitFor(); // the dot of its tag, from what GET /post-tags answered
    await look('light', 'calendar-month');
    await look('dark', 'calendar-month');

    // ── the week and the day: hour by hour, the empty nights folded ────────────────────────────────────────────────
    await place.getByRole('tab', { name: 'Week' }).click();
    await calendar.locator('[data-view="week"]').waitFor();
    // (which night hours fold depends on the hour the seeded posts fall in, and they are placed from now: the fold is
    // read from the page, and the hours it holds have no row until all hours are asked for)
    const fold = calendar.locator('[data-fold]').first();
    await fold.waitFor();
    const [foldFrom, foldTo] = (await fold.getAttribute('data-fold')).split('-').map(Number);
    assert.ok(foldTo - foldFrom >= 2, `a fold holds two empty hours or more, this one is ${foldFrom}-${foldTo}`);
    assert.ok(foldTo <= 7 || foldFrom >= 21, `only the night folds, this one is ${foldFrom}-${foldTo}`);
    assert.equal(await calendar.locator(`[data-hour="${foldFrom}"]`).count(), 0, 'a folded hour has no row');
    await calendar.locator('[data-hour="7"]').waitFor();
    await look('light', 'calendar-week');
    await look('dark', 'calendar-week');
    await press('Show all hours', calendar);
    await calendar.locator(`[data-hour="${foldFrom}"]`).first().waitFor();
    assert.equal(await calendar.locator('[data-fold]').count(), 0, 'no fold is left with all hours shown');
    await press('Show fewer hours', calendar);
    await place.getByRole('tab', { name: 'Day' }).click();
    await calendar.locator('[data-view="day"]').waitFor();
    await calendar
      .getByRole('button', { name: /^New post on .* at \d\d:\d\d$/ })
      .first()
      .waitFor();
    await look('light', 'calendar-day');

    // ── moving a post: the Move dialog sends { date } for a new day at the same time ───────────────────────────────
    await place.getByRole('tab', { name: 'Month' }).click();
    await calendar.locator(`[data-day="${tomorrow}"]`).click();
    await calendar
      .locator('[data-post="1"]')
      .getByRole('button', { name: /^Move the .* post/ })
      .click();
    const move = dialog();
    await move.getByRole('heading', { name: 'Move post' }).waitFor();
    const later = dayKey(new Date(Date.now() + 5 * 86400000));
    await move.getByLabel('New day').fill(later);
    await move.getByText('The post moves to this day at the same time.').waitFor();
    await run.shot('calendar-move');
    await move.getByRole('button', { name: 'Move post' }).click();
    asked(/POST .*\/social\/posts\/1\/reschedule$/);
    // (the stand-in keeps the time of day for a `{ date }` body, as the server does: the post is on the new day at its time)
    await calendar
      .locator('p.is-ok')
      .getByText(/^Post moved to /)
      .waitFor();
    await calendar.locator(`[data-day="${later}"].is-chosen`).waitFor();
    await calendar.locator('[data-post="1"]').waitFor();

    // ── the tag filter: only the posts that carry "Beans" ──────────────────────────────────────────────────────────
    await press('Tags: show posts by tag', calendar);
    await calendar.getByRole('checkbox', { name: 'Beans' }).check();
    await calendar.getByRole('button', { name: /^Tags: showing posts tagged Beans/ }).waitFor();
    await shell.keyboard.press('Escape');
    await calendar.locator('[data-post="1"]').waitFor();

    // ── the posts list: rows with marks, when, the state, the failed line and its reasons ─────────────────────────
    await place.getByRole('tab', { name: 'Posts' }).click();
    await settled();
    asked(/GET .*\/social\/posts$/);
    const list = place.getByRole('region', { name: 'Posts' });
    const rows = list.getByRole('list', { name: 'Posts' });
    await rows
      .locator('li[data-post="4"] .sc-row-failed')
      .getByText(/Instagram needs a picture or a video/)
      .waitFor();
    await rows.locator('li[data-post="5"] .ok-mark[data-mark="facebook"]').waitFor();
    await rows.locator('li[data-post="6"] .ok-badge').getByText('Waits for your approval').waitFor();
    await rows.locator('li[data-post="2"] .ok-badge[data-status="published"]').waitFor();
    assert.equal(await rows.locator('li').count(), 6, 'every post of the stand-in, in one list');
    await look('light', 'posts');
    await look('dark', 'posts');

    // the status filter is the server's own; the network filter is on what is shown
    await list.getByLabel('Status').selectOption('failed');
    await settled();
    asked(/GET .*\/social\/posts$/); // the server was asked again, with the status
    await rows.locator('li[data-post="4"]').waitFor();
    assert.equal(await rows.locator('li').count(), 1);
    await list.getByLabel('Status').selectOption('');
    await settled();
    await list.getByLabel('Network').selectOption('facebook');
    await rows.locator('li[data-post="1"]').waitFor({ state: 'detached' });
    await rows.locator('li[data-post="6"]').waitFor();
    await list.getByLabel('Network').selectOption('');

    // ── the row menu: a partly published post offers the rest; a copy is made and opened ──────────────────────────
    await rows.locator('li[data-post="5"]').getByRole('button', { name: 'What to do with this post' }).click();
    await shell.getByRole('menuitem', { name: 'Publish the rest now' }).waitFor();
    await run.shot('posts-menu');
    await shell.getByRole('menuitem', { name: 'Duplicate' }).click();
    asked(/POST .*\/social\/posts\/5\/duplicate/);
    await shell.getByText('Copied as a draft.').first().waitFor();
    // the copy opens as its own page; back to the list, it is there as a draft
    await place.getByRole('button', { name: 'Social' }).first().click();
    await place.getByRole('tab', { name: 'Posts' }).waitFor();
    await rows.locator('li[data-status="draft"]').first().waitFor();
    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
