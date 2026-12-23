/**
 * _byhand-words.js: the words and forms of what a person does by hand: to-dos, the plans that write them, lists and the
 * file that fills one, and the country table (the website's pages/Marketing/prospects/byhand-helpers.js).
 */
import { fmt } from '../../kit.jsx';

const formatNumber = (n) => fmt.num(n);
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The three things a person does by hand, in the order a plan usually has them. */
export const TODO_KINDS = ['linkedin_invite', 'linkedin_message', 'call'];

const KIND = {
  linkedin_invite: {
    label: 'LinkedIn invitation',
    task: 'Send an invitation to connect',
    noteLabel: 'Note to send with the invitation',
    noteHint: 'LinkedIn cuts a note at 300 characters, and at 200 on a free account.',
    noteMax: 300,
    needs: 'profile',
  },
  linkedin_message: {
    label: 'LinkedIn message',
    task: 'Send a message',
    noteLabel: 'Message',
    noteHint: 'Only someone who accepted your invitation can read it.',
    noteMax: 1000,
    needs: 'profile',
  },
  call: {
    label: 'Phone call',
    task: 'Call',
    noteLabel: 'What to say',
    noteHint: 'A few points to have in front of you during the call.',
    noteMax: 1000,
    needs: 'phone',
  },
};

/** @param {string} kind */
export const kindOf = (kind) => KIND[kind] || { label: kind, task: kind, noteLabel: 'Text', noteHint: '', noteMax: 1000 };

/** What a person can say about a to-do, and what it does. `done` is the row's own button. */
export const TODO_ACTIONS = [
  { value: 'done', label: 'Done', said: 'Done.' },
  {
    value: 'answered',
    label: 'They answered',
    said: 'Marked as answered. Their other to-dos and e-mails are stopped.',
  },
  { value: 'skipped', label: 'Skip this step', said: 'Skipped.' },
  {
    value: 'not_interested',
    label: 'Not interested',
    said: 'Marked as not interested. Nothing else goes out to them.',
  },
  {
    value: 'do_not_contact',
    label: 'Do not contact again',
    said: 'Added to your do-not-contact list. Nothing else goes out to them.',
  },
];

/** `https://www.linkedin.com/in/ana` is a profile a LinkedIn step can open; a company site is not. */
export const isLinkedinProfile = (url) => /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[^/?#]+/i.test(String(url || ''));

/** A stored number as a `tel:` link, or null. @param {string|null|undefined} phone */
export function telHref(phone) {
  // Only the punctuation people write a number with is dropped; anything else means it is not a number.
  const digits = String(phone || '').replace(/[\s().-]/g, '');
  return /^\+?\d{6,15}$/.test(digits) ? `tel:${digits}` : null;
}

/** @param {{ full_name?: string|null, company_name?: string|null, email?: string|null }} p */
export const personName = (p) => p?.full_name || p?.company_name || p?.email || 'This person';

/** "Head of Sales at Acme", "Acme", "Head of Sales" or ''. */
export function personRole(p) {
  if (p?.job_title && p?.company_name) return `${p.job_title} at ${p.company_name}`;
  return p?.job_title || (p?.full_name ? p?.company_name : '') || '';
}

/** Where the row's one action goes: the profile, the number, or the reason there is none. */
export function todoTarget(todo) {
  const p = todo?.prospect || {};
  if (todo?.kind === 'call') {
    const href = telHref(p.phone);
    return href ? { href, label: `Call ${p.phone}`, external: false } : { missing: 'No phone number on file.' };
  }
  return isLinkedinProfile(p.profile_url)
    ? { href: p.profile_url, label: 'Open their profile', external: true }
    : { missing: 'No LinkedIn profile on file.' };
}

/** "Step 2 of 3 in Founders". */
export function stepSentence(todo) {
  const n = Number(todo?.step_index || 0) + 1;
  const of = todo?.steps_total ? ` of ${todo.steps_total}` : '';
  return `Step ${n}${of}${todo?.plan_name ? ` in ${todo.plan_name}` : ''}`;
}

/** What follows once a to-do is closed, from the answer of the request. */
export function actedSentence(result, name) {
  const action = TODO_ACTIONS.find((a) => a.value === result?.action);
  const said = action ? action.said : 'Saved.';
  if (!result?.next) return `${name}: ${said}`;
  return `${name}: ${said} Next, ${kindOf(result.next.kind).label.toLowerCase()} on ${fmt.date(result.next.due_at)}.`;
}

// ── Plans ────────────────────────────────────────────────────────────────────

export const WEEKDAYS = [
  { value: 1, label: 'Mon', name: 'Monday' },
  { value: 2, label: 'Tue', name: 'Tuesday' },
  { value: 3, label: 'Wed', name: 'Wednesday' },
  { value: 4, label: 'Thu', name: 'Thursday' },
  { value: 5, label: 'Fri', name: 'Friday' },
  { value: 6, label: 'Sat', name: 'Saturday' },
  { value: 0, label: 'Sun', name: 'Sunday' },
];

export const PLAN_STATUS = {
  active: { label: 'Running', tone: 'ok' },
  paused: { label: 'Paused', tone: 'warn' },
  archived: { label: 'Archived', tone: 'muted' },
};

/** "09:00" for 9. */
export const hourLabel = (hour) => `${String(hour).padStart(2, '0')}:00`;

const firstStep = () => ({ kind: 'linkedin_invite', delay_days: 0, note: '' });

/** The form of a new plan, or of the plan being edited. `limits` is what GET /todo-plans says it may ask for. */
export function planForm(plan, limits = {}) {
  if (!plan) {
    return {
      name: '',
      steps: [firstStep(), { kind: 'linkedin_message', delay_days: 3, note: '' }],
      per_day: String(limits.per_day_default || 20),
      start_hour: 9,
      end_hour: 17,
      weekdays: [1, 2, 3, 4, 5],
      time_zone: browserTimeZone(),
    };
  }
  const w = plan.work_window || {};
  return {
    name: plan.name || '',
    steps: (plan.steps || []).map((s) => ({ kind: s.kind, delay_days: Number(s.delay_days || 0), note: s.note || '' })),
    per_day: String(plan.per_day ?? limits.per_day_default ?? 20),
    start_hour: Number(w.start_hour ?? 9),
    end_hour: Number(w.end_hour ?? 17),
    weekdays: Array.isArray(w.weekdays) ? w.weekdays : [1, 2, 3, 4, 5],
    time_zone: w.time_zone || browserTimeZone(),
  };
}

/** What the form still needs before it is sent, as sentences. */
export function planProblems(form, limits = {}) {
  const out = [];
  const max = Number(limits.per_day_max || 100);
  const maxSteps = Number(limits.max_steps || 5);
  if (!form.name.trim()) out.push('Give the plan a name.');
  if (!form.steps.length) out.push('A plan needs at least one step.');
  if (form.steps.length > maxSteps) out.push(`A plan has at most ${maxSteps} steps.`);
  form.steps.forEach((step, i) => {
    const kind = kindOf(step.kind);
    if (step.note.length > kind.noteMax) out.push(`Step ${i + 1}: the text is longer than ${kind.noteMax} characters.`);
    if (i > 0 && !(Number(step.delay_days) >= 1 && Number(step.delay_days) <= 30))
      out.push(`Step ${i + 1}: wait between 1 and 30 days after the step before it.`);
  });
  const perDay = Number(form.per_day);
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > max) out.push(`Start between 1 and ${formatNumber(max)} people a day.`);
  if (!form.weekdays.length) out.push('Choose at least one working day.');
  if (form.end_hour <= form.start_hour) out.push('The working day ends after it starts.');
  return out;
}

/** The body of POST or PATCH /todo-plans. */
export function planBody(form, { productSlug = null, editing = false } = {}) {
  const body = {
    name: form.name.trim(),
    steps: form.steps.map((s, i) => ({
      kind: s.kind,
      delay_days: i === 0 ? 0 : Number(s.delay_days),
      note: s.note.trim(),
    })),
    per_day: Number(form.per_day),
    work_window: {
      start_hour: form.start_hour,
      end_hour: form.end_hour,
      weekdays: [...form.weekdays].sort((a, b) => a - b),
      time_zone: form.time_zone,
    },
  };
  if (!editing && productSlug) body.product_slug = productSlug;
  return body;
}

/** "LinkedIn invitation, then a LinkedIn message 3 days later, then a phone call 2 days later". */
export function stepsSentence(steps) {
  const parts = (steps || []).map((s, i) => {
    const label = kindOf(s.kind).label;
    if (i === 0) return label;
    const days = Number(s.delay_days || 1);
    return `${label.replace(/^LinkedIn/, 'a LinkedIn').replace(/^Phone/, 'a phone')} ${days} ${days === 1 ? 'day' : 'days'} later`;
  });
  return parts.join(', then ');
}

/** "20 a day, Mon to Fri, 09:00 to 17:00 (Europe/Lisbon)". */
export function paceSentence(plan) {
  const w = plan?.work_window || {};
  const days = WEEKDAYS.filter((d) => (w.weekdays || []).includes(d.value)).map((d) => d.label);
  const working = [1, 2, 3, 4, 5].every((d) => (w.weekdays || []).includes(d)) && days.length === 5;
  const when = working ? 'Mon to Fri' : days.join(', ');
  return `${formatNumber(plan?.per_day || 0)} a day, ${when}, ${hourLabel(w.start_hour ?? 9)} to ${hourLabel(w.end_hour ?? 17)} (${w.time_zone || 'UTC'})`;
}

const START_SKIPS = {
  no_way_to_reach: (n) => `${n} ${n === 1 ? 'has' : 'have'} neither a LinkedIn profile nor a phone number`,
  do_not_contact: (n) => `${n} ${n === 1 ? 'is' : 'are'} on your do-not-contact list`,
  already_in_plan: (n) => `${n} ${n === 1 ? 'is' : 'are'} already in this plan`,
  not_planned: (n) => `${n} did not fit in the next weeks at this pace; add them again later or raise the pace`,
  not_found: (n) => `${n} could not be found`,
  replied: (n) => `${n} already answered`,
  interested: (n) => `${n} already answered`,
  not_interested: (n) => `${n} said they are not interested`,
  unsubscribed: (n) => `${n} asked not to be contacted`,
  bounced: (n) => `${n} ${n === 1 ? 'has' : 'have'} an address that does not work`,
  archived: (n) => `${n} ${n === 1 ? 'is' : 'are'} archived`,
};

/** What starting people on a plan did, as sentences: who starts and when, then who was left out and why. */
export function startSentences(result) {
  const added = Number(result?.added || 0);
  const lines = [];
  if (added > 0) {
    const from = fmt.date(result.first_due);
    const to = fmt.date(result.last_due);
    const span = from === to ? `on ${from}` : `between ${from} and ${to}`;
    lines.push(`${formatNumber(added)} ${added === 1 ? 'person starts' : 'people start'} ${span}, ${formatNumber(result.per_day)} a day.`);
  } else lines.push('Nobody was added.');
  for (const [reason, count] of Object.entries(result?.skipped_counts || {})) {
    const n = Number(count || 0);
    if (!n) continue;
    const say = START_SKIPS[reason];
    lines.push(`Left out: ${say ? say(n) : `${n} (${reason.replace(/_/g, ' ')})`}.`);
  }
  return lines;
}

// ── Lists and the file ───────────────────────────────────────────────────────

/** The largest file the page reads (the server refuses more than 900,000 characters). */
export const MAX_FILE_BYTES = 900_000;

/** Why a chosen file cannot be read, or null. @param {{ name?: string, size?: number }|null} file */
export function fileProblem(file) {
  if (!file) return 'Choose a file.';
  if (!/\.(csv|txt)$/i.test(file.name || '')) return 'Choose a CSV file. In a spreadsheet, use "Save as" or "Download" and pick CSV.';
  if (!file.size) return 'This file is empty.';
  if (file.size > MAX_FILE_BYTES) return 'This file is too large. Split it into files of a few thousand rows.';
  return null;
}

/** "120 people: 96 with an e-mail address, 80 with a LinkedIn profile, 12 with a phone number". */
export function listSentence(list) {
  const n = Number(list?.prospects || 0);
  if (!n) return 'Nobody in this list so far.';
  const parts = [
    [list.with_email, 'with an e-mail address'],
    [list.with_profile, 'with a LinkedIn profile'],
    [list.with_phone, 'with a phone number'],
  ]
    .filter(([count]) => Number(count) > 0)
    .map(([count, what]) => `${formatNumber(count)} ${what}`);
  return `${formatNumber(n)} ${n === 1 ? 'person' : 'people'}${parts.length ? `: ${parts.join(', ')}` : ''}`;
}

const FIELD_NAMES = {
  email: 'E-mail address',
  first_name: 'First name',
  last_name: 'Last name',
  full_name: 'Name',
  job_title: 'Job title',
  company_name: 'Company',
  company_domain: 'Website',
  profile_url: 'LinkedIn profile',
  phone: 'Phone number',
  country: 'Country',
  location: 'Location',
  email_consent_note: 'Consent to e-mail',
};

/** What a file did to a list: the count that counts first, then what was left out. */
export function importSentences(result) {
  const n = (key) => Number(result?.[key] || 0);
  const lines = [];
  const people = (count) => `${formatNumber(count)} ${count === 1 ? 'person' : 'people'}`;
  lines.push(n('added') ? `${people(n('added'))} added to the list.` : 'Nobody new was added.');
  if (n('already'))
    lines.push(`${people(n('already'))} ${n('already') === 1 ? 'was' : 'were'} already a prospect: what the file adds was filled in.`);
  if (n('suppressed')) lines.push(`${people(n('suppressed'))} left out: on your do-not-contact list.`);
  if (n('invalid')) lines.push(`${formatNumber(n('invalid'))} ${n('invalid') === 1 ? 'row' : 'rows'} could not be read.`);
  if (result?.truncated) lines.push(`Only the first ${formatNumber(result.max_rows)} rows were read. Import the rest as another file.`);
  return lines;
}

/** How the columns of the file were read: `{ used: ['E-mail → E-mail address'], kept: ['Segment'] }`. */
export function columnReading(columns) {
  const used = [];
  const kept = [];
  for (const c of columns || []) {
    if (!c.heading) continue;
    if (c.field) used.push({ heading: c.heading, as: FIELD_NAMES[c.field] || c.field });
    else kept.push(c.heading);
  }
  return { used, kept };
}

// ── The country table ────────────────────────────────────────────────────────

export const VERDICT = {
  allowed: { label: 'Allowed', tone: 'ok' },
  consent: { label: 'Only with their consent', tone: 'warn' },
  blocked: { label: 'Not allowed', tone: 'bad' },
};

/** The rows as the page shows them: named countries by name, "every other country" last. */
export function sortCountryRules(rules) {
  return [...(rules || [])].sort((a, b) => {
    if (a.country === 'ZZ') return 1;
    if (b.country === 'ZZ') return -1;
    return String(a.name).localeCompare(String(b.name));
  });
}
