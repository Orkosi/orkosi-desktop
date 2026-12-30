/**
 * orkosi-account.e2e.mjs — seven pages of Settings in the real app, by their own buttons against the local stand-in:
 * the activity, the problem reports, the agents' library, the agents, the products and starting one, the setup and
 * the copied website.
 *
 *   node --test test/e2e/orkosi-account.e2e.mjs      SHOTS=<dir> keeps pictures; ORKOSI_DESKTOP_DEV_URL: a running `vite`
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

/** The hands every part below works with. */
async function atWork(name) {
  const run = await signedIn({ name });
  const { shell } = run;
  shell.setDefaultTimeout(15000);
  await run.app.evaluate(({ shell: os }) => {
    globalThis.opened = [];
    os.openExternal = async (url) => void globalThis.opened.push(url);
  });
  const dialog = () => shell.locator('.dialog').last();
  const press = (words, within = shell) => within.getByRole('button', { name: words, exact: true }).first().click();
  return {
    run,
    shell,
    state: run.standIn.api.state,
    dialog,
    press,
    yes: (words) => press(words, dialog()),
    field: (label, within = dialog()) => within.getByLabel(label).first(),
    said: (words) => shell.getByText(words).first().waitFor(),
    closed: () => shell.locator('.dialog').first().waitFor({ state: 'detached' }),
    opened: () => run.app.evaluate(() => globalThis.opened.splice(0)),
    /** `route` was asked since the last look, which this one becomes. */
    wrote: (route) => {
      const all = run.asked();
      const met = (r) => (route instanceof RegExp ? route.test(r) : r === route);
      assert.ok(all.some(met), `${route} was asked: ${JSON.stringify(all)}`);
    },
    /** Nothing was changed since the last look: a question was only asked. */
    wroteNothing: () =>
      assert.deepEqual(
        run.asked().filter((r) => !r.startsWith('GET ')),
        [],
      ),
  };
}

test('Settings: activity, problem reports, library and agents', { timeout: 240000 }, async () => {
  const { run, state, dialog, press, yes, field, said, closed, wrote, wroteNothing } = await atWork('account');
  try {
    // ── the activity: older, one kind, the words, the whole workspace ───────────────────────────────────────────
    const activity = await run.open('g-settings', 'activity');
    const lines = activity.getByRole('list', { name: 'Activity, newest first' }).getByRole('listitem');
    assert.equal(await lines.count(), 40);
    await press('Load older activity');
    await activity.getByText('Small change 45').waitFor();
    assert.equal(await lines.count(), 50);
    await activity.getByLabel('Activity type').selectOption('deploy');
    await activity.getByText('Small change 45').waitFor({ state: 'detached' });
    assert.equal(await lines.count(), 1);
    await activity.getByPlaceholder('Search activity').fill('nothing like it');
    await said('Nothing matches');
    run.asked();
    await activity.getByRole('tab', { name: 'Whole workspace' }).click();
    await activity.getByText('Small change 3', { exact: false }).first().waitFor();
    wrote(/^GET \/activity-feed/);

    // ── a problem reported, checked, disagreed with; the team's answer refused in the server's words ────────────
    const reports = await run.open('g-settings', 'reports');
    await press('Report a problem');
    await field('Title').fill('The map shows the wrong street');
    await field('What happened?').fill('The map on the contact page points to the next street.');
    await field('Severity').selectOption('minor');
    await run.shot('report-new');
    await yes('Send the report');
    await said('Report received. You can follow the fix here.');
    wrote('POST /bug-reports');
    assert.equal(state.accountReports[0].user_severity, 'minor');
    await press('Report a problem');
    await field('Title').fill('The photo is dark');
    await field('What happened?').fill('The first photo of the gallery is almost black.');
    await field('Screenshots').setInputFiles({ name: 'dark.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
    await yes('Send the report');
    await closed();
    wrote(/^POST \/bug-reports\/intake\/900\/submit/);
    await reports.getByText('The booking form does not send').first().click();
    await reports.getByText('The form waited for an answer that never came.').waitFor();
    await run.shot('report');
    await press('It works now');
    await reports.getByText('Is the problem gone?').waitFor({ state: 'detached' });
    assert.equal(state.accountReports.find((r) => r.id === 71).status, 'verified_fixed');
    await press('Problem reports', reports);
    await reports.getByText('Prices show no comma').first().click();
    await press('I disagree');
    await field('What did we get wrong?').fill('The menu is in English.');
    await yes('Send');
    await said('A person on the team reads it again.');
    await press('Problem reports', reports);
    await reports.getByRole('tab', { name: 'Team reports' }).click();
    await reports.getByText('The logo is cut off on a phone').first().click();
    await field('Same problem as report number', reports).fill('4040');
    await press('Mark as already reported');
    await said('There is no report number 4040 in this workspace.');

    // ── the library: an entry read, written, a newer one met; the log; the grader ───────────────────────────────
    const library = await run.open('g-settings', 'library');
    await library.getByText('Brand voice').first().click();
    await dialog().getByText('Warm and short.').waitFor();
    await run.shot('library-entry');
    await yes('Edit');
    await field('Text').fill('Warm, short and exact.');
    state.accountEntries.find((e) => e.path === 'marketing/brand_voice.md').revision = 5;
    await yes('Save');
    await dialog()
      .getByText(/while you were writing/)
      .first()
      .waitFor();
    await run.shot('library-newer');
    await yes('I have read it, let me save mine');
    run.asked();
    await yes('Save');
    await said('Saved.');
    wrote(/^PUT .*\/library\/entry/);
    assert.equal(state.accountEntries[0].content, 'Warm, short and exact.');
    await yes('Close'); // (what was saved opens to be read)
    await press('Write Offer');
    await field('Text').fill('A flat white and a roll for 5 euros.');
    await yes('Save');
    await dialog().getByText('A flat white and a roll for 5 euros.').waitFor();
    await yes('Close');
    assert.ok(state.accountEntries.some((e) => e.path === 'sales/offer.md'));
    await library.getByRole('tab', { name: 'Agent log' }).click();
    await library.getByText('No discounts before March').waitFor();
    await run.shot('library-log');
    await library.getByRole('textbox', { name: /^Note/ }).fill('The terrace opens in May.');
    await press('Leave the note');
    await library.getByText('The terrace opens in May.').first().waitFor();
    wrote(/^POST .*\/agent-events/);
    await library.getByRole('tab', { name: 'Reviews' }).click();
    await library.getByText('Spring post, the picture').first().click();
    await dialog().getByText('A spelling mistake in the picture').waitFor();
    await run.shot('library-review');
    await yes('Publish it as it is');
    wroteNothing();
    await yes('Approve');
    await said('Approved. The file is no longer held.');
    await yes('Close');
    assert.ok(state.accountReviews.at(-1).approved_at);
    await press('Ask for a grade');
    await field('A name for it').fill('Window sign');
    await field('The text').fill('Coffee by the water, every day from eight.');
    await yes('Ask the grader, uses credits');
    await dialog().getByText('No next step').waitFor();
    wrote(/^POST .*\/reviews\/grade/);
    await yes('Close');
    await run.shot('library-reviews');

    // ── the agents: a name already taken, a new one, off and on, a talk, a routine, an action taken back ────────
    const agents = await run.open('g-settings', 'persona-agents');
    await press('New agent');
    await field('Name').fill('Nova');
    await field('Role').fill('Critic');
    await run.shot('agent-new');
    await yes('Create the agent');
    await said('An agent called Nova already works here. Pick another name.');
    await field('Name').fill('Vera');
    await yes('Create the agent');
    await closed();
    await agents.getByRole('button', { name: 'Edit Vera' }).waitFor();
    await press('Pause Vera');
    await said('Vera is paused.');
    await press('Switch Vera on');
    await said('Vera is on again.');
    await press('Approve');
    await said('Atlas may go ahead.');
    await press('Chat with Atlas');
    await field('Message', agents).fill('What first?');
    await press('Send');
    await agents.getByText('Atlas here. I would start with the breakfast menu.').waitFor();
    wrote('POST /persona-agents/sessions');
    await run.shot('agent-chat');
    await press('Agents', agents);
    await agents.getByRole('tab', { name: 'Routines' }).click();
    await press('New routine');
    await field('Name').fill('Morning look');
    await field('What it is about').fill('Say what waits today.');
    await dialog().getByRole('checkbox', { name: /Nova/ }).check();
    await field('When').selectOption('daily');
    await dialog().getByText('Next runs:').waitFor();
    await run.shot('routine-new');
    await yes('Create the routine');
    await said('Morning look is on.');
    run.asked();
    await press('Run Morning look now');
    wroteNothing();
    await yes('Run now');
    await said('Morning look started.');
    await press('History of Morning look');
    await dialog().getByText('Nova and Atlas agreed to try a breakfast offer.').waitFor();
    await yes('Close');
    await run.shot('agent-routines');
    await agents.getByRole('tab', { name: 'On the board' }).click();
    await press('Undo');
    await said('Undone: the task is back as it was.');
    await run.shot('agent-board');
    await agents.getByRole('tab', { name: 'What they watch' }).click();
    await agents.getByRole('switch', { name: /Cost anomalies/ }).click({ force: true });
    await agents.getByRole('switch', { name: /Cost anomalies/, checked: true }).waitFor({ state: 'attached' });
    assert.equal(state.accountWatches[1].enabled, true);
    await agents.getByRole('tab', { name: 'What they cost' }).click();
    await agents.getByText('By agent').waitFor();
    await run.shot('agent-costs');
    run.clean();
  } catch (err) {
    await run.shot('failed-1');
    throw err;
  } finally {
    await run.done();
  }
});

test('Settings: products, starting one, the setup and the copied website', { timeout: 240000 }, async () => {
  const { run, state, dialog, press, yes, field, said, closed, opened, wrote, wroteNothing } = await atWork('account-products');
  try {
    // ── the products: a name refused, a new one kept ────────────────────────────────────────────────────────────
    const products = await run.open('g-settings', 'products');
    await press('Rename');
    await field('Name').fill('Orkosi');
    await yes('Save');
    await said('This name is reserved. Pick another one.');
    await field('Name').fill('Harbor Cafe and Bar');
    await yes('Save');
    await said('The new name is saved.');
    wrote(/^PATCH \/customer-apps\/.*\/settings/);

    // ── a new one from a sentence: asked first, then started ────────────────────────────────────────────────────
    await press('New product');
    await run.shot('product-doors');
    await products.getByRole('button', { name: /Describe it in one sentence/ }).click();
    await field('In your own words', products).fill('Somethingunclear');
    await press('Continue');
    await said(/We could not tell what this is/);
    await field('In your own words', products).fill('A page where guests of a small cafe reserve a table');
    await press('Continue');
    await products.getByText('What it costs').waitFor();
    await press('Seatly');
    await field('Description', products).fill('Book a table for two at a small cafe with outdoor seating.');
    await field('Who it is for', products).fill('Couples');
    await field('Target market', products).selectOption('PT');
    await field('Site language', products).selectOption('en');
    await field('Target market', products).selectOption('DE');
    assert.equal(await field('Site language', products).inputValue(), 'en');
    await field('Target market', products).selectOption('PT');
    await products.getByRole('button', { name: 'Social media', exact: true }).click();
    await field('Brand preset', products).selectOption('threshold');
    assert.equal(await field('Main colour', products).inputValue(), '#1f3bd6');
    if (process.env.SHOTS) await run.shell.locator('.toast-close').first().waitFor({ state: 'hidden' });
    await run.shot('product-market');
    await press('Review layouts', products);
    await products.getByRole('combobox', { name: /Page layout/ }).selectOption('table');
    assert.equal(state.accountLook.look_family, 'threshold');
    assert.equal(state.accountQuotedGoals, 'hosting,social');
    assert.equal(await products.getByRole('option', { name: 'Menu board · Suggested' }).count(), 1);
    await field('Name', products).fill('Seatly Cafe');
    await press('Review layouts', products);
    const layout = products.getByRole('combobox', { name: /Page layout/ });
    assert.equal(await layout.inputValue(), '');
    await field('Name', products).fill('Seatly');
    await press('Review layouts', products);
    await layout.selectOption('table');
    await run.shot('product-review');
    run.asked();
    await press('Start building');
    await run.shot('product-ask');
    wroteNothing();
    await yes('Start building');
    await said('Seatly is being set up.');
    wrote('POST /onboarding/wizard/complete');
    assert.equal(state.accountLaunched.company_name, 'Seatly');
    assert.equal(state.accountLaunched.description, 'Book a table for two at a small cafe with outdoor seating.');
    assert.equal(state.launchedDraft.country, 'PT');
    assert.equal(state.launchedDraft.site_locale, 'en');
    assert.equal(state.launchedDraft.site_locale_explicit, true);
    assert.deepEqual(state.launchedDraft.plan_features, ['hosting', 'social']);
    assert.equal(state.launchedDraft.landing_template, 'table');
    assert.equal(state.launchedDraft.landing_template_source, 'user');
    assert.equal(state.accountLaunched.brand.site_locale, 'en');
    assert.equal(state.accountLaunched.brand.preset, 'threshold');
    assert.equal(state.accountLaunched.brand.typography.display.family, 'Inter Tight');
    await products.getByText('Being set up').waitFor(); // (the form is gone: it cannot be started twice)

    // ── one from a website, whose price is paid in the browser ──────────────────────────────────────────────────
    state.accountQuote = 'billed_line';
    await press('New product');
    await products.getByRole('button', { name: /I have a website/ }).click();
    await field('Its address', products).fill('nowhere.test');
    await products.getByRole('checkbox').check();
    await press('Look at my website');
    await said('We could not open this address. Check it and try again.');
    await field('Its address', products).fill('www.quaybooks.test');
    await press('Look at my website');
    await products.getByText('Your credits cover all 5 pages.').waitFor();
    await run.shot('product-pages');
    await press('Read these pages');
    await products.getByText('What it costs').waitFor();
    assert.equal(await field('Name', products).inputValue(), 'Quay Street Reads');
    run.asked();
    await press('Pay and start in the browser');
    wroteNothing();
    await yes('Save and open the browser');
    await products.getByText('Finish it in your browser').waitFor();
    assert.equal(state.accountDraft.country, undefined);
    assert.equal(state.accountDraft.site_locale, undefined);
    assert.equal(state.accountDraft.brand_preset, undefined);
    assert.equal(state.accountDraft.landing_template, undefined);
    assert.match((await opened())[0], /\/onboarding\/wizard\/9300$/);
    assert.ok(!run.asked().includes('POST /onboarding/wizard/complete'));
    await press('I am done, look again');
    await said(/This product has not appeared yet/);
    await press('Open it again');
    assert.match((await opened())[0], /\/onboarding\/wizard\/9300$/);
    wroteNothing();
    await press('All products');
    await press('New product');
    await press('Resume in the browser');
    assert.match((await opened())[0], /\/onboarding\/wizard\/9300$/);
    await press('Refresh products');

    // ── a plan that allows no product, then one removed and kept ────────────────────────────────────────────────
    const again = await run.open('g-settings', 'products');
    if (await again.getByRole('button', { name: 'Remove' }).count()) await press('Remove');
    else assert.fail('the products are listed after the browser');
    await dialog().getByText('Code repository').waitFor();
    assert.ok(await dialog().getByRole('button', { name: 'Delete in 7 days' }).isDisabled());
    await field('Type the product name to confirm').fill('Harbor Cafe and Bar');
    await run.shot('product-remove');
    run.asked();
    await yes('Delete in 7 days');
    await again.getByText(/will be deleted on/).waitFor();
    wrote('POST /products/harbor-cafe/deletion');
    await run.shot('products-leaving');
    await press('Keep it');
    await said('Harbor Cafe and Bar is kept.');
    assert.equal(state.accountLeaving.length, 0);

    // ── the setup: one that stopped, tried again; a first step built ────────────────────────────────────────────
    Object.assign(state.accountSetup.steps.dns, { status: 'failed', error: 'The address could not be registered.' });
    Object.assign(state.accountSetup, {
      provisioning_status: 'failed',
      progress: 45,
      setup: { state: 'failed', reason: 'The address could not be registered.', attempts: 3, max_attempts: 3 },
    });
    const setup = await run.open('g-settings', 'setup');
    await setup.getByText('Setup needs a decision').waitFor();
    await run.shot('setup-stopped');
    run.asked();
    await press('Try again');
    wroteNothing();
    await yes('Try again');
    await said('The setup starts again.');
    wrote('POST /apps/9101/provision/retry');
    await run.shot('setup-running');

    // ── the copied website: a page picked to build, one added, the import run again ─────────────────────────────
    const site = await run.open('g-settings', 'imported-site');
    await press('Copy 2 more pages');
    await yes('Copy 2 more pages');
    await said('The pages will be copied.');
    await press('Build them now');
    await dialog().getByRole('checkbox', { name: '/gallery' }).uncheck();
    await run.shot('site-build');
    await yes('Build 1 page');
    await said('1 page will be built now.');
    assert.equal(state.accountSite.page_tasks.find((t) => t.route === '/gallery').state, 'waiting_setup');
    await closed();
    await press('Do not build the rest');
    await yes('Do not build the rest');
    await site.getByText('1 page kept as a list').waitFor();
    await press('Add a page');
    await field('Its address').fill('/nothing');
    await yes('Copy this page');
    await dialog().getByText('Your website has no page at this address.').waitFor();
    await field('Its address').fill('/wine');
    await yes('Copy this page');
    await site.getByText('/wine').first().waitFor();
    Object.assign(state.accountSite, { status: 'failed', error: 'The website stopped answering.' });
    await run.open('g-settings', 'products');
    await run.open('g-settings', 'imported-site');
    await run.shot('site-failed');
    run.asked();
    await press('Run the import again');
    wroteNothing();
    await yes('Run it again');
    await said('The website is being read again.');
    wrote(/^POST \/website-import\/.*\/retry/);

    // ── the name at the top of the bar: a new product starts from there too, and the tasks follow the new one ───
    await run.shell.click('.rail .nav-product');
    await run.shell.click('.ok-menu [role=menuitem]:has-text("New product")');
    await run.shell.getByRole('button', { name: /Describe it in one sentence/ }).waitFor(); // (its form, already open)
    await run.shell.click('.rail .nav-product');
    await run.shell.click('.ok-menu [role=menuitemradio]:has-text("Seatly")');
    await run.shell.waitForSelector('.rail .nav-product:has-text("Seatly")');
    // (the list of tasks was read before Seatly existed: it reads the products again, and asks for no second choice)
    await run.shell.waitForTimeout(1500);
    await run.shell.waitForFunction(() => !document.querySelector('.rail select[aria-label="Product"]'), null, { timeout: 15000 });
    run.clean();
  } catch (err) {
    await run.shot('failed-2');
    throw err;
  } finally {
    await run.done();
  }
});

test('A browser launch returns to the matching hosting row even after a rename', async () => {
  const { run, state, press, field, yes, said, wroteNothing } = await atWork('paid-return');
  try {
    state.accountQuote = 'billed_line';
    const products = await run.open('g-settings', 'products');
    await press('New product');
    await products.getByRole('button', { name: /Describe it in one sentence/ }).click();
    await field('In your own words', products).fill('A team issue tracker with open and closed issues');
    await press('Continue');
    await field('Name', products).fill('Tracker');
    await press('Pay and start in the browser');
    await run.app.evaluate(({ shell }) => {
      shell.openExternal = async () => {
        throw new Error('No browser available');
      };
    });
    await yes('Save and open the browser');
    await said(/No browser available/);
    await run.app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => void globalThis.opened.push(url);
    });
    run.asked();
    await press('Open it again');
    state.products.push(
      { ...state.products[0], id: '701', slug: 'renamed', name: 'Team issues', customer_app_id: 9300 },
      { ...state.products[0], id: '702', slug: 'other', name: 'Tracker', customer_app_id: 9301 },
    );
    await press('I am done, look again');
    await run.shell.waitForSelector('.rail .nav-product:has-text("Team issues")');
    await run.shell.waitForSelector('[data-screen="setup"]');
    wroteNothing();
    run.clean();
  } finally {
    await run.done();
  }
});

test('Full wizard and saving a native draft both allow a return without launching', async () => {
  const { run, state, press, field, yes, opened } = await atWork('save-draft');
  try {
    const products = await run.open('g-settings', 'products');
    await press('New product');
    await press('Open the full wizard in the browser');
    await press('Refresh products');
    assert.deepEqual(await opened(), [run.standIn.origin + '/onboarding/wizard?intent=add-product']);
    await press('New product');
    await products.getByRole('button', { name: /Describe it in one sentence/ }).click();
    await field('In your own words', products).fill('A team issue tracker with open and closed issues');
    await press('Continue');
    await field('Name', products).fill('Issue tracker');
    await field('Who it is for', products).fill('Small teams');
    await field('Target market', products).selectOption('PT');
    await products.getByRole('button', { name: 'SEO', exact: true }).click();
    await press('Save for later');
    await yes('Save draft');
    await press('New product');
    await products.getByText('Issue tracker', { exact: true }).waitFor();
    assert.equal(state.accountDraft.target_audience, 'Small teams');
    assert.equal(state.accountDraft.site_locale, 'pt');
    assert.equal(state.accountDraft.site_locale_explicit, false);
    assert.deepEqual(state.accountDraft.plan_features, ['hosting', 'seo']);
    assert.equal(state.accountDraft.completed, false);
    assert.ok(!run.asked().includes('POST /onboarding/wizard/complete'));
    run.clean();
  } finally {
    await run.done();
  }
});
