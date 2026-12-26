/**
 * orkosi-r2-exp.e2e.mjs — Explore, App health and Resource usage looked at as dashboards, in the real app against
 * the stand-in: every tab of each page opened and judged (nothing undefined, no raw date, nothing refused, not wider
 * than the window, no "0" where the server answered nothing), the marks on the source, device and browser rows, the
 * legend of the map and its change against the period before, the tab kept in the address, the resolution of the
 * usage readings and the metrics read again, a product-type figure the server did not answer said as such.
 *
 *   node --test test/e2e/orkosi-r2-exp.e2e.mjs      SHOTS=<dir> keeps the pictures; SCHEME=dark takes them dark
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

const timeout = { timeout: 240000 };
const A = '/customer-apps/0a1b2c3d-0000-4000-8000-000000000101';
const T = '/telemetry/0a1b2c3d-0000-4000-8000-000000000101';

function hands(run) {
  const { shell } = run;
  shell.setDefaultTimeout(10000);
  const place = shell.locator('.ok-place');
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 20000 });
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
  /** Waits until each route was asked (a screen may ask a moment after the press). */
  const was = async (...routes) => {
    const seen = [];
    for (let i = 0; i < 50; i += 1) {
      seen.push(...run.asked());
      if (routes.every((r) => seen.some((a) => a.startsWith(r)))) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.fail(`not asked: ${routes.filter((r) => !seen.some((a) => a.startsWith(r))).join(', ')}; asked: ${seen.join(', ')}`);
  };
  return { shell, place, settled, says, look, tab, was };
}

test('Explore as a dashboard: every tab, the marks, the legend, the tab in the address', timeout, async () => {
  const run = await signedIn({ name: 'r2-exp-explore' });
  try {
    const { shell, place, says, look, tab, was } = hands(run);
    const page = await run.open('g-analytics', 'analytics-explore');
    // the two lines of every tab: who is counted, and where a place comes from
    await says(/^Humans only:/);
    await says(/never stored/);
    await look('exp-overview');

    // the world map: five steps of heat with their legend, the change said against the period before
    await tab('World map', 'exp-map');
    await page.getByRole('button', { name: /^Portugal: / }).waitFor();
    const legend = place.getByRole('list', { name: 'Share of the busiest country' });
    assert.equal(await legend.locator('li').count(), 6);
    await legend.scrollIntoViewIfNeeded();
    await run.shot('exp-map-legend');
    await says('vs previous 30 days');
    // the busiest country is painted in full, a quieter one in a lighter step
    const heat = await place.locator('.an-map path.is-seen').evaluateAll((els) => els.map((el) => el.style.getPropertyValue('--an-heat')));
    assert.ok(heat.includes('100%'), `the busiest country is painted in full: ${heat.join(', ')}`);
    assert.ok(
      heat.some((h) => h !== '100%'),
      `a quieter country is painted lighter: ${heat.join(', ')}`,
    );
    await page.getByLabel('Period').selectOption({ label: 'Last 7 days' });
    await says('vs previous 7 days');

    // the sources carry the network's mark where the server named one, the rest their group's glyph
    await tab('Sources', 'exp-sources');
    const sources = place.getByRole('list', { name: 'Sources' });
    assert.ok((await sources.locator('[data-mark="google"]').count()) >= 1, "Google's mark on google.com");
    assert.ok((await sources.locator('[data-mark="instagram"]').count()) >= 1, "Instagram's mark on instagram");
    assert.ok((await sources.locator('[data-mark="openai"]').count()) >= 1, "OpenAI's mark on chatgpt.com");
    assert.ok((await sources.locator('.ax-marked .px-icon').count()) >= 1, 'direct carries its glyph');
    assert.ok(
      (await place.getByRole('list', { name: 'Campaigns' }).locator('[data-mark="instagram"]').count()) >= 1,
      'a tagged link names its network',
    );

    // every device and every browser row has its glyph or mark
    await tab('Devices', 'exp-devices');
    const devices = place.getByRole('list', { name: 'Devices' });
    assert.equal(await devices.locator('li').count(), await devices.locator('.ax-marked').count(), 'a glyph on every device row');
    const browsers = place.getByRole('list', { name: 'Browsers' });
    assert.equal(await browsers.locator('li').count(), await browsers.locator('.ax-marked').count(), 'a mark on every browser row');
    assert.ok((await browsers.locator('[data-mark="google"]').count()) >= 1, 'Chrome carries Google’s mark');

    await tab('Events', 'exp-events');
    await says('Returning visitors');
    await tab('Pages', 'exp-pages');
    await tab('Funnel', 'exp-funnel');
    await tab('Live', 'exp-live');
    await says('Visitors right now');
    assert.ok(
      (await place.getByRole('table', { name: 'Latest hits' }).locator('.ax-marked').count()) >= 1,
      'a hit names its device with a glyph',
    );
    await tab('Sessions', 'exp-sessions');
    await was(`GET ${A}/insights/analytics/sessions`);
    // the first read of a list is its bones, never the bare spinner
    assert.equal(await shell.locator('.ok-place .ok-state').count(), 0, 'no bare spinner on the page');
    run.clean();
  } finally {
    await run.done();
  }
});

test('App health and Resource usage as dashboards: the tabs, a figure nobody measured, the readings read again', timeout, async () => {
  const run = await signedIn({ name: 'r2-exp-health' });
  try {
    const { place, says, look, tab, was } = hands(run);
    const page = await run.open('g-analytics', 'app-health');
    await look('exp-health-overview');
    await says('Function calls');
    await tab('Functions', 'exp-health-functions');
    // the errors count beside the rate, as the website's table has it
    const table = place.getByRole('table', { name: 'Functions' });
    await table.getByRole('columnheader', { name: 'Errors', exact: true }).waitFor();
    await table.getByRole('columnheader', { name: 'Error rate', exact: true }).waitFor();
    await tab('API', 'exp-health-api');
    await tab('Logs', 'exp-health-logs');
    await tab('Alerts', 'exp-health-alerts');
    // an alert is headed by what it is about, with the server's sentence under it
    await says('Error rate');
    await says(/over your limit/);

    // another period is read again for the whole page, and the tab stays where it was
    const gate = Promise.withResolvers();
    const api = run.standIn.api;
    const answer = api.answer;
    api.answer = async (method, path, input) => {
      if (path === `${T}/overview` && input.query.range === '24h') await gate.promise;
      return answer(method, path, input);
    };
    run.asked();
    try {
      await page.getByLabel('Period').selectOption({ label: 'Last 24 hours' });
      await was(`GET ${T}/overview`);
      await place.locator('.ax-bones').waitFor();
      assert.equal(await place.getByText('Total requests', { exact: true }).count(), 0, 'old figures hidden until the new period arrives');
    } finally {
      gate.resolve();
      api.answer = answer;
    }
    await says('Total requests');
    await look('exp-health-alerts-24h');
    assert.equal((await place.getByRole('tab', { selected: true }).first().textContent()).trim(), 'Alerts');
    // (a product-type figure the server did not answer reads "Not measured": test/r2-exp-model.test.js, `measured`)

    const usage = await run.open('g-analytics', 'resource-usage');
    await look('exp-usage');
    // the readings are an hour apart in the last 24 hours (the stand-in's period is 3600 s), and can be read again
    await says('1 h resolution');
    run.asked();
    await usage.getByRole('button', { name: 'Read again' }).click();
    await was(`GET ${A}/hosting/environments/prod/metrics`);
    await tab('Development', 'exp-usage-dev');
    await says(/harbor-cafe\.dev/);
    run.clean();
  } finally {
    await run.done();
  }
});
