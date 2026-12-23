/**
 * _mission.js — what the server answered of a mission as the owner reads it, and what the owner typed as the route
 * takes it. Nothing is counted or decided here: states, spend, limits and the sentence accepted are the server's.
 */
import { fmt } from '../../kit.jsx';
import { choiceWords, creditsFigure, creditsWords, money, whenWords } from './_words.js';

export const MISSION_WORDS = {
  running: ['Working', 'ok'],
  waiting_for_owner: ['Waiting for you', 'warn'],
  paused: ['Paused', 'muted'],
  allowance_used: ['Allowance used', 'warn'],
  reached: ['Aim reached', 'ok'],
  stopped: ['Stopped', 'muted'],
};
export const NO_HOSTING =
  'A mission works on a running product, and this one has no hosting yet. Give it a mission once the product is set up.';
export const AIM_EXAMPLE = 'Make this product work: a visitor can sign up, do the main thing and pay.';
const ALLOWANCES = [5000, 10000, 25000, 50000];
const ADDS = [2500, 5000, 10000, 25000];
const whole = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);

/** The amounts offered, as choices: the ones the platform allows, then one's own. */
export const amounts = (limits, adding) => [
  ...(adding ? ADDS : ALLOWANCES)
    .filter((c) => adding || (c >= whole(limits?.min_allowance_credits) && c <= (limits?.max_allowance_credits || Infinity)))
    .map((c) => ({ id: String(c), label: `$${(c / 100).toLocaleString()}`, hint: creditsFigure(c) })),
  { id: 'other', label: 'Another amount' },
];

/** What was chosen in credits, or the sentence that says what is wrong with it. */
export function amountOf({ choice, other }, limits, adding) {
  const typed = String(other || '').trim().replace(/^\$/, '').replace(',', '.'); // prettier-ignore
  const credits = choice === 'other' ? (/^\d+(\.\d{1,2})?$/.test(typed) ? Math.round(Number(typed) * 100) : NaN) : Number(choice);
  if (!(credits > 0)) return { error: 'Type the amount in dollars, for example 500.' };
  const { min_allowance_credits: min, max_allowance_credits: max } = limits || {};
  if (!adding && min && credits < min) return { error: `The smallest allowance is ${choiceWords(min)}.` };
  if (!adding && max && credits > max) return { error: `The largest allowance is ${choiceWords(max)}.` };
  return { credits };
}

/** The state in one sentence with when, and why under it; a mission at a limit or at rest says that instead. */
export function statusOf(m) {
  const [label, tone] = MISSION_WORDS[m.state] || [fmt.words(m.state), 'muted'];
  const on = m.waiting_on || {};
  if (m.state === 'running' && on.kind === 'limit' && ['day', 'month'].includes(on.period)) {
    const until = whenWords(on.resumes_at);
    return { label, tone, headline: `Held by the limit for one ${on.period}${until ? ` until ${until}` : ''}`, why: m.state_reason || '' };
  }
  if (m.state === 'running' && !on.kind && m.resting_since) {
    return {
      label: 'Resting',
      tone: 'muted',
      headline: `Resting since ${whenWords(m.resting_since)}`,
      why: 'There is nothing the mission can do towards the goal right now, so nothing is being built and nothing is spent. It plans again when something changes and looks again tomorrow by itself.',
    };
  }
  const own = m.state_by === 'owner';
  const title =
    m.state === 'stopped' ? (own ? 'Stopped by you' : 'Stopped') : m.state === 'paused' ? (own ? 'Paused by you' : 'Paused') : label;
  const ended = m.state === 'reached' || m.state === 'stopped';
  const at = whenWords(m.state_since || (ended ? m.ended_at : m.started_at));
  const since = m.state === 'running' || m.state === 'waiting_for_owner' ? 'since' : 'on';
  const said = ['You paused the mission.', 'You stopped the mission.'].includes(m.state_reason) && own;
  return { label, tone, headline: at ? `${title} ${since} ${at}` : title, why: said ? '' : m.state_reason || '' };
}

export function publishingWords(m) {
  if (m.state === 'stopped')
    return 'While it is stopped, nothing is published by itself. A task you run by hand is finished on the preview copy, not published: press Publish to put it on your live site.';
  if (!m.active) return '';
  if (m.publishes_by_itself === true) return 'Finished changes go to your live site by themselves, as you allowed when you started it.';
  if (m.publishes_by_itself === false) return 'Finished changes stay on the preview copy until you press Publish.';
  return '';
}

/** What a typical piece of work costs on this product and how many the amount covers; a warning when it covers none. */
export function coverWords(t) {
  if (!t || !whole(t.usual_credits)) return null;
  const usual = whole(t.usual_credits);
  const high = Math.max(usual, whole(t.high_credits));
  const cost =
    high > usual
      ? `A typical feature on this product costs about ${usual.toLocaleString()} to ${creditsFigure(high)} (${money(usual)} to ${money(high)}).`
      : `A typical feature on this product costs about ${creditsFigure(usual)} (${money(usual)}).`;
  if (t.fits_one === false)
    return {
      words: cost,
      warning: `This allowance is below one typical feature, so the mission would refuse it as too large. One fits from ${choiceWords(t.allowance_for_one)}. You can still start: smaller pieces of work fit.`,
    };
  const few = Math.max(1, whole(t.covers_at_least));
  const most = whole(t.covers);
  const covers = most > few ? `about ${few} to ${most} of them` : most > 1 ? `about ${most} of them` : 'about one of them';
  return { words: `${cost} This allowance covers ${covers}.` };
}

/** What the owner accepts, as short points read from the same limits the server wrote its sentence from. */
export function consentPoints(p) {
  const l = p?.limits;
  if (!l || typeof l.publish_site !== 'boolean') return [];
  const total = whole(l.spend?.credits_total) || whole(p.allowance_credits);
  const blog = whole(l.content?.blog_articles_per_week);
  const social = whole(l.content?.social_posts_per_day);
  const mails = whole(l.email?.emails_per_day);
  const rules = [
    [blog, `publish up to ${blog} blog articles a week`, 'publish blog articles'],
    [social, `publish up to ${social} social posts a day`, 'publish social posts'],
    [l.ads?.may_change_budgets, 'change your ad budgets', 'change your ad budgets'],
    [mails, `send up to ${mails} e-mails a day`, 'send any e-mail'],
    [l.tasks?.approve_followups, 'approve the follow-up tasks it proposes', 'approve follow-up tasks'],
  ];
  const also = rules.filter(([yes]) => yes).map(([, words]) => words);
  const not = rules.filter(([yes]) => !yes).map(([, , words]) => words);
  const may = ['It plans the work, then starts and runs the build tasks it decides on.'];
  if (also.length) may.push(`Also: ${also.join('; ')}.`);
  if (not.length) may.push(`Not on its own: ${not.join('; ')}.`);
  const spends = [`${creditsWords(total)} in total, and never more than the credits your account has.`];
  if (whole(l.spend?.credits_per_day) && whole(l.spend.credits_per_day) < total)
    spends.push(`Within that, up to ${creditsFigure(l.spend.credits_per_day)} a day.`);
  if (p.most_one_task_may_cost > 0) spends.push(`One task may cost ${creditsWords(p.most_one_task_may_cost)} at most.`);
  if (p.max_open_tasks > 0)
    spends.push(`At most ${p.max_open_tasks} ${p.max_open_tasks === 1 ? 'task runs' : 'tasks run'} at the same time.`);
  return [
    ['What it may do', may],
    ['The most it may spend', spends],
    [
      'Publishing to your live site',
      [
        l.publish_site
          ? 'Finished changes that pass every check go to your live site on their own.'
          : 'Changes to your site do not go live on their own. They stay on the preview copy and the mission asks you to publish them.',
      ],
    ],
    ['How to stop it', ['Pause or stop it at any moment on this page. What is not spent stays in your balance.']],
  ];
}

export function doneWord(w) {
  return (
    { done: ['Done', 'ok'], failed: ['Not done', 'bad'], refused: ['Refused', 'warn'], dropped: ['Left out', 'muted'] }[w.state] || [
      '',
      'muted',
    ]
  );
}
