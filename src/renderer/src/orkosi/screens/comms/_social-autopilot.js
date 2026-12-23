/**
 * _social-autopilot.js: the rules of the social autopilot's strip, without React, ported from the website
 * (pages/Marketing/social/autopilot/autopilot.js and autopilotForm.js): the one sentence that says what the
 * autopilot is doing, the figures of the strip, why it waits and what clears it, what "Run now" answered, and the
 * dialog's form: what it starts with, its bounds, what is sent, and what a refused save says.
 *
 * `state` is the answer of GET /marketing/social/autopilot. A plan's monthly limit of -1 means no limit of the
 * plan's own; 0 means the autopilot is not part of the plan. Every number shown comes from that answer.
 * The words that carry a number or a date take the app's formatters (`fmt` of the kit) as `f`; the plain ones
 * here let a Node test read the file.
 */
import { networkLabel } from '../../network-marks.js';

export const UNLIMITED = -1;
const PLAIN = {
  num: (v) => String(v ?? ''),
  money: (cents) => `$${(Number(cents) / 100).toFixed(2)}`,
  time: (v) => String(v ?? ''),
};

/** The two ways a post of the autopilot goes out. `label` is the choice in the dialog, `short` the strip's word. */
export const MODES = Object.freeze([
  {
    value: 'approve',
    label: 'Drafts wait for my approval',
    short: 'Drafts wait for your approval',
    hint: 'Each post is written and given a time. It goes out only after you approve it under Posts.',
  },
  {
    value: 'publish',
    label: 'Publish on its own',
    short: 'Publishes on its own',
    hint: 'Each post is written and goes out at its time without a click. You can still edit or remove it before.',
  },
]);
export const modeOf = (mode) => MODES.find((m) => m.value === mode) || MODES[0];

const WHAT_IT_DOES = 'The autopilot writes social posts from the facts of your product and schedules them';

/** A paid plan that ended is on no plan: it is never named as one. */
const paidPlanEnded = (plan) => plan?.plan_active === false && Boolean(plan?.tier) && plan.tier !== 'free';

/** Why the autopilot waits: a title for each reason the server stores, the sentence when it sent none, what clears it. */
export const PAUSED = Object.freeze({
  product_gone: {
    title: 'This product is gone',
    words: 'This product was archived or removed, so there is nothing to post for.',
    actions: [{ kind: 'settings', label: 'Switch the autopilot off' }],
  },
  plan: {
    title: 'Not part of your plan',
    words: 'The social autopilot is not part of your plan.',
    actions: [{ kind: 'plans', label: 'Change plan' }],
  },
  monthly_limit: {
    title: 'The posts of this month are used',
    words: 'The posts your plan gives the autopilot this month are used. It starts again on the 1st.',
    actions: [{ kind: 'plans', label: 'Change plan' }],
  },
  no_accounts: {
    title: 'No account can take a post',
    words: 'No connected account can take a post right now.',
    actions: [
      { kind: 'connections', label: 'Connect an account' },
      { kind: 'settings', label: 'Choose the accounts' },
    ],
  },
  no_payer: {
    title: 'Nobody to charge',
    words: 'This workspace has no owner to charge, so the autopilot cannot post.',
    actions: [{ kind: 'support', label: 'Contact support' }],
  },
  no_credits: {
    title: 'Not enough credits',
    words: 'There are not enough credits for the next post. Add credits and the autopilot carries on by itself.',
    actions: [{ kind: 'credits', label: 'Add credits' }],
  },
  no_topics: {
    title: 'Nothing to post about',
    words: 'The autopilot has nothing to post about. Say what the product does and who it is for, or publish an article.',
    actions: [
      { kind: 'facts', label: 'Add product facts' },
      { kind: 'blog', label: 'Write an article' },
    ],
  },
  writer_failed: {
    title: 'The last post could not be written',
    words: 'The last post could not be written. The autopilot tries again at its next look.',
    actions: [],
  },
  picture_failed: {
    title: 'The picture of the last post could not be made',
    words:
      'The picture of the last post could not be made, so nothing was posted and you were not charged for the post. The autopilot tries again at its next look.',
    actions: [],
  },
});
const UNKNOWN_PAUSE = Object.freeze({ title: 'The autopilot is waiting', words: 'It cannot post right now.', actions: [] });

/** @returns {{ reason, title, message, actions }|null} */
export function pausedOf(paused) {
  if (!paused?.reason) return null;
  const known = PAUSED[paused.reason] || UNKNOWN_PAUSE;
  return { reason: paused.reason, title: known.title, message: paused.message || known.words, actions: known.actions };
}

/** What a post costs, from the price list the server answers; in words when a price could not be read. */
export function priceLine(state, f = PLAIN) {
  const write = state?.prices?.caption_cents;
  const publish = state?.prices?.publish_cents;
  const figures =
    Number(write) > 0 && Number(publish) > 0
      ? `Each post costs ${f.money(write)} to write and ${f.money(publish)} when it is published.`
      : 'Each post uses credits: once to write it and once when it is published.';
  return `${figures} Nothing is charged for a post that could not be written.`;
}

/** What the autopilot is doing, in one sentence. `key` picks the badge: off, plan, platform_off, paused, on. */
export function statusOf(state, f = PLAIN) {
  if (!state) return { key: 'off', title: 'Social autopilot', detail: '', actions: [] };
  if (!state.plan?.included)
    return {
      key: 'plan',
      title: 'Social autopilot is not part of your plan',
      detail: paidPlanEnded(state.plan)
        ? `${WHAT_IT_DOES}. Your plan has ended: pick a plan that includes it.`
        : `${WHAT_IT_DOES}. It is not included in the ${state.plan?.tier_name || 'current'} plan.`,
      actions: [{ kind: 'plans', label: paidPlanEnded(state.plan) ? 'Pick a plan' : 'See the plans that include it' }],
    };
  if (state.platform_enabled === false)
    return {
      key: 'platform_off',
      title: 'Social autopilot is switched off',
      detail: 'It is switched off for the whole platform right now. Nothing is written or posted until it is back.',
      actions: [],
    };
  if (!state.settings?.enabled)
    return {
      key: 'off',
      title: 'Social autopilot is off',
      detail: `${WHAT_IT_DOES} on your connected accounts. ${priceLine(state, f)}`,
      actions: [],
    };
  const paused = pausedOf(state.paused);
  if (paused) return { key: 'paused', title: 'Social autopilot is waiting', detail: paused.message, actions: [] };
  return {
    key: 'on',
    title: 'Social autopilot is on',
    detail:
      state.settings.mode === 'publish'
        ? 'It writes posts and publishes them at their time, without a click.'
        : 'It writes posts and gives them a time. Each one waits for your approval before it goes out.',
    actions: [],
  };
}

/** The badge of each status key: the status word StatusBadge knows, and the label shown. */
export const BADGE = Object.freeze({
  on: { status: 'active', label: 'On' },
  off: { status: 'draft', label: 'Off' },
  paused: { status: 'paused', label: 'Waiting' },
  plan: { status: 'draft', label: 'Not in your plan' },
  platform_off: { status: 'draft', label: 'Switched off' },
});

/** "5 Mar, 14:07 on X, waits for your approval" / "Nothing planned yet" */
export function nextPostText(next, f = PLAIN) {
  if (!next?.scheduled_at) return 'Nothing planned yet';
  const where = (next.networks || []).map(networkLabel).join(', ');
  const wait = next.waiting_for_approval ? ', waits for your approval' : '';
  return `${f.time(next.scheduled_at)}${where ? ` on ${where}` : ''}${wait}`;
}

/** "4 of 30" against a limit, "4" when there is none. */
export function againstLimit(used, limit, f = PLAIN) {
  return limit === UNLIMITED || limit === null || limit === undefined ? f.num(used) : `${f.num(used)} of ${f.num(limit)}`;
}

/** The figures of the strip while the autopilot is on, in reading order. */
export function factsOf(state, f = PLAIN) {
  if (!state?.settings?.enabled) return [];
  const perDay = state.limits?.posts_per_day;
  return [
    { id: 'mode', label: 'Mode', value: modeOf(state.settings.mode).short },
    { id: 'per-day', label: 'Posts a day', value: `Up to ${f.num(perDay)}` },
    { id: 'today', label: 'Today', value: againstLimit(state.usage?.today ?? 0, perDay, f) },
    { id: 'month', label: 'This month', value: againstLimit(state.usage?.this_month ?? 0, state.plan?.monthly_limit, f) },
    { id: 'next', label: 'Next post', value: nextPostText(state.next_post, f) },
  ];
}

/**
 * After "Run now" answered `drawing`: does a later reading of the autopilot show how it ended? A post more than
 * before (the outcome to show), a pause (the strip says it itself: null outcome), or not yet.
 */
export function afterDrawing(before, after, ran = {}) {
  if (!after) return { settled: false, result: null };
  const made = (s) => Number(s?.usage?.today) || 0;
  if (made(after) > made(before))
    return { settled: true, result: { created: true, needs_approval: after.settings?.mode !== 'publish', network: ran.network } };
  if (after.paused?.reason) return { settled: true, result: null };
  return { settled: false, result: null };
}

/** What "Run now" did, for the line under the strip. `tone`: ok, warn or info. */
export function outcomeOf(result, { dryRun = false } = {}, f = PLAIN) {
  if (!result) return null;
  if (result.drawing) {
    const where = result.network ? ` for ${networkLabel(result.network)}` : '';
    return {
      key: 'drawing',
      tone: 'info',
      title: `The post${where} is being written and its picture drawn`,
      detail: 'It appears under Posts in a minute or two. If the picture cannot be made, this strip says so.',
      actions: [],
    };
  }
  if (result.created) {
    const where = result.network ? ` on ${networkLabel(result.network)}` : '';
    const when = result.scheduled_at ? ` at ${f.time(result.scheduled_at)}` : '';
    const dry = dryRun ? ' Dry run is on: it will not reach the network.' : '';
    return result.needs_approval
      ? {
          key: 'approval',
          tone: 'ok',
          title: 'A post was written and waits for your approval',
          detail: `It is planned${where}${when} and goes out only after you approve it.${dry}`,
          actions: [{ kind: 'posts', label: 'Open Posts' }],
        }
      : {
          key: 'scheduled',
          tone: 'ok',
          title: 'A post was written and scheduled',
          detail: `It goes out${where}${when} without a click.${dry}`,
          actions: [{ kind: 'posts', label: 'Open Posts' }],
        };
  }
  if (result.paused) {
    const paused = pausedOf({ reason: result.paused, message: result.message });
    return { key: 'paused', tone: 'warn', title: paused.title, detail: paused.message, actions: paused.actions };
  }
  return {
    key: 'skipped',
    tone: 'info',
    title: 'No post this time',
    detail: result.message || 'There was no post to make right now.',
    actions: [],
  };
}

// ── the dialog's form ─────────────────────────────────────────────────────────────────────────────────────────────

const whole = (value, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : fallback;
};
/** The ceiling of posts a day the server answered; 1 when it answered none (the form then offers one choice). */
export const ceilingOf = (state) => whole(state?.limits?.max_posts_per_day, 1);

/** "1 post a day" … up to the ceiling. */
export const perDayOptions = (state) =>
  Array.from({ length: ceilingOf(state) }, (_, i) => ({ id: String(i + 1), label: `${i + 1} post${i === 0 ? '' : 's'} a day` }));

/** What the dialog starts with. Posts a day is the number in force: the owner's own, held to the ceiling. */
export function formOf(state) {
  const s = state.settings || {};
  const accounts = state.accounts || [];
  return {
    enabled: Boolean(s.enabled),
    mode: s.mode === 'publish' ? 'publish' : 'approve',
    posts_per_day: String(Math.min(ceilingOf(state), whole(state.limits?.posts_per_day, 1))),
    account_ids: accounts.filter((a) => a.chosen).map((a) => Number(a.id)),
  };
}

/** Why the form cannot be saved as it is, or null. Turning the autopilot off is never held back. */
export function formProblem(form, state) {
  if (!form.enabled) return null;
  if ((state.accounts || []).length > 0 && form.account_ids.length === 0) return 'Tick at least one account, or switch the autopilot off.';
  return null;
}

/** What PUT /autopilot is sent. */
export function bodyOf(productSlug, form, state) {
  const accounts = state.accounts || [];
  const all = accounts.length > 0 && accounts.every((a) => form.account_ids.includes(Number(a.id)));
  const perDay = Number(form.posts_per_day);
  const ownPerDay = state.settings?.posts_per_day == null && perDay === Number(state.limits?.default_posts_per_day);
  const body = { product_slug: productSlug, enabled: form.enabled, mode: form.mode, posts_per_day: ownPerDay ? null : perDay };
  if (form.account_ids.length > 0) body.account_ids = all && state.settings?.account_ids == null ? null : form.account_ids;
  return body;
}

/** What a refused save says, for the three refusals the server names; null for anything else. */
export function saveProblemOf(error) {
  if (!error) return null;
  if (error.code === 'ABOVE_DAILY_CEILING') {
    const limit = whole(error.limit ?? error.details?.limit, null);
    return {
      kind: 'ceiling',
      limit,
      message: limit
        ? `The autopilot posts at most ${limit} time${limit === 1 ? '' : 's'} a day for one product. Posts a day was set to that: save again to keep it.`
        : error.message || 'That is more posts a day than the autopilot may make for one product.',
    };
  }
  if (error.code === 'AUTOPILOT_NOT_IN_PLAN')
    return { kind: 'plan', message: error.message || 'The social autopilot is not part of your plan.' };
  if (error.code === 'ACCOUNT_NOT_OF_PRODUCT')
    return { kind: 'accounts', message: 'One of the ticked accounts is not an account of this product any more. Check the list and save.' };
  return null;
}

/** The ticked accounts after a refusal: an account that is no longer the product's leaves them. */
export function heldTo(form, state) {
  const known = new Set((state.accounts || []).map((a) => Number(a.id)));
  const perDay = String(Math.min(ceilingOf(state), whole(form.posts_per_day, 1)));
  const ids = form.account_ids.filter((id) => known.has(Number(id)));
  if (perDay === form.posts_per_day && ids.length === form.account_ids.length) return form;
  return { ...form, posts_per_day: perDay, account_ids: ids };
}
