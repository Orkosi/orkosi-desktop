/** _agents.js — the words and the plain data of the agents' page: routines, limits, what a form sends. */
import { fmt } from '../../kit.jsx';

export const ACTION_WORDS = {
  board_create_card: 'created a task',
  board_move_card: 'moved a task',
  board_comment: 'commented on a task',
  board_assign_card: 'assigned a task',
  board_send_back: 'sent a task back',
  handoff_to_agent: 'handed the discussion over',
};
export const ASKS = { deploy: 'wants to deploy', delete: 'wants to cancel a task', big_spend: 'wants to spend' };
export const CADENCE = { hourly: 'looks every hour', daily: 'looks once a day', weekly: 'posts once a week' };

// ── what an agent may not do ──────────────────────────────────────────────────────────────────────────────────────
export const BLOCKABLE = [
  ['deploy', 'Deploy', 'Moving a task into a deploying column.'],
  ['delete', 'Delete', 'Cancelling a task or removing anything.'],
  ['spend', 'Spend credits', 'Any action with a price on it.'],
  ['send_email', 'Send email', 'Mail to teammates or customers.'],
  ['send_telegram', 'Send Telegram', 'Messages through the workspace bot.'],
  ['create_tasks', 'Create tasks', 'New tasks on the board.'],
  ['edit_code', 'Edit code', "Changes to a product's code."],
  ['billing', 'Touch billing', 'Plans, invoices, payment methods.'],
];
export const AUDIENCES = [
  ['owner_only', 'Owner only', 'Only the workspace owner and admins can start it.'],
  ['team', 'The team', 'Every teammate of the workspace.'],
  ['customers', 'Customers too', "Teammates and the product's customers."],
];
export const AUTONOMY = [
  ['suggest_only', 'Suggest only', 'Reads the board, proposes; never writes.'],
  ['ask_before_acting', 'Ask before acting', 'Every write waits for your yes.'],
  ['act_and_report', 'Act and report', 'Acts within its limits, tells you after.'],
];

const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const minutesOf = (words) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(words || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const listOfWords = (text, most) =>
  String(text || '')
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, most);
export const whole = (value, most, least = 0) => Math.min(most, Math.max(least, Math.floor(Number(value) || 0)));

/** An agent as its form holds it; a new one starts with the server's own defaults. */
export function formOf(agent) {
  const l = agent?.limits || {};
  return {
    name: agent?.name || '',
    role: agent?.role || '',
    goals: agent?.goals || '',
    tone: agent?.tone || '',
    face_key: agent?.face_key || 'mascot',
    face_url: agent?.face_url || null,
    instructions: agent?.instructions || '',
    memory: agent?.memory || '',
    credit_cap_cents: agent?.credit_cap_cents ?? 200,
    daily_cap_cents: agent?.daily_cap_cents ?? 500,
    max_turns_per_session: agent?.max_turns_per_session ?? 4,
    approvals: { deploy: true, delete: true, big_spend: true, ...(agent?.approvals || {}) },
    telegram: Boolean(agent?.reach?.includes('telegram')),
    web: agent ? Boolean(agent.reach?.includes('web')) : true,
    is_manager: agent?.is_manager === true,
    limits: {
      blocked: l.actions_blocked || [],
      products: (l.products || []).join(', '),
      topics: (l.topics_off_limits || []).join(', '),
      areas: (l.data?.areas || []).join(', '),
      personal: l.data?.customer_pii !== false,
      perAction: l.spend?.per_action_cents || 0,
      askAbove: l.spend?.ask_above_cents || 0,
      quiet: Boolean(l.quiet_hours),
      from: l.quiet_hours ? clock(l.quiet_hours.from) : '22:00',
      to: l.quiet_hours ? clock(l.quiet_hours.to) : '07:00',
      turns: l.rate?.turns_per_hour || 0,
      messages: l.rate?.messages_per_day || 0,
      audience: l.audience || 'team',
      autonomy: l.autonomy || 'act_and_report',
    },
  };
}

/** The body an agent is saved with. */
export function bodyOf(form, isNew) {
  const { limits: l, web, telegram, is_manager: manager, ...rest } = form;
  const from = minutesOf(l.from);
  const to = minutesOf(l.to);
  return {
    ...rest,
    credit_cap_cents: whole(form.credit_cap_cents, 100000),
    daily_cap_cents: whole(form.daily_cap_cents, 1000000),
    max_turns_per_session: whole(form.max_turns_per_session, 50, 1),
    reach: [web && 'web', telegram && 'telegram'].filter(Boolean),
    ...(isNew ? {} : { is_manager: manager }),
    limits: {
      actions_blocked: l.blocked,
      products: listOfWords(l.products, 50),
      data: { customer_pii: l.personal, areas: listOfWords(l.areas, 30) },
      spend: { per_action_cents: whole(l.perAction, 1000000), ask_above_cents: whole(l.askAbove, 1000000) },
      quiet_hours: l.quiet && from !== null && to !== null ? { from, to, tz_offset_minutes: -new Date().getTimezoneOffset() } : null,
      rate: { turns_per_hour: whole(l.turns, 10000), messages_per_day: whole(l.messages, 100000) },
      audience: l.audience,
      topics_off_limits: listOfWords(l.topics, 30),
      autonomy: l.autonomy,
    },
  };
}

// ── routines ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const ownZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const oneAgent = (kind) => kind === 'support_review' || kind === 'web_watch';
export const needsOf = (options, preset) => options?.presets?.find((p) => p.key === preset)?.needs || [];

export function routineForm(routine) {
  const s = routine?.schedule || {};
  return {
    kind: routine?.kind || 'discussion',
    name: routine?.name || '',
    prompt: routine?.prompt || '',
    agent_ids: routine?.agent_ids || [],
    preset: s.preset || 'daily',
    time: s.time || '09:00',
    weekday: s.weekday ?? 1,
    cron: s.cron || '',
    timezone: s.timezone || ownZone(),
    max_turns: Number(routine?.max_turns) || 6,
    credit_cap_cents: routine ? Number(routine.credit_cap_cents) || 0 : 400,
    app_id: '',
    send_when_allowed: routine?.send_when_allowed === true,
    watch_url: routine?.watch_url || '',
  };
}

/** The schedule as the server takes it: only what its choice asks for. */
export function scheduleOf(form, options) {
  const needs = needsOf(options, form.preset);
  return {
    preset: form.preset,
    ...(needs.includes('time') || ['hourly', 'every_6_hours'].includes(form.preset) ? { time: form.time || '00:00' } : {}),
    ...(needs.includes('weekday') ? { weekday: Number(form.weekday) } : {}),
    ...(needs.includes('cron') ? { cron: form.cron.trim() } : {}),
    timezone: form.timezone.trim(),
  };
}

/** What a routine is saved with. An edit never sends the kind, and the schedule only when it was changed. */
export function routineBody(form, routine, options) {
  const schedule = scheduleOf(form, options);
  const same = routine && JSON.stringify(schedule) === JSON.stringify(scheduleOf(routineForm(routine), options));
  return {
    name: form.name.trim(),
    prompt: form.prompt.trim(),
    agent_ids: oneAgent(form.kind) ? form.agent_ids.slice(-1) : form.agent_ids,
    ...(routine ? {} : { kind: form.kind }),
    ...(same ? {} : { schedule }),
    ...(form.kind === 'discussion'
      ? { max_turns: whole(form.max_turns, 50, 1), credit_cap_cents: whole(form.credit_cap_cents, 100000) }
      : {}),
    ...(form.kind === 'support_review'
      ? { ...(form.app_id ? { app_id: form.app_id } : {}), send_when_allowed: form.send_when_allowed }
      : {}),
    ...(form.kind === 'web_watch' ? { watch_url: form.watch_url.trim() } : {}),
  };
}

/** What still stops a save, or ''. The server checks all of it again. */
export function routineMissing(form, routine, options) {
  if (!form.name.trim()) return 'Give the routine a name.';
  if (form.kind === 'web_watch' && !/^https?:\/\/\S+\.\S+/i.test(form.watch_url.trim()))
    return 'Write the address of the page, starting with https://.';
  if (form.kind === 'support_review' && !routine && !form.app_id) return 'Choose the product whose conversations are read.';
  if (form.kind !== 'support_review' && !form.prompt.trim())
    return form.kind === 'web_watch' ? 'Say what to watch on the page.' : 'Write what the routine is about.';
  if (!form.agent_ids.length) return oneAgent(form.kind) ? 'Pick the agent that does it.' : 'Pick at least one agent.';
  if (needsOf(options, form.preset).includes('cron') && form.cron.trim().split(/\s+/).length !== 5)
    return 'Write the five cron fields: minute, hour, day of month, month and day of week.';
  return '';
}

/** "Fri 11 Dec, 09:00" on the clock of the routine's own zone. */
export function runTime(iso, zone) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const how = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' };
  const words = zone === 'UTC' || !zone ? 'UTC' : `${zone.split('/').pop().replace(/_/g, ' ')} time`;
  return `${d.toLocaleString(undefined, { ...how, timeZone: zone || 'UTC' })} ${words}`;
}

export function routineState(r) {
  if (r.enabled) return null;
  return r.paused_reason ? { label: 'Stopped itself', tone: 'bad' } : { label: 'Paused', tone: 'muted' };
}
const RUNS = {
  running: ['Running', 'info'],
  ok: ['Done', 'ok'],
  nothing: ['Nothing to do', 'muted'],
  failed: ['Failed', 'bad'],
  skipped: ['Skipped', 'muted'],
};
export const STARTED = { schedule: 'On schedule', manual: 'Run by hand', assistant: 'Run by your assistant' };
export const runState = (run) => RUNS[run.status] || [fmt.words(run.status), 'muted'];
