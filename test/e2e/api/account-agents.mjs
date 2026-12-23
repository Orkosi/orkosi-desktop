/**
 * api/account-agents.mjs — the stand-in's side of the Settings pages about agents: the assistant and its chats, the
 * workspace's own agents with their routines, and the library a product's agents share. The answers of the chat and
 * the grader are written here, in the shapes of the real ones; the people, texts and names are invented.
 */
import { refuse } from './index.mjs';

const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const uid = (n) => `5e771e00-0000-4000-8000-${String(n).padStart(12, '0')}`;
let last = 100;
const next = () => uid((last += 1));
const paged = (rows, query, most = 50) => {
  const limit = Number(query.limit) || most;
  const offset = Number(query.offset) || 0;
  const page = { limit, offset, total: rows.length, has_more: offset + limit < rows.length };
  return { data: rows.slice(offset, offset + limit), page, meta: page };
};
const find = (rows, id, words = 'Not found') => {
  const row = rows.find((r) => String(r.id) === String(id));
  if (!row) throw refuse(404, 'NOT_FOUND', words);
  return row;
};

// ── what it starts with ─────────────────────────────────────────────────────────────────────────────────────────
const agent = (n, name, role, extra = {}) => ({
  id: uid(n),
  name,
  role,
  goals: '',
  tone: '',
  credit_cap_cents: 200,
  daily_cap_cents: 500,
  max_turns_per_session: 4,
  status: 'active',
  credits_spent_cents: '38',
  turns_total: 69,
  created_at: ago(900),
  updated_at: ago(30),
  face_key: 'mascot',
  face_url: null,
  instructions: '',
  memory: '',
  approvals: { delete: true, deploy: true, big_spend: true },
  reach: ['web'],
  is_manager: false,
  is_primary: false,
  limits: {},
  phone_numbers: [],
  ...extra,
});
const message = (chat, from, content, hours, extra = {}) => ({
  id: next(),
  conversation_id: chat,
  sender_type: from,
  content,
  content_format: 'markdown',
  actions: [],
  status: 'complete',
  metadata: {},
  created_at: ago(hours),
  ...extra,
});
const chatOf = (id, title, hours, extra = {}) => ({
  id,
  channel: 'in_app',
  kind: 'assistant',
  title,
  status: 'open',
  pinned_at: null,
  last_message_at: ago(hours),
  last_message_preview: null,
  created_at: ago(hours + 1),
  ...extra,
});
const entry = (path, title, content, hours, extra = {}) => ({
  id: next(),
  path,
  title,
  content,
  chars: content.length,
  revision: 1,
  written_by: null,
  source: 'owner',
  source_url: null,
  updated_at: ago(hours),
  ...extra,
});
const STANDARD = [
  ['general/business_context.md', 'Business context', 'What the business is, who it sells to, what it sells and how it earns.'],
  ['general/decisions.md', 'Decisions', 'Decisions the owner made that an agent must not undo, each with its date and its reason.'],
  ['marketing/brand_voice.md', 'Brand voice', 'How the brand speaks: its tone, the words it uses and the words it never uses.'],
  ['sales/offer.md', 'Offer', 'What is sold, at what price, and what is promised with it.'],
  ['support/faq.md', 'Questions customers ask', 'The questions customers ask and the answers the business gives.'],
];

export const seed = () => ({
  accountStyle: { instructions: null, technical: null, tone: null, emojis: null, language: null },
  accountMemory: [{ id: uid(1), text: 'Prefers short answers, with prices in euros.', created_at: ago(300) }],
  accountChats: [
    chatOf(uid(10), 'Opening hours on the home page', 3),
    chatOf(uid(11), 'What did last week cost?', 50, { pinned_at: ago(40) }),
  ],
  accountSaid: {
    [uid(10)]: [
      message(uid(10), 'user', 'Can you put our opening hours on the home page?', 3.1),
      message(uid(10), 'assistant', 'Yes. I made a task for it:\n\n- **Weekdays**: 8:00 to 18:00\n- **Weekends**: 9:00 to 16:00', 3, {
        actions: [{ ok: true, card: { type: 'tasks', tasks: [{ id: 501, title: 'Add opening hours to the home page' }] } }],
      }),
    ],
    [uid(11)]: [
      message(uid(11), 'user', 'What did last week cost?', 50.1),
      message(uid(11), 'assistant', 'Last week used 412 credits, most of them on two tasks.', 50),
    ],
  },
  accountAgents: [
    agent(21, 'Nova', 'Marketing lead', { is_primary: true, goals: 'More people at breakfast on weekdays.' }),
    agent(22, 'Atlas', 'Support agent', { face_key: 'mascot-3-7-1', credits_spent_cents: '9', turns_total: 49 }),
  ],
  accountRooms: [],
  accountRoutines: [
    {
      id: uid(31),
      kind: 'discussion',
      kind_label: 'Agents at work',
      name: 'Monday look at the week',
      prompt: 'Review last week and propose one thing to try this week.',
      agent_ids: [uid(21), uid(22)],
      schedule: { preset: 'weekly', time: '09:00', weekday: 1, timezone: 'UTC', words: 'Every Monday at 09:00', next_runs: [ago(-100)] },
      enabled: true,
      paused_reason: null,
      max_turns: 6,
      credit_cap_cents: 400,
      runs_month: 3,
      cost_month_cents: 46,
    },
  ],
  accountApprovals: [
    {
      id: uid(41),
      kind: 'deploy',
      agent_id: uid(22),
      agent_name: 'Atlas',
      face_key: 'mascot-3-7-1',
      face_url: null,
      input: { title: 'New opening hours' },
      price_cents: 0,
    },
  ],
  accountActions: [
    {
      id: uid(51),
      action: 'board_create_card',
      agent_id: uid(21),
      agent_name: 'Nova',
      face_key: 'mascot',
      face_url: null,
      task_id: 501,
      after: { title: 'Add opening hours to the home page', status: 'todo' },
      undoable: true,
      undone_at: null,
      created_at: ago(5),
    },
  ],
  accountWatches: [
    ['deploy_health', 'Deploy health', 'Says in the Team room when a deploy failed or was rolled back in the last day.', 'hourly', true],
    [
      'cost_anomaly',
      'Cost anomalies',
      'Compares yesterday’s spend with the 7-day average and says when it ran well above it.',
      'daily',
      false,
    ],
  ].map(([key, label, help, cadence, enabled]) => ({
    key,
    label,
    help,
    cadence,
    flag_on: true,
    enabled,
    last_posted_at: enabled ? ago(60) : null,
    last_summary: enabled ? 'Nova: the development deploy of Harbor Cafe failed once and is fine again.' : null,
  })),
  accountEntries: [
    entry('marketing/brand_voice.md', 'Brand voice', '# How we speak\n\nWarm and short. We say **coffee**, never "beverage".', 20),
    entry('research/pricing-notes.md', 'Pricing notes', 'Two cafes nearby sell a flat white at 3.20.', 70, {
      source: 'agent',
      written_by: 'Nova',
    }),
  ],
  accountEvents: [
    {
      id: 902,
      type: 'work.finished',
      agent: 'Nova',
      source: 'agent',
      summary: 'Wrote the pricing notes',
      data: { cafes: 2 },
      refs: [],
      recorded_at: ago(70),
    },
    {
      id: 901,
      type: 'decision.made',
      agent: null,
      source: 'owner',
      summary: 'No discounts before March',
      data: {},
      refs: [{ kind: 'task', id: 501 }],
      recorded_at: ago(90),
    },
  ],
  accountReviews: [
    {
      id: uid(61),
      kind: 'media',
      subject: 'Spring post, the picture',
      source: 'publish_gate',
      requested_by_name: null,
      verdict: 'fail',
      score: 4,
      summary: 'The sign in the window reads "Cofee".',
      findings: [
        {
          severity: 'blocker',
          issue: 'A spelling mistake in the picture',
          where: 'The sign',
          seen: 'Cofee',
          fix: 'Make the picture again without lettering.',
        },
      ],
      finding_count: 1,
      approved_at: null,
      improved: null,
      created_at: ago(26),
    },
  ],
  accountMediaMode: 'required',
});

// ── the assistant ───────────────────────────────────────────────────────────────────────────────────────────────
const CHAT = '/messaging/conversations';
const threadOf = (state, id) => (state.accountSaid[id] ||= []);
function reply(state, id, content, extra) {
  const chat = state.accountChats.find((c) => c.id === id);
  threadOf(state, id).push(message(id, 'assistant', content, 0, extra));
  if (chat) chat.last_message_at = new Date().toISOString();
}
const assistantRoutes = {
  'POST /settings/preferences/memory': ({ body, state }) => {
    const item = { id: next(), text: body.text, created_at: new Date().toISOString() };
    state.accountMemory.push(item);
    return [201, { data: { item, chat_memory: state.accountMemory } }];
  },
  'PATCH /settings/preferences/memory/:id': ({ params, body, state }) => {
    const item = Object.assign(find(state.accountMemory, params.id), { text: body.text });
    return { data: { item, chat_memory: state.accountMemory } };
  },
  'DELETE /settings/preferences/memory/:id': ({ params, state }) => {
    state.accountMemory = state.accountMemory.filter((m) => m.id !== params.id);
    return { data: { chat_memory: state.accountMemory } };
  },
  [`GET ${CHAT}`]: ({ query, state }) => ({
    data: { conversations: state.accountChats.filter((c) => !query.q || (c.title || '').toLowerCase().includes(query.q.toLowerCase())) },
  }),
  [`POST ${CHAT}`]: ({ state }) => {
    const chat = chatOf(next(), null, 0);
    state.accountChats.unshift(chat);
    return [201, { data: { conversation: chat } }];
  },
  [`PATCH ${CHAT}/:id`]: ({ params, body, state }) => {
    const chat = find(state.accountChats, params.id);
    if (body.title) chat.title = body.title;
    if ('pinned' in body) chat.pinned_at = body.pinned ? new Date().toISOString() : null;
    return { data: { conversation: chat } };
  },
  [`DELETE ${CHAT}/:id`]: ({ params, state }) => {
    state.accountChats = state.accountChats.filter((c) => c.id !== params.id);
    return { data: { deleted: true } };
  },
  [`GET ${CHAT}/:id/messages`]: ({ params, state }) => ({ data: { messages: threadOf(state, params.id), has_more: false } }),
  [`POST ${CHAT}/:id/messages`]: ({ params, body, state }) => {
    const said = message(params.id, 'user', body.content, 0);
    threadOf(state, params.id).push(said);
    const chat = find(state.accountChats, params.id);
    chat.title ||= body.content.slice(0, 60);
    const spends = /build|make/i.test(body.content);
    const proposed = new Date().toISOString();
    reply(
      state,
      params.id,
      spends ? 'I can start that. Shall I?' : 'You have **two** tasks waiting for your answer.',
      spends
        ? {
            actions: [
              {
                ok: true,
                card: {
                  type: 'confirm_action',
                  scope: 'customer',
                  tool: 'create_task',
                  title: 'Create the task "Menu page"',
                  summary: 'Orkosi builds it and charges what it uses.',
                  facts: [{ label: 'At most', value: '300 credits' }],
                  proposed_at: proposed,
                  expires_at: ago(-1),
                  request: {
                    method: 'POST',
                    path: `/api/messaging/conversations/${params.id}/cards/confirm`,
                    body: { tool: 'create_task', input: {}, proposed_at: proposed },
                  },
                },
              },
            ],
          }
        : undefined,
    );
    return [202, { data: { user_message: said, streaming: true } }];
  },
  [`POST ${CHAT}/:id/read`]: () => ({ data: { read: true } }),
  [`POST ${CHAT}/:id/stop`]: () => ({ data: { stopped: true } }),
  [`POST ${CHAT}/:id/attachments`]: ({ files }) => [201, { data: { url: `/api/media/chat/${files[0].name}`, filename: files[0].name } }],
  [`POST ${CHAT}/:id/escalate`]: ({ params, state }) => (
    (find(state.accountChats, params.id).status = 'escalated'),
    { data: { ok: true } }
  ),
  [`POST ${CHAT}/:id/escalate/cancel`]: ({ params, state }) => (
    (find(state.accountChats, params.id).status = 'open'),
    { data: { ok: true } }
  ),
  [`POST ${CHAT}/:id/cards/confirm`]: ({ params, state }) => {
    reply(state, params.id, 'The task is created. I will tell you when it is ready.');
    return { data: { message: 'The task "Menu page" is created.' } };
  },
  [`POST ${CHAT}/:id/cards/outcome`]: () => ({ data: { saved: true } }),
};

// ── the workspace's agents ──────────────────────────────────────────────────────────────────────────────────────
const P = '/persona-agents';
const roomOf = (id, name, ids) => ({ id, conversation_id: id, name, members: ids.map((agent_id) => ({ agent_id })) });
const OPTIONS = {
  kinds: [
    {
      key: 'discussion',
      label: 'Agents at work',
      help: 'One agent writes in your thread, or several discuss a subject there, on the schedule you choose.',
      agents: 'many',
    },
    {
      key: 'support_review',
      label: 'Support review',
      help: 'An agent reads the customer conversations of a product that wait for an answer and drafts each answer for you to approve.',
      agents: 'one',
    },
    {
      key: 'web_watch',
      label: 'Web watch',
      help: 'An agent reads a public page and tells you when what you asked it to watch changes, with the before and the after.',
      agents: 'one',
    },
  ],
  presets: [
    { key: 'hourly', label: 'Every hour', needs: [] },
    { key: 'daily', label: 'Every day', needs: ['time'] },
    { key: 'weekly', label: 'Every week', needs: ['time', 'weekday'] },
    { key: 'custom', label: 'Cron expression', needs: ['cron'] },
  ],
  default_timezone: 'UTC',
  limits: { min_interval_minutes: 60, max_routines: 10, max_turns: 20 },
};
const say = (state, thread, prompt, agents) => {
  threadOf(state, thread).push(message(thread, 'user', prompt, 0));
  for (const a of agents)
    reply(state, thread, `${a.name} here. I would start with the breakfast menu.`, {
      metadata: { persona: { agent_id: a.id, name: a.name, role: a.role, face_key: a.face_key, face_url: a.face_url } },
    });
};
const agentRoutes = {
  [`GET ${P}/agents`]: ({ state }) => ({ data: state.accountAgents }),
  [`POST ${P}/agents`]: ({ body, state }) => {
    if (state.accountAgents.some((a) => a.name.toLowerCase() === body.name.toLowerCase()))
      throw refuse(409, 'AGENT_NAME_TAKEN', `An agent called ${body.name} already works here. Pick another name.`);
    const made = agent(last + 1, body.name, body.role, { ...body, id: next(), credits_spent_cents: '0', turns_total: 0 });
    state.accountAgents.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${P}/agents/:id`]: ({ params, body, state }) => {
    if (body.is_primary) for (const a of state.accountAgents) a.is_primary = false;
    return { data: Object.assign(find(state.accountAgents, params.id), body) };
  },
  [`GET ${P}/suggest`]: () => ({
    data: {
      name: 'Quill',
      role: 'Editor',
      goals: 'Every text reads as if a person wrote it.',
      tone: 'Dry and kind',
      face_key: 'mascot-6-0-9',
    },
  }),
  [`POST ${P}/agents/:id/thread`]: ({ params, state }) => (
    find(state.accountAgents, params.id),
    { data: { conversation: { id: params.id }, created: false } }
  ),
  [`POST ${P}/sessions`]: ({ body, state }) => {
    say(state, body.conversation_id, body.prompt, [find(state.accountAgents, body.agent_ids[0])]);
    return [201, { data: { session: { id: next() } } }];
  },
  [`GET ${P}/rooms`]: ({ state }) => ({
    data: {
      team: roomOf(
        uid(71),
        'Team',
        state.accountAgents.map((a) => a.id),
      ),
      custom: state.accountRooms,
      direct: [],
      primary_agent_id: state.accountAgents.find((a) => a.is_primary)?.id,
    },
  }),
  [`POST ${P}/rooms`]: ({ body, state }) => {
    const room = roomOf(next(), body.name, body.agent_ids);
    state.accountRooms.push(room);
    return [201, { data: room }];
  },
  [`POST ${P}/rooms/:id/messages`]: ({ params, body, state }) => {
    say(state, params.id, body.prompt, state.accountAgents);
    return [201, { data: { session: { id: next() } } }];
  },
  [`GET ${P}/approvals`]: ({ state }) => ({ data: state.accountApprovals }),
  [`POST ${P}/approvals/:id/approve`]: ({ params, state }) => (
    (state.accountApprovals = state.accountApprovals.filter((a) => a.id !== params.id)),
    { data: { status: 'approved' } }
  ),
  [`POST ${P}/approvals/:id/decline`]: ({ params, state }) => (
    (state.accountApprovals = state.accountApprovals.filter((a) => a.id !== params.id)),
    { data: { status: 'declined' } }
  ),
  [`POST ${P}/approvals/:id/explain`]: () => ({ data: { explanation: 'The hours changed on the page and are not online yet.' } }),
  [`GET ${P}/actions`]: ({ query, state }) => paged(state.accountActions, query, 30),
  [`POST ${P}/actions/:id/undo`]: ({ params, state }) => ({
    data: Object.assign(find(state.accountActions, params.id), { undone_at: new Date().toISOString() }),
  }),
  [`GET ${P}/caps`]: ({ state }) => ({
    data: state.accountAgents.map((a) => ({
      agent_id: a.id,
      reached: null,
      agent_spent_cents: 0,
      agent_cap_cents: 500,
      workspace_spent_cents: 0,
      workspace_cap_cents: 2000,
      left_cents: 500,
    })),
  }),
  [`POST ${P}/agents/:id/cap-raise`]: ({ params }) => ({ data: { agent_id: params.id } }),
  [`GET ${P}/watches`]: ({ state }) => ({ data: state.accountWatches }),
  [`PATCH ${P}/watches/:key`]: ({ params, body, state }) => ({
    data: Object.assign(
      state.accountWatches.find((w) => w.key === params.key),
      { enabled: body.enabled },
    ),
  }),
  [`GET ${P}/spend`]: ({ state }) => ({
    data: state.accountAgents.map((a, n) => ({
      agent_id: a.id,
      agent_name: a.name,
      face_key: a.face_key,
      face_url: null,
      turns: 14 - n * 5,
      actions: 2,
      cards_created: 1,
      credits_cents: 47 - n * 20,
    })),
    meta: { totals: { turns: 23, actions: 4, cards_created: 2, credits_cents: 74 } },
  }),
  [`GET ${P}/spend/daily`]: () => ({
    data: [6, 5, 4, 3, 2, 1, 0].map((n) => ({ day: day(n), turns: 2, actions: 0, credits_cents: 4 + ((n * 7) % 11) })),
  }),
  [`GET ${P}/routines`]: ({ state }) => ({ data: state.accountRoutines }),
  [`GET ${P}/routines/options`]: () => ({ data: OPTIONS }),
  [`POST ${P}/routines/schedule-preview`]: ({ body }) => ({
    data: { words: 'Every day at 09:00', next_runs: [ago(-20), ago(-44), ago(-68)], timezone: body.schedule.timezone },
  }),
  [`POST ${P}/routines`]: ({ body, state }) => {
    const made = {
      id: next(),
      kind_label: OPTIONS.kinds.find((k) => k.key === body.kind).label,
      enabled: true,
      paused_reason: null,
      runs_month: 0,
      cost_month_cents: 0,
      ...body,
      schedule: { ...body.schedule, words: 'Every day at 09:00', next_runs: [ago(-20)] },
    };
    state.accountRoutines.push(made);
    return [201, { data: made }];
  },
  [`PATCH ${P}/routines/:id`]: ({ params, body, state }) => ({ data: Object.assign(find(state.accountRoutines, params.id), body) }),
  [`DELETE ${P}/routines/:id`]: ({ params, state }) => (
    (state.accountRoutines = state.accountRoutines.filter((r) => r.id !== params.id)),
    { data: { deleted: true } }
  ),
  [`POST ${P}/routines/:id/run`]: () => [202, { data: { started: true } }],
  [`POST ${P}/routines/:id/pause`]: ({ params, state }) => ({
    data: Object.assign(find(state.accountRoutines, params.id), { enabled: false }),
  }),
  [`POST ${P}/routines/:id/resume`]: ({ params, state }) => ({
    data: Object.assign(find(state.accountRoutines, params.id), { enabled: true }),
  }),
  [`GET ${P}/routines/:id/history`]: ({ query }) =>
    paged(
      [
        {
          id: uid(81),
          status: 'done',
          started_how: 'schedule',
          started_at: ago(120),
          cost_cents: 15,
          summary: 'Nova and Atlas agreed to try a breakfast offer.',
          produced: null,
        },
      ],
      query,
      20,
    ),
};

// ── the library of a product's agents ───────────────────────────────────────────────────────────────────────────
const A = '/customer-apps/:appId';
const cut = (row) => ({ ...row, content: undefined });
const entryAt = (state, path) => {
  const row = state.accountEntries.find((e) => e.path === path);
  if (!row) throw refuse(404, 'LIBRARY_ENTRY_NOT_FOUND', 'There is no entry at this path.');
  return row;
};
const note = (state, type, summary) =>
  state.accountEvents.unshift({
    id: (state.accountEvents[0]?.id || 0) + 1,
    type,
    agent: null,
    source: 'owner',
    summary,
    data: {},
    refs: [],
    recorded_at: new Date().toISOString(),
  });
const libraryRoutes = {
  [`GET ${A}/library`]: ({ query, state }) =>
    paged(state.accountEntries.filter((e) => !query.department || e.path.startsWith(`${query.department}/`)).map(cut), query, 25),
  [`GET ${A}/library/overview`]: ({ state }) => ({
    data: {
      well_known: STANDARD.map(([path, title, meaning]) => {
        const row = state.accountEntries.find((e) => e.path === path);
        return {
          path,
          title,
          meaning,
          exists: Boolean(row),
          revision: row?.revision ?? null,
          chars: row?.chars || 0,
          updated_at: row?.updated_at ?? null,
        };
      }),
      departments: [],
      department_names: ['general', 'marketing', 'sales', 'research', 'support'],
      entries: state.accountEntries.length,
      limits: { maxEntryChars: 60000 },
    },
  }),
  [`GET ${A}/library/search`]: ({ query, state }) => ({
    data: { results: state.accountEntries.filter((e) => `${e.title} ${e.content}`.toLowerCase().includes(query.q.toLowerCase())).map(cut) },
  }),
  [`GET ${A}/library/entry`]: ({ query, state }) => ({ data: entryAt(state, query.path) }),
  [`PUT ${A}/library/entry`]: ({ body, state }) => {
    const old = state.accountEntries.find((e) => e.path === body.path);
    if (old && old.revision !== body.base_revision)
      throw refuse(409, 'LIBRARY_REVISION_CONFLICT', 'This entry changed while you were writing. Read the newer version first.');
    const row = entry(body.path, body.title, body.content, 0, { revision: (old?.revision || 0) + 1 });
    state.accountEntries = [row, ...state.accountEntries.filter((e) => e !== old)];
    return { data: { entry: cut(row) } };
  },
  [`DELETE ${A}/library/entry`]: ({ query, state }) => {
    entryAt(state, query.path);
    state.accountEntries = state.accountEntries.filter((e) => e.path !== query.path);
    return { data: { deleted: true } };
  },
  [`POST ${A}/library/ingest`]: ({ body, state }) => {
    const row = entry('research/kept-page.md', 'Kept page', 'The text of the page.', 0, { source: 'web', source_url: body.url });
    state.accountEntries.unshift(row);
    return [201, { data: { entry: cut(row) } }];
  },
  [`GET ${A}/agent-events`]: ({ query, state }) => {
    const rows = state.accountEvents.filter((e) => (!query.type || e.type === query.type) && (!query.agent || e.agent === query.agent));
    return { data: rows, page: { limit: 50, has_more: false, next_cursor: null } };
  },
  [`GET ${A}/agent-events/search`]: ({ query, state }) => ({
    data: { events: state.accountEvents.filter((e) => e.summary.toLowerCase().includes(query.q.toLowerCase())) },
  }),
  [`GET ${A}/agent-events/readers`]: ({ state }) => ({
    data: {
      newest: state.accountEvents[0].id,
      total: state.accountEvents.length,
      agents: [{ agent: 'Nova', source: 'agent', events: 1, last_posted_at: ago(70), acknowledged_through: 901 }],
    },
  }),
  [`POST ${A}/agent-events`]: ({ body, state }) => (
    note(state, 'note.left', body.summary),
    [201, { data: { event: state.accountEvents[0] } }]
  ),
  [`GET ${A}/reviews`]: ({ query, state }) => ({
    data: state.accountReviews.filter((r) => (!query.kind || r.kind === query.kind) && (!query.held || !r.approved_at)),
    page: { limit: 25, has_more: false, next_cursor: null },
  }),
  [`GET ${A}/reviews/overview`]: ({ state }) => ({
    data: {
      enabled: true,
      kinds: [
        { kind: 'copy', title: 'Copy' },
        { kind: 'ad_creative', title: 'Ad creative' },
        { kind: 'media', title: 'Picture or clip' },
      ],
      limits: { max_text_chars: 20000, daily_per_product: 50 },
      asked_today: state.accountReviews.filter((r) => r.source === 'owner').length,
      held: state.accountReviews.filter((r) => r.kind === 'media' && r.verdict === 'fail' && !r.approved_at).length,
      media_review: { mode: state.accountMediaMode, words: '' },
      modes: [{ mode: 'off' }, { mode: 'advise' }, { mode: 'required' }],
    },
  }),
  [`GET ${A}/reviews/:id`]: ({ params, state }) => {
    const review = find(state.accountReviews, params.id);
    return {
      data: {
        review,
        grader: { independent: true },
        verdict_words: review.verdict === 'fail' ? 'It must not go out as it is.' : 'A few things to fix, then it can go out.',
      },
    };
  },
  [`POST ${A}/reviews/grade`]: ({ body, state }) => {
    const review = {
      id: next(),
      kind: body.kind,
      subject: body.subject || null,
      source: 'owner',
      requested_by_name: 'Ana',
      verdict: 'needs_work',
      score: 7,
      summary: 'Clear and warm. It never says what to do next.',
      findings: [{ severity: 'high', issue: 'No next step', missing: 'One line that says what to do', fix: 'End with "Book a table".' }],
      finding_count: 1,
      approved_at: null,
      improved: body.improve ? `${body.text} Book a table.` : null,
      created_at: new Date().toISOString(),
    };
    state.accountReviews.unshift(review);
    return [201, { data: { review } }];
  },
  [`POST ${A}/reviews/media`]: ({ body, state }) => [201, { data: { review: { ...state.accountReviews.at(-1), subject: body.url } } }],
  [`PUT ${A}/reviews/media-mode`]: ({ body, state }) => ((state.accountMediaMode = body.mode), { data: { mode: body.mode } }),
  [`POST ${A}/reviews/:id/approve`]: ({ params, state }) => ({
    data: { review: Object.assign(find(state.accountReviews, params.id), { approved_at: new Date().toISOString() }) },
  }),
};

export const routes = { ...assistantRoutes, ...agentRoutes, ...libraryRoutes };
