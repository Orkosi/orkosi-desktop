/**
 * _prospect-words.js: the words of Prospects, as the website says them (pages/Marketing/prospects/prospect-helpers.js).
 * The server decides what a value means; this only turns its codes into the words the screens show. Tones are the kit's.
 */
import { fmt } from '../../format.js';

/** Why a prospect was picked, in the customer's words. */
export const SIGNALS = Object.freeze({
  hiring: { label: 'Hiring', hint: 'Companies advertising a job that shows they need what you sell.' },
  funding: { label: 'Raised money', hint: 'Companies that announced a funding round.' },
  competitor: { label: 'Uses a competitor', hint: 'Companies that talk about a competitor you named.' },
  pain: { label: 'Has the problem', hint: 'People describing the problem you solve.' },
  launch: { label: 'Launched something', hint: 'Companies that announced a product or a market.' },
  lookalike: { label: 'Like your customers', hint: 'Companies similar to the customers you named.' },
  manual: { label: 'Added by hand', hint: '' },
});

/** @param {string|null|undefined} kind */
export const signalLabel = (kind) => SIGNALS[kind]?.label || 'Found on the web';

/** A prospect's status: the label, and the badge's tone. */
export const PROSPECT_STATUSES = Object.freeze({
  new: { label: 'New', tone: 'muted' },
  contacting: { label: 'Being contacted', tone: 'info' },
  replied: { label: 'Answered', tone: 'ok' },
  interested: { label: 'Interested', tone: 'ok' },
  not_interested: { label: 'Not interested', tone: 'muted' },
  unsubscribed: { label: 'Unsubscribed', tone: 'warn' },
  bounced: { label: 'Address does not exist', tone: 'bad' },
  archived: { label: 'Archived', tone: 'muted' },
});
/** The statuses the list can be filtered by, in the order of the pipeline. */
export const STATUS_FILTERS = Object.freeze([
  'new',
  'contacting',
  'replied',
  'interested',
  'not_interested',
  'unsubscribed',
  'bounced',
  'archived',
]);
/** The statuses a person may set by hand (the rest are set by what happened). */
export const MANUAL_STATUSES = Object.freeze(['new', 'interested', 'not_interested', 'archived']);

/** @param {string} status */
export const statusOf = (status) => PROSPECT_STATUSES[status] || { label: String(status || ''), tone: 'muted' };

/** The name a prospect is listed under: the person, else the company, else its website. */
export function prospectName(p) {
  return p?.full_name || p?.company_name || p?.company_domain || p?.email || 'Unnamed prospect';
}

/** The line under the name: "Head of Sales at Acme Robotics". */
export function prospectLine(p) {
  const company = p?.company_name || p?.company_domain || '';
  if (!p?.full_name) return p?.company_name && p?.company_domain ? p.company_domain : '';
  if (p.job_title && company) return `${p.job_title} at ${company}`;
  return p.job_title || company;
}

/** What is known about the e-mail address: `{ label, tone, found }`. */
export function emailState(p) {
  if (p?.email && p.email_status === 'invalid') return { label: 'Address does not exist', tone: 'bad', found: false };
  if (p?.email) {
    const where = p.email_source === 'website' ? 'from their site' : p.email_source === 'hunter' ? 'looked up' : 'typed in';
    const note = p.email_status === 'risky' ? `${where}, not confirmed` : where;
    return { label: `${p.email} (${note})`, tone: p.email_status === 'risky' ? 'warn' : 'ok', found: true };
  }
  return { label: 'No address so far', tone: 'muted', found: false };
}

/** What a prospect's answer was read as. */
export const REPLY_INTENTS = Object.freeze({
  interested: 'Interested',
  question: 'Asked a question',
  not_now: 'Not now',
  not_interested: 'Not interested',
  unsubscribe: 'Asked to stop',
  auto_reply: 'Automatic reply',
});

/** What "Find e-mail" came back with, as one sentence. */
export function enrichSentence(out) {
  const who = prospectName(out?.prospect);
  if (out?.outcome === 'found') return `Found ${out.prospect.email} for ${who}.`;
  if (out?.outcome === 'already') return `${who} already has an address.`;
  if (out?.outcome === 'suppressed') return `${who} is on your do-not-contact list, so nothing was looked up.`;
  const paid = {
    not_configured: 'The paid lookup is not switched on for this workspace.',
    no_credits: 'The paid lookup was skipped: there are not enough credits.',
    failed: 'The paid lookup did not answer. Try again later.',
    skipped: '',
    used: 'The paid lookup found nothing either, so it was not charged.',
  }[out?.paid_lookup];
  return `No address found for ${who} on their site. ${paid || ''}`.trim();
}

/** What "Find prospects" came back with, as one sentence. */
export function findSentence(out) {
  const added = Number(out?.added || 0);
  const updated = Number(out?.updated || 0);
  if (!Number(out?.read || 0)) return 'The search found nothing to read. Add a keyword or a kind of company and try again.';
  if (!added && !updated) return 'Nothing new this time: the search results named nobody that fits this profile.';
  const parts = [];
  if (added) parts.push(`${added} new ${added === 1 ? 'prospect' : 'prospects'}`);
  if (updated) parts.push(`${updated} already on your list`);
  return `Found ${parts.join(' and ')}.`;
}

/** Why a prospect was not added to a sequence. */
export const SKIP_REASONS = Object.freeze({
  not_found: 'is no longer on the list',
  no_email: 'has no e-mail address yet',
  invalid_email: 'has an address that does not exist',
  suppressed: 'is on your do-not-contact list',
  already_enrolled: 'is already in this sequence',
  unsubscribed: 'unsubscribed',
  bounced: 'has an address that does not exist',
  not_interested: 'said they are not interested',
  archived: 'is archived',
  country_rule: 'may not be written a first e-mail in their country',
});

/** True when somebody was left out because of the country table (how to change it is then worth saying). */
export const leftOutByCountry = (out) => (out?.skipped || []).some((s) => s.reason === 'country_rule');

/**
 * `{ enrolled, skipped }` → the sentences of the result, the good one first. A reason the server put in a
 * sentence of its own (`detail`: which country, what its rule asks for) is shown as it came.
 */
export function enrollSentences(out, namesById = {}) {
  const lines = [];
  const n = Number(out?.enrolled || 0);
  if (n) lines.push(`${n} ${n === 1 ? 'prospect was' : 'prospects were'} added. Their e-mails are being written.`);
  for (const s of out?.skipped || []) {
    const who = namesById[s.prospect_id] || 'One prospect';
    if (s.detail) lines.push(`${who} was not added. ${s.detail}`);
    else lines.push(`${who} ${SKIP_REASONS[s.reason] || 'could not be added'}.`);
  }
  if (!lines.length) lines.push('Nobody was added.');
  return lines;
}

// ── Profiles ─────────────────────────────────────────────────────────────────
/** The profile in two short lines for its card. */
export function profileSummary(profile) {
  const b = profile?.b2b || {};
  const who = [...(b.job_titles || []).slice(0, 3)];
  const where = [...(b.industries || []).slice(0, 3), ...(b.regions || []).slice(0, 2)];
  return {
    who: who.length ? who.join(', ') : 'Anyone at the company',
    where: where.length ? where.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'Any kind of company',
  };
}

/** What the last daily search did, as one sentence, or null when it never ran. */
export function watcherSentence(watcher) {
  if (!watcher?.last_run_at) return null;
  if (watcher.last_error) return `The last daily search failed: ${watcher.last_error}`;
  const added = Number(watcher.last_result?.added || 0);
  return added
    ? `The last daily search added ${added} ${added === 1 ? 'prospect' : 'prospects'}.`
    : 'The last daily search found nobody new.';
}

// ── Sequences ────────────────────────────────────────────────────────────────
export const WEEKDAYS = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

export const SEQUENCE_STATUSES = Object.freeze({
  draft: { label: 'Not started', tone: 'muted' },
  active: { label: 'Sending', tone: 'ok' },
  paused: { label: 'Paused', tone: 'warn' },
  archived: { label: 'Archived', tone: 'muted' },
});

/** "E-mail 2, 3 days after the one before". */
export function stepTitle(index, step) {
  if (index === 0) return 'E-mail 1, sent first';
  const days = Number(step?.delay_days) || 0;
  return `E-mail ${index + 1}, ${days} ${days === 1 ? 'day' : 'days'} after the one before, if they did not answer`;
}

/** "Mon to Fri, 09:00 to 17:00". */
export function windowLabel(w) {
  const days = [...(w?.weekdays || [])].sort((a, b) => a - b);
  const hour = (h) => `${String(Number(h) || 0).padStart(2, '0')}:00`;
  const run = days.length > 1 && days.every((d, i) => i === 0 || d === days[i - 1] + 1);
  const dayText = !days.length
    ? 'No day'
    : days.length === 7
      ? 'Every day'
      : run
        ? `${WEEKDAYS[days[0]]} to ${WEEKDAYS[days[days.length - 1]]}`
        : days.map((d) => WEEKDAYS[d]).join(', ');
  return `${dayText}, ${hour(w?.start_hour)} to ${hour(w?.end_hour)}`;
}

// ── E-mails ──────────────────────────────────────────────────────────────────
export const MESSAGE_STATUSES = Object.freeze({
  draft: { label: 'Waiting for you', tone: 'warn' },
  approved: { label: 'Approved', tone: 'info' },
  sending: { label: 'Going out', tone: 'info' },
  sent: { label: 'Sent', tone: 'ok' },
  failed: { label: 'Not delivered', tone: 'bad' },
  skipped: { label: 'Skipped', tone: 'muted' },
});
/** The filters of the e-mail list, the review queue first. */
export const MESSAGE_FILTERS = Object.freeze(['draft', 'approved', 'sent', 'failed', 'skipped']);

/** Can this e-mail still be changed or decided on? */
export const messageOpen = (m) => m?.status === 'draft' || m?.status === 'approved';

// ── Mailboxes ────────────────────────────────────────────────────────────────
export const MAILBOX_STATUSES = Object.freeze({
  active: { label: 'Connected', tone: 'ok' },
  error: { label: 'Needs attention', tone: 'bad' },
  disconnected: { label: 'Disconnected', tone: 'muted' },
});

// ── Do not contact ───────────────────────────────────────────────────────────
export const SUPPRESSION_REASONS = Object.freeze({
  unsubscribed: 'They unsubscribed',
  bounced: 'The address does not exist',
  complaint: 'They marked an e-mail as spam',
  manual: 'Added by you',
});
/** Only an entry added by hand can be taken off the list. */
export const suppressionRemovable = (row) => row?.reason === 'manual';

// ── Prices and numbers ───────────────────────────────────────────────────────
/** What a step costs, in words ("$0.25"), from the overview's price list, or null when it is not listed. */
export function priceOf(prices, key) {
  const usd = Number((prices || []).find((p) => p.key === key)?.usd);
  return Number.isFinite(usd) && usd > 0 ? fmt.money(Math.round(usd * 100), 'USD') : null;
}

/** The tiles above the page, from `stats`: what is in the pipeline now. */
export function pipelineTiles(stats) {
  const s = stats || {};
  const by = s.by_status || {};
  return [
    {
      key: 'found',
      label: 'Prospects',
      value: Number(s.total || 0),
      hint: `${Number(s.with_email || 0)} with an e-mail address`,
    },
    {
      key: 'awaiting',
      label: 'E-mails waiting for you',
      value: Number(s.awaiting_approval || 0),
      hint: `${Number(s.scheduled || 0)} approved and scheduled`,
    },
    {
      key: 'sent',
      label: 'E-mails sent',
      value: Number(s.sent || 0),
      hint: `in the last ${Number(s.days || 30)} days`,
    },
    {
      key: 'replied',
      label: 'Answers',
      value: Number(s.replied || 0),
      hint: `${Number(by.interested || 0)} interested`,
    },
  ];
}
