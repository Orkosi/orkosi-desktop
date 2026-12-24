/**
 * orkosi-r2-acct.e2e.mjs — the billing, account and settings screens brought to the website's level, in the real app
 * against the local stand-in: Credits as a dashboard, the Plan overview and its meter, Setup (paused, running with
 * the time left ticking, what to build next, a booked retry), Activity as a timeline, Products with tiles and prices,
 * the agents' week, the team tiles, a locked model, the repositories meter, a device's region, an invoice's tokens.
 *
 *   node --test --test-concurrency=1 test/e2e/orkosi-r2-acct.e2e.mjs      SHOTS=<dir> keeps pictures, SCHEME=dark the dark look
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { signedIn } from './orkosi-helper.mjs';

/** A picture of the whole page, what is under the fold too. */
async function look(run, name, at = null) {
  if (!process.env.SHOTS) return;
  if (at) await at.scrollIntoViewIfNeeded();
  else await run.shell.evaluate(() => document.querySelector('.ok-page')?.scrollTo(0, 0));
  await run.shot(name);
  const tall = await run.shell.evaluate(() => {
    const page = document.querySelector('.ok-page');
    if (!page || page.scrollHeight <= page.clientHeight + 40) return false;
    page.scrollTo(0, page.scrollHeight);
    return true;
  });
  if (tall) await run.shot(`${name}-below`);
}

/** The route is asked within a moment of a press (a read again keeps what is shown: there is no loading state to wait on). */
async function askedSoon(run, route) {
  const seen = [];
  for (let n = 0; n < 50; n += 1) {
    seen.push(...run.asked());
    if (seen.some((r) => route.test(r))) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(`${route} was asked: ${seen.join(', ')}`);
}

/** The locator's text reads as the pattern within a moment (a figure that moves every second is read, not waited on). */
async function textSoon(locator, pattern) {
  let text = '';
  for (let n = 0; n < 50; n += 1) {
    text = (
      (await locator
        .first()
        .textContent()
        .catch(() => '')) || ''
    )
      .replace(/\s+/g, ' ')
      .trim();
    if (pattern.test(text)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(`${pattern} was read: "${text}"`);
}

test('credits: the period, where the month is heading, the breakdowns and the AI usage', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct' });
  const { shell } = run;
  const says = (words) => shell.getByText(words).first().waitFor({ timeout: 15000 });
  const settled = () =>
    shell.waitForFunction(() => !document.querySelector('.ok-place .ok-state, .ok-place [data-state="loading"]'), null, { timeout: 15000 });
  try {
    const page = await run.open('g-billing', 'credits');

    // the period: its four figures, the two charts, the days switch asks the server again
    const usage = page.getByTestId('credits-usage');
    await usage.getByText('Credits spent').waitFor();
    await usage.getByText('1,840', { exact: true }).first().waitFor();
    await usage.getByRole('img', { name: 'Credits used per day' }).waitFor();
    await usage.getByRole('img', { name: 'Charges per day' }).waitFor();
    assert.ok((await usage.getByText(/days? with usage/).count()) >= 1, 'the active days are said');
    assert.equal(await usage.getByText('Per active day').count(), 1);

    // where the month is heading: the balance, the pace and the days it lasts, from the meter
    const heading = page.getByTestId('credits-heading');
    await heading.getByText('Balance lasts', { exact: true }).waitFor();
    await heading.getByText(/^\d[\d,]* days$/).waitFor();
    await heading.getByText('AI tokens').waitFor();
    assert.ok(/GET \/billing\/meter\/debits/.test(run.asked().join(' ')), 'the meter was read');

    // the breakdowns: shares by kind, "returned" for a refund, the teammate view, the share column
    await usage.getByText('Agent tasks').waitFor();
    await says('60 returned');
    await usage.getByText('bruno@harbor.test').waitFor();
    await usage.getByText('Not tied to one product').waitFor();
    await usage.getByText('81.5%').first().waitFor();
    await look(run, 'credits-usage');

    // seven days: the server is asked with the new window and the page settles again
    await shell.getByRole('tab', { name: '7 days', exact: true }).first().click();
    await askedSoon(run, /GET \/credits\/usage-breakdown/);
    await settled();
    await usage.getByText('Credits spent').waitFor();

    // the AI usage: the four tiles, usage by model with its shares, the refunds line, the latest calls
    await shell.getByRole('tab', { name: 'AI usage', exact: true }).click();
    await settled();
    const ai = page.getByTestId('credits-ai');
    await ai.getByText('Average charge a call').waitFor();
    await ai.getByText('8.22').waitFor();
    await ai.getByText('after refunds', { exact: true }).waitFor();
    await ai.getByText('DeepSeek V4 Pro').first().waitFor();
    await ai.getByText('68.2%').first().waitFor();
    await ai.getByText(/60 credits given back in 2 refunds/).waitFor();
    await ai.getByRole('img', { name: 'AI credits used per day' }).waitFor();
    await ai.getByText('Model call: DeepSeek V4 Pro').waitFor();
    // where every credit went: two views that add up, the refunds line with "returned", the share of what was charged
    await ai.getByText(/^By model and service, last 30 days$/).waitFor();
    await ai.getByText('Image API').first().waitFor();
    assert.ok((await ai.getByText('2 refunds').count()) >= 2, 'the refunds line is in both views');
    await ai.getByText('63.2%').first().waitFor();
    await look(run, 'credits-ai', ai);
    run.clean();
  } finally {
    await run.done();
  }
});

test('plan: the overview tiles and what the plan allows', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct-plan' });
  try {
    const page = await run.open('g-billing', 'plan');
    const over = page.getByTestId('plan-overview');
    // the balance in credits, its worth and what was received; the window the "used" tile counts from
    await over.getByText('Credit balance').waitFor();
    await over.getByText('48,200', { exact: true }).waitFor();
    await over.getByText('Worth $482.00 · 52,000 credits received to date').waitFor();
    await over.getByText(/^Used since /).waitFor();
    await over.getByText("Credits used since your plan's current period began").waitFor();
    await over.getByText('1,840', { exact: true }).waitFor();
    // the plan from every product's own line, never one name for two products
    await over.getByText('2 products on a plan').waitFor();
    await over.getByText(/^1 on Starter, 1 on Free forever · \$25\.00 a month in total · renews /).waitFor();
    await over.getByText('Visa ···· 4242').waitFor();
    await over.getByText('Expires 12/2028').waitFor();
    // what the plan allows: the products on a paid plan and the one that is not; the open tasks against no limit
    const products = over.getByTestId('plan-products');
    await products.getByText('1 product is on a paid plan and adds monthly credits.').waitFor();
    await products.getByText('Not on a paid plan, so it adds no monthly credits: Quay Books.').waitFor();
    const tasks = over.getByTestId('plan-open-tasks');
    await tasks.getByText('3', { exact: true }).waitFor();
    await tasks.getByText(/^This workspace has no limit on how many agent tasks are open at once/).waitFor();
    assert.equal(await tasks.getByRole('meter').count(), 0, 'no meter without a limit');
    await look(run, 'plan-overview');
    run.clean();
  } finally {
    await run.done();
  }
});

test(
  'plan › meter: the alerts of the month dismissed one by one, the hosting spending limit saved and put back',
  { timeout: 240000 },
  async () => {
    const run = await signedIn({ name: 'r2-acct-meter' });
    const { shell } = run;
    const says = (words) => shell.getByText(words).first().waitFor({ timeout: 15000 });
    try {
      const page = await run.open('g-billing', 'plan');
      await page.getByRole('tab', { name: 'Meter' }).click();
      // the alerts: only those the meter has really reached and nobody dismissed; a dismissed one is gone after the press
      const alerts = page.getByTestId('meter-alerts');
      await alerts.getByText('Build minutes: all of what your plan includes this month is used.').waitFor();
      await alerts.getByText('Requests to your site: 80% of what your plan includes this month is used.').waitFor();
      assert.equal(await alerts.getByRole('listitem').count(), 2, 'the acknowledged 50% alert is not said');
      await look(run, 'plan-meter', alerts);
      run.asked();
      await alerts.getByRole('listitem').first().getByRole('button', { name: 'Dismiss' }).click();
      await askedSoon(run, /POST \/billing\/alerts\/acknowledge/);
      await alerts.getByText('Build minutes: all of what your plan includes this month is used.').waitFor({ state: 'detached' });
      assert.equal(await alerts.getByRole('listitem').count(), 1);
      // the spending limit: the plan default, then a limit of the company's own, then the default again, then a wrong word
      await page.getByText('The plan default: $50.00 a month').waitFor();
      const words = page.getByTestId('spend-cap-words');
      await words.getByText('Charged this month: $12.50. Left under the limit: $37.50.').waitFor();
      const field = page.getByLabel('Monthly limit (USD)');
      assert.equal(await field.inputValue(), '50.00');
      await field.fill('20');
      await page.getByRole('button', { name: 'Save limit' }).click();
      await says('Limit saved.');
      await page.getByText('Your limit: $20.00 a month').waitFor();
      await words.getByText('Charged this month: $12.50. Left under the limit: $7.50.').waitFor();
      await look(run, 'plan-spend-cap', page.getByTestId('spend-cap'));
      await page.getByRole('button', { name: 'Use plan default' }).click();
      await says('The plan default applies again.');
      await page.getByText('The plan default: $50.00 a month').waitFor();
      run.asked();
      await field.fill('ten');
      await page.getByRole('button', { name: 'Save limit' }).click();
      await page.getByText('Enter a dollar amount, or leave it empty for the plan default.').waitFor();
      assert.ok(!run.asked().some((r) => /PUT/.test(r)), 'a wrong word is not sent');
      run.clean();
    } finally {
      await run.done();
    }
  },
);

const SETUP_STAGES = ['database', 'code_repo', 'website_copy', 's3_storage', 'dns', 'hosting', 'env_vars', 'verify', 'activate'];
const setupStages = (until) =>
  Object.fromEntries(
    SETUP_STAGES.map((key, n) => [
      key,
      {
        number: n + 1,
        label: key,
        status: n < until ? 'done' : n === until ? 'running' : 'pending',
        error: null,
        started_at: n <= until ? new Date(Date.now() - (400 - n) * 60000).toISOString() : null,
        completed_at: n < until ? new Date(Date.now() - (399 - n) * 60000).toISOString() : null,
        details: {},
      },
    ]),
  );

test(
  'setup: a paused product is not live; the time left ticks; what to build next is started by its owner',
  { timeout: 240000 },
  async () => {
    const run = await signedIn({ name: 'r2-acct-setup' });
    const { shell } = run;
    const state = run.standIn.api.state;
    const says = (words) => shell.getByText(words).first().waitFor({ timeout: 15000 });
    try {
      // a finished setup whose site is paused since the paid plan ended: Paused, with the way back
      state.accountSetup.paused = { kind: 'plan_ended', since: '2026-12-20', until: '2027-01-19', at: '2026-12-20T09:00:00Z' };
      let page = await run.open('g-settings', 'setup');
      await page.getByText('Paused', { exact: true }).waitFor();
      assert.equal(await page.getByText('Live', { exact: true }).count(), 0, 'a paused product never reads Live');
      await page
        .getByText(/^Your paid plan ended on 20 Dec 2026\. Visitors see a holding page instead of your site\./)
        .first()
        .waitFor();
      await page.getByRole('button', { name: 'Pick a plan' }).waitFor();
      await look(run, 'setup-paused');

      // a setup that runs: the stage's "so far" moves between reads, the time left counts down, the next step is named
      state.accountSetup = {
        provisioning_status: 'running',
        progress: 55,
        steps: setupStages(5),
        setup: { state: 'running', message: null, reason: null, retry_at: null, attempts: 1, max_attempts: 3 },
        current_step: { key: 'hosting', number: 6, label: 'Hosting', doing: 'Building and deploying your app' },
        setup_phase: { phase: 'running', steps_done: 5, steps_total: 9, current_step: { number: 6, label: 'Hosting' } },
        eta: {
          remaining_seconds: 300,
          sample_runs: 12,
          current_step_elapsed_seconds: 95,
          current_step_expected_seconds: 231,
          next: 'Then the configuration is written and the deployment verified.',
          per_step: { database: 1, code_repo: 49, hosting: 231, activate: 105 },
        },
        first_tasks: {
          items: [
            {
              key: 'landing',
              label: 'Landing page for your business',
              purpose: 'The first page visitors see.',
              task_id: '505',
              status: 'in_progress',
              state: 'working',
            },
            {
              key: 'brand',
              label: 'Logo and brand kit',
              task_id: '503',
              state: 'stopped',
              waits_for: 'choice',
              estimated_credits: 300,
              covered: true,
              starts_after_landing: true,
            },
            {
              key: 'booking',
              label: 'Booking page',
              task_id: '507',
              state: 'stopped',
              waits_for: 'choice',
              estimated_credits: 900,
              covered: false,
              credit_action: 'buy_credits',
            },
            {
              key: 'menu',
              label: 'Menu page',
              task_id: '506',
              state: 'stopped',
              waits_for: 'choice',
              estimated_credits: 400,
              covered: true,
              needs_first: [{ label: 'Logo and brand kit' }],
            },
          ],
        },
        paused: null,
      };
      page = await run.open('g-settings', 'setup');
      await page.getByText('In progress', { exact: true }).first().waitFor();
      const left = page.getByTestId('setup-time-left');
      await textSoon(left, /^About 4 min \d+ s left · based on the last 12 setups$/);
      const first = (await left.textContent()).trim();
      await page.getByTestId('setup-next').getByText('Then the configuration is written and the deployment verified.').waitFor();
      await textSoon(
        page.getByText('Hosting', { exact: true }).locator('..'),
        /Building and deploying your app · 1 min \d+ s so far · usually about 3 min 51 s/,
      );
      await shell.waitForFunction((was) => document.querySelector('[data-testid="setup-time-left"]')?.textContent.trim() !== was, first, {
        timeout: 5000,
      });
      await look(run, 'setup-running');

      // choose what to build next: three rows, one started by its owner, one offered credits, one that waits for another
      const choose = page.getByTestId('setup-choose-next');
      await choose.getByText('Logo and brand kit', { exact: true }).waitFor();
      await choose.getByText('About 300 credits. Starts after your landing page.').waitFor();
      await choose.getByText('About 400 credits. Start Logo and brand kit first.').waitFor();
      await choose.getByRole('button', { name: 'Buy credits to start Booking page' }).waitFor();
      assert.equal(await choose.getByText('Not started').count(), 3);
      assert.equal(await page.getByText('Landing page for your business').count(), 1, 'a started first task stays in its own list');
      await look(run, 'setup-choose-next', choose);
      run.asked();
      await choose.getByRole('button', { name: 'Start Logo and brand kit' }).click();
      await says('Logo and brand kit is started.');
      await askedSoon(run, /POST \/customer\/tasks\/503\/resume/);
      await choose.getByText('Started', { exact: true }).waitFor();
      assert.equal(await choose.getByText('Not started').count(), 2);

      // a retry the platform booked is not a failure
      state.accountSetup.provisioning_status = 'failed';
      state.accountSetup.setup = { state: 'retrying', retry_at: new Date(Date.now() + 600000).toISOString(), attempts: 2, max_attempts: 3 };
      page = await run.open('g-settings', 'setup');
      await page.getByText('Retrying', { exact: true }).waitFor();
      await page.getByText(/^Orkosi retries by itself at .*\. Nothing to do on your side\.$/).waitFor();
      assert.equal(await page.getByText('Setup needs a decision').count(), 0);
      run.clean();
    } finally {
      await run.done();
    }
  },
);

test('account: the activity as a timeline, the products with their prices, the agents with their week', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct-account' });
  const state = run.standIn.api.state;
  try {
    // the activity: a rail of marks, the sentence, then when · who · kind; a spend says what was charged and refunded
    state.accountEvents0.unshift({
      id: 'billing-9',
      kind: 'billing',
      action: 'billing.spend',
      actor: null,
      actor_user_id: null,
      title: null,
      details: { amount_cents: -180, spent_cents: 220, refunded_cents: 40, category: 'task', task_id: 502 },
      created_at: new Date(Date.now() - 3600000).toISOString(),
    });
    let page = await run.open('g-settings', 'activity');
    const timeline = page.getByTestId('activity-timeline');
    await timeline.getByText(/^180 credits spent on Task #502 \(220 credits charged, 40 credits refunded\)$/).waitFor();
    await timeline.getByText('1 hour ago · Orkosi · Credits').waitFor();
    await timeline
      .getByText(/· You · Tasks$/) // Ana is the signed-in person
      .first()
      .waitFor();
    assert.ok((await timeline.locator('li[data-kind]').count()) >= 5, 'the rows stand on the rail');
    await look(run, 'activity-timeline');
    await page.getByLabel('Activity type').selectOption('team');
    await timeline.getByText('ben@harbor.test was invited as member').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await timeline.getByText('1 hour ago · Orkosi · Credits').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Clear filters' }).count(), 0);

    // the products: three tiles, a price line per product, what the next product adds to the bill
    state.accountQuote = 'billed_line';
    page = await run.open('g-settings', 'products');
    await page.getByText('Monthly cost').waitFor();
    await page.getByText('per month, every product together').waitFor();
    await page
      .getByText(/\$49\.00 a month · Pro plan/)
      .first()
      .waitFor();
    await page
      .getByTestId('next-product-price')
      .getByText(/^This product starts on Starter: \$25\.00 a month\./)
      .waitFor();
    await look(run, 'products-tiles');

    // the agents: the week of credits on the first view
    page = await run.open('g-settings', 'persona-agents');
    const week = page.getByTestId('agents-week');
    await week.getByRole('img', { name: 'Credits per day' }).waitFor();
    await page.getByText(/^\d[\d,]* credits in 14 turns\.$/).waitFor();
    await look(run, 'agents-week');
    run.clean();
  } finally {
    await run.done();
  }
});

test(
  'settings: the team tiles, a locked model said as such, the repositories as a share, the region of a device',
  { timeout: 240000 },
  async () => {
    const run = await signedIn({ name: 'r2-acct-settings' });
    const state = run.standIn.api.state;
    try {
      // the team: two tiles from the two lists already read
      let page = await run.open('g-settings', 'team');
      const people = state.bsMembers.length;
      const pending = state.bsInvites.filter((i) => i.status === 'pending').length;
      await page.getByText('Pending invitations').waitFor();
      await page.locator('.ok-stat', { hasText: 'Members' }).getByText(String(people), { exact: true }).waitFor();
      await page.locator('.ok-stat', { hasText: 'Pending invitations' }).getByText(String(pending), { exact: true }).waitFor();
      await look(run, 'team-tiles');

      // the models: the locked one is in the list, disabled, with the reason
      page = await run.open('g-settings', 'settings:models');
      const option = page.getByLabel('Tasks (code)', { exact: true }).locator('option', { hasText: 'Claude Opus 5' });
      await option.waitFor({ state: 'attached' });
      assert.equal(await option.isDisabled(), true);
      assert.match(await option.textContent(), /\(not in your plan: move to a higher one to use it\)$/);

      // the profile: the repositories open to the person, as a share
      state.bsGithub = 'ana-harbor';
      page = await run.open('g-settings', 'settings:profile');
      await page.getByText('1 of 1 repositories open to you').waitFor();
      const meter = page.getByTestId('github-repos').getByRole('meter');
      await meter.waitFor();
      assert.equal(await meter.getAttribute('aria-valuenow'), '100');
      await look(run, 'profile-repos', page.getByTestId('github-repos'));

      // security: the region of a device in words when the server names one, never a code
      state.bsSessions[0].region = 'Lisboa';
      page = await run.open('g-settings', 'settings:security');
      await page.getByText(/^Lisboa, Portugal, address 192\.0\.2\.10/).waitFor();
      await page.getByText(/^Spain, address 192\.0\.2\.44/).waitFor();
      await look(run, 'security-devices', page.getByText('Signed-in devices'));
      run.clean();
    } finally {
      await run.done();
    }
  },
);

test('invoices: the tokens an invoice carries', { timeout: 240000 }, async () => {
  const run = await signedIn({ name: 'r2-acct-invoices' });
  try {
    const page = await run.open('g-billing', 'invoices');
    await page.getByText('HARBOR-0012').first().click();
    await page.getByText('1 × Orkosi Starter (at $25.00 / month)').waitFor();
    const tokens = page.locator('.ok-panel', { hasText: 'Tokens' });
    await tokens.getByText('620,000').waitFor();
    await tokens.getByText('120,000').waitFor();
    await tokens.getByText('Over the plan').waitFor();
    await look(run, 'invoice-tokens', tokens);
  } finally {
    await run.done();
  }
});
