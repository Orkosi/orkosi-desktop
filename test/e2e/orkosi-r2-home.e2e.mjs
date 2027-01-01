/**
 * orkosi-r2-home.e2e.mjs — the dashboards of Home in the real app against the stand-in: on Widgets the ring of the
 * five task states with its legend (each row a door to that state of the Tasks page), the key numbers and the app's
 * health as door tiles with the server's health word, the one chart of visitors and sales this month; on the Overview
 * the figure tiles as doors and the journey strip with its one next stop.
 *
 *   node --test test/e2e/orkosi-r2-home.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

test('Home dashboards: the ring of tasks, the door tiles, the month chart, the journey strip', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-home' });
  const { shell } = run;
  shell.setDefaultTimeout(15000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, {
      timeout: 15000,
    });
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
  try {
    // ── Widgets: the ring, its legend, the tiles, the chart ───────────────────────────────────────────────────────
    run.standIn.api.state.anEarning = true; // a product with income: the sales have bars beside the visitors
    // an account opened from Orkosi, near the rail's lifetime limit
    Object.assign(run.standIn.api.state.integStripe, { mode: 'express', connected: true, can_pay: true, state: 'enabled' });
    Object.assign(run.standIn.api.state.integStripe.rail, { revenue_cents: 91250, held_cents: 500, limited: true });
    // (the widgets are the last section of the Overview: Home has no Widgets row, the section holds every card)
    assert.equal(await shell.locator('.rail .nav-sub[data-nav-id="home-widgets"]').count(), 0, 'no Widgets row under Home');
    const widgets = (await run.open('g-home', 'dashboard')).getByTestId('hm-widgets');
    await widgets.getByRole('heading', { name: 'Your widgets' }).waitFor();
    const ring = widgets.locator('[data-widget="tasks"]');
    await ring.locator('.r2-ring').waitFor();
    const total = Number(await ring.locator('.r2-ring-row').getAttribute('data-total'));
    const counts = await ring.locator('.r2-legend li').evaluateAll((rows) => rows.map((r) => Number(r.dataset.count)));
    assert.equal(counts.length, 5, 'five states');
    assert.equal(
      counts.reduce((s, n) => s + n, 0),
      total,
      'the states sum to the total',
    );
    await ring.getByText('Needs you').waitFor();
    await ring.getByText(`${total} tasks`).waitFor();
    // the health word is the server's status in words, never the raw word
    await widgets.getByTestId('r2-health-status').getByText('Live', { exact: true }).waitFor();
    await widgets.locator('[data-widget="overview-stats"]').getByText('Monthly spend').waitFor();
    await widgets
      .locator('[data-widget="overview-stats"]')
      .getByText(/running · .* done · .* need/)
      .waitFor();
    await widgets.locator('[data-widget="health"]').getByText('Last 30 days').waitFor();
    await widgets
      .locator('[data-widget="health"]')
      .getByText(/Production · version/)
      .waitFor();
    // the chart: visitors and sales of this month, the two facts in its line, both axes
    const chart = widgets.locator('[data-widget="visitors-sales"]');
    await chart.getByText(/visitors in 7 days · .* in sales this month/).waitFor();
    // (a line from the second day of the month on; the one figure of its first day is a point)
    await chart.locator('.r2-dual polyline, .r2-dual circle.ok-chart-dot').waitFor();
    assert.ok((await chart.locator('.r2-dual rect.ok-chart-bar').count()) > 0, 'the sales are bars');
    assert.ok(
      run.asked().some((r) => /^GET \/customer-apps\/[^/]+\/insights\/revenue$/.test(r)),
      'the income was asked',
    );
    // Traffic & growth: the seven days of visits, the thirty days of sign-ups and users (never a 0 nobody measured)
    const growth = widgets.locator('[data-widget="traffic-growth"]');
    await growth.getByTestId('r2-traffic').getByText('412').waitFor();
    await growth.getByText('1,190').waitFor();
    await growth.getByText('/menu').waitFor();
    await growth.getByTestId('r2-growth').getByText('Sign-ups · last 30 days').waitFor();
    await growth.getByTestId('r2-growth').getByText('38').waitFor();
    // (38 is a figure only GET …/insights/users carries: the sign-ups are the product's own users)
    // Revenue: the recurring figure first, the steps with their bar, the rail against its limit
    const money = widgets.locator('[data-widget="money"]');
    await money.getByTestId('r2-revenue').getByText('€288.00').waitFor();
    await money.getByText('Monthly recurring revenue').waitFor();
    const steps = money.getByTestId('r2-money-steps');
    await steps.waitFor();
    assert.equal(await steps.getAttribute('data-done'), await steps.getAttribute('data-total'), 'every step to the first money is done');
    await steps.getByText('Everything is in place: your product is earning').waitFor();
    const rail = money.getByTestId('r2-rail');
    await rail.getByText('$912.50 of $1,000.00').waitFor();
    await rail.getByText('$5.00 held by open checkouts.').waitFor();
    await rail.getByText('$82.50 left before the limit. Connect your own Stripe keys and there is none.').waitFor();
    await look('widgets-dashboard');
    await growth.scrollIntoViewIfNeeded();
    await run.shot('widgets-traffic');
    await money.scrollIntoViewIfNeeded();
    await run.shot('widgets-revenue');
    await ring.scrollIntoViewIfNeeded();
    await run.shot('widgets-ring');
    await widgets.locator('[data-widget="health"]').scrollIntoViewIfNeeded();
    await run.shot('widgets-health');
    // a legend row is a door to that state of the Tasks page
    await ring.locator('[data-bucket="attention"] button').click();
    const tasks = shell.locator('[data-screen="tasks"]');
    await tasks.getByRole('tab', { name: /Needs you/, selected: true }).waitFor();
    await tasks.getByText('Correct the price of the flat white').waitFor();

    // ── Overview: the figures are doors; the journey strip with its one next stop ─────────────────────────────────
    const home = await run.open('g-home', 'dashboard');
    await home.getByTestId('r2-health').getByText('90%').waitFor();
    // the header: the app's status word, the live site and the test site (no address yet: a door that says why)
    await home.locator('.ok-badge[data-status="active"]').getByText('Active').waitFor();
    await home.getByRole('button', { name: /See the site/ }).waitFor();
    assert.equal(await home.getByTestId('r2-test-site').isDisabled(), true, 'the development copy has no address');
    assert.equal(await home.getByTestId('r2-home-notices').count(), 0, 'nothing is said while nothing is wrong');
    const strip = home.getByTestId('r2-setup-strip');
    await strip.waitFor();
    assert.equal(await strip.getAttribute('data-percent'), '43', 'the one count of the setup');
    await home.getByText('3 of 7 setup steps done').waitFor();
    await strip.locator('[aria-current="step"]').getByText('Connect your socials').waitFor();
    assert.equal(await strip.locator('.r2-stop.is-done').count(), 3, 'the done steps carry their mark');
    await look('overview-strip');
    // the next stop's door: the page of its section
    await home.getByRole('button', { name: 'Next: Connect your socials' }).click();
    await shell.locator('[data-screen="social"]').waitFor();
    // a figure tile opens the Tasks page on its state (the first row of tiles: the ring's legend below has a Done too)
    const back = await run.open('g-home', 'dashboard');
    await back.locator('.ok-stats').first().getByRole('button', { name: /^Done/ }).click();
    await shell.locator('[data-screen="tasks"]').getByRole('tab', { name: /^Done/, selected: true }).waitFor();

    // ── Overview notices: the site paused by its owner, a renewal that failed ────────────────────────────────────
    run.standIn.api.state.r2Paused = { kind: 'owner', cause: null, note: null, since: '2026-12-20T09:00:00Z', until: null };
    Object.assign(run.standIn.api.state.bsSub, { status: 'past_due', grace_until: new Date(Date.now() + 3 * 86400000).toISOString() });
    const paused = await run.open('g-home', 'dashboard');
    await paused
      .getByTestId('r2-site-paused')
      .getByText('You paused it. Visitors see a holding page instead of your site. Resume it on the Hosting page.')
      .waitFor();
    await paused
      .getByTestId('r2-payment-overdue')
      .getByText(/your Starter plan did not go through\. Your plan stays on until .* \(3 days left\)/)
      .waitFor();
    await paused.locator('.ok-badge[data-status="paused"]').getByText('Paused').waitFor();
    await look('overview-notices');
    await paused.getByRole('button', { name: 'Open Hosting' }).click();
    await shell.locator('[data-screen="hosting"]').waitFor();

    // ── Journey: the hero with the rank, the one count, the XP and the one next step ────────────────────────────
    const journey = await run.open('g-home', 'journey');
    const hero = journey.getByTestId('r2-journey-hero');
    await hero.getByText('Rank 2 of 3').waitFor();
    await hero.getByText('Swell', { exact: true }).waitFor();
    await journey.getByTestId('r2-journey-count').getByText('3 of 7 setup steps done').waitFor();
    await journey.getByTestId('r2-journey-xp').getByText('350 / 1,000 XP').waitFor();
    await hero.getByText('50 XP to Breaker').waitFor();
    const next = journey.getByTestId('r2-journey-next');
    assert.equal(await next.getAttribute('data-key'), 'socials', 'the one next stop of the workspace');
    await next.getByText('Connect your socials').waitFor();
    await next.getByText('+100 XP').waitFor();
    assert.equal(await journey.locator('.r2-ranks li[data-reached="true"]').count(), 2, 'two ranks reached');
    assert.equal(await journey.locator('.r2-ranks li[aria-current="step"]').getAttribute('data-rank'), 'swell');
    await look('journey-hero');
    await next.getByRole('button', { name: /Connect a channel/ }).click();
    await shell.locator('[data-screen="social"]').waitFor();

    // ── Mission: its pace, the limit that holds it, what it asks and what it builds right now ───────────────────
    run.standIn.api.state.homeMission = {
      id: 4,
      aim: 'Fill the tables on weekday mornings.',
      state: 'running',
      state_reason: 'The limit for one day is used: $25.00 of $25.00.',
      state_by: 'platform',
      state_since: new Date(Date.now() - 3600000).toISOString(),
      started_at: new Date(Date.now() - 3 * 3600000).toISOString(),
      ended_at: null,
      waiting_on: { kind: 'limit', period: 'day', resumes_at: new Date(Date.now() + 36000e3).toISOString() },
      allowance_credits: 5000,
      spent_credits: 3600,
    };
    const mission = await run.open('g-home', 'mission');
    await mission.getByTestId('r2-mission-pace').getByText('About $12.00 an hour over 3 h').waitFor();
    await mission.getByTestId('r2-mission-percent').getByText('72% of the allowance used').waitFor();
    await mission.getByTestId('r2-mission-asks').getByText('Which price is right?').waitFor();
    await mission.getByTestId('r2-mission-now').getByText('A page for private events by the water').waitFor();
    const day = mission.getByTestId('r2-mission-limit-day');
    await day.getByText('Holds the mission now').waitFor();
    await day.getByText('$6.10 of $25.00 used today').waitFor();
    await look('mission-standing');
    await mission.getByTestId('r2-mission-now').getByRole('button').click();
    await shell
      .locator('[data-screen="tasks"]')
      .getByRole('heading', { level: 1, name: /private events/ })
      .waitFor();
    run.clean();
  } catch (err) {
    await run.shot('failed');
    throw err;
  } finally {
    await run.done();
  }
});
