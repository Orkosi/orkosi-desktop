/**
 * _econ-model.js — what the Economics tab of Ads says: the cost of one view, one click and one result, and what
 * came back, over a period, per campaign and per network. Pure: no React, no request.
 *
 * Every figure is a field the server answers or a plain ratio of two such fields over the same days:
 *   GET /api/marketing/ads/metrics/overview?product&from&to   totals and a day series of impressions, clicks,
 *       conversions, spend_cents, conversion_value_cents (the network's reported purchase value), and the same
 *       sums per campaign. Read twice: the period and the period before it.
 *   GET /api/marketing/ads/campaigns?product                   the network (`provider`) and `currency` of each
 *       campaign, which the overview's campaign rows do not carry.
 *   GET /api/marketing/ads/business?product                    the month from payments: `revenue.new_customers`,
 *       `blended.cost_per_new_customer_cents` (the ad spend of the month for each new customer) and
 *       `blended.return_ratio` (all revenue against all ad spend), each with its previous month.
 *
 * CPM = spend / impressions × 1000 · CPC = spend / clicks · click rate = clicks / impressions · cost per result =
 * spend / conversions · return on ad spend = conversion value / spend. A ratio whose bottom number is zero or
 * missing is `null`, and the tile says what would measure it. Nothing is called CAC unless it is the server's own
 * figure of ad spend for each new paying customer; lifetime value is not shown, the server measures none.
 */
import { changePct } from './_results-model.js';

const known = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const n = (v) => (known(v) ? Number(v) : 0);

export const PERIODS = [
  { id: 7, label: '7 days' },
  { id: 30, label: '30 days' },
  { id: 90, label: '90 days' },
];

/** The period of `days` ending today, and the same number of days just before it. */
export function windowsOf(days, now = new Date()) {
  const d = Math.max(1, Number(days) || 1);
  const ymd = (t) => new Date(t).toISOString().slice(0, 10);
  const DAY = 86_400_000;
  const end = now.getTime();
  return {
    current: { from: ymd(end - (d - 1) * DAY), to: ymd(end) },
    previous: { from: ymd(end - (2 * d - 1) * DAY), to: ymd(end - d * DAY) },
  };
}

/** `top / bottom`, or null when the bottom is zero or missing. */
export const ratio = (top, bottom) => (known(top) && known(bottom) && Number(bottom) > 0 ? Number(top) / Number(bottom) : null);

/** The five ratios of one row of sums. Cents stay cents (rounded), the rate is a percentage, the return a factor. */
export function ratiosOf(t) {
  const spend = n(t?.spend_cents);
  return {
    cpm_cents: ratio(spend * 1000, t?.impressions) === null ? null : Math.round((spend * 1000) / Number(t.impressions)),
    cpc_cents: ratio(spend, t?.clicks) === null ? null : Math.round(spend / Number(t.clicks)),
    ctr_pct: ratio(n(t?.clicks) * 100, t?.impressions),
    cpr_cents: ratio(spend, t?.conversions) === null ? null : Math.round(spend / Number(t.conversions)),
    roas: n(t?.conversion_value_cents) > 0 && spend > 0 ? Math.round((n(t.conversion_value_cents) / spend) * 100) / 100 : null,
  };
}

/**
 * The figures, in reading order: the short name an owner hears, the plain words beside it, the one-line
 * definition under it, what would measure it when it cannot be, and whether a smaller number is the better one.
 */
export const FIGURES = [
  {
    id: 'cpm_cents',
    short: 'CPM',
    plain: 'cost per 1,000 times shown',
    define: 'Spend divided by the times the ads were shown, for 1,000 of them.',
    lowerIsBetter: true,
    money: true,
    needs: (t) => (n(t?.spend_cents) > 0 ? 'The networks reported no view yet.' : 'Nothing was spent in these days.'),
  },
  {
    id: 'cpc_cents',
    short: 'CPC',
    plain: 'cost per click',
    define: 'Spend divided by the clicks on the ads.',
    lowerIsBetter: true,
    money: true,
    needs: (t) => (n(t?.spend_cents) > 0 ? 'Nobody clicked an ad yet.' : 'Nothing was spent in these days.'),
  },
  {
    id: 'ctr_pct',
    short: 'CTR',
    plain: 'click rate',
    define: 'Of every 100 times an ad was shown, how many times it was clicked.',
    lowerIsBetter: false,
    money: false,
    needs: () => 'The networks reported no view yet.',
  },
  {
    id: 'cpr_cents',
    short: 'Cost per result',
    plain: 'what one result cost',
    define: 'Spend divided by the results the networks counted: a purchase, a lead, a booking, whatever the campaign asks for.',
    lowerIsBetter: true,
    money: true,
    needs: (t) =>
      n(t?.spend_cents) > 0
        ? 'No result was counted yet. The pixel or a conversion event reports one.'
        : 'Nothing was spent in these days.',
  },
  {
    id: 'roas',
    short: 'ROAS',
    plain: 'return on ad spend',
    define: 'The purchase value the networks reported, divided by the spend. 3x means three times the spend came back.',
    lowerIsBetter: false,
    money: false,
    needs: (t) => (n(t?.spend_cents) > 0 ? 'No pixel reports a purchase value yet.' : 'Nothing was spent in these days.'),
  },
];

/** A ratio as it is written: money with its currency, a rate as "3.5%", a return as "3.20x". */
export function figureText(figure, value, currency, money) {
  if (!known(value)) return 'Not measured yet';
  if (figure.money) return money(value, currency);
  if (figure.id === 'roas') return `${Number(value).toFixed(2)}x`;
  return `${Number(value).toFixed(2)}%`;
}

/**
 * The tiles of the period: each figure with its value, its change against the period before (null when either
 * side is not measured), and whether that change is the good way.
 * @returns {{ id, short, plain, define, value: string, measured: boolean, needs: string, delta: number|null, good: boolean|null }[]}
 */
export function tilesOf(totals, previous, currency, money) {
  const now = ratiosOf(totals);
  const before = ratiosOf(previous);
  return FIGURES.map((f) => {
    const delta = changePct(now[f.id], before[f.id]);
    return {
      id: f.id,
      short: f.short,
      plain: f.plain,
      define: f.define,
      value: figureText(f, now[f.id], currency, money),
      measured: known(now[f.id]),
      needs: known(now[f.id]) ? '' : f.needs(totals),
      delta,
      good: delta === null || delta === 0 ? null : f.lowerIsBetter ? delta < 0 : delta > 0,
    };
  });
}

/** "−12% against the 30 days before" (`against` names the days compared), or "" when there is nothing to compare with. */
export const deltaText = (delta, against) =>
  delta === null || delta === undefined ? '' : `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}% against ${against}`;

/**
 * The month from payments: the ad spend for each new paying customer (the server's own figure) and all revenue
 * against all ad spend. Each says what would measure it when it cannot be.
 */
export function monthTilesOf(business, money) {
  const c = business?.currency;
  const revenue = business?.revenue || null;
  const blended = business?.blended || {};
  const before = blended.previous || {};
  const paid = revenue && business?.payments?.status === 'ok';
  const noPay = !paid ? 'Connect the product’s payments to count the customers the ads won.' : '';
  const cac = blended.cost_per_new_customer_cents;
  const ret = blended.return_ratio;
  const cacDelta = changePct(cac, before.cost_per_new_customer_cents);
  const retDelta = changePct(ret, before.return_ratio);
  return [
    {
      id: 'cac',
      short: 'CAC',
      plain: 'ad spend for each new customer',
      define: 'The ad spend of the month divided by the customers whose first payment came in the month.',
      value: known(cac) ? money(cac, c) : 'Not measured yet',
      measured: known(cac),
      needs: known(cac)
        ? ''
        : noPay || (n(business?.spend?.cents) <= 0 ? 'No ad spend is on record this month.' : 'No new customer paid this month yet.'),
      delta: cacDelta,
      good: cacDelta === null || cacDelta === 0 ? null : cacDelta < 0,
    },
    {
      id: 'return',
      short: 'Return',
      plain: 'all revenue against all ad spend',
      define: 'Every payment of the month divided by every cent spent on ads. It never claims which sale an ad caused.',
      value: known(ret) && Number(ret) > 0 ? `${Number(ret).toFixed(2)}x` : 'Not measured yet',
      measured: known(ret) && Number(ret) > 0,
      needs: known(ret) && Number(ret) > 0 ? '' : noPay || 'Nothing came in or nothing was spent this month.',
      delta: retDelta,
      good: retDelta === null || retDelta === 0 ? null : retDelta > 0,
    },
  ];
}

/** The day series as the charts draw them: a day with no views has no CPM, a day with no clicks has no CPC. */
export function daySeries(series) {
  const days = Array.isArray(series) ? series : [];
  const point = (d, y) => ({ x: d.date, y });
  return {
    spend: days.map((d) => point(d, n(d.spend_cents))),
    value: days.map((d) => point(d, n(d.conversion_value_cents))),
    results: days.map((d) => point(d, n(d.conversions))),
    cpm: days.map((d) => point(d, ratiosOf(d).cpm_cents)),
    cpc: days.map((d) => point(d, ratiosOf(d).cpc_cents)),
    anyValue: days.some((d) => n(d.conversion_value_cents) > 0),
    anySpend: days.some((d) => n(d.spend_cents) > 0),
  };
}

/** Whether the period holds anything to show: something spent or something shown. */
export const hasNumbers = (totals) => n(totals?.spend_cents) > 0 || n(totals?.impressions) > 0;

/**
 * One row per campaign of the overview that spent or was shown, with its network and currency from the
 * campaigns list, its sums and its ratios. The campaigns with nothing in the period are counted, not listed.
 */
export function campaignRows(overview, campaigns) {
  const byId = new Map((Array.isArray(campaigns) ? campaigns : []).map((c) => [String(c.id), c]));
  const all = Array.isArray(overview?.campaigns) ? overview.campaigns : [];
  const rows = all
    .filter((c) => hasNumbers(c))
    .map((c) => {
      const own = byId.get(String(c.id)) || {};
      return {
        id: String(c.id),
        name: c.name || own.name || 'Campaign',
        status: c.status || own.status || null,
        provider: own.provider || c.provider || null,
        currency: own.currency || c.currency || null,
        spend_cents: n(c.spend_cents),
        impressions: n(c.impressions),
        clicks: n(c.clicks),
        conversions: n(c.conversions),
        conversion_value_cents: n(c.conversion_value_cents),
        ...ratiosOf(c),
      };
    });
  return { rows, quiet: all.length - rows.length };
}

/** The same figures summed per network. */
export function networkRows(rows) {
  const sums = new Map();
  for (const r of rows || []) {
    const id = r.provider || 'other';
    const s = sums.get(id) || { id, campaigns: 0, spend_cents: 0, impressions: 0, clicks: 0, conversions: 0, conversion_value_cents: 0, currency: r.currency }; // prettier-ignore
    s.campaigns += 1;
    for (const k of ['spend_cents', 'impressions', 'clicks', 'conversions', 'conversion_value_cents']) s[k] += n(r[k]);
    sums.set(id, s);
  }
  return [...sums.values()].map((s) => ({ ...s, ...ratiosOf(s) }));
}

/** The columns a table can be sorted by, and whether a smaller number is the better one. */
export const SORTABLE = Object.fromEntries(
  [
    ['spend_cents', false],
    ['impressions', false],
    ['clicks', false],
    ['conversions', false],
    ...FIGURES.map((f) => [f.id, f.lowerIsBetter]),
  ].map(([k, lower]) => [k, { lowerIsBetter: lower }]),
);

/** Rows by `key`, biggest first by default; a row without the figure goes last whichever way. */
export function sortRows(rows, key, dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  return [...(rows || [])].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (!known(x) && !known(y)) return 0;
    if (!known(x)) return 1;
    if (!known(y)) return -1;
    return (Number(x) - Number(y)) * sign;
  });
}

/**
 * Which row does best and which worst on a figure, by id: only among rows that measured it, only when there are
 * two or more and they differ. A count (spend, clicks) has no best or worst.
 */
export function standingOf(rows, key) {
  const lower = FIGURES.find((f) => f.id === key)?.lowerIsBetter;
  if (lower === undefined) return { best: null, worst: null };
  const measured = (rows || []).filter((r) => known(r[key]));
  if (measured.length < 2) return { best: null, worst: null };
  const sorted = sortRows(measured, key, lower ? 'asc' : 'desc');
  if (Number(sorted[0][key]) === Number(sorted.at(-1)[key])) return { best: null, worst: null };
  return { best: sorted[0].id, worst: sorted.at(-1).id };
}

/** The currency the figures are written in: the one the campaigns share, or the first, or the dollar. */
export function currencyOf(campaigns, business) {
  const list = (Array.isArray(campaigns) ? campaigns : []).map((c) => c?.currency).filter(Boolean);
  if (list.length) return String(list[0]).toUpperCase();
  return business?.currency ? String(business.currency).toUpperCase() : 'USD';
}

/** Why there is nothing to show, and the next step: no campaign at all, or none that spent in these days. */
export function emptyOf(campaigns, days) {
  const count = Array.isArray(campaigns) ? campaigns.length : 0;
  if (count === 0) return { title: 'No campaign yet', words: 'The figures come once a campaign runs. Make one under Campaigns.' };
  const live = campaigns.filter((c) => c.status === 'active').length;
  if (live === 0)
    return { title: 'No campaign has spent yet', words: 'Every campaign is a draft or paused. Put one live under Campaigns and the figures follow.' }; // prettier-ignore
  return {
    title: `Nothing counted in the last ${days} days`,
    words:
      'The campaigns spent nothing in these days as far as the networks reported. Try a longer period, or look again after the next read.',
  };
}
