/**
 * r2-mail-model.js: the figures of the e-mail dashboards, as plain functions of what the server answers (no React).
 * Every number here is a field of GET /email-marketing, GET /email-marketing/campaigns, GET …/campaigns/:id/stats,
 * GET …/lists or GET …/sender, or a ratio of two such fields. A ratio with nothing under it is null: nobody
 * measured it, which is not zero. Tested in test/r2-mail-model.test.js.
 */

import { fmt } from '../../format.js';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? 0 : Number(v));

/** `n / d` as a share between 0 and 1, or null when there is nothing under it. */
export function ratio(n, d) {
  const under = num(d);
  if (under <= 0) return null;
  return Math.max(0, Math.min(1, num(n) / under));
}

/**
 * The 30-day funnel of the Overview (GET /email-marketing `last_30d`): sent → delivered → opened → clicked. The
 * open and click rates are over the delivered count, or the sent count while no delivery was reported, as the
 * website reads them (EmailOverviewView.jsx `pct(m.opened, m.delivered || m.sent)`).
 * @returns {{ id: string, label: string, value: number, part: number|null, rate: number|null }[]}
 *   `part`: the share of the first step (the bar's length); `rate`: the share the website names, or null.
 */
export function monthFunnel(month = {}) {
  const sent = num(month.sent);
  const delivered = num(month.delivered);
  const base = delivered || sent;
  return [
    { id: 'sent', label: 'Sent', value: sent, part: sent ? 1 : null, rate: null },
    { id: 'delivered', label: 'Delivered', value: delivered, part: ratio(delivered, sent), rate: ratio(delivered, sent) },
    { id: 'opened', label: 'Opened', value: num(month.opened), part: ratio(month.opened, sent), rate: ratio(month.opened, base) },
    { id: 'clicked', label: 'Clicked', value: num(month.clicked), part: ratio(month.clicked, sent), rate: ratio(month.clicked, base) },
  ];
}

/** The funnel of one campaign (GET …/stats `counts`): recipients → sent → delivered → opened → clicked. */
export function campaignFunnel(counts = {}) {
  const all = num(counts.recipients);
  const sent = num(counts.sent);
  const delivered = num(counts.delivered);
  const base = delivered || sent;
  return [
    { id: 'recipients', label: 'Recipients', value: all, part: all ? 1 : null, rate: null },
    { id: 'sent', label: 'Sent', value: sent, part: ratio(sent, all), rate: ratio(sent, all) },
    { id: 'delivered', label: 'Delivered', value: delivered, part: ratio(delivered, all), rate: ratio(delivered, sent) },
    { id: 'opened', label: 'Opened', value: num(counts.opened), part: ratio(counts.opened, all), rate: ratio(counts.opened, base) },
    { id: 'clicked', label: 'Clicked', value: num(counts.clicked), part: ratio(counts.clicked, all), rate: ratio(counts.clicked, base) },
  ];
}

const AUDIENCE = [
  ['subscribed', 'Subscribed'],
  ['not_subscribed', 'Not subscribed'],
  ['unsubscribed', 'Unsubscribed'],
  ['bounced', 'Bounced or marked as spam'],
];
/**
 * The audience as the parts of one bar (GET /email-marketing `contacts`). `total` is the server's own total; the
 * parts are the four statuses it counts (bounced holds the complained too, contacts.counts()).
 * @returns {{ total: number, parts: { id: string, label: string, value: number, part: number|null }[] }}
 */
export function audienceParts(contacts = {}) {
  const total = num(contacts.total);
  return {
    total,
    parts: AUDIENCE.map(([id, label]) => ({ id, label, value: num(contacts[id]), part: ratio(contacts[id], total) })),
  };
}

/**
 * The sender's state in the words of the website's SenderStatus (EmailOverviewView.jsx 33-71), and the button.
 * @param {{ mode?: string, from?: string|null, identity?: { identity?: string }|null }|null|undefined} sender
 */
export function senderWords(sender) {
  const mode = sender?.mode || 'none';
  if (mode === 'none')
    return {
      mode,
      word: 'Not set',
      tone: 'bad',
      icon: 'circle-alert',
      sentence: 'No sender address yet. Campaigns need one.',
      button: 'Add sender address',
    };
  if (mode === 'verified')
    return { mode, word: 'Verified', tone: 'ok', icon: 'circle-check', sentence: `Sending as ${sender.from}.`, button: 'Manage sender' };
  const own = sender?.identity?.identity;
  return {
    mode,
    word: 'Sent for you',
    tone: 'warn',
    icon: 'clock',
    sentence: `Sending on your behalf as ${sender.from} until ${own || 'your address'} is confirmed.`,
    button: 'Manage sender',
  };
}

/** The sender's day (GET /email-marketing `quota`): what left in 24 hours of what may. Null without a daily limit. */
export function senderDay(quota = {}) {
  const daily = num(quota.daily);
  if (!daily) return null;
  const used = num(quota.used_24h);
  return { daily, used, left: Math.max(daily - used, 0), part: ratio(used, daily) };
}

/** `sender` is GET /email-marketing/sender (or the overview's `sender`); null = not read, so not known. */
export const needsSender = (sender) => Boolean(sender) && sender.mode === 'none';

/** The Credits cell of a campaign row: charged, else the estimate once it is not a draft, else nothing (website 149). */
export function campaignCredits(c = {}) {
  if (num(c.charged_credits)) return num(c.charged_credits);
  if (c.status === 'draft') return null;
  return num(c.estimated_credits) || null;
}

/** The Sent cell: nothing for a draft, else `sent of total` (website 146). */
export function campaignSent(c = {}) {
  if (c.status === 'draft' || !num(c.recipients_total)) return null;
  return { sent: num(c.sent_count), of: num(c.recipients_total) };
}

/** The When cell: the time that matters to this state and what it is (website 152, with the desktop's own "leaves" word). */
export function campaignWhen(c = {}) {
  if (c.status === 'scheduled' && c.scheduled_at) return { kind: 'leaves', at: c.scheduled_at };
  if (c.completed_at) return { kind: 'finished', at: c.completed_at };
  if (c.started_at) return { kind: 'started', at: c.started_at };
  return c.updated_at ? { kind: 'changed', at: c.updated_at } : null;
}

const RESUMES = { daily_limit: true, account_guard: true, hold: true, reputation: true, bounce_rate: false };
/** The line under a paused badge (website 135-139): whether it goes on by itself. Null when not paused. */
export function pauseLine(c = {}) {
  if (c.status !== 'paused') return null;
  return RESUMES[c.pause_reason] ? 'Continues by itself.' : 'Needs your attention.';
}

/** A campaign that changes by itself: the list reads again only while one is here (website 58). */
export const anyMoving = (rows = []) => rows.some((c) => c && (c.status === 'sending' || c.status === 'paused'));

/** The recipient's outcome, the strongest word first (website CampaignStatsPanel outcomeOf). */
export function outcomeOf(r = {}) {
  if (r.complained_at) return 'complained';
  if (r.bounced_at) return 'bounced';
  if (r.clicked_at) return 'clicked';
  if (r.opened_at) return 'opened';
  if (r.delivered_at) return 'delivered';
  return r.status || 'unknown';
}
export const OUTCOME = {
  queued: ['Queued', 'muted'],
  sending: ['Sending', 'info'],
  sent: ['Sent', 'ok'],
  delivered: ['Delivered', 'ok'],
  opened: ['Opened', 'ok'],
  clicked: ['Clicked', 'ok'],
  bounced: ['Bounced', 'bad'],
  complained: ['Reported as spam', 'bad'],
  failed: ['Failed', 'bad'],
  suppressed: ['Suppressed', 'muted'],
  skipped: ['Skipped', 'muted'],
  unknown: ['Unknown', 'warn'],
};
/** The recipient states the table can be narrowed to, in the website's words. */
export const RECIPIENT_FILTERS = [
  ['', 'Every recipient'],
  ['queued', 'Queued'],
  ['sent', 'Sent'],
  ['failed', 'Failed'],
  ['suppressed', 'Suppressed'],
  ['skipped', 'Skipped (no longer in your contacts at their turn)'],
  ['unknown', 'Unknown (not sent again, to avoid a duplicate)'],
];

const n = (v) => num(v).toLocaleString();
/** The sentence on who was left out of a campaign (website 180-192), or null when nobody was. */
export function leftOutSentence(stats = {}) {
  const c = stats.counts || {};
  const parts = [
    num(stats.held_back) ? `${n(stats.held_back)} held back before the send (address not checked, or risky)` : '',
    num(c.skipped) ? `${n(c.skipped)} skipped (no longer in your contacts when their turn came)` : '',
    num(c.unknown) ? `${n(c.unknown)} unknown (interrupted mid-send; not sent again, to avoid a duplicate)` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

/** What came back, each against the sent count (GET …/stats `rates`, already in whole percent). */
export function returnRates(stats = {}) {
  const c = stats.counts || {};
  const r = stats.rates || {};
  const sent = num(c.sent);
  const one = (id, label, count, pct, tone) => ({
    id,
    label,
    count: num(count),
    pct: sent ? num(pct) : null,
    tone: sent && num(count) ? tone : undefined,
  });
  return [
    one('bounced', 'Bounced', c.bounced, r.bounce_pct, 'warn'),
    one('complained', 'Reported as spam', c.complained, r.complaint_pct, 'bad'),
    one('unsubscribed', 'Unsubscribed', c.unsubscribed, r.unsubscribe_pct, 'muted'),
  ];
}

/** The words of a list's chip: "Regulars · 2 of 3" (website lists strip). */
export const listChip = (l = {}) => fmt.of(num(l.subscribed_count), num(l.member_count));

/** The first words of an e-mail for a small paper: one paragraph, at most `most` characters. */
export function paperWords(text, most = 220) {
  const words = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (words.length <= most) return words;
  const cut = words.slice(0, most);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).trim()}…`;
}
