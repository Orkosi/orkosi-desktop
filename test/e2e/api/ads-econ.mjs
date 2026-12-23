/**
 * api/ads-econ.mjs — the stand-in's side of the Economics tab of Paid Ads: the overview of the ad numbers in the
 * shape of the real server (backend/routes/marketing/ads/metrics.js GET /metrics/overview: `from`, `to`, the
 * `totals` and the `series` by day with the derived figures of _shared.js withDerived(), and the same sums per
 * `campaigns` row). The window asked for is honoured, so the period before answers other numbers than the period,
 * and the figures the view compares differ.
 *
 * The route itself is declared in seo-ads.mjs (a route declared twice is refused); it calls `adsOverviewOf` here.
 */

const HOUR = 3600000;
const DAY = 24 * HOUR;
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? 0 : Number(v));

/** The derived figures the real server adds to every row of sums (routes/marketing/ads/_shared.js withDerived). */
export function withDerived(row) {
  const impressions = num(row.impressions);
  const clicks = num(row.clicks);
  const spend = num(row.spend_cents);
  const conv = num(row.conversions);
  const reach = num(row.reach);
  const value = num(row.conversion_value_cents);
  return {
    ...row,
    impressions,
    reach,
    clicks,
    conversions: conv,
    spend_cents: spend,
    conversion_value_cents: value,
    video_views: num(row.video_views),
    video_completions: num(row.video_completions),
    ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
    cpc_cents: clicks > 0 ? Math.round(spend / clicks) : 0,
    cpm_cents: impressions > 0 ? Math.round((spend / impressions) * 1000) : 0,
    cpa_cents: conv > 0 ? Math.round(spend / conv) : 0,
    roas: value > 0 && spend > 0 ? Math.round((value / spend) * 100) / 100 : null,
    frequency: reach > 0 ? Math.round((impressions / reach) * 100) / 100 : null,
  };
}

const SUMMED = ['impressions', 'reach', 'clicks', 'conversions', 'spend_cents', 'conversion_value_cents', 'video_views', 'video_completions']; // prettier-ignore
const aggregate = (rows) =>
  withDerived(Object.fromEntries([['days', rows.length], ...SUMMED.map((k) => [k, rows.reduce((s, r) => s + num(r[k]), 0)])]));

/** The days of the window, oldest first: the server defaults to the last 30 days. */
function daysOf(query) {
  const to = query.to ? Date.parse(`${query.to}T12:00:00Z`) : Date.now();
  const from = query.from ? Date.parse(`${query.from}T12:00:00Z`) : to - 29 * DAY;
  const count = Math.min(366, Math.max(1, Math.round((to - from) / DAY) + 1));
  return Array.from({ length: count }, (_v, i) => ymd(from + i * DAY));
}

/** One day of Spring brunch as the Google sync stored it; a window that ended earlier was a little dearer. */
function dayRow(date, i, dearer) {
  const dear = dearer ? 1.18 : 1;
  return {
    date,
    impressions: 900 + (i % 14) * 30,
    reach: 700 + (i % 14) * 20,
    clicks: 30 + (i % 5) * 4,
    conversions: i % 3,
    spend_cents: Math.round((700 + (i % 14) * 40) * dear),
    conversion_value_cents: 0,
    video_views: 0,
    video_completions: 0,
  };
}

/**
 * The overview of the product's campaigns over the window: the totals, the series by day and the sums per
 * campaign. A campaign never published has zeros, as the real LEFT JOIN answers.
 */
export function adsOverviewOf(query, state) {
  const mine = (query.product || query.product_slug || 'harbor-cafe') === 'harbor-cafe';
  const dates = daysOf(query);
  const dearer = Boolean(query.to) && query.to < ymd(Date.now() - DAY);
  const rows = mine ? dates.map((date, i) => withDerived(dayRow(date, i, dearer))) : [];
  const campaigns = (mine ? state.saCampaigns || [] : []).map((c) => {
    const live = Boolean(c.external_id);
    const sums = live ? aggregate(rows) : aggregate([]);
    return withDerived({
      id: c.id,
      name: c.name,
      status: c.status,
      objective: c.objective,
      product_slug: c.product_slug,
      sync_status: live ? 'ok' : null,
      daily_budget_cents: c.daily_budget_cents,
      lifetime_budget_cents: c.lifetime_budget_cents,
      last_synced_at: c.last_synced_at,
      ...sums,
      days: live ? rows.length : 0,
    });
  });
  const totals = aggregate(rows);
  totals.campaigns = campaigns.length;
  totals.active_campaigns = campaigns.filter((c) => c.status === 'active').length;
  return { from: dates[0], to: dates.at(-1), totals, series: rows, campaigns };
}

export const routes = {};
