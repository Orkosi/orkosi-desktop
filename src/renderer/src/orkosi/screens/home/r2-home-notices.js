/**
 * r2-home-notices.js — what the Overview says before anything else, and the word in its header, as the website's
 * dashboard/homeNotices.js and dashboard/HomeHeader.jsx (billing walk 2026-11-23, rows 10 and 18: a failed renewal
 * and a paused site were said nowhere on the page the owner lands on).
 *
 * One source each, nothing derived here:
 *   sitePausedNotice      GET …/insights `environments.production.paused`: the kind of the pause and its days, as the
 *                         server's lib/hosting/pause-explain reads the environment's row.
 *   paymentOverdueNotice  GET /billing/subscription: `status` past_due on a plan still on, and the day it stops
 *                         (grace_until, else the period end).
 *   headerStatus          the app's status word of GET …/insights, "Paused" while production is paused.
 * Pure: the screen only draws what these return. An action is a page id of nav.json.
 */

const HOLDING = 'Visitors see a holding page instead of your site.';
const PICK_A_PLAN = Object.freeze({ label: 'Pick a plan', page: 'plan' });
const LIVE_STATUSES = ['active', 'trialing', 'past_due'];

const day = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

/** A plan that is still on: the server's own word first, else its status. */
export function isPlanActive(sub) {
  if (!sub) return true;
  if (typeof sub.plan_active === 'boolean') return sub.plan_active;
  if (!sub.stripe_subscription_id) return true;
  return LIVE_STATUSES.includes(String(sub.status || ''));
}

/** When a past_due plan really stops: the grace end the failed payment stamped, else the period end. */
export function graceWindow(sub, now = Date.now()) {
  const at = sub?.grace_until || sub?.current_period_end || null;
  if (!at) return { at: null, daysLeft: null };
  const ms = new Date(at).getTime() - new Date(now).getTime();
  if (!Number.isFinite(ms)) return { at: null, daysLeft: null };
  return { at, daysLeft: Math.max(0, Math.ceil(ms / 86400000)) };
}

/**
 * The failed-payment notice, or null when no payment is late.
 * @returns {{ title: string, body: string, action: { label: string, page: string }|null }|null}
 */
export function paymentOverdueNotice(sub, now = Date.now()) {
  if (!sub || !sub.stripe_subscription_id || sub.status !== 'past_due' || !isPlanActive(sub)) return null;
  const grace = graceWindow(sub, now);
  const plan = sub.tier_name ? `your ${sub.tier_name} plan` : 'your plan';
  const left =
    grace.daysLeft === null
      ? ''
      : grace.daysLeft === 0
        ? ' (today is the last day)'
        : ` (${grace.daysLeft} day${grace.daysLeft === 1 ? '' : 's'} left)`;
  const until = grace.at
    ? `Your plan stays on until ${day(grace.at)}${left}. Update your card and the open invoice is paid right away. Without a payment by then the plan ends and your site is paused.`
    : 'The plan stays on while the card is tried again. Update your card and the open invoice is paid right away.';
  return {
    title: 'Payment overdue',
    body: `The last charge for ${plan} did not go through. ${until}`,
    action: { label: 'Update card on Billing', page: 'plan' },
  };
}

/**
 * Why the live site is paused and how it comes back, or null when it is not paused (or only sleeps).
 * @param {{ kind?: string, cause?: string|null, note?: string|null, since?: string|null, until?: string|null }|null|undefined} paused
 * @returns {{ title: string, body: string, action: { label: string, page: string }|null }|null}
 */
export function sitePausedNotice(paused) {
  if (!paused || !paused.kind) return null;
  const hosting = { label: 'Open Hosting', page: 'hosting' };
  const title = 'Your site is paused';
  switch (paused.kind) {
    case 'plan_ended': {
      const since = paused.since ? ` on ${day(paused.since)}` : '';
      const until = paused.until ? ` Without a plan, this product and everything in it is deleted on ${day(paused.until)}.` : '';
      return { title, body: `Your paid plan ended${since}. ${HOLDING} Pick a plan and your site comes back.${until}`, action: PICK_A_PLAN };
    }
    case 'trial':
      return {
        title,
        body: `The free trial ended without a paid plan. ${HOLDING} Pick a plan and your site comes back on the first payment.`,
        action: PICK_A_PLAN,
      };
    case 'plan':
      return paused.cause === 'cancelled'
        ? {
            title,
            body: `The subscription of this product was cancelled. ${HOLDING} Pick a plan for it and your site comes back.`,
            action: PICK_A_PLAN,
          }
        : {
            title,
            body: `Your plan does not include hosting. ${HOLDING} Move to a plan with hosting and your site comes back.`,
            action: PICK_A_PLAN,
          };
    case 'credits':
      return {
        title,
        body: `Your credits are used up and the unpaid usage reached its limit. ${HOLDING} Add credits and your site comes back by itself.`,
        action: { label: 'Add credits', page: 'credits' },
      };
    case 'owner':
      return { title, body: `You paused it. ${HOLDING} Resume it on the Hosting page.`, action: hosting };
    case 'archived':
      return { title, body: `This product is archived. ${HOLDING} Restore it and hosting resumes.`, action: null };
    case 'admin':
      return {
        title,
        body: `Orkosi paused it${paused.note ? `: ${paused.note}` : ''}. ${HOLDING} Contact support to bring it back.`,
        action: null,
      };
    default:
      return { title, body: `${HOLDING} The Hosting page shows its state and the way to resume it.`, action: hosting };
  }
}

/** The status words of an app and their tones, as the website's header badge. */
const APP_STATUS = {
  active: ['Active', 'ok'],
  live: ['Live', 'ok'],
  building: ['Building', 'warn'],
  provisioning: ['Setting up', 'warn'],
  paused: ['Paused', 'muted'],
  failed: ['Failed', 'bad'],
  error: ['Error', 'bad'],
};

const humanise = (s) =>
  String(s)
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());

/**
 * The header's word about the app: "Paused" while production is paused, else the app's own status; null when the
 * server said none (a product with no app yet).
 * @param {object|null|undefined} insights GET …/insights
 * @returns {{ word: string, tone: string, status: string }|null}
 */
export function headerStatus(insights) {
  if (!insights) return null;
  const paused = insights.environments?.production?.paused;
  const status = paused?.kind ? 'paused' : insights.app?.status;
  if (!status) return null;
  const [word, tone] = APP_STATUS[status] || [humanise(status), 'muted'];
  return { word, tone, status };
}

/** The two site addresses of the header: the live site and its Development copy. */
export const siteUrls = (insights) => ({
  live: insights?.environments?.production?.url || null,
  test: insights?.environments?.dev?.url || null,
});
