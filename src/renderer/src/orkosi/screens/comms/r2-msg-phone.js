/**
 * r2-msg-phone.js — the words and the pure rules of the Phone numbers screen, ported from the website's
 * telephony/overview/overview-helpers.js: how a number's state and the one thing that blocks it are said, where one
 * channel of a number stands, what a number can do at all, what the search looks in, the summary line under the
 * list, the figures of the tiles and the charts (sums of what GET /overview answered, never a 0 nobody counted), and
 * the words of a call's timeline, its cost lines and its charge. No React, no requests: test/r2-msg-phone.test.js
 * loads it as it is.
 */

export const KINDS = { local: 'Local', mobile: 'Mobile', toll_free: 'Free to call', national: 'National' };
export const kindLabel = (type) => KINDS[type] || 'Number';

/** The channels a number can be live on, in the order they are shown, with the word for each. */
export const CHANNEL_LABELS = { sms: 'Texts', calls: 'Calls', whatsapp: 'WhatsApp', imessage: 'iMessage', rcs: 'Messages with buttons' };
/** The channels a number is live on right now: the only ones that get a chip. */
export const liveChannels = (number) => (number?.channels || []).filter((c) => c.live && CHANNEL_LABELS[c.kind]);

const STATES = {
  active: { tone: 'ok', label: 'Active' },
  setting_up: { tone: 'info', label: 'Being set up' },
  waiting_documents: { tone: 'warn', label: 'Waiting for documents' },
  waiting_registration: { tone: 'warn', label: 'Waiting for texting registration' },
  payment_due: { tone: 'warn', label: 'Payment due' },
  suspended: { tone: 'bad', label: 'Suspended' },
  released: { tone: 'muted', label: 'Given back' },
};
/** The one state of a number. */
export function numberState(number) {
  const key = number?.state?.key;
  return { key: STATES[key] ? key : 'setting_up', ...(STATES[key] || STATES.setting_up) };
}

/** Calls and texts can run on the number today (it is not being set up and was not given back). */
export const isLive = (number) => number?.status === 'active' || number?.status === 'past_due';
/** A call can be placed from it. */
export const canCall = (number) => isLive(number) && number.capabilities?.voice !== false;

const BLOCKERS = {
  registration_required: 'Cannot text yet. It needs a texting registration first. Calls already work.',
  registration_in_review: 'Cannot text yet. The carrier is reviewing the registration. Calls already work.',
  registration_rejected: 'Cannot text yet. The texting registration was rejected.',
  documents_missing: 'The documents this country asks for were not sent yet.',
  documents_in_review: 'The carrier is checking your documents. The number switches on by itself.',
  documents_rejected: 'Your documents were not accepted.',
  carrier_review: 'The carrier is still confirming this number. It switches on by itself when it is ready.',
};
const FIX_LABELS = {
  registration: 'Texting registration',
  documents: 'See your documents',
  connection: 'Check your phone account',
  support: 'Contact support',
  credits: 'Add credits',
};

/**
 * The one thing that blocks a number, in a sentence, with where it is fixed.
 * @returns {{ code: string, text: string, detail: string|null, fix: string|null, fixLabel: string|null }|null}
 *   `fix`: 'registration' | 'documents' | 'credits' | 'connection' | 'support' | null (nothing to do but wait)
 */
export function blockerOf(number, { graceDays, sinceWords } = {}) {
  const blocker = number?.state?.blocker;
  if (!blocker) return null;
  let text = BLOCKERS[blocker.code] || 'This number needs attention.';
  let detail = blocker.detail || null;
  if (blocker.code === 'payment_due') {
    const since = number.past_due_since && sinceWords ? ` of ${sinceWords}` : '';
    text = `The monthly price could not be paid. Add credits within ${graceDays || 'a few'} days${since} or the number is given back.`;
  } else if (blocker.code === 'account_suspended') {
    text =
      blocker.fix === 'connection'
        ? 'Your own phone account does not answer. Calls and texts are stopped until it is connected again.'
        : 'This number is switched off at the carrier. Calls and texts are stopped.';
  } else if (blocker.code === 'carrier_review' && detail) {
    // the carrier's own note on an order it is still reviewing says more than the standard sentence
    text = detail;
    detail = null;
  }
  return { code: blocker.code, text, detail, fix: blocker.fix || null, fixLabel: FIX_LABELS[blocker.fix] || null };
}

const CHANNEL_STATES = {
  registration_required: { tone: 'warn', label: 'Needs a texting registration', fix: 'registration' },
  registration_in_review: { tone: 'info', label: 'Registration in review at the carrier', fix: 'registration' },
  registration_rejected: { tone: 'bad', label: 'Registration rejected', fix: 'registration' },
  channel_missing: { tone: 'warn', label: 'Not connected to your inbox yet', fix: 'support' },
  channel_pending: { tone: 'info', label: 'Being connected', fix: null },
  channel_error: { tone: 'bad', label: 'Connection problem', fix: 'channel' },
  number_setting_up: { tone: 'info', label: 'Waiting for the number to be ready', fix: null },
  number_released: { tone: 'muted', label: 'The number was given back', fix: null },
  account_suspended: { tone: 'bad', label: 'The phone account is switched off', fix: null },
  not_connected: { tone: 'muted', label: 'Not connected', fix: 'channel' },
  no_sms: { tone: 'muted', label: 'This number cannot text', fix: null },
  no_voice: { tone: 'muted', label: 'This number cannot call', fix: null },
};
/**
 * Where one channel of a number stands, and what is missing.
 * @returns {{ kind: string, name: string, tone: string, label: string, detail: string|null, fix: string|null }}
 *   `fix`: 'registration' (the texting registration), 'channel' (where that channel is connected), 'support' or null
 */
export function channelState(channel, soonReason = null) {
  const name = CHANNEL_LABELS[channel.kind] || channel.kind;
  if (channel.live) return { kind: channel.kind, name, tone: 'ok', label: 'Live', detail: null, fix: null };
  if (soonReason !== null && channel.missing === 'not_connected')
    return { kind: channel.kind, name, tone: 'muted', label: 'Soon', detail: soonReason || `${name} is not open yet.`, fix: null };
  const known = CHANNEL_STATES[channel.missing] || { tone: 'muted', label: 'Not available', fix: null };
  return { kind: channel.kind, name, ...known, detail: channel.detail || null };
}

/** Where a messaging channel is connected: the page of the app. */
export function channelHome(kind) {
  if (kind === 'whatsapp') return { page: 'marketing-whatsapp' };
  if (kind === 'imessage') return { page: 'marketing-imessage' };
  if (kind === 'rcs') return { page: 'marketing-phone', tab: 'rcs' };
  return null;
}

/** What a number can do at all, whatever its registration says. */
export function abilitiesOf(number) {
  const caps = number?.capabilities || {};
  return [
    { key: 'voice', label: 'Calls', can: caps.voice !== false },
    { key: 'sms', label: 'Texts', can: caps.sms !== false && number?.sms_status !== 'not_capable' },
    { key: 'mms', label: 'Picture messages', can: caps.mms === true },
  ];
}

const digitsOf = (value) => String(value ?? '').replace(/\D/g, '');

/**
 * Does a number match what was typed in the search? Every word must be found in the number itself, its country,
 * its kind, its state or a channel it is live on. `countryName` turns a code into its name.
 */
export function matchesSearch(number, query, countryName = (c) => c) {
  const words = String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return true;
  const text = [
    number.phone_number,
    number.friendly_name,
    number.product_name,
    number.country,
    countryName(number.country),
    kindLabel(number.number_type),
    numberState(number).label,
    number.test ? 'test number' : '',
    ...liveChannels(number).map((c) => CHANNEL_LABELS[c.kind]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  const phone = digitsOf(number.phone_number);
  return words.every((word) => {
    const digits = digitsOf(word);
    // "+1 (415)" is typed in pieces: a word that is only digits and signs looks in the number's digits
    if (digits && /^[\d+()\-.]+$/.test(word)) return phone.includes(digits);
    return text.includes(word);
  });
}

/**
 * The line under the list: how many numbers, how many active, what they cost a month from the balance.
 * `money` writes an amount of credits.
 */
export function summaryLine(summary, money = (n) => String(n)) {
  if (!summary) return '';
  const count = Number(summary.numbers) || 0;
  const own = Number(summary.billed_by_carrier) || 0;
  const parts = [`${count} ${count === 1 ? 'number' : 'numbers'}`, `${Number(summary.active) || 0} active`];
  if (count > own || count === 0) parts.push(`${money(Number(summary.monthly_credits) || 0)} a month from your balance`);
  if (own > 0) parts.push(`${own} billed by your carrier`);
  return parts.join(' · ');
}

/** The line about the numbers the workspace holds for its OTHER products, or '' when there are none. */
export function otherProductsLine(others) {
  const held = (others || []).filter((o) => Number(o.numbers) > 0);
  if (held.length === 0) return '';
  const total = held.reduce((sum, o) => sum + Number(o.numbers), 0);
  const names = held.map((o) => o.product_name || o.product_slug);
  const whose = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const lead =
    total === 1 ? `1 more number in this workspace belongs to ${whose}.` : `${total} more numbers in this workspace belong to ${whose}.`;
  return `${lead} Open that product to see or change ${total === 1 ? 'it' : 'them'}.`;
}

// ── the figures ──────────────────────────────────────────────────────────────────────────────────────────────────

const counted = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

/**
 * What the numbers were used for in the server's period, summed over the rows that carry a count. A row the server
 * answered no `activity` for counts nowhere, and when no row carries a count the figure is `null`: not counted yet,
 * which is not 0.
 * @returns {{ days: number|null, calls: number|null, texts: number|null, lastCallAt: string|null, lastTextAt: string|null }}
 */
export function usageOf(numbers) {
  const rows = (numbers || []).filter((n) => n.state?.key !== 'released');
  const sum = (key) => {
    const have = rows.filter((n) => counted(n.activity?.[key]));
    return have.length ? have.reduce((s, n) => s + Number(n.activity[key]), 0) : null;
  };
  const last = (key) =>
    rows
      .map((n) => n.activity?.[key])
      .filter(Boolean)
      .sort()
      .pop() || null;
  const days = rows.find((n) => counted(n.activity?.days))?.activity.days;
  return {
    days: counted(days) ? Number(days) : null,
    calls: sum('calls'),
    texts: sum('texts'),
    lastCallAt: last('last_call_at'),
    lastTextAt: last('last_text_at'),
  };
}

/**
 * One bar per number for the kit's chart: `[{ x: '+351 210…', y: 4 }]`, a gap (`y: null`) where the server did not
 * count. Nothing when no number carries a count (the chart then says nothing was measured instead of a row of zeros).
 */
export function usageSeries(numbers, key, label) {
  const rows = (numbers || []).filter((n) => n.state?.key !== 'released');
  if (!rows.some((n) => counted(n.activity?.[key]))) return [];
  return [
    {
      label,
      points: rows.map((n) => ({
        x: n.friendly_name || n.phone_number || 'Being chosen',
        y: counted(n.activity?.[key]) ? Number(n.activity[key]) : null,
      })),
    },
  ];
}

/** The tiles above the list: a figure the server did not answer says so instead of 0. `money` writes credits. */
export function tilesOf(summary, usage, money = (n) => String(n)) {
  const s = summary || {};
  const num = (v) => (counted(v) ? Number(v).toLocaleString() : 'Not counted yet');
  const period = usage?.days ? `In ${usage.days} days` : 'In the period';
  return [
    { label: 'Numbers', value: num(s.numbers) },
    { label: 'Active', value: num(s.active) },
    {
      label: 'A month',
      value: counted(s.monthly_credits) ? money(Number(s.monthly_credits)) : 'Not counted yet',
      hint: 'From your balance',
    },
    { label: 'Billed by your carrier', value: num(s.billed_by_carrier) },
    { label: 'Calls', value: num(usage?.calls), hint: period },
    { label: 'Texts', value: num(usage?.texts), hint: period },
  ];
}

// ── calls ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const CALL_STATES = {
  answered: { tone: 'ok', label: 'Answered' },
  missed: { tone: 'warn', label: 'Missed' },
  voicemail: { tone: 'info', label: 'Voicemail' },
  failed: { tone: 'bad', label: 'Did not connect' },
  busy: { tone: 'warn', label: 'Busy' },
  in_progress: { tone: 'info', label: 'In progress' },
};

/** How long a call lasted: 31 s, 2 min 5 s. */
export const callLength = (s) => {
  const n = Number(s || 0);
  if (!n) return '';
  return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}`;
};
const seconds = (value) => (Number(value) > 0 ? `, ${callLength(value)}` : '');
const TRANSCRIPTS = {
  completed: 'The recording was written out',
  pending: 'The recording is being written out',
  failed: 'The recording could not be written out',
};

/** One event of a call's timeline, in words. `money` writes credits. */
export function timelineWords(event, money = (n) => String(n)) {
  const facts = event.facts || {};
  switch (event.key) {
    case 'rang_in':
      return `${facts.from || 'A hidden number'} called ${facts.to || 'your number'}`;
    case 'placed':
      return facts.ring_first === 'contact'
        ? `Call started. ${facts.to} was rung first`
        : `Call started. Your phone ${facts.to} was rung first`;
    case 'assistant_answered':
      return 'The AI assistant answered';
    case 'forwarded':
      return `Forwarded to ${facts.to}${seconds(facts.seconds)}`;
    case 'second_phone':
      return `Then ${facts.to} was rung${seconds(facts.seconds)}`;
    case 'handed_over':
      return 'The assistant handed the call to your team';
    case 'voicemail_started':
      return 'The caller reached voicemail';
    case 'ended':
      return `Ended: ${(CALL_STATES[facts.state] || CALL_STATES.answered).label.toLowerCase()}${seconds(facts.seconds)}`;
    case 'recorded':
      return `Recording saved${seconds(facts.seconds)}`;
    case 'transcript':
      return TRANSCRIPTS[facts.status] || TRANSCRIPTS.pending;
    case 'charged':
      return `${money(Number(facts.credits) || 0)} charged`;
    case 'recording_deleted':
      return 'The recording was deleted';
    default:
      return 'Something happened on the call';
  }
}

const COST_LINES = {
  inbound: () => 'Minutes on your number',
  forwarded: (line) => `Forwarded to ${line.to}`,
  first_phone: (line) => `Ringing ${line.to}`,
  second_phone: (line) => `Ringing ${line.to}`,
  recording: () => 'Recording',
  transcript: () => 'Writing the recording out',
  assistant: () => 'AI assistant',
  assistant_model: () => 'AI assistant: its answers and the summary',
};

/** What a call cost, line by line, as text. `money` writes credits. */
export function costLines(cost, money = (n) => String(n)) {
  return (cost?.lines || []).map((line, index) => {
    const left = Number(line.absorbed_credits) || 0;
    return {
      key: `${line.key}-${index}`,
      label: (COST_LINES[line.key] || (() => 'Other'))(line),
      sum:
        line.minutes === null || line.minutes === undefined
          ? left > 0
            ? `the whole conversation (${money(left)} more is above the price per minute and is not charged)`
            : 'the whole conversation'
          : `${line.minutes} min at ${money(line.credits_per_minute)} a minute`,
      credits: money(line.credits),
    };
  });
}

const CHARGES = {
  pending: 'Not charged yet. The charge shows here shortly after the call.',
  unpaid: 'Not paid: your balance did not cover this call.',
  waived: 'This call was not charged.',
  refunded: 'The charge of this call was refunded.',
};
/** What to say about the charge of a call when it is not simply "charged". */
export function chargeNote(cost, call) {
  if (!cost) return null;
  if (cost.billed_by === 'carrier')
    return 'This number is in your own phone account: your carrier bills the call, nothing is charged here.';
  if (cost.charge_status === null || cost.charge_status === undefined)
    return call?.ended_at ? null : 'The call is charged by the minute when it ends.';
  return CHARGES[cost.charge_status] || null;
}
