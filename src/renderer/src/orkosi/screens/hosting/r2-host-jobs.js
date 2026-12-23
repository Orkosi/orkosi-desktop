/**
 * r2-host-jobs.js — the pure part of the Jobs page, the website's rules (hosting/jobs/jobs-format.js): a schedule in
 * words, its stored form under them when the two differ, when a job runs next, how long runs are kept, and the
 * words of a background job's row from the shape the server answers (`queued_at`, `started_at`, `duration_ms`:
 * backend lib/hosting/app-jobs.js normalizeBackground). No React; tested in test/r2-host-jobs.test.js.
 */

/** @param {number} n @param {string} unit */
const plural = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/**
 * The schedule of a job in words. A cron part of the product that nothing fires yet says so; a schedule the server
 * could not put in words shows its stored form.
 * @param {{ scheduled?: boolean, schedule?: string|null, schedule_text?: string|null }} job
 */
export function scheduleWords(job) {
  const words = job?.schedule_text || job?.schedule || null;
  if (!job?.scheduled) return words ? `${words} (starts with the next deploy)` : 'Not scheduled yet';
  return words || 'Not scheduled yet';
}

/** The stored expression, shown under the words only when the two differ. */
export function scheduleExpression(job) {
  return job?.schedule && job?.schedule_text ? job.schedule : null;
}

/** A period in seconds in words: 300 → "5 minutes", 3600 → "1 hour", 86400 → "1 day". */
export function periodWords(seconds) {
  const s = Math.round(Number(seconds));
  if (!Number.isFinite(s) || s <= 0) return null;
  if (s % 86400 === 0) return plural(s / 86400, 'day');
  if (s % 3600 === 0) return plural(s / 3600, 'hour');
  if (s % 60 === 0) return plural(s / 60, 'minute');
  return plural(s, 'second');
}

/**
 * When a job runs next. A job that is off, not scheduled, or in a paused environment has no next run; a repeating
 * schedule ("every 5 minutes") has no fixed clock time, so it reads "Within 5 minutes". `at` is the moment to show
 * as a date when there is one, else null.
 * @param {{ scheduled?: boolean, enabled?: boolean, next_run_at?: string|null, next_run_within_sec?: number|null }} job
 * @param {{ paused?: boolean }} [opts]
 * @returns {{ text: string, at: string|null }}
 */
export function nextRun(job, { paused = false } = {}) {
  if (!job?.scheduled) return { text: 'Not scheduled', at: null };
  if (!job.enabled) return { text: 'Switched off', at: null };
  if (paused) return { text: 'Paused', at: null };
  if (job.next_run_at) return { text: '', at: job.next_run_at };
  const period = periodWords(job.next_run_within_sec);
  return { text: period ? `Within ${period}` : 'Not known yet', at: null };
}

/**
 * How long recorded runs are kept (meta.retention_days): a number of days, 0 = no time limit. Unknown says nothing
 * rather than a number nobody read.
 * @param {number|null|undefined} days
 */
export function retentionWords(days) {
  const n = Number(days);
  if (days === null || days === undefined || !Number.isFinite(n) || n < 0) return '';
  if (n === 0) return 'Runs are kept with no time limit.';
  return `Runs are kept for ${plural(Math.trunc(n), 'day')}.`;
}

/** A background job's state, in words and a tone. */
const JOB_STATUS = { queued: ['Queued', 'warn'], running: ['Running', 'info'], done: ['Finished', 'ok'], failed: ['Failed', 'bad'] };
export const jobStatus = (status) => (Object.hasOwn(JOB_STATUS, status) ? JOB_STATUS[status] : ['Unknown', 'muted']);

/**
 * The words of one background job's row, from the server's shape: when it was put aside (`queued_at`), when it
 * started ("Not started" before it starts), how long it took ("Still running" while it runs; nothing before it
 * starts or when the server measured nothing). A row without `queued_at` says nothing in that column, never
 * another field's date.
 * @param {{ status?: string, queued_at?: string|null, started_at?: string|null, duration_ms?: number|null }} job
 * @param {(ms: number) => string} took how a duration is written
 */
export function backgroundWords(job, took) {
  const queued = job?.queued_at || null;
  const started = job?.started_at || null;
  let lasted = '';
  if (job?.status === 'running') lasted = 'Still running';
  else if (started && job.duration_ms !== null && job.duration_ms !== undefined) lasted = took(job.duration_ms);
  return { queued, started: started || 'Not started', lasted };
}
