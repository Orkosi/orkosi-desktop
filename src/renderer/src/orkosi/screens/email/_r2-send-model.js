/**
 * _r2-send-model.js: the pure part of the sending side of E-mail (Sender, Transactional, the kit, Prospects): the
 * words of a managed DNS record, which DNS groups are shown, the count tiles of the send log, and what is said of a
 * figure the server did not measure. Nothing here is a number nobody counted: a figure is a field the server
 * answered or a ratio of two.
 */

/** What each managed record is for (services/domains/email-records.js `purpose`). */
export const DNS_PURPOSE = {
  dkim: 'Signature',
  spf: 'Sender permission',
  mail_from_mx: 'Bounce address',
  mail_from_spf: 'Bounce address permission',
  dmarc: 'Policy',
};

/** The state of a managed record as the server writes it, in words and a tone. */
export const DNS_STATE = {
  published: ['Published', 'ok'],
  existing: ['Yours, kept', 'muted'],
  pending: ['Publishing', 'warn'],
  waiting: ['Waiting', 'warn'],
  conflict: ['Needs you', 'bad'],
  skipped: ['Skipped', 'muted'],
};

/** One row of `identity.managed_dns` as it is said: purpose, type, state words and tone, the reason. */
export function managedRecord(r) {
  const [state, tone] = DNS_STATE[r?.state] || [r?.state ? String(r.state) : 'Not checked', 'muted'];
  return {
    purpose: DNS_PURPOSE[r?.purpose] || r?.purpose || 'Record',
    type: r?.type || '',
    name: r?.name || '',
    value: r?.value || '',
    state,
    tone,
    reason: r?.reason || null,
  };
}

/** Does one of our records need the person (two SPF records, a name taken by another record)? */
export const hasConflict = (identity) => (identity?.managed_dns || []).some((r) => r.state === 'conflict');

/** The title and the sentence over the managed records of a domain bought here. */
export function managedWords(identity) {
  const domain = String(identity?.from_email || '').split('@')[1] || 'your domain';
  const complete = Boolean(identity?.dns_complete);
  if (!complete)
    return {
      title: 'Some records are not in place yet',
      tone: 'bad',
      sentence: 'We left your own records as they are. The notes below say what to change. Then choose Use this domain for e-mail again.',
    };
  if (hasConflict(identity))
    return {
      title: 'We published the records for you',
      tone: 'warn',
      sentence: `${domain} was bought here, so there is nothing to copy. One record below still needs you. Your e-mail is signed without it.`,
    };
  return {
    title: 'We published the records for you',
    tone: identity?.status === 'verified' ? 'ok' : 'warn',
    sentence: `${domain} was bought here, so its DNS records for e-mail are already in place. There is nothing to copy.`,
  };
}

/**
 * The DNS groups a sender shows: none once the request expired (the records of an expired request are stale), else
 * the server's groups, or the flat list of records of an older answer as one Signature group.
 */
export function groupsOf(identity) {
  if (!identity || identity.verify_state === 'expired') return [];
  if (identity.dns_groups?.length) return identity.dns_groups;
  if (identity.dns_records?.length) return [{ key: 'signature', title: 'Signature', level: 'required', records: identity.dns_records }];
  return [];
}

/** The badge of a group: found of total, or nothing when the group has no record to publish (its note says why). */
export function groupBadge(group) {
  const records = group?.records || [];
  if (!records.length) return null;
  const found = records.filter((r) => r.found === true).length;
  return { words: `${found} of ${records.length} found`, tone: found === records.length ? 'ok' : 'warn' };
}

/** The sender's state, as a word and a tone: a free-mail address or a domain another workspace holds is sent on your behalf. */
export function senderState(identity) {
  if (!identity) return ['Not set', 'muted'];
  if (identity.free_mail || identity.last_error_code === 'SENDER_DOMAIN_TAKEN') return ['On your behalf', 'warn'];
  const STATES = {
    requested: ['Requested', 'warn'],
    records_shown: ['Waiting for DNS', 'warn'],
    verifying: ['Checking', 'warn'],
    verified: ['Verified', 'ok'],
    expired: ['Expired', 'bad'],
    pending: ['Not verified yet', 'warn'],
    failed: ['Not verified', 'bad'],
  };
  return STATES[identity.verify_state || identity.status] || ['Not set', 'muted'];
}

/** What a check answered, from the sender it returned. */
export function checkWords(identity) {
  if (!identity) return 'Checked.';
  if (identity.status === 'verified') return 'The domain is verified.';
  if (identity.last_error_code === 'SENDER_DOMAIN_TAKEN') return 'Another workspace still holds this domain.';
  if (identity.verify_state === 'expired') return 'The request expired. Choose Request again to ask for the domain anew.';
  if (identity.free_mail) return 'An address of a free mail service cannot be verified.';
  return 'The DNS records were not found yet. We look again on a schedule.';
}

// ── transactional ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The states of a send of the product (routes/customer-apps/email.js). */
export const SEND_STATES = ['queued', 'sent', 'delivered', 'bounced', 'failed'];

/** The four count tiles of the send log, counted from `sends[].status`; null until there is a send to count. */
export function sendTiles(sends) {
  const rows = Array.isArray(sends) ? sends : [];
  if (!rows.length) return null;
  const of = (status) => rows.filter((s) => s.status === status).length;
  return [
    { label: 'Sent', value: rows.length, hint: 'in the log' },
    { label: 'Delivered', value: of('delivered'), tone: of('delivered') ? 'ok' : undefined },
    { label: 'Bounced', value: of('bounced'), tone: of('bounced') ? 'bad' : undefined },
    { label: 'Failed', value: of('failed'), tone: of('failed') ? 'bad' : undefined },
  ];
}

/**
 * "Sent in the last 24 hours" and the daily limit, as the server answered them: with the workspace's own provider
 * both are null (its provider counts them), and that is said, never a 0.
 */
export function allowanceWords(config, num = (n) => String(n)) {
  const own = config?.sending_mode === 'own_provider';
  const limit = config?.daily_send_limit;
  const sent = config?.sends_today;
  return {
    limit:
      limit !== null && limit !== undefined
        ? `${num(limit)} recipients in 24 hours, for the whole workspace`
        : own
          ? 'Set by your provider'
          : 'Not available right now',
    sent: sent !== null && sent !== undefined ? num(sent) : own ? 'Counted by your provider' : 'Not counted yet',
    meter: limit > 0 && sent !== null && sent !== undefined ? { value: Number(sent), of: Number(limit) } : null,
  };
}

/** "3 e-mails", "1 e-mail". */
export const mailCount = (n) => `${Number(n || 0).toLocaleString()} ${Number(n) === 1 ? 'e-mail' : 'e-mails'}`;

// ── prospects ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A sequence's reply rate: replies over enrolments (both count people; `sent` counts e-mails and is not used). */
export function replyRate(counts) {
  const enrolled = Number(counts?.enrolled);
  const replied = Number(counts?.replied);
  if (!Number.isFinite(enrolled) || enrolled <= 0 || !Number.isFinite(replied)) return null;
  return Math.round((replied / enrolled) * 100);
}

/** A mailbox's share of its daily limit; null when the server did not answer one of the two. */
export function mailboxShare(box, limits) {
  const sent = Number(box?.sent_today);
  const of = Number(limits?.max_daily_per_mailbox);
  if (!Number.isFinite(sent) || !Number.isFinite(of) || of <= 0) return null;
  return { value: sent, of };
}

// ── the workspace's own provider ──────────────────────────────────────────────────────────────────────────────────

/**
 * The one word of where the workspace's e-mail stands (pages/Settings/EmailTab.jsx StatusPill): Orkosi sends for
 * it, the provider is paused, the last send failed, it is active, or it is saved and waits for a test.
 */
export function providerState(config) {
  if (!config) return { words: 'Orkosi sends for you', tone: 'muted', status: 'orkosi' };
  if (!config.enabled) return { words: 'Paused, Orkosi sends for you', tone: 'muted', status: 'paused' };
  if (config.last_test_ok === false) return { words: 'Last send failed', tone: 'bad', status: 'failed' };
  if (config.verified_at || config.last_test_ok) return { words: 'Active', tone: 'ok', status: 'active' };
  return { words: 'Saved, send a test to verify', tone: 'warn', status: 'saved' };
}
