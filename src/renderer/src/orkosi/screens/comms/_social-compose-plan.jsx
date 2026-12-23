/**
 * _social-compose-plan.jsx: when a post goes out and what happens around it: kept as a draft, at a chosen time, or
 * at the next free posting time (POST /marketing/social/queue/next-slot, asked as soon as that is chosen and shown
 * live); repeated every N days until a last day; held until somebody approves it. "Publish now" is the composer's
 * own button, so it is not one of the choices here. A queue without posting times says so and names the way.
 */
import { useOrkosi } from '../../context.js';
import { Field, Icon, Toggle, fmt, useLoad } from '../../kit.jsx';
import { api, itemOf } from '../../api.js';
import { localInput } from './_parts.jsx';
import { TIMING } from './_social-planning.js';
import { refusalWords } from './_social-compose-rules.js';

const SOCIAL = '/marketing/social';
const CHOICES = [
  { id: TIMING.DRAFT, label: 'Save as draft', icon: 'save' },
  { id: TIMING.SCHEDULE, label: 'Pick a time', icon: 'calendar-clock' },
  { id: TIMING.QUEUE, label: 'Next posting time', icon: 'list-ordered' },
];

/** The next free posting time, read while "Next posting time" is chosen and the networks or accounts change. */
export function useNextSlot({ enabled, accountIds, excludePostId }) {
  const { product } = useOrkosi();
  const key = (accountIds || []).join(',');
  return useLoad(
    () =>
      api.post(`${SOCIAL}/queue/next-slot`, {
        product_slug: product.slug,
        account_ids: accountIds || [],
        ...(excludePostId ? { exclude_post_id: excludePostId } : {}),
      }),
    [product.slug, key, excludePostId],
    { skip: !enabled },
  );
}

/** What the queue says: looking, the time it found, or why it cannot. */
function QueueWords({ queue, onSettings }) {
  if (queue.loading) return <p className="muted sc-help">Looking for the next free posting time…</p>;
  if (queue.error) {
    const words = refusalWords(queue.error);
    return (
      <p
        className={`cm-note ${queue.error.code === 'NO_POSTING_TIMES' || queue.error.code === 'QUEUE_FULL' ? 'is-warn' : 'is-bad'}`}
        role="status"
      >
        {words}{' '}
        {onSettings && (
          <button type="button" className="sc-link" onClick={onSettings}>
            Set your posting times
          </button>
        )}
      </p>
    );
  }
  const slot = itemOf(queue.data);
  if (!slot?.scheduled_at) return null;
  return (
    <p className="muted sc-help" data-next-slot={slot.scheduled_at}>
      Goes out at the next free posting time: <strong>{fmt.time(slot.scheduled_at)}</strong> your time
      {slot.timezone ? ` (posting times are set in ${slot.timezone})` : ''}.
    </p>
  );
}

export function Plan({
  timing,
  onTiming,
  when,
  onWhen,
  queue,
  onSettings,
  repeatDays,
  onRepeatDays,
  repeatUntil,
  onRepeatUntil,
  maxRepeatDays = 365,
  needsApproval,
  onNeedsApproval,
}) {
  const repeating = repeatDays !== '';
  const repeatBad = repeating && !(Number.isInteger(Number(repeatDays)) && Number(repeatDays) >= 1 && Number(repeatDays) <= maxRepeatDays);
  return (
    <div className="sc-block" aria-label="When">
      <div className="sc-block-head">
        <h3>When</h3>
        <div className="sc-seg" role="radiogroup" aria-label="When it goes out">
          {CHOICES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={timing === c.id}
              className={timing === c.id ? 'is-on' : ''}
              onClick={() => onTiming(c.id)}
            >
              <Icon name={c.icon} size={13} /> {c.label}
            </button>
          ))}
        </div>
      </div>
      {timing === TIMING.SCHEDULE && (
        <Field label="Day and time">
          <input className="input" type="datetime-local" min={localInput()} value={when} onChange={(e) => onWhen(e.target.value)} />
        </Field>
      )}
      {timing === TIMING.QUEUE && <QueueWords queue={queue} onSettings={onSettings} />}
      <div className="ok-stack sc-rule">
        <Toggle
          checked={repeating}
          disabled={timing === TIMING.DRAFT}
          label="Repeat this post"
          hint={timing === TIMING.DRAFT ? 'Pick a time or the next posting time to repeat a post.' : undefined}
          onChange={(on) => onRepeatDays(on ? '7' : '')}
        />
        {repeating && timing !== TIMING.DRAFT && (
          <>
            <div className="sc-two">
              <Field label="Every how many days" error={repeatBad ? `Use a whole number of days from 1 to ${maxRepeatDays}.` : undefined}>
                <input
                  className="input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={maxRepeatDays}
                  value={repeatDays}
                  onChange={(e) => onRepeatDays(e.target.value)}
                />
              </Field>
              <Field label="Last day (optional)">
                <input className="input" type="date" value={repeatUntil} onChange={(e) => onRepeatUntil(e.target.value)} />
              </Field>
            </div>
            {!repeatBad && (
              <p className="muted sc-help">
                After each time it goes out, the next one is scheduled at the same time of day. Stop it from the post.
              </p>
            )}
          </>
        )}
      </div>
      <div className="ok-stack sc-rule">
        <Toggle
          checked={needsApproval}
          label="Needs approval before it goes out"
          hint={
            needsApproval
              ? 'The post waits until somebody approves it, even past its time. After saving, open the post and make a review link: the reviewer sees the post per network and approves it or asks for changes, without an account.'
              : undefined
          }
          onChange={onNeedsApproval}
        />
      </div>
    </div>
  );
}
