// ORKOSI_CONTRACT_ROOT must be a local Orkosi checkout with its dependencies already available.
// Run alone under node --test with an isolated home and the synthetic launch harness.
import test from 'node:test';
import assert from 'node:assert/strict';
import { contract } from './task-contract.mjs';
import { signedIn, signInFixture } from './orkosi-helper.mjs';

const root = process.env.ORKOSI_CONTRACT_ROOT;
const detail = '/tasks/501';
const everything = '/tasks/501/everything',
  credits = '/tasks/501/credits';
const call = { id: 1, model_served: 'gpt-5', fallback_model: 'claude-sonnet-5', provider_cost_usd: '0.0032', prompt_tokens: 1024 };
const mixed = [
  call,
  { ...call, id: 2, provider_cost_usd: 0 },
  { ...call, id: 3, provider_cost_usd: null },
  { ...call, id: 4, provider_cost_usd: null, estimated_cost_usd: 99, cost_source: 'estimate' },
];

test('task contract over isolated Express routers and the Desktop session', { skip: !root, timeout: 120000 }, async (t) => {
  const { read, readAdmin, state } = await contract(root, t);
  state.calls = mixed;
  const owner = state.user;
  const admin = { ...owner, id: 'platform', role: 'super_admin' };
  state.user = null;
  for (const route of [everything, credits]) assert.equal((await read(route)).status, 401);
  state.user = owner;
  const customer = (await read(everything)).body;
  assert.equal(customer.calls.length, 4);
  assert.doesNotMatch(JSON.stringify(customer), /receipt|provider_cost_usd|estimated_cost_usd|prompt_tokens|0\.0032|attribution/);
  assert.equal(customer.calls[0].execution.fallback, true);
  assert.equal((await read(credits)).body.data.charged.total, 12.3);
  state.user = { ...owner, tenant_id: '22222222-2222-4222-8222-222222222222' };
  for (const route of [detail, everything, credits]) assert.equal((await read(route)).status, 404);
  state.user = admin;
  const partial = (await readAdmin(everything)).body;
  assert.equal(partial.totals.attribution.coverage, 'partial');
  assert.equal(partial.totals.provider_cost_usd, null);
  assert.deepEqual(
    partial.calls.map((c) => c.receipt.kind),
    ['reported', 'reported', 'missing', 'estimated'],
  );
  assert.deepEqual((await readAdmin(everything)).body.calls, partial.calls);
  state.calls = Array.from({ length: 2001 }, (_, id) => ({ ...call, id }));
  assert.equal((await readAdmin(everything)).body.totals.attribution.coverage, 'truncated');
  state.calls = [call, { ...call, id: 2 }];
  const retry = (await readAdmin(everything)).body;
  assert.equal(retry.totals.attribution.reported_usd, 0.0064);
  assert.equal(retry.totals.attribution.coverage, 'complete');
  state.calls = mixed;
  // A scoped server must scrub receipts even if the signed-in user also has an admin role.
  const scoped = state.windowed;
  if (scoped) assert.doesNotMatch(JSON.stringify((await read(everything)).body), /receipt|provider_cost_usd|attribution/);
  let legacy = false,
    held;
  const run = await signedIn({
    name: 'task-contract',
    before({ api }) {
      api.state.me = { id: admin.id, role: admin.role };
      api.state.fp.on = true;
      const answer = api.answer.bind(api);
      api.answer = async (method, route, opts) => {
        if (method === 'GET' && (route === detail || route === credits || route === everything)) {
          if (legacy && route !== detail)
            return route === credits
              ? { status: 200, body: { data: { estimated: {}, charged: { upfront: 9 } } } }
              : { status: 200, body: { calls: [{ model_served: 'raw-internal', provider_cost_usd: 13 }] } };
          const result = await read(route);
          if (held && route === everything) {
            held.ready();
            await held.wait;
          }
          return result;
        }
        const out = await answer(method, route, opts);
        if (route === '/billing/plan-limits')
          for (const limit of out.body.data.limits) limit.resets_at = new Date(Date.now() - 10000).toISOString();
        return out;
      };
    },
  });
  const { shell } = run;
  shell.setDefaultTimeout(5000);
  const wait = async (text) => shell.getByText(text).first().waitFor();
  const open = async () => {
    const tasks = await run.open('g-home', 'tasks');
    await tasks.getByText('Add opening hours to the home page').click();
    await tasks.getByRole('button', { name: 'Models used by Orkosi' }).press('Enter');
  };
  const toggle = async () => shell.getByRole('button', { name: 'Models used by Orkosi' }).press('Space');
  const switchTo = async (user) => {
    await shell.evaluate(() => window.desktop.invoke('session:sign-out'));
    await shell.waitForSelector('.signin');
    state.user = user;
    run.standIn.api.state.me = { id: user.id, role: user.role };
    await signInFixture(shell);
  };
  try {
    await open();
    await wait(/Remote · Served Test Five/);
    assert.equal(await shell.getByTestId('plan-meters').count(), 0);
    await wait(/Charged 12[.,]3 credits/);
    if (scoped) {
      await wait('Fallback · Served · Test Five · Requested · Test Sonnet · 4 calls');
      assert.doesNotMatch(await shell.innerText('body'), /Provider reported|USD |Partial provider costs/);
      await run.shot('contract-user-view');
    } else {
      await wait(/Provider reported USD 0[.,]0032 per call/);
      await wait(/Provider reported USD 0[.,]00 per call/);
      await wait(/Fallback · Served · Test Five · Requested · Test Sonnet/);
      assert.doesNotMatch(await shell.innerText('body'), /USD 99|USD 0[.,]0032 per call · 2/);
      await wait('Partial provider costs · 2 of 4 calls reported');
      await run.shot('contract-legacy-admin');
    }
    await toggle();
    state.calls = [call, { ...call, id: 2 }];
    await toggle();
    await wait(scoped ? /Requested · Test Sonnet · 2 calls/ : /Provider reported USD 0[.,]0032 per call · 2 calls/);
    await toggle();
    state.calls = null;
    await toggle();
    await wait('Model reports unavailable. Try again.');
    state.calls = [call];
    await shell.getByRole('button', { name: 'Retry model reports' }).click();
    await wait(scoped ? /Requested · Test Sonnet · 1 call/ : /Provider reported USD 0[.,]0032 per call/);
    await toggle();
    const ready = Promise.withResolvers(),
      release = Promise.withResolvers();
    held = { ready: ready.resolve, wait: release.promise };
    await toggle();
    await ready.promise;
    state.amount = 0;
    state.calls = mixed;
    try {
      await switchTo(owner);
    } finally {
      held = null;
      release.resolve();
    }
    await open();
    await wait('Fallback · Served · Test Five · Requested · Test Sonnet · 4 calls');
    await wait(/Charged 0 credits/);
    assert.doesNotMatch(await shell.innerText('body'), /Provider reported|USD |Partial provider costs/);
    await run.shot('contract-customer');
    await shell.locator('.rail .used-strip').press('Enter');
    const panel = shell.getByRole('dialog', { name: 'Provider usage' });
    await panel.getByRole('button', { name: /Orkosi/ }).press('Space');
    await panel
      .getByText(/Reset time passed/)
      .first()
      .waitFor();
    assert.match(await panel.innerText(), /Stale · 24% used/);
    await run.shot('contract-expired');
    await shell.keyboard.press('Escape');
    state.pending = true;
    await switchTo({ ...owner, id: 'pending' });
    await open();
    await wait(/Charge pending/);
    assert.doesNotMatch(await shell.innerText('body'), /Charged 0 credits/);
    state.pending = false;
    state.amount = null;
    await switchTo({ ...owner, id: 'missing' });
    await open();
    await wait(/Billing unavailable/);
    await wait('Task not found');
    legacy = true;
    await switchTo({ ...owner, id: 'legacy' });
    await open();
    await wait('No model reports available.');
    await wait('Unavailable');
    assert.doesNotMatch(await shell.innerText('body'), /raw-internal|Provider reported|Charged [09] credits/);
    run.clean();
  } finally {
    await run.done();
  }
});
