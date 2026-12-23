/**
 * _social-calendar.jsx — the Social calendar in three views (month, week, day), fed by GET /calendar?from&to
 * (`{ days: [{ date, posts }], total }`; the stand-in and the server group by the UTC day, the views by this
 * computer's day, so the groups are rebuilt: _social-calendar.js). This file reads the posts, holds what is moving,
 * and lays out the head and the view; the rules are in _social-calendar.js and the drawings in
 * _social-calendar-grid.jsx. Pressing a post opens its page.
 *
 * A scheduled post moves through POST /posts/:id/reschedule: dropped on a day it keeps its time of day (`{ date }`),
 * dropped on an hour it goes to that exact time (`{ scheduled_at }`), and its Move button (the keyboard way) offers
 * both; the answer is `{ data: { id, status, scheduled_at, timezone } }`. A published, draft or cancelled post has
 * neither. Coloured tags (GET /tags, GET /post-tags): every chip shows the dots of its post's tags, and the Tags
 * button shows only the posts that carry one of the picked tags.
 *
 * `onNew(day)` is called with the yyyy-mm-dd of a "New post" press (the composer takes a day; the hour chosen on
 * the grid is not carried yet), `onOpen(post)` with the post pressed.
 */
import { useCallback, useMemo, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Failed, Icon, Panel, Skeleton, Tabs, fmt, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import { TagDots, TagFilter, useTags } from './_social-cal-parts.jsx';
import { MoveDialog } from './_social-calendar-chip.jsx';
import { HourGrid, MonthView } from './_social-calendar-grid.jsx';
import {
  VIEWS,
  canMovePost,
  countPosts,
  dayKey,
  postsByDay,
  rangeLabel,
  rescheduleBody,
  sameRange,
  shiftDate,
  viewDays,
  viewRange,
} from './_social-calendar.js';
import { postMatchesTags } from './_social-cal-list.js';
import './social-cal.css';

const VIEW_TABS = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
];
const MOVE_HINT = {
  month: 'Drag a scheduled post onto a day to move it, or press its Move button.',
  week: 'Drag a scheduled post to another day or hour, or press its Move button.',
  day: 'Drag a scheduled post to another hour, or press its Move button.',
};
const EMPTY_TEXT = {
  month: 'No posts this month.',
  week: 'No posts this week.',
  day: 'No posts on this day.',
};
const EMPTY_NEXT = {
  month: ' Pick a day and press New post to plan one.',
  week: ' Press New post on a day or an hour to plan one.',
  day: ' Press New post on an hour to plan one.',
};

/** Reads the calendar of what a view shows: the days it has, the server's groups, and the product's posts in them. */
function useCalendarPosts(view, date) {
  const { product } = useOrkosi();
  const range = useMemo(() => viewRange(view, date), [view, date]);
  const from = range.start.toISOString();
  const to = range.end.toISOString();
  const state = useLoad(() => api.get(`${SOCIAL}/calendar`, { from, to }), [from, to]);
  const days = useMemo(() => viewDays(view, date), [view, date]);
  const groups = useMemo(() => itemOf(state.data)?.days || [], [state.data]);
  const slug = product.slug;
  const mine = useCallback((p) => !p.product_slug || p.product_slug === slug, [slug]);
  const posts = useMemo(() => groups.flatMap((g) => g.posts || []).filter(mine), [groups, mine]);
  return { state, days, groups, posts, mine };
}

export function Calendar({ onOpen, onNew }) {
  const { toast } = useOrkosi();
  const today = dayKey(new Date());
  const [view, setView] = useState('month');
  const [date, setDate] = useState(today);
  const [dragging, setDragging] = useState(null); // the post being dragged
  const [moving, setMoving] = useState(null); // the post in the Move dialog
  const [moveError, setMoveError] = useState('');
  const [moveBusy, setMoveBusy] = useState(false);
  const [moved, setMoved] = useState(null); // the words of the last move
  const [allHours, setAllHours] = useState(false);
  const { state, days, groups, posts, mine } = useCalendarPosts(view, date);
  const tagging = useTags(posts);
  const { value: picked, map: tagMap } = tagging;
  const byDay = useMemo(() => postsByDay(groups, (p) => mine(p) && postMatchesTags(p.id, picked, tagMap)), [groups, mine, picked, tagMap]);
  const filtered = tagging.value.length > 0;
  const now = new Date();
  const firstLoad = state.loading && state.data === undefined;
  const settled = !state.loading && !state.error;
  const count = countPosts(byDay, days);
  const anyMovable = days.some((key) => (byDay.get(key) || []).some(canMovePost));

  const move = async (post, body) => {
    setDragging(null);
    setMoveBusy(true);
    setMoveError('');
    try {
      const r = itemOf(await api.post(`${SOCIAL}/posts/${post.id}/reschedule`, body));
      setMoving(null);
      setMoved(`Post moved to ${fmt.time(r?.scheduled_at)}.`);
      // the calendar follows the post: a new range is read by the change itself, the same range is read again here
      const next = r?.scheduled_at ? dayKey(r.scheduled_at) : date;
      if (sameRange(view, date, next)) state.reload(true);
      setDate(next);
    } catch (err) {
      if (moving) setMoveError(err.message);
      else toast(err.message);
    } finally {
      setMoveBusy(false);
    }
  };
  const openMove = (post) => {
    setMoveError('');
    setMoved(null);
    setMoving(post);
  };
  const chip = {
    dragging,
    onDragStart: setDragging,
    onDragEnd: () => setDragging(null),
    onOpen,
    onMove: openMove,
    moveBusy,
    extraFor: (post) => <TagDots tags={tagging.tagsOf(post.id)} loading={tagging.isPending(post.id)} />,
  };
  const onNewPost = onNew ? (when) => onNew(when.slice(0, 10)) : null;
  const shared = { byDay, today, now, chip, loading: state.loading, onNewPost };
  const openDay = (key) => {
    setView('day');
    setDate(key);
  };
  const hours = {
    ...shared,
    allHours,
    onAllHours: setAllHours,
    onMoveTo: (post, at) => move(post, { scheduled_at: at.toISOString() }),
    onOpenDay: openDay,
  };
  const title = (
    <>
      {rangeLabel(view, date)}
      {settled && <span className="muted"> ({count})</span>}
    </>
  );
  return (
    <Panel
      label="Calendar"
      title={title}
      actions={
        <>
          <Tabs label="Calendar view" items={VIEW_TABS} value={view} onChange={(next) => VIEWS.includes(next) && setView(next)} />
          <button type="button" className="icon-btn" aria-label={`Previous ${view}`} onClick={() => setDate(shiftDate(view, date, -1))}>
            <Icon name="chevron-left" />
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setDate(today)}>
            Today
          </button>
          <button type="button" className="icon-btn" aria-label={`Next ${view}`} onClick={() => setDate(shiftDate(view, date, 1))}>
            <Icon name="chevron-right" />
          </button>
        </>
      }
    >
      <p className="sc-sr" role="status" aria-live="polite">
        {moveBusy ? 'Moving the post.' : moved || ''}
      </p>
      {state.error && state.data === undefined && <Failed error={state.error} onRetry={state.reload} />}
      {firstLoad && <Skeleton height={view === 'month' ? 320 : 460} />}
      {!firstLoad && !(state.error && state.data === undefined) && (
        <>
          <div className="sc-line">
            {moved && !moveBusy ? (
              <p className="is-ok">{moved}</p>
            ) : settled && count === 0 ? (
              <p className="muted" data-state="empty">
                {filtered ? 'No posts with the tags you picked here.' : EMPTY_TEXT[view]}
                {!filtered && onNewPost && EMPTY_NEXT[view]}
              </p>
            ) : (
              <p className="muted">{anyMovable ? MOVE_HINT[view] : ''}</p>
            )}
            <TagFilter tagging={tagging} />
          </div>
          {view === 'month' && (
            <MonthView
              {...shared}
              date={date}
              days={days}
              onSelectDay={setDate}
              onMoveDay={(post, key) => move(post, rescheduleBody({ date: key }))}
            />
          )}
          {view !== 'month' && <HourGrid {...hours} days={days} />}
        </>
      )}
      {moving && <MoveDialog post={moving} busy={moveBusy} error={moveError} onMove={move} onClose={() => setMoving(null)} />}
    </Panel>
  );
}
