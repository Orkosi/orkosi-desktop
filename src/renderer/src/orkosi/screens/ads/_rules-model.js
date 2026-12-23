/**
 * _rules-model.js — what the Rules screens know about an ad rule, without JSX (unit-tested in test/ads-b-rules.test.js).
 *
 * The server owns what a rule may be (GET /ads/rules/options) and the sentence of a rule (`summary`). This file turns
 * the form into the body the server takes (amounts typed as 12.50 are sent as 1250), says which actions a campaign's
 * network allows, and words a history row and a "check now" row for a business owner. Money is formatted by the
 * `money(cents, currency)` function the screen hands in, so this file stays free of the kit.
 */

export const METRIC_LABELS = {
  spend: 'Spend',
  cpa: 'Cost per result',
  cpc: 'Cost per click',
  cpm: 'Cost per 1,000 impressions',
  ctr: 'Click-through rate',
  impressions: 'Impressions',
  clicks: 'Clicks',
  conversions: 'Results',
  roas: 'Return on ad spend',
};
export const METRIC_UNITS = {
  spend: 'money',
  cpa: 'money',
  cpc: 'money',
  cpm: 'money',
  ctr: 'percent',
  impressions: 'count',
  clicks: 'count',
  conversions: 'count',
  roas: 'ratio',
};
export const COMPARATOR_LABELS = { gt: 'is above', lt: 'is below', gte: 'is at or above', lte: 'is at or below' };
export const WINDOW_LABELS = {
  today: 'Today',
  last_3d: 'Last 3 days',
  last_7d: 'Last 7 days',
  last_14d: 'Last 14 days',
  last_30d: 'Last 30 days',
};
export const ACTION_LABELS = {
  pause: 'Pause the campaign',
  raise_budget: 'Raise the daily budget',
  lower_budget: 'Lower the daily budget',
  notify: 'Only tell me',
  resume: 'Restart a campaign a rule paused',
};
export const ALL_ACTIONS = ['pause', 'raise_budget', 'lower_budget', 'notify', 'resume'];
export const BUDGET_ACTIONS = ['raise_budget', 'lower_budget'];
export const COOLDOWN_CHOICES = [
  { hours: 12, label: 'Every 12 hours' },
  { hours: 24, label: 'Once a day' },
  { hours: 48, label: 'Every 2 days' },
  { hours: 72, label: 'Every 3 days' },
  { hours: 168, label: 'Once a week' },
];
/** Used until GET /ads/rules/options has answered; the server checks every value again. */
export const DEFAULT_LIMITS = {
  max_raise_pct: 50,
  max_change_pct: 90,
  min_daily_budget_cents: 100,
  default_cooldown_hours: 24,
  stale_after_minutes: 60,
  check_every_minutes: 15,
  restart_spacing_hours: 72,
  min_rest_hours: 24,
};

const MAX_RETURN = 1000;
const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';

/** '12.5' → 1250; anything that is not an amount of at most two decimals → null. */
export function amountToCents(text) {
  const s = String(text ?? '')
    .trim()
    .replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}
/** 1250 → '12.50'; nothing → ''. */
export const centsToAmount = (cents) => (isBlank(cents) ? '' : (Number(cents) / 100).toFixed(2));

/** 72 → '3 days', 24 → '1 day', 36 → '36 hours'. */
export function hoursAsSpan(hours) {
  const h = Number(hours);
  if (h > 0 && h % 24 === 0) return h === 24 ? '1 day' : `${h / 24} days`;
  return h === 1 ? '1 hour' : `${h} hours`;
}

/** '1,200' or '1200' → 1200; anything else → null. */
export function toWhole(text) {
  const s = String(text ?? '')
    .trim()
    .replace(/,/g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
}

export function emptyForm({ campaignId = null, cooldownHours = DEFAULT_LIMITS.default_cooldown_hours } = {}) {
  return {
    name: '',
    scope_type: campaignId ? 'campaign' : 'all',
    campaign_id: campaignId ? String(campaignId) : '',
    network: 'all',
    metric: 'cpa',
    comparator: 'gt',
    threshold: '',
    time_window: 'last_7d',
    min_spend: '',
    min_impressions: '',
    action: 'pause',
    change_pct: '20',
    max_daily_budget: '',
    min_daily_budget: '',
    cooldown_hours: String(cooldownHours),
    results_only: false,
    tactic: null,
  };
}

/** A stored rule, or the rule of a ready-made one, as the form shows it (cents back to amounts). */
export function formFromRule(rule) {
  const money = METRIC_UNITS[rule.metric] === 'money';
  return {
    name: rule.name || '',
    scope_type: rule.scope_type === 'campaign' ? 'campaign' : 'all',
    campaign_id: rule.campaign_id ? String(rule.campaign_id) : '',
    network: rule.network || 'all',
    metric: rule.metric || 'cpa',
    comparator: rule.comparator || 'gt',
    threshold: money ? centsToAmount(rule.threshold) : isBlank(rule.threshold) ? '' : String(Number(rule.threshold)),
    time_window: rule.time_window || 'last_7d',
    min_spend: centsToAmount(rule.min_spend_cents),
    min_impressions: isBlank(rule.min_impressions) ? '' : String(rule.min_impressions),
    action: rule.action || 'pause',
    change_pct: isBlank(rule.change_pct) ? '20' : String(rule.change_pct),
    max_daily_budget: centsToAmount(rule.max_daily_budget_cents),
    min_daily_budget: centsToAmount(rule.min_daily_budget_cents),
    cooldown_hours: String(rule.cooldown_hours || DEFAULT_LIMITS.default_cooldown_hours),
    results_only: rule.scope_type !== 'campaign' && rule.results_only === true,
    tactic: rule.tactic || null,
  };
}

function thresholdOf(form, errors) {
  const unit = METRIC_UNITS[form.metric];
  if (isBlank(form.threshold)) {
    errors.threshold = 'Say where the line is.';
    return null;
  }
  if (unit === 'money') {
    const cents = amountToCents(form.threshold);
    if (cents === null) errors.threshold = 'Type an amount such as 12.50.';
    return cents;
  }
  if (unit === 'percent') {
    const pct = Number(String(form.threshold).trim().replace(',', '.'));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      errors.threshold = 'Type a percentage between 0 and 100.';
      return null;
    }
    return pct;
  }
  if (unit === 'ratio') {
    const text = String(form.threshold).trim().replace(',', '.');
    const ratio = /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : null;
    if (ratio === null || ratio <= 0 || ratio > MAX_RETURN) {
      errors.threshold = 'Type a number such as 2.5: the purchases were worth two and a half times the spend.';
      return null;
    }
    return ratio;
  }
  const count = toWhole(form.threshold);
  if (count === null) errors.threshold = 'Type a whole number.';
  return count;
}

/** The form as the body of POST /ads/rules, or what is still wrong with it: `{ body | null, errors }`. */
export function toBody(form, limits = DEFAULT_LIMITS) {
  const errors = {};
  const one = form.scope_type === 'campaign';
  const name = String(form.name || '').trim();
  if (!name) errors.name = 'Give the rule a name.';
  if (one && !toWhole(form.campaign_id)) errors.campaign_id = 'Choose the campaign this rule watches.';
  const threshold = thresholdOf(form, errors);
  let minSpend = null;
  if (!isBlank(form.min_spend)) {
    minSpend = amountToCents(form.min_spend);
    if (minSpend === null) errors.min_spend = 'Type an amount such as 20.00, or leave it empty.';
  }
  let minImpressions = null;
  if (!isBlank(form.min_impressions)) {
    minImpressions = toWhole(form.min_impressions);
    if (minImpressions === null) errors.min_impressions = 'Type a whole number, or leave it empty.';
  }
  const changesBudget = BUDGET_ACTIONS.includes(form.action);
  let changePct = null;
  let maxDaily = null;
  let minDaily = null;
  if (changesBudget) {
    const most = form.action === 'raise_budget' ? limits.max_raise_pct : limits.max_change_pct;
    changePct = toWhole(form.change_pct);
    if (changePct === null || changePct < 1 || changePct > most) {
      errors.change_pct = `Type a whole percentage from 1 to ${most}.`;
      changePct = null;
    }
  }
  if (form.action === 'raise_budget') {
    maxDaily = amountToCents(form.max_daily_budget);
    if (!maxDaily) {
      errors.max_daily_budget = 'A rule that raises a budget needs a maximum it never goes above.';
      maxDaily = null;
    }
  }
  if (form.action === 'lower_budget' && !isBlank(form.min_daily_budget)) {
    minDaily = amountToCents(form.min_daily_budget);
    if (minDaily === null || minDaily < limits.min_daily_budget_cents) {
      errors.min_daily_budget = `Type an amount of at least ${centsToAmount(limits.min_daily_budget_cents)}, or leave it empty.`;
      minDaily = null;
    }
  }
  if (Object.keys(errors).length) return { body: null, errors };
  return {
    errors,
    body: {
      name,
      scope_type: one ? 'campaign' : 'all',
      campaign_id: one ? toWhole(form.campaign_id) : null,
      network: one || !form.network || form.network === 'all' ? null : form.network,
      metric: form.metric,
      comparator: form.comparator,
      threshold,
      time_window: form.time_window,
      min_spend_cents: minSpend,
      min_impressions: minImpressions,
      action: form.action,
      change_pct: changePct,
      max_daily_budget_cents: maxDaily,
      min_daily_budget_cents: minDaily,
      cooldown_hours: toWhole(form.cooldown_hours) || limits.default_cooldown_hours,
      results_only: !one && form.results_only === true,
      tactic: form.tactic || null,
    },
  };
}

/** The actions a rule may take for what it watches; `network` null = campaigns of every network. */
export function actionsFor(options, network) {
  if (!network || network === 'all') return ALL_ACTIONS;
  const known = (options?.networks || []).find((n) => n.id === network);
  if (!known) return options ? ['notify'] : ALL_ACTIONS;
  return ALL_ACTIONS.filter((a) => known.actions.includes(a));
}
/** The networks where a rule can only tell the customer. */
export const notifyOnlyNetworks = (options) => (options?.networks || []).filter((n) => !n.actions.includes('pause')).map((n) => n.label);
export const controlledNetworks = (options) => (options?.networks || []).filter((n) => n.actions.includes('pause')).map((n) => n.label);

/** 'on' (it runs), 'off' (confirmed once, switched off), 'unconfirmed' (new or edited: its sentence was not confirmed). */
export function ruleState(rule) {
  if (rule?.enabled) return 'on';
  return rule?.confirmed_at ? 'off' : 'unconfirmed';
}
export const STATE_LABELS = { on: 'On', off: 'Off', unconfirmed: 'Waiting for your OK' };
export const STATE_TONES = { on: 'ok', off: 'muted', unconfirmed: 'warn' };

/** A measured value in the unit of its metric. */
export function formatMetric(metric, value, currency, money) {
  if (value === null || value === undefined) return 'unknown';
  const unit = METRIC_UNITS[metric];
  if (unit === 'money') return money(value, currency);
  if (unit === 'percent') return `${Math.round(Number(value) * 100) / 100}%`;
  if (unit === 'ratio') return `${Math.round(Number(value) * 100) / 100}x`;
  return new Intl.NumberFormat('en-US').format(Number(value));
}

/** "Cost per result €17.50", or the honest version when there is no result to divide by yet. */
export function measuredText({ metric, value, currency, noResultsYet = false, spendCents = null }, money) {
  const label = METRIC_LABELS[metric] || metric;
  if (noResultsYet) return `${label} unknown: no result yet, ${money(spendCents ?? 0, currency)} spent`;
  if (value === null || value === undefined) return `${label} unknown`;
  return `${label} ${formatMetric(metric, value, currency, money)}`;
}

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** One history row in plain words: { tone, title, detail }. */
export function describeRun(run, money) {
  const d = run.details || {};
  const currency = d.currency || null;
  const saw = measuredText(
    { metric: run.metric, value: run.metric_value, currency, noResultsYet: !!d.no_results_yet, spendCents: d.totals?.spend_cents },
    money,
  );
  if (run.outcome === 'failed')
    return { tone: 'bad', title: 'The network refused', detail: `${saw}. ${run.error || 'No reason was given.'}` };
  if (run.outcome === 'skipped')
    return { tone: 'muted', title: 'Nothing was changed', detail: `${saw}. ${cap(d.why || run.skip_reason || 'The rule could not act')}.` };
  let title = 'Told you';
  if (run.action === 'pause') title = 'Paused the campaign';
  else if (run.action === 'resume') title = 'Restarted the campaign';
  else if (BUDGET_ACTIONS.includes(run.action)) {
    const verb = run.action === 'raise_budget' ? 'Raised' : 'Lowered';
    title = `${verb} the daily budget from ${money(d.before_cents, currency)} to ${money(d.after_cents, currency)}`;
  }
  return { tone: 'ok', title, detail: `${saw}.` };
}

const WAIT_REASONS = {
  condition_not_met: 'The condition is not true right now.',
  never_synced: 'Its numbers were never read from the network, so the rule waits.',
  stale_data: 'Its numbers are out of date, so the rule waits for the next refresh.',
  not_for_results: 'This campaign is not meant to get results, so the rule leaves it alone.',
  no_data: 'There are no numbers for this period yet.',
  below_min_spend: 'Not enough was spent in this period for the rule to judge.',
  below_min_impressions: 'Too few impressions in this period for the rule to judge.',
  metric_unknown: 'The number cannot be known yet: there is no result, or the results carry no value.',
  cooldown: 'The rule already acted on this campaign and waits before acting again.',
  not_active: 'The campaign is not running.',
};

/** One "check now" row: { acts, title, detail }. Nothing was changed; this is what would happen. */
export function describeDryRun(row, money) {
  const saw = measuredText(
    {
      metric: row.metric,
      value: row.metric_value,
      currency: row.currency,
      noResultsYet: !!row.no_results_yet,
      spendCents: row.totals?.spend_cents,
    },
    money,
  );
  if (row.would === 'nothing') {
    const why = row.why ? `${cap(row.why)}.` : WAIT_REASONS[row.reason] || 'The rule would not act.';
    return { acts: false, title: 'Would do nothing', detail: `${saw}. ${why}` };
  }
  let title = 'Would tell you';
  if (row.would === 'pause') title = 'Would pause the campaign';
  else if (row.would === 'resume') title = 'Would restart the campaign';
  else if (BUDGET_ACTIONS.includes(row.would)) {
    const verb = row.would === 'raise_budget' ? 'raise' : 'lower';
    title = `Would ${verb} the daily budget from ${money(row.before_cents, row.currency)} to ${money(row.after_cents, row.currency)}`;
  }
  return { acts: true, title, detail: `${saw}.` };
}

/** What the last scheduled check of a rule saw, in one line; null when it was never checked. */
export function lastCheckText(rule) {
  const c = rule?.last_check;
  if (!c || !c.at) return null;
  const n = Number(c.campaigns) || 0;
  const parts = [`${n} ${n === 1 ? 'campaign' : 'campaigns'} checked`];
  const acted = Number(c.executed) || 0;
  parts.push(acted ? `acted on ${acted}` : 'nothing to do');
  if (Number(c.stale) > 0) parts.push(`${c.stale} skipped because the numbers were out of date`);
  return parts.join(', ');
}
export const lastCheckFailed = (rule) => Number(rule?.last_check?.failed) > 0;

/** "Last triggered 2 hours ago. Last check 10 minutes ago: 2 campaigns checked, nothing to do." */
export function rowFootnote(rule, ago) {
  const fired = rule.last_fired_at ? `Last triggered ${ago(rule.last_fired_at)}.` : 'Has not triggered yet.';
  const checked = lastCheckText(rule);
  return checked ? `${fired} Last check ${ago(rule.last_check.at)}: ${checked}.` : fired;
}

/** What is usual for the workspace, as the parts of one sentence (tactics `baseline`); [] = nothing known yet. */
export function usualParts(baseline, money) {
  const u = baseline?.usual || {};
  const parts = [];
  if (u.cost_per_result_cents !== null && u.cost_per_result_cents !== undefined)
    parts.push(`a result costs you ${money(u.cost_per_result_cents, baseline.currency)}`);
  if (u.click_rate_pct !== null && u.click_rate_pct !== undefined)
    parts.push(`your ads are clicked ${formatMetric('ctr', u.click_rate_pct, null, money)} of the times they are shown`);
  if (u.return !== null && u.return !== undefined)
    parts.push(`they bring back ${formatMetric('roas', u.return, null, money)} what they cost`);
  return parts;
}
const listed = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);
export function tacticsIntro(baseline, money) {
  if (!baseline) return 'Rules to start from, with their numbers worked out from your own results.';
  const parts = usualParts(baseline, money);
  const days = `the last ${baseline.days} days`;
  return parts.length
    ? `Worked out from your own numbers of ${days}: ${listed(parts)}.`
    : `There are too few results in ${days} to know what is usual for you, so these start from standard lines you can change.`;
}

/** 'on' (a rule made from it runs), 'saved' (made, none switched on), or null (not used yet). */
export function tacticUse(tactic) {
  if (Number(tactic?.switched_on) > 0) return 'on';
  return Number(tactic?.rules) > 0 ? 'saved' : null;
}
export const TACTIC_USE_LABELS = { on: 'In use', saved: 'Saved, switched off' };
export const TACTIC_GROUPS = [
  { id: 'protect', title: 'Protect your budget' },
  { id: 'grow', title: 'Grow what works' },
];

/** The one currency of a list of campaigns, or null when they differ or none says. */
export function sharedCurrency(campaigns) {
  const set = new Set((campaigns || []).map((c) => c.currency).filter(Boolean));
  return set.size === 1 ? [...set][0] : null;
}
