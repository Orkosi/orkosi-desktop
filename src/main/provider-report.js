'use strict';

// Only pass recognised fields from tool output across IPC. Neither a tool name nor
// a missing API key proves that the person has a paid subscription.
const plans = new Set(['free', 'go', 'plus', 'pro', 'team', 'business', 'enterprise', 'edu']);
const safeModel = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9._:/[\]-]{0,99}$/i.test(value) && !/^(sk-|gh[pousr]_|AKIA|eyJ)/i.test(value) ? value : null;
const reset = (seconds) => (Number.isSafeInteger(seconds) && seconds > 0 && seconds < 1e11 ? seconds * 1000 : null);

function codexReport(record) {
  const rate = record?.payload?.rate_limits;
  const at = Date.parse(record?.timestamp);
  if (
    record?.type !== 'event_msg' ||
    record.payload?.type !== 'token_count' ||
    !rate ||
    !Number.isFinite(at) ||
    (rate.limit_id && rate.limit_id !== 'codex')
  )
    return null;
  const plan = plans.has(rate.plan_type) ? rate.plan_type : null;
  const windows = [];
  for (const key of ['primary', 'secondary']) {
    const row = rate[key];
    if (!Number.isFinite(row?.used_percent) || row.used_percent < 0 || row.used_percent > 100) continue;
    const minutes = row.window_minutes;
    const label =
      Number.isSafeInteger(minutes) && minutes > 0
        ? minutes % 1440 === 0
          ? minutes / 1440 + ' days'
          : minutes % 60 === 0
            ? minutes / 60 + ' hours'
            : minutes + ' minutes'
        : key === 'primary'
          ? 'Primary'
          : 'Secondary';
    windows.push({ label, percent: row.used_percent, reset: reset(row.resets_at) });
  }
  return { at, plan, windows };
}

function claudeReport(info, at) {
  const label = new Map([
    ['five_hour', '5 hours'],
    ['seven_day', '7 days'],
    ['seven_day_opus', 'Opus · 7 days'],
    ['seven_day_sonnet', 'Sonnet · 7 days'],
    ['overage', 'On-demand'],
  ]).get(info?.rateLimitType);
  if (!label || !Number.isFinite(info.utilization) || info.utilization < 0 || info.utilization > 1) return null;
  return { at, label, percent: info.utilization * 100, reset: reset(info.resetsAt) };
}
module.exports = { safeModel, codexReport, claudeReport };
