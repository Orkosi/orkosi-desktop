/**
 * r2-msg-wa.js — the pure rules of the WhatsApp screens, ported from the website's whatsapp/templates/template-helpers.js
 * and whatsapp/overview/overview-helpers.js: a template's content as the message a phone shows (the samples in place
 * of the values), Meta's quality rating and daily limit of a sender in words, the review of a display name, where an
 * account's events go, and the second line under a sender's state. No React, no requests: test/r2-msg-wa.test.js
 * loads it as it is.
 */

const str = (v) => (v === null || v === undefined ? '' : String(v));
/** `{{1}}` → its sample; a value without a sample stays as written. */
export const fill = (text, samples = []) => str(text).replace(/\{\{\s*(\d+)\s*\}\}/g, (all, n) => str(samples[n - 1]) || all);

export const BUTTON_LABELS = {
  quick_reply: 'Quick reply',
  url: 'Visit a website',
  phone_number: 'Call a number',
  copy_code: 'Copy a code',
};
export const BUTTON_ICONS = { quick_reply: 'reply', url: 'external-link', phone_number: 'phone', copy_code: 'copy' };

/**
 * A template's stored content (`{ header, body, footer, buttons, auth }`) as the message the phone shows:
 * `{ header: { format, text?, name? }|null, body, footer, buttons: [{ type, text }] }`.
 */
export function previewOf(content, category) {
  const c = content || {};
  if (category === 'authentication') {
    const a = c.auth || {};
    const minutes = str(a.code_expiration_minutes).trim();
    return {
      header: null,
      body: `123456 is your verification code.${a.add_security_recommendation !== false ? ' For your security, do not share this code.' : ''}`,
      footer: /^\d+$/.test(minutes) ? `This code expires in ${minutes} ${minutes === '1' ? 'minute' : 'minutes'}.` : '',
      buttons: [{ type: 'copy_code', text: str(a.button_text).trim() || (a.otp_type === 'one_tap' ? 'Autofill' : 'Copy code') }],
    };
  }
  const h = c.header || {};
  const header =
    !h.format || h.format === 'none'
      ? null
      : h.format === 'text'
        ? { format: 'text', text: fill(h.text, [h.sample]) }
        : { format: h.format, name: h.media_name || null };
  return {
    header,
    body: fill(c.body?.text, c.body?.samples || []),
    footer: str(c.footer?.text).trim(),
    buttons: (c.buttons || []).map((b) => ({
      type: b.type,
      text: b.type === 'copy_code' ? 'Copy offer code' : str(b.text).trim() || BUTTON_LABELS[b.type] || 'Button',
    })),
  };
}

// ── senders ──────────────────────────────────────────────────────────────────────────────────────────────────────

const QUALITY = {
  GREEN: { tone: 'ok', label: 'High', note: 'People rarely block or report this number.' },
  YELLOW: {
    tone: 'warn',
    label: 'Medium',
    note: 'Some people block or report this number. Fewer marketing messages keep it from dropping.',
  },
  RED: { tone: 'bad', label: 'Low', note: 'Many people block or report this number. Meta may lower how many people it can write to.' },
};
/** Meta's quality rating in words, or null when Meta has not rated the number yet. */
export const qualityOf = (rating) => QUALITY[str(rating).toUpperCase()] || null;

const TIERS = { TIER_50: 50, TIER_250: 250, TIER_1K: 1000, TIER_2K: 2000, TIER_10K: 10000, TIER_100K: 100000 };
/** Meta's messaging limit as a sentence: how many different people the number may write to first in 24 hours. */
export function limitOf(tier) {
  const key = str(tier).toUpperCase();
  if (!key) return null;
  if (key === 'TIER_UNLIMITED') return 'No daily limit';
  const n = TIERS[key];
  return n ? `${n.toLocaleString()} people a day` : key.replace(/^TIER_/, '').toLowerCase();
}

/** The second line under the state of a sender: why, or what limits the number. */
export function stateDetail(sender) {
  if (!sender || sender.sandbox) return sender?.state === 'unavailable' ? sender.state_reason || null : null;
  if (sender.state === 'restricted') {
    const quality = qualityOf(sender.quality_rating);
    const limit = limitOf(sender.messaging_limit_tier);
    return [quality && `Quality ${quality.label.toLowerCase()}`, limit].filter(Boolean).join(', ') || null;
  }
  if (sender.state === 'live') return null;
  return sender.state_reason || null;
}

const NAME_STATES = {
  APPROVED: { tone: 'ok', label: 'Approved' },
  AVAILABLE_WITHOUT_REVIEW: { tone: 'ok', label: 'Shown without review' },
  PENDING_REVIEW: { tone: 'info', label: 'In review at Meta' },
  DECLINED: { tone: 'bad', label: 'Not approved' },
  EXPIRED: { tone: 'warn', label: 'Expired' },
  NON_EXISTS: { tone: 'muted', label: 'No name yet' },
  NONE: { tone: 'muted', label: 'No name yet' },
};
/** The review of the display name in words, or null when Meta did not say. */
export const nameStateOf = (status) => NAME_STATES[str(status).toUpperCase()] || null;

const EVENTS = {
  here: { tone: 'ok', label: 'Arriving here', note: 'Template reviews and limit changes of this account reach this page.' },
  elsewhere: {
    tone: 'warn',
    label: 'Sent to another address',
    note: 'The account sends its events to an address somebody else set. Use "Read from Meta" on Templates to read their state.',
  },
  unknown: { tone: 'muted', label: 'Could not be read', note: 'Meta did not say where the events of this account go.' },
};
/** Where the events of the account go. */
export const accountEventsOf = (value) => EVENTS[str(value)] || null;

/** The footer under the templates list: how many, and when they were last read from Meta (`when` writes a date). */
export function templatesFooter(total, syncedAt, when = (d) => String(d)) {
  const n = Number(total) || 0;
  return `${n} ${n === 1 ? 'template' : 'templates'}${syncedAt ? `. Last read from Meta on ${when(syncedAt)}` : '. Not read from Meta yet'}.`;
}

export const SENDER_TYPES = [
  { id: '', label: 'All types' },
  { id: 'sandbox', label: 'Test number' },
  { id: 'business', label: 'Business number' },
];
export const SENDER_STATES = [
  { id: '', label: 'Any status' },
  { id: 'live', label: 'Live' },
  { id: 'connecting', label: 'Connecting' },
  { id: 'name_review', label: 'Name in review' },
  { id: 'restricted', label: 'Restricted' },
  { id: 'disconnected', label: 'Disconnected' },
];

/** Does a sender match the search and the two filters of the list (the same narrowing GET /senders takes)? */
export function senderMatches(sender, { q = '', type = '', state = '' } = {}) {
  if (type && (type === 'sandbox') !== Boolean(sender.sandbox)) return false;
  if (state && sender.state !== state) return false;
  const words = str(q).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = [sender.name, sender.number, sender.subline, sender.account_id].filter(Boolean).join(' ').toLowerCase();
  return words.every((w) => text.includes(w));
}
