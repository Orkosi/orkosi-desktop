/**
 * _social-calendar-chip.jsx — the one way a post is drawn on the calendar, in all three views, and the keyboard way
 * to move it.
 *
 *   <PostChip variant="row">      a full line: time, caption, the networks' marks, status (the day list of the month
 *                                 view, the day view)
 *   <PostChip variant="compact">  a small card for a narrow column: time and status dot, two lines, marks (the week)
 *   <MoveDialog>                  another day, another time, or both (POST /posts/:id/reschedule, _social-calendar.js
 *                                 `moveCheck` says what the body is)
 *
 * Pressing a chip opens the post. A post that may move (`canMovePost`) can be dragged and has a Move button; every
 * other post has neither. `chip` is what every chip of the calendar shares: `{ dragging, onDragStart, onDragEnd,
 * onOpen, onMove, moveBusy, extraFor }` (`extraFor(post)` is drawn next to the marks: the tag dots).
 */
import { useState } from 'react';
import { Field, Icon, Modal, StatusBadge, fmt } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { networkLabel } from '../../network-marks.js';
import { statusTone } from '../../status-tones.js';
import { canMovePost, dayKey, moveCheck, postMoment, timeKey, timeLabel } from './_social-calendar.js';
import { postNetworks } from './_social-cal-list.js';

/** The networks a post goes to, as their marks, once each, named for a screen reader. */
export function Marks({ post, size = 14 }) {
  const networks = postNetworks(post);
  if (!networks.length) return null;
  return (
    <span className="sc-marks" role="img" aria-label={networks.map(networkLabel).join(', ')}>
      {networks.map((id) => (
        <NetworkMark key={id} id={id} size={size} />
      ))}
    </span>
  );
}

/** The posts of a day as row chips (`bare`: without a border of their own, inside a cell that has one). */
export function PostRows({ posts, chip, bare = false }) {
  return (
    <div className={`sc-rows ${bare ? 'is-bare' : ''}`}>
      {posts.map((post) => (
        <PostChip key={post.id} post={post} variant="row" chip={chip} />
      ))}
    </div>
  );
}

export function PostChip({ post, variant = 'row', chip }) {
  const { dragging, onDragStart, onDragEnd, onOpen, onMove, moveBusy = false, extraFor } = chip || {};
  const movable = canMovePost(post);
  const time = timeLabel(postMoment(post));
  const moving = dragging?.id === post.id;
  const extra = extraFor?.(post) ?? null;
  const drag = {
    draggable: movable,
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(post.id));
      onDragStart?.(post);
    },
    onDragEnd: () => onDragEnd?.(),
  };
  const moveLabel = `Move the ${time} post to another day or time`;
  const caption = post.content ? <span>{post.content}</span> : <span className="muted">No caption</span>;

  if (variant === 'compact')
    return (
      <div
        className={`sc-card ${movable ? 'is-movable' : ''} ${moving ? 'is-moving' : ''}`}
        data-post={post.id}
        data-variant="compact"
        {...drag}
      >
        <button type="button" className="sc-card-open" onClick={() => onOpen?.(post)}>
          <span className="sc-card-time">
            <span className={`sc-dot is-${statusTone(post.status)}`} aria-hidden="true" />
            {time}
            <span className="sc-sr">{post.status}</span>
          </span>
          <span className="sc-card-words">{caption}</span>
          <span className="sc-marks">
            <Marks post={post} size={12} />
            {extra}
          </span>
        </button>
        {movable && onMove && (
          <button
            type="button"
            className="sc-card-move"
            onClick={() => onMove(post)}
            disabled={moveBusy}
            aria-label={moveLabel}
            title="Move"
          >
            <Icon name="calendar-clock" size={13} />
          </button>
        )}
      </div>
    );

  return (
    <div className={`sc-post ${moving ? 'is-moving' : ''}`} data-post={post.id} data-variant="row" {...drag}>
      {movable && (
        <span className="sc-grip" title="Drag to move this post" aria-hidden="true">
          <Icon name="grip-vertical" size={14} />
        </span>
      )}
      <button type="button" className="sc-post-open" onClick={() => onOpen?.(post)}>
        <span className="sc-post-time">{time}</span>
        <span className="sc-post-words">{caption}</span>
        <span className="sc-post-side">
          <Marks post={post} />
          {extra}
          <StatusBadge status={post.status} />
        </span>
      </button>
      {movable && onMove && (
        <button type="button" className="sc-post-move" onClick={() => onMove(post)} disabled={moveBusy} aria-label={moveLabel}>
          <Icon name="calendar-clock" size={13} /> Move
        </button>
      )}
    </div>
  );
}

const HINT = {
  same: 'The post is already on this day at this time.',
  past_day: 'Pick today or a later day.',
  past_time: 'That time has already passed. Pick a later time.',
  invalid: 'Pick a day and a time.',
  locked: 'Only a scheduled post can be moved.',
};

/**
 * The keyboard way to move a scheduled post: another day, another time, or both, in this computer's time like the
 * composer's "Day and time". `onMove(post, body)` gets the body of POST /posts/:id/reschedule and answers a promise;
 * a refusal is shown here, in the server's words.
 */
export function MoveDialog({ post, busy, error, onMove, onClose }) {
  const today = dayKey(new Date());
  const ownTime = timeKey(post.scheduled_at);
  const [date, setDate] = useState(dayKey(post.scheduled_at) >= today ? dayKey(post.scheduled_at) : today);
  const [time, setTime] = useState(ownTime);
  const check = moveCheck(post, date, time);
  const quiet = check.ok || check.reason === 'same';
  return (
    <Modal
      title="Move post"
      hint={`Scheduled for ${fmt.time(post.scheduled_at)}. Pick another day, another time, or both.`}
      yes="Move post"
      busy={busy}
      disabled={!check.ok}
      onClose={onClose}
      onSubmit={() => check.ok && onMove(post, check.body)}
    >
      <div className="sc-move-fields">
        <Field label="New day">
          <input className="input" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="New time">
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <p className={`sc-move-hint ${quiet ? 'muted' : 'is-bad'}`} role={quiet ? undefined : 'alert'}>
        {check.ok
          ? time === ownTime
            ? 'The post moves to this day at the same time.'
            : `The post moves to ${fmt.time(check.at)}, your time.`
          : HINT[check.reason]}
      </p>
      {error && (
        <p className="cm-note is-bad" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
