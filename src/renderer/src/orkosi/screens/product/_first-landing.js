/**
 * _first-landing.js — the state of a product's FIRST landing page as the app shows it, decided once (pure).
 *
 * Until a new product's first landing page is live, its address answers a holding page in its brand and its test
 * copy (Development) is still the template's starter page. The app never shows that starter page: Preview asks this
 * model what to show in its place. The website's hub decides the same way and says the same words
 * (frontend/src/pages/CustomerAppHub/views/dashboard/first-landing-state.js and LandingBuildingNotice.jsx in the
 * Orkosi repository); the server's answer is GET /api/apps/:appId/first-landing `first_tasks`.
 *
 *   building   the landing-page first task is open: moving by itself, or waiting for its owner;
 *   not_built  it was planned, ended unbuilt and nothing is building it (the server's `landing_not_built`);
 *   null       the product has its landing page, or never had one planned: the site itself is shown.
 */

/** The key of the landing-page first task. */
export const LANDING_TASK_KEY = 'landing_page';

/** First-task states after which the landing page is what the site shows. */
const SETTLED = new Set(['done', 'skipped', 'stopped']);

/** The landing-page entry of a first-tasks block, or null. */
export function landingOf(firstTasks) {
  const items = Array.isArray(firstTasks?.items) ? firstTasks.items : [];
  return items.find((item) => item && item.key === LANDING_TASK_KEY) || null;
}

/**
 * @param {{ items?: Array<object>, landing_not_built?: boolean }|null|undefined} firstTasks
 * @returns {'building'|'not_built'|null}
 */
export function firstLandingState(firstTasks) {
  if (firstTasks?.landing_not_built === true) return 'not_built';
  const landing = landingOf(firstTasks);
  return landing && !SETTLED.has(String(landing.state || '')) ? 'building' : null;
}

/** What a landing task on its owner's hands waits for: credits, an answer, or the owner (a retry, an approval). */
function needOf(landing) {
  if (!landing || landing.state !== 'attention') return null;
  if (landing.waits_for === 'credits') return 'credits';
  return !landing.status || landing.status === 'waiting_for_user' ? 'answer' : 'you';
}

/**
 * What Preview says in place of the test copy, and its one action.
 * @param {object|null|undefined} firstTasks
 * @returns {{ state: 'building'|'not_built', title: string, text: string, label: string,
 *   action: 'build'|'task'|'credits', taskId: number|string|null }|null}
 */
export function firstLandingWords(firstTasks) {
  const state = firstLandingState(firstTasks);
  if (!state) return null;
  if (state === 'not_built') {
    return {
      state,
      title: 'Your landing page has not been built yet.',
      text: 'Your address shows a holding page in your brand until it is.',
      label: 'Build the landing page',
      action: 'build',
      taskId: null,
    };
  }
  const landing = landingOf(firstTasks);
  const taskId = landing.task_id ?? null;
  const need = needOf(landing);
  if (need === 'credits') {
    return {
      state,
      title: 'Your landing page is waiting for credits',
      text: 'The task that builds it is on hold until you add credits or pick a plan. It starts by itself after that; nothing is lost.',
      label: 'Add credits or pick a plan',
      action: 'credits',
      taskId,
    };
  }
  if (need) {
    return {
      state,
      title: 'Your landing page needs you',
      text:
        need === 'answer'
          ? 'The task that builds it stopped and is waiting for your answer. Open it to continue.'
          : 'The task that builds it stopped. Open it to see what it needs and continue.',
      label: 'Open the task',
      action: 'task',
      taskId,
    };
  }
  return {
    state,
    title: "We're building your landing page",
    text:
      landing.state === 'working'
        ? 'It is written from your description: a hero with your value proposition, features, how it works, pricing, questions and a call to action. It appears here when that task finishes.'
        : 'The task is queued and starts on its own. Your landing page appears here when it finishes.',
    label: 'See the task',
    action: 'task',
    taskId,
  };
}
