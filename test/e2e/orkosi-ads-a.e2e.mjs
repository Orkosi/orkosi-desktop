/**
 * orkosi-ads-a.e2e.mjs — Paid Ads, the making side, done by hand in the real app: the campaigns list with its
 * numbers, hints and row actions, the dry run, a campaign made with countries by name and Meta's interests, the
 * campaign page with its three charts and the numbers per ad, an ad set and an ad edited, the creatives in their
 * real frame, the ad accounts with their marks and "Connect again", and the audiences.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-ads-a.e2e.mjs      SHOTS=<dir> keeps the pictures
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
  const field = (label, within = modal) => within.getByLabel(label).first();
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
  const menu = async (owner, item) => {
    await press(`Actions for ${owner}`);
    await place.getByRole('menuitem', { name: item }).click();
  };
  const asked = (route) => {
    const all = run.asked();
    assert.ok(all.includes(route), `${route} was not asked: ${all.filter((r) => !r.startsWith('GET')).join(', ')}`);
    return all;
  };
  const quiet = () => {
    const changed = run.asked().filter((r) => !r.startsWith('GET'));
    assert.deepEqual(changed, [], 'nothing is changed before the person agrees');
  };
  return { shell, place, modal, press, field, says, look, tab, agree, menu, asked, quiet, settled };
}

/** A campaign of the workspace's own Meta account, published and synced: the one with numbers per ad. */
function metaCampaign(state) {
  const from = state.saCampaigns[0];
  return {
    ...from,
    id: '203',
    name: 'Harbor at Meta',
    provider: 'meta',
    external_id: 'c-203',
    ad_account_id: '12',
    ad_account: { id: '12', name: 'Harbor at Meta', currency: 'EUR' },
    sync_status: 'synced',
    tracking_pixel_name: 'Harbor website',
    ad_sets: [
      {
        id: '303',
        name: 'Locals',
        status: 'active',
        external_id: 's-303',
        sync_status: 'synced',
        targeting: { countries: ['PT'], age_min: 25, age_max: 55 },
        daily_budget_cents: null,
      },
      {
        id: '304',
        name: 'Visitors',
        status: 'draft',
        external_id: null,
        sync_status: 'error',
        sync_error: 'meta: The audience is too narrow.',
        targeting: { countries: ['ES'], age_min: 25, age_max: 55 },
        daily_budget_cents: null,
      },
    ],
    ads: [
      {
        id: '403',
        ad_set_id: '303',
        creative_id: '501',
        name: 'Brunch, locals',
        status: 'active',
        external_id: 'a-403',
        sync_status: 'synced',
        sync_error: null,
        creative_name: 'Brunch by the water',
        creative_headline: 'Brunch by the water',
        creative_image_url: from.ads[0].creative_image_url,
        metrics_7d: { clicks: 180 },
        behind: true,
      },
      {
        id: '404',
        ad_set_id: '303',
        creative_id: '502',
        name: 'A quiet table, locals',
        status: 'disapproved',
        external_id: 'a-404',
        sync_status: 'synced',
        sync_error: null,
        review_feedback: 'The text claims a discount the page does not show.',
        creative_name: 'A quiet table',
        creative_headline: 'A quiet table',
        creative_image_url: null,
        metrics_7d: { clicks: 20 },
      },
      {
        id: '405',
        ad_set_id: '304',
        creative_id: '501',
        name: 'Brunch, visitors',
        status: 'draft',
        external_id: null,
        sync_status: 'local',
        sync_error: null,
        creative_name: 'Brunch by the water',
        creative_headline: 'Brunch by the water',
        creative_image_url: from.ads[0].creative_image_url,
        metrics_7d: null,
      },
    ],
  };
}

test('Paid Ads, the making side: the list, a campaign, its ads, the creatives, the accounts, the audiences', timeout, async () => {
  const run = await signedIn({ name: 'ads-a' });
  try {
    const { state } = run.standIn.api;
    state.pdAds.push(
      {
        id: 12,
        provider: 'meta',
        external_id: 'act_1',
        name: 'Harbor at Meta',
        currency: 'EUR',
        status: 'active',
        last_error: null,
        source: 'own',
        has_token: true,
        is_platform_default: false,
        can_import_campaigns: true,
        amount_spent_cents: '5400',
      },
      {
        id: 13,
        provider: 'linkedin',
        external_id: '555001',
        name: 'Harbor on LinkedIn',
        currency: 'EUR',
        status: 'expired',
        last_error: 'The login is no longer accepted.',
        source: 'own',
        has_token: false,
        can_import_campaigns: true,
        amount_spent_cents: '900',
      },
    );
    state.saCampaigns.unshift(metaCampaign(state));
    state.saCreatives.push({ ...state.saCreatives[0], id: '503', parent_id: '501', format: 'portrait', headline: 'Brunch by the water' });
    state.saCreatives[0].format = 'square';
    state.saCreatives[0].ads = { on_network: 2, behind: 1, refused: 0, campaigns: 1 };
    state.saCreatives[1].format = 'landscape';
    state.saCreatives[1].ads = { on_network: 1, behind: 0, refused: 1, campaigns: 1 };
    const { shell, place, modal, press, field, says, look, tab, agree, menu, asked, quiet } = hands(run);
    await run.app.evaluate(({ shell: os }) => {
      globalThis.opened = [];
      os.openExternal = async (url) => void globalThis.opened.push(url);
    });

    // 1. the list: every row says why it has no numbers instead of a zero, and a published one shows its figures
    await run.open('g-ads', 'ads');
    await look('a-campaigns');
    const draft = place.locator('tr', { hasText: 'Christmas tables' });
    await draft.getByText('No numbers: not published yet.').waitFor();
    assert.equal(await draft.locator('td.num', { hasText: /^—$/ }).count(), 6, 'a draft shows no figure nobody measured');
    const live = place.locator('tr', { hasText: 'Spring brunch' });
    await live.getByText('8,120').waitFor();
    await live.getByText('45% of the limit').waitFor();
    await place.locator('tr', { hasText: 'Harbor at Meta' }).getByText('pixel Harbor website').waitFor();
    assert.ok((await place.locator('tr [data-mark-tile="meta"]').count()) >= 1, 'the network mark is on the row');

    // the dry run sends nothing; the menu's publish asks the one question
    run.asked();
    await menu('Christmas tables', /Dry run/);
    await modal.getByText('Add at least one ad.').waitFor();
    await run.shot('a-dry-run');
    assert.deepEqual(
      run.asked().filter((r) => !r.startsWith('GET')),
      ['POST /marketing/ads/campaigns/202/publish/preview'],
      'the dry run is only the preview, which changes nothing',
    );
    await agree('Close');
    await menu('Spring brunch', 'Pause');
    await modal.getByText(/stops spending/).waitFor();
    await agree('Cancel');
    quiet();
    await menu('Spring brunch', 'Read the numbers again');
    await says('The numbers were read again.');
    asked('POST /marketing/ads/campaigns/201/sync');
    await place.getByRole('tab', { name: 'Drafts', exact: true }).click();
    await place.getByText('Christmas tables').waitFor();
    await shell.waitForFunction(() => document.querySelectorAll('.ok-place tbody tr').length === 1);
    await place.getByRole('tab', { name: 'All', exact: true }).click();
    await shell.selectOption('select[aria-label="Of which network"]', 'linkedin');
    await says(/No campaign of LinkedIn Ads here/);
    await run.shot('a-campaigns-filtered');
    await shell.selectOption('select[aria-label="Of which network"]', '');

    // a new campaign: the country by its name, the gender, an interest from Meta, the pixel, a start
    await press('New campaign');
    await field('Name').fill('Autumn tables');
    await field('Ad account').selectOption({ label: 'Harbor at Meta (Meta, EUR)' });
    await field('Countries').fill('portu');
    await modal.getByRole('option', { name: /Portugal/ }).click();
    await modal.locator('[data-chip="PT"]').waitFor();
    await field('Gender').selectOption('female');
    await field('Interests').fill('brun');
    await modal.getByRole('option', { name: /Brunch/ }).click();
    await modal.locator('[data-chip="6003020834693"]').waitFor();
    await field('Ideal customer').selectOption({ label: 'Weekend visitors' });
    await modal.locator('[data-chip="ES"]').waitFor();
    assert.equal(await field('From age').inputValue(), '28');
    await run.shot('a-new-campaign');
    run.asked();
    await modal.locator('button[type="submit"]').click();
    await says('The campaign is a draft. Add its ads, then publish it.');
    asked('POST /marketing/ads/campaigns');
    const made = state.saCampaigns.find((c) => c.name === 'Autumn tables');
    assert.deepEqual(made.targeting.countries, ['PT', 'ES']);
    assert.deepEqual(made.targeting.genders, ['female']);
    assert.equal(made.targeting.interests.length, 3);
    await shell.waitForSelector('[data-screen="ads"] h1:has-text("Autumn tables")');
    await look('a-campaign-draft');
    await press('Campaigns');

    // 3. the campaign page: three charts over 7, 14 or 30 days, and what each ad did
    await place.getByText('Harbor at Meta').first().click();
    await place.getByRole('heading', { name: 'Harbor at Meta' }).waitFor();
    await place.getByText('What each ad did').waitFor();
    await place.locator('[data-ad-numbers="403"]').getByText('Above average').waitFor();
    await place.locator('[data-ad-numbers="404"]').getByText('Bottom 35%').waitFor();
    assert.equal(await place.locator('.ada-chart').count(), 3, 'three small charts');
    run.asked();
    await place.getByRole('tab', { name: '30 days', exact: true }).click();
    const reads = run.asked().filter((r) => r.startsWith('GET /marketing/ads/campaigns/203/metrics'));
    assert.ok(reads.length >= 1, 'the range reads the numbers again');
    await look('a-campaign');

    // 4. the ads: the refused one says why, the one behind says so, the one not live has its line
    await place.getByText('Refused by Meta: The text claims a discount the page does not show.').waitFor();
    await place.getByText('Earlier version').first().waitFor();
    await place.getByText('1 ad is not live yet.').waitFor();
    await place.getByText('Meta did not take this ad set: The audience is too narrow.').waitFor();
    await press('Edit Brunch, locals');
    await field('Name of the ad').fill('Brunch, locals, autumn');
    run.asked();
    await modal.locator('button[type="submit"]').click();
    await says('Saved.');
    asked('PATCH /marketing/ads/campaigns/203/ads/403');
    await press('Duplicate Brunch, locals, autumn');
    await says(/was copied as a draft/);
    asked('POST /marketing/ads/campaigns/203/ads/403/duplicate');
    await press('Edit Visitors');
    await field('Name').fill('Visitors from Spain');
    await field('Gender').selectOption('male');
    await modal.locator('button[type="submit"]').click();
    await says('Ad set saved.');
    asked('PATCH /marketing/ads/campaigns/203/adsets/304');
    assert.deepEqual(state.saCampaigns.find((c) => c.id === '203').ad_sets[1].targeting.genders, ['male']);
    await press('Duplicate Visitors from Spain');
    await says(/was copied as a draft/);
    asked('POST /marketing/ads/campaigns/203/adsets/304/duplicate');
    await press('Put them live');
    await modal.getByText(/these ads spend from its budget/).waitFor();
    await run.shot('a-ads-live');
    await agree('Cancel');
    quiet();
    await look('a-campaign-ads');

    // the campaign's own form reaches its targeting, and its pause says the way out
    await press('Edit');
    await modal.getByText('Fixed on Meta once published.').first().waitFor();
    assert.ok(await field('Ad account').isDisabled());
    await modal.locator('[data-chip="PT"]').waitFor();
    await agree('Cancel');
    state.saCampaigns.find((c) => c.id === '203').paused_reason = 'spend_cap';
    state.saCampaigns.find((c) => c.id === '203').status = 'paused';
    await press('Read again');
    await says(/Paused at its spending limit\. Raise the limit/);
    await run.shot('a-campaign-paused');
    await press('Campaigns');

    // 2. the creatives: each in its own frame, the family together, the badges, the picture made again
    await tab('Creatives', 'a-creatives');
    const brunch = place.locator('article', { hasText: 'Brunch by the water' }).first();
    await brunch.getByRole('button', { name: '9:16', exact: true }).click();
    assert.equal(await brunch.locator('.ada-frame.is-portrait').count(), 1, 'the portrait format keeps its frame');
    const fit = await brunch.locator('.ada-frame img').evaluate((el) => getComputedStyle(el).objectFit);
    assert.equal(fit, 'contain', 'the picture is never cropped');
    await brunch.getByText('2 ads on Meta').waitFor();
    await brunch.getByText('1 showing an earlier version').waitFor();
    await place.locator('article', { hasText: 'A quiet table' }).getByText('1 refused by Meta').waitFor();
    assert.equal(await place.locator('.ad-creatives article').count(), 2, 'a family is one card');
    await run.shot('a-creatives-portrait');
    run.asked();
    await press('Make the picture of Brunch by the water again');
    await modal.getByText(/It costs about/).waitFor();
    quiet();
    await agree('Make it again');
    await says('A new picture is made for every format.');
    asked('POST /marketing/ads/creatives/501/regenerate-image');

    // 6. the accounts: the mark of each network, the id, and the way back in for an expired login
    await tab('Ad accounts', 'a-accounts');
    assert.ok((await place.locator('[data-mark-tile="linkedin"]').count()) >= 1, 'LinkedIn has its own mark');
    await place.getByText('555001 · EUR').waitFor();
    await press('Connect Harbor on LinkedIn again');
    await place.getByText(/Finish connecting LinkedIn Ads in the browser/).waitFor();
    assert.deepEqual(await run.app.evaluate(() => globalThis.opened), ['https://ads.network.test/consent']);
    await press('I am done, look again');

    // the audiences: the kind and the account chosen; an ideal customer with its channels and tone
    await tab('Audiences', 'a-audiences');
    await place.getByText('Visited the website').waitFor();
    await place.getByText('Weekend visitors').first().click();
    assert.equal(await field('Tone').inputValue(), 'warm');
    await modal.getByLabel('Instagram').waitFor();
    await run.shot('a-icp');
    await agree('Cancel');
    run.clean();
  } finally {
    await run.done();
  }
});
