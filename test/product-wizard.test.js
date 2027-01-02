'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('../src/renderer/src/orkosi/screens/account/_products.js');
const catalogue = {
  default_market: 'DE',
  markets: [
    { code: 'US', locale: 'en' },
    { code: 'DE', locale: 'de' },
    { code: 'PT', locale: 'pt' },
  ],
};

test('a market supplies a language until the user picks their own, even when both were English', async () => {
  const { answersOf, reviewed, stateOf, launchOf } = await load();
  const automatic = reviewed(answersOf(), catalogue);
  assert.equal(automatic.country, 'DE');
  assert.equal(stateOf(automatic).site_locale, 'de');
  assert.equal(stateOf(automatic).site_locale_source, 'suggested');
  assert.equal(launchOf(automatic).brand.site_locale, undefined);
  const a = answersOf({ country: 'US', language: 'en' });
  a.country = 'PT';
  const chosen = reviewed(a, catalogue);
  assert.equal(launchOf(chosen).brand.site_locale, 'en');
  assert.equal(stateOf(chosen).site_locale_explicit, true);
  a.language = '';
  assert.equal(launchOf(reviewed(a, catalogue)).brand.site_locale, 'pt');
  assert.equal(stateOf(reviewed(answersOf(), null)).site_locale, undefined);
});

test('faithful imports keep the detected region and omit a scratch brief unless the market or language is chosen', async () => {
  const { answersOfImport, reviewed, stateOf } = await load();
  const a = answersOfImport({ id: 9, brand: { description: 'An existing shop' } }, 'faithful');
  const state = stateOf(reviewed(a, catalogue));
  for (const key of ['country', 'site_locale', 'brand_preset', 'wizard_brief', 'landing_template']) assert.ok(!(key in state));
  assert.equal(stateOf(reviewed({ ...a, country: 'US' }, catalogue)).site_locale, undefined);
  assert.equal(stateOf(reviewed({ ...a, language: 'it' }, catalogue)).site_locale, 'it');
});

test('preset selection tolerates missing swatches and restores the original palette when cleared', async () => {
  const { answersOf, presetPatch } = await load();
  const a = answersOf({ accent: '#556677' });
  const look = presetPatch({ slug: 'grid', palette: { primary: '#123456', accent: 'oops' }, typography: { display: 'Display' } }, a);
  assert.equal(look.primary, '#123456');
  assert.equal(look.accent, a.accent);
  assert.equal(look.headingFont, 'Display');
  assert.equal(look.bodyFont, a.bodyFont);
  assert.equal(presetPatch(undefined, a).primary, a.primary);
});

test('layout review limits the brief and saves goals on the draft separately from authentication', async () => {
  const { answersOf, layoutFacts, draftOf, launchOf } = await load();
  const a = answersOf({ name: '  Tools ', description: 'X'.repeat(5000), goals: ['hosting', 'blog'], layout: 'catalogue' });
  assert.equal(layoutFacts(a).brief.length, 4000);
  assert.equal(layoutFacts(a).description.length, 400);
  assert.equal(layoutFacts(a).name, 'Tools');
  assert.deepEqual(draftOf(a).draft_state.plan_features, a.goals);
  assert.equal(draftOf(a).draft_state.landing_template, 'catalogue');
  assert.deepEqual(launchOf(a, 23).features, ['auth']);
  assert.equal(launchOf(a, 23).draft_id, 23);
});
