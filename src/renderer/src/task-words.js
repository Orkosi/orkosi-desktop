/**
 * task-words.js — the words Orkosi's task states wear and the states a task may be taken from: plain values, so the
 * list at the left, the screens and the tests read the same ones.
 */
/**
 * The word each task state wears, as Orkosi itself says it (the server's lib/task-status-labels.js): the list of
 * tasks beside the folders and the Tasks screen then name a state with one word.
 */
export const STATUS_WORDS = {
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
  failed: 'Did not complete',
  cancelled: 'Cancelled',
  rejected_by_guard: 'Rejected',
  superseded: 'Rewritten',
  archived: 'Archived',
};
/**
 * The same states for work the person built here and handed back: what happens to THEIR branch (the review sent it
 * back to them, it is being shipped, it shipped) says more than the general word.
 */
export const OWN_WORDS = {
  ...STATUS_WORDS,
  fix_needed: 'Sent back',
  merge_pending: 'Shipping',
  merging: 'Shipping',
  merged: 'Shipped',
  done: 'Shipped',
};
/** The states a person may take a task from (Orkosi's own rule: lib/tasks/own-build.js). */
export const TAKEABLE = new Set(['todo', 'backlog', 'fix_needed', 'on_hold']);

/** Older list responses omit output_type. Keep their existing behaviour and let the server decide. */
export const codeOutput = (task) => task?.output_type == null || task.output_type === 'code';
export const canTake = (task) => codeOutput(task) && TAKEABLE.has(task.status);
