/**
 * r2-home-model.js — the pure half of the Home dashboards, ported from the website's own models (no React, no
 * network: test/r2-home-model.test.js runs it as is):
 *
 *   taskBuckets       lib/task-buckets.js — every task of the product in ONE of five states that sum to the total
 *   healthWords       dashboard/HealthSection.js healthCopy — the server's green/yellow/red/unknown as a word
 *   homeChartSeries   dashboard/homeChart.js — visitors and sales per day of the current month, one row a day
 *   paymentsFacts     paymentsCanPay.js — "connected" is not "clients can pay"
 *   setupCount        journey/journeyModel.js — the ONE count of the setup, and the look of every stop of the road
 *
 * Every figure is a field the server answers or a plain ratio of two of them. A figure nobody measured is null,
 * never 0.
 */

// ── the five states of a task (config/task-user-states.json, the one table the server stores in tasks.user_state) ──
const BY_STATE = {
  queued: ['queued', 'todo', 'pending', 'backlog', 'triage'],
  running: ['in_progress', 'fix_needed', 'running', 'claimed', 'review', 'review_claimed', 'approved', 'verified', 'merge_pending', 'merging', 'merged', 'deploying'], // prettier-ignore
  needs_you: ['waiting_for_user', 'pending_approval', 'on_hold', 'blocked', 'failed'],
  done: ['done', 'superseded', 'completed', 'succeeded'],
  stopped: ['platform_fault', 'cancelled', 'rejected_by_guard', 'archived'],
};
/** The ring's five rows, in the website's order, with the board column each one reads. */
export const BUCKETS = [
  { key: 'done', state: 'done', label: 'Done', tone: 'ok', hint: 'Finished and live' },
  { key: 'running', state: 'running', label: 'In progress', tone: 'info', hint: 'Being built, tested, reviewed or published' },
  { key: 'waiting', state: 'queued', label: 'Queued', tone: 'muted', hint: 'In line for the next free agent' },
  { key: 'attention', state: 'needs_you', label: 'Needs you', tone: 'warn', hint: 'A question, an approval, or a failed build' },
  { key: 'cancelled', state: 'stopped', label: 'Stopped', tone: 'neutral', hint: 'Stopped on purpose, or closed with credits returned' },
];
const BUCKET_OF_STATE = Object.fromEntries(BUCKETS.map((b) => [b.state, b.key]));
const STATUS_BUCKET = Object.fromEntries(
  Object.entries(BY_STATE).flatMap(([state, statuses]) => statuses.map((s) => [s, BUCKET_OF_STATE[state]])),
);
/** The ids the board carried before the five states (an older server's answer). */
const COLUMN_BUCKET = { ...BUCKET_OF_STATE, attention: 'attention', closed: 'cancelled' };

const bucketOf = (status) => STATUS_BUCKET[String(status || '').toLowerCase()] || 'waiting';

/**
 * Fold `{ status: count }` into the five buckets, or, when the server sent the board's columns, fold THOSE (the
 * same numbers as the board's chips). A total the statuses do not explain is work that waits: the ring never counts
 * less than its header.
 * @param {Record<string, number>|null|undefined} statuses  insights.tasks.statuses
 * @param {number|null|undefined} total                     insights.tasks.counts.total
 * @param {Record<string, number>|null|undefined} board     insights.tasks.board
 * @returns {{ total: number, buckets: Array<{ key: string, state: string, label: string, tone: string, hint: string, count: number, pct: number, failed: number }> }}
 */
export function taskBuckets(statuses, total, board = null) {
  const counts = Object.fromEntries(BUCKETS.map((b) => [b.key, 0]));
  let failed = 0;
  let sum = 0;
  const byColumn = Boolean(board && typeof board === 'object' && Object.keys(COLUMN_BUCKET).some((k) => k in board));
  if (byColumn)
    for (const [column, bucket] of Object.entries(COLUMN_BUCKET)) {
      const n = Number(board[column]) || 0;
      if (n <= 0) continue;
      counts[bucket] += n;
      sum += n;
    }
  for (const [status, raw] of Object.entries(statuses || {})) {
    const n = Number(raw) || 0;
    if (n <= 0) continue;
    if (!byColumn) {
      counts[bucketOf(status)] += n;
      sum += n;
    }
    if (String(status).toLowerCase() === 'failed') failed += n;
  }
  const header = Number.isFinite(Number(total)) && Number(total) >= 0 && total !== null && total !== undefined ? Number(total) : sum;
  if (header > sum) counts.waiting += header - sum;
  return {
    total: header,
    buckets: BUCKETS.map((b) => ({
      ...b,
      count: counts[b.key],
      pct: header ? Math.round((counts[b.key] / header) * 1000) / 10 : 0,
      failed: b.key === 'attention' ? failed : 0,
    })),
  };
}

/** Were the tasks counted at all? The overview answers `counted: false` when its count query failed. */
export const tasksCounted = (tasks) =>
  Boolean(tasks && typeof tasks === 'object' && (tasks.board || tasks.statuses) && tasks.counted !== false);

// ── health ────────────────────────────────────────────────────────────────────────────────────────────────────────
const HEALTH = {
  green: { label: 'Live', tone: 'ok' },
  yellow: { label: 'Degraded', tone: 'warn' },
  red: { label: 'Down', tone: 'bad' },
  unknown: { label: 'No signal', tone: 'muted' },
};
/**
 * The one word of the health, from the server's status (lib/dashboard-insights/health-signals: green, yellow, red,
 * unknown) with the production environment as context; an older word (healthy, degraded, down) is read the same.
 * @param {{ status?: string }|null|undefined} health @param {{ status?: string }|null|undefined} production
 */
export function healthWords(health, production) {
  const raw = String(health?.status || 'unknown').toLowerCase();
  const status = { healthy: 'green', ok: 'green', degraded: 'yellow', warning: 'yellow', down: 'red', critical: 'red', unhealthy: 'red' }[raw] || raw; // prettier-ignore
  const copy = HEALTH[status] || HEALTH.unknown;
  if (status === 'unknown' && production?.status === 'not_deployed') return { ...copy, label: 'Not deployed' };
  if (status === 'unknown' && production?.status === 'building') return { label: 'Building', tone: 'warn' };
  return copy;
}

/** The tone of an uptime share (whole percent): 99.5 and up is good, 95 and up a warning, under that bad. */
export const uptimeTone = (pct) => (pct === null || pct === undefined ? 'muted' : pct >= 99.5 ? 'ok' : pct >= 95 ? 'warn' : 'bad');

// ── visitors and sales of the current month ───────────────────────────────────────────────────────────────────────
const dayKey = (v) => String(v || '').slice(0, 10);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/** The UTC days of the month `now` is in, the 1st to `now` (inclusive), oldest first. */
export function monthDays(now = new Date()) {
  const out = [];
  for (let d = 1; d <= now.getUTCDate(); d++)
    out.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), d)).toISOString().slice(0, 10));
  return out;
}

/**
 * What a screen says of the product's payments: `connected` (an account is there), `canPay` (THE definition, the
 * server's `can_pay`), `waiting` (there, and nobody can pay yet), and the one action that helps.
 * @param {{ connected?: boolean, can_pay?: boolean, state?: string, sentence?: string, test_mode?: boolean }|null|undefined} stripe
 */
export function paymentsFacts(stripe) {
  const s = stripe && typeof stripe === 'object' ? stripe : null;
  const connected = Boolean(s && s.connected);
  const canPay = s && typeof s.can_pay === 'boolean' ? s.can_pay : connected;
  const state = (s && typeof s.state === 'string' && s.state) || (connected ? 'enabled' : 'not_connected');
  const waiting = (connected && !canPay) || state === 'stopping';
  const WAITING = {
    onboarding: 'Stripe account opened, form not finished',
    in_review: 'Under review by Stripe',
    restricted: 'Payments paused by Stripe',
    reconnect: 'This Stripe account must be connected again',
    keys_pending: 'Stripe keys saved, your product has not received them',
    stopping: 'Payments are stopping, your site is restarting without your Stripe keys',
  };
  const ACTION = { not_connected: 'Connect Stripe', onboarding: 'Finish in Stripe', reconnect: 'Connect Stripe' };
  return {
    connected,
    canPay,
    waiting,
    state,
    label: waiting ? WAITING[state] || 'Clients cannot pay yet' : null,
    sentence: (s && typeof s.sentence === 'string' && s.sentence) || null,
    cta: canPay ? 'Manage Stripe' : ACTION[state] || 'Manage Stripe',
  };
}

/**
 * The rows of the chart, one per day of the current month: `visitors` (null until tracking reports) and
 * `sales_cents` (null until a client can pay). A day without a figure is 0, never a gap: the series are counted
 * ones, and nothing happened is not unknown.
 * @param {{ traffic?: { daily?: Array<{ day: string, visitors?: number }>, tracking_installed?: boolean }|null,
 *           revenue?: { stripe?: object, income?: { status?: string, currency?: string, month_cents?: number, daily_month?: Array<{ day: string, cents: number }> } }|null,
 *           now?: Date }} input
 */
export function homeChartSeries({ traffic, revenue, insights = null, now = new Date() }) {
  // (the seven-day fact and whether anything counts come with the page's one read, GET /insights; the days of the
  // month from GET /insights/traffic?range=30d, which carries no seven-day figure)
  const facts = insights?.traffic || traffic || null;
  const pay = paymentsFacts(revenue?.stripe);
  const income = revenue?.income || null;
  const tracking = Boolean(traffic?.tracking_installed ?? facts?.tracking_installed);
  const visitorsByDay = new Map((traffic?.daily || []).map((r) => [dayKey(r.day), num(r.visitors)]));
  const salesKnown = pay.connected && income?.status === 'ok' && Array.isArray(income.daily_month);
  const salesByDay = new Map(salesKnown ? income.daily_month.map((r) => [dayKey(r.day), num(r.cents)]) : []);
  const rows = monthDays(now).map((day) => ({
    day,
    visitors: tracking ? (visitorsByDay.get(day) ?? 0) : null,
    sales_cents: salesKnown ? (salesByDay.get(day) ?? 0) : null,
  }));
  const visitors7d = facts && typeof facts.visitors_7d === 'number' ? facts.visitors_7d : null;
  return {
    rows,
    visitorsKnown: tracking,
    salesKnown,
    paymentsConnected: pay.canPay,
    paymentsCta: pay.waiting ? pay.cta : 'Connect payments',
    visitors7d,
    salesMonthCents: income?.status === 'ok' && typeof income.month_cents === 'number' ? income.month_cents : null,
    currency: income && typeof income.currency === 'string' ? income.currency : null,
    reading: income?.status === 'reading',
  };
}

// ── the journey as a strip ────────────────────────────────────────────────────────────────────────────────────────
const whole = (v) => Math.max(0, Math.floor(Number(v)) || 0);

/**
 * The ONE count of what is left to set up: the server's `setup` (the product steps plus the features' setup steps),
 * else the product's own steps. null without a journey; `known` false when nothing could be counted.
 * @param {object|null|undefined} journey GET …/journey
 */
export function setupCount(journey) {
  if (!journey) return null;
  const setup = journey.setup && typeof journey.setup === 'object' && journey.setup.total ? journey.setup : null;
  const total = whole(setup ? setup.total : journey.total);
  const done = Math.min(whole(setup ? setup.done : journey.done), total);
  const said = Number(setup ? setup.percent : journey.percent);
  return {
    done,
    total,
    left: total - done,
    percent: Number.isFinite(said) ? Math.max(0, Math.min(100, said)) : total > 0 ? Math.round((100 * done) / total) : 0,
    complete: total > 0 && done >= total,
    known: total > 0,
  };
}

/** "3 of 16 setup steps done" · "All 16 setup steps done". */
export function countLine(count) {
  const done = whole(count?.done);
  const total = whole(count?.total);
  if (total > 0 && done >= total) return `All ${total} setup steps done`;
  return `${done} of ${total} setup steps done`;
}

/** The words of a stop's look, for a reader who does not see the mark. */
export const LOOK_WORDS = {
  done: 'Done',
  next: 'Next',
  running: 'In progress',
  attention: 'Needs you',
  open: 'To do',
  skipped: 'Not needed',
};

/** How a step is drawn: the one the journey names next, else by its status. */
export function stepLook(step, nextKey) {
  if (!step) return 'open';
  if (step.status === 'done') return 'done';
  if (step.status === 'skipped') return 'skipped';
  if (step.status === 'attention') return 'attention';
  if (step.key === nextKey) return 'next';
  if (step.status === 'in_progress') return 'running';
  return 'open';
}

/**
 * The road laid flat: every wave with its steps and their look, and the one next stop.
 * @param {object|null|undefined} journey GET …/journey
 * @returns {{ waves: Array<{ id: string, number: number, title: string, state: string, stops: Array<object> }>, next: object|null, count: ReturnType<typeof setupCount> }}
 */
export function journeyStrip(journey) {
  const nextKey = journey?.next || null;
  const waves = (journey?.waves || []).map((w) => ({
    id: w.id,
    number: w.number,
    title: w.title,
    state: w.status === 'done' ? 'done' : w.status === 'current' ? 'current' : 'ahead',
    stops: (Array.isArray(w.steps) ? w.steps : []).map((s) => ({ ...s, look: stepLook(s, nextKey) })),
  }));
  const next = waves.flatMap((w) => w.stops).find((s) => s.key === nextKey) || null;
  return { waves, next, count: setupCount(journey) };
}

/** Where a step's door leads: its task while one runs, else the page of its section. */
export function stepTarget(step) {
  if (!step) return null;
  if (step.status === 'in_progress' && Number(step.task_id) > 0) return { kind: 'task', id: Number(step.task_id) };
  return step.section ? { kind: 'section', section: step.section } : null;
}

// ── The journey's hero: the rank, the count, the XP and the one next step ────────────────────────────────────────

/** "50 XP to Breaker" · the closing line at the top rank. */
export function rankLine(journey) {
  const next = journey?.rank?.next;
  if (!next) return 'The top rank. The whole journey is behind you.';
  return `${whole(next.xp_needed)} XP to ${next.title}`;
}

/** The words of a step's door: the task while one runs, the server's own call to action, else "Open". */
export function stepCta(step) {
  if (!step) return '';
  if (step.status === 'done') return 'Open';
  if (step.status === 'in_progress' && Number(step.task_id) > 0) return 'Follow the task';
  return step.cta || 'Open';
}

/**
 * Where the product stands, for the box that heads the Journey page: the rank (number of, title), the one setup
 * count with its line, the XP read ("350 / 1,000 XP") and the rank line, every rank with its reach, and the one
 * next step with its door's words. Nothing is derived beyond a ratio of two server figures.
 * @param {object|null|undefined} journey GET …/journey
 */
export function journeyHero(journey) {
  if (!journey) return null;
  const strip = journeyStrip(journey);
  const rank = journey.rank || {};
  const ranks = (Array.isArray(journey.ranks) ? journey.ranks : []).map((r) => ({
    id: r.id,
    title: r.title,
    xp: whole(r.xp),
    reached: Boolean(r.reached),
    current: r.id === rank.id,
  }));
  const xp = Number.isFinite(Number(journey.xp)) ? whole(journey.xp) : null;
  const xpTotal = Number.isFinite(Number(journey.xp_total)) ? whole(journey.xp_total) : null;
  return {
    rank: rank.title ? { id: rank.id, title: rank.title, number: whole(rank.number), of: whole(rank.of) } : null,
    count: strip.count,
    countLine: countLine(strip.count),
    complete: Boolean(strip.count?.complete),
    xp,
    xpTotal,
    rankLine: rankLine(journey),
    ranks,
    next: strip.next ? { ...strip.next, cta: stepCta(strip.next), waiting: strip.next.status === 'in_progress' } : null,
  };
}

// ── Traffic and growth: are the visitors counted, and are the sign-ups reported ─────────────────────────────────

/** True when Orkosi hosts the product's site: any hosting type of an environment but 'none'. */
export function hostedOnOrkosi(insights) {
  const env = insights?.environments;
  const type = env?.production?.hosting?.type || env?.dev?.hosting?.type || null;
  return Boolean(type) && type !== 'none';
}

/**
 * Whether this product's visitors are counted: unknown (no answer yet), counting (a visit was recorded), built_in
 * (no visit yet on a site Orkosi hosts: the tag is there), needs_tag (no visit yet and nothing hosted here).
 * @returns {'unknown'|'counting'|'built_in'|'needs_tag'}
 */
export function visitorCounting(insights) {
  const traffic = insights?.traffic;
  if (!traffic) return 'unknown';
  if (traffic.tracking_installed) return 'counting';
  return hostedOnOrkosi(insights) ? 'built_in' : 'needs_tag';
}

/** The words of a traffic card with no visit to draw, and its door. */
export function trafficEmptyWords(insights) {
  if (visitorCounting(insights) === 'built_in') {
    return {
      title: 'No visitors recorded yet',
      hint: 'Analytics is built into your site. Visits show here as soon as your live site gets its first visitor.',
      section: 'analytics/visitors',
      cta: 'See visitors',
    };
  }
  return {
    title: 'No analytics connected yet',
    hint: 'Add the tracking tag to your product once and visitors, pageviews and top pages appear here. Nothing is recorded until then.',
    section: 'integrations',
    cta: 'Connect analytics',
  };
}

/**
 * The traffic figures of the last seven days, each null until counted: the visitors, the pageviews, the rows of the
 * chart and the pages seen most.
 */
export function trafficFacts(insights) {
  const t = insights?.traffic;
  const counting = visitorCounting(insights);
  const figure = (v) => (counting === 'counting' && Number.isFinite(Number(v)) ? Number(v) : null);
  return {
    counting,
    visitors7d: figure(t?.visitors_7d),
    pageviews7d: figure(t?.pageviews_7d),
    daily: (Array.isArray(t?.daily) ? t.daily : []).map((d) => ({
      day: dayKey(d.day),
      visitors: num(d.visitors),
      pageviews: num(d.pageviews),
    })),
    topPages: (Array.isArray(t?.top_pages) ? t.top_pages : []).map((p) => ({ path: p.path, views: num(p.views) })),
  };
}

/**
 * The sign-ups and the active users of the last 30 days (GET …/insights/users: its `totals.users.d30` and `total`).
 * A product Orkosi hosts reports its users by itself, so 0 is a result; a product hosted elsewhere that reports
 * nothing is not reporting. null figures while the users were not read.
 * @returns {{ reporting: boolean|null, signups30d: number|null, activeUsers: number|null }}
 */
export function growthFacts(insights, users) {
  if (!users) return { reporting: null, signups30d: null, activeUsers: null };
  const signups30d = num(users?.totals?.users?.d30);
  const activeUsers = num(users?.total);
  const reporting = hostedOnOrkosi(insights) || signups30d > 0 || activeUsers > 0;
  return { reporting, signups30d, activeUsers };
}
