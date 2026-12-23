/**
 * r2-host-deploy.js — the pure part of a deployment drawn as a timeline, the website's rules (hosting/HostingShared.jsx
 * DeploymentSteps, hosting/queueWaitWords.js, hosting/startedByWords.js, lib/deployError.js,
 * hosting/deployConfirmCopy.js rollbackHint): the steps a version goes through and where this one stands, what a
 * queued one waits for, who published and on which rule, the one line of a failed build a person can act on, and
 * whether a rollback is instant. No React; tested in test/r2-host-deploy.test.js.
 */

/** The steps of a deployment, in order. */
export const STEPS = Object.freeze([
  { key: 'queued', label: 'Queued' },
  { key: 'building', label: 'Build' },
  { key: 'pushing', label: 'Push' },
  { key: 'deploying', label: 'Roll out' },
  { key: 'verifying', label: 'Verify' },
  { key: 'live', label: 'Live' },
]);
const PINNED = ['promote', 'rollback', 'reset']; // a saved build is used: there is an image, nothing is pushed
const ENDED_BADLY = { failed: 'Failed', rolled_back: 'Rolled back', cancelled: 'Cancelled' };

/** Where a status stands among the steps (a failure stays at the step it died in; unknown is -1). */
function stepIndex(status) {
  const i = STEPS.findIndex((s) => s.key === status);
  if (i !== -1) return i;
  if (status === 'superseded') return STEPS.length - 1;
  return -1;
}

/**
 * The steps of one deployment with the state of each: `done`, `now`, `failed` or `todo`, and `end` (the word that
 * closes a strip of one that ended badly, or ''). A promote, rollback or reset shows "Image" (reset: "Image + DB")
 * in place of Build and skips Push.
 * @param {{ status?: string, trigger?: string }} d
 * @returns {{ steps: { key: string, label: string, state: 'done'|'now'|'failed'|'todo' }[], end: string, moving: boolean }}
 */
export function deploymentSteps(d) {
  const status = String(d?.status || '');
  const idx = stepIndex(status);
  const end = ENDED_BADLY[status] || '';
  const pinned = PINNED.includes(d?.trigger);
  const finished = status === 'live' || status === 'superseded';
  const steps = STEPS.map((s) => (pinned && s.key === 'building' ? { ...s, label: d.trigger === 'reset' ? 'Image + DB' : 'Image' } : s))
    .filter((s) => !(pinned && s.key === 'pushing'))
    .map((s, i) => {
      const pos = stepIndex(s.key);
      let state = 'todo';
      if (finished || idx > pos) state = 'done';
      else if (idx === pos && !end) state = 'now';
      else if (end && idx === -1 && i === 0) state = 'failed';
      return { key: s.key, label: s.label, state };
    });
  return { steps, end, moving: idx !== -1 && !finished && !end };
}

const dayTime = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const since = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
};

/** What stands ahead of a queued deployment, one sentence per state of `queue`. */
function aheadWords(queue) {
  if (queue.state === 'in_line') {
    const n = Math.max(0, Math.trunc(Number(queue.ahead) || 0));
    if (n === 0) return 'It is next in line.';
    return n === 1 ? '1 build is ahead of it.' : `${n} builds are ahead of it.`;
  }
  if (queue.state === 'not_taken')
    return 'It is first in line and no builder has taken it yet. This happens for a few minutes while the builders restart after an update of Orkosi. It starts when they are back.';
  if (queue.state === 'behind_own') return 'An earlier change of this copy is being built now. This one starts after it.';
  return 'The builders are busy. It starts as soon as one is free.';
}

/**
 * The sentence of a queued deployment: waiting to be built, since when, and what is ahead of it. '' when the row
 * carries no `queue` (it is not queued, or an older server sent it).
 * @param {{ since?: string|null, state?: string, ahead?: number|null }|null|undefined} queue
 */
export function queueWaitWords(queue) {
  if (!queue || typeof queue !== 'object') return '';
  const when = queue.since ? dayTime(queue.since) : '';
  const waiting = when ? `Waiting to be built since ${when} (${since(queue.since)}).` : 'Waiting to be built.';
  return `${waiting} ${aheadWords(queue)} This line updates by itself.`;
}

/** One sentence per rule of the platform (the same names as the server's publish-actor RULES). */
const RULE_WORDS = {
  'standing-order': 'Published by itself: your standing order',
  'first-tasks': 'Published by itself: the first tasks of a new business',
  'trial-plan': 'Published by itself: your plan has no review step',
  'test-fleet': 'Published by itself: a test run of the platform',
};

/**
 * Who started a publish, and on which rule when the platform did it by itself. '' for a deployment that is not a
 * publish (a build, a rollback, a restart): the person's name then stands alone where the list names them.
 * @param {{ trigger?: string, started_by?: any, started_by_name?: string|null, started_by_rule?: string|null, started_by_actor?: string|null }} d
 */
export function publishedBy(d) {
  if (!d || d.trigger !== 'promote') return '';
  if (d.started_by !== null && d.started_by !== undefined && d.started_by !== '') {
    const name = typeof d.started_by_name === 'string' ? d.started_by_name.trim() : '';
    return name ? `Published by ${name}` : 'Published by a person';
  }
  if (RULE_WORDS[d.started_by_rule]) return RULE_WORDS[d.started_by_rule];
  if (d.started_by_actor === 'template-recall') return 'Published by itself: a template repair';
  return 'Published by itself';
}

// "#27 0.630 …" (step and seconds) and "#27 ERROR: …" (step only), as docker writes a build's output
const DOCKER_STEP = /^#\d+\s+(?:\d+(?:\.\d+)?\s+)?/;
const ERROR_WORDS = /error|fail|invalid|fatal|denied|not found|exit code/i;

/**
 * The one line of a failed deployment a person can act on: docker's step prefixes dropped, the "Command failed"
 * header ignored, the last line that names an error preferred, else the first meaningful line.
 * @param {string|null|undefined} error the deployment's whole `error`
 */
export function errorLine(error) {
  const lines = String(error || '')
    .split('\n')
    .map((l) => l.replace(DOCKER_STEP, '').trim())
    .filter(Boolean);
  if (!lines.length) return '';
  const meaningful = lines.filter((l) => !/^Command failed: docker build/i.test(l) && !/^-+$/.test(l));
  return [...meaningful].reverse().find((l) => ERROR_WORDS.test(l)) || meaningful[0] || lines[0];
}

/** The words under a Roll back button: how long it takes and why. */
export const rollbackHint = (d) =>
  d?.instant_rollback
    ? 'Usually under a minute: the saved build of this version is used'
    : 'Uses the saved build of this version when we still have it';

/** How the rollback happens, for the question asked before it. */
export const rollbackHow = (d) =>
  d?.instant_rollback
    ? 'It usually takes under a minute: the saved build of that version is used, nothing is built again.'
    : 'The saved build of that version is used when we still have it; otherwise it is built again from the same code, which takes a few minutes.';

/**
 * The recent versions of production a person can go back to: the last `most` that are redeployable, the one that
 * is live marked. One version alone means there is nothing to go back to yet.
 * @param {object[]} rows the deployments of production, newest first
 * @param {string|number|null|undefined} currentId
 */
export function recentVersions(rows, currentId, most = 5) {
  const kept = (rows || []).filter((d) => d.redeployable).slice(0, most);
  return kept.map((d) => ({ ...d, live: currentId !== null && currentId !== undefined && String(d.id) === String(currentId) }));
}

/** The line beside the heading of the recent versions. */
export const recentLine = (n) =>
  n <= 1 ? 'The only version so far: there is nothing to roll back to yet.' : `Roll back to any of the last ${n} in one press.`;
