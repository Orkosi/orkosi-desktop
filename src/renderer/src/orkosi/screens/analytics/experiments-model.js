/**
 * experiments-model.js — what the Experiments screen decides without React: the verdict's words and tone, an
 * experiment's state in words, a change in words, a goal in words, the body of a new experiment and the sentence
 * that stops one from being sent, and the buttons a row offers.
 *
 * The verdict's `state` is the service's (backend/lib/site-experiments/significance.js); its sentence is sent in
 * `results.message` and shown as it is. The short words of the pill are the website's (ExperimentResults.jsx).
 */

const VERDICTS = {
  b_better: { label: 'B is winning', tone: 'ok' },
  a_better: { label: 'A is winning', tone: 'ok' },
  no_difference_yet: { label: 'No clear winner yet', tone: 'warn' },
};

/** The pill over the numbers: `{ label, tone }`; a state not known (and a draft's) is "Not enough data". */
export const verdictOf = (state) => VERDICTS[state] || { label: 'Not enough data', tone: 'muted' };

/** An experiment's state as its pill: Draft, Running, "Ended, kept B". */
export function statusWords(exp) {
  if (exp?.status === 'running') return { label: 'Running', tone: 'info' };
  if (exp?.status === 'ended') {
    const kept = exp.winner === 'a' || exp.winner === 'b' ? `, kept ${exp.winner.toUpperCase()}` : '';
    return { label: `Ended${kept}`, tone: 'muted' };
  }
  return { label: 'Draft', tone: 'muted' };
}

/** One change of version B in words: `Text: "Book a table" becomes "Reserve your table"`. */
export const changeWords = (c) => `${c?.kind === 'image' ? 'Picture' : 'Text'}: "${c?.find ?? ''}" becomes "${c?.replace ?? ''}"`;

/** A goal as the website names it in a list: `Book a call (event book_click)`, `Thanks (visits /thanks)`, or its name alone. */
export function goalWords(g) {
  if (!g) return '';
  const name = String(g.name || '');
  if (g.kind === 'page') return name === `Visit ${g.page_path}` ? name : `${name} (visits ${g.page_path})`;
  return name === g.event_name ? name : `${name} (event ${g.event_name})`;
}

/** The two sides of the results table, in order, with the words of each. */
export const SIDES = [
  ['a', 'A, the page as it is'],
  ['b', 'B, your changes'],
];

/** A change as the form starts it. */
export const emptyChange = () => ({ kind: 'text', find: '', replace: '' });

/**
 * What was written, as the service takes it: `{ body }`, or `{ error }` with the sentence that stops it (the
 * service's own words for the same refusal, so the person reads one sentence whichever side finds it first).
 */
export function bodyOf({ page_path, goal_id, name, changes } = {}) {
  const page = String(page_path || '').trim();
  if (!page.startsWith('/') || /[\s?#*]/.test(page) || page.length > 300)
    return { error: 'The page is its path on your site, like / or /pricing' };
  if (!goal_id) return { error: 'Pick a goal of this site (Analytics, Goal conversions)' };
  const kept = (changes || [])
    .map((c) => ({
      kind: c?.kind === 'image' ? 'image' : 'text',
      find: String(c?.find || '').trim(),
      replace: String(c?.replace || '').trim(),
    }))
    .filter((c) => c.find || c.replace);
  if (!kept.length) return { error: 'Variant B needs at least one change' };
  if (kept.length > 10) return { error: 'Variant B takes at most 10 changes' };
  for (const c of kept) {
    if (!c.find || !c.replace) return { error: 'Each change needs the current value and the new one' };
    if (c.find === c.replace) return { error: 'The new value is the same as the current one' };
    if (c.kind === 'image' && ![c.find, c.replace].every((u) => /^(https?:\/\/|\/)\S+$/.test(u)))
      return { error: 'An image change takes two addresses: the picture now on the page and the new one' };
  }
  const body = { page_path: page.length > 1 ? page.replace(/\/+$/, '') : page, goal_id: Number(goal_id), changes: kept };
  const title = String(name || '').trim();
  if (title) body.name = title.slice(0, 120);
  return { body };
}

/**
 * The buttons a row offers the person: `start` (and whether it is `off`, the switch being closed), `keep` (A or
 * B, a running one), `del` (a draft or an ended one). Nobody but a member sees any.
 */
export function actionsOf(exp, { canEdit = true, enabled = true } = {}) {
  if (!canEdit || !exp) return { start: false, off: false, keep: false, del: false };
  const status = exp.status || 'draft';
  return {
    start: status === 'draft',
    off: status === 'draft' && !enabled,
    keep: status === 'running',
    del: status !== 'running',
  };
}

/** The words of the pill of a feature the service keeps closed, as the website says them. */
export const OFF_WORDS = 'Experiments are not switched on for this workspace yet. Ask Orkosi to open them.';
