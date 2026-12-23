/**
 * r2-acct-setup.js — where a product's setup stands and what its first tasks offer, worked out from
 * GET /apps/provision/status alone. A port of the website's provisioningSummary.js, homeNotices.js
 * sitePausedNotice, lib/setup-phase.js, hooks/useLiveEta.js advanceEta and FirstTasksList/firstTasksModel.js.
 * No React, no formatting: the screen hands in `time(value)`, `day(value)` and `lasted(seconds)`.
 */

const finite = (n) => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));

const HOLDING = 'Visitors see a holding page instead of your site.';

/**
 * Why the site is paused, in the words Home says it with (the server's `paused`: a kind and its days). Null when
 * the product runs.
 * @returns {{ title: string, body: string, action: 'plan'|'hosting'|'credits'|null }|null}
 */
export function pausedWords(paused, day) {
  if (!paused || !paused.kind) return null;
  const title = 'Your site is paused';
  switch (paused.kind) {
    case 'plan_ended': {
      const since = paused.since ? ` on ${day(paused.since)}` : '';
      const until = paused.until ? ` Without a plan, this product and everything in it is deleted on ${day(paused.until)}.` : '';
      return { title, body: `Your paid plan ended${since}. ${HOLDING} Pick a plan and your site comes back.${until}`, action: 'plan' };
    }
    case 'trial':
      return {
        title,
        body: `The free trial ended without a paid plan. ${HOLDING} Pick a plan and your site comes back on the first payment.`,
        action: 'plan',
      };
    case 'plan':
      return paused.cause === 'cancelled'
        ? {
            title,
            body: `The subscription of this product was cancelled. ${HOLDING} Pick a plan for it and your site comes back.`,
            action: 'plan',
          }
        : {
            title,
            body: `Your plan does not include hosting. ${HOLDING} Move to a plan with hosting and your site comes back.`,
            action: 'plan',
          };
    case 'credits':
      return {
        title,
        body: `Your credits are used up and the unpaid usage reached its limit. ${HOLDING} Add credits and your site comes back by itself.`,
        action: 'credits',
      };
    case 'owner':
      return { title, body: `You paused it. ${HOLDING} Resume it on the Hosting page.`, action: 'hosting' };
    case 'archived':
      return { title, body: `This product is archived. ${HOLDING} Restore it and hosting resumes.`, action: null };
    case 'admin':
      return {
        title,
        body: `Orkosi paused it${paused.note ? `: ${paused.note}` : ''}. ${HOLDING} Contact support to bring it back.`,
        action: null,
      };
    default:
      return { title, body: `${HOLDING} The Hosting page shows its state and the way to resume it.`, action: 'hosting' };
  }
}

/** "step 3 of 9 (Hosting)" from the server's phase. */
export function stepWords(sp) {
  const step = sp && sp.current_step;
  const total = Number(sp && sp.steps_total) || 9;
  if (!step || !finite(step.number)) return 'the first step';
  return step.label ? `step ${step.number} of ${total} (${step.label})` : `step ${step.number} of ${total}`;
}

/** The place in the queue and when the setup should start; null when no place is known. */
export function queueSentence(queue) {
  const position = Number(queue && queue.position);
  if (!queue || !Number.isFinite(position) || position < 1 || queue.wait_seconds === 0) return null;
  if (!finite(queue.wait_seconds)) return `Your setup is number ${position} in the queue.`;
  const minutes = Math.max(1, Math.round(Number(queue.wait_seconds) / 60));
  return `Your setup is number ${position} in the queue. It should start in about ${minutes === 1 ? '1 minute' : `${minutes} minutes`}.`;
}

/**
 * Where the setup stands, in one word and one sentence. The ONE order of the readings: a paused product is not
 * live (the server names `paused` only on a finished setup, so it is read before "done"); a cancelled copy is not a
 * failure; a repair in flight is not a failure; a phase the server calls stuck reads "Taking longer".
 * @returns {{ word: string, tone: string, line: string, done?: boolean, paused?: object, stopped?: boolean, moving?: boolean }}
 */
export function standingOf(status, { time, day, lasted }) {
  const setup = status.setup || {};
  const paused = pausedWords(status.paused, day);
  // (the note under the standing says why and the way back; the line says it once)
  if (paused) return { word: 'Paused', tone: 'warn', line: 'Setup finished, but your site is paused.', paused, done: true };
  if (status.provisioning_status === 'done' || setup.state === 'done') {
    return { word: 'Live', tone: 'ok', line: 'Setup finished. Your app is live.', done: true };
  }
  if (setup.cancelled) return { word: 'Cancelled', tone: 'bad', line: setup.message || 'The copy of your website was cancelled.' };
  // a retry the platform booked is not a failure, whatever the run's own status says
  if (setup.state === 'retrying') {
    return {
      word: 'Retrying',
      tone: 'warn',
      line: `Orkosi retries by itself${setup.retry_at ? ` at ${time(setup.retry_at)}` : ''}. Nothing to do on your side.`,
      moving: true,
    };
  }
  if (setup.state === 'failed' || status.provisioning_status === 'failed') {
    return { word: 'Failed', tone: 'bad', line: setup.message || setup.reason || 'The setup did not finish.', stopped: true };
  }
  if (status.provisioning_status === 'running') {
    const sp = status.setup_phase && typeof status.setup_phase === 'object' ? status.setup_phase : null;
    if (sp?.phase === 'stuck') {
      const stopped = `Stopped on ${stepWords(sp)}. We are on it. You get an e-mail when it is live.`;
      return { word: 'Taking longer', tone: 'warn', line: sp.error_sentence ? `${sp.error_sentence} ${stopped}` : stopped, moving: true };
    }
    const left = Number(status.eta?.remaining_seconds);
    const stepsDone = Number(sp?.steps_done) || 0;
    const head =
      sp && stepsDone === 0 ? `Starting setup: working on ${stepWords(sp)}` : status.current_step?.doing || 'Setting up your product';
    return { word: 'In progress', tone: 'info', line: `${head}.${left > 0 ? ` About ${lasted(left)} left.` : ''}`, moving: true };
  }
  if (setup.state === 'queued' || setup.state === 'queued_stuck') {
    const place =
      queueSentence(status.queue) ||
      (status.queue_position > 0 ? `Waiting for a setup slot, number ${status.queue_position} in line.` : null);
    return setup.state === 'queued'
      ? { word: 'Queued', tone: 'warn', line: place || setup.message || 'Waiting for a setup slot.', moving: true }
      : { word: 'Delayed', tone: 'warn', line: place || setup.message || 'The setup waits longer than usual to begin.', moving: true };
  }
  return { word: 'Not started', tone: 'muted', line: 'Setup starts automatically when the product is launched.' };
}

/**
 * The one sentence of the time left: a scheduled wait with its reset time, the queue's own figure, or the plain
 * estimate; "based on the last N setups" when the server says how many it read. '' without an estimate.
 */
export function etaSentence(eta, { lasted, time }) {
  if (!eta || !finite(eta.remaining_seconds)) return '';
  const tail = eta.sample_runs ? ` · based on the last ${eta.sample_runs} setups` : '';
  if (eta.waiting) {
    const rest = Math.max(0, Number(eta.remaining_seconds) - (Number(eta.waiting.seconds) || 0));
    return `Waiting for ${eta.waiting.reason} until ${time(eta.waiting.until)}, then about ${lasted(rest)}${tail}`;
  }
  const queued = Number(eta.queue_wait_seconds);
  if (queued > 0) {
    const rest = Math.max(0, Number(eta.remaining_seconds) - queued);
    return `About ${lasted(queued)} in the queue, then about ${lasted(rest)} of setup${tail}`;
  }
  return `About ${lasted(eta.remaining_seconds)} left${tail}`;
}

/** The ETA as it reads `seconds` after the server computed it: elapsed grows, what is left shrinks. */
export function advanceEta(eta, seconds) {
  if (!eta || typeof eta !== 'object') return eta;
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  if (s === 0) return eta;
  const out = { ...eta };
  if (finite(eta.remaining_seconds)) out.remaining_seconds = Math.max(0, Number(eta.remaining_seconds) - s);
  if (finite(eta.current_step_elapsed_seconds)) out.current_step_elapsed_seconds = Number(eta.current_step_elapsed_seconds) + s;
  if (eta.waiting && finite(eta.waiting.seconds)) out.waiting = { ...eta.waiting, seconds: Math.max(0, Number(eta.waiting.seconds) - s) };
  return out;
}

/** The words under the stage that runs now: "so far" from the live clock, "usually about" from the server. */
export function runningStepWords(doing, eta, lasted) {
  const parts = [`${doing}`];
  if (finite(eta?.current_step_elapsed_seconds)) parts.push(`${lasted(eta.current_step_elapsed_seconds)} so far`);
  if (Number(eta?.current_step_expected_seconds) > 0) parts.push(`usually about ${lasted(eta.current_step_expected_seconds)}`);
  return parts.join(' · ');
}

// ── the first tasks that wait for their owner ("Choose what to build next") ────────────────────────────────────────

export const CHOICE_TITLE = 'Choose what to build next';
export const CHOICE_SENTENCE = 'Your landing page is built first. Start any of these when you want it; nothing here starts by itself.';

export const waitsForChoice = (item) => Boolean(item) && item.waits_for === 'choice';

/** The labels of the entries a row needs started before it. */
export function needsFirstOf(item) {
  const list = Array.isArray(item?.needs_first) ? item.needs_first : [];
  return list.map((n) => String(n?.label || '').trim()).filter(Boolean);
}

/** "Start A first." / "Start A and B first." / "Start A, B and C first." */
export function needsFirstSentence(labels) {
  if (labels.length === 0) return '';
  const named = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`;
  return `Start ${named} first.`;
}

/**
 * What a row offers: start (covered, or nothing says it is not), upgrade (the server offers a plan), buy (a pack),
 * wait (not covered and the offer not known yet: no guess), needs (another row of the group must be started first).
 * @returns {'start'|'upgrade'|'buy'|'wait'|'needs'}
 */
export function choiceActionOf(item) {
  if (needsFirstOf(item).length > 0) return 'needs';
  if (!item || item.covered !== false) return 'start';
  if (item.credit_action === 'buy_credits') return 'buy';
  if (item.credit_action === 'subscribe') return 'upgrade';
  return 'wait';
}

/** The list split in two: the rows that wait for their owner, and the rest. */
export function splitFirstTasks(firstTasks) {
  const listed = Array.isArray(firstTasks?.items) ? firstTasks.items : [];
  const choice = listed.filter(waitsForChoice);
  return { choice, items: choice.length > 0 ? listed.filter((i) => !waitsForChoice(i)) : listed };
}
