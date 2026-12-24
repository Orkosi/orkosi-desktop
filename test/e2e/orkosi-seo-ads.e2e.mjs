/**
 * orkosi-seo-ads.e2e.mjs — Organic SEO and Paid Ads done by hand in the real app: every tab opened and read, and the
 * main actions pressed: what spends or publishes asks first, and "no" asks the server nothing.
 *
 *   node --test test/e2e/orkosi-seo-ads.e2e.mjs      SHOTS=<dir> keeps the pictures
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
    // (what is under the fold is looked at too)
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
  // a tab that holds more than one part: the tab, then the view in the row under it
  const at = async (group, words, name) => {
    await place.getByRole('tab', { name: group, exact: true }).first().click();
    await place.locator('.se-views').getByRole('tab', { name: words, exact: true }).click();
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
  return { shell, place, modal, press, field, says, look, tab, at, agree, asked, quiet, settled };
}

test('Organic SEO: the website, its articles and what is said about it', timeout, async () => {
  const run = await signedIn({ name: 'seo' });
  try {
    const { shell, place, modal, press, field, says, look, tab, at, agree, asked, quiet } = hands(run);
    await run.open('g-seo', 'seo');
    await look('seo-overview');
    // the thirteen parts, each inside its tab: a tab alone, or a tab and then one of its views
    assert.equal(await place.locator('.se-tabs > .ok-tabs [role="tab"]').count(), 7, 'seven tabs');
    for (const [group, words, name] of [
      ['Site health', null, 'seo-audit'],
      ['Plan', null, 'seo-plan'],
      ['Pages', null, 'seo-pages'],
      ['Keywords', 'Opportunities', 'seo-opportunities'],
      ['Authority', null, 'seo-backlinks'],
      ['Authority', 'Competitors', 'seo-competitors'],
      ['AI visibility', null, 'seo-ai'],
      ['Site health', 'Meta tags', 'seo-meta'],
      ['Site health', 'Sitemap and site files', 'seo-files'],
      ['Keywords', 'Search Console', 'seo-console'],
      ['Overview', 'History', 'seo-history'],
      ['Keywords', null, 'seo-keywords'],
    ])
      if (words) await at(group, words, name);
      else await tab(group, name);
    run.asked();

    // a check of the positions spends: "no" asks nothing, "yes" is refused in the server's words
    await press(/^Check positions · 9 credits/);
    await modal.getByText('You have 900 credits.').waitFor();
    await run.shot('seo-ask');
    await agree('Cancel');
    quiet();
    await press(/^Check positions/);
    await modal.locator('button[type="submit"]').click();
    await says('Insufficient credits to check the positions');
    asked('POST /marketing/seo/sites/7/keywords/refresh');

    // an audit
    await tab('Site health', 'seo-audit-again');
    await press(/^Run audit/);
    await modal
      .getByText(/50 credits/)
      .first()
      .waitFor();
    await modal.locator('button[type="submit"]').click();
    await says(/An audit is waiting its turn/);
    asked('POST /marketing/seo/sites/7/audit');

    // an article: written, read, published
    await run.open('g-seo', 'blog');
    await look('blog');
    for (const [words, name] of [
      ['Calendar', 'blog-calendar'],
      ['Autopilot', 'blog-autopilot'],
      ['Where they go', 'blog-where'],
      ['How they are written', 'blog-how'],
    ])
      await tab(words, name);
    await press('Write an article');
    await place.getByLabel('Title', { exact: true }).fill('A table for two');
    await place.locator('textarea.is-body').fill('## By the window\n\n<b>Never</b> a page of its own.\n\n- One\n- Two');
    await press('Choose a picture');
    await modal.getByRole('button', { name: 'The bar' }).click();
    await run.shot('blog-pictures');
    await agree('Use it');
    await place.getByRole('tab', { name: 'Read it' }).click();
    assert.equal(await place.locator('b', { hasText: 'Never' }).count(), 0, 'what is typed is never put in the page as HTML');
    await look('blog-read');
    run.asked();
    await press('Save the draft');
    await says('Kept as a draft.');
    asked('POST /marketing/blog');
    await press('Publish');
    await modal.getByText(/Everyone can read it/).waitFor();
    quiet();
    await agree('Publish it');
    await place.getByRole('button', { name: 'Unpublish' }).waitFor();
    asked('POST /marketing/blog/902/publish');
    await look('blog-article');

    // a blog elsewhere, refused with a wrong password
    await press('Articles');
    await tab('Where they go', 'blog-where-again');
    await press(/WordPress/);
    await field('Address of the blog').fill('https://blog.harborcafe.test');
    await field('User name').fill('ana');
    await field('Application password').fill('wrong');
    await modal.locator('button[type="submit"]').click();
    await says('WordPress did not accept that application password.');
    await run.shot('blog-refused');
    await field('Application password').fill('right');
    await modal.locator('button[type="submit"]').click();
    await says('WordPress is connected.');
    await look('blog-connected');

    // the radar
    await run.open('g-seo', 'marketing-brand-radar');
    await look('radar');
    await press(/harbor-cafe-offers.test/);
    await says('It was registered six days ago.');
    await run.shot('radar-mention');
    run.asked();
    await agree('Hand it to Orkosi');
    await modal.getByText(/The task is paid like any other/).waitFor();
    quiet();
    await agree('Make the task');
    await says('The task is made.');
    asked('POST /marketing/brand-radar/mentions/92/task');
    await shell.keyboard.press('Escape');

    // a product that has not begun: its website is analysed from one button that says its price
    await shell.click('.rail .nav-product');
    await shell.getByText('Quay Books', { exact: true }).first().click();
    await look('radar-new');
    await run.open('g-seo', 'seo');
    await look('seo-new');
    await press(/Analyse the website/);
    await modal
      .getByText(/[Ff]rom 75 credits/)
      .first()
      .waitFor();
    await modal.locator('button[type="submit"]').click();
    await says(/Getting your data from/);
    asked('POST /marketing/seo/onboard');
    run.clean();
  } finally {
    await run.done();
  }
});

test('Paid Ads: a campaign from a draft to running, its creatives, rules and pixels', timeout, async () => {
  const run = await signedIn({ name: 'ads' });
  try {
    // (an ad account of the workspace's own at Meta: audiences are kept on one)
    run.standIn.api.state.pdAds.push({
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
    });
    const { shell, place, modal, press, field, says, look, tab, agree, asked, quiet } = hands(run);
    // (a page of another service opens in the browser: here it is only written down)
    await run.app.evaluate(({ shell: os }) => {
      globalThis.opened = [];
      os.openExternal = async (url) => void globalThis.opened.push(url);
    });
    await run.open('g-ads', 'ads');
    for (const [words, name] of [
      ['Results', 'ads-results'],
      ['Audiences', 'ads-audiences'],
      ['Comments', 'ads-comments'],
      ['Competitors', 'ads-competitors'],
      ['Ad accounts', 'ads-accounts'],
      ['Budget and rules', 'ads-budget'],
    ])
      await tab(words, name);

    // a rule is switched on only after its whole sentence was read
    run.asked();
    await press('Switch on Stop what costs too much');
    await modal.getByText(/It acts on its own/).waitFor();
    quiet();
    await agree('Switch it on');
    await says('The rule is on.');
    asked('POST /marketing/ads/rules/601/enable');

    // a creative of one's own picture; one that is in use is not deleted, and the server says why
    await tab('Creatives', 'ads-creatives');
    await press('Delete Brunch by the water');
    await agree('Delete');
    await says('This creative is used by a running ad. Pause the ad first.');
    await press('New creative');
    await field('Headline').fill('Christmas by the water');
    await field('Main text').fill('Twelve tables, one long evening.');
    await modal.locator('input[type="file"]').setInputFiles({ name: 'table.png', mimeType: 'image/png', buffer: Buffer.from('a picture') });
    await modal.locator('.ok-picture').waitFor();
    await run.shot('ads-new-creative');
    await modal.locator('button[type="submit"]').click();
    await says('The creative is made.');
    asked('POST /marketing/ads/creatives/reference-images');

    // the draft: it cannot go live without an ad, then it can, after the terms were read
    await tab('Campaigns', 'ads-campaigns');
    await place.getByText('Christmas tables').first().click();
    await press('New ad set');
    await field('Name').fill('Locals');
    await agree('Add');
    await says('Ad set added.');
    await press('Publish');
    await modal.getByText('Add at least one ad.').waitFor();
    assert.ok(await modal.getByRole('button', { name: 'Publish and start spending' }).isDisabled());
    await run.shot('ads-not-ready');
    await agree('Cancel');
    await press('Add ads');
    await modal.locator('input[type="checkbox"]').first().check();
    await run.shot('ads-pick');
    await modal.locator('button[type="submit"]').click();
    await says('1 ad added.');
    run.asked();
    await press('Publish');
    await modal.getByText('It starts spending as soon as you confirm.').waitFor();
    await run.shot('ads-publish');
    quiet();
    await agree('Publish and start spending');
    await says(/is live on Google Ads/);
    assert.equal(
      run.asked().filter((r) => r === 'POST /marketing/ads/campaigns/202/publish').length,
      2,
      'the steps of the server are followed to the end',
    );
    // a running budget is changed only after a question, and a pause too
    await press('Edit');
    await field('Budget').fill('20');
    await modal.locator('button[type="submit"]').click();
    await modal.getByText(/It is running: from now it can spend/).waitFor();
    quiet();
    await agree('Change it');
    await says('Saved.');
    asked('PATCH /marketing/ads/campaigns/202');
    await press('Pause');
    await agree('Pause it');
    await says('Paused. It has stopped spending.');
    asked('POST /marketing/ads/campaigns/202/pause');
    await look('ads-campaign');

    // the ads of others, kept and read
    await press('Campaigns');
    await tab('Competitors', 'ads-competitors-again');
    await place.getByLabel('Words in the ad').fill('bread');
    await press('Search');
    await place.getByText('Warm bread from seven in the morning.').waitFor();
    await press('Keep');
    await says('Kept on your board.');
    await press(/Read their ads/);
    await modal.getByText(/It costs about/).waitFor();
    run.asked();
    await agree('Read them');
    await says('Open with the wait your guests do not have.');
    asked('POST /marketing/ads/competitors/hooks');
    await look('ads-competitors-read');

    // an audience of contacts leaves for Meta only after a question
    await tab('Audiences', 'ads-audiences-again');
    await press('New audience');
    await field('Who is in it').selectOption('customer_list');
    await field('Name').fill('Newsletter readers');
    await run.shot('ads-new-audience');
    run.asked();
    await agree('Make it');
    await modal.getByText(/210 contacts are sent to Meta/).waitFor();
    quiet();
    await agree('Send them');
    await says('The audience is being made.');
    asked('POST /marketing/ads/accounts/12/audiences-made');

    // the pixels
    await run.open('g-ads', 'ads-tracking');
    await press('See the refused events');
    await says('The network said the time of the event is too old.');
    await look('tracking-pixel');
    await press('Send a test');
    await field('Test event code').fill('TEST123');
    await agree('Send it');
    await says(/Look for it on the network/);
    asked('POST /marketing/tracking/pixels/801/test-event');
    await press('Pixels');
    await press('Add the tag');
    await field('Ad account').selectOption({ label: 'Harbor Cafe' });
    assert.equal(await field('Google Ads account id').inputValue(), '100-200-3000');
    await run.shot('tracking-add');
    await modal.locator('button[type="submit"]').click();
    await says('The pixel is added. Install it next.');
    asked('POST /marketing/tracking/pixels');

    // a guide, and from it to the accounts
    await run.open('g-ads', 'ads-guides');
    await press(/Google Ads/);
    await look('guide');
    await press('Go to Ad accounts');
    await shell.waitForSelector('[data-screen="ads"]');
    await place.getByText('The accounts your campaigns run on.').waitFor();
    await press('Connect (opens in the browser)');
    await press('I am done, look again');
    assert.deepEqual(await run.app.evaluate(() => globalThis.opened), ['https://ads.network.test/consent']);
    run.clean();
  } finally {
    await run.done();
  }
});
