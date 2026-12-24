/** _words.js: the words of the e-mail screens, as the website says them (campaignPause.js, emailConfirmCopy.js, ContactsView.jsx). */

export const CONTACT_STATUS = {
  subscribed: ['Subscribed', 'ok'],
  not_subscribed: ['Not subscribed', 'muted'],
  unsubscribed: ['Unsubscribed', 'warn'],
  bounced: ['Bounced', 'bad'],
  complained: ['Marked as spam', 'bad'],
};
export const CHECKS = {
  valid: ['Deliverable', 'ok'],
  risky: ['Risky', 'warn'],
  invalid: ['Undeliverable', 'bad'],
  unknown: ['Not confirmed', 'muted'],
  unchecked: ['Not checked', 'muted'],
};
export const CHECK_REASONS = {
  syntax: 'The address is not written correctly.',
  no_mail_server: 'This domain has no mail server.',
  null_mx: 'This domain says it accepts no e-mail.',
  typo: 'The domain looks misspelt.',
  disposable: 'Throw-away address that expires.',
  implicit_mx: 'The domain has no dedicated mail server.',
  role: 'Shared mailbox, not a person.',
  dns_unknown: 'The domain did not answer. It is checked again later.',
};

export const CAMPAIGN_STATUS = {
  draft: ['Draft', 'muted'],
  scheduled: ['Scheduled', 'info'],
  sending: ['Sending', 'info'],
  sent: ['Sent', 'ok'],
  paused: ['Paused', 'warn'],
  failed: ['Failed', 'bad'],
  cancelled: ['Cancelled', 'muted'],
};
const PAUSED = {
  daily_limit: 'Paused: daily limit',
  account_guard: 'Paused: sending is paused',
  hold: 'Paused: on hold',
  reputation: 'Paused: bounces or spam reports',
  bounce_rate: 'Paused: too many bounces',
};
/** The badge of a campaign: its state in words, with the reason when it is paused. */
export const campaignState = (c) => [
  (c.status === 'paused' && PAUSED[c.pause_reason]) || (CAMPAIGN_STATUS[c.status] || [c.status])[0],
  (CAMPAIGN_STATUS[c.status] || [])[1] || 'muted',
];

const BY_ITSELF = 'Nothing is lost: the remaining recipients are kept and the campaign continues by itself.';
const PAUSE = {
  daily_limit: ['Paused: daily sending limit reached', `${BY_ITSELF} It goes on when allowance is available again, usually within a day.`],
  account_guard: ['Paused: sending is paused for all customers', `${BY_ITSELF} It goes on when sending is open again.`],
  hold: [
    'Paused: sending is on hold for this workspace',
    'The remaining recipients are kept. The campaign goes on when the hold is lifted; contact support to review it.',
  ],
  reputation: [
    'Paused: too many bounces or spam reports',
    'The remaining recipients are kept. The campaign goes on when the rate is back under the limit.',
  ],
  bounce_rate: [
    'Paused: too many addresses of the first e-mails bounced',
    'This campaign does not go on by itself. Check the addresses of your contacts, then send a new campaign to the good ones.',
  ],
};
/** Why a campaign waits and what happens next, or null when it is not waiting. */
export function pauseNotice(c) {
  if (c?.status === 'paused') {
    const [title, next] = PAUSE[c.pause_reason] || ['Paused', 'The remaining recipients are kept.'];
    return { title, message: c.last_error || '', next };
  }
  if (c?.status === 'sending' && c.warmup_state === 'waiting')
    return {
      title: 'First e-mails sent, the rest follows shortly',
      message:
        'One of your first campaigns goes out in two steps: a small first group, a short wait to see that the e-mails arrive, then everyone else.',
      next: 'The rest goes out by itself when few of the first e-mails bounce.',
    };
  return null;
}
/** What the results say when no delivery report came in at all: the zeros are not numbers then. */
export function trackingNotice(stats) {
  if (!stats?.tracking?.missing) return null;
  return stats.tracking.silent
    ? 'The e-mails left, but the sending service is not reporting deliveries, opens and clicks right now. The sent count is exact; nothing is sent twice.'
    : 'The e-mails left; delivery, open and click reports usually arrive within minutes. The sent count is exact.';
}

export const RECIPIENT_STATUS = {
  queued: ['Waiting', 'muted'],
  sending: ['Sending', 'info'],
  sent: ['Sent', 'ok'],
  failed: ['Not sent', 'bad'],
  suppressed: ['Left out', 'warn'],
  skipped: ['Skipped', 'muted'],
  unknown: ['Not confirmed', 'warn'],
};

/** Where the thing that stops a campaign is put right. */
export const BLOCKER_PAGE = {
  SENDER_ADDRESS_REQUIRED: ['email-sender', 'Open Sending'],
  SENDER_REQUIRED: ['email-sender', 'Open Sending'],
  NO_RECIPIENTS: ['email-contacts', 'Open Contacts'],
  ADDRESSES_HELD_BACK: ['email-contacts', 'Open Contacts'],
  PLAN_REQUIRED: ['plan', 'See the plans'],
};

export const START_BODY =
  '# Hello {{first_name|there}}\n\nWrite your message here. A link alone on its line becomes a button:\n\n[Visit our site]({{site_url}})';
export const MERGE_FIELDS = ['first_name', 'last_name', 'name', 'email', 'company'];

/** The question before a draft is deleted. */
export function deleteDraft(name) {
  return {
    title: 'Delete this draft?',
    body: `"${name}" is deleted. It was never sent, so nobody received it. This cannot be undone.`,
    yes: 'Delete draft',
    danger: true,
  };
}

/** A time as a date-and-time field holds it (the person's own clock). */
export function localInput(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** What a test answered, in one sentence. */
export const testSentence = (out, to) =>
  out.delivered === false
    ? `Nothing was sent: this environment does not mail real inboxes (${out.to || to}).`
    : `Test sent to ${out.to || to}. It can take a minute to arrive.`;
