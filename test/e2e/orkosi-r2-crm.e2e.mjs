/**
 * orkosi-r2-crm.e2e.mjs — the CRM board and the Bookings agenda and statistics done by a person: the figures of the
 * month with the win rate said in words when nothing closed, the open value per stage, a deal moved with the arrow
 * of its card, a deal started in a stage, the Due tab with its groups; the agenda as a grid of the hours with the
 * appointments of the day placed by their minutes, a slot pressed to book at that time, the week of one person; the
 * statistics with the five figures, the bars per day, the two donuts and the rankings. Each press is checked twice:
 * what Orkosi was asked, and what the screen says after. The pictures are taken in the light look and in the dark.
 *
 *   SHOTS=/tmp/shots node --test --test-concurrency=1 test/e2e/orkosi-r2-crm.e2e.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('CRM board and Bookings agenda and statistics at the level of the website', { timeout: 180000 }, async () => {
  const run = await signedIn({ name: 'r2-crm' });
  const { shell } = run;
  shell.setDefaultTimeout(8000);
  const place = shell.locator('.ok-place');
  const press = (name, where = place) => where.getByRole('button', { name, exact: true }).first().click();
  const dialog = () => shell.getByRole('dialog').last();
  const settled = () => shell.waitForFunction(() => !document.querySelector('.ok-place [data-state="loading"]'), null, { timeout: 15000 });
  const asked = (...routes) => {
    const all = run.asked();
    for (const route of routes)
      assert.ok(
        all.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r))),
        `${route} was asked: ${JSON.stringify(all.slice(-12))}`,
      );
  };
  // a request fired by a press may land a tick after the screen settles: wait for it (8 s) before asserting
  const askedSoon = async (route) => {
    // run.asked() empties its list on every call: keep what each poll returns
    const seen = [];
    const hit = () => seen.some((r) => route.test(typeof r === 'string' ? r : JSON.stringify(r)));
    for (let i = 0; i < 80 && !hit(); i++) {
      seen.push(...run.asked());
      if (!hit()) await new Promise((ok) => setTimeout(ok, 100));
    }
    assert.ok(hit(), `${route} was asked: ${JSON.stringify(seen.slice(-12))}`);
  };
  const look = async (name) => {
    await run.shot(`${name}-light`);
    await shell.emulateMedia({ colorScheme: 'dark' });
    await run.shot(`${name}-dark`);
    await shell.emulateMedia({ colorScheme: 'light' });
  };
  try {
    // ── the CRM board: figures, the value per stage, a card moved on with its arrow ──────────────────────────────
    await run.open('g-comms', 'crm');
    asked(/GET .*\/crm$/, /GET .*\/crm\/board/);
    // nothing was closed this month in the stand-in: the win rate says so instead of 0
    await place.getByText('No deal closed yet').waitFor();
    await place.getByText('Win rate this month').waitFor();
    await place.getByRole('list', { name: 'Open value by stage' }).locator('[data-stage]').first().waitFor();
    const board = place.getByRole('list', { name: /Stages of/ });
    await board.locator('[data-deal="1"][data-stage="1"]').waitFor();
    await look('crm-board');
    await press('Move Breakfast for the Tide Hotel on to Talking');
    asked(/POST .*\/crm\/deals\/1\/stage/);
    await board.locator('[data-deal="1"][data-stage="2"]').waitFor();
    await shell.getByText('Breakfast for the Tide Hotel moved to Talking.').first().waitFor();
    // a deal started in a stage: the form opens on that stage
    await press('Add a deal in Offer sent');
    await dialog().waitFor();
    assert.equal(await dialog().getByLabel('Stage').inputValue(), '3');
    await dialog().getByRole('button', { name: 'Cancel' }).click();

    // ── Due: overdue, due today, and the words when the later ones are none ────────────────────────────────────
    await place.getByRole('tab', { name: /^Due/ }).click();
    await settled();
    // (the stand-in records the path without its query: the later ones are read by the same route)
    asked(/GET .*\/crm\/commitments\/due/, /GET .*\/crm\/commitments$/);
    await place.getByRole('region', { name: 'Overdue' }).getByText('Send the price list').waitFor();
    await place.getByRole('region', { name: 'Due today' }).getByText('Call about the dates').waitFor();
    // the stand-in answers the same two for the later ones: nothing comes later, so the group is not drawn
    assert.equal(await place.getByRole('region', { name: 'Later' }).count(), 0);
    await run.shot('crm-due');
    // a deal's page: the timeline says where each entry lives
    await place.getByRole('tab', { name: 'Board' }).click();
    await place.locator('[data-deal="1"] .cm-card').click();
    await place.getByRole('region', { name: 'Timeline' }).locator('.ok-badge[data-status="crm"]').first().waitFor();
    await look('crm-deal');

    // ── the agenda: a grid of the hours, the appointments of today at their minutes, a slot pressed ─────────────
    await run.open('g-comms', 'bookings');
    asked(/GET .*\/bookings\/hours/, /GET .*\/bookings\/appointments/, /GET .*\/bookings\/blocks/);
    const grid = place.getByRole('region', { name: 'Agenda' });
    await grid.waitFor();
    // a day: one column per person, the two appointments of today in Lena's column
    const lena = grid.getByRole('group', { name: 'Lena' });
    await lena.locator('[data-appointment="a1"]').waitFor();
    await lena.locator('[data-appointment="a2"]').waitFor();
    await grid.getByRole('group', { name: 'Rute' }).waitFor();
    // today's columns are marked (the line of the current time is drawn only while the clock is inside the hours shown)
    await grid.locator('.bk-col.is-today').first().waitFor();
    await look('agenda-day');
    // an empty slot of Rute's column at 16:00 opens a new appointment with that time chosen
    await grid.getByRole('group', { name: 'Rute' }).locator('[data-slot-minute="960"]').click({ force: true });
    await dialog().waitFor();
    await dialog().getByText('New appointment').first().waitFor();
    assert.equal(await dialog().getByLabel('With').inputValue(), 'p2');
    await run.shot('agenda-new-from-slot');
    await dialog().getByRole('button', { name: 'Cancel' }).click();
    // the week of one person: seven columns, tomorrow's appointment of Rute on its day
    // On Sunday tomorrow belongs to the next week. Select the appointment day before expanding it.
    await press('The day after');
    await settled();
    await grid.locator('[data-appointment="a3"]').waitFor();
    await place.getByLabel('Show').selectOption('week');
    await place.getByLabel('Person').selectOption('p2');
    await settled();
    assert.equal(await grid.locator('[data-column]').count(), 7);
    await grid.locator('[data-appointment="a3"]').waitFor();
    await look('agenda-week');

    // ── the team: the week of each person as seven cells ─────────────────────────────────────────────────────
    await place.getByRole('tab', { name: 'Team' }).click();
    await settled();
    await place
      .getByRole('img', { name: /6 days a week, the hours of the business/ })
      .first()
      .waitFor();
    await run.shot('team');

    // ── statistics: the five figures, the bars, the donuts, the rankings ───────────────────────────────────────
    await place.getByRole('tab', { name: 'Statistics' }).click();
    await settled();
    await askedSoon(/GET .*\/bookings\/stats/);
    await place.getByText('Revenue from appointments').waitFor();
    // no-shows: 1 of the 11 that were due (confirmed + completed + no_show) is 9%
    await place.getByText('9%').first().waitFor();
    // booked online: 3 of 12
    await place.getByText('25%').first().waitFor();
    await place
      .getByRole('img', { name: /Appointments by status/ })
      .locator('[data-slice="completed"]')
      .waitFor();
    await place
      .getByRole('img', { name: /Appointments by origin/ })
      .locator('[data-slice="online"]')
      .waitFor();
    await place.getByRole('list', { name: 'Top services' }).locator('[data-rank-row]').first().waitFor();
    await place.getByRole('figure', { name: /Appointments per day/ }).waitFor();
    await look('stats');
    await place.getByRole('region', { name: 'Per person' }).scrollIntoViewIfNeeded();
    await look('stats-charts');
    // 90 days first: on the 30th of a month "30 days" and "This month" are the same range, so no new request
    await place.getByRole('tab', { name: '90 days' }).click();
    await settled();
    await askedSoon(/GET .*\/bookings\/stats/);
    // this month: a period that starts on the first
    await place.getByRole('tab', { name: 'This month' }).click();
    await settled();
    await askedSoon(/GET .*\/bookings\/stats/);
    await place
      .getByText(/^1 [A-Z][a-z]{2} to /)
      .first()
      .waitFor();
    run.clean();
  } catch (err) {
    await run.shot('zz-failed');
    throw err;
  } finally {
    await run.done();
  }
});
