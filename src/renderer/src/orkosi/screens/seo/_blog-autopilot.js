/**
 * _blog-autopilot.js — the rules of the autopilot's card and form, without React: how a pace reads, how many
 * articles and credits a month a setting can come to, and the one sentence that says what autopilot is doing.
 * The website's autopilot/autopilot.js, ported; tested in test/blog-autopilot.test.js.
 *
 * `state` is the answer of GET /api/marketing/blog/autopilot. A monthly limit of -1 means no limit; a plan that
 * does not include it answers `plan.included: false`. Amounts are cents, said through the `say` handed in.
 */

export const UNLIMITED = -1;
/** The floor of a pace: posting more often than every 4 days hurts a website in search; the API answers it as `cadence.min_days`. */
export const MIN_DAYS = 4;
const PACES = Object.freeze([4, 5, 7, 14, 30]);

/** @param {number} days @returns {string} "Every 4 days", "Once a week" */
export function paceLabel(days) {
  const n = Number(days);
  if (n === 1) return 'Every day';
  if (n === 7) return 'Once a week';
  if (n === 14) return 'Every two weeks';
  if (n === 30) return 'Once a month';
  return `Every ${n} days`;
}

/** A pace the form may hold: whole days, never under the floor. */
export function floorPace(days, minDays = MIN_DAYS) {
  const n = Math.round(Number(days));
  return Number.isFinite(n) && n >= minDays ? n : minDays;
}

/** The paces to choose from, with the stored one added when it is not one of them; nothing under the floor. */
export function paceOptions(current, minDays = MIN_DAYS) {
  const stored = floorPace(current, minDays);
  const days = PACES.includes(stored) ? PACES : [...PACES, stored].sort((a, b) => a - b);
  return days.filter((d) => d >= minDays).map((d) => ({ value: String(d), label: paceLabel(d) }));
}

/**
 * The 24 publication hours, stored in UTC and shown in the reader's own time, on today's date (so the clock
 * change is the one in force today, not January's).
 * @param {Date} [now] @param {(d: Date) => string} [clock] how an hour is written
 */
export function hourOptions(now = new Date(), clock = (d) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })) {
  return Array.from({ length: 24 }, (_, hour) => {
    const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, 0, 0));
    return { value: String(hour), label: clock(at), order: at.getHours() * 60 + at.getMinutes() };
  }).sort((a, b) => a.order - b.order);
}

/** What the customer's own limit may be: nothing, or a whole number up to the plan's. */
export function ownLimitProblem(text, planLimit) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) return 'Enter a whole number, or leave it empty.';
  if (planLimit !== UNLIMITED && planLimit !== null && planLimit !== undefined && n > planLimit)
    return `Your plan allows ${planLimit} articles a month.`;
  return null;
}

/**
 * The most a setting can come to in a month.
 * @returns {{ articles: number, cents: number }}
 */
export function monthlyMost({ intervalDays, planLimit, ownLimit, priceCents }) {
  const byPace = Math.ceil(31 / floorPace(intervalDays));
  const own = Number(ownLimit) > 0 ? Number(ownLimit) : Infinity;
  const plan = planLimit === UNLIMITED || planLimit === null || planLimit === undefined ? Infinity : Math.max(0, Number(planLimit) || 0);
  const articles = Math.min(byPace, own, plan);
  return { articles, cents: articles * (Number(priceCents) || 0) };
}

/** What one article costs in all, in cents: the all-in price, or the draft and the writing's estimate. */
export function articleCents(state) {
  if (state?.all_in) return Number(state.price_cents) || 0;
  return (Number(state?.price_cents) || 0) + (Number(state?.writing_cents) || 0);
}

/** What one article costs, as the form says it. */
export function articlePriceLine(state, say) {
  if (state?.all_in && Number(state.price_cents) > 0)
    return `${say(state.price_cents)} per article, all in. It is taken when the article is written. Nothing is charged for an article that could not be written.`;
  const writing = Number(state?.writing_cents) > 0 ? `about ${say(state.writing_cents)} more for the writing` : 'plus the writing';
  return `Each article costs ${say(state?.price_cents)}, ${writing}. Both are taken when it is written. Nothing is charged for an article that could not be written.`;
}

/**
 * "Up to 11 articles a month, 220 credits at most." With a price that is partly an estimate (the writing),
 * "about 220 credits": a figure said as a ceiling must be one.
 */
export function costLine(most, say, { exact = true } = {}) {
  if (most.articles === 0) return 'No article is written.';
  const amount = exact ? `${say(most.cents)} at most` : `about ${say(most.cents)}`;
  return `Up to ${most.articles} article${most.articles === 1 ? '' : 's'} a month, ${amount}.`;
}

/** "4 of 15 this month", "4 this month" when there is no limit */
export function usageText(usage) {
  if (!usage) return '';
  return usage.limit === UNLIMITED || usage.remaining === null || usage.remaining === undefined
    ? `${usage.this_month} this month`
    : `${usage.this_month} of ${usage.limit} this month`;
}

/** A paid plan that ended is on no plan: it is never named as one. */
const planEnded = (plan) => plan?.plan_active === false;

/**
 * What autopilot is doing, in one sentence.
 * @param {object|null} state @param {{ say: (cents: number) => string, day: (at: string) => string }} words
 * @returns {{ key: 'off'|'plan'|'paused'|'on', title: string, detail: string }} `key` picks the badge
 */
export function statusOf(state, { say, day }) {
  if (!state) return { key: 'off', title: 'Autopilot', detail: '' };
  if (!state.plan?.included)
    return {
      key: 'plan',
      title: 'Autopilot is not part of your plan',
      detail: planEnded(state.plan)
        ? 'Autopilot writes and schedules articles for you. Your plan has ended: pick a plan that includes it.'
        : `Autopilot writes and schedules articles for you. It is not included in the ${state.plan?.tier_name || 'current'} plan.`,
    };
  if (!state.settings?.enabled)
    return {
      key: 'off',
      title: 'Autopilot is off',
      detail:
        state.all_in && Number(state.price_cents) > 0
          ? `Turn it on and articles are written and scheduled for you. ${say(state.price_cents)} per article, all in.`
          : `Turn it on and articles are written and scheduled for you, ${say(articleCents(state))} each.`,
    };
  if (state.paused) return { key: 'paused', title: 'Autopilot is waiting', detail: state.paused.message || 'It cannot write right now.' };
  const next = state.queue?.next_publication_at ? ` Next article on ${day(state.queue.next_publication_at)}.` : '';
  return { key: 'on', title: 'Autopilot is on', detail: `${paceLabel(state.settings.interval_days)}, ${usageText(state.usage)}.${next}` };
}

/** The badge of each state. */
export const AUTOPILOT_BADGE = Object.freeze({
  on: { status: 'active', label: 'On' },
  off: { status: 'draft', label: 'Off' },
  paused: { status: 'paused', label: 'Waiting' },
  plan: { status: 'draft', label: 'Not in your plan' },
});

/** What the form starts with. */
export function formOf(state) {
  const s = state.settings || {};
  return {
    enabled: Boolean(s.enabled),
    interval_days: String(floorPace(s.interval_days, state.cadence?.min_days ?? MIN_DAYS)),
    publish_hour_utc: String(s.publish_hour_utc ?? 9),
    monthly_limit: s.monthly_limit === null || s.monthly_limit === undefined ? '' : String(s.monthly_limit),
    topic_sources: [...(s.topic_sources || [])],
    article_types: [...(s.article_types || [])],
    tone: s.tone || '',
  };
}

/** What PUT /autopilot is sent. */
export function bodyOf(productSlug, form) {
  return {
    product_slug: productSlug,
    enabled: form.enabled,
    interval_days: Number(form.interval_days),
    publish_hour_utc: Number(form.publish_hour_utc),
    monthly_limit: String(form.monthly_limit).trim() ? Number(form.monthly_limit) : null,
    topic_sources: form.topic_sources,
    article_types: form.article_types,
    tone: form.tone.trim() || null,
  };
}

/** Tick or untick one id of a list. */
export const toggled = (list, id, on) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id));
