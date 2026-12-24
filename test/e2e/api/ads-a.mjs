/**
 * api/ads-a.mjs — the routes of Paid Ads the making side asks for beyond seo-ads.mjs: the dry run of a publish, the
 * numbers per ad, editing and duplicating an ad set and an ad, one ad at a time, Meta's targeting search, the
 * targeting an ideal customer stands for, and the picture of a creative made again. The shapes are the real
 * server's (backend/routes/marketing/ads/{publish-preview,metrics,adsets-ads,duplicate,misc,icps,creatives}.js).
 * The campaigns and creatives themselves live in the state seo-ads.mjs seeds (`saCampaigns`, `saCreatives`).
 */
import { refuse } from './index.mjs';
import { routes as product } from './product.mjs';

const find = (rows, id, what) => {
  const one = rows.find((r) => String(r.id) === String(id));
  if (!one) throw refuse(404, 'NOT_FOUND', `${what} not found`);
  return one;
};
const next = (state) => String((state.saId += 1));
const day = (n) => new Date(Date.now() - n * 24 * 3600e3).toISOString().slice(0, 10);
const C = '/marketing/ads/campaigns/:id';

/** The exact calls a publish would make, as the server lists them, from what the campaign holds now. */
function dryRun(campaign) {
  const problems = [];
  if (!campaign.ads.length) problems.push({ level: 'campaign', field: 'ads', message: 'Add at least one ad.' });
  if (!campaign.ad_sets.length) problems.push({ level: 'campaign', field: 'ad_sets', message: 'Add at least one ad set.' });
  const steps = [
    {
      step: 1,
      call: `POST /v21.0/act_${campaign.ad_account?.id || 'orkosi'}/campaigns`,
      payload: { name: campaign.name, objective: campaign.objective, daily_budget: campaign.daily_budget_cents, status: 'PAUSED' },
    },
    ...campaign.ad_sets.map((s, i) => ({
      step: i + 2,
      call: `POST /v21.0/act_${campaign.ad_account?.id || 'orkosi'}/adsets`,
      payload: { name: s.name, targeting: s.targeting, daily_budget: s.daily_budget_cents || undefined },
    })),
  ];
  return {
    campaign_id: campaign.id,
    network: campaign.provider,
    tracking_source: 'none',
    ready: !problems.length,
    account_source: campaign.ad_account ? 'own' : 'none',
    missing_keys: [],
    optional_missing: [],
    platform_ready: true,
    notified: false,
    pixel_id: null,
    budget: { daily_credits: campaign.daily_budget_cents, lifetime_credits: campaign.lifetime_budget_cents, currency: campaign.currency },
    problems,
    steps,
  };
}

/** One ad's numbers over the period, with its creative nested, as the breakdown writes a row. */
const adRow = (ad, i) => ({
  id: ad.id,
  name: ad.name,
  status: ad.status,
  ad_set_id: ad.ad_set_id,
  days: 7,
  impressions: 4200 - i * 600,
  reach: 3100 - i * 400,
  clicks: 180 - i * 30,
  conversions: 9 - i * 2,
  spend_cents: 3900 - i * 700,
  conversion_value_cents: 12800 - i * 3000,
  ctr: Number((((180 - i * 30) / (4200 - i * 600)) * 100).toFixed(2)),
  cpc_cents: Math.round((3900 - i * 700) / (180 - i * 30)),
  cpa_cents: Math.round((3900 - i * 700) / Math.max(1, 9 - i * 2)),
  roas: Number(((12800 - i * 3000) / (3900 - i * 700)).toFixed(2)),
  frequency_7d: 1.8 + i * 0.4,
  reach_7d: 3100 - i * 400,
  quality_ranking: i === 0 ? 'above_average' : 'below_average_35',
  creative: {
    id: ad.creative_id || null,
    name: ad.creative_name,
    headline: ad.creative_headline,
    image_url: ad.creative_image_url,
    kind: 'image',
    format: 'square',
  },
});

const INTERESTS = [
  {
    id: '6003139266461',
    name: 'Coffee',
    type: 'interests',
    path: ['Interests', 'Food and drink', 'Coffee'],
    audience_size_lower: 500000000,
    audience_size_upper: 600000000,
  },
  {
    id: '6003384248805',
    name: 'Coffeehouse',
    type: 'interests',
    path: ['Interests', 'Food and drink', 'Coffeehouse'],
    audience_size_lower: 120000000,
    audience_size_upper: 140000000,
  },
  {
    id: '6003020834693',
    name: 'Brunch',
    type: 'interests',
    path: ['Interests', 'Food and drink', 'Brunch'],
    audience_size_lower: 30000000,
    audience_size_upper: 36000000,
  },
  {
    id: '6003107902433',
    name: 'Books',
    type: 'interests',
    path: ['Interests', 'Entertainment', 'Books'],
    audience_size_lower: 900000000,
    audience_size_upper: 1000000000,
  },
];

/** The price list with the picture's price added: the real server lists it, product.mjs does not. */
const prices = (ctx) => {
  const out = product['GET /marketing/prices'](ctx);
  out.items.push({ key: 'ads.creative_image', label: 'Ad picture', usd: 0.12 });
  return out;
};
prices.adds = true;

export const routes = {
  'GET /marketing/prices': prices,
  [`POST ${C}/publish/preview`]: ({ params, state }) => dryRun(find(state.saCampaigns, params.id, 'Campaign')),
  [`GET ${C}/metrics/breakdown`]: ({ params, query, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const synced = one.provider === 'meta' && Boolean(one.external_id);
    const rows = synced ? one.ads.filter((a) => a.external_id || one.external_id).map(adRow) : [];
    const sum = (key) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0);
    return {
      campaign_id: one.id,
      provider: one.provider,
      level: query.level === 'ad_set' ? 'ad_set' : 'ad',
      from: query.from || day(6),
      to: query.to || day(0),
      levels_synced: one.provider === 'meta',
      rows,
      totals: {
        impressions: sum('impressions'),
        clicks: sum('clicks'),
        conversions: sum('conversions'),
        spend_cents: sum('spend_cents'),
        currency: 'EUR',
      },
      last_synced_at: one.last_synced_at,
    };
  },
  [`PATCH ${C}/adsets/:set`]: ({ params, body, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const set = find(one.ad_sets, params.set, 'Ad set');
    const { status, ...fields } = body;
    if (status && !(set.external_id && set.sync_status === 'synced'))
      throw refuse(409, 'NOT_PUBLISHED', 'Ad set is not published yet — status changes need a published campaign');
    return Object.assign(set, fields, status ? { status } : {});
  },
  [`POST ${C}/adsets/:set/duplicate`]: ({ params, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const set = find(one.ad_sets, params.set, 'Ad set');
    const made = {
      ...set,
      id: next(state),
      name: `${set.name} (copy)`,
      status: 'draft',
      sync_status: 'local',
      external_id: null,
      sync_error: null,
    };
    one.ad_sets.push(made);
    const ads = one.ads.filter((a) => String(a.ad_set_id) === String(set.id));
    for (const ad of ads)
      one.ads.push({
        ...ad,
        id: next(state),
        ad_set_id: made.id,
        status: 'draft',
        sync_status: 'local',
        external_id: null,
        metrics_7d: null,
      });
    return [201, { data: { id: Number(made.id), ads: ads.length, source_id: set.id } }];
  },
  [`POST ${C}/ads`]: ({ params, body, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    find(one.ad_sets, body.ad_set_id, 'Ad set');
    const c = find(state.saCreatives, body.creative_id, 'Creative');
    const made = {
      id: next(state),
      campaign_id: one.id,
      ad_set_id: String(body.ad_set_id),
      creative_id: c.id,
      name: String(body.name || '').trim(),
      status: 'draft',
      sync_status: 'local',
      external_id: null,
      sync_error: null,
      creative_name: c.name,
      creative_headline: c.headline,
      creative_image_url: c.image_url,
      metrics_7d: null,
    };
    one.ads.push(made);
    return [201, made];
  },
  [`POST ${C}/ads/:ad/duplicate`]: ({ params, state }) => {
    const one = find(state.saCampaigns, params.id, 'Campaign');
    const ad = find(one.ads, params.ad, 'Ad');
    const made = {
      ...ad,
      id: next(state),
      name: `${ad.name} (copy)`,
      status: 'draft',
      sync_status: 'local',
      external_id: null,
      metrics_7d: null,
    };
    one.ads.push(made);
    return [201, { data: { id: Number(made.id), source_id: ad.id } }];
  },
  'GET /marketing/ads/targeting/search': ({ query }) => {
    const q = String(query.q || '').trim();
    if (q.length < 2) throw refuse(400, 'VALIDATION_ERROR', 'q must have at least 2 characters');
    return {
      items: INTERESTS.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())),
      type: query.type || 'interests',
      q,
      account_source: 'own',
    };
  },
  'GET /marketing/ads/icps/:id/targeting': ({ params, state }) => {
    const icp = find(state.saIcps, params.id, 'Ideal customer');
    const d = icp.demographics || {};
    return {
      data: {
        icp_id: icp.id,
        version: 1,
        targeting: {
          countries: d.countries || [],
          age_min: d.age_min ?? 18,
          age_max: d.age_max ?? 65,
          genders: d.genders && d.genders.length === 1 ? d.genders : [],
          interests: (icp.interests || []).map((name, i) => ({ id: `600300000000${i}`, name })),
        },
        placements: {},
        audience: icp.summary,
        tone: icp.tone || null,
      },
    };
  },
  'POST /marketing/ads/creatives/:id/regenerate-image': ({ params, state }) => {
    const c = find(state.saCreatives, params.id, 'Creative');
    c.image_url = `https://pictures.test/${encodeURIComponent(c.headline)}-again.png`;
    c.generation_meta = { ...(c.generation_meta || {}), image: { provider: 'orkosi-draw' } };
    return { ...c, regenerated: true };
  },
};
