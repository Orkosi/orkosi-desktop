/**
 * orkosi-analytics.e2e.mjs — the pages of numbers and Whitelabel as screens of the app, against the local stand-in:
 * another period, collection switched off and on, a person's visits, Explore filtered, a goal refused and added, a
 * funnel, the map, the settings and a shared link, a CSV kept on disk, income, a limit, the logs; then the connect
 * page of the person's own customers changed, refused, reset, with a logo, a test link and the secret.
 *
 *   node --test test/e2e/orkosi-analytics.e2e.mjs      SHOTS=<dir> keeps pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { signedIn } from './orkosi-helper.mjs';

const PNG = {
  name: 'harbor.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
};
const A = '/customer-apps/0a1b2c3d-0000-4000-8000-000000000101';
const T = '/telemetry/0a1b2c3d-0000-4000-8000-000000000101';

/** The few moves every part below makes. */
function hands(run) {
  const { shell } = run;
  const dialog = shell.locator('[role="dialog"]').last();
  return {
    shell,
    dialog,
    press: (at, name) => at.getByRole('button', { name, exact: true }).first().click(),
    yes: (name) => dialog.getByRole('button', { name, exact: true }).click(),
    tab: (at, name) => at.getByRole('tab', { name, exact: true }).first().click(),
    says: (words) => shell.getByText(words).first().waitFor({ timeout: 10000 }),
    gone: (words) => shell.getByText(words).first().waitFor({ state: 'detached', timeout: 10000 }),
    /** Waits until each route was asked (a screen may ask a moment after the press). */
    async was(...routes) {
      const seen = [];
      for (let i = 0; i < 50; i += 1) {
        seen.push(...run.asked());
        if (routes.every((r) => seen.some((a) => a.startsWith(r)))) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      assert.fail(`not asked: ${routes.filter((r) => !seen.some((a) => a.startsWith(r))).join(', ')}; asked: ${seen.join(', ')}`);
    },
  };
}

test('analytics: visitors, users, revenue, performance, health, usage', { timeout: 120000 }, async () => {
  const run = await signedIn({ name: 'analytics' });
  const { shell, dialog, press, yes, tab, says, gone, was } = hands(run);
  shell.setDefaultTimeout(10000);
  const { state } = run.standIn.api;
  try {
    let page = await run.open('g-analytics', 'analytics-visitors');
    await says('Visitors and pageviews');
    run.asked();
    await page.getByLabel('Period').selectOption({ label: 'Last 7 days' });
    await says('Per day, last 7 days');
    await was(`GET ${A}/insights/`);

    page = await run.open('g-analytics', 'analytics-users');
    // (the switch is off while its change is being kept: a press then would do nothing, so each press waits for it)
    const collect = page.getByRole('switch', { name: 'Collect visitor analytics', disabled: false });
    await collect.waitFor();
    await collect.click({ force: true });
    await was(`PATCH ${A}/insights/users/settings`);
    assert.equal(state.anCollect.analytics_enabled, false);
    await collect.waitFor();
    await collect.click({ force: true });
    await was(`PATCH ${A}/insights/users/settings`);
    await page.getByText('Marta Lopes').click();
    await page.locator('.an-trail').first().waitFor();
    await run.shot('t-user-sessions');
    await press(page, 'All users');
    await says('Signup source');

    page = await run.open('g-analytics', 'analytics-revenue');
    await says('Steps to start earning');
    state.anEarning = true;
    await run.open('g-analytics', 'analytics-performance');
    page = await run.open('g-analytics', 'analytics-revenue');
    await gone('Steps to start earning');
    await run.shot('t-revenue');

    page = await run.open('g-analytics', 'app-health');
    for (const name of ['Functions', 'API', 'Logs']) {
      await tab(page, name);
      await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'));
      await run.shot(`t-health-${name.toLowerCase()}`);
    }
    await tab(page, 'Alerts');
    await says('Alert thresholds');
    run.asked();
    await press(page, 'New limit');
    await dialog.getByLabel(/^Limit/).fill('5');
    await yes('Save');
    await was(`POST ${T}/alert-thresholds`, `GET ${T}/alert-thresholds`);
    await run.shot('t-health-alerts');

    page = await run.open('g-analytics', 'resource-usage');
    await tab(page, 'Development');
    await says(/harbor-cafe\.dev|dev/);
    await press(page, 'Show logs');
    await says(/GET \/menu 200/);
    await press(page, 'Load more');
    await says(/GET \/bookings 200/);
    await run.shot('t-usage-logs');
    run.clean();
  } finally {
    await run.done();
  }
});

test('explore: filters, goals, funnels, the map, live, settings', { timeout: 120000 }, async () => {
  const kept = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-csv-'));
  process.env.ORKOSI_DESKTOP_SAVE_DIR = kept;
  const run = await signedIn({ name: 'explore' });
  const { shell, dialog, press, yes, tab, says, gone, was } = hands(run);
  shell.setDefaultTimeout(10000);
  const { state } = run.standIn.api;
  const S = `${A}/insights/stats`;
  try {
    const page = await run.open('g-analytics', 'analytics-explore');
    await page.locator('.an-metric', { hasText: 'Bounce rate' }).click();
    await page.getByLabel('Bounce rate over time').first().waitFor();
    await press(page, 'CSV');
    await says('Saved on this computer.');
    assert.equal(fs.readdirSync(kept).filter((f) => f.endsWith('.csv')).length, 1);

    await press(page, 'Filter');
    await dialog.getByLabel('Value').fill('/menu');
    await yes('Add filter');
    await page.locator('.an-chip').waitFor();
    await page.locator('.an-metric', { hasText: '311' }).waitFor(); // (a filter leaves fewer: 30% of 1,035)
    await press(page, 'Save as a segment');
    await dialog.getByLabel('Segment name').fill('Menu readers');
    await yes('Save');
    await was(`POST ${S}/segments`);
    await says('Segment saved.');
    await run.shot('t-explore-filtered');
    await page.getByRole('button', { name: /^Remove filter/ }).click();

    // a goal refused is said in the server's words, and what was typed stays
    const goals = state.anGoals.length;
    await press(page, 'Add goal');
    await dialog.getByLabel('Event name').fill('9 tables');
    await yes('Add goal');
    await says('The event name starts with a letter and uses letters, digits');
    assert.equal(await dialog.getByLabel('Event name').inputValue(), '9 tables');
    await dialog.getByLabel('Event name').fill('table_booked');
    await yes('Add goal');
    await says('Goal added.');
    assert.equal(state.anGoals.length, goals + 1);
    await press(page, 'Delete goal table_booked');
    await yes('Delete');
    await says('Goal deleted.');
    assert.equal(state.anGoals.length, goals);

    const funnels = state.anFunnels.length;
    await press(page, 'New funnel');
    await dialog.getByLabel(/^Name/).fill('To a table');
    await dialog.getByLabel('Step 2: page path').fill('/bookings');
    await yes('Save funnel');
    await says('Funnel saved.');
    assert.equal(state.anFunnels.length, funnels + 1);
    await page.locator('.an-funnel').first().scrollIntoViewIfNeeded();
    await run.shot('t-explore-funnel');
    await press(page, 'Delete funnel To a table');
    await yes('Delete');
    await says('Funnel deleted.');

    await tab(page, 'World map');
    await page.getByRole('button', { name: /^Portugal: / }).waitFor();
    await run.shot('t-explore-map');
    run.asked();
    await page.getByRole('button', { name: /^Portugal: / }).press('Enter');
    await press(page, 'Clear country');
    await was(`GET ${A}/insights/analytics/sessions`);
    await run.shot('t-explore-sessions');
    await page.locator('table tbody tr').first().click();
    await dialog.getByText('Every page and event of this visit, in order').waitFor();
    await run.shot('t-explore-session');
    await shell.keyboard.press('Escape');
    for (const name of ['Pages', 'Sources', 'Devices', 'Events', 'Funnel', 'Live']) {
      await tab(page, name);
      await shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'));
      await run.shot(`t-explore-tab-${name.toLowerCase()}`);
    }

    await tab(page, 'Settings');
    await says('What is measured');
    run.asked();
    await page.getByRole('switch', { name: 'Form submissions' }).click({ force: true });
    await was(`PATCH ${S}/settings/tracking`);
    const pages = page.getByRole('region', { name: 'Excluded pages' });
    await pages.getByLabel('Page path').fill('admin');
    await pages.getByLabel('Page path').press('Enter');
    await says('A page rule starts with "/" and may use * (one path part) or ** (any depth)');
    await pages.getByLabel('Page path').fill('/admin/**');
    await pages.getByLabel('Page path').press('Enter');
    await pages.getByText('/admin/**').waitFor();
    await run.shot('t-explore-settings');
    await press(page, 'New link');
    await dialog.getByLabel(/^Name/).fill('Investors');
    await yes('Create link');
    await was(`POST ${S}/settings/links`);
    await page.getByRole('button', { name: 'Delete link Investors' }).scrollIntoViewIfNeeded();
    await run.shot('t-explore-links');
    await press(page, 'Delete link Investors');
    await yes('Delete');
    await says('The link is closed.');
    await gone('Investors');
    run.clean();
  } finally {
    await run.done();
    delete process.env.ORKOSI_DESKTOP_SAVE_DIR;
    fs.rmSync(kept, { recursive: true, force: true });
  }
});

test('whitelabel: the look of the connect page, its links and its secret', { timeout: 120000 }, async () => {
  const run = await signedIn({ name: 'whitelabel' });
  const { shell, dialog, press, yes, tab, says, gone, was } = hands(run);
  shell.setDefaultTimeout(10000);
  const { state } = run.standIn.api;
  try {
    const page = await run.open('g-whitelabel', 'settings:white-label');
    const chrome = () => shell.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary'));
    const own = await chrome();
    const title = page.getByLabel('App title');
    await title.fill('ana@harbor.test');
    await press(page, 'Save');
    await says('An e-mail address cannot be shown on this page.');
    await page.locator('.ok-field-error', { hasText: 'An e-mail address cannot be shown on this page.' }).waitFor(); // (beside its field)
    assert.equal(await title.inputValue(), 'ana@harbor.test');
    await title.fill('Harbor Cafe');
    assert.equal(await page.locator('.ok-field-error').count(), 0);
    await page.getByLabel('Accent colour', { exact: true }).fill('#AA3300');
    await page.locator('.wl-brand').getByText('Harbor Cafe wants to connect to your Instagram').waitFor();
    for (const name of ['Form', 'Choose', 'Connected', 'Not connected', 'Welcome']) {
      await tab(page, name);
      await run.shot(`t-wl-${name.toLowerCase().replace(' ', '-')}`);
    }
    run.asked();
    await press(page, 'Save');
    await says('Saved. Every new and open link shows this look now.');
    await was('PUT /white-label/settings');
    assert.equal(state.wlSettings.app_title, 'Harbor Cafe');
    assert.match(JSON.stringify(state.wlSettings), /#aa3300/i);
    assert.equal(await chrome(), own); // (the customer's colour never reaches the app's own)

    await page.getByLabel('Logo file').setInputFiles({ ...PNG, name: 'logo.gif', mimeType: 'image/gif' });
    await says('The logo must be a PNG, a JPEG or a WebP image.');
    await page.getByLabel('Logo file').setInputFiles(PNG);
    await says('Logo saved.');
    await page.locator('.wl-brand img').first().waitFor();
    await press(page.getByRole('group', { name: 'Logo' }), 'Remove');
    await yes('Remove');
    await says('Logo removed.');
    assert.equal(state.wlSettings.logo_url, null);

    const links = state.wlLinks.length;
    await page.getByRole('button', { name: 'Create a test link' }).click();
    await dialog.getByLabel('Your reference (optional)').fill('guest-7');
    await run.shot('t-wl-new-link');
    await yes('Create link');
    await says('https://connect.orkosi.test/c/abc');
    await yes('Done');
    await gone('https://connect.orkosi.test/c/abc');
    assert.equal(state.wlLinks.length, links + 1);
    const row = page.locator('tr', { hasText: 'guest-7' });
    await press(row, 'Revoke');
    await yes('Revoke');
    await row.getByText('Revoked').waitFor();

    assert.equal(await page.getByText(state.wlSecret).count(), 0);
    await press(page, 'Show the secret');
    await page.getByText(state.wlSecret).waitFor();
    await press(page, 'Make a new secret');
    await yes('Make a new secret');
    await page.getByText('whsec_harbor_example_two').waitFor();
    await run.shot('t-wl-links');

    await press(page, 'Reset to the Orkosi look');
    await yes('Reset');
    await says('Back to the Orkosi look and words.');
    assert.equal(await title.inputValue(), '');
    run.clean();
  } finally {
    await run.done();
  }
});
