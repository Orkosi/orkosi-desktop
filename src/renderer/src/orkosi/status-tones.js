/**
 * status-tones.js — the ONE map from a status word of Orkosi's API to the tone it is said in and the words shown
 * for it: `<StatusBadge status="scheduled" />` (kit.jsx) draws it. The map is the website's
 * (frontend/src/pages/Marketing/shared/StatusBadge.jsx), in the app's tones: muted (draft-like), info (in flight),
 * ok (good), warn (caution), bad. A status nobody listed is shown in its own words, in the muted tone. No JSX here:
 * a test reads this file with plain Node.
 */

/** @type {Record<string, 'muted'|'info'|'ok'|'warn'|'bad'>} */
export const STATUS_TONES = {
  // neutral, draft-like
  draft: 'muted',
  local: 'muted',
  pending: 'muted',
  queued: 'muted',
  cancelled: 'muted',
  canceled: 'muted',
  skipped: 'muted',
  archived: 'muted',
  // in flight
  running: 'info',
  scheduled: 'info',
  publishing: 'info',
  processing: 'info',
  syncing: 'info',
  in_review: 'info',
  pending_review: 'info',
  // good
  active: 'ok',
  published: 'ok',
  synced: 'ok',
  done: 'ok',
  completed: 'ok',
  fulfilled: 'ok',
  connected: 'ok',
  configured: 'ok',
  pass: 'ok',
  // caution
  paused: 'warn',
  warn: 'warn',
  warning: 'warn',
  expired: 'warn',
  partial: 'warn',
  needs_attention: 'warn',
  // bad
  failed: 'bad',
  error: 'bad',
  fail: 'bad',
  disconnected: 'bad',
  missing: 'bad',
  disapproved: 'bad',
};

/** A status as it is looked up: lower-cased, trimmed, spaces and hyphens written as underscores ("In review" → in_review). */
export const statusKey = (status) =>
  String(status ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

/** The tone a status is said in; muted when nobody listed it. */
export const statusTone = (status) => STATUS_TONES[statusKey(status)] || 'muted';

/** The words of a status in sentence case: `in_review` → In review. An empty status is "Draft", as on the website. */
export function statusLabel(status) {
  const words = statusKey(status).replace(/_+/g, ' ').trim();
  if (!words) return 'Draft';
  return words[0].toUpperCase() + words.slice(1);
}
