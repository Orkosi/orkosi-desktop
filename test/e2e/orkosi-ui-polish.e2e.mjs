/**
 * orkosi-ui-polish.e2e.mjs — the polish shared by Paid Ads, Social and Tasks, seen in the real app: a wide table
 * says it scrolls (the shade at the edge that hides more, in a wide window and in the smallest one), the compose
 * counters keep every network's name whole, a post's head keeps one filled button with the seldom actions under
 * More, a campaign row's menu is the kit's menu with its greyed item and the reason, and a task's page keeps one
 * filled button too. One run per look: SCHEME=light or SCHEME=dark, SHOTS=<dir> keeps the pictures.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-ui-polish.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const NARROW = [960, 600];

test('Ads, Social and Tasks: scrolling tables say so, one filled button a head, one menu of actions', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'polish' });
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const press = (words, within = place) => within.getByRole('button', { name: words, exact: true }).first().click();
  const look = async (name) => {
    await settled();
    const text = await place.innerText();
    assert.ok(!/undefined|\[object|NaN|Invalid Date/.test(text), `${name}: a raw value leaked into the words`);
    const wide = await place.evaluate((el) => el.scrollWidth - el.clientWidth);
    assert.ok(wide <= 1, `${name}: the page is wider than the window by ${wide}`);
    await run.shot(name);
  };
  const resize = (to) =>
    run.app.evaluate(({ BrowserWindow }, size) => {
      const win = BrowserWindow.getAllWindows()[0];
      const was = win.getSize();
      if (size) win.setSize(size[0], size[1]);
      return was;
    }, to);
  /** The campaigns table: how far it can scroll and which edge it marks. */
  const tableEdge = () =>
    place
      .locator('.ok-table-edge')
      .first()
      .evaluate((edge) => {
        const wrap = edge.querySelector('.ok-table-wrap');
        const after = getComputedStyle(edge, '::after');
        const before = getComputedStyle(edge, '::before');
        return {
          edge: edge.dataset.edge,
          overflow: wrap.scrollWidth - wrap.clientWidth,
          left: wrap.scrollLeft,
          rightShade: Number(after.opacity),
          leftShade: Number(before.opacity),
        };
      });

  try {
    // ── Paid Ads: the campaigns list is wider than its box, and the right edge says there is more ──────────────
    await run.open('g-ads', 'ads');
    await place.locator('tr', { hasText: 'Spring brunch' }).waitFor();
    await look('polish-campaigns');
    const was = await resize(NARROW);
    await shell.waitForFunction(
      () => getComputedStyle(document.querySelector('.ok-place .ok-table-edge'), '::after').opacity === '1',
      null,
      { timeout: 5000 },
    );
    let t = await tableEdge();
    assert.ok(t.overflow > 40, `at ${NARROW.join('x')} the campaigns table has more than its box shows (${t.overflow}px)`);
    assert.equal(t.edge, 'right', 'the shade sits at the right edge, where the hidden columns are');
    assert.equal(t.rightShade, 1, 'the right shade is shown');
    assert.ok(t.leftShade < 0.05, `nothing is hidden at the left yet (${t.leftShade})`);
    await place.locator('.ok-table-edge').first().scrollIntoViewIfNeeded();
    await look('polish-campaigns-narrow');
    await place
      .locator('.ok-table-wrap')
      .first()
      .evaluate((wrap) => wrap.scrollTo({ left: wrap.scrollWidth }));
    // (the shade fades in over 150 ms: the wait is for the shade itself, not only for the mark on the box)
    await shell.waitForFunction(
      () => {
        const edge = document.querySelector('.ok-place .ok-table-edge');
        return edge?.dataset.edge === 'left' && getComputedStyle(edge, '::before').opacity === '1';
      },
      null,
      { timeout: 5000 },
    );
    t = await tableEdge();
    assert.equal(t.leftShade, 1, 'scrolled to the end, the shade moves to the left edge');
    assert.ok(t.rightShade < 0.05, `and leaves the right edge (${t.rightShade})`);
    await run.shot('polish-campaigns-narrow-end');
    await place
      .locator('.ok-table-wrap')
      .first()
      .evaluate((wrap) => wrap.scrollTo({ left: 0 }));
    await resize(was);
    await shell.waitForTimeout(400);

    // ── a campaign row's menu is the kit's menu: the greyed action carries its reason under the list ──────────
    await press('Actions for Christmas tables');
    const menu = place.getByRole('menu', { name: 'Actions for Christmas tables' });
    await menu.waitFor();
    assert.ok((await menu.getByRole('menuitem').count()) >= 4, 'a draft offers its actions');
    const greyed = menu.getByRole('menuitem', { disabled: true });
    if ((await greyed.count()) > 0) {
      const why = await greyed.first().getAttribute('title');
      assert.ok(why, 'a greyed action says why');
      await menu.locator('.muted', { hasText: why }).waitFor();
    }
    assert.equal(await menu.evaluate((el) => el.classList.contains('ok-more-list')), true, 'it is the one menu of the kit');
    const inside = await menu.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.right <= window.innerWidth && r.bottom <= window.innerHeight && r.left >= 0 && r.top >= 0;
    });
    assert.ok(inside, 'the list of the last row stays inside the window (it opens upward, or slides left)');
    await run.shot('polish-campaign-menu');
    await shell.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });

    // ── Social, Compose: the counter of every network keeps its name whole ────────────────────────────────────
    await run.open('g-comms', 'social');
    await place.getByRole('tab', { name: 'Compose' }).click();
    await settled();
    await place.getByRole('textbox', { name: 'Text', exact: true }).fill('Fresh beans at the harbor this weekend.');
    const counters = place.locator('.sc-counter');
    assert.ok((await counters.count()) >= 1, 'the connected network counts');
    const cut = await counters.evaluateAll((all) =>
      all
        .map((c) => c.querySelector('.sc-counter-head > span:first-child'))
        .filter((name) => name && name.scrollWidth > name.clientWidth)
        .map((name) => name.textContent),
    );
    assert.deepEqual(cut, [], 'no network name is cut short in its counter');
    await look('polish-compose');

    // ── Social, a scheduled post: one filled button in the head, the seldom actions under More ───────────────
    await place.getByRole('tab', { name: /^Posts/ }).click();
    await place
      .getByRole('list', { name: 'Posts' })
      .getByRole('button', { name: /New beans this week/ })
      .first()
      .click();
    await place.getByRole('heading', { name: /New beans this week/ }).waitFor();
    await settled();
    assert.equal(await place.locator('.ok-head .btn-primary').count(), 1, 'one filled button in the head of a post');
    for (const words of ['Publish now', 'Edit', 'Move', 'Cancel it', 'More'])
      await place.locator('.ok-head').getByRole('button', { name: words, exact: true }).waitFor();
    await press('More');
    const more = place.getByRole('menu', { name: 'More' });
    for (const words of ['Duplicate', 'Delete']) await more.getByRole('menuitem', { name: words }).waitFor();
    await run.shot('polish-post-more');
    await shell.keyboard.press('Escape');
    await more.waitFor({ state: 'detached' });
    await look('polish-post');

    // ── Tasks: the list, then one task; each head keeps one filled button ─────────────────────────────────────
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByText('Add opening hours to the home page').waitFor();
    assert.equal(await tasks.locator('.ok-head .btn-primary').count(), 1, 'one filled button over the list: a new task');
    await look('polish-tasks');
    await tasks.getByText('Add opening hours to the home page').click();
    await tasks.getByRole('heading', { level: 1, name: 'Add opening hours to the home page' }).waitFor();
    await settled();
    assert.equal(await tasks.locator('.ok-head .btn-primary').count(), 1, 'one filled button on a task: the next real action');
    await look('polish-task');
    run.clean();
  } finally {
    await run.done();
  }
});
