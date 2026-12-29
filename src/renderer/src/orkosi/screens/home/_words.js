/**
 * _words.js — the words and small rules the pages of Home share: the states of a task as the website says them,
 * credits and money (one credit is one US cent), and which page of the bar a section of the website is.
 */
import { fmt } from '../../kit.jsx';
import { codeOutput } from '../../../task-words.js';

const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);

/** The five states a person follows a task by, in the website's order. */
export const STATES = [
  { id: 'needs_you', label: 'Needs you', tone: 'warn' },
  { id: 'running', label: 'Running', tone: 'info' },
  { id: 'queued', label: 'Queued', tone: 'muted' },
  { id: 'done', label: 'Done', tone: 'ok' },
  { id: 'stopped', label: 'Stopped', tone: 'bad' },
];
export const TYPES = [
  ['code', 'Code'],
  ['design', 'Design'],
  ['content', 'Content'],
  ['image', 'Image'],
  ['video', 'Video'],
  ['pdf', 'PDF'],
  ['report', 'Report'],
  ['email', 'Email'],
  ['data', 'Data'],
  ['migration', 'Migration'],
  ['infra', 'Infrastructure'],
  ['bug', 'Bug fix'],
  ['research', 'Research'],
  ['other', 'Other'],
];
export const PRIORITIES = [
  ['critical', 'Critical'],
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
];
export const typeWord = (id) => TYPES.find(([key]) => key === id)?.[1] || fmt.words(id);

const PRESENTED = { success: 'ok', warning: 'warn', info: 'info', destructive: 'bad', danger: 'bad', error: 'bad' };
/** The server's own word per state (its lib/task-status-labels.js), for the routes that send the state alone. */
const LABELS = {
  backlog: 'Parked',
  triage: 'Being scheduled',
  todo: 'Queued',
  queued: 'Queued',
  pending: 'Waiting',
  pending_approval: 'Needs approval',
  in_progress: 'Running',
  blocked: 'Blocked',
  fix_needed: 'Improving',
  waiting_for_user: 'Needs your answer',
  on_hold: 'On hold',
  review: 'In review',
  review_claimed: 'In review',
  approved: 'Approved',
  verified: 'Verified',
  merge_pending: 'Integrating',
  merging: 'Integrating',
  merged: 'Integrating',
  done: 'Live',
  completed: 'Live',
  failed: 'Did not complete',
  cancelled: 'Cancelled',
  rejected_by_guard: 'Rejected',
  platform_fault: 'Orkosi is fixing this',
  superseded: 'Rewritten',
  archived: 'Archived',
};
const BY_STATUS = {
  waiting_for_user: 'warn',
  pending_approval: 'warn',
  failed: 'bad',
  blocked: 'bad',
  cancelled: 'muted',
  on_hold: 'warn',
  fix_needed: 'warn',
  done: 'ok',
  merged: 'ok',
  approved: 'ok',
  verified: 'ok',
};
/** The word and tone of a task's state: the server's own when it sends them, else the state's. */
export function stateOf(task) {
  const shown = task?.presentation;
  if (shown?.label) return { label: shown.label, tone: PRESENTED[shown.tone] || 'muted' };
  const status = String(task?.status || '');
  const tone = BY_STATUS[status] || (['in_progress', 'review', 'merging', 'merge_pending'].includes(status) ? 'info' : 'muted');
  return { label: (task?.paused_at && status === 'in_progress' ? 'Paused' : LABELS[status]) || fmt.words(status), tone };
}

// ── what may be done with a task (the website's own rule: which of its actions a state offers) ─────────────────────
const ENDED = 'done completed failed cancelled archived superseded rejected_by_guard platform_fault merged'.split(' ');
const DELIVERED = ['merged', 'done', 'completed', 'superseded'];
const RETRY = ['failed', 'cancelled', 'blocked', 'waiting_for_user', 'on_hold', 'archived'];
export const isEnded = (task) => ENDED.includes(task?.status);
export function mayDo(task, control = {}) {
  const status = task?.status;
  const ended = isEnded(task);
  const paused = Boolean(control.paused || task?.paused_at);
  const waits = status === 'waiting_for_user' || status === 'pending_approval';
  return {
    build: codeOutput(task) && !ended && !['merging', 'merge_pending'].includes(status),
    pause: !ended && !paused && !waits && !['merging', 'merge_pending'].includes(status),
    resume: paused && !ended,
    checkpoint: !ended && !paused && status === 'in_progress',
    retry: RETRY.includes(status),
    cancel: !DELIVERED.includes(status) && !['merging', 'cancelled', 'archived'].includes(status),
    edit: !ended,
  };
}

// ── credits and money ─────────────────────────────────────────────────────────────────────────────────────────────
export const money = (credits) => fmt.money(whole(credits), 'USD');
const round = (credits) => (whole(credits) % 100 ? money(credits) : `$${(whole(credits) / 100).toLocaleString()}`);
/** 1,251 credits */
export const creditsFigure = (n) => `${whole(n).toLocaleString()} ${whole(n) === 1 ? 'credit' : 'credits'}`;
/** 50,000 credits ($500) */
export const creditsWords = (n) => `${creditsFigure(n)} (${round(n)})`;
/** $500 (50,000 credits) */
export const choiceWords = (n) => `${round(n)} (${creditsFigure(n)})`;
/** An estimate as the server quotes it: a range while too little is known for one number. */
export function quoteWords(q) {
  if (!q) return '';
  if (q.words) return fmt.words(q.words);
  const low = q.low ?? q.estimate_low_credits;
  const high = q.high ?? q.estimate_high_credits;
  if ((q.range_only || q.confidence === 'range' || q.credits === null || q.credits === undefined) && high > low)
    return `Between ${whole(low).toLocaleString()} and ${creditsFigure(high)}`;
  return q.credits === null || q.credits === undefined ? '' : whole(q.credits) === 0 ? 'Free' : `About ${creditsFigure(q.credits)}`;
}

// ── a section of the website → the page of the bar that is it ─────────────────────────────────────────────────────
const PAGE_OF = {
  hosting: 'hosting',
  domains: 'hosting-domains',
  launch: 'launch-readiness',
  billing: 'plan',
  deploy: 'deploys',
  telemetry: 'app-health',
  settings: 'setup',
  analytics: 'analytics-visitors',
  'analytics/visitors': 'analytics-visitors',
  'analytics/users': 'analytics-users',
  'analytics/revenue': 'analytics-revenue',
  'marketing/seo': 'seo',
  'marketing/blog': 'blog',
  'marketing/ads': 'ads',
  'marketing/social': 'social',
  'marketing/connections': 'marketing-connections',
  'marketing/inbox': 'marketing-inbox',
  'marketing/phone': 'marketing-phone',
  'marketing/brand-radar': 'marketing-brand-radar',
  'email/sender': 'email-sender',
  'email/contacts': 'email-contacts',
  'email/campaigns': 'email-campaigns',
  'env-vars': 'config-vars',
  // (the website's editor is not a page of the app: its code is read on Code and changed on this computer)
  editor: 'code',
};
const SAME =
  'dashboard tasks mission journey preview code environments brand files email leads crm bookings payments integrations install credits invoices builds pipeline database architecture widgets team activity'.split(
    ' ',
  );
export function pageOf(section) {
  const s = String(section || '').replace(/^\/|[?#].*$/g, '');
  if (PAGE_OF[s]) return PAGE_OF[s];
  if (SAME.includes(s)) return s;
  const first = s.split('/')[0];
  return PAGE_OF[first] || (SAME.includes(first) ? first : null);
}

/** Options the server keeps as text in one place and as a list in another. */
export function optionsOf(value) {
  if (Array.isArray(value)) return value;
  try {
    const read = JSON.parse(value);
    return Array.isArray(read) ? read : [];
  } catch {
    return [];
  }
}
/** What a finished task says of itself; a machine's record (JSON after a word) is not for reading. */
export function notesOf(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  const reason = /\{\s*"reason"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(s);
  if (!reason) return s;
  try {
    return JSON.parse(reason[1]);
  } catch {
    return '';
  }
}
/** The day of a `YYYY-MM-DD`, never moved by the reader's time zone. */
export const dayWords = (day) => (day ? fmt.date(`${String(day).slice(0, 10)}T12:00:00`) : '');
/** 13 Dec at 14:50 */
export const whenWords = (at) => fmt.time(at).replace(', ', ' at ');
