/**
 * _activity.js — what one row of the activity says to a person: who, what, on which thing. The same rules as the
 * website's page: a row without a person of the workspace is Orkosi's; a step between two states that read the same
 * is not an event; an amount of zero is not shown; a commit's own words never are.
 */
import { STATUS_WORDS } from '../../../desktop.js';
import { fmt } from '../../kit.jsx';
import { chargedSuffix } from './r2-acct-account.js';

export const KINDS = [
  { value: '', label: 'All activity' },
  { value: 'task', label: 'Tasks' },
  { value: 'deploy', label: 'Deploys' },
  { value: 'provisioning', label: 'Setup' },
  { value: 'billing', label: 'Credits' },
  { value: 'team', label: 'Team' },
  { value: 'database', label: 'Database' },
  { value: 'booking', label: 'Bookings' },
];
export const DAYS = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
];

const tailOf = (row) =>
  String(row.action || '')
    .split('.')
    .pop();
const words = (s) => fmt.words(s).toLowerCase();
const statusOf = (s) => STATUS_WORDS[s] || fmt.words(s);
const quoted = (t) => (t ? `“${t.length > 90 ? `${t.slice(0, 87)}…` : t}”` : '');
const FAILED = /fail|error|blocked|rolled_back|abandoned|cancel/;

function whoOf(row, me) {
  if (row.actor_user_id !== null && row.actor_user_id !== undefined)
    return String(row.actor_user_id) === String(me) ? 'You' : row.actor || 'A teammate';
  return 'Orkosi';
}

function taskLine(row, who) {
  const d = row.details || {};
  const name = `${d.task_id ? `Task #${d.task_id}` : 'A task'} ${quoted(row.title)}`.trim();
  if (tailOf(row) === 'created') return `${who} created ${name}`;
  if (!d.to) return `${name} updated`;
  const now = statusOf(d.to);
  const before = d.from ? statusOf(d.from) : '';
  return before === now ? null : `${name} is now “${now}”${before ? ` (was “${before}”)` : ''}`;
}

function deployLine(row) {
  const d = row.details || {};
  const tail = tailOf(row);
  const what = { promote: 'Promotion', rollback: 'Rollback' }[d.trigger] || 'Deployment';
  const state =
    {
      live: 'is live',
      failed: `failed${d.error ? `: ${String(d.error).slice(0, 120)}` : ''}`,
      superseded: 'was replaced by a newer one',
      rolled_back: 'was rolled back',
    }[tail] || `is ${words(tail)}`;
  return `${what} to ${d.env === 'prod' ? 'production' : 'development'} ${state}${d.task_id && row.title ? `: ${quoted(row.title)}` : ''}`;
}

function billingLine(row, who, credits) {
  const d = row.details || {};
  const cents = Math.abs(Math.round(Number(d.amount_cents) || 0));
  if (!cents) return null;
  const amount = credits(cents);
  const task = d.task_id ? `Task #${d.task_id}` : '';
  const category = words(d.category);
  switch (tailOf(row)) {
    case 'spend':
      return `${amount} spent on ${category === 'task' && task ? task : category && category !== 'other' ? category : d.description || 'usage'}${chargedSuffix(d, credits)}`;
    case 'refund':
      return `${amount} refunded${task ? ` for ${task}` : ''}`;
    case 'purchase':
      return `${who} bought ${amount}`;
    case 'grant':
      return `${amount} added to your balance${d.reference_type ? ` (${words(d.reference_type)})` : ''}`;
    default:
      return `${amount} ${words(tailOf(row))}`;
  }
}

function setupLine(row) {
  const n = row.details?.attempt ? ` (attempt ${row.details.attempt})` : '';
  const why = row.title ? `: ${row.title}` : '';
  const tail = tailOf(row);
  if (tail === 'done') return `Product setup finished${n}`;
  if (tail === 'running') return `Product setup started${n}`;
  if (tail === 'retry_scheduled') return `A setup step failed${n} and is tried again${why}`;
  if (tail === 'error' || tail === 'abandoned') return `Setup failed${n}${why}`;
  return `Setup ${words(tail)}${n}`;
}

function databaseLine(row, who) {
  const d = row.details || {};
  const tail = tailOf(row);
  const what = `${tail.startsWith('restore') ? 'Restore' : 'Backup'} of the ${d.env === 'prod' ? 'production' : 'development'} database`;
  const by = who === 'Orkosi' ? '' : `, started by ${who === 'You' ? 'you' : who}`;
  if (tail.endsWith('completed')) return `${what} completed${by}`;
  if (tail.endsWith('failed')) return `${what} failed${d.message ? `: ${d.message}` : ''}`;
  return `${what} is running${by}`;
}

/** The sentence of a row, or null when it is not something a person sees. `credits` says an amount of ledger cents. */
export function sentenceOf(row, me, credits) {
  const who = whoOf(row, me);
  const d = row.details || {};
  switch (row.kind) {
    case 'task':
      return taskLine(row, who);
    case 'deploy':
      return deployLine(row);
    case 'provisioning':
      return setupLine(row);
    case 'billing':
      return billingLine(row, who, credits);
    case 'team':
      return tailOf(row) === 'joined'
        ? `${d.email || 'A teammate'} joined as ${d.role || 'member'}`
        : `${d.email || 'Someone'} was invited as ${d.role || 'member'}${d.status && d.status !== 'pending' ? ` (${words(d.status)})` : ''}`;
    case 'database':
      return databaseLine(row, who);
    case 'booking':
      return row.title || 'An appointment changed';
    case 'content':
      return row.title || d.message || 'Your blog autopilot schedule changed';
    default:
      return 'Something changed on your account';
  }
}

const ICONS = {
  task: 'list-todo',
  deploy: 'rocket',
  provisioning: 'server',
  billing: 'coins',
  team: 'users',
  database: 'database',
  booking: 'calendar-check',
  content: 'file-check',
};
export function iconOf(row) {
  const tail = tailOf(row);
  const bad = row.kind !== 'booking' && (FAILED.test(tail) || (row.kind === 'task' && FAILED.test(String(row.details?.to || ''))));
  const good = ['live', 'done', 'joined'].includes(tail) || tail.endsWith('completed') || row.details?.to === 'done';
  return { icon: bad ? 'circle-alert' : ICONS[row.kind] || 'clock', tone: bad ? 'bad' : good ? 'ok' : undefined };
}

/** The page of the app a row leads to: `[page id, params]`, or null. */
export function placeOf(row) {
  const task = row.details?.task_id;
  if ((row.kind === 'task' || row.kind === 'billing') && task) return ['tasks', { task: Number(task) }];
  const page = { deploy: 'deploys', provisioning: 'setup', billing: 'credits', team: 'team', database: 'database', booking: 'bookings' }[
    row.kind
  ];
  return page ? [page, {}] : null;
}
