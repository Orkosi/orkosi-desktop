/**
 * api/comms.mjs — Communications, the conversations of the business: the chats of its site, the messages of its form,
 * its CRM, the help it publishes, the social inbox and the social posts. Phone, WhatsApp and iMessage are in
 * comms-numbers.mjs, Bookings in comms-bookings.mjs. Shapes read from the real routes and the website's own tests.
 */
import { refuse, file } from './index.mjs';

const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const ahead = (minutes) => new Date(Date.now() + minutes * 60000).toISOString();
const dayAt = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
export const page = (rows, meta = {}, query = {}) => {
  const limit = Number(query.limit || 50);
  const offset = Number(query.offset || 0);
  const total = rows.length;
  return {
    data: rows.slice(offset, offset + limit),
    page: { limit, offset, total, has_more: offset + limit < total },
    meta: { total, ...meta },
  };
};
export const one = (rows, id, what = 'This') => {
  const found = rows.find((r) => String(r.id) === String(id));
  if (!found) throw refuse(404, 'NOT_FOUND', `${what} was not found`);
  return found;
};
let last = 900;
export const nextId = () => (last += 1);
export const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// ── chats of the site ──
const chat = (id, extra) => ({
  id,
  subject: null,
  source: 'messenger',
  status: 'open',
  handled_by: 'human',
  assignee_user_id: null,
  assignee_name: null,
  visitor_email: null,
  visitor_name: null,
  page_url: 'https://harbor-cafe.orkosi.app/menu',
  page_title: 'Menu',
  unread_count: 0,
  message_count: 2,
  last_message_at: ago(6),
  created_at: ago(60),
  snoozed_until: null,
  visitor_read_at: null,
  visitor_last_seen_at: ago(2),
  visitor_pages: [
    { url: 'https://harbor-cafe.orkosi.app/', title: 'Harbor Cafe', at: ago(12) },
    { url: 'https://harbor-cafe.orkosi.app/menu', title: 'Menu', at: ago(8) },
  ],
  visitor_locale: 'en-GB',
  visitor_timezone: 'Europe/Lisbon',
  visitor_verified_at: null,
  visitor_email_verified: false,
  last_author: 'visitor',
  visitor_typing: false,
  visitor_online: false,
  ...extra,
});
const said = (id, author, body, minutes, extra = {}) => ({
  id,
  author,
  author_name: author === 'owner' ? 'Ana' : null,
  body,
  attachments: [],
  sent_at: ago(minutes),
  ...extra,
});

// ── CRM ──
const STAGES = ['New', 'Talking', 'Offer sent'].map((name, position) => ({ id: position + 1, name, position }));
const OWNER = { id: 77, name: 'Ana' };
const deal = (id, title, stage, amount, extra = {}) => ({
  id,
  title,
  account: { id: 1, name: 'Tide Hotel' },
  person: { id: 1, name: 'Marta Reis', email: 'marta@tide-hotel.test' },
  amount,
  currency: 'EUR',
  pipeline_id: 1,
  stage,
  expected_close_on: dayAt(12),
  status: 'open',
  lost_reason: null,
  closed_at: null,
  owner: OWNER,
  source: 'manual',
  custom: {},
  ...extra,
});

// ── the social inbox ──
const caps = (over = {}) => ({
  dm: true,
  comments: false,
  reviews: false,
  moderate: false,
  like: false,
  attachments: true,
  window_hours: null,
  templates: false,
  start_conversation: false,
  private_reply: false,
  reactions: [],
  ...over,
});
const thread = (id, channel, kind, contact, preview, extra = {}) => ({
  id,
  channel,
  kind,
  title: contact,
  external_id: `x${id}`,
  context: null,
  status: 'open',
  labels: [],
  unread_count: 0,
  last_message_at: ago(id * 7),
  last_message_preview: preview,
  last_direction: 'inbound',
  contact_name: contact,
  contact: { id, display_name: contact },
  channel_id: null,
  account_id: 11,
  agent_draft: null,
  can_reply: true,
  window_open: true,
  window_hours: null,
  human_agent_open: false,
  ...extra,
});
const words = (id, thread_id, direction, author_name, body, minutes, extra = {}) => ({
  id,
  thread_id,
  direction,
  author_name,
  body,
  attachments: [],
  status: direction === 'outbound' ? 'sent' : 'received',
  error: null,
  created_at: ago(minutes),
  hidden: false,
  deleted: false,
  liked: false,
  ...extra,
});
const post = (id, status, content, extra = {}) => ({
  id,
  product_slug: 'harbor-cafe',
  status,
  content,
  hashtags: ['harborcafe'],
  link_url: null,
  first_comment: null,
  media: [],
  platforms: ['instagram'],
  targets: [
    { id: id * 10, account_id: 11, platform: 'instagram', account_handle: 'harborcafe', status: 'pending', error: null, permalink: null },
  ],
  tags: [],
  scheduled_at: null,
  published_at: null,
  repeat_every_days: null,
  approval_status: null,
  created_at: ago(1500),
  error: null,
  ...extra,
});

export const seed = () => ({
  cmChats: [
    chat('c1', {
      visitor_name: 'Marta Reis',
      visitor_email: 'marta@tide-hotel.test',
      unread_count: 1,
      visitor_online: true,
      last_body: 'Do you have a table for eight on Friday?',
    }),
    chat('c2', {
      visitor_email: 'joel@example.test',
      last_author: 'ai',
      handled_by: 'ai',
      last_body: 'We open at eight.',
      last_message_at: ago(140),
    }),
    chat('c3', { status: 'closed', visitor_name: 'Ines', last_body: 'Thank you!', last_author: 'visitor', last_message_at: ago(4000) }),
  ],
  cmSaid: {
    c1: [
      said('m1', 'visitor', 'Hello! <b>Lovely</b> menu.', 9),
      said('m2', 'visitor', 'Do you have a table for eight on Friday?', 6, {
        attachments: [{ id: 'f1', name: 'table.png', type: 'image/png', size: 2048 }],
      }),
    ],
    c2: [said('m3', 'visitor', 'When do you open?', 141), said('m4', 'ai', 'We open at eight.', 140)],
    c3: [said('m5', 'visitor', 'Thank you!', 4000)],
  },
  cmCanned: [{ id: 'k1', title: 'Opening hours', shortcut: 'hours', body: 'We are open every day from 8 to 18.' }],
  cmLeads: [
    {
      id: 'l1',
      name: 'Joana Pires',
      email: 'joana@pires.test',
      phone: '+351 900 000 111',
      subject: 'A birthday',
      message: 'Can we have the upper floor on the 14th?\nWe are 20 people.',
      status: 'new',
      unread: true,
      source_path: '/contact',
      created_at: ago(50),
      read_at: null,
      unreadable: [],
    },
    {
      id: 'l2',
      name: 'Tom Hale',
      email: 'tom@hale.test',
      phone: null,
      subject: null,
      message: 'Do you sell your beans?',
      status: 'replied',
      unread: false,
      source_path: '/',
      created_at: ago(3000),
      read_at: ago(2900),
      unreadable: [],
    },
  ],
  cmHelp: {
    collections: [{ id: 'h1', title: 'Visiting', slug: 'visiting', description: 'Hours, tables, parking', sort_order: 0 }],
    articles: [
      {
        id: 'a1',
        collection_id: 'h1',
        title: 'Can I bring my dog?',
        slug: 'dogs',
        body_md: 'Yes, **on the terrace**.',
        published: true,
        sort_order: 0,
        helpful_yes: 9,
        helpful_no: 1,
      },
      {
        id: 'a2',
        collection_id: null,
        title: 'Gift cards',
        slug: 'gift-cards',
        body_md: 'Ask at the counter.',
        published: false,
        sort_order: 1,
        helpful_yes: 0,
        helpful_no: 0,
      },
    ],
  },
  cmDeals: [
    deal(1, 'Breakfast for the Tide Hotel', 1, 1800),
    deal(2, 'Office coffee, Quay Street', 2, 240, { account: null, person: { id: 2, name: 'Tom Hale', email: 'tom@hale.test' } }),
    deal(3, 'Wedding brunch', 3, 950, { account: null, person: null, expected_close_on: null }),
  ],
  cmAccounts: [
    {
      id: 1,
      name: 'Tide Hotel',
      website: 'https://tide-hotel.test',
      notes: 'Six floors, two buildings.',
      owner: OWNER,
      custom: {},
      open_deals: 1,
      relationships: [],
    },
  ],
  cmPeople: [
    {
      id: 1,
      contact_id: 1,
      name: 'Marta Reis',
      email: 'marta@tide-hotel.test',
      phone: '+351 900 000 222',
      company: 'Tide Hotel',
      contact_status: 'subscribed',
      owner: OWNER,
      custom: {},
      open_deals: 1,
      added_at: ago(9000),
      relationships: [],
    },
    {
      id: 2,
      contact_id: 2,
      name: 'Tom Hale',
      email: 'tom@hale.test',
      phone: null,
      company: null,
      contact_status: 'not_subscribed',
      owner: null,
      custom: {},
      open_deals: 1,
      added_at: ago(7000),
      relationships: [],
    },
  ],
  cmPromises: [
    {
      id: 1,
      title: 'Send the price list',
      record: { type: 'deal', id: 1, label: 'Breakfast for the Tide Hotel' },
      due_on: dayAt(-1),
      status: 'open',
      state: 'overdue',
      days_overdue: 1,
      owner: OWNER,
    },
    {
      id: 2,
      title: 'Call about the dates',
      record: { type: 'deal', id: 3, label: 'Wedding brunch' },
      due_on: dayAt(0),
      status: 'open',
      state: 'due_today',
      days_overdue: 0,
      owner: OWNER,
    },
  ],
  cmFields: [{ id: 1, record_type: 'deal', key: 'guests', label: 'Guests', type: 'number', options: [], position: 0, archived: false }],
  cmStages: STAGES,
  cmThreads: [
    thread(1, 'instagram', 'dm', 'Rosa Lima', 'Is the terrace open today?', { unread_count: 1 }),
    thread(2, 'google_business', 'review', 'Peter W.', 'Best coffee on the quay.', { context: { rating: 5 } }),
    thread(3, 'instagram', 'comment', 'coffee.walks', 'What beans are these?', {
      context: { url: 'https://instagram.test/p/1', excerpt: 'New beans this week' },
    }),
    thread(4, 'sms', 'dm', '+351 900 000 333', 'Running ten minutes late', {
      channel_id: 62,
      account_id: null,
      contact: null,
      contact_name: null,
      title: '+351 900 000 333',
    }),
  ],
  cmWords: [
    words(1, 1, 'inbound', 'Rosa Lima', 'Hi there', 9),
    words(2, 1, 'inbound', 'Rosa Lima', 'Is the terrace open today?', 7),
    words(3, 2, 'inbound', 'Peter W.', 'Best coffee on the quay.', 14),
    words(4, 3, 'inbound', 'coffee.walks', 'What beans are these?', 21),
    words(5, 4, 'inbound', null, 'Running ten minutes late', 28),
  ],
  cmContacts: [
    {
      id: 1,
      display_name: 'Rosa Lima',
      email: null,
      phone: null,
      company: null,
      notes: null,
      tags: ['regular'],
      opted_out: false,
      identities: [{ id: 1, channel: 'instagram', external_id: 'rosa.lima', address: 'rosa.lima' }],
      last_seen_at: ago(7),
      created_at: ago(5000),
    },
  ],
  cmRules: [
    {
      id: 1,
      name: 'Say hello',
      trigger_type: 'keyword',
      trigger_config: { keywords: ['menu'], match: 'contains', channels: ['instagram'] },
      steps: [{ type: 'send_message', body: 'Here is the menu.' }],
      limits: {},
      enabled: true,
      runs_count: 4,
      last_run_at: ago(700),
    },
  ],
  cmBroadcasts: [
    {
      id: 1,
      name: 'Terrace is open',
      channel_id: 62,
      channel_kind: 'sms',
      channel_address: '+351 210 000 000',
      audience: { tags: [] },
      body: 'The terrace is open again. Reply STOP to stop.',
      template: null,
      status: 'draft',
      scheduled_at: null,
      total_count: 0,
      sent_count: 0,
      failed_count: 0,
      skipped_count: 0,
      last_error: null,
      created_at: ago(300),
    },
  ],
  cmGuard: {
    enabled: true,
    scope: 'all',
    hide_links: true,
    hide_phones: false,
    hide_emails: false,
    keywords: ['spam'],
    ai_enabled: false,
    ai_categories: [],
    hold_all: false,
    notify: false,
  },
  cmGuardLog: [
    {
      id: 1,
      message_id: 4,
      thread_id: 3,
      network: 'instagram',
      where: 'post',
      post_title: 'New beans this week',
      text: 'Win a phone at http://win.test',
      reader: 'rules',
      reason: 'link',
      detail: 'win.test',
      verdict: 'hidden',
      state: 'hidden',
      hide_error: null,
      commented_at: ago(500),
      at: ago(499),
    },
  ],
  cmPosts: [
    post(1, 'scheduled', 'New beans this week, from Huila.\nCome and try them.', { scheduled_at: ahead(1500) }),
    post(2, 'published', 'The terrace is open again', {
      published_at: ago(2900),
      targets: [
        {
          id: 20,
          account_id: 11,
          platform: 'instagram',
          account_handle: 'harborcafe',
          status: 'published',
          error: null,
          permalink: 'https://instagram.test/p/2',
          metrics: {
            date: dayAt(0),
            fetched_at: ago(50),
            impressions: 1840,
            reach: 1500,
            likes: 96,
            comments: 7,
            shares: 4,
            clicks: 12,
            saves: 3,
            video_views: null,
            engagement_rate: 6.5,
            engagement: 110,
          },
          metrics_unsupported: null,
          followup_status: 'failed',
          followup_state: { first_comment: { status: 'failed', error: 'Instagram refused the comment: too many links.' }, parts: [] },
          followup_next_attempt_at: null,
        },
      ],
      first_comment: 'Book a table at https://harbor.cafe/book',
    }),
    post(3, 'draft', 'Quiet mornings'),
  ],
  cmMentions: [
    {
      id: 1,
      platform: 'x',
      author: 'Quay Walks',
      author_name: 'Quay Walks',
      author_handle: 'quaywalks',
      text: 'Harbor Cafe has the best view in town.',
      url: 'https://x.test/1',
      sentiment: 'positive',
      matched_term: 'Harbor Cafe',
      status: 'new',
      is_read: false,
      published_at: ago(800),
      created_at: ago(790),
    },
    {
      id: 2,
      platform: 'instagram',
      author: 'tiago.eats',
      author_name: null,
      author_handle: 'tiago.eats',
      text: 'The flat white at @harborcafe was lukewarm today.',
      url: 'https://instagram.test/p/9',
      sentiment: 'negative',
      matched_term: '@harborcafe',
      status: 'new',
      is_read: true,
      published_at: ago(3000),
      created_at: ago(2990),
    },
  ],
  cmSignatures: [],
  cmAccountSets: [],
  cmTags: [{ id: 1, name: 'Beans', color: 'blue', post_count: 1 }],
  cmFeeds: [],
  cmPilot: { enabled: false, mode: 'approve', posts_per_day: null, account_ids: null },
  cmTimes: {
    product_slug: 'harbor-cafe',
    timezone: 'Europe/Lisbon',
    slots: [{ weekday: 1, time: '09:00' }],
    updated_at: '2026-12-01T09:00:00Z',
    inherited: true,
  },
});

// ── the routes ──
const A = '/customer-apps/:id';
const CHAT = `${A}/user-chats`;
const LEADS = `${A}/leads`;
const HELP = `${A}/user-chats/help`;
const CRM = `${A}/crm`;
const IN = '/marketing/inbox';
const SO = '/marketing/social';

/** The plain list of a kind with its make, change and delete: `key` is where it is kept. */
export const crud = (path, key, { make = (b) => b, what, meta } = {}) => ({
  [`GET ${path}`]: ({ state, query }) => page(state[key], meta, query),
  [`POST ${path}`]: ({ state, body }) => {
    const made = { id: nextId(), created_at: ago(0), ...make(body, state) };
    state[key].push(made);
    return [201, { data: made }];
  },
  [`PATCH ${path}/:row`]: ({ state, params, body }) => ({ data: Object.assign(one(state[key], params.row, what), body) }),
  [`DELETE ${path}/:row`]: ({ state, params }) => {
    one(state[key], params.row, what);
    state[key] = state[key].filter((r) => String(r.id) !== params.row);
    return { data: { deleted: true } };
  },
});

const convo = (state, id) => ({ conversation: one(state.cmChats, id, 'This chat'), messages: state.cmSaid[id] || [] });
const addSaid =
  (author) =>
  ({ state, params, body }) => {
    const c = one(state.cmChats, params.chat, 'This chat');
    if (author === 'owner' && c.status === 'closed') throw refuse(409, 'CHAT_CLOSED', 'This chat is closed. Open it again to reply.');
    const m = said(`m${nextId()}`, author, body.body, 0, { attachments: [] });
    state.cmSaid[params.chat].push(m);
    Object.assign(c, { last_body: body.body, last_author: author, last_message_at: m.sent_at });
    return [201, { data: m }];
  };
const board = (state) => {
  const open = state.cmDeals.filter((d) => d.status === 'open');
  const value = (list) => (list.length ? [{ currency: 'EUR', amount: list.reduce((n, d) => n + Number(d.amount || 0), 0) }] : []);
  return {
    pipeline: { id: 1, name: 'Sales', is_default: true, stages: state.cmStages },
    month: dayAt(0).slice(0, 7),
    columns: state.cmStages.map((stage) => {
      const deals = open.filter((d) => d.stage === stage.id).map((d) => ({ ...d, stage }));
      return { stage, count: deals.length, without_amount: deals.filter((d) => !d.amount).length, value: value(deals), deals };
    }),
    open: { count: open.length, value: value(open) },
    won_this_month: {
      count: state.cmDeals.filter((d) => d.status === 'won').length,
      value: value(state.cmDeals.filter((d) => d.status === 'won')),
    },
    lost_this_month: { count: state.cmDeals.filter((d) => d.status === 'lost').length, value: [] },
    cards_capped: false,
  };
};
const dealOut = (state, d) => ({ ...d, stage: state.cmStages.find((s) => s.id === d.stage) });
const promised = (state, body) => ({
  status: 'open',
  state: 'upcoming',
  days_overdue: 0,
  owner: OWNER,
  record: { type: body.record_type, id: body.record_id, label: 'This record' },
  ...body,
});
const audienceText = (b) => ({
  status: 'draft',
  channel_kind: 'sms',
  channel_address: '+351 210 000 000',
  total_count: 0,
  sent_count: 0,
  failed_count: 0,
  skipped_count: 0,
  last_error: null,
  scheduled_at: null,
  ...b,
});

/** The autopilot as GET /autopilot answers it (services/marketing/social-autopilot-settings.js getState). */
export const pilotState = (state) => {
  const s = state.cmPilot;
  const perDay = s.posts_per_day || 1;
  return {
    settings: s,
    platform_enabled: true,
    limits: {
      posts_per_day: perDay,
      default_posts_per_day: 1,
      max_posts_per_day: 3,
      max_per_account_per_day: 1,
      queue_ahead_days: 3,
      tick_minutes: 15,
    },
    plan: { tier: 'pro', tier_name: 'Pro', plan_active: true, monthly_limit: 30, included: true },
    usage: { today: 0, remaining_today: perDay, this_month: 4, remaining_this_month: 26, waiting: 0, timezone: 'Europe/Lisbon' },
    accounts_scope: s.account_ids ? 'chosen' : 'all',
    accounts: [
      {
        id: 11,
        network: 'instagram',
        handle: 'harborcafe',
        name: 'Harbor Cafe',
        status: 'active',
        chosen: !s.account_ids || s.account_ids.includes(11),
        left_out: null,
        posts_today: 0,
      },
    ],
    next_post: s.enabled ? { scheduled_at: ahead(900), networks: ['instagram'], waiting_for_approval: s.mode !== 'publish' } : null,
    paused: null,
    last_run_at: ago(40),
    last_post_at: ago(2900),
    turned_on_by: null,
    prices: { caption_cents: 2, publish_cents: 1 },
    dry_run: false,
  };
};

export const routes = {
  // chats
  [`GET ${CHAT}`]: ({ state, query }) => {
    const all = state.cmChats;
    const rows = all.filter(
      (c) =>
        (!query.status || query.status === 'all' || c.status === query.status) &&
        (!query.q || `${c.visitor_name} ${c.last_body}`.toLowerCase().includes(query.q.toLowerCase())),
    );
    const n = (s) => all.filter((c) => c.status === s).length;
    return page(
      rows,
      { counts: { open: n('open'), snoozed: n('snoozed'), closed: n('closed'), unread: all.filter((c) => c.unread_count).length } },
      query,
    );
  },
  [`GET ${CHAT}/canned`]: ({ state }) => page(state.cmCanned),
  [`POST ${CHAT}/canned`]: ({ state, body }) => {
    const made = { id: `k${nextId()}`, ...body };
    state.cmCanned.push(made);
    return [201, { data: made }];
  },
  [`DELETE ${CHAT}/canned/:row`]: ({ state, params }) => {
    state.cmCanned = state.cmCanned.filter((r) => r.id !== params.row);
    return { data: { deleted: true } };
  },
  [`GET ${CHAT}/files/:file`]: () => file('image/png', 'table.png', PIXEL),
  [`GET ${CHAT}/:chat`]: ({ state, params }) => {
    const out = convo(state, params.chat);
    out.conversation.unread_count = 0;
    return { data: out };
  },
  [`PATCH ${CHAT}/:chat`]: ({ state, params, body }) => {
    const c = Object.assign(one(state.cmChats, params.chat, 'This chat'), body);
    if ('assignee_user_id' in body) c.assignee_name = body.assignee_user_id ? 'Ana' : null;
    return { data: c };
  },
  [`POST ${CHAT}/:chat/reply`]: addSaid('owner'),
  [`POST ${CHAT}/:chat/note`]: addSaid('note'),
  [`POST ${CHAT}/:chat/typing`]: () => ({ data: { ok: true } }),
  [`POST ${CHAT}/:chat/draft`]: () => ({
    data: {
      draft: 'Yes, we can hold a table for eight on Friday. What time suits you?',
      sources: [{ title: 'Can I bring my dog?' }],
      reason: null,
    },
  }),
  [`GET ${CHAT}/:chat/stripe`]: () => ({ data: { connected: false, matched: false, reason: 'not_connected' } }),
  [`GET ${A}/team`]: () => ({ data: [{ id: 1, user_id: 77, role: 'owner', email: 'ana@harbor.test', name: 'Ana' }] }),

  // leads
  [`GET ${LEADS}`]: ({ state, query }) =>
    page(
      state.cmLeads.filter(
        (l) =>
          (!query.status || l.status === query.status) &&
          (!query.q || `${l.name} ${l.message}`.toLowerCase().includes(query.q.toLowerCase())),
      ),
      { unread: state.cmLeads.filter((l) => l.unread).length, state: 'ok', can_delete: true, form_refuses: false, source: 'site' },
      query,
    ),
  [`GET ${LEADS}/export`]: () => file('text/csv', 'leads.csv', 'name,email\nJoana Pires,joana@pires.test\n'),
  [`PATCH ${LEADS}/:row`]: ({ state, params, body }) => {
    const l = one(state.cmLeads, params.row, 'This message');
    if ('read' in body) Object.assign(l, { unread: !body.read, read_at: body.read ? ago(0) : null });
    if (body.status) l.status = body.status;
    return { data: l };
  },
  [`DELETE ${LEADS}/:row`]: ({ state, params }) => {
    state.cmLeads = state.cmLeads.filter((l) => l.id !== params.row);
    return { data: { deleted: true } };
  },

  // help
  [`GET ${HELP}`]: ({ state }) => ({ data: state.cmHelp }),
  ...Object.fromEntries(
    ['collections', 'articles'].flatMap((kind) => [
      [
        `POST ${HELP}/${kind}`,
        ({ state, body }) => {
          const made = {
            id: `${kind[0]}${nextId()}`,
            slug: String(body.title).toLowerCase().replace(/\W+/g, '-'),
            sort_order: 9,
            helpful_yes: 0,
            helpful_no: 0,
            published: false,
            collection_id: null,
            ...body,
          };
          state.cmHelp[kind].push(made);
          return [201, { data: made }];
        },
      ],
      [`PATCH ${HELP}/${kind}/:row`, ({ state, params, body }) => ({ data: Object.assign(one(state.cmHelp[kind], params.row), body) })],
      [
        `DELETE ${HELP}/${kind}/:row`,
        ({ state, params }) => {
          state.cmHelp[kind] = state.cmHelp[kind].filter((r) => r.id !== params.row);
          return { data: { deleted: true } };
        },
      ],
    ]),
  ),

  // CRM
  [`GET ${CRM}`]: ({ state }) => ({
    data: {
      pipelines: [{ id: 1, name: 'Sales', is_default: true, stages: state.cmStages }],
      counts: {
        accounts: state.cmAccounts.length,
        people: state.cmPeople.length,
        open_deals: state.cmDeals.filter((d) => d.status === 'open').length,
      },
      due: { today: dayAt(0), overdue: 1, due_today: 1 },
      owners: [OWNER],
      default_currency: 'EUR',
      me: { user_id: 77, role: 'owner' },
      can_admin: true,
    },
  }),
  [`GET ${CRM}/board`]: ({ state }) => ({ data: board(state) }),
  [`GET ${CRM}/deals`]: ({ state, query }) =>
    page(
      state.cmDeals.filter((d) => !query.status || d.status === query.status).map((d) => dealOut(state, d)),
      {},
      query,
    ),
  [`POST ${CRM}/deals`]: ({ state, body }) => {
    const made = deal(nextId(), body.title, Number(body.stage_id || 1), body.amount, {
      ...body,
      stage: Number(body.stage_id || 1),
      account: state.cmAccounts.find((a) => a.id === Number(body.account_id)) || null,
      person: state.cmPeople.find((a) => a.id === Number(body.person_id)) || null,
    });
    state.cmDeals.push(made);
    return [201, { data: dealOut(state, made) }];
  },
  [`GET ${CRM}/deals/:row`]: ({ state, params }) => ({ data: dealOut(state, one(state.cmDeals, params.row, 'This deal')) }),
  [`PATCH ${CRM}/deals/:row`]: ({ state, params, body }) => ({ data: dealOut(state, Object.assign(one(state.cmDeals, params.row), body)) }),
  [`DELETE ${CRM}/deals/:row`]: ({ state, params }) => {
    state.cmDeals = state.cmDeals.filter((d) => String(d.id) !== params.row);
    return { data: { deleted: true } };
  },
  [`POST ${CRM}/deals/:row/stage`]: ({ state, params, body }) => {
    const d = one(state.cmDeals, params.row);
    d.stage = Number(body.stage_id);
    return { data: dealOut(state, d) };
  },
  [`POST ${CRM}/deals/:row/status`]: ({ state, params, body }) => {
    if (body.status === 'lost' && !body.lost_reason) throw refuse(400, 'LOST_REASON_REQUIRED', 'Say why the deal was lost');
    return {
      data: dealOut(
        state,
        Object.assign(one(state.cmDeals, params.row), { status: body.status, lost_reason: body.lost_reason || null, closed_at: ago(0) }),
      ),
    };
  },
  ...Object.fromEntries(
    [
      ['accounts', 'cmAccounts'],
      ['people', 'cmPeople'],
    ].flatMap(([kind, key]) => [
      [
        `GET ${CRM}/${kind}`,
        ({ state, query }) =>
          page(
            state[key].filter((r) => !query.q || r.name.toLowerCase().includes(query.q.toLowerCase())),
            {},
            query,
          ),
      ],
      [`GET ${CRM}/${kind}/:row`, ({ state, params }) => ({ data: one(state[key], params.row) })],
      [
        `POST ${CRM}/${kind}`,
        ({ state, body }) => {
          const id = nextId();
          const made = { id, contact_id: id, owner: OWNER, custom: {}, open_deals: 0, relationships: [], added_at: ago(0), ...body };
          state[key].push(made);
          return [201, { data: made }];
        },
      ],
      [`PATCH ${CRM}/${kind}/:row`, ({ state, params, body }) => ({ data: Object.assign(one(state[key], params.row), body) })],
      [
        `DELETE ${CRM}/${kind}/:row`,
        ({ state, params }) => {
          state[key] = state[key].filter((r) => String(r.id) !== params.row);
          return { data: { deleted: true } };
        },
      ],
    ]),
  ),
  [`GET ${CRM}/timeline`]: () => ({
    data: [
      {
        source: 'crm',
        kind: 'note',
        at: ago(90),
        title: 'Note',
        detail: 'They want it every weekday from March.',
        actor: { name: 'Ana' },
        activity_id: 5,
      },
      {
        source: 'crm',
        kind: 'stage_changed',
        at: ago(2000),
        title: 'Moved to New',
        detail: null,
        actor: { name: 'Ana' },
        activity_id: null,
      },
    ],
    page: { limit: 50, offset: 0, total: 2, has_more: false },
    meta: { sources: { crm: 'ok' } },
  }),
  [`POST ${CRM}/activities`]: ({ body }) => [201, { data: { id: nextId(), ...body } }],
  [`GET ${CRM}/commitments`]: ({ state, query }) =>
    page(
      state.cmPromises.filter(
        (c) => (!query.record_id || String(c.record.id) === String(query.record_id)) && (!query.status || c.status === query.status),
      ),
      {},
      query,
    ),
  [`GET ${CRM}/commitments/due`]: ({ state }) => {
    const of = (s) => state.cmPromises.filter((c) => c.status === 'open' && c.state === s);
    return {
      data: {
        today: dayAt(0),
        overdue: { count: of('overdue').length, oldest_due_on: of('overdue')[0]?.due_on || null, items: of('overdue') },
        due_today: { count: of('due_today').length, items: of('due_today') },
      },
    };
  },
  [`POST ${CRM}/commitments`]: ({ state, body }) => {
    const made = { id: nextId(), ...promised(state, body) };
    state.cmPromises.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${CRM}/commitments/:row`]: ({ state, params, body }) => ({ data: Object.assign(one(state.cmPromises, params.row), body) }),
  [`GET ${CRM}/custom-fields`]: ({ state }) => page(state.cmFields),
  [`POST ${CRM}/custom-fields`]: ({ state, body }) => {
    const made = {
      id: nextId(),
      key: String(body.label).toLowerCase().replace(/\W+/g, '_'),
      options: [],
      position: 9,
      archived: false,
      ...body,
    };
    state.cmFields.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${CRM}/custom-fields/:row`]: ({ state, params, body }) => ({ data: Object.assign(one(state.cmFields, params.row), body) }),
  [`GET ${CRM}/meetings/offer`]: () => ({
    data: { available: false, reason: 'NO_PAGE', message: 'Set up Bookings first: a meeting is an appointment there.', times: [] },
  }),

  // the social inbox
  [`GET ${IN}/summary`]: ({ state }) => {
    const of = (kind) => {
      const list = state.cmThreads.filter((t) => t.kind === kind);
      return {
        threads: list.length,
        unread_threads: list.filter((t) => t.unread_count).length,
        unread_messages: list.reduce((n, t) => n + t.unread_count, 0),
      };
    };
    return { data: { dm: of('dm'), comment: of('comment'), review: of('review') } };
  },
  // (services/marketing/inbox-live.js: one row per adapter with zeros included, and the two audiences)
  [`GET ${IN}/overview`]: ({ state }) => {
    const of = (list) => ({
      threads: list.length,
      open_threads: list.filter((t) => t.status === 'open').length,
      unread_threads: list.filter((t) => t.unread_count).length,
      unread_messages: list.reduce((n, t) => n + Number(t.unread_count || 0), 0),
      last_message_at:
        list
          .map((t) => t.last_message_at)
          .sort()
          .at(-1) || null,
    });
    const rows = state.cmThreads.filter((t) => t.status !== 'spam');
    const channels = ['instagram', 'google_business', 'sms', 'slack'].map((channel) => ({
      channel,
      audience: channel === 'slack' ? 'team' : 'client',
      source: channel === 'sms' || channel === 'slack' ? 'channel' : 'social',
      ...of(rows.filter((t) => t.channel === channel)),
    }));
    return {
      data: {
        channels,
        audiences: {
          client: { ...of(rows.filter((t) => t.channel !== 'slack')), channels: 3 },
          team: { ...of(rows.filter((t) => t.channel === 'slack')), channels: 1 },
        },
      },
    };
  },
  [`GET ${IN}/channels`]: () => ({
    data: {
      catalogue: [
        {
          id: 'instagram',
          source: 'social',
          audience: 'client',
          can_send: true,
          paid: false,
          capabilities: caps({ comments: true, moderate: true, like: true, window_hours: 24 }),
        },
        {
          id: 'google_business',
          source: 'social',
          audience: 'client',
          can_send: true,
          paid: false,
          capabilities: caps({ dm: false, reviews: true, attachments: false }),
        },
        { id: 'sms', source: 'channel', audience: 'client', can_send: true, paid: true, capabilities: caps({ start_conversation: true }) },
        // (a channel the platform has switched off: `soon` and its sentence come from platform_settings)
        {
          id: 'slack',
          source: 'channel',
          audience: 'team',
          can_send: true,
          paid: false,
          soon: true,
          soon_reason: 'Slack is being finished. It will be here soon.',
          capabilities: caps({ comments: false, reviews: false }),
        },
      ],
      accounts: [{ id: 11, platform: 'instagram', handle: 'harborcafe', display_name: 'Harbor Cafe', status: 'active', inbox_error: null }],
      channels: [{ id: 62, kind: 'sms', address: '+351 210 000 000', display_name: 'Counter', status: 'active', last_error: null }],
    },
  }),
  [`GET ${IN}/threads`]: ({ state, query }) =>
    page(
      state.cmThreads.filter(
        (t) =>
          (!query.kind || t.kind === query.kind) &&
          (!query.channel || t.channel === query.channel) &&
          (!query.status || t.status === query.status) &&
          (!query.unread || t.unread_count) &&
          (!query.q || `${t.contact_name} ${t.last_message_preview}`.toLowerCase().includes(query.q.toLowerCase())),
      ),
      {},
      query,
    ),
  [`GET ${IN}/threads/:row`]: ({ state, params }) => ({ data: one(state.cmThreads, params.row, 'This conversation') }),
  [`PATCH ${IN}/threads/:row`]: ({ state, params, body }) => ({ data: Object.assign(one(state.cmThreads, params.row), body) }),
  [`POST ${IN}/threads/:row/read`]: ({ state, params }) => ({ data: Object.assign(one(state.cmThreads, params.row), { unread_count: 0 }) }),
  [`GET ${IN}/threads/:row/messages`]: ({ state, params, query }) =>
    page(state.cmWords.filter((m) => String(m.thread_id) === params.row).reverse(), {}, query),
  [`POST ${IN}/threads/:row/messages`]: ({ state, params, body }) => {
    const t = one(state.cmThreads, params.row);
    const m = words(nextId(), t.id, 'outbound', 'Ana', body.body, 0);
    state.cmWords.push(m);
    Object.assign(t, { last_message_preview: body.body, last_direction: 'outbound', last_message_at: m.created_at });
    return [201, { data: { message: m, thread: t, duplicate: false } }];
  },
  [`POST ${IN}/conversations`]: ({ state, body }) => {
    const t = thread(nextId(), 'sms', 'dm', body.to, body.body, {
      channel_id: body.channel_id,
      last_direction: 'outbound',
      last_message_at: ago(0),
    });
    state.cmThreads.unshift(t);
    const m = words(nextId(), t.id, 'outbound', 'Ana', body.body, 0);
    state.cmWords.push(m);
    return [201, { data: { message: m, thread: t, duplicate: false } }];
  },
  [`POST ${IN}/messages/:row/moderate`]: ({ state, params, body }) => {
    const m = one(state.cmWords, params.row);
    if (body.action === 'hide') m.hidden = true;
    if (body.action === 'unhide') m.hidden = false;
    if (body.action === 'like') m.liked = true;
    if (body.action === 'delete') m.deleted = true;
    return { data: m };
  },
  ...crud(`${IN}/contacts`, 'cmContacts', { make: (b) => ({ tags: [], identities: [], opted_out: false, last_seen_at: null, ...b }) }),
  ...crud(`${IN}/automations`, 'cmRules', { make: (b) => ({ enabled: false, runs_count: 0, limits: {}, ...b }) }),
  [`GET ${IN}/automations/options`]: () => ({
    data: {
      triggers: ['keyword', 'comment', 'new_conversation'],
      steps_for: {
        keyword: ['send_message', 'add_label'],
        comment: ['send_message', 'reply_comment'],
        new_conversation: ['send_message', 'add_label'],
      },
      match_modes: ['contains', 'exact'],
      limits: { max_steps: 10 },
      channels: ['instagram', 'sms'],
      plain_filter: { enabled: false, max_chars: 300 },
      business: { events: [], operators: [], valueless_operators: [], email_reply_enabled: false, ready_made: [], apps: [] },
    },
  }),
  [`GET ${IN}/automations/:row/runs`]: () =>
    page([
      {
        id: 1,
        status: 'done',
        event_summary: 'Wrote "menu"',
        contact_name: 'Rosa Lima',
        started_at: ago(700),
        keyword: 'menu',
        step_results: [{ type: 'send_message', status: 'done', error: null }],
        error: null,
      },
    ]),
  ...crud(`${IN}/broadcasts`, 'cmBroadcasts', { make: audienceText }),
  [`GET ${IN}/broadcasts/:row/estimate`]: () => ({ data: { recipients: 14 } }),
  [`POST ${IN}/broadcasts/:row/schedule`]: ({ state, params, body }) => ({
    data: Object.assign(one(state.cmBroadcasts, params.row), {
      status: 'scheduled',
      scheduled_at: body.scheduled_at || ago(0),
      total_count: 14,
    }),
  }),
  [`POST ${IN}/broadcasts/:row/cancel`]: ({ state, params }) => ({
    data: Object.assign(one(state.cmBroadcasts, params.row), { status: 'cancelled' }),
  }),
  [`GET ${IN}/broadcasts/:row/recipients`]: () => page([]),
  [`GET ${IN}/guard`]: ({ state }) => ({
    data: {
      settings: state.cmGuard,
      price: { credits: 1 },
      limits: { keywords: 100 },
      categories: ['insults', 'spam'],
      // (services/marketing/comment-guard-log.js: the last 7 days, hidden_on_ads overlapping the two before it)
      stats: {
        days: 7,
        read_by_ai: 0,
        hidden_by_rules: 1,
        hidden_by_ai: 0,
        hidden_on_ads: 1,
        not_hidden: 0,
        shown_again: 0,
        held_waiting: 0,
      },
    },
  }),
  [`PUT ${IN}/guard`]: ({ state, body }) => ({ data: { settings: Object.assign(state.cmGuard, body) } }),
  [`GET ${IN}/guard/log`]: ({ state, query }) => page(state.cmGuardLog, {}, query),
  [`POST ${IN}/guard/log/:row/undo`]: ({ state, params }) => ({
    data: Object.assign(one(state.cmGuardLog, params.row), { state: 'shown' }),
  }),
  [`POST ${IN}/guard/test`]: ({ body }) => ({
    data: { hide: /http/.test(body.text), reason: /http/.test(body.text) ? 'link' : null, detail: null, hits: [] },
  }),

  // social posts (accounts, networks and prices are in product.mjs)
  [`GET ${SO}/posts`]: ({ state, query }) => {
    const items = state.cmPosts.filter((p) => !query.status || p.status === query.status);
    return { items: items.slice(Number(query.offset || 0), Number(query.offset || 0) + Number(query.limit || 50)), total: items.length };
  },
  [`POST ${SO}/posts`]: ({ state, body }) => {
    const at = body.scheduled_at || null;
    const made = post(nextId(), at ? 'scheduled' : 'draft', body.content, {
      scheduled_at: at,
      hashtags: body.hashtags || [],
      media: body.media || [],
    });
    state.cmPosts.unshift(made);
    return [201, made];
  },
  [`GET ${SO}/posts/:row`]: ({ state, params }) => one(state.cmPosts, params.row, 'This post'),
  [`PATCH ${SO}/posts/:row`]: ({ state, params, body }) => Object.assign(one(state.cmPosts, params.row), body),
  [`DELETE ${SO}/posts/:row`]: ({ state, params }) => {
    state.cmPosts = state.cmPosts.filter((p) => String(p.id) !== params.row);
    return { deleted: true };
  },
  [`POST ${SO}/posts/:row/publish`]: ({ state, params }) => {
    const p = one(state.cmPosts, params.row);
    if (!p.media.length) throw refuse(422, 'MEDIA_REQUIRED', 'Instagram needs a picture or a video.');
    return Object.assign(p, { status: 'publishing' });
  },
  [`POST ${SO}/posts/:row/cancel`]: ({ state, params }) =>
    Object.assign(one(state.cmPosts, params.row), { status: 'cancelled', scheduled_at: null }),
  // (as routes/marketing/social-planning.js: `{ date }` keeps the time of day, `{ scheduled_at }` is the exact moment;
  // the answer is the item `{ id, status, scheduled_at, timezone }`, not the post)
  [`POST ${SO}/posts/:row/reschedule`]: ({ state, params, body }) => {
    const p = one(state.cmPosts, params.row, 'This post');
    if (p.status !== 'scheduled' || !p.scheduled_at)
      throw refuse(409, 'NOT_SCHEDULED', `A ${p.status} post cannot be moved: only a scheduled post can`);
    const was = new Date(p.scheduled_at);
    const at = body.date
      ? new Date(`${body.date}T${String(was.getHours()).padStart(2, '0')}:${String(was.getMinutes()).padStart(2, '0')}:00`)
      : new Date(body.scheduled_at);
    if (at.getTime() < Date.now() - 60000) throw refuse(400, 'VALIDATION_ERROR', 'That time has already passed');
    p.scheduled_at = at.toISOString();
    return { data: { id: p.id, status: p.status, scheduled_at: p.scheduled_at, timezone: 'Europe/Lisbon' } };
  },
  [`GET ${SO}/posts/:row/metrics`]: ({ state, params }) => ({
    post_id: Number(params.row),
    status: one(state.cmPosts, params.row).status,
    targets: one(state.cmPosts, params.row).targets.map((t) => ({
      target_id: t.id,
      platform: t.platform,
      account_id: t.account_id,
      handle: t.account_handle || null,
      status: t.status,
      permalink: t.permalink,
      published_at: t.published_at || null,
      latest: t.metrics || null,
      series: t.metrics ? [t.metrics] : [],
      unsupported: t.metrics_unsupported || (t.status !== 'published' ? 'not published' : null),
    })),
    totals: {
      impressions: 1840,
      reach: 1500,
      likes: 96,
      comments: 7,
      shares: 4,
      clicks: 12,
      saves: 3,
      video_views: 0,
      engagement: 119,
      engagement_rate: 0.065,
    },
  }),
  [`GET ${SO}/posts/:row/approval-links`]: ({ state, params }) => page(state.saLinks.filter((l) => l.post_id === Number(params.row))),
  [`GET ${SO}/posts/:row/approval-comments`]: () => ({ items: [] }),
  // (as routes/marketing/social.js: the posts inside from..to that are not cancelled, grouped by the UTC day, and their count)
  [`GET ${SO}/calendar`]: ({ state, query }) => {
    const days = {};
    let total = 0;
    for (const p of state.cmPosts) {
      const at = p.scheduled_at || p.published_at;
      if (!at || p.status === 'cancelled' || (query.from && at < query.from) || (query.to && at > query.to)) continue;
      (days[new Date(at).toISOString().slice(0, 10)] ||= []).push(p);
      total += 1;
    }
    return {
      from: query.from,
      to: query.to,
      days: Object.keys(days)
        .sort()
        .map((date) => ({ date, posts: days[date] })),
      total,
    };
  },
  // (the shape of routes/marketing/social.js GET /analytics: one row per account with its daily series, the totals and the top posts)
  [`GET ${SO}/analytics`]: ({ query }) => {
    const series = [0, 1, 2, 3, 4, 5, 6].map((n) => ({
      date: dayAt(n - 6),
      followers: 1248 + n * 6,
      impressions: 900 + n * 40,
      reach: 700 + n * 30,
      engagement: 60 + n * 5,
    }));
    const rows = [
      {
        account: { id: 16, platform: 'facebook', handle: 'harborcafe', display_name: 'Harbor Cafe' },
        latest: series[series.length - 1],
        followers_delta: 36,
        series,
        metrics_unsupported: null,
      },
      {
        account: { id: 17, platform: 'x', handle: '@harborcafe', display_name: 'Harbor on X' },
        latest: null,
        followers_delta: 0,
        series: [],
        metrics_unsupported: 'X gives an app no numbers for an account on this plan.',
      },
    ].filter((r) => !query.account_id || String(r.account.id) === String(query.account_id));
    const sum = (key) => rows.reduce((n, r) => n + r.series.reduce((m, s) => m + s[key], 0), 0);
    return {
      from: query.from || dayAt(-29),
      to: query.to || dayAt(0),
      accounts: rows,
      totals: {
        followers: rows.reduce((n, r) => n + (r.latest?.followers || 0), 0),
        impressions: sum('impressions'),
        reach: sum('reach'),
        engagement: sum('engagement'),
        accounts: rows.length,
      },
      posts: [
        {
          post_id: 2,
          target_id: 20,
          platform: 'facebook',
          handle: 'harborcafe',
          permalink: 'https://facebook.test/p/2',
          published_at: ago(2900),
          content: 'The terrace is open again',
          media: [],
          metrics: {
            impressions: 1840,
            reach: 1500,
            likes: 96,
            comments: 7,
            shares: 4,
            clicks: 12,
            saves: 3,
            video_views: 0,
            engagement: 119,
            engagement_rate: 0.065,
          },
        },
      ],
    };
  },
  [`GET ${SO}/mentions`]: ({ state, query }) => ({
    items: state.cmMentions.filter(
      (m) =>
        (!query.platform || m.platform === query.platform) &&
        (!(query.unread === 'true' || query.unread === true) || !m.is_read) &&
        (!query.sentiment || m.sentiment === query.sentiment),
    ),
    total: state.cmMentions.length,
    unread: state.cmMentions.filter((m) => !m.is_read).length,
    positive: state.cmMentions.filter((m) => m.sentiment === 'positive').length,
    negative: state.cmMentions.filter((m) => m.sentiment === 'negative').length,
    limit: Number(query.limit || 50),
    offset: Number(query.offset || 0),
  }),
  [`PATCH ${SO}/mentions/:row`]: ({ state, params, body }) => Object.assign(one(state.cmMentions, params.row), body),
  [`GET ${SO}/autopilot`]: ({ state }) => ({ data: pilotState(state) }),
  [`PUT ${SO}/autopilot`]: ({ state, body }) => {
    const rest = { ...body };
    delete rest.product_slug; // (the product is in the address, not a setting)
    Object.assign(state.cmPilot, rest);
    return { data: pilotState(state) };
  },
  [`GET ${SO}/posting-times`]: ({ state }) => ({ data: state.cmTimes }),
  [`PUT ${SO}/posting-times`]: ({ state, body }) => ({
    data: Object.assign(state.cmTimes, body, { inherited: false, updated_at: new Date().toISOString() }),
  }),
  ...crud(`${SO}/signatures`, 'cmSignatures'),
  ...crud(`${SO}/account-sets`, 'cmAccountSets'),
  // (routes/marketing/social-tags.js: `meta` carries the colour keys and the limits; a row has `post_count`)
  ...crud(`${SO}/tags`, 'cmTags', {
    make: (b) => ({ post_count: 0, ...b }),
    meta: {
      colors: ['blue', 'orange', 'green', 'yellow', 'pink', 'red', 'violet', 'grey'],
      max_name_length: 40,
      max_tags: 100,
      max_tags_per_post: 10,
    },
  }),
  ...crud(`${SO}/feeds`, 'cmFeeds', { make: (b) => ({ status: 'active', ...b }) }),
};
