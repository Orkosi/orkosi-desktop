/**
 * api/home.mjs — Home of the stand-in: the tasks of the Harbor Cafe in every state, what waits for Ana, the mission,
 * the journey and its roadmap, the goal, the next steps, the widgets and the launch checklist.
 */
import { file, refuse } from './index.mjs';
import { limitHit } from './free-plan.mjs';

const NOW = Date.now();
const ago = (hours) => new Date(NOW - hours * 3600e3).toISOString();
const day = (n) => new Date(NOW - n * 86400e3).toISOString().slice(0, 10);

const STATE_OF = {
  in_progress: ['running', 'Running', 'info'],
  review: ['running', 'In review', 'info'],
  backlog: ['queued', 'Parked', 'secondary'],
  todo: ['queued', 'Queued', 'secondary'],
  on_hold: ['needs_you', 'On hold', 'warning'],
  waiting_for_user: ['needs_you', 'Needs your answer', 'warning'],
  pending_approval: ['needs_you', 'Needs approval', 'warning'],
  done: ['done', 'Live', 'success'],
  failed: ['stopped', 'Did not complete', 'destructive'],
  cancelled: ['stopped', 'Cancelled', 'secondary'],
};
const task = (id, title, status, hours, extra = {}) => ({
  id: String(id),
  title,
  status,
  description: '',
  priority: 'medium',
  priority_level: 'P2',
  product_slug: 'harbor-cafe',
  output_type: 'code',
  created_at: ago(hours + 5),
  updated_at: ago(hours),
  started_at: null,
  completed_at: null,
  due_at: null,
  labels: '',
  assignee_kind: 'ai',
  assigned_user_id: null,
  waiting_for_user_question: null,
  waiting_for_user_options: null,
  credits_cost: 0,
  max_attempts: null,
  ...extra,
});

/** An agent of the workspace as a task's actor (the ids are those of api/account-agents.mjs). */
const actor = (n, name, extra = {}) => ({
  id: 'orkosi-ai',
  kind: 'agent',
  name,
  persona_id: `5e771e00-0000-4000-8000-${String(n).padStart(12, '0')}`,
  face_key: null,
  face_url: null,
  ...extra,
});

const QUESTION = 'The menu has two prices for the flat white: 3.20 on the board and 3.40 on the site. Which one is right?';
const OPTIONS = [
  { id: 'board', label: 'Use the board: 3.20', recommended: true, free_text: false },
  { id: 'site', label: 'Keep the site: 3.40', recommended: false, free_text: false },
  { id: 'other', label: 'Something else', recommended: false, free_text: true },
];

export const seed = () => ({
  homeTasks: [
    task(501, 'Add opening hours to the home page', 'backlog', 2, {
      description: 'Show the opening hours under the picture on the home page. Weekdays 8 to 18, Saturday 9 to 16, closed on Sunday.',
      labels: 'home,content',
      execution: { actual: 'Reported model', vendor: 'OpenAI' },
      credits_cost: 12.3,
    }),
    task(507, 'Correct the price of the flat white', 'waiting_for_user', 3, {
      description: 'The price on the site does not match the board in the cafe.',
      waiting_for_user_question: QUESTION,
      waiting_for_user_options: JSON.stringify(OPTIONS),
      started_at: ago(4),
    }),
    task(506, 'Send the winter menu to the newsletter', 'pending_approval', 5, {
      output_type: 'email',
      waiting_for_user_question: 'The letter is ready. It goes to 214 people once you approve it.',
    }),
    task(505, 'A page for private events by the water', 'in_progress', 1, {
      description: 'A page where people ask for a private evening: a few pictures, how many people fit, and a form.',
      started_at: ago(1),
      priority: 'high',
    }),
    task(504, 'New photo for the top of the site', 'done', 26, {
      output_type: 'image',
      completed_at: ago(26),
      credits_cost: 180,
      completion_notes: 'The new photo is on the home page, cropped for phones and for wide screens.',
    }),
    task(503, 'Connect the table bookings to the calendar', 'failed', 49, {
      failed_reason: 'The calendar refused the connection. Sign in to it again, then retry the task.',
      credits_cost: 240,
      assignee_actor: actor(22, 'Atlas', { face_key: 'mascot-3-7-1' }),
    }),
    // (the task has its own agent: the board names it, as lib/customer-wall does)
    task(502, 'Write three posts about the new roast', 'cancelled', 90, { output_type: 'content', assignee_actor: actor(21, 'Nova') }),
    task(601, 'List the reading evenings of January', 'todo', 7, { product_slug: 'quay-books', output_type: 'content' }),
  ],
  homeTalk: {
    505: [
      {
        id: 1,
        author: 'Orkosi AI',
        author_type: 'agent',
        content: 'I have read your request and I am starting on it now.',
        created_at: ago(1),
        author_person: { name: 'Nova' },
      },
    ],
  },
  homeFiles: {},
  homeViews: [{ id: 'v1', name: 'Mine this week', params: { assignee: 'me' }, is_shared: false }],
  homeSteps: [
    {
      key: 'capability.payments',
      kind: 'completes',
      state: 'open',
      title: 'Payments needs your input',
      fact: 'Connect your payment account to charge your customers.',
      action: { type: 'link', label: 'Connect payments', section: 'payments' },
      task: null,
    },
    {
      key: 'launch.launch_privacy_page',
      kind: 'blocks',
      state: 'open',
      title: 'Fix the failing check: Privacy policy page',
      fact: 'Your site failed this check on 21 Dec: the page is not linked from the footer.',
      action: { type: 'task', label: 'Create task', task: { title: 'Product health: Privacy policy page' } },
      task: null,
    },
  ],
  homeIdeas: [
    {
      key: 'photo_alt',
      label: 'Describe the new photo for people who cannot see it',
      description: 'Add a short description to the photo at the top.',
      output_type: 'code',
      parent: { id: '504', title: 'New photo for the top of the site' },
    },
  ],
  homeGoal: null,
  homeMission: null,
  homeEarlier: [
    {
      id: 3,
      aim: 'Get the menu online and correct.',
      state: 'reached',
      started_at: ago(900),
      ended_at: ago(700),
      spent_credits: 4120,
      allowance_credits: 5000,
    },
  ],
  homeWidgets: null,
  homeTicked: null,
  homeSkipped: [],
  homeChange: true,
});

// ── tasks ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const cardOf = (t) => {
  const [user_state, label, tone] = STATE_OF[t.status];
  return {
    ...t,
    user_state,
    board_column: user_state,
    activity_at: t.updated_at,
    identity: {
      type: t.output_type,
      type_label: { code: 'Code', image: 'Image', email: 'Email', content: 'Content' }[t.output_type] || 'Other',
    },
    progress:
      t.status === 'in_progress'
        ? { stage: 'building', stage_label: 'Building', pct: 42, step_label: 'Writing the form' }
        : { stage: null, pct: 0 },
    presentation: { label: t.status === 'in_progress' && t.paused_at ? 'Paused' : label, tone, reason: null },
    cost: { credits: t.credits_cost, estimated: t.credits_cost ? null : 320, range: null },
    control: { paused: Boolean(t.paused_at), pause_requested: false },
    product: t.product_slug === 'harbor-cafe' ? { slug: 'harbor-cafe', name: 'Harbor Cafe' } : { slug: 'quay-books', name: 'Quay Books' },
    assignee: t.assigned_user_id ? { id: 77, name: 'Ana' } : null,
  };
};
const countsOf = (tasks) => {
  const board = { queued: 0, running: 0, needs_you: 0, done: 0, stopped: 0 };
  for (const t of tasks) board[STATE_OF[t.status][0]] += 1;
  return board;
};
const PEOPLE = [
  { id: 77, kind: 'human', name: 'Ana', email: 'ana@harbor.test', avatar_url: null, role: 'owner', initials: 'AN' },
  { id: 78, kind: 'human', name: 'Tomas', email: 'tomas@harbor.test', avatar_url: null, role: 'member', initials: 'TO' },
];
const find = (state, id) => {
  const found = state.homeTasks.find((t) => t.id === String(id));
  if (!found) throw refuse(404, 'NOT_FOUND', 'Task not found');
  return found;
};
const make = (state, fields) => {
  const id = Math.max(...state.homeTasks.map((t) => Number(t.id))) + 1;
  const made = task(id, fields.title, fields.status || 'todo', 0, {
    ...fields,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  state.homeTasks.unshift(made);
  return made;
};
const talk = (state, id) => (state.homeTalk[id] ||= []);
const say = (state, id, content) => {
  const row = {
    id: 1000 + talk(state, id).length,
    author: 'Ana',
    author_type: 'user',
    content,
    created_at: new Date().toISOString(),
    author_person: { name: 'Ana' },
  };
  talk(state, id).push(row);
  return row;
};

const taskRoutes = {
  'GET /tasks': ({ query, state }) => {
    const tasks = state.homeTasks.filter((t) => !query.product || t.product_slug === query.product);
    return { tasks, page: { limit: 200, offset: 0, total: tasks.length }, meta: { counts: { board: countsOf(tasks) } } };
  },
  'GET /customer/tasks/board': ({ query, state }) => {
    const of = state.homeTasks.filter((t) => !query.product || query.product === 'all' || t.product_slug === query.product);
    const has = (list, value) => !list || String(list).split(',').includes(value);
    const rows = of
      .map(cardOf)
      .filter((t) => has(query.user_state, t.user_state) && has(query.type, t.output_type))
      .filter((t) => !query.q || t.title.toLowerCase().includes(String(query.q).toLowerCase()))
      .filter((t) => !query.assignee || (query.assignee === 'me' ? t.assigned_user_id === 77 : t.assignee_kind === query.assignee));
    const from = Number(query.offset) || 0;
    const limit = Number(query.limit) || 50;
    return {
      data: rows.slice(from, from + limit),
      meta: { total: rows.length, board: countsOf(of), limit, offset: from, has_more: rows.length > from + limit },
      people: PEOPLE,
      products: [],
      types: [],
    };
  },
  'GET /customer/tasks/needs-you': ({ state }) => ({
    data: state.homeTasks
      .filter((t) => STATE_OF[t.status][0] === 'needs_you')
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        product_slug: t.product_slug,
        since: t.updated_at,
        line: t.waiting_for_user_question,
        question: t.waiting_for_user_question,
        kind: t.status === 'pending_approval' ? 'approve' : 'answer',
        waits_for: t.status === 'pending_approval' ? 'your approval' : 'your answer',
        options: t.waiting_for_user_options ? JSON.parse(t.waiting_for_user_options) : [],
        actions: [t.status === 'pending_approval' ? 'approve' : 'answer'],
        product: { slug: t.product_slug, name: 'Harbor Cafe' },
        app_id: '9101',
        url: `/app/9101/tasks/${t.id}`,
      })),
    meta: { count: 2 },
  }),
  'GET /customer/tasks/people': () => ({ data: PEOPLE }),
  'GET /customer/tasks/attempt-limit': () => ({ data: { max: 5 } }),
  'GET /customer/tasks/views': ({ state }) => ({ data: state.homeViews }),
  'POST /customer/tasks/views': ({ body, state }) => {
    const view = { id: `v${state.homeViews.length + 1}`, ...body };
    state.homeViews.push(view);
    return [201, { data: view }];
  },
  'DELETE /customer/tasks/views/:id': ({ params, state }) => {
    state.homeViews = state.homeViews.filter((v) => v.id !== params.id);
    return { data: { deleted: true } };
  },
  'POST /customer/tasks/bulk-assign': ({ body, state }) => {
    for (const id of body.ids) {
      const person = Number(body.assignee_id) || null;
      Object.assign(find(state, id), { assigned_user_id: person, assignee_kind: person ? 'user' : body.assignee_id || 'none' });
    }
    return { data: { assigned: body.ids, missing: [] } };
  },
  'POST /customer/tasks/bulk-delete': ({ body, state }) => {
    state.homeTasks = state.homeTasks.filter((t) => !body.ids.includes(t.id));
    return { data: { deleted: body.ids.length } };
  },
  'POST /tasks/followups/create-all': () => ({ data: { filed: [], existing: 1, failed: [], tasks: 1 } }),
  'POST /tasks/estimate': ({ body }) => ({
    data: {
      credits: 320,
      low: 140,
      high: 900,
      confidence: 'range',
      words:
        body.output_type === 'report'
          ? 'between 1 and 2 credits, billed on what it actually uses'
          : 'between 140 and 900 credits, billed on what it actually uses',
      balance_credits: 48200,
      sufficient: true,
      title: body.title,
    },
  }),
  'POST /customer/agents/tasks': ({ body, state }) => {
    limitHit(state, 'credits'); // (a free workspace out of credits: the refusal names the limit)
    const like = state.homeTasks.find((t) => t.title === body.title && !['done', 'cancelled'].includes(t.status));
    if (like) throw refuse(409, 'DUPLICATE_TASK', `Task #${like.id} already asks for this. Open it, or say what is different.`);
    return [201, { data: make(state, body) }];
  },
  'PATCH /customer/agents/tasks/:id': ({ params, body, state }) => ({ data: Object.assign(find(state, params.id), body) }),
  'GET /customer/agents/tasks/:id/attachments': ({ params, state }) => ({ attachments: state.homeFiles[params.id] || [] }),
  'POST /customer/agents/tasks/:id/attachments': ({ params, files, state }) => {
    find(state, params.id);
    const [f] = files || [];
    if (!f) throw refuse(400, 'VALIDATION_ERROR', 'No file provided');
    const row = {
      id: 1 + (state.homeFiles[params.id]?.length || 0),
      task_id: params.id,
      original_name: f.name,
      mime_type: f.type,
      file_size: f.size,
    };
    (state.homeFiles[params.id] ||= []).push(row);
    return [201, { data: row }];
  },
  'GET /customer/agents/tasks/:id/attachments/:fileId/download': () => file('text/plain', 'note.txt', 'The hours on the door.'),
  'DELETE /customer/agents/tasks/:id/attachments/:fileId': ({ params, state }) => {
    state.homeFiles[params.id] = (state.homeFiles[params.id] || []).filter((f) => String(f.id) !== params.fileId);
    return { data: { deleted: true } };
  },

  'GET /tasks/:id': ({ params, state }) => ({ task: find(state, params.id) }),
  'PATCH /tasks/:id': ({ params, body, state }) => ({ task: Object.assign(find(state, params.id), body) }),
  'DELETE /tasks/:id': ({ params, state }) => {
    find(state, params.id);
    state.homeTasks = state.homeTasks.filter((t) => t.id !== params.id);
    return { data: { deleted: true } };
  },
  'GET /customer/tasks/:id/status': ({ params, state }) => {
    const t = find(state, params.id);
    const on = t.status === 'in_progress';
    const over = t.status === 'done';
    const step = (stage, label, at) => ({ stage, label, at, state: at ? 'done' : 'todo', models: [] });
    return {
      id: t.id,
      title: t.title,
      current_status: t.status,
      stage: on ? 'writing' : t.status,
      progress_percentage: on ? 42 : over ? 100 : 0,
      step_label: on ? 'Writing the form' : null,
      doing_now: on ? { kind: 'writing', text: 'Writing the form where people ask for an evening', since: ago(1) } : null,
      attempt: { n: 1, max: 5 },
      timeline: [
        step('understanding', 'Understanding your request', on || over ? ago(1) : null),
        { ...step('writing', 'Writing code', over ? ago(26) : null), ...(on && { state: 'current' }) },
        step('testing', 'Running tests', over ? ago(26) : null),
        step('review', 'Review', over ? ago(26) : null),
        step('publishing', 'Publishing', over ? ago(26) : null),
      ],
      changed: over ? { files: ['client/src/pages/Home.jsx', 'client/public/hero.jpg'], lines_added: 12 } : { files: [], lines_added: 0 },
      estimated_completion: on ? new Date(NOW + 1800e3).toISOString() : null,
    };
  },
  'GET /customer/tasks/:id/brief': ({ params, state }) => ({
    data: {
      request: find(state, params.id).description,
      delivers: null,
      plan: params.id === '501' ? ['The hours on the home page', 'The same hours in the footer'] : [],
      acceptance: params.id === '501' ? ['The hours are under the picture', 'Sunday reads as closed'] : [],
      review: null,
    },
  }),
  'GET /customer/tasks/:id/control': ({ params, state }) => {
    const t = find(state, params.id);
    return {
      data: { paused: Boolean(t.paused_at), holding: false, paused_at: t.paused_at || null, checkpoint_summary: null, status: t.status },
    };
  },
  'GET /customer/tasks/:id/need': ({ params, state }) => {
    const t = find(state, params.id);
    return { data: { task: { id: t.id, title: t.title, status: t.status }, waiting: t.status === 'waiting_for_user', need: null } };
  },
  'GET /customer/tasks/:id/approvals': ({ params, state }) => {
    if (find(state, params.id).status !== 'pending_approval') return { data: [], page: { total: 0 } };
    const what = 'Send the winter menu to the 214 people of the newsletter.';
    const row = {
      id: 31,
      task_id: params.id,
      operation: 'send_email',
      status: 'pending',
      what,
      why: 'It cannot be called back.',
      risk: 'Everyone on the list gets it.',
      expires_at: new Date(NOW + 86400e3).toISOString(),
    };
    return { data: [{ ...row, card: { title: 'Approve: sending an e-mail to your contacts', summary: what } }], page: { total: 1 } };
  },
  'POST /customer/tasks/:id/approvals/:aid/approve': ({ params, state }) => {
    find(state, params.id).status = 'todo';
    return { data: { approval: { id: params.aid, status: 'approved' }, already_decided: false, task_status: 'todo' } };
  },
  'POST /customer/tasks/:id/approvals/:aid/reject': ({ params, state }) => {
    find(state, params.id).status = 'cancelled';
    return { data: { approval: { id: params.aid, status: 'rejected' }, already_decided: false, task_status: 'cancelled' } };
  },
  'GET /customer/tasks/:id/comments': ({ params, state }) => ({ data: talk(state, params.id) }),
  'POST /customer/tasks/:id/comments': ({ params, body, state }) => [201, { data: say(state, params.id, body.content) }],
  'POST /tasks/:id/comments': ({ params, body, state }) => {
    const t = find(state, params.id);
    if (body.option_id) t.answered_with = body.option_id;
    Object.assign(t, { status: 'todo', waiting_for_user_question: null, waiting_for_user_options: null });
    return [201, { data: say(state, params.id, body.content) }];
  },
  'POST /tasks/:id/activity': ({ params, body, state }) => [201, { data: say(state, params.id, body.message) }],
  'GET /tasks/:id/everything': () => ({
    calls: [
      {
        receipt: { kind: 'reported', usd: 0.00000001 },
        execution: { actual: 'Reported model', requested: 'Original model', fallback: true },
      },
    ],
  }),
  'GET /tasks/:id/credits': ({ params, state }) => {
    const t = find(state, params.id);
    const used = t.status === 'in_progress' ? 134 : t.credits_cost;
    return {
      data: {
        charging_words: 'You pay for what the work uses, never more than its limit.',
        estimated: {
          credits: 320,
          low: 140,
          high: 900,
          range_only: true,
          words:
            body.output_type === 'report'
              ? 'between 1 and 2 credits, billed on what it actually uses'
              : 'between 140 and 900 credits, billed on what it actually uses',
        },
        live: { credits: used },
        budget: {
          spent_credits: used,
          max_credits: t.max_credits || 1200,
          floor_credits: 10,
          ceiling_credits: 7500,
          editable: true,
          paused_at_budget: false,
          stops_at: 'The work pauses at this limit and asks you.',
        },
        restart_spend: used ? { lines: [`The work so far has cost ${used} credits`, 'Starting it again may use up to 1,200 more'] } : null,
        charged: { upfront: 0, usage: used, refunded: 0, total: used },
        ledger: [],
      },
    };
  },
  'PUT /customer/tasks/:id/budget': ({ params, body, state }) => {
    if (body.max_credits > 7500) throw refuse(400, 'BUDGET_TOO_HIGH', 'Your plan allows at most 7,500 credits for one task.');
    return { data: { max_credits: (find(state, params.id).max_credits = body.max_credits) } };
  },
  'PUT /customer/tasks/:id/attempts': ({ params, body, state }) => ({
    data: { max_attempts: (find(state, params.id).max_attempts = body.max_attempts) },
  }),
  'GET /tasks/:id/live-activity': ({ params, state }) => {
    const t = find(state, params.id);
    const e = (id, kind, text, hours) => ({ id, kind, state: 'done', text, detail: null, items: [], at: ago(hours) });
    const entries =
      STATE_OF[t.status][0] === 'queued'
        ? []
        : [
            e('m1', 'milestone', 'The work started', 1),
            e('m2', 'say', 'I will build the page with the parts the site already has, so it looks like the rest.', 0.9),
            e('m3', 'read', 'Read client/src/pages/Home.jsx', 0.8),
            e('m4', 'say', 'Writing the form now: a name, a day, how many people and a message.', 0.4),
          ];
    return {
      data: {
        task_id: Number(t.id),
        active: t.status === 'in_progress',
        terminal: false,
        stage_label: STATE_OF[t.status][1],
        total: entries.length,
        truncated: false,
        entries,
      },
    };
  },
  'GET /tasks/:id/outputs': ({ params }) => ({
    data:
      params.id !== '504'
        ? []
        : [
            {
              id: 71,
              output_type: 'report',
              filename: 'what-changed.md',
              content_preview: '# The new photo\n\nIt shows the terrace in the morning. The old photo is kept in your files.',
              content_length: 86,
              file_size: 86,
              mime_type: 'text/markdown',
              metadata: {},
              created_at: ago(26),
            },
            {
              id: 72,
              output_type: 'data',
              filename: 'items.csv',
              content_preview: 'item,count\n# Mugs,12\nPlates,18',
              mime_type: 'text/csv; charset=utf-8',
            },
            {
              id: 73,
              output_type: 'data',
              filename: 'items.json',
              content_preview: '[\n  {"item":"**Mugs**","count":12}\n]',
              mime_type: 'application/json; charset=utf-8',
            },
          ],
  }),
  'GET /tasks/:id/outputs/:oid/download': () =>
    file('text/markdown', 'what-changed.md', '# The new photo\n\nIt shows the terrace in the morning.'),
  'GET /tasks/:id/followups': ({ params, state }) => ({ data: state.homeIdeas.filter((i) => i.parent.id === params.id) }),
  'POST /tasks/:id/followups/:key/accept': ({ params, state }) => {
    const idea = state.homeIdeas.find((i) => i.key === params.key);
    if (!idea) throw refuse(409, 'FOLLOWUP_NOT_AVAILABLE', 'This follow-up is no longer offered.');
    state.homeIdeas = state.homeIdeas.filter((i) => i !== idea);
    return [201, { data: { task: make(state, { title: idea.label, description: idea.description }) } }];
  },
  'POST /tasks/:id/followups/:key/dismiss': ({ params, state }) => {
    state.homeIdeas = state.homeIdeas.filter((i) => i.key !== params.key);
    return { data: { key: params.key, dismissed: true } };
  },
  'GET /tasks/:id/dependencies': ({ params, state }) => {
    const t = params.id === '506' ? [find(state, '504')] : [];
    return {
      task: { id: params.id },
      depends_on: t.map(({ id, title, status }) => ({ id, title, status })),
      blocked_by: [],
      blocks: [],
      dependents: [],
    };
  },
  'POST /customer/tasks/:id/pause': ({ params, state }) => {
    find(state, params.id).paused_at = new Date().toISOString();
    return { data: { paused: true, holding: false } };
  },
  'POST /customer/tasks/:id/resume': ({ params, state }) => {
    find(state, params.id).paused_at = null;
    return { data: { paused: false } };
  },
  'POST /customer/tasks/:id/checkpoint': () => ({ data: { checkpoint_requested_at: new Date().toISOString() } }),
  'POST /customer/tasks/:id/retry': ({ params, state }) => {
    find(state, params.id).status = 'todo';
    return { data: { id: params.id, status: 'todo' } };
  },
  'POST /customer/tasks/:id/duplicate': ({ params, state }) => {
    const { title, description, output_type } = find(state, params.id);
    return [201, { data: make(state, { title: `${title} (copy)`, description, output_type }) }];
  },
  'POST /tasks/:id/cancel': ({ params, state }) => {
    const t = find(state, params.id);
    if (t.status === 'done') throw refuse(409, 'ALREADY_DONE', 'This task is already done.');
    const previous_status = t.status;
    t.status = 'cancelled';
    return { data: { status: 'cancelled', previous_status, refunded: false } };
  },
  'PATCH /customer/tasks/:id/properties': ({ params, body, state }) => {
    const { labels, ...rest } = body;
    return { data: Object.assign(find(state, params.id), rest, labels ? { labels: labels.join(',') } : {}) };
  },
  'POST /customer/tasks/:id/assign': ({ params, body, state }) => {
    const person = Number(body.assignee_id) || null;
    Object.assign(find(state, params.id), { assigned_user_id: person, assignee_kind: person ? 'user' : body.assignee_id || 'none' });
    return { data: { id: params.id, assigned_user_id: person } };
  },
  'GET /tasks/:id/revert-preview': () => ({ data: { eligible: true, conflicts: [], estimate: { credits: 90, low: 40, high: 160 } } }),
  'POST /tasks/:id/revert': ({ params, state }) => [
    201,
    { data: { revert_task: make(state, { title: `Undo: ${find(state, params.id).title}` }), conflicts: [] } },
  ],
};

// ── the hosting of the product: its app, how it is doing, its goal ────────────────────────────────────────────────
const METRICS = [
  {
    key: 'signups',
    label: 'Sign-ups',
    unit: 'count',
    computed: true,
    source: 'Counted from the people who created an account on your site.',
  },
  {
    key: 'revenue',
    label: 'Revenue',
    unit: 'cents',
    computed: true,
    source: 'Added up from the payments in your connected payment account.',
  },
  { key: 'custom', label: 'Your own number', unit: 'count', computed: false, source: 'The figures you entered yourself.' },
];
const goalView = (state) => ({
  data: {
    goal: state.homeGoal,
    just_closed: null,
    last: null,
    proposal: null,
    suggestion: {
      metric: 'signups',
      currency: null,
      target_value: 40,
      start_value: 12,
      decision_day: day(-30),
      statement: 'Reach 40 sign-ups in a month',
      based_on: 'In the last 30 days this product counted 12 sign-ups.',
    },
    metrics: METRICS,
    limits: { max_days: 365, default_days: 30 },
  },
});
const setGoal = (state, body) => {
  if (body.target_value <= (body.start_value ?? 0)) throw refuse(400, 'GOAL_INVALID', 'The number to reach must be above where it starts.');
  const at = body.start_value ?? 12;
  const def = METRICS.find((m) => m.key === body.metric);
  state.homeGoal = {
    id: 9,
    ...body,
    metric_label: body.metric_label || def.label,
    unit: def.unit,
    start_value: at,
    status: 'active',
    source: def.source,
    numbers: {
      current: at,
      start: at,
      target: body.target_value,
      percent: 0,
      days: { total: 30, elapsed: 0, left: 30, passed: false },
      pace: { state: 'on_pace' },
    },
    words: { headline: `${at} of ${body.target_value} sign-ups`, pace: 'It started today: 1 a day needed until then.' },
    entries: [],
  };
};

const appRoutes = {
  'GET /customer-apps/:id/greeting': () => ({
    data: {
      facts: { name: 'Harbor Cafe' },
      summary: 'Harbor Cafe is online. One task is being built and two wait for you.',
      pending: false,
    },
  }),
  'GET /customer-apps/:id/overview': () => ({
    data: {
      has_site: true,
      live_url: 'https://harbor-cafe.orkosi.app',
      site_url: 'https://harbor-cafe.orkosi.app',
      provisioning: { status: 'done', ready: true },
      pipeline_failure: null,
      stats: { credit_balance_cents: 48200, health_status: 'green', credits_per_dollar: 100 },
    },
  }),
  'GET /customer-apps/:id/launch-readiness': () => ({
    data: {
      status: 'fail',
      checked_at: ago(3),
      pass_count: 18,
      fail_count: 2,
      ran_count: 20,
      total: 108,
      url: 'https://harbor-cafe.orkosi.app',
      rules: [],
    },
  }),
  'GET /customer-apps/:id/pending-changes': ({ state }) => ({
    data: state.homeChange
      ? [
          {
            number: 12,
            kind: 'template_upgrade',
            title: 'A newer version of the site template',
            summary: 'Faster pages and a better menu on phones. Your own changes stay.',
            state: 'ready',
            can_apply: true,
            preview_url: null,
          },
        ]
      : [],
  }),
  'POST /apps/:id/pending-changes/:number/apply': ({ state }) => ((state.homeChange = false), { data: { merged: true } }),
  'POST /apps/:id/pending-changes/:number/dismiss': ({ state }) => ((state.homeChange = false), { data: { closed: true } }),
  'GET /customer-apps/:id/next-steps': ({ state }) => ({ data: { steps: state.homeSteps, more: 4, total: 6, dismiss_days: 14 } }),
  'POST /customer-apps/:id/next-steps/:key/task/estimate': () => ({ data: { credits: 210, low: 90, high: 400 } }),
  'POST /customer-apps/:id/next-steps/:key/task': ({ params, state }) => {
    const step = state.homeSteps.find((s) => s.key === params.key);
    const made = make(state, { title: step.action.task.title });
    step.task = { id: made.id };
    return [201, { data: { task_id: Number(made.id), deduplicated: false, title: made.title } }];
  },
  'POST /customer-apps/:id/next-steps/:key/dismiss': ({ params, state }) => {
    state.homeSteps = state.homeSteps.filter((s) => s.key !== params.key);
    return { data: { key: params.key, dismissed_until: day(-14) } };
  },
  'GET /customer-apps/:id/next-tasks': ({ state }) => ({ data: state.homeIdeas, page: { total: state.homeIdeas.length } }),
  'GET /customer-apps/:id/goal': ({ state }) => goalView(state),
  'POST /customer-apps/:id/goal': ({ body, state }) => (setGoal(state, body), [201, goalView(state)]),
  'POST /customer-apps/:id/goal/replace': ({ body, state }) => (setGoal(state, body), goalView(state)),
  'PATCH /customer-apps/:id/goal': ({ body, state }) => (Object.assign(state.homeGoal, body), goalView(state)),
  'POST /customer-apps/:id/goal/close': ({ state }) => ((state.homeGoal = null), goalView(state)),
};

// ── the mission ───────────────────────────────────────────────────────────────────────────────────────────────────
const sentence = (credits) =>
  `Orkosi may work on Harbor Cafe on its own and spend up to ${credits.toLocaleString('en-US')} credits in total.`;
const CAN = { pause: true, resume: false, stop: true, change_aim: true, add_allowance: true, carry_on: false };
const missionView = (state) => {
  const limits = { min_allowance_credits: 1000, max_allowance_credits: 100000, max_open_tasks: 3 };
  const m = state.homeMission;
  if (!m) return { data: { has_mission: false, platform_enabled: true, mission: null, limits } };
  const over = m.state === 'stopped';
  return {
    data: {
      has_mission: true,
      platform_enabled: true,
      mission: {
        ...m,
        active: !over,
        left_credits: m.allowance_credits - m.spent_credits - 320,
        planner_credits: 60,
        held_credits: over ? 0 : 320,
        can: over ? {} : { ...CAN, pause: m.state !== 'paused', resume: m.state === 'paused' },
        day_limit: { credits: 2500, usual_credits: 2500, least_credits: 500, most_credits: m.allowance_credits },
        spending: { day: { limit_credits: 2500, used_credits: 610, resets_at: new Date(NOW + 36000e3).toISOString() } },
        publishes_by_itself: true,
        stop: { building: 1, finish_may_cost_credits: 580 },
      },
      running: over
        ? []
        : [
            {
              key: 'w1',
              title: 'A page for private events by the water',
              why: 'People ask for it by phone.',
              task_id: 505,
              status: 'in_progress',
              quote_credits: 320,
              max_credits: 900,
            },
          ],
      planned: over
        ? []
        : [{ key: 'w2', title: 'A form to ask for a table', why: 'So a visitor can book.', waits_for: 'It waits for the events page.' }],
      waiting_for_you: over
        ? []
        : [{ task_id: 507, kind: 'answer', title: 'Which price is right?', instructions: QUESTION, link: null, by_mission: true }],
      done: [
        {
          key: 'w0',
          kind: 'task',
          title: 'New photo for the top of the site',
          state: 'done',
          result: 'The new photo is on the home page.',
          task_id: 504,
          cost_credits: 180,
          ended_at: ago(26),
        },
      ],
      standing: over ? [] : [{ kind: 'answer_clients', state: 'answered', words: 'Two people wrote and both have an answer.', at: ago(2) }],
      log: [
        { id: 1, at: ago(2), kind: 'plan', summary: 'Planned the events page first: it is what people ask for most.', cost_credits: 20 },
      ],
      paused_at_stop: over ? [{ key: 'w1', task_id: 505, title: 'A page for private events by the water', charged_credits: 134 }] : [],
      earlier: state.homeEarlier,
      limits,
    },
  };
};
const accept = (body, credits) => {
  if (body.consent !== sentence(credits))
    throw refuse(409, 'CONSENT_CHANGED', 'The allowance or the limits changed since you read the sentence. Read it again, then accept it.');
};
const missionRoutes = {
  'GET /customer-apps/:id/mission': ({ state }) => missionView(state),
  'POST /customer-apps/:id/mission/preview': ({ body, state }) => {
    const credits = body.allowance_credits || (state.homeMission?.allowance_credits || 0) + (body.add_credits || 0);
    return {
      data: {
        can_start: true,
        problems: [],
        allowance_credits: credits,
        consent_sentence: sentence(credits),
        limits: {
          publish_site: body.limits?.publish_site ?? true,
          spend: { credits_total: credits, credits_per_day: 2500 },
          content: {},
          email: {},
          ads: {},
          tasks: {},
        },
        most_one_task_may_cost: 1200,
        max_open_tasks: 3,
        balance_credits: 48200,
        typical_task: { usual_credits: 320, high_credits: 900, covers: 31, covers_at_least: 11, fits_one: true, allowance_for_one: 1200 },
      },
    };
  },
  'POST /customer-apps/:id/mission': ({ body, state }) => {
    accept(body, body.allowance_credits);
    state.homeMission = {
      id: 4,
      aim: body.aim,
      state: 'running',
      state_reason: null,
      state_by: 'owner',
      state_since: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: null,
      waiting_on: {},
      allowance_credits: body.allowance_credits,
      spent_credits: 240,
    };
    return [201, missionView(state)];
  },
  'POST /customer-apps/:id/mission/allowance': ({ body, state }) => {
    accept(body, state.homeMission.allowance_credits + body.add_credits);
    state.homeMission.allowance_credits += body.add_credits;
    return missionView(state);
  },
  'POST /customer-apps/:id/mission/pause': ({ state }) => (
    Object.assign(state.homeMission, { state: 'paused', state_reason: 'You paused the mission.' }),
    missionView(state)
  ),
  'POST /customer-apps/:id/mission/resume': ({ state }) => (
    Object.assign(state.homeMission, { state: 'running', state_reason: null }),
    missionView(state)
  ),
  'PUT /customer-apps/:id/mission/aim': ({ body, state }) => (Object.assign(state.homeMission, { aim: body.aim }), missionView(state)),
  'POST /customer-apps/:id/mission/stop': ({ body, state }) => {
    Object.assign(state.homeMission, {
      state: 'stopped',
      state_reason: 'You stopped the mission.',
      stopped_with: body.answer,
      ended_at: new Date().toISOString(),
    });
    return missionView(state);
  },
  'POST /customer-apps/:id/mission/pieces/:taskId/continue': ({ state }) => missionView(state),
  'POST /customer-apps/:id/mission/pieces/:taskId/discard': ({ state }) => missionView(state),
};

// ── the journey, the roadmap and the widgets ──────────────────────────────────────────────────────────────────────
const step = (key, title, hint, done, xp, section, cta) => ({
  key,
  title,
  short: title,
  hint,
  note: hint,
  status: done ? 'done' : 'todo',
  xp,
  section,
  cta,
  task_id: null,
});
const WAVES = [
  {
    id: 'idea',
    number: 1,
    title: 'Idea',
    tagline: 'A name to build under.',
    status: 'done',
    done: 1,
    total: 1,
    steps: [step('name', 'Pick the name', 'Named in the wizard.', true, 50, 'brand', 'Open brand kit')],
  },
  {
    id: 'identity',
    number: 2,
    title: 'Identity',
    tagline: 'A face and a voice people recognise.',
    status: 'current',
    done: 1,
    total: 2,
    steps: [
      step('logo', 'Set the logo', 'Your logo is in the brand kit.', true, 100, 'brand', 'Design the logo'),
      step(
        'socials',
        'Connect your socials',
        'Link one channel so posts, comments and messages run from here.',
        false,
        100,
        'marketing/social',
        'Connect a channel',
      ),
    ],
  },
  {
    id: 'launch',
    number: 3,
    title: 'Launch',
    tagline: 'A page the world can open and find.',
    status: 'ahead',
    done: 1,
    total: 2,
    steps: [
      step('landing', 'Get the landing page live', 'Your page is online.', true, 200, 'preview', 'See the page'),
      step(
        'search',
        'Connect Google Search Console',
        'See the searches that bring people in.',
        false,
        100,
        'marketing/seo',
        'Connect Search Console',
      ),
    ],
  },
  {
    id: 'traction',
    number: 4,
    title: 'Traction',
    tagline: 'Real people and the first money.',
    status: 'ahead',
    done: 0,
    total: 2,
    steps: [
      step(
        'first_users',
        'Get your first users',
        'Share the link. The first person who signs up finishes this step.',
        false,
        250,
        'analytics/users',
        'See your users',
      ),
      step('stripe', 'Connect Stripe', 'So the product can take its first payment.', false, 200, 'payments', 'Connect Stripe'),
    ],
  },
];
const feature = (id, steps) => {
  const rows = Object.entries(steps).map(([key, done]) => ({ id: key, done }));
  const done = rows.filter((s) => s.done).length;
  return {
    id,
    on_route: true,
    known: true,
    touched: done > 0,
    percent: Math.round((done / rows.length) * 100),
    done,
    total: rows.length,
    steps: rows,
    next: rows.find((s) => !s.done)?.id || null,
  };
};
const FEATURES = [
  feature('hosting', { site: true, live: true, domain: false }),
  feature('seo', { site: true, audit: true, keywords: false, article: false, search_console: false }),
  feature('blog', { article: false, destination: false, published: false }),
  feature('social', { account: false, scheduled: false, published: false }),
  feature('ads', { account: false, campaign: false, running: false }),
  feature('phone', { number: false, call: false }),
  feature('email', { sender: true, contacts: true, sent: true }),
  feature('radar', { monitor: false, scan: false, reviewed: false }),
];
const mile = (key, title, description, extra) => ({
  key,
  title,
  description,
  automatic: true,
  required: true,
  hub_section: null,
  done: false,
  done_at: null,
  evidence: null,
  task: null,
  ...extra,
});
const roadmapView = (state) => {
  const t = state.homeTicked;
  const done = 1 + (t ? 1 : 0);
  return {
    data: {
      stages: [
        {
          key: 'foundation',
          title: 'Foundation',
          description: 'Your product exists and you know who it is for.',
          state: 'open',
          unlocks_when: null,
          done,
          total: 2,
          milestones: [
            mile('site_live', 'Your site is live', 'The product is built and its address answers.', {
              hub_section: 'hosting',
              done: true,
              done_at: ago(400),
              evidence: { kind: 'auto', fact: 'Hosting is running.', known: true },
            }),
            mile('audience_named', 'Say who it is for', 'One sentence on who the product is for.', {
              automatic: false,
              done: Boolean(t),
              done_at: t && new Date().toISOString(),
              evidence: t && { by: 'owner', note: t.note || null },
            }),
          ],
        },
        {
          key: 'launch_ready',
          title: 'Ready to launch',
          description: 'The site passes its checks and sits on your own address.',
          state: 'locked',
          unlocks_when: 'Opens when "Foundation" is complete.',
          done: 0,
          total: 1,
          milestones: [
            mile('own_domain', 'Your own domain is connected', 'The site answers on a domain you own.', {
              hub_section: 'domains',
              evidence: { kind: 'auto', fact: 'No domain of your own is connected.', known: true },
            }),
          ],
        },
      ],
      current_stage: 'foundation',
      complete: false,
      next_milestone: t ? null : { title: 'Say who it is for', stage: 'Foundation' },
      done,
      total: 3,
      readable: true,
    },
  };
};
const CHECKLIST = [
  {
    key: 'logo',
    label: 'Logo',
    hint: 'A logo of your own.',
    kind: 'task',
    status: 'done',
    credits: 0,
    credits_range: null,
    task_id: null,
    section: null,
    cta: null,
  },
  {
    key: 'terms',
    label: 'Terms of service',
    hint: 'A terms page linked from the footer.',
    kind: 'task',
    status: 'todo',
    credits: 210,
    credits_range: null,
    task_id: null,
    section: null,
    cta: null,
  },
  {
    key: 'domain',
    label: 'Your own domain',
    hint: 'Connect your own address instead of the default one.',
    kind: 'link',
    status: 'todo',
    credits: 0,
    credits_range: null,
    task_id: null,
    section: 'hosting',
    cta: 'Add domain',
  },
];
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPr/HwAEhgKAjS5y6wAAAABJRU5ErkJggg==', 'base64');

const otherRoutes = {
  'GET /customer-apps/:id/journey': () => ({
    data: {
      waves: WAVES,
      done: 3,
      total: 7,
      percent: 43,
      xp: 350,
      xp_total: 1000,
      next: 'socials',
      complete: false,
      kind: 'hosted',
      rank: { id: 'swell', title: 'Swell', number: 2, of: 3, next: { id: 'breaker', title: 'Breaker', xp_needed: 50 } },
      ranks: [
        { id: 'ripple', title: 'Ripple', xp: 0, reached: true },
        { id: 'swell', title: 'Swell', xp: 150, reached: true },
        { id: 'breaker', title: 'Breaker', xp: 400, reached: false },
      ],
      features: { percent: 32, done: 7, total: 25, features: FEATURES },
      setup: {},
    },
  }),
  'GET /customer-apps/:id/roadmap': ({ state }) => roadmapView(state),
  'POST /customer-apps/:id/roadmap/milestones/:key/tick': ({ body, state }) => ((state.homeTicked = body), roadmapView(state)),
  'POST /customer-apps/:id/roadmap/milestones/:key/untick': ({ state }) => ((state.homeTicked = null), roadmapView(state)),
  'GET /settings/preferences': ({ state }) => ({
    data: {
      preferences: { dashboard_widgets: state.homeWidgets, chat_style: state.parityStyle, chat_memory: state.parityMemory },
      stored: {},
      defaults: {},
      updated_at: null,
    },
  }),
  'PATCH /settings/preferences': ({ body, state }) => {
    if (body.dashboard_widgets) state.homeWidgets = body.dashboard_widgets;
    if (body.chat_style) state.parityStyle = body.chat_style;
    return {
      data: { preferences: { dashboard_widgets: state.homeWidgets, chat_style: state.parityStyle, chat_memory: state.parityMemory } },
    };
  },
  'GET /customer-apps/:id/launch-checklist': ({ state }) => {
    const items = CHECKLIST.map((i) => (state.homeSkipped.includes(i.key) ? { ...i, status: 'skipped' } : i));
    return { data: { app: { id: 9101 }, items, done: 1, total: 3 } };
  },
  'POST /customer-apps/:id/launch-checklist/task': ({ body, state }) => [
    201,
    { data: { task_id: Number(make(state, { title: body.key }).id), deduplicated: false } },
  ],
  'POST /customer-apps/:id/launch-checklist/skip': ({ body, state }) => {
    state.homeSkipped = body.skipped ? [...state.homeSkipped, body.key] : state.homeSkipped.filter((k) => k !== body.key);
    return { data: { items: CHECKLIST, done: 1, total: 3 } };
  },
  'GET /customer-apps/:id/site-shot': () => file('image/png', null, PIXEL),
  'GET /customer-apps/:id/insights': ({ query, state }) => {
    const days = Array.from({ length: parseInt(query.range, 10) || 30 }, (_, n, all = parseInt(query.range, 10) || 30) => day(all - 1 - n));
    const mine = state.homeTasks.filter((t) => t.product_slug === 'harbor-cafe');
    // (the server's lib/task-counts: every status with its count, the total, the board's columns)
    const statuses = {};
    for (const t of mine) statuses[t.status] = (statuses[t.status] || 0) + 1;
    return {
      data: {
        range: query.range,
        credits_per_dollar: 100,
        credits: {
          balance_cents: 48200,
          debited_in_range_cents: 2140,
          deposited_in_range_cents: 5000,
          trend: days.map((d, n) => ({ day: d, debited_cents: (n * 37) % 160, deposited_cents: 0, balance_cents: 48200 })),
        },
        spend: { current_month_cents: 2140, previous_month_cents: 3380, monthly: [] },
        tasks: {
          counts: { total: mine.length },
          statuses,
          board: countsOf(mine),
          open: 4,
          activity: days.map((d, n) => ({ day: d, created: (n * 5) % 4, completed: (n * 3) % 3, failed: 0 })),
          recent: mine.map(({ id, title, status, updated_at }) => ({ id, title, status, updated_at })),
        },
        // (lib/dashboard-insights/health-signals: green, yellow, red or unknown; the server never says "healthy")
        health: { status: 'green', uptime_30d_pct: 99.9, checks_total: 6, checks_failing: 0, last_check_at: ago(0.2) },
        traffic: {
          visitors_7d: 412,
          pageviews_7d: 1190,
          tracking_installed: true,
          daily: days.slice(-7).map((d, n) => ({ day: d, visitors: 40 + ((n * 17) % 45), pageviews: 120 + ((n * 41) % 110) })),
          top_pages: [
            { path: '/', views: 640 },
            { path: '/menu', views: 388 },
          ],
        },
        // (routes/customer-apps/insights appSummary: the app's own status word; `paused` as lib/hosting/pause-explain
        // ownerPause: null, or the kind of the pause with its days — a test sets state.r2Paused)
        app: { id: 9101, name: 'Harbor Cafe', slug: 'harbor-cafe', status: 'active', product_slug: 'harbor-cafe' },
        environments: {
          production: {
            status: 'live',
            url: 'https://harbor-cafe.orkosi.app',
            last_deploy_at: ago(26),
            commit_sha: 'a41c09e77b',
            paused: state.r2Paused || null,
          },
          dev: { status: 'live', url: null, last_deploy_at: ago(20), commit_sha: 'c02f1d3e18', paused: null },
        },
        deployments: [],
        warnings: [],
      },
    };
  },
};

export const routes = { ...taskRoutes, ...appRoutes, ...missionRoutes, ...otherRoutes };
