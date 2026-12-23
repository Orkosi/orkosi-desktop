/**
 * _prospect-forms.js: the forms of Prospects with no drawing in them: the empty form, the form of an existing row, what
 * it still needs, and the request it becomes (the website's pages/Marketing/prospects/prospect-forms.js).
 */
import { MANUAL_STATUSES } from './_prospect-words.js';

// ── A prospect ───────────────────────────────────────────────────────────────
const PROSPECT_KEYS = ['full_name', 'job_title', 'company_name', 'company_domain', 'email'];

/** The form of a prospect: empty for a new one, filled from the row for an existing one. */
export function prospectForm(prospect = null) {
  const form = { note: '', status: prospect?.status || 'new' };
  for (const key of PROSPECT_KEYS) form[key] = prospect?.[key] || '';
  return form;
}

export function prospectProblems(form) {
  const has = (key) => Boolean(String(form[key] || '').trim());
  const problems = [];
  if (!has('company_name') && !has('company_domain') && !has('email'))
    problems.push('Write at least the company, its website or the e-mail address.');
  if (has('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) problems.push('That e-mail address is not complete.');
  return problems;
}

/**
 * The request body. A new prospect sends what was typed; an edit sends only what changed (`was`: the row as it
 * was opened), with an emptied field sent as null, and the status only when it is one a person may set.
 */
export function prospectBody(form, { editing = false, productSlug = null, was = null } = {}) {
  const text = (key) => String(form[key] || '').trim();
  const body = {};
  if (!editing) {
    for (const key of PROSPECT_KEYS) if (text(key)) body[key] = text(key);
    if (text('note')) body.note = text('note');
    if (productSlug) body.product_slug = productSlug;
    return body;
  }
  for (const key of PROSPECT_KEYS) if (text(key) !== String(was?.[key] || '')) body[key] = text(key) || null;
  if (form.status !== was?.status && MANUAL_STATUSES.includes(form.status)) body.status = form.status;
  return body;
}

// ── Profiles ─────────────────────────────────────────────────────────────────
/** The list fields of a profile, in the order the form asks for them. `search`: a search can start from it. */
export const PROFILE_FIELDS = Object.freeze([
  { key: 'industries', label: 'Kinds of company', placeholder: 'logistics software, dental clinics', search: true },
  { key: 'job_titles', label: 'Who to write to', placeholder: 'Head of Sales, Founder', search: false },
  { key: 'regions', label: 'Where', placeholder: 'Portugal, DACH, United States', search: false },
  { key: 'keywords', label: 'Words they would use', placeholder: 'cold outreach, lead generation', search: true },
  { key: 'competitors', label: 'Competitors', placeholder: 'competitor.com', search: true },
  { key: 'lookalikes', label: 'Customers you already have', placeholder: 'goodcustomer.com', search: true },
  { key: 'exclude_domains', label: 'Never contact these websites', placeholder: 'ourclient.com', search: false },
]);

export function emptyProfileForm() {
  const form = { name: '', summary: '', company_sizes: [] };
  for (const f of PROFILE_FIELDS) form[f.key] = [];
  return form;
}

export function formFromProfile(profile) {
  const form = emptyProfileForm();
  form.name = profile?.name || '';
  form.summary = profile?.summary || '';
  const b2b = profile?.b2b || {};
  form.company_sizes = Array.isArray(b2b.company_sizes) ? [...b2b.company_sizes] : [];
  for (const f of PROFILE_FIELDS) form[f.key] = Array.isArray(b2b[f.key]) ? [...b2b[f.key]] : [];
  return form;
}

/** Can a search start from this form? It needs one field a search can use. */
export const profileSearchable = (form) => PROFILE_FIELDS.some((f) => f.search && (form?.[f.key] || []).length > 0);

export function profileProblems(form, { editing = false } = {}) {
  const problems = [];
  if (!editing && !String(form.name || '').trim()) problems.push('Give the profile a name.');
  if (!profileSearchable(form))
    problems.push('Add at least one kind of company, keyword, competitor or customer: a search starts from those.');
  return problems;
}

/** The request body: the business fields, plus name and product for a new profile. */
export function profileBody(form, { editing = false, productSlug = null } = {}) {
  const body = { company_sizes: form.company_sizes || [] };
  for (const f of PROFILE_FIELDS) body[f.key] = form[f.key] || [];
  if (editing) return body;
  body.name = String(form.name || '').trim();
  if (String(form.summary || '').trim()) body.summary = form.summary.trim();
  if (productSlug) body.product_slug = productSlug;
  return body;
}

// ── Sequences ────────────────────────────────────────────────────────────────
export const MAX_STEPS = 5;

/** Minutes east of UTC of the browser's clock (JavaScript counts them the other way round). */
export const localUtcOffset = (date = new Date()) => -date.getTimezoneOffset();

/** "UTC+1", "UTC-5:30", "UTC" for minutes east of UTC. */
export function utcLabel(minutes) {
  const m = Math.trunc(Number(minutes) || 0);
  if (!m) return 'UTC';
  const abs = Math.abs(m);
  const rest = abs % 60;
  return `UTC${m > 0 ? '+' : '-'}${Math.floor(abs / 60)}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

export function emptySequenceForm({ utcOffset = 0, mailboxId = null } = {}) {
  return {
    name: '',
    pitch: '',
    steps: [
      { delay_days: 0, angle: '' },
      { delay_days: 3, angle: '' },
    ],
    sender_name: '',
    signature: '',
    postal_address: '',
    approval: 'manual',
    daily_limit: 20,
    channel_id: mailboxId,
    send_window: { start_hour: 9, end_hour: 17, weekdays: [1, 2, 3, 4, 5], utc_offset_minutes: utcOffset },
  };
}

export function formFromSequence(seq) {
  const w = seq?.send_window || {};
  return {
    name: seq?.name || '',
    pitch: seq?.pitch || '',
    steps: (seq?.steps || []).map((s) => ({ delay_days: Number(s.delay_days) || 0, angle: s.angle || '' })),
    sender_name: seq?.sender_name || '',
    signature: seq?.signature || '',
    postal_address: seq?.postal_address || '',
    approval: seq?.approval === 'auto' ? 'auto' : 'manual',
    daily_limit: Number(seq?.daily_limit) || 20,
    channel_id: seq?.channel_id ?? null,
    send_window: {
      start_hour: Number(w.start_hour ?? 9),
      end_hour: Number(w.end_hour ?? 17),
      weekdays: Array.isArray(w.weekdays) ? [...w.weekdays] : [1, 2, 3, 4, 5],
      utc_offset_minutes: Number(w.utc_offset_minutes ?? 0),
    },
  };
}

export function sequenceProblems(form) {
  const problems = [];
  if (!String(form.name || '').trim()) problems.push('Give the sequence a name.');
  if (!form.steps?.length) problems.push('A sequence needs at least one e-mail.');
  const w = form.send_window || {};
  if (Number(w.end_hour) <= Number(w.start_hour)) problems.push('The sending hours must end after they start.');
  if (!(w.weekdays || []).length) problems.push('Choose at least one day of the week to send on.');
  const limit = Number(form.daily_limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) problems.push('E-mails per day must be between 1 and 200.');
  return problems;
}

export function sequenceBody(form, { productSlug = null, creating = false } = {}) {
  const text = (v) => (String(v || '').trim() ? String(v).trim() : null);
  const body = {
    name: String(form.name || '').trim(),
    pitch: String(form.pitch || '').trim(),
    steps: form.steps.map((s, i) => ({
      delay_days: i === 0 ? 0 : Math.max(1, Math.min(30, Math.floor(Number(s.delay_days)) || 3)),
      angle: String(s.angle || '').trim(),
    })),
    sender_name: text(form.sender_name),
    signature: text(form.signature),
    postal_address: text(form.postal_address),
    approval: form.approval,
    daily_limit: Number(form.daily_limit),
    channel_id: form.channel_id ? Number(form.channel_id) : null,
    send_window: {
      start_hour: Number(form.send_window.start_hour),
      end_hour: Number(form.send_window.end_hour),
      weekdays: [...form.send_window.weekdays].sort((a, b) => a - b),
      utc_offset_minutes: Number(form.send_window.utc_offset_minutes),
    },
  };
  if (creating && productSlug) body.product_slug = productSlug;
  return body;
}

// ── E-mails ──────────────────────────────────────────────────────────────────
/**
 * A placeholder the writer left ("[first name]", "{{company}}", "<name>"): such a text is refused by the server
 * (services/marketing/outbound/outbound-drafts.js PLACEHOLDER, the same expression).
 */
export const hasPlaceholder = (text) =>
  /\[[^\]\n]{1,40}\]|\{\{[^}\n]{1,40}\}\}|<(first|last|company|name)[^>]{0,20}>/i.test(String(text || ''));

export function messageProblems(form, { first = false } = {}) {
  const problems = [];
  if (first && !String(form.subject || '').trim()) problems.push('The first e-mail needs a subject.');
  if (!String(form.body || '').trim()) problems.push('An e-mail cannot be empty.');
  else if (hasPlaceholder(form.body) || hasPlaceholder(form.subject))
    problems.push('There is a placeholder left in the text. Replace it before sending.');
  return problems;
}

// ── Mailboxes ────────────────────────────────────────────────────────────────
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

export function emptyMailboxForm(preset = null) {
  return {
    preset: preset?.id || 'custom',
    email: '',
    password: '',
    sender_name: '',
    smtp_host: preset?.smtp_host || '',
    smtp_port: String(preset?.smtp_port || 465),
    imap_host: preset?.imap_host || '',
    imap_port: String(preset?.imap_port || 993),
  };
}

/** The form after another provider is chosen: its servers, the typed address and password kept. */
export function withPreset(form, preset) {
  return {
    ...form,
    preset: preset?.id || 'custom',
    smtp_host: preset?.smtp_host || '',
    smtp_port: String(preset?.smtp_port || 465),
    imap_host: preset?.imap_host || '',
    imap_port: String(preset?.imap_port || 993),
  };
}

/** Problems by field key, so each shows under its own field. */
export function mailboxProblems(form) {
  const p = {};
  if (!EMAIL.test(String(form.email || '').trim())) p.email = 'Write the full e-mail address.';
  if (!String(form.password || '')) p.password = 'Paste the app password of this mailbox.';
  if (!HOST.test(String(form.smtp_host || '').trim())) p.smtp_host = 'Write the outgoing server, like smtp.example.com.';
  if (!HOST.test(String(form.imap_host || '').trim())) p.imap_host = 'Write the incoming server, like imap.example.com.';
  return p;
}

export function mailboxBody(form, { productSlug = null } = {}) {
  const body = {
    email: String(form.email).trim(),
    password: form.password,
    smtp_host: String(form.smtp_host).trim().toLowerCase(),
    smtp_port: Number(form.smtp_port) || 465,
    imap_host: String(form.imap_host).trim().toLowerCase(),
    imap_port: Number(form.imap_port) || 993,
  };
  if (String(form.sender_name || '').trim()) body.sender_name = form.sender_name.trim();
  if (productSlug) body.product_slug = productSlug;
  return body;
}

/** Which field a refused connection belongs under, from the server's code. */
export function mailboxProblemField(code) {
  return (
    {
      BAD_EMAIL: 'email',
      BAD_PASSWORD: 'password',
      BAD_SMTP: 'password',
      BAD_SMTP_HOST: 'smtp_host',
      BAD_SMTP_PORT: 'smtp_host',
      BAD_IMAP: 'imap_host',
      BAD_IMAP_HOST: 'imap_host',
      BAD_IMAP_PORT: 'imap_host',
    }[code] || null
  );
}

// ── Do not contact ───────────────────────────────────────────────────────────
/** An address or a domain worth sending to the server? */
export function suppressionProblem(value) {
  const v = String(value || '')
    .trim()
    .replace(/^@/, '');
  if (!v) return 'Write an e-mail address or a website.';
  if (!EMAIL.test(v) && !HOST.test(v)) return 'That is neither an e-mail address nor a website like example.com.';
  return null;
}
