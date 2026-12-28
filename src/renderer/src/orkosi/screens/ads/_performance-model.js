// One reporting level per view. A campaign total is never distributed among its children.
const index = (list) => new Map(list.map((item) => [item.id, item]));
export function explore(data, from, to) {
  const campaigns = index(data.campaigns),
    ads = index(data.ads),
    sets = index(data.sets);
  const groups = {};
  for (const kind of ['accounts', 'campaigns', 'creatives', 'icps', 'tests']) {
    groups[kind] = index(data[kind].map((item) => ({ ...item, rows: [] })));
  }
  const variants = new Map();
  for (const test of groups.tests.values()) {
    test.variants = (test.variants || []).map((v) => ({ ...v, rows: [] }));
    for (const variant of test.variants) {
      if (!variant.ad_id) continue;
      if (!variants.has(variant.ad_id)) variants.set(variant.ad_id, []);
      variants.get(variant.ad_id).push({ test, variant });
    }
  }
  // Use a campaign profile only when no set overrides it and the same day has no set totals.
  const dayKey = (row) => JSON.stringify([row.campaign_id, row.date, row.currency]);
  const setDays = new Set(data.rows.filter((r) => r.level === 'ad_set').map(dayKey));
  const overrides = new Set(
    data.sets.filter((s) => s.icp_id && s.icp_id !== campaigns.get(s.campaign_id)?.icp_id).map((s) => s.campaign_id),
  );
  const overview = { rows: [] };
  for (const raw of data.rows) {
    if (raw.date < from || raw.date > to) continue;
    const ad = ads.get(raw.ad_id),
      set = sets.get(raw.set_id || ad?.set_id);
    const campaign = campaigns.get(raw.campaign_id || ad?.campaign_id || set?.campaign_id);
    const event = raw.level === 'event';
    const row = {
      ...raw,
      currency: (event ? campaign?.currency : raw.currency || campaign?.currency) || null,
      linked: event && raw.source === 'paid' && !!campaign,
    };
    if (raw.level === 'campaign' || event) {
      overview.rows.push(row);
      if (event && !row.linked) continue;
      groups.campaigns.get(campaign?.id)?.rows.push(row);
      groups.accounts.get(campaign?.account_id)?.rows.push(row);
      if (!overrides.has(campaign?.id) && (event ? !set : !setDays.has(dayKey(row)))) groups.icps.get(campaign?.icp_id)?.rows.push(row);
    }
    if (raw.level === 'ad' || event) {
      groups.creatives.get(ad?.creative_id)?.rows.push(row);
      const seen = new Set();
      for (const { test, variant } of variants.get(raw.ad_id) || []) {
        variant.rows.push(row);
        if (!test.campaign_id && !seen.has(test)) test.rows.push(row);
        seen.add(test);
      }
    }
    if (raw.level === 'ad_set' || (event && set)) {
      groups.icps.get(set?.icp_id || campaign?.icp_id)?.rows.push(row);
    }
  }
  for (const test of groups.tests.values()) {
    if (test.campaign_id) test.rows = groups.campaigns.get(test.campaign_id)?.rows || [];
  }
  // A positive campaign day without any linked creative report stays visible in the overview.
  const linkedDays = new Map();
  for (const creative of groups.creatives.values()) {
    for (const row of creative.rows)
      if (row.level === 'ad' && row.spend_cents != null) linkedDays.set(dayKey(row), (linkedDays.get(dayKey(row)) || 0) + row.spend_cents);
  }
  const campaignOnly = overview.rows.filter((row) => row.level === 'campaign' && row.spend_cents > 0 && !linkedDays.has(dayKey(row)));
  const incomplete = overview.rows.filter(
    (row) =>
      row.level === 'campaign' && row.spend_cents > 0 && linkedDays.has(dayKey(row)) && linkedDays.get(dayKey(row)) !== row.spend_cents,
  );
  return { overview, groups, campaignOnly, incomplete };
}

export const currenciesOf = (rows) => [...new Set(rows.filter((r) => r.level !== 'event').map((r) => r.currency))];
const sum = (rows, get) => {
  if (!rows.length) return null;
  let total = 0;
  for (const row of rows) {
    const value = get(row);
    if (!Number.isFinite(value)) return null;
    total += value;
  }
  return total;
};
const ratio = (a, b, scale = 1) => (a != null && b > 0 ? (a * scale) / b : null);

// Costs use sums, never averages of daily percentages. A missing operand is not a zero.
export function measures(rows, currency) {
  const delivery = rows.filter((r) => r.level !== 'event' && r.currency === currency);
  const events = rows.filter((r) => r.level === 'event');
  const values = {};
  const add = (name, value, unit = 'count', hint = '') => {
    values[name] = { value, unit, hint };
  };
  const column = (key) => sum(delivery, (r) => r[key]);
  const spend = column('spend_cents'),
    impressions = column('impressions'),
    clicks = column('clicks'),
    revenue = column('revenue_cents');
  add('Spend', spend, 'money');
  add('Impressions', impressions);
  add('Clicks', clicks);
  add('CTR', ratio(clicks, impressions, 100), 'percent', 'Clicks per 100 impressions');
  add('CPC', ratio(spend, clicks), 'money', 'Cost per click');
  add('CPM', ratio(spend, impressions, 1000), 'money', 'Cost per 1,000 impressions');
  add('Conversions', column('conversions'));
  add('CPA', ratio(spend, column('conversions')), 'money', 'Cost per network conversion');
  add('Purchase value', revenue, 'money', 'Reported by the ad network');
  add('ROAS', ratio(revenue, spend), 'multiple', 'Network purchase value divided by spend');
  const actions = new Set(delivery.flatMap((r) => Object.keys(r.actions || {})));
  for (const action of actions) {
    const total = sum(delivery, (r) => r.actions?.[action]);
    const lead = action === 'lead';
    add(lead ? 'Leads' : 'Actions · ' + action, total);
    add(lead ? 'CPL' : 'CPA · ' + action, ratio(spend, total), 'money', lead ? 'Cost per lead' : 'Cost per ' + action);
  }
  for (const source of ['paid', 'organic', 'unknown']) {
    const subset = events.filter((r) => r.source === source);
    for (const action of new Set(subset.flatMap((r) => Object.keys(r.actions || {})))) {
      const reports = subset.filter((r) => r.actions?.[action] != null);
      add(
        action + ' · ' + source,
        sum(reports, (r) => r.actions[action]),
      );
      if (source === 'paid')
        add(
          'CPA · ' + action,
          ratio(
            spend,
            sum(
              reports.filter((r) => r.linked && r.currency === currency && currency),
              (r) => r.actions[action],
            ),
          ),
          'money',
          'Cost per linked paid site action',
        );
    }
    for (const [key, label] of [
      ['signups', 'Free signups'],
      ['payers', 'First paying customers'],
    ]) {
      add(
        label + ' · ' + source,
        sum(
          subset.filter((r) => r[key] != null),
          (r) => r[key],
        ),
        'count',
        key === 'payers' ? 'First paying customers' : 'Explicit free registrations',
      );
    }
  }
  const paid = events.filter((r) => (r.payers != null || r.signups != null) && r.linked && r.currency === currency && currency);
  add(
    'Cost per signup',
    ratio(
      spend,
      sum(paid, (r) => r.signups),
    ),
    'money',
    'Spend per linked paid free signup',
  );
  add(
    'CAC',
    ratio(
      spend,
      sum(paid, (r) => r.payers),
    ),
    'money',
    'Spend per linked first paying customer from paid ads',
  );
  return values;
}

export function formatted(metric, currency) {
  if (metric?.value == null) return '—';
  const { value, unit } = metric;
  if (unit === 'money')
    return (value / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (currency || 'units');
  return value.toLocaleString('en-US', { maximumFractionDigits: 2 }) + ({ percent: '%', multiple: '×' }[unit] || '');
}

export function daysBetween(from, to) {
  const days = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

// Monday starts a week. Derive every bucket directly from its facts so ratios stay weighted.
export function historyOf(rows, currency, interval, from, to, today) {
  const byDay = Map.groupBy(
    rows.filter((r) => r.level === 'event' || r.currency === currency),
    (r) => r.date,
  );
  const buckets = [];
  for (const date of daysBetween(from, to)) {
    if (!buckets.length || interval === 'Day' || (interval === 'Week' ? new Date(date).getUTCDay() === 1 : date.endsWith('-01'))) {
      buckets.push({ date, rows: [], partial: false });
    }
    const bucket = buckets.at(-1),
      reports = byDay.get(date) || [];
    bucket.end = date;
    bucket.partial ||= date === today || !reports.length || reports.some((r) => r.fetched_at?.slice(0, 10) === date);
    if (interval === 'Week')
      bucket.partial ||= (date === from && new Date(date).getUTCDay() !== 1) || (date === to && new Date(date).getUTCDay() !== 0);
    if (interval === 'Month')
      bucket.partial ||=
        (date === from && !date.endsWith('-01')) || (date === to && new Date(Date.parse(date) + 86400000).getUTCDate() !== 1);
    for (const row of reports) bucket.rows.push(row);
  }
  return buckets.map(({ date, end, rows, partial }) => ({ date, end, partial, values: measures(rows, currency) }));
}
