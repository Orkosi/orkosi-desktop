/**
 * _social-post-rules.js: the rules of the page of one post that need no React, ported from the website
 * (pages/Marketing/social/planning.js, threadDelays.js, automation.js and options/options.js): what can be done to a
 * post in its state, the follow-ups of a target (the first comment and the thread parts) as rows with what each
 * says, when a waiting one goes out, whether the failed ones can be sent again, whether a post carries a short
 * link, what a plug does in a sentence, and what a post asks of each network. No JSX: a Node test reads this file.
 */

// ── what the post's state allows (the website's PostDetailDialog) ─────────────────────────────────────────────────

/** Statuses PATCH /posts/:id accepts: the post can be edited. */
export const EDITABLE = new Set(['draft', 'scheduled', 'failed']);
/** The post can be published now, by hand (a partly published one again, a cancelled one after all). */
export const PUBLISHABLE = new Set(['draft', 'scheduled', 'failed', 'partial', 'cancelled']);
/** A review link can be made: the post has not gone out. */
export const REVIEWABLE = new Set(['draft', 'scheduled']);

/** Does the post wait for an approval nobody gave yet? "Publish now" is then held back (the server would refuse). */
export const awaitsApproval = (post) => post?.needs_approval === true && post?.approval_status !== 'approved';

/** What the page offers for a post: each key true when its button is shown. */
export function actionsOf(post) {
  const status = String(post?.status || 'draft');
  return {
    publish: PUBLISHABLE.has(status),
    publishHeld: PUBLISHABLE.has(status) && awaitsApproval(post),
    edit: EDITABLE.has(status),
    move: status === 'scheduled',
    cancel: status === 'scheduled' || status === 'failed',
    review: REVIEWABLE.has(status),
  };
}

// ── follow-ups: the first comment and the thread parts of one target ──────────────────────────────────────────────

const PART_STATUS = { posted: 'posted', failed: 'failed', skipped: 'skipped', pending: 'waiting' };
/** The status word StatusBadge knows for each follow-up state. */
export const FOLLOWUP_BADGE = { posted: 'published', failed: 'failed', skipped: 'skipped', waiting: 'pending' };

const asList = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
export const threadParts = (post) => asList(post?.thread_parts);

/** The follow-ups of a target as rows: `{ key, label, status, permalink, detail }`. */
export function followupRows(target) {
  const state = target?.followup_state;
  if (!state) return [];
  const rows = [];
  const row = (key, label, item) =>
    rows.push({
      key,
      label,
      status: PART_STATUS[item.status] || 'waiting',
      permalink: item.permalink || null,
      detail: item.error || item.reason || (item.media_dropped ? 'Posted without its media: comments here carry text only.' : null),
    });
  if (state.first_comment) row('first', 'First comment', state.first_comment);
  (state.parts || []).forEach((part, i) => row(`part-${i}`, `Part ${i + 2}`, part));
  return rows;
}

/** Can the failed follow-ups of a target be sent again? */
export const canRetryFollowups = (target) => target?.followup_status === 'failed';

/** A wait as whole minutes; anything else is "right away". */
export const cleanDelay = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** "Right away", "5 minutes", "1 hour", "1 hour 30 minutes". */
export function delayLabel(minutes) {
  const n = cleanDelay(minutes);
  if (n === 0) return 'Right away';
  const hours = Math.floor(n / 60);
  const rest = n % 60;
  return [hours ? plural(hours, 'hour') : '', rest ? plural(rest, 'minute') : ''].filter(Boolean).join(' ');
}
/** The wait a post asks for before thread part `index` (0 = part 2). */
export const partDelayOf = (post, index) => cleanDelay(threadParts(post)[index]?.delay_minutes);

const itemsOf = (state) => [state?.first_comment, ...(state?.parts || [])].filter(Boolean);
/** Something failed under a target that still waits for something else: the failed item can be tried again now. */
export const hasHeldFailure = (target) =>
  target?.followup_status === 'waiting' && itemsOf(target.followup_state).some((i) => i.status === 'failed');

/**
 * What to say about the items of one target that have not gone out, keyed like followupRows: `{ dueAt }` when its
 * clock runs, `{ afterMinutes, after }` for a part behind one that has not gone out.
 */
export function waitNotes(target, post) {
  const state = target?.followup_state;
  const notes = {};
  if (!state) return notes;
  const moving =
    ['waiting', 'running'].includes(target.followup_status) ||
    (target.followup_status === 'failed' && Boolean(target.followup_next_attempt_at));
  const note = (key, item, afterMinutes, after) => {
    if (item?.status !== 'pending') return;
    if (item.due_at) {
      if (moving) notes[key] = { dueAt: item.due_at };
    } else if (afterMinutes > 0) notes[key] = { afterMinutes, after };
  };
  note('first', state.first_comment, 0, '');
  (state.parts || []).forEach((item, i) => note(`part-${i}`, item, partDelayOf(post, i), `part ${i + 1}`));
  return notes;
}

/** The words of a wait note. `time` writes a moment. */
export function waitNoteText(note, time = (v) => String(v)) {
  if (!note) return '';
  if (note.dueAt) return `Goes out at ${time(note.dueAt)}`;
  return `Goes out ${delayLabel(note.afterMinutes)} after ${note.after} is posted`;
}

// ── links, plugs, network options ─────────────────────────────────────────────────────────────────────────────────

const SHORT_RE = /https?:\/\/[^\s/]+\/l\/[A-Za-z0-9]{6,16}(?![A-Za-z0-9/])/;
/** Does the post carry one of Orkosi's short links (its clicks are then counted)? */
export function hasShortLink(post) {
  const pieces = [post?.content, post?.link_url, post?.first_comment];
  for (const key of ['thread_parts', 'network_overrides']) {
    const v = post?.[key];
    if (v) pieces.push(typeof v === 'string' ? v : JSON.stringify(v));
  }
  return pieces.some((text) => SHORT_RE.test(String(text || '')));
}

const metricLabel = (id, metrics) => metrics.find((m) => m.id === id)?.label || String(id || '').replace(/_/g, ' ');
const windowText = (hours) =>
  Number(hours) === 1 ? '1 hour' : Number(hours) % 24 === 0 && Number(hours) >= 48 ? `${Number(hours) / 24} days` : `${hours} hours`;
/** What a plug does, in one sentence. `num` writes a number. */
export function plugSentence(plug, { metrics = [], repostName = '' } = {}, num = (n) => String(n)) {
  const when = `When a post reaches ${num(plug.threshold)} ${metricLabel(plug.metric, metrics)} within ${windowText(plug.window_hours)}`;
  if (plug.action === 'comment') {
    const text = String(plug.comment_text || '').trim();
    const shown = text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
    return `${when}, add the comment "${shown}".`;
  }
  return `${when}, repost it from ${repostName || 'another account'}.`;
}
/** A run's outcome for the log: the StatusBadge status and the words. */
export function runOutcome(run) {
  if (run.status === 'done') return { status: 'published', label: run.action === 'repost' ? 'Reposted' : 'Commented' };
  if (run.status === 'failed')
    return run.will_retry ? { status: 'pending', label: 'Failed, trying again' } : { status: 'failed', label: 'Failed' };
  if (run.status === 'skipped') return { status: 'paused', label: 'Did not run' };
  return { status: 'pending', label: 'Running' };
}

/** What a post asks of its networks, as stored: `{ platform: { key: value } }`, empty ones left out. */
export function optionsFromPost(post) {
  let stored = post?.network_options;
  if (typeof stored === 'string') {
    try {
      stored = JSON.parse(stored);
    } catch {
      stored = null;
    }
  }
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  return Object.fromEntries(
    Object.entries(stored)
      .filter(([, values]) => values && typeof values === 'object' && Object.keys(values).length)
      .map(([platform, values]) => [platform, { ...values }]),
  );
}
/** The options set for one network as rows `{ key, label, type, value }`, in the words of the network's table. */
export function describeOptions(network, values) {
  return (network?.options || [])
    .filter((option) => values?.[option.key] !== undefined && values[option.key] !== null && values[option.key] !== '')
    .map((option) => {
      const raw = values[option.key];
      const value =
        option.type === 'select'
          ? (option.choices || []).find((c) => String(c.id ?? c.value) === String(raw))?.label || String(raw)
          : option.type === 'boolean'
            ? raw
              ? 'Yes'
              : 'No'
            : raw;
      return { key: option.key, label: option.label, type: option.type, value };
    });
}

/** What the YouTube approval panel says: waiting (late or not), approved and when, or nothing. */
export function youtubeView(status) {
  const open = (status?.targets || []).filter((t) => t.state === 'waiting' || t.state === 'approved');
  if (!open.length) return { state: null, at: null, late: false };
  const waiting = open.filter((t) => t.state === 'waiting');
  if (waiting.length) return { state: 'waiting', at: null, late: waiting.some((t) => t.late === true) };
  const times = open.map((t) => t.approved_at).filter(Boolean);
  return { state: 'approved', at: times.sort().pop() || null, late: false };
}
