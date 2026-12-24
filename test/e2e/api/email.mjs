/**
 * api/email.mjs: the routes of the E-mail pages (screens/email): marketing e-mail, the product's Mailbox, the e-mails
 * a product sends itself, Prospects and the workspace's own provider. Shapes read from the real routes
 * (routes/email-marketing/*, customer-mailbox/*, customer-apps/email, marketing/outbound*, settings-email); every
 * name and address is invented.
 */
import { file, refuse } from './index.mjs';

const T = '2026-12-20T09:30:00.000Z';
const EARLIER = '2026-12-02T10:00:00.000Z';
const page = (rows, query = {}, meta = {}) => {
  const limit = Number(query.limit) || 50;
  const offset = Number(query.offset) || 0;
  const facts = { limit, offset, total: rows.length, has_more: offset + limit < rows.length };
  return { data: rows.slice(offset, offset + limit), page: facts, meta: { ...meta, ...facts } };
};
const one = (rows, id, what = 'Not found') => {
  const row = rows.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', what);
  return row;
};
const next = (rows) => Math.max(0, ...rows.map((r) => Number(r.id) || 0)) + 1;
const drop = (rows, id) => {
  one(rows, id);
  rows.splice(
    rows.findIndex((r) => String(r.id) === String(id)),
    1,
  );
  return { data: { id, deleted: true } };
};

const contact = (id, email, first, last, extra = {}) => ({
  id,
  email,
  first_name: first,
  last_name: last,
  phone: null,
  company: null,
  status: 'subscribed',
  source: 'import',
  tags: [],
  custom_fields: {},
  product_slug: 'harbor-cafe',
  subscribed_at: EARLIER,
  unsubscribed_at: null,
  last_email_at: null,
  last_open_at: null,
  last_click_at: null,
  created_at: EARLIER,
  check_status: 'valid',
  check_reason: null,
  check_suggestion: null,
  checked_at: T,
  list_ids: [1],
  ...extra,
});
const campaign = (id, name, status, extra = {}) => ({
  id: String(id),
  name,
  subject: 'The winter menu is here',
  preheader: 'Cinnamon, orange and a new roast',
  from_name: 'Harbor Cafe',
  reply_to: null,
  list_id: null,
  list_name: null,
  body_html: '<h1>The winter menu</h1><p>Come in from the cold.</p>',
  body_format: 'markdown',
  body_source: '# The winter menu\n\nHello {{first_name|there}}, come in from the cold.\n\n[See the menu]({{site_url}})',
  body_style: 'clean',
  status,
  scheduled_at: null,
  started_at: null,
  completed_at: null,
  recipients_total: 0,
  sent_count: 0,
  failed_count: 0,
  suppressed_count: 0,
  estimated_credits: 0,
  charged_credits: 0,
  last_error: null,
  product_slug: 'harbor-cafe',
  pause_reason: null,
  audience_scope: 'product',
  held_back_count: 0,
  warmup_state: null,
  warmup_until: null,
  created_at: EARLIER,
  updated_at: T,
  ...extra,
});
const template = (id, name, extra = {}) => ({
  id,
  name,
  subject: 'A table by the window',
  preheader: '',
  description: 'For regulars, once a season.',
  category: 'news',
  origin: 'saved',
  body_format: 'markdown',
  body_source: '# Hello {{first_name|there}}\n\nA table by the window is waiting.',
  body_html: '<h1>Hello</h1><p>A table by the window is waiting.</p>',
  body_style: 'clean',
  starter_key: null,
  image_url: null,
  updated_at: T,
  ...extra,
});
const STARTERS = [
  {
    key: 'welcome',
    name: 'Welcome',
    category: 'welcome',
    description: 'The first e-mail to a new subscriber.',
    subject: 'Welcome to {{company}}',
  },
  {
    key: 'offer',
    name: 'An offer',
    category: 'offer',
    description: 'One offer, one button and the day it ends.',
    subject: 'This week only',
  },
];
const thread = (id, name, subject, extra = {}) => ({
  id,
  subject,
  counterpart: { name, address: `${name.split(' ')[0].toLowerCase()}@example.com` },
  last_message_at: T,
  excerpt: 'Do you have a table for eight on Saturday evening?',
  last_direction: 'in',
  message_count: 1,
  unread_count: 1,
  unread: true,
  has_attachments: false,
  has_warning: false,
  archived: false,
  starred: false,
  spam: false,
  trashed: false,
  snoozed_until: null,
  snoozed: false,
  label_ids: [],
  in_inbox: true,
  sent: false,
  source: 'email',
  lead_id: null,
  mailbox_address: 'harbor-cafe@orkosi.app',
  ...extra,
});
const prospect = (id, full_name, company_name, extra = {}) => ({
  id,
  product_slug: 'harbor-cafe',
  icp_id: 1,
  company_name,
  company_domain: `${company_name.toLowerCase().replace(/\W+/g, '')}.example`,
  company_summary: 'A small hotel by the sea.',
  full_name,
  job_title: 'Manager',
  email: null,
  email_status: 'unknown',
  email_source: null,
  email_confidence: null,
  profile_url: null,
  location: 'Lisbon',
  phone: null,
  country: 'PT',
  email_consent_note: null,
  list_id: null,
  score: 71,
  score_reason: 'They serve breakfast and are hiring.',
  status: 'new',
  source: 'search',
  source_url: null,
  contact_id: null,
  reply_intent: null,
  suggested_reply: null,
  signal_count: 1,
  latest_signal: 'Looking for a breakfast cook',
  latest_signal_kind: 'hiring',
  last_signal_at: T,
  replied_at: null,
  thread_id: null,
  created_at: T,
  ...extra,
});

export const seed = () => ({
  emCollect: true,
  emContacts: [
    contact(1, 'marta@example.com', 'Marta', 'Reis', { tags: ['regular'], last_email_at: T, last_open_at: T }),
    contact(2, 'joel@example.com', 'Joel', 'Brandt', { company: 'Quay Rowing Club' }),
    contact(3, 'info@example.org', '', '', {
      status: 'not_subscribed',
      check_status: 'risky',
      check_reason: 'role',
      list_ids: [],
      source: 'manual',
    }),
    contact(4, 'nina@exampel.com', 'Nina', 'Holm', {
      status: 'bounced',
      check_status: 'invalid',
      check_reason: 'typo',
      check_suggestion: 'nina@example.com',
    }),
  ],
  emLists: [
    { id: 1, name: 'Regulars', description: null, is_default: true },
    { id: 2, name: 'Events', description: null, is_default: false },
  ],
  emCampaigns: [
    campaign(11, 'Winter menu', 'draft'),
    campaign(12, 'Harbor lights evening', 'sent', {
      subject: 'Lights on the harbor, Friday',
      recipients_total: 240,
      sent_count: 238,
      started_at: EARLIER,
      completed_at: EARLIER,
      charged_credits: 24,
    }),
    campaign(13, 'New opening hours', 'paused', {
      recipients_total: 900,
      sent_count: 500,
      pause_reason: 'daily_limit',
      last_error: 'The daily limit of 500 e-mails is reached.',
      started_at: T,
    }),
  ],
  emTemplates: [
    template(5, 'Season news'),
    template(6, 'Thank you', {
      origin: 'campaign',
      category: 'welcome',
      body_format: 'html',
      body_source: null,
      body_html: '<p>Thank you for coming.</p>',
    }),
  ],
  emSender: {
    from_email: 'hello@harborcafe.example',
    from_name: 'Harbor Cafe',
    reply_to: null,
    status: 'pending',
    verify_state: 'records_shown',
    verify_state_text: null,
    free_mail: false,
    dns_managed: false,
    last_error: null,
    next_check_at: '2026-12-23T09:00:00.000Z',
    verify_expires_at: '2026-12-29T09:00:00.000Z',
  },
  emDetails: { postal_address: 'Harbor Cafe\n1 Harbor Street\n1000 Lisbon, Portugal', footer_language: 'en' },
  emThreads: [
    thread(21, 'Marta Reis', 'A table for eight'),
    thread(22, 'Joel Brandt', 'Invoice for the rowing club', {
      unread: false,
      unread_count: 0,
      starred: true,
      has_attachments: true,
      label_ids: [1],
      message_count: 2,
    }),
    thread(23, 'Prize Office', 'You have won', { spam: true, in_inbox: false }),
  ],
  emLabels: [{ id: 1, name: 'Invoices', color: 'amber' }],
  emDrafts: [],
  emLeads: [
    {
      kind: 'lead',
      id: 31,
      lead_id: 31,
      subject: 'A birthday at the cafe',
      counterpart: { name: 'Nina Holm', address: 'nina@example.com' },
      excerpt: 'Can we bring our own cake?',
      last_message_at: T,
      unread: true,
      status: 'new',
      replied: false,
      archived: false,
      source: 'contact_form',
      message: 'Can we bring our own cake?\nWe are twelve.',
      phone: '+351 900 000 000',
      source_path: '/contact',
      can_reply: true,
    },
  ],
  emBox: { forward_enabled: true, forward_to: null, signature: 'Harbor Cafe, 1 Harbor Street', undo_send_seconds: 0 },
  emAddresses: [
    {
      id: 41,
      kind: 'own_domain',
      address: 'hello@harborcafe.example',
      domain: 'harborcafe.example',
      status: 'pending',
      active: false,
      main: false,
      agent: null,
      sending: false,
      receiving: false,
      missing: [],
    },
  ],
  emOwnTemplates: [
    {
      id: 51,
      name: 'Order ready',
      subject: 'Your order is ready',
      body_html: '<p>Your order is ready at the counter.</p>',
      created_at: EARLIER,
    },
  ],
  // (app_email_sends rows, routes/customer-apps/email.js: the last 50 test sends in every state the table holds)
  emSends: [
    {
      id: 61,
      template_id: 51,
      to_address: 'marta@example.com',
      from_address: 'harbor-cafe@orkosi.app',
      subject: 'Your order is ready',
      status: 'sent',
      ses_message_id: '0102018c-7a1e-4d2b-9f1e-5c3a2b1d0e9f-000000',
      body_html: '<p>Your order is ready at the counter.</p>',
      error_message: null,
      sent_at: T,
      created_at: T,
    },
    {
      id: 60,
      template_id: null,
      to_address: 'ana@harbor.test',
      from_address: 'harbor-cafe@orkosi.app',
      subject: 'Test e-mail',
      status: 'delivered',
      ses_message_id: '0102018c-6b0d-4c1a-8e0d-4b2a1c0d9e8f-000000',
      body_html: '<p>Test</p>',
      error_message: null,
      sent_at: EARLIER,
      created_at: EARLIER,
    },
    {
      id: 59,
      template_id: 51,
      to_address: 'old-address@example.com',
      from_address: 'harbor-cafe@orkosi.app',
      subject: 'Your order is ready',
      status: 'bounced',
      ses_message_id: '0102018c-5a0c-4b09-7d0c-3a1908c0d7e0-000000',
      body_html: '<p>Your order is ready at the counter.</p>',
      error_message: 'The address does not exist.',
      sent_at: EARLIER,
      created_at: EARLIER,
    },
    {
      id: 58,
      template_id: null,
      to_address: 'ana@harbor.test',
      from_address: 'harbor-cafe@orkosi.app',
      subject: 'Test e-mail',
      status: 'failed',
      ses_message_id: null,
      body_html: '<p>Test</p>',
      error_message: 'send failed',
      sent_at: EARLIER,
      created_at: EARLIER,
    },
  ],
  emKit: {},
  emProspects: [
    prospect(71, 'Rita Moura', 'Hotel Farol'),
    prospect(72, 'Tom Berg', 'Pension Nord', {
      email: 'tom@pensionnord.example',
      email_status: 'valid',
      email_source: 'website',
      status: 'contacting',
      phone: '+47 900 00 000',
      country: 'NO',
    }),
  ],
  emProfiles: [
    {
      id: 1,
      name: 'Small hotels by the sea',
      summary: null,
      product_slug: 'harbor-cafe',
      status: 'active',
      b2b: {
        industries: ['hotels'],
        job_titles: ['Manager'],
        regions: ['Portugal'],
        keywords: ['breakfast'],
        competitors: [],
        lookalikes: [],
        exclude_domains: [],
        company_sizes: ['1-10'],
      },
      searchable: true,
      prospects: 2,
      watcher: {
        icp_id: 1,
        enabled: false,
        kinds: ['hiring', 'launch'],
        max_per_run: 10,
        auto_enrich: false,
        last_run_at: null,
        last_result: {},
        last_error: null,
      },
    },
  ],
  emSequences: [
    {
      id: 81,
      name: 'Hotels, first contact',
      product_slug: 'harbor-cafe',
      channel_id: 91,
      mailbox_email: 'ana@harborcafe.example',
      mailbox_status: 'active',
      status: 'draft',
      approval: 'manual',
      pitch: 'We roast coffee for small hotels.',
      steps: [
        { delay_days: 0, angle: '' },
        { delay_days: 3, angle: '' },
      ],
      sender_name: 'Ana',
      signature: null,
      postal_address: null,
      daily_limit: 20,
      send_window: { start_hour: 9, end_hour: 17, weekdays: [1, 2, 3, 4, 5], utc_offset_minutes: 0 },
      counts: { enrolled: 1, writing: 0, awaiting_approval: 1, scheduled: 0, sent: 0, replied: 0 },
    },
  ],
  emMessages: [
    {
      id: 101,
      prospect_id: 72,
      sequence_id: 81,
      sequence_name: 'Hotels, first contact',
      step_index: 0,
      full_name: 'Tom Berg',
      job_title: 'Manager',
      company_name: 'Pension Nord',
      company_domain: 'pensionnord.example',
      email: 'tom@pensionnord.example',
      subject: 'Coffee for your breakfast room',
      body: 'Hello Tom,\n\nI saw you are opening a breakfast room. May I bring a tasting box?\n\nAna',
      status: 'draft',
      signal: 'They announced a breakfast room.',
      due_at: '2026-12-23T09:00:00.000Z',
      sent_at: null,
      error: null,
      test_recipient: null,
    },
  ],
  emOutLists: [
    {
      id: 111,
      name: 'Trade fair',
      product_slug: 'harbor-cafe',
      source_note: 'Lisbon food fair, November',
      last_import: {},
      prospects: 3,
      with_email: 2,
      with_profile: 1,
      with_phone: 1,
    },
  ],
  emMailboxes: [
    {
      id: 91,
      email: 'ana@harborcafe.example',
      sender_name: 'Ana',
      product_slug: 'harbor-cafe',
      status: 'active',
      carrier: 'own_server',
      last_error: null,
      sent_today: 4,
    },
  ],
  emBlocked: [
    { id: 121, value: 'old@example.net', kind: 'email', reason: 'unsubscribed', created_at: EARLIER },
    { id: 122, value: 'rivalcafe.example', kind: 'domain', reason: 'manual', created_at: EARLIER },
  ],
  emPlans: [
    {
      id: 131,
      name: 'Say hello first',
      product_slug: 'harbor-cafe',
      status: 'active',
      steps: [
        { kind: 'linkedin_invite', delay_days: 0, note: 'Hello from the harbor.' },
        { kind: 'call', delay_days: 3, note: '' },
      ],
      per_day: 20,
      work_window: { start_hour: 9, end_hour: 17, weekdays: [1, 2, 3, 4, 5], time_zone: 'Europe/Lisbon' },
      counts: { people: 1, open: 1, done: 0, answered: 0 },
    },
  ],
  emTodos: [
    {
      id: 141,
      plan_id: 131,
      plan_name: 'Say hello first',
      step_index: 1,
      steps_total: 2,
      kind: 'call',
      note: 'Ask about breakfast.',
      due_at: T,
      status: 'open',
      outcome: null,
      done_at: null,
      prospect: {
        id: 72,
        full_name: 'Tom Berg',
        job_title: 'Manager',
        company_name: 'Pension Nord',
        email: null,
        profile_url: null,
        phone: '+47 900 00 000',
        country: 'NO',
      },
    },
  ],
  emProvider: null,
});

const inFolder = {
  inbox: (t) => t.in_inbox,
  starred: (t) => t.starred && !t.trashed && !t.spam,
  snoozed: (t) => t.snoozed,
  sent: (t) => t.sent,
  all: (t) => !t.trashed && !t.spam,
  archived: (t) => t.archived && !t.trashed && !t.spam,
  spam: (t) => t.spam && !t.trashed,
  trash: (t) => t.trashed,
};
function changeThread(t, c) {
  if (c.read !== undefined) Object.assign(t, { unread: !c.read, unread_count: c.read ? 0 : 1 });
  for (const key of ['starred', 'archived', 'spam', 'trashed']) if (c[key] !== undefined) t[key] = c[key];
  if ('snoozed_until' in c) Object.assign(t, { snoozed_until: c.snoozed_until, snoozed: Boolean(c.snoozed_until) });
  t.label_ids = [...new Set([...t.label_ids, ...(c.add_labels || [])])].filter((id) => !(c.remove_labels || []).includes(id));
  t.in_inbox = !t.archived && !t.spam && !t.trashed && !t.snoozed;
  return t;
}
const messagesOf = (t) => [
  {
    id: t.id * 10,
    direction: 'in',
    from: t.counterpart,
    to: [{ name: '', address: 'harbor-cafe@orkosi.app' }],
    cc: [],
    bcc: [],
    subject: t.subject,
    text: '',
    html: `<style>p{color:red}</style><p>Hello,</p><p>${t.excerpt}</p><script>window.ranFromMail = true</script><p><a href="https://example.com/menu">The menu</a></p>`,
    attachments: t.has_attachments ? [{ index: 0, filename: 'invoice.pdf', content_type: 'application/pdf', size: 48200 }] : [],
    warning: null,
    failed_checks: [],
    automatic: false,
    status: 'received',
    error: null,
    received_at: T,
    read: true,
    written_by: null,
  },
];
// (the records of a domain bought here, as services/domains/email-records.js publicRecords answers them)
const MANAGED_DNS = [
  {
    purpose: 'dkim',
    name: 'k1._domainkey.harborcoffee.example',
    type: 'CNAME',
    value: 'k1.dkim.mail.example',
    state: 'published',
    reason: null,
  },
  {
    purpose: 'dkim',
    name: 'k2._domainkey.harborcoffee.example',
    type: 'CNAME',
    value: 'k2.dkim.mail.example',
    state: 'published',
    reason: null,
  },
  {
    purpose: 'spf',
    name: 'harborcoffee.example',
    type: 'TXT',
    value: '',
    state: 'conflict',
    reason: 'A domain can have only one SPF record. Put everything in one value that starts with v=spf1.',
  },
  {
    purpose: 'mail_from_mx',
    name: 'bounce.harborcoffee.example',
    type: 'MX',
    value: '10 feedback.mail.example',
    state: 'published',
    reason: null,
  },
  { purpose: 'dmarc', name: '_dmarc.harborcoffee.example', type: 'TXT', value: 'v=DMARC1; p=none', state: 'existing', reason: null },
];
const senderOf = (state) => ({
  data: {
    identity: state.emSender && {
      ...state.emSender,
      ...(state.emSender.dns_managed ? { managed_dns: MANAGED_DNS, dns_complete: true } : {}),
      dns_groups: [
        {
          key: 'signature',
          title: 'Signature',
          level: 'required',
          state: 'missing',
          summary: 'These records sign your e-mails as yours. Without them we cannot send as your address.',
          note: null,
          records: [
            { type: 'CNAME', name: 'k1._domainkey.harborcafe.example', value: 'k1.dkim.mail.example', priority: null, found: true },
            { type: 'CNAME', name: 'k2._domainkey.harborcafe.example', value: 'k2.dkim.mail.example', priority: null, found: false },
          ],
        },
      ],
    },
    mode: 'on_behalf',
    sends_as: '"Harbor Cafe via Orkosi" <noreply@orkosi.app>',
    reply_to: 'harbor-cafe@orkosi.app',
    reply_to_wanted: null,
    reply_to_waiting: false,
    reply_to_mailbox: 'harbor-cafe@orkosi.app',
    reply_to_link: null,
    daily_quota: 500,
    daily_quota_verified: 5000,
  },
});
const listsOf = (state) =>
  state.emLists.map((l) => {
    const members = state.emContacts.filter((c) => c.list_ids.includes(l.id));
    return { ...l, member_count: members.length, subscribed_count: members.filter((c) => c.status === 'subscribed').length };
  });
const found = (state, query) =>
  state.emContacts.filter(
    (c) =>
      (!query.q || `${c.email} ${c.first_name} ${c.last_name} ${c.company || ''}`.toLowerCase().includes(query.q.toLowerCase())) &&
      (!query.status || c.status === query.status) &&
      (!query.check || c.check_status === query.check) &&
      (!query.list_id || c.list_ids.includes(Number(query.list_id))),
  );
const TEMPLATE_META = {
  categories: [
    { id: 'news', label: 'News' },
    { id: 'offer', label: 'Offer' },
    { id: 'welcome', label: 'Welcome' },
  ],
  styles: [
    { id: 'clean', label: 'Clean' },
    { id: 'letter', label: 'Letter' },
  ],
  merge_fields: ['first_name', 'last_name', 'name', 'email', 'company'],
};
/** The frame every e-mail is drawn in: the brand's name and colour above, its address and the unsubscribe below. */
const campaignFrame = (inner) =>
  '<!doctype html><html><head><meta charset="utf-8"></head>' +
  '<body style="margin:0;padding:24px;background:#f4efe6;font-family:Georgia,serif;color:#1f1a14;">' +
  '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;">' +
  '<tr><td style="padding:24px 28px 8px 28px;font-size:20px;font-weight:700;color:#7a3e1d;">Harbor Cafe</td></tr>' +
  `<tr><td style="padding:8px 28px 8px 28px;font-size:16px;line-height:1.6;color:#1f1a14;">${inner}</td></tr>` +
  '<tr><td style="padding:0 28px 24px 28px;font-size:12px;line-height:1.5;color:#6b6259;">Harbor Cafe · 1 Harbor Street, 1000 Lisbon, Portugal · Unsubscribe</td></tr>' +
  '</table></body></html>';
const campaignDoc = (subject, words) =>
  campaignFrame(
    `<h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.3;font-weight:600;color:#1f1a14;">${subject}</h1>` +
      `<p style="margin:0 0 16px 0;font-size:16px;line-height:1.6;color:#1f1a14;">${words}</p>` +
      '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px 0;"><tr>' +
      '<td align="center" bgcolor="#7a3e1d" style="background:#7a3e1d;border-radius:8px;padding:12px 20px;">' +
      '<a href="https://harbor-cafe.orkosi.app" style="color:#ffffff;text-decoration:none;font-weight:600;">See the menu</a></td></tr></table>',
  );
const drawn = (row) => ({
  data: {
    subject: String(row.subject || '').replace('{{company}}', 'Harbor Cafe'),
    // (the server answers a whole document: the body the person wrote inside the campaign frame of the product's
    // brand, colours inline: services/email-marketing/body-preview.js)
    html: row.body_html
      ? campaignFrame(row.body_html)
      : campaignDoc(String(row.subject || '').replace('{{company}}', 'Harbor Cafe'), row.body_source || ''),
    text:
      String(row.body_source || '')
        .replace('{{first_name|there}}', 'Marta')
        .replace('{{site_url}}', 'https://harbor-cafe.orkosi.app')
        // (the server reads its text from the drawn e-mail: no marks of the writing are left in it)
        .replace(/^#+ /gm, '')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)') || undefined,
    from: 'Harbor Cafe <hello@harborcafe.example>',
    mode: 'on_behalf',
  },
});
const KIT = {
  key: 'welcome',
  label: 'Welcome',
  description: 'The first e-mail to someone who signed up.',
  when_to_use: 'Right after a person makes an account.',
  variables: [
    { name: 'name', type: 'string', required: false, max_length: 80, description: 'The name of the person', example: 'Marta' },
    {
      name: 'link',
      type: 'url',
      required: true,
      max_length: null,
      description: 'Where the button goes',
      example: 'https://harbor-cafe.orkosi.app/start',
    },
  ],
  merge_fields: ['name'],
  example: { template: 'welcome', data: { name: 'Marta', link: 'https://harbor-cafe.orkosi.app/start' } },
  link_must_be_own_host: true,
};
const kitTemplate = (state) => ({
  ...KIT,
  customisation: { subject_override: null, intro_override: null, enabled: true, customised: false, updated_at: null, ...state.emKit },
});
const kitDrawn = (state, body = {}) => {
  const c = { ...kitTemplate(state).customisation, ...body };
  const subject = c.subject_override || 'Welcome to Harbor Cafe';
  const intro = c.intro_override || 'Your account is ready.';
  // (a whole document in the product's brand, as services/product-email-kit/kit-render.js draws one: the colours
  // are the product's own, inline, and belong to this e-mail alone)
  const html =
    '<!doctype html><html><head><meta charset="utf-8"></head>' +
    '<body style="margin:0;padding:24px;background:#f4efe6;font-family:Georgia,serif;color:#1f1a14;">' +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;">' +
    '<tr><td style="padding:24px 28px 8px 28px;font-size:20px;font-weight:700;color:#7a3e1d;">Harbor Cafe</td></tr>' +
    `<tr><td style="padding:8px 28px 0 28px;"><h1 style="margin:0 0 16px 0;font-size:24px;line-height:1.3;font-weight:600;color:#1f1a14;">${subject}</h1>` +
    `<p style="margin:0 0 16px 0;font-size:16px;line-height:1.6;color:#1f1a14;">Hello Marta,</p>` +
    `<p style="margin:0 0 16px 0;font-size:16px;line-height:1.6;color:#1f1a14;">${intro}</p>` +
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr>' +
    '<td align="center" bgcolor="#7a3e1d" style="background:#7a3e1d;border-radius:8px;padding:12px 20px;">' +
    '<a href="https://harbor-cafe.orkosi.app/start" style="color:#ffffff;text-decoration:none;font-weight:600;">Get started</a></td></tr></table></td></tr>' +
    '<tr><td style="padding:0 28px 24px 28px;font-size:12px;line-height:1.5;color:#6b6259;">Harbor Cafe · 1 Harbor Street, 1000 Lisbon, Portugal</td></tr>' +
    '</table></body></html>';
  return {
    data: {
      template: 'welcome',
      subject,
      html,
      text: `Hello Marta,\n\n${intro}`,
      language: body.language || 'en',
      defaults: { subject: 'Welcome to Harbor Cafe', intro: 'Your account is ready.' },
      example: KIT.example.data,
    },
  };
};
const providerOf = (state) => ({
  data: {
    config: state.emProvider,
    can_manage: true,
    providers: ['ses', 'sendgrid', 'smtp', 'resend'].map((kind) => ({ kind, fields: [] })),
    platform_fallback: {
      provider: 'orkosi-ses',
      from_email: 'harbor@orkosi.app',
      note: "Sent by Orkosi on your behalf with your product's name and logo.",
    },
  },
});
const refuseNow = (status, code, message) => {
  throw refuse(status, code, message);
};
const OUT = '/marketing/outbound';
const BOX = '/apps/:appId/mailbox';
const EM = '/email-marketing';

export const routes = {
  [`GET ${EM}`]: ({ state }) => ({
    data: {
      contacts: { total: 312, subscribed: 268, unsubscribed: 12, bounced: 4, not_subscribed: 28, new_30d: 19, lists: state.emLists.length },
      campaigns: { total: 9, active: 1, sent: 6, drafts: 2 },
      last_30d: { sent: 738, delivered: 731, opened: 322, clicked: 71, bounced: 7, complained: 1 },
      sender: { mode: 'on_behalf', from: '"Harbor Cafe via Orkosi" <noreply@orkosi.app>', identity: null },
      price: { credits_per_email: 0.1, per_email_usd: 0.0001 },
      quota: { daily: 500, used_24h: 120, remaining: 380 },
    },
  }),

  // ── contacts and lists
  [`GET ${EM}/contacts`]: ({ state, query }) => page(found(state, query), query),
  [`GET ${EM}/contacts/check`]: ({ state }) => {
    const n = (s) => state.emContacts.filter((c) => c.check_status === s).length;
    return {
      data: {
        total: state.emContacts.length,
        valid: n('valid'),
        risky: n('risky'),
        invalid: n('invalid'),
        unknown: n('unknown'),
        waiting: 0,
        last_checked_at: T,
      },
    };
  },
  [`GET ${EM}/contacts/export`]: ({ state, query }) =>
    file('text/csv', 'contacts.csv', ['email,first_name', ...found(state, query).map((c) => `${c.email},${c.first_name}`)].join('\n')),
  [`POST ${EM}/contacts/check`]: () => ({ data: { checked: 0, remaining: 0, summary: {} } }),
  [`POST ${EM}/contacts`]: ({ state, body }) => {
    if (state.emContacts.some((c) => c.email === body.email))
      throw refuse(409, 'CONTACT_EXISTS', 'This address is already in your contacts.');
    const row = contact(next(state.emContacts), body.email, body.first_name || '', body.last_name || '', {
      status: body.consent ? 'subscribed' : 'not_subscribed',
      list_ids: body.list_ids || [],
      source: 'manual',
    });
    state.emContacts.unshift(row);
    return [201, { data: row }];
  },
  [`POST ${EM}/contacts/import`]: ({ state, body }) => {
    if (!body.consent) throw refuse(400, 'CONSENT_REQUIRED', 'Say that these people agreed to receive e-mail from you.');
    const rows = body.csv.split(/\r?\n/).filter(Boolean).slice(1);
    for (const line of rows) {
      const [email, first] = line.split(',');
      state.emContacts.unshift(contact(next(state.emContacts), email, first || '', ''));
    }
    return [
      201,
      {
        data: {
          inserted: rows.length,
          updated: 0,
          opted_out: 0,
          skipped: 0,
          errors: [],
          truncated: false,
          max_rows: 20000,
          checking: true,
        },
      },
    ];
  },
  [`GET ${EM}/contacts/:id`]: ({ state, params }) => ({ data: one(state.emContacts, params.id, 'Contact not found') }),
  [`PATCH ${EM}/contacts/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emContacts, params.id), body) }),
  [`DELETE ${EM}/contacts/:id`]: ({ state, params }) => drop(state.emContacts, params.id),
  [`GET ${EM}/lists`]: ({ state }) => page(listsOf(state)),
  [`POST ${EM}/lists`]: ({ state, body }) => {
    const row = { id: next(state.emLists), name: body.name, description: null, is_default: false };
    state.emLists.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${EM}/lists/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emLists, params.id), body) }),
  [`DELETE ${EM}/lists/:id`]: ({ state, params }) => drop(state.emLists, params.id),
  [`POST ${EM}/lists/:id/members`]: ({ state, params, body }) => {
    for (const c of state.emContacts) if (body.contact_ids.includes(c.id)) c.list_ids = [...new Set([...c.list_ids, Number(params.id)])];
    return { data: { added: body.contact_ids.length } };
  },
  [`PUT ${EM}/people/settings`]: ({ state, body }) => {
    state.emCollect = body.auto_collect;
    return { data: { auto_collect: body.auto_collect, platform_collects: true, can_manage: true } };
  },
  [`GET ${EM}/people/settings`]: ({ state }) => ({
    data: {
      auto_collect: state.emCollect,
      platform_collects: true,
      can_manage: true,
      optin: { enabled: true, max_per_request: 100, resend_days: 7, link_days: 30 },
    },
  }),
  [`GET ${EM}/people/contacts/:id/profile`]: ({ state, params }) => {
    const c = one(state.emContacts, params.id, 'Contact not found');
    return {
      data: {
        email: c.email,
        person: { name: c.first_name, phone: c.phone },
        contact: { id: c.id, status: c.status },
        sources_seen: [],
        consents: [],
        lists: state.emLists.filter((l) => c.list_ids.includes(l.id)),
        timeline: [
          { kind: 'campaign_opened', at: T, title: 'Opened Harbor lights evening', detail: 'Lights on the harbor, Friday' },
          { kind: 'contact_added', at: EARLIER, title: 'Added to the audience', detail: 'From a file' },
        ],
        sources: {},
      },
    };
  },
  [`POST ${EM}/people/optin`]: ({ body }) => ({ data: { sent: body.contact_ids.length, failed: 0, skipped: [] } }),

  // ── campaigns
  [`GET ${EM}/campaigns`]: ({ state, query }) =>
    page(
      state.emCampaigns.filter((c) => !query.status || c.status === query.status),
      query,
    ),
  [`POST ${EM}/campaigns`]: ({ state, body }) => {
    const row = campaign(next(state.emCampaigns), body.name, 'draft', { list_id: body.list_id || null });
    state.emCampaigns.unshift(row);
    return [201, { data: row }];
  },
  [`GET ${EM}/campaigns/:id`]: ({ state, params }) => ({ data: one(state.emCampaigns, params.id, 'Campaign not found') }),
  [`PATCH ${EM}/campaigns/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emCampaigns, params.id), body) }),
  [`DELETE ${EM}/campaigns/:id`]: ({ state, params }) => drop(state.emCampaigns, params.id),
  [`GET ${EM}/campaigns/:id/estimate`]: ({ state, params }) => {
    const c = one(state.emCampaigns, params.id);
    const eligible = state.emContacts.filter(
      (p) => p.status === 'subscribed' && (!c.list_id || p.list_ids.includes(Number(c.list_id))),
    ).length;
    const blockers = eligible ? [] : [{ code: 'NO_RECIPIENTS', message: 'No subscribed contacts match this audience.' }];
    return {
      data: {
        campaign_id: c.id,
        status: c.status,
        audience: {
          eligible,
          held_back: 0,
          held: { unchecked: 0, risky: 0, unknown: 0 },
          suppressed: 1,
          scope: c.audience_scope,
          product_slug: 'harbor-cafe',
        },
        price: { recipients: eligible, credits: 1, amount_cents: 1 },
        sender: {
          mode: 'on_behalf',
          from: '"Harbor Cafe via Orkosi" <noreply@orkosi.app>',
          reply_to: 'harbor-cafe@orkosi.app',
          postal_address: 'Harbor Cafe',
          footer_language: 'en',
        },
        quota: { daily: 500, used_24h: 120, remaining: 380 },
        plan: { trial: false, required: false, own_email: null },
        site_url: 'https://harbor-cafe.orkosi.app',
        blockers,
        warnings: [],
        can_send: !blockers.length,
      },
    };
  },
  [`GET ${EM}/campaigns/:id/preview`]: ({ state, params }) => drawn(one(state.emCampaigns, params.id)),
  [`POST ${EM}/campaigns/:id/test`]: ({ body }) => ({ data: { ok: true, to: body.to, delivered: true, credits: 1 } }),
  [`POST ${EM}/campaigns/:id/send`]: ({ state, params, body }) => {
    const c = one(state.emCampaigns, params.id);
    if (c.subject === 'Refused')
      throw refuse(402, 'PLAN_REQUIRED', 'Your trial cannot send to more than 50 people. Choose a plan to send this campaign.');
    if (body.schedule_at) return { data: Object.assign(c, { status: 'scheduled', scheduled_at: body.schedule_at }) };
    return { data: Object.assign(c, { status: 'sending', recipients_total: 2, sent_count: 0, started_at: T }) };
  },
  [`POST ${EM}/campaigns/:id/cancel`]: ({ state, params }) => ({
    data: Object.assign(one(state.emCampaigns, params.id), { status: 'cancelled' }),
  }),
  [`GET ${EM}/campaigns/:id/stats`]: ({ state, params }) => {
    const c = one(state.emCampaigns, params.id);
    const sent = c.sent_count;
    return {
      data: {
        campaign_id: c.id,
        status: c.status,
        tracking: { reported: sent, missing: false, silent: false },
        pause_reason: c.pause_reason,
        last_error: c.last_error,
        warmup_state: null,
        warmup_until: null,
        held_back: 0,
        charged_credits: c.charged_credits,
        estimated_credits: 0,
        counts: {
          recipients: c.recipients_total,
          queued: c.recipients_total - sent,
          sending: 0,
          skipped: 0,
          unknown: 0,
          sent,
          failed: 0,
          suppressed: 0,
          delivered: Math.max(0, sent - 2),
          opened: Math.round(sent / 2),
          clicked: Math.round(sent / 8),
          bounced: sent ? 2 : 0,
          complained: 0,
          unsubscribed: sent ? 1 : 0,
          // (the opens and clicks in all, repeats included: services/email-marketing/campaigns.js opens_total, clicks_total)
          opens_total: Math.round(sent * 0.6),
          clicks_total: Math.round(sent * 0.16),
        },
        rates: { delivered_pct: 99.2, open_pct: 50, click_pct: 12.6, bounce_pct: 0.8, complaint_pct: 0, unsubscribe_pct: 0.4 },
      },
    };
  },
  [`GET ${EM}/campaigns/:id/recipients`]: ({ query }) => {
    const base = {
      status: 'sent',
      error: null,
      sent_at: EARLIER,
      delivered_at: EARLIER,
      opened_at: null,
      clicked_at: null,
      bounced_at: null,
      complained_at: null,
      bounce_type: null,
    };
    const rows = [
      { ...base, id: 1, email: 'marta@example.com', opened_at: EARLIER, clicked_at: EARLIER },
      { ...base, id: 2, email: 'joel@example.com' },
      { ...base, id: 3, email: 'nina@exampel.com', delivered_at: null, bounced_at: EARLIER, bounce_type: 'Permanent' },
    ];
    return page(
      rows.filter((r) => !query.status || r.status === query.status),
      query,
    );
  },

  // ── templates
  [`GET ${EM}/templates`]: ({ state, query }) => page(state.emTemplates, query, TEMPLATE_META),
  [`POST ${EM}/templates`]: ({ state, body }) => {
    const row = template(next(state.emTemplates), body.name, { ...body, description: null });
    state.emTemplates.unshift(row);
    return [201, { data: row }];
  },
  [`GET ${EM}/templates/starters`]: () => page(STARTERS),
  [`GET ${EM}/templates/starters/:key/preview`]: ({ params }) =>
    drawn({ ...STARTERS.find((s) => s.key === params.key), body_source: 'We are glad you are here.' }),
  [`POST ${EM}/templates/starters/:key/copy`]: ({ state, params }) => {
    const s = STARTERS.find((row) => row.key === params.key);
    const row = template(next(state.emTemplates), s.name, {
      subject: s.subject,
      category: s.category,
      origin: 'starter',
      starter_key: s.key,
    });
    state.emTemplates.unshift(row);
    return [201, { data: row }];
  },
  [`GET ${EM}/templates/generate`]: () => ({ data: { estimate_cents: 12, estimate_credits: 12 } }),
  [`POST ${EM}/templates/generate`]: ({ state, body }) => {
    const row = template(next(state.emTemplates), 'Winter invitation', { origin: 'ai', description: body.brief });
    state.emTemplates.unshift(row);
    return [201, { data: { template: row, credits: { debited_credits: 12 } } }];
  },
  [`POST ${EM}/templates/render`]: ({ body }) => drawn(body),
  [`POST ${EM}/templates/convert`]: () => ({ data: { body_format: 'markdown', body_source: 'Thank you for coming.' } }),
  [`POST ${EM}/templates/from-campaign`]: ({ state, body }) => {
    const c = one(state.emCampaigns, body.campaign_id);
    const row = template(next(state.emTemplates), c.name, { subject: c.subject, origin: 'campaign' });
    state.emTemplates.unshift(row);
    return [201, { data: row }];
  },
  [`POST ${EM}/templates/from-picture`]: ({ state, body }) => {
    const row = template(next(state.emTemplates), 'From a picture', {
      origin: 'picture',
      image_url: body.image_url,
      body_source: `# ${body.headline || ''}`,
    });
    state.emTemplates.unshift(row);
    return [201, { data: row }];
  },
  [`POST ${EM}/images`]: ({ files }) => [
    201,
    {
      data: {
        url: `https://media.example/${files[0].name}`,
        key: files[0].name,
        size_bytes: files[0].size,
        content_type: files[0].type,
        filename: files[0].name,
      },
    },
  ],
  [`GET ${EM}/templates/:id`]: ({ state, params }) => ({ data: one(state.emTemplates, params.id, 'Template not found') }),
  [`PATCH ${EM}/templates/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emTemplates, params.id), body) }),
  [`DELETE ${EM}/templates/:id`]: ({ state, params }) => drop(state.emTemplates, params.id),
  [`GET ${EM}/templates/:id/preview`]: ({ state, params }) => drawn(one(state.emTemplates, params.id)),
  [`POST ${EM}/templates/:id/duplicate`]: ({ state, params }) => {
    const row = { ...one(state.emTemplates, params.id), id: next(state.emTemplates) };
    row.name = `${row.name} (copy)`;
    state.emTemplates.unshift(row);
    return [201, { data: row }];
  },

  // ── sender
  [`GET ${EM}/sender`]: ({ state }) => senderOf(state),
  [`PUT ${EM}/sender`]: ({ state, body }) => {
    state.emSender = { ...(state.emSender || { status: 'pending', verify_state: 'requested' }), ...body };
    return senderOf(state);
  },
  [`DELETE ${EM}/sender`]: ({ state }) => {
    state.emSender = null;
    return { data: { deleted: true } };
  },
  [`POST ${EM}/sender/check`]: ({ state }) => senderOf(state),
  [`POST ${EM}/sender/reply-to/resend`]: ({ state }) => senderOf(state),
  [`GET ${EM}/sender/details`]: ({ state }) => ({
    data: {
      ...state.emDetails,
      languages: [
        { code: 'en', label: 'English' },
        { code: 'pt', label: 'Português' },
      ],
    },
  }),
  [`PUT ${EM}/sender/details`]: ({ state, body }) => ({ data: Object.assign(state.emDetails, body) }),
  'GET /domain-purchases': () => page([{ id: 7, domain: 'harborcoffee.example', status: 'registered', dns_ready: true }]),
  // (services/domains/purchase-email.js: the purchase's e-mail state, with the identity it made)
  'POST /domain-purchases/:id/email': ({ state, body }) => {
    state.emSender = { ...state.emSender, ...body, dns_managed: true, status: 'pending', verify_state: 'verifying' };
    return { data: { domain: 'harborcoffee.example', available: true, enabled: true, identity: senderOf(state).data.identity } };
  },

  // ── the product's mailbox
  [`GET ${BOX}/counts`]: ({ state }) => ({
    data: {
      inbox_unread: state.emThreads.filter((t) => t.in_inbox && t.unread).length,
      starred: 1,
      snoozed: state.emThreads.filter((t) => t.snoozed).length,
      spam_unread: 1,
      trash: 0,
      drafts: state.emDrafts.filter((d) => d.status === 'draft').length,
      scheduled: state.emDrafts.filter((d) => d.status === 'scheduled').length,
      labels: { 1: 1 },
      contact_form_unread: state.emLeads.filter((l) => l.unread).length,
    },
  }),
  [`GET ${BOX}/threads`]: ({ state, query }) =>
    page(
      state.emThreads.filter(
        (t) =>
          inFolder[query.folder || 'inbox'](t) &&
          (!query.label || t.label_ids.includes(Number(query.label))) &&
          (!query.q || `${t.subject} ${t.counterpart.name}`.toLowerCase().includes(query.q.toLowerCase())),
      ),
      query,
      { folder: query.folder, address: 'harbor-cafe@orkosi.app' },
    ),
  [`GET ${BOX}/threads/:id`]: ({ state, params }) => {
    const t = changeThread(one(state.emThreads, params.id, 'Conversation not found'), { read: true });
    return { data: { thread: t, messages: messagesOf(t) } };
  },
  [`GET ${BOX}/threads/:id/messages/:messageId/attachments/:index`]: () => file('application/pdf', 'invoice.pdf', '%PDF-1.4'),
  [`PATCH ${BOX}/threads/:id`]: ({ state, params, body }) => ({ data: changeThread(one(state.emThreads, params.id), body) }),
  [`POST ${BOX}/threads/batch`]: ({ state, body }) => ({ data: body.ids.map((id) => changeThread(one(state.emThreads, id), body.change)) }),
  [`POST ${BOX}/threads/delete`]: ({ state, body }) => {
    for (const id of body.ids) drop(state.emThreads, id);
    return { data: { deleted: body.ids.length } };
  },
  [`POST ${BOX}/folders/:folder/empty`]: ({ state, params }) => {
    state.emThreads = state.emThreads.filter((t) => !inFolder[params.folder](t));
    return { data: { deleted: 1 } };
  },
  [`GET ${BOX}/labels`]: ({ state }) => ({ data: state.emLabels }),
  [`POST ${BOX}/labels`]: ({ state, body }) => {
    const row = { id: next(state.emLabels), ...body };
    state.emLabels.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${BOX}/labels/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emLabels, params.id), body) }),
  [`DELETE ${BOX}/labels/:id`]: ({ state, params }) => drop(state.emLabels, params.id),
  [`GET ${BOX}/drafts`]: ({ state, query }) => ({
    data: state.emDrafts.filter((d) => (query.status === 'scheduled' ? d.status === 'scheduled' : d.status === 'draft')),
  }),
  [`POST ${BOX}/drafts`]: ({ state, body }) => {
    const t = body.thread_id && one(state.emThreads, body.thread_id);
    const lead = body.lead_id && one(state.emLeads, body.lead_id);
    const to =
      t && body.mode !== 'forward'
        ? [t.counterpart]
        : lead
          ? [lead.counterpart]
          : (body.to || []).map((address) => ({ name: '', address }));
    const row = {
      id: next(state.emDrafts),
      thread_id: body.thread_id || null,
      reply_to_message_id: body.reply_to_message_id || null,
      lead_id: body.lead_id || null,
      mode: body.mode || 'new',
      from_address: null,
      agent: null,
      to,
      cc: [],
      bcc: [],
      html: body.html || '',
      subject: body.subject || (t ? `${body.mode === 'forward' ? 'Fwd' : 'Re'}: ${t.subject}` : lead ? `Re: ${lead.subject}` : ''),
      text: body.text || '',
      attachments: [],
      status: 'draft',
      scheduled_at: null,
      error: null,
      updated_at: T,
    };
    state.emDrafts.push(row);
    return [201, { data: row }];
  },
  [`GET ${BOX}/drafts/:id`]: ({ state, params }) => ({ data: one(state.emDrafts, params.id, 'Draft not found') }),
  [`PUT ${BOX}/drafts/:id`]: ({ state, params, body }) => {
    const people = (list) => list.map((address) => ({ name: '', address }));
    const { to, cc, bcc, ...rest } = body;
    return {
      data: Object.assign(
        one(state.emDrafts, params.id),
        rest,
        to && { to: people(to) },
        cc && { cc: people(cc) },
        bcc && { bcc: people(bcc) },
      ),
    };
  },
  [`DELETE ${BOX}/drafts/:id`]: ({ state, params }) => drop(state.emDrafts, params.id),
  [`POST ${BOX}/drafts/:id/attachments`]: ({ state, params, files }) => {
    const d = one(state.emDrafts, params.id);
    d.attachments = [
      ...d.attachments,
      { index: d.attachments.length, filename: files[0].name, content_type: files[0].type, size: files[0].size },
    ];
    return { data: d };
  },
  [`DELETE ${BOX}/drafts/:id/attachments/:index`]: ({ state, params }) => {
    const d = one(state.emDrafts, params.id);
    d.attachments = d.attachments.filter((a) => String(a.index) !== params.index);
    return { data: d };
  },
  [`POST ${BOX}/drafts/:id/send`]: ({ state, params, body }) => {
    const d = one(state.emDrafts, params.id);
    if (body.at) return { data: { draft: Object.assign(d, { status: 'scheduled', scheduled_at: body.at }) } };
    if (d.to.some((p) => p.address.endsWith('@blocked.example')))
      throw refuse(409, 'RECIPIENT_SUPPRESSED', 'This address asked not to be written to.');
    drop(state.emDrafts, d.id);
    return {
      data: {
        thread: d.thread_id && one(state.emThreads, d.thread_id),
        to: d.to,
        suppressed: [],
        not_mailed: [],
        status: 'sent',
        credits: 1,
      },
    };
  },
  [`POST ${BOX}/drafts/:id/cancel`]: ({ state, params }) => ({
    data: Object.assign(one(state.emDrafts, params.id), { status: 'draft', scheduled_at: null }),
  }),
  [`GET ${BOX}/leads`]: ({ state, query }) => page(state.emLeads, query, { unread: 1, state: 'ready' }),
  [`GET ${BOX}/leads/:id`]: ({ state, params }) => ({ data: { ...one(state.emLeads, params.id), thread: null } }),
  [`PATCH ${BOX}/leads/:id`]: ({ state, params, body }) => ({
    data: Object.assign(
      one(state.emLeads, params.id),
      body.read !== undefined && { unread: !body.read },
      body.archived !== undefined && { archived: body.archived },
    ),
  }),
  [`GET ${BOX}/settings`]: ({ state }) => ({
    data: {
      address: 'harbor-cafe@orkosi.app',
      ...state.emBox,
      forward_effective: 'ana@harbor.test',
      can_manage: true,
      targets: [{ email: 'ana@harbor.test', name: 'Ana', role: 'owner' }],
    },
  }),
  [`PUT ${BOX}/settings`]: ({ state, body }) => ({ data: { address: 'harbor-cafe@orkosi.app', ...Object.assign(state.emBox, body) } }),
  [`GET ${BOX}/addresses`]: ({ state }) => ({
    data: {
      primary: 'harbor-cafe@orkosi.app',
      main: 'harbor-cafe@orkosi.app',
      addresses: state.emAddresses,
      own_domain: { enabled: true, off_reason: null, used: 1, limit: 2, unlimited: false, can_add: true, plan: 'Pro' },
      agents: [{ id: '00000000-0000-4000-8000-0000000000a1', name: 'Nova' }],
      can_manage: true,
      suggested: null,
    },
  }),
  [`POST ${BOX}/addresses`]: ({ state, body }) => {
    const row = { ...state.emAddresses[0], id: next(state.emAddresses), address: body.address };
    state.emAddresses.push(row);
    return [201, { data: { address: row, dns: [], missing: ['The MX record is not there yet.'] } }];
  },
  [`POST ${BOX}/addresses/agent-handle`]: ({ state, body }) => {
    const row = {
      ...state.emAddresses[0],
      id: next(state.emAddresses),
      kind: 'agent_handle',
      address: `harbor-cafe+${body.handle}@orkosi.app`,
      active: true,
      agent: { id: body.agent_id, name: 'Nova' },
    };
    state.emAddresses.push(row);
    return [201, { data: { address: row } }];
  },
  [`GET ${BOX}/addresses/:id/dns`]: ({ state, params }) => ({ data: { address: one(state.emAddresses, params.id), dns: [], missing: [] } }),
  [`POST ${BOX}/addresses/:id/check`]: ({ state, params }) => ({
    data: {
      address: one(state.emAddresses, params.id),
      dns: [
        {
          key: 'receiving',
          title: 'Receiving',
          level: 'required',
          summary: 'Mail to this domain comes to Orkosi.',
          note: null,
          records: [{ type: 'MX', name: 'harborcafe.example', value: 'mx.orkosi.example', priority: 10, found: false }],
        },
      ],
      missing: ['The MX record of harborcafe.example does not point here yet.'],
    },
  }),
  [`PATCH ${BOX}/addresses/:id`]: ({ state, params, body }) => ({
    data: { address: Object.assign(one(state.emAddresses, params.id), body) },
  }),
  [`DELETE ${BOX}/addresses/:id`]: ({ state, params }) => drop(state.emAddresses, params.id),

  // ── what the product sends itself
  // (routes/customer-apps/email.js sendingState: with the workspace's own provider the limits are that provider's,
  // the platform counts none, and both are null)
  'GET /customer-apps/:appId/email': ({ state }) => ({
    data: {
      config: state.emProvider
        ? {
            sender_email: state.emProvider.from_email || 'harbor-cafe@orkosi.app',
            recorded: true,
            sending_mode: 'own_provider',
            sending_ready: state.emProvider.enabled !== false,
            dkim_status: 'pending',
            spf_status: 'pending',
            verified: false,
            daily_send_limit: null,
            sends_today: null,
          }
        : {
            sender_email: 'harbor-cafe@orkosi.app',
            recorded: true,
            sending_mode: 'shared_domain',
            sending_ready: true,
            dkim_status: 'verified',
            spf_status: 'verified',
            verified: true,
            daily_send_limit: 500,
            sends_today: state.emSends.length,
          },
      templates: state.emOwnTemplates,
      sends: state.emSends,
    },
  }),
  'POST /customer-apps/:appId/email/provision': () => ({ data: { sender_email: 'harbor-cafe@orkosi.app' } }),
  'POST /customer-apps/:appId/email/templates': ({ state, body }) => {
    const row = { id: next(state.emOwnTemplates), created_at: T, body_html: null, ...body };
    state.emOwnTemplates.unshift(row);
    return [201, { data: row }];
  },
  'POST /customer-apps/:appId/email/send-test': ({ state, body }) => {
    if (body.to !== 'ana@harbor.test')
      throw refuse(
        403,
        'TEST_RECIPIENT_NOT_ALLOWED',
        'A test e-mail can only go to your own account address or to a member of this workspace.',
      );
    const row = {
      id: next(state.emSends),
      template_id: null,
      to_address: body.to,
      from_address: 'harbor-cafe@orkosi.app',
      subject: body.subject || 'Test e-mail',
      status: 'sent',
      ses_message_id: `0102018c-test-${next(state.emSends)}-000000`,
      body_html: body.body_html || '<p>Test</p>',
      error_message: null,
      sent_at: T,
      created_at: T,
    };
    state.emSends.unshift(row);
    // (the row with the sending's own answer beside it, routes/customer-apps/email.js send-test)
    return { data: { ...row, message_id: row.ses_message_id, provider: 'ses', error: null } };
  },
  [`GET ${EM}/transactional/connection`]: () => ({
    data: {
      state: 'sending',
      from: 'Harbor Cafe <harbor-cafe@orkosi.app>',
      address: 'harbor-cafe@orkosi.app',
      api_url: 'https://orkosi.com',
      send_path: '/api/platform/email/send',
      app_slug: 'harbor-cafe',
      scope: 'email:send',
      environments: [{ env: 'prod', hostname: 'harbor-cafe.orkosi.app', key: 'live' }],
      activity: { last_sent_at: T, sent_7d: 14, ready_made_7d: 9 },
      link_hosts: ['harbor-cafe.orkosi.app'],
      kit_widget: { state: 'installed', version: '1.4.0' },
    },
  }),
  [`GET ${EM}/transactional/templates`]: ({ state }) => ({
    data: [kitTemplate(state)],
    meta: {
      product: 'harbor-cafe',
      limits: { max_subject_chars: 150, max_intro_chars: 600 },
      language: 'en',
      can_edit: true,
      send_path: '/api/platform/email/send',
    },
  }),
  [`GET ${EM}/transactional/templates/:key/preview`]: ({ state, query }) => kitDrawn(state, query),
  [`POST ${EM}/transactional/templates/:key/preview`]: ({ state, body }) => kitDrawn(state, body),
  [`PUT ${EM}/transactional/templates/:key`]: ({ state, params, body }) => {
    Object.assign(state.emKit, body, { updated_at: new Date().toISOString() });
    return { data: { key: params.key, customisation: kitTemplate(state).customisation } };
  },
  [`DELETE ${EM}/transactional/templates/:key`]: ({ state }) => {
    state.emKit = {};
    return { data: { deleted: true } };
  },
  [`POST ${EM}/transactional/templates/:key/test`]: () => ({
    data: { to: 'ana@harbor.test', delivered: true, status: 'sent', credits: 1 },
  }),

  // ── prospects
  [`GET ${OUT}/overview`]: ({ state }) => ({
    // (a run sets `state.emOverviewDown` to see the screen with its figures refused: the views stay usable)
    ...(state.emOverviewDown ? refuseNow(503, 'UPSTREAM', 'The figures service did not answer.') : {}),
    data: {
      stats: {
        days: 30,
        by_status: { interested: 1 },
        total: state.emProspects.length,
        with_email: state.emProspects.filter((p) => p.email).length,
        awaiting_approval: state.emMessages.filter((m) => m.status === 'draft').length,
        scheduled: state.emMessages.filter((m) => m.status === 'approved').length,
        sent: 6,
        replied: 1,
      },
      limits: { max_daily_per_mailbox: 50, min_gap_seconds: 90, watcher_hour_utc: 6 },
      prices: [
        { key: 'outbound.discovery', label: 'Prospect search', usd: 0.25 },
        { key: 'outbound.email_lookup', label: 'Work e-mail lookup', usd: 0.1 },
        { key: 'outbound.sequence_draft', label: 'Outreach sequence', usd: 0.05 },
      ],
      paid_lookup: true,
      mailboxes: state.emMailboxes.length,
      signal_kinds: ['hiring', 'funding', 'competitor', 'pain', 'launch', 'lookalike'],
      company_sizes: ['1-10', '11-50', '51-200', '201-1000', '1001+'],
      mailbox_presets: [
        {
          id: 'google',
          label: 'Google Workspace',
          smtp_host: 'smtp.gmail.com',
          smtp_port: 465,
          imap_host: 'imap.gmail.com',
          imap_port: 993,
          password_help: 'An app password of your Google account.',
          help_url: 'https://support.google.com/accounts/answer/185833',
        },
      ],
    },
  }),
  [`GET ${OUT}/profiles`]: ({ state }) => page(state.emProfiles),
  [`POST ${OUT}/profiles`]: ({ state, body }) => {
    const { name, summary, product_slug, ...b2b } = body;
    const row = { ...state.emProfiles[0], id: next(state.emProfiles), name, summary, product_slug, b2b, prospects: 0 };
    state.emProfiles.push(row);
    return [201, { data: row }];
  },
  [`PUT ${OUT}/profiles/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emProfiles, params.id), { b2b: body }) }),
  [`DELETE ${OUT}/profiles/:id`]: ({ state, params }) => drop(state.emProfiles, params.id),
  [`PUT ${OUT}/profiles/:id/watcher`]: ({ state, params, body }) => ({
    data: Object.assign(one(state.emProfiles, params.id).watcher, body),
  }),
  [`POST ${OUT}/profiles/:id/find`]: ({ state }) => {
    state.emProspects.unshift(prospect(next(state.emProspects), 'Lea Strand', 'Strand Hotel'));
    return { data: { added: 1, updated: 0, read: 8 } };
  },
  [`GET ${OUT}/prospects`]: ({ state, query }) =>
    page(
      state.emProspects.filter(
        (p) =>
          (!query.q || `${p.full_name} ${p.company_name}`.toLowerCase().includes(query.q.toLowerCase())) &&
          (!query.status || p.status === query.status) &&
          (!query.has_email || p.email),
      ),
      query,
    ),
  [`POST ${OUT}/prospects`]: ({ state, body }) => {
    const row = prospect(next(state.emProspects), body.full_name || null, body.company_name || '', {
      ...body,
      source: 'manual',
      latest_signal_kind: null,
      latest_signal: null,
    });
    state.emProspects.unshift(row);
    return [201, { data: row }];
  },
  [`GET ${OUT}/prospects/:id`]: ({ state, params }) => ({
    data: {
      ...one(state.emProspects, params.id),
      signals: [
        {
          id: 1,
          kind: 'hiring',
          title: 'Breakfast cook wanted',
          summary: 'The hotel advertises for a breakfast cook.',
          url: 'https://jobs.example/cook',
        },
      ],
      messages: state.emMessages.filter((m) => String(m.prospect_id) === params.id),
    },
  }),
  [`PATCH ${OUT}/prospects/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emProspects, params.id), body) }),
  [`DELETE ${OUT}/prospects/:id`]: ({ state, params }) => drop(state.emProspects, params.id),
  [`POST ${OUT}/prospects/:id/enrich`]: ({ state, params }) => {
    const p = Object.assign(one(state.emProspects, params.id), {
      email: 'rita@hotelfarol.example',
      email_status: 'valid',
      email_source: 'website',
    });
    return { data: { prospect: p, outcome: 'found', paid_lookup: 'not_needed', charged_cents: 0 } };
  },
  [`PUT ${OUT}/prospects/:id/reach`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emProspects, params.id), body) }),
  [`GET ${OUT}/sequences`]: ({ state }) => page(state.emSequences),
  [`POST ${OUT}/sequences`]: ({ state, body }) => {
    const row = { ...state.emSequences[0], ...body, id: next(state.emSequences), status: 'draft', counts: {} };
    state.emSequences.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${OUT}/sequences/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emSequences, params.id), body) }),
  [`POST ${OUT}/sequences/:id/enroll`]: ({ state, body }) => {
    const out = { enrolled: 0, skipped: [] };
    for (const id of body.prospect_ids) {
      if (one(state.emProspects, id).email) out.enrolled += 1;
      else out.skipped.push({ prospect_id: id, reason: 'no_email' });
    }
    return { data: out };
  },
  [`GET ${OUT}/messages`]: ({ state, query }) =>
    page(
      state.emMessages.filter((m) => !query.status || m.status === query.status),
      query,
    ),
  [`PATCH ${OUT}/messages/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emMessages, params.id), body) }),
  [`POST ${OUT}/messages/decide`]: ({ state, body }) => {
    for (const id of body.ids) one(state.emMessages, id).status = { approve: 'approved', unapprove: 'draft', skip: 'skipped' }[body.action];
    return { data: { changed: body.ids.length } };
  },
  [`GET ${OUT}/lists`]: ({ state }) => page(state.emOutLists),
  [`POST ${OUT}/lists`]: ({ state, body }) => {
    const row = { ...body, id: next(state.emOutLists), prospects: 0, with_email: 0, with_profile: 0, with_phone: 0 };
    state.emOutLists.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${OUT}/lists/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emOutLists, params.id), body) }),
  [`DELETE ${OUT}/lists/:id`]: ({ state, params }) => drop(state.emOutLists, params.id),
  [`POST ${OUT}/lists/:id/import`]: ({ state, params, body }) => {
    const n = body.csv.split(/\r?\n/).filter(Boolean).length - 1;
    one(state.emOutLists, params.id).prospects += n;
    return {
      data: {
        added: n,
        already: 0,
        suppressed: 0,
        invalid: 0,
        errors: [],
        truncated: false,
        max_rows: 5000,
        columns: [{ heading: 'E-mail', field: 'email' }],
      },
    };
  },
  [`GET ${OUT}/country-rules`]: () =>
    page([
      {
        country: 'NO',
        name: 'Norway',
        email_company: 'allowed',
        email_person: 'consent',
        conditions: 'Say who you are and how to stop.',
        source: null,
      },
      { country: 'PT', name: 'Portugal', email_company: 'allowed', email_person: 'consent', conditions: null, source: null },
      { country: 'ZZ', name: 'Every other country', email_company: 'blocked', email_person: 'blocked', conditions: null, source: null },
    ]),
  [`GET ${OUT}/todo-plans`]: ({ state }) => page(state.emPlans, {}, { max_steps: 5, per_day_default: 20, per_day_max: 100 }),
  [`POST ${OUT}/todo-plans`]: ({ state, body }) => {
    const row = { ...body, id: next(state.emPlans), status: 'active', counts: { people: 0, open: 0, done: 0, answered: 0 } };
    state.emPlans.push(row);
    return [201, { data: row }];
  },
  [`PATCH ${OUT}/todo-plans/:id`]: ({ state, params, body }) => ({ data: Object.assign(one(state.emPlans, params.id), body) }),
  [`POST ${OUT}/todo-plans/:id/prospects`]: ({ body }) => ({
    data: { added: body.prospect_ids?.length || 3, first_due: T, last_due: T, per_day: 20, skipped_counts: {} },
  }),
  [`GET ${OUT}/todos`]: ({ state, query }) => page(state.emTodos, query),
  [`POST ${OUT}/todos/:id/act`]: ({ state, params, body }) => {
    drop(state.emTodos, params.id);
    return { data: { action: body.action, next: null } };
  },
  [`GET ${OUT}/mailboxes`]: ({ state }) => page(state.emMailboxes),
  [`POST ${OUT}/mailboxes`]: ({ state, body }) => {
    if (body.password === 'wrong') throw refuse(400, 'BAD_SMTP', 'The mail server did not accept this address and password.');
    const row = {
      id: next(state.emMailboxes),
      email: body.email,
      sender_name: body.sender_name || null,
      status: 'active',
      carrier: 'own_server',
      sent_today: 0,
    };
    state.emMailboxes.push(row);
    return [201, { data: row }];
  },
  [`POST ${OUT}/mailboxes/product`]: ({ state }) => {
    const row = {
      id: next(state.emMailboxes),
      email: 'harbor-cafe@orkosi.app',
      sender_name: 'Harbor Cafe',
      status: 'active',
      carrier: 'product',
      sent_today: 0,
    };
    state.emMailboxes.push(row);
    return [201, { data: row }];
  },
  [`POST ${OUT}/mailboxes/:id/verify`]: ({ state, params }) => ({
    data: { ...one(state.emMailboxes, params.id), checks: { sending: { ok: true, message: 'ok' }, reading: { ok: true, message: 'ok' } } },
  }),
  [`DELETE ${OUT}/mailboxes/:id`]: ({ state, params }) => drop(state.emMailboxes, params.id),
  [`GET ${OUT}/suppressions`]: ({ state, query }) => page(state.emBlocked, query),
  [`POST ${OUT}/suppressions`]: ({ state, body }) => {
    const row = {
      id: next(state.emBlocked),
      value: body.value,
      kind: body.value.includes('@') ? 'email' : 'domain',
      reason: 'manual',
      created_at: T,
    };
    state.emBlocked.unshift(row);
    return [201, { data: row }];
  },
  [`DELETE ${OUT}/suppressions/:id`]: ({ state, params }) => drop(state.emBlocked, params.id),

  // ── the workspace's own provider: what is kept of a key is its mask
  'GET /settings/email': ({ state }) => providerOf(state),
  'PUT /settings/email': ({ state, body }) => {
    const { credentials = {}, ...rest } = body;
    const mask = Object.fromEntries(
      Object.entries(credentials)
        .filter(([k]) => !/secret|password/.test(k))
        .map(([k, v]) => [k, k === 'api_key' ? `••••${String(v).slice(-4)}` : v]),
    );
    state.emProvider = {
      enabled: true,
      verified_at: null,
      last_test_at: null,
      last_test_ok: null,
      last_error: null,
      ...rest,
      credentials: { ...state.emProvider?.credentials, ...mask },
    };
    return [201, { data: { config: state.emProvider } }];
  },
  'PATCH /settings/email': ({ state, body }) => ({ data: { config: Object.assign(state.emProvider, body) } }),
  'DELETE /settings/email': ({ state }) => {
    state.emProvider = null;
    return { data: { removed: true } };
  },
  'POST /settings/email/test': ({ state }) => {
    Object.assign(state.emProvider, { last_test_at: T, last_test_ok: false, last_error: 'The provider refused the key.' });
    return [502, { data: { ok: false, error: 'The provider refused the key.', to: 'ana@harbor.test' } }];
  },
  'POST /settings/email/verify-domain': () => ({ data: { domain: 'harborcafe.example', verified: false, dnsRecords: [], note: '' } }),
};
