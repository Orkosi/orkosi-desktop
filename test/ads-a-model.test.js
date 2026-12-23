'use strict';

/**
 * ads-a-model.test.js — what the Paid Ads screens decide without React: why a row has no numbers, how far a campaign
 * is from its limit, which actions a row offers, why it is paused, a country by its name, the body a campaign form
 * sends, and the families and badges of the creatives.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const model = () => import('../src/renderer/src/orkosi/screens/ads/_campaign-model.js');
const creatives = () => import('../src/renderer/src/orkosi/screens/ads/_creative-model.js');

test('a row without numbers says why, and what gets them', async () => {
  const { metricsHint, hasMetrics } = await model();
  assert.equal(metricsHint({ metrics_status: 'ok' }), null);
  assert.equal(metricsHint({}), null);
  assert.deepEqual(metricsHint({ metrics_status: 'not_published', provider: 'meta' }), {
    words: 'No numbers: not published yet.',
    tone: 'muted',
    action: null,
  });
  assert.equal(metricsHint({ metrics_status: 'never_synced', provider: 'meta' }).action, 'sync');
  const failed = metricsHint({ metrics_status: 'sync_error', provider: 'meta', sync_error: 'meta: token expired' });
  assert.equal(failed.tone, 'bad');
  assert.match(failed.words, /token expired/);
  assert.equal(metricsHint({ metrics_status: 'provider_not_configured', provider: 'google', imported: true }).action, 'accounts');
  assert.equal(hasMetrics({ metrics_status: 'not_published' }), false);
  assert.equal(hasMetrics({}), true);
});

test('the spend against the limit: the cap first, the lifetime budget next, nothing without pacing', async () => {
  const { capMeter } = await model();
  assert.equal(capMeter({}), null);
  const cap = capMeter({ budget: { spent_total_cents: 4500, spend_cap_cents: 10000, budget_alert_pct: 80, budget: {} } });
  assert.deepEqual(cap, { kind: 'cap', spent: 4500, total: 10000, pct: 45, tone: 'ok' });
  assert.equal(capMeter({ budget: { spent_total_cents: 9000, spend_cap_cents: 10000, budget: {} } }).tone, 'warn');
  assert.equal(capMeter({ budget: { spent_total_cents: 12000, spend_cap_cents: 10000, budget: {} } }).pct, 100);
  const lifetime = capMeter({ budget: { spent_total_cents: 100, budget: { lifetime_cents: 400 } } });
  assert.equal(lifetime.kind, 'lifetime');
  assert.equal(lifetime.pct, 25);
  assert.deepEqual(capMeter({ budget: { spent_total_cents: 700, budget: { daily_cents: 1000 } } }), {
    kind: 'none',
    spent: 700,
    total: 0,
    pct: 0,
    tone: null,
  });
});

test('the actions of a row follow its state; an imported campaign is steered, not edited', async () => {
  const { rowActions } = await model();
  const ids = (c) => rowActions(c).map((a) => a.id);
  assert.deepEqual(ids({ status: 'draft', provider: 'meta' }), ['publish', 'dry-run', 'edit', 'duplicate', 'delete']);
  assert.deepEqual(ids({ status: 'active', provider: 'meta', external_id: 'c1' }), [
    'pause',
    'dry-run',
    'sync',
    'edit',
    'duplicate',
    'delete',
  ]);
  const paused = rowActions({ status: 'paused', provider: 'meta', external_id: 'c1' });
  assert.equal(paused[0].id, 'resume');
  assert.equal(paused[0].disabled, false);
  const blocked = rowActions({
    status: 'paused',
    provider: 'meta',
    external_id: 'c1',
    paused_reason: 'spend_cap',
    budget: { cap_reached: true, auto_pause_at_cap: true },
  });
  assert.equal(blocked[0].disabled, true);
  assert.match(blocked[0].why, /Raise the spending limit/);
  const imported = rowActions({ status: 'active', provider: 'google', imported: true, external_id: 'g1' });
  assert.deepEqual(
    imported.map((a) => a.id),
    ['pause', 'sync', 'edit', 'delete'],
  );
  assert.equal(imported.at(-1).label, 'Remove from this list');
  assert.equal(rowActions({ status: 'draft', provider: 'meta' }).at(-1).danger, true);
});

test('why a campaign is paused is said with its next step', async () => {
  const { pausedWords, notSentReason, adsNotLive } = await model();
  assert.equal(pausedWords({}), '');
  assert.match(pausedWords({ paused_reason: 'spend_cap' }), /^Paused at its spending limit\. Raise the limit/);
  assert.match(pausedWords({ paused_reason: 'staged', provider: 'meta' }), /Sent to Meta paused/);
  assert.equal(pausedWords({ paused_reason: 'budget_exhausted' }), 'Paused: budget exhausted.');
  assert.equal(notSentReason({ sync_status: 'error', sync_error: 'meta: The audience is too narrow.' }), 'The audience is too narrow.');
  assert.equal(notSentReason({ external_id: 's1', sync_status: 'error', sync_error: 'x' }), null);
  assert.deepEqual(
    adsNotLive([{ id: 1, external_id: 'a' }, { id: 2 }, { id: 3, status: 'archived' }]).map((a) => a.id),
    [2],
  );
});

test('a country by its name, found as it is typed, never twice', async () => {
  const { countryName, findCountries } = await model();
  assert.equal(countryName('pt'), 'Portugal');
  assert.equal(countryName(''), '');
  const found = findCountries('portu');
  assert.equal(found[0].code, 'PT');
  assert.equal(findCountries('portu', ['PT']).length, 0);
  assert.equal(findCountries('').length, 0);
});

test('the body of the campaign form: the budget where it is counted, the targeting, what the network has fixed', async () => {
  const { initialForm, campaignBody, applyIcpTargeting, formProblems, AUTO_PIXEL, ON_AD_SETS } = await model();
  const form = {
    ...initialForm(null),
    name: 'Autumn tables',
    budget: '15',
    countries: ['PT'],
    gender: 'female',
    interests: [{ id: '1', name: 'Brunch', path: [] }],
  };
  const made = campaignBody(form, { productSlug: 'harbor-cafe', provider: 'meta' });
  assert.equal(made.daily_budget_cents, 1500);
  assert.equal(made.lifetime_budget_cents, null);
  assert.deepEqual(made.targeting.genders, ['female']);
  assert.deepEqual(made.targeting.interests, [{ id: '1', name: 'Brunch' }]);
  assert.equal(made.tracking_pixel_id, null);
  const published = campaignBody({ ...form, pixel: '9', objective: 'OUTCOME_SALES' }, { published: true, editing: true, provider: 'meta' });
  assert.equal('objective' in published, false);
  assert.equal('tracking_pixel_id' in published, false);
  const perSet = campaignBody({ ...form, kind: ON_AD_SETS }, { provider: 'meta' });
  assert.equal(perSet.daily_budget_cents, null);
  assert.equal(formProblems({ ...form, countries: [] }).length > 0, true);
  assert.equal(formProblems({ ...form, budget: '0.5' }, { minBudgetCents: 100 }).length > 0, true);
  assert.deepEqual(formProblems(form), []);
  const filled = applyIcpTargeting(form, {
    targeting: { countries: ['es'], age_min: 28, age_max: 55, genders: ['male'], interests: [{ id: '2', name: 'Travel' }] },
  });
  assert.deepEqual(filled.countries, ['PT', 'ES']);
  assert.equal(filled.from, '28');
  assert.equal(filled.gender, 'male');
  assert.equal(
    filled.interests.some((i) => i.id === '2'),
    true,
  );
  assert.equal(initialForm(null).pixel, AUTO_PIXEL);
});

test('the creatives: a family is its formats together, and the badges say how its ads stand', async () => {
  const { groupFamilies, badgesOf, formatOf, isVideoCreative, ctaLabel } = await creatives();
  const rows = [
    { id: '501', headline: 'Brunch', format: 'square', created_at: '2026-01-02', ads: { on_network: 2, behind: 1, refused: 0 } },
    { id: '503', parent_id: '501', format: 'portrait', created_at: '2026-01-02' },
    { id: '502', headline: 'Quiet', format: 'landscape', created_at: '2026-01-03', kind: 'video', video_url: 'v.mp4', ads: { refused: 1 } },
    { id: '504', parent_id: '999', format: 'square', created_at: '2026-01-01' },
  ];
  const families = groupFamilies(rows);
  assert.deepEqual(
    families.map((f) => [f.master.id, f.children.map((c) => c.id)]),
    [
      ['502', []],
      ['501', ['503']],
      ['504', []],
    ],
  );
  const words = (f) => badgesOf(f.master, [f.master, ...f.children]).map((b) => b.words);
  assert.deepEqual(words(families[1]), ['2 ads on Meta', '1 showing an earlier version']);
  assert.deepEqual(words(families[0]), ['Video', '1 refused by Meta']);
  assert.equal(formatOf({ format: 'odd' }), 'square');
  assert.equal(isVideoCreative(rows[2]), true);
  assert.equal(isVideoCreative(rows[0]), false);
  assert.equal(ctaLabel('SIGN_UP'), 'Sign up');
  assert.equal(ctaLabel('NO_BUTTON'), 'No button');
});
