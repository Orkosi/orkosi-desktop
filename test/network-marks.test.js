'use strict';

/**
 * network-marks.test.js — the marks of the networks (NetworkMark.jsx): every id the screens pass draws a mark, every
 * mark is a sound 24 x 24 drawing with a fill that reads in both looks, an unknown id falls back to a letter, and
 * what the licence note leaves out stays out.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const marks = () => import('../src/renderer/src/orkosi/network-marks.js');

test('every network and provider a screen names has its mark, by id and by alias', async () => {
  const { markKeyOf, networkIds } = await marks();
  const ids = [
    // the networks and providers named in the brief
    ['facebook', 'facebook'],
    ['instagram', 'instagram'],
    ['threads', 'threads'],
    ['x', 'x'],
    ['twitter', 'x'],
    ['linkedin', 'linkedin'],
    ['tiktok', 'tiktok'],
    ['youtube', 'youtube'],
    ['pinterest', 'pinterest'],
    ['reddit', 'reddit'],
    ['bluesky', 'bluesky'],
    ['mastodon', 'mastodon'],
    ['telegram', 'telegram'],
    ['whatsapp', 'whatsapp'],
    ['snapchat', 'snapchat'],
    ['discord', 'discord'],
    ['google', 'google'],
    ['google_ads', 'googleads'],
    ['Google Ads', 'googleads'],
    ['googleads', 'googleads'],
    ['google_business', 'googlebusinessprofile'],
    ['google_business_profile', 'googlebusinessprofile'],
    ['meta', 'meta'],
    ['microsoft', 'microsoft'],
    ['microsoft_ads', 'microsoft'],
    ['bing_ads', 'microsoft'],
    ['shopify', 'shopify'],
    ['stripe', 'stripe'],
    ['stripe_live', 'stripe'],
    // what the website's Social, Ads and SEO pages pass (shared/provider-marks.js, social/platforms.js, ads/networks.js)
    ['meta_ads', 'meta'],
    ['meta_ad_library', 'meta'],
    ['meta_capi', 'meta'],
    ['meta_pixel', 'meta'],
    ['google_ads_transparency', 'googleads'],
    ['linkedin_ad_library', 'linkedin'],
    ['linkedin_ads', 'linkedin'],
    ['linkedin_pages', 'linkedin'],
    ['member', 'linkedin'],
    ['organization', 'linkedin'],
    ['tiktok_ads', 'tiktok'],
    ['tiktok_events', 'tiktok'],
    ['pinterest_ads', 'pinterest'],
    ['x_ads', 'x'],
    ['reddit_ads', 'reddit'],
    ['openai_ads', 'openai'],
    ['openai', 'openai'],
    ['snapchat_ads', 'snapchat'],
    ['amazon_ads', 'amazon'],
    ['amazon', 'amazon'],
    ['slack', 'slack'],
    ['devto', 'devto'],
    ['github', 'github'],
    ['hashnode', 'hashnode'],
    ['google_search_console', 'googlesearchconsole'],
    ['line', 'line'],
    ['wechat', 'wechat'],
    ['imessage', 'imessage'],
    ['messenger', 'messenger'],
    ['twilio', 'twilio'],
  ];
  const listed = networkIds();
  for (const [id, key] of ids) {
    assert.equal(markKeyOf(id), key, id);
    assert.ok(listed.includes(id.toLowerCase().replace(/\s+/g, '_')), `${id} is listed by networkIds()`);
  }
  assert.deepEqual(listed, [...new Set(listed)].sort(), 'sorted, no id twice');
  assert.ok(listed.length >= 60, `${listed.length} ids`);
});

test('an unknown id falls back to a letter and never to an error; what the licence note leaves out stays out', async () => {
  const { markKeyOf, markOf, networkLabel } = await marks();
  for (const id of ['acme', '', null, undefined, 42, 'lemmy', 'tradedesk', 'tradedesk_ads']) {
    assert.equal(markKeyOf(id), null, String(id));
    assert.equal(markOf(id), null, String(id));
  }
  assert.equal(networkLabel('acme_network'), 'Acme network');
  assert.equal(networkLabel('instagram'), 'Instagram');
  assert.equal(networkLabel('google_business'), 'Google Business Profile');
  assert.equal(networkLabel(''), '');
});

test('every mark is a sound drawing: paths in a 24 x 24 box, a fill that reads in both looks, gradients it names', async () => {
  const { MARKS, ALIASES } = await marks();
  for (const [key, mark] of Object.entries(MARKS)) {
    assert.ok(/^[a-z0-9]+$/.test(key), `${key}: a plain key`);
    assert.ok(mark.label && typeof mark.label === 'string', `${key}: a label`);
    assert.ok(mark.fill === null || /^#[0-9A-Fa-f]{6}$/.test(mark.fill), `${key}: the fill is a hex or the text colour`);
    assert.ok(Array.isArray(mark.paths) && mark.paths.length, `${key}: paths`);
    const gradients = new Set((mark.gradients || []).map((g) => g.id));
    for (const p of mark.paths) {
      assert.ok(/^[Mm]/.test(p.d), `${key}: a path starts with a move`);
      if (p.fill?.startsWith('gradient:')) assert.ok(gradients.has(p.fill.slice(9)), `${key}: names a gradient it has`);
      else if (p.fill) assert.match(p.fill, /^#[0-9A-Fa-f]{6}$/, `${key}: a path's fill is a hex`);
    }
    // a black or near-black mark is never painted in black: it would vanish in the dark look
    assert.notEqual(mark.fill, '#000000', `${key}: black is painted in the text colour (fill: null)`);
  }
  for (const [id, key] of Object.entries(ALIASES)) assert.ok(MARKS[key], `${id} → ${key}: a mark that exists`);
  assert.equal(MARKS.lemmy, undefined, 'Lemmy: AGPL-3.0, left out');
  assert.equal(MARKS.tradedesk, undefined, 'The Trade Desk: no freely licensed mark');
});

test('in the dark look every one-colour mark can be read: its own colour, or that colour lightened only as far as needed', async () => {
  const { MARKS, darkFillOf, contrastOf, DARK_GROUND } = await marks();
  const lightened = [];
  for (const [key, mark] of Object.entries(MARKS)) {
    const dark = darkFillOf(mark);
    if (!mark.fill || mark.paths.some((p) => p.fill)) {
      assert.equal(dark, null, `${key}: painted in the text colour, or a picture of several colours`);
      continue;
    }
    const shown = dark || mark.fill;
    assert.ok(contrastOf(shown, DARK_GROUND) >= 3, `${key}: ${shown} on ${DARK_GROUND} = ${contrastOf(shown, DARK_GROUND).toFixed(2)}`);
    if (dark) {
      lightened.push(key);
      assert.match(dark, /^#[0-9a-f]{6}$/);
      assert.ok(contrastOf(mark.fill, DARK_GROUND) < 3, `${key}: only a colour that cannot be read is changed`);
      assert.ok(contrastOf(dark, DARK_GROUND) < 4.2, `${key}: lightened no further than it takes`);
    }
  }
  // LinkedIn's blue was the one a run in the dark look could not read (2.96 to 1 on a card)
  assert.ok(lightened.includes('linkedin'));
  assert.equal(darkFillOf(MARKS.x), null);
  assert.equal(darkFillOf(MARKS.google), null);
  assert.equal(darkFillOf(null), null);
});
