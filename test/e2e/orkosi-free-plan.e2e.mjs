/**
 * orkosi-free-plan.e2e.mjs — the free plan in the real app against the stand-in of Orkosi (test/e2e/api/free-plan.mjs):
 * a new account is told what it gets for nothing while the price list says the plan is open; a free workspace sees
 * the chat messages and the credits left in the frame of every screen and every limit with its use on the Overview
 * and in Billing; at each limit (credits, a second product, a social account, an AI employee, an own domain, a
 * clip, the site paused at its requests) the one wall shows the server's sentence and one button that opens the
 * website's plans in the browser (recorded here, no browser opens); after paying and "look again" the plan is the
 * paid one and the walls and the meters are gone. An older server without the route leaves the app as it was.
 *
 *   node --test test/e2e/orkosi-free-plan.e2e.mjs      SHOTS=<dir> keeps pictures
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, close } from './launch.mjs';
import { startStandIn } from './stand-in.mjs';
import { signedIn } from './orkosi-helper.mjs';

const PLANS = '/app/billing?tab=plans';

/** The hands every part below works with. */
async function begin(name, fp = {}) {
  const run = await signedIn({ name, before: (s) => Object.assign(s.api.state.fp, fp) });
  const { shell, app } = run;
  shell.setDefaultTimeout(15000);
  await app.evaluate(({ shell: system }) => {
    globalThis.opened = [];
    system.openExternal = async (url) => void globalThis.opened.push(url);
  });
  const place = shell.locator('.ok-place');
  const dialog = () => shell.locator('[role="dialog"]').last();
  const wall = () => shell.getByTestId('plan-wall');
  return {
    run,
    shell,
    place,
    dialog,
    wall,
    state: run.standIn.api.state,
    meters: () => shell.getByTestId('plan-meters'),
    says: (words, where = shell) => where.getByText(words).first().waitFor(),
    press: (label, where = place) => where.getByRole('button', { name: label, exact: true }).first().click(),
    yes: (label) => dialog().getByRole('button', { name: label, exact: true }).click(),
    field: (label, where = dialog()) => where.getByLabel(label).first(),
    opened: () => app.evaluate(() => globalThis.opened.splice(0)),
    /** The wall is up for `limit`, with the server's sentence; answers its locator. */
    async walled(limit, sentence) {
      const w = wall();
      await w.waitFor();
      assert.equal(await w.getAttribute('data-limit'), limit);
      await w.getByText(sentence).waitFor();
      return w;
    },
    /** The wall's button opens the plans on the website in the browser, and the wall waits beside it. */
    async toPlans() {
      await shell.getByTestId('wall-action').click();
      assert.deepEqual(await this.opened(), [`${run.standIn.origin}${PLANS}`]);
      await this.says('The plans are open in your browser.');
    },
    async closeWall() {
      await dialog().getByRole('button', { name: 'Close', exact: true }).click();
      await wall().waitFor({ state: 'detached' });
    },
  };
}

test(
  'a new account is told of the free plan, in the price list’s words, only while the list says it is open',
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orkosi-desktop-free-start-'));
    const shots = process.env.SHOTS || null;
    if (shots) fs.mkdirSync(shots, { recursive: true });
    const standIn = await startStandIn({ dir });
    standIn.api.state.fp.open = true;
    const { app, shell } = await launch({
      userData: path.join(dir, 'profile'),
      account: true,
      env: { ORKOSI_DESKTOP_ORIGIN: standIn.origin },
    });
    const errors = [];
    shell.on('pageerror', (e) => errors.push(e.message));
    try {
      await shell.waitForSelector('.signin');
      assert.equal(await shell.getByTestId('free-start').count(), 0, 'the sign-in of an account that exists says nothing of it');
      await shell.getByRole('button', { name: 'New to Orkosi? Create an account' }).click();
      const note = shell.getByTestId('free-start');
      await note.waitFor();
      await note.getByText('Start free, with no card.').waitFor();
      await note.getByText(/The Free forever plan gives you 300 credits once your e-mail is verified, then 150 every month\./).waitFor();
      await note.getByText(/One product on an orkosi\.app address/).waitFor();
      assert.ok(standIn.asked.includes('GET /pricing'), 'the list was read without a session');
      if (shots) await shell.screenshot({ path: path.join(shots, 'desktop-01-new-account.png') });

      // the switch off: nothing is said, and the form is the same
      standIn.api.state.fp.open = false;
      await shell.getByRole('button', { name: 'I have an account: sign in' }).click();
      await shell.getByRole('button', { name: 'New to Orkosi? Create an account' }).click();
      await shell.getByRole('heading', { name: 'Create your Orkosi account' }).waitFor();
      await shell.waitForTimeout(400);
      assert.equal(await shell.getByTestId('free-start').count(), 0, 'nothing is said while the plan is closed to a new person');
      assert.deepEqual(errors, []);
    } finally {
      await close(app);
      await standIn.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    }
  },
);

test(
  'a free workspace: the meters on every screen, every limit in Billing, one wall at each limit, the plans in the browser, and the paid plan after look again',
  { timeout: 300000 },
  async () => {
    const t = await begin('free-plan', {
      on: true,
      reached: { credits: true, products: true, social_accounts: true, ai_employees: true, hosting_requests: true },
    });
    const { run, shell, place, state, says, press, yes, field, meters, opened } = t;
    try {
      // ── the frame of every screen: the chat messages and the credits of the day ────────────────────────────────
      const home = await run.open('g-home', 'dashboard');
      await meters().waitFor();
      const chat = meters().locator('[data-limit="chat_messages"]');
      const credits = meters().locator('[data-limit="credits"]');
      await chat.getByText('12 of 50').waitFor();
      await credits.getByText('0 left').waitFor();
      assert.equal(await credits.getAttribute('data-tone'), 'bad');
      assert.equal(await chat.getAttribute('data-tone'), null);
      // the rest of the limits, on the first screen
      const limits = home.getByTestId('plan-limits');
      await limits.waitFor();
      assert.equal(await limits.getAttribute('data-free'), 'true');
      await limits.getByTestId('limit-products').getByText('1 of 1').waitFor();
      await limits.getByTestId('limit-own_domain').getByText('Not on your plan').waitFor();
      await limits.getByTestId('limit-ai_models').getByText('DeepSeek only').waitFor();
      assert.equal(await limits.getByTestId('limit-products').getAttribute('data-reached'), 'true');
      assert.equal(await limits.getByTestId('limit-chat_messages').getAttribute('data-reached'), null);
      await says('You are on the Free forever plan. The Starter plan lifts these limits.', home);
      await run.shot('desktop-meters');

      // a reached meter opens the wall of its limit, with the server's sentence and the hour nothing says (no period)
      await credits.click();
      await t.walled('credits', 'Your credits are used up. 150 more arrive on the first of the month.');
      await t
        .wall()
        .getByText(/^It starts again /)
        .waitFor();
      await run.shot('desktop-wall-credits');
      await t.closeWall();

      // ── the same meters on another screen; Billing shows every limit under the plan in force ────────────────────
      const plan = await run.open('g-billing', 'plan');
      await meters().locator('[data-limit="chat_messages"]').getByText('12 of 50').waitFor();
      await plan.getByTestId('plan-overview').waitFor();
      await plan.getByTestId('plan-limits').getByTestId('limit-social_accounts').getByText('2 of 2').waitFor();
      await plan.locator('.bl-plan.is-mine').getByRole('heading', { name: 'Free forever' }).waitFor();
      assert.equal(await plan.locator('.bl-plan.is-mine').getByRole('button').count(), 0, 'nothing to press on the plan in force');
      await plan.getByRole('button', { name: 'Choose Starter' }).waitFor();
      await run.shot('desktop-billing-limits');
      // a reached row's "What to do" opens the same wall
      await plan.getByTestId('limit-products').getByRole('button', { name: 'What to do' }).click();
      await t.walled('products', 'Your plan has one product, and it is started.');
      await t.closeWall();

      // ── the credits: a task refused at the limit opens the wall over the form; the plans open in the browser ────
      const tasks = await run.open('g-home', 'tasks');
      await press('New task', tasks);
      await field('What needs to be done?').fill('Show the tide times by the door');
      run.asked();
      await yes('Submit task');
      await t.walled('credits', 'Your credits are used up.');
      await t.toPlans();
      await shell.getByRole('button', { name: 'I am done, look again' }).click();
      await says('Your plan is the same as before.');
      await run.shot('desktop-wall-credits-browser');
      await t.closeWall();
      // (the form stays, with the server's words, for when the wall is closed)
      await shell.locator('.dialog').getByText('Your credits are used up.').waitFor();
      await shell.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

      // ── a second product ────────────────────────────────────────────────────────────────────────────────────────
      const products = await run.open('g-settings', 'products');
      await press('New product');
      await products.getByRole('button', { name: /Describe it in one sentence/ }).click();
      await field('In your own words', products).fill('A page where guests of a small cafe reserve a table');
      await press('Continue');
      await products.getByText('What it costs').waitFor();
      await press('Seatly');
      await press('Start building');
      await yes('Start building');
      await t.walled('products', 'Your plan has one product, and it is started. The Starter plan lets you start more.');
      await run.shot('desktop-wall-products');
      await t.closeWall();

      // ── a third social account ──────────────────────────────────────────────────────────────────────────────────
      await run.open('g-comms', 'social');
      await place.getByRole('tab', { name: /Accounts/ }).click();
      await place.getByRole('region', { name: 'Instagram', exact: true }).getByRole('button', { name: 'Connect Instagram' }).click();
      await t
        .dialog()
        .getByRole('button', { name: /Continue in the browser/ })
        .click();
      await t.walled('social_accounts', 'Your plan connects 2 social accounts, and they are connected.');
      assert.deepEqual(await opened(), [], 'no network page opens: the wall came first');
      await run.shot('desktop-wall-social');
      await t.closeWall();
      await shell
        .locator('.dialog')
        .getByRole('button', { name: /Cancel|Close/ })
        .first()
        .click();

      // ── a second AI employee ────────────────────────────────────────────────────────────────────────────────────
      await run.open('g-settings', 'persona-agents');
      await press('New agent');
      await field('Name').fill('Vera');
      await field('Role').fill('Critic');
      await yes('Create the agent');
      await t.walled('ai_employees', 'Your plan has one AI employee, and it is at work.');
      await run.shot('desktop-wall-ai-employees');
      await t.closeWall();
      await shell.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

      // ── an own domain ───────────────────────────────────────────────────────────────────────────────────────────
      await run.open('g-hosting', 'hosting-domains');
      await press('Connect a domain');
      await field('Domain name').fill('book.harbor.example');
      await yes('Continue');
      await yes('Connect it');
      await t.walled('own_domain', 'Your own domain is not on your plan: your site lives on its orkosi.app address.');
      await run.shot('desktop-wall-own-domain');
      await t.closeWall();
      await shell.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click();

      // ── a clip ──────────────────────────────────────────────────────────────────────────────────────────────────
      const video = await run.open('g-creative', 'video-generation');
      await says('Costs up to', video);
      await press('Create the clip', video);
      await yes('Create');
      await t.walled('video', 'Video is not on your plan. The Starter plan makes clips.');
      await run.shot('desktop-wall-video');
      await t.closeWall();

      // ── the site paused at its month's requests: the wall from the hosting screen ───────────────────────────────
      Object.assign(
        state.hosting.environments.find((e) => e.env === 'prod'),
        { status: 'paused', paused_reason: null },
      );
      await run.open('g-hosting', 'hosting');
      await shell.getByTestId('hosting-cap-wall').click();
      await t.walled('hosting_requests', 'Your site answered the 10,000 requests your plan has this month and is paused until the first.');
      await run.shot('desktop-wall-hosting');

      // ── paying in the browser, then "look again": the plan is Starter, the wall and the meters are gone ─────────
      await t.toPlans();
      state.fp.on = false; // (Starter was paid for on the website)
      await shell.getByRole('button', { name: 'I am done, look again' }).click();
      await t.wall().waitFor({ state: 'detached' });
      await meters().waitFor({ state: 'detached' });
      const after = await run.open('g-billing', 'plan');
      await after.locator('.bl-plan.is-mine').getByRole('heading', { name: 'Starter' }).waitFor();
      await after.getByTestId('plan-limits').getByTestId('limit-social_accounts').getByText('No limit').waitFor();
      assert.equal(await after.getByTestId('plan-limits').getAttribute('data-free'), null);
      assert.equal(await shell.getByTestId('plan-meters').count(), 0, 'a paid plan has no daily count to show');
      const overview = await run.open('g-home', 'dashboard');
      assert.equal(await overview.getByTestId('plan-limits').count(), 0, 'the Overview of a paid workspace shows no limits');
      await run.shot('desktop-paid-after-look-again');
      run.clean();
    } finally {
      await t.run.done();
    }
  },
);

test(
  'an older server without the limits route leaves the app as it is today: no meter, no wall, no error',
  { timeout: 120000 },
  async () => {
    const t = await begin('free-plan-absent', { on: true, absent: true, reached: { credits: true } });
    const { run, shell, press, yes, field } = t;
    try {
      const home = await run.open('g-home', 'dashboard');
      await home.getByText('Credits', { exact: true }).first().waitFor();
      await shell.waitForTimeout(500);
      assert.equal(await shell.getByTestId('plan-meters').count(), 0);
      assert.equal(await home.getByTestId('plan-limits').count(), 0);
      const plan = await run.open('g-billing', 'plan');
      await plan.getByTestId('plan-overview').waitFor();
      assert.equal(await plan.getByTestId('plan-limits').count(), 0);
      assert.equal(
        run.asked().filter((r) => r === 'GET /billing/plan-limits').length,
        1,
        'the missing route is asked once, not on every screen',
      );
      // a refusal of the old shape is what it was: the server's words in the form, no wall
      const tasks = await run.open('g-home', 'tasks');
      await press('New task', tasks);
      await field('What needs to be done?').fill('Show the tide times by the door');
      await yes('Submit task');
      await shell.locator('.dialog').getByText('Your credits are used up.').waitFor();
      assert.equal(await shell.getByTestId('plan-wall').count(), 0);
      await shell.locator('.dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
      run.clean();
    } finally {
      await t.run.done();
    }
  },
);
