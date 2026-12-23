/**
 * _social-calendar-grid.jsx — the two drawings of the Social calendar:
 *
 *   <MonthView>  the month as a grid of days (Monday first): a dot per post, press a day to list its posts under the
 *                grid. A scheduled post dragged onto a day moves there and keeps its time of day (`canDropOn`).
 *                "New post" on the chosen day opens the composer on that day.
 *   <HourGrid>   days across, the hours down the side: the week (seven columns, compact chips) and the day (one
 *                column, full rows). Only 07:00 to 21:00 and the hours that hold a post get a row; a run of empty
 *                hours outside that folds into one line that opens all 24 (`hourRows`). A scheduled post dropped on an
 *                hour goes to that hour of that day and keeps its minutes (`canDropAt` / `slotMoment`). Hours gone
 *                are muted and take nothing. Every hour still to come has a "New post" button; they are one tab stop
 *                and the arrow keys walk them (`moveCursor`).
 *
 * `shared` is what both get from the Calendar: `{ byDay, today, now, chip, loading, onNewPost }`.
 */
import { useRef, useState } from 'react';
import { Empty, Icon } from '../../kit.jsx';
import { statusTone } from '../../status-tones.js';
import {
  busyHours,
  canDropAt,
  canDropOn,
  dayLabel,
  dayNumber,
  hourIsPast,
  hourLabel,
  hourRows,
  moveCursor,
  newPostWhen,
  postsByHour,
  slotMoment,
  weekdayLabel,
} from './_social-calendar.js';
import { PostChip, PostRows } from './_social-calendar-chip.jsx';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const plural = (n) => `${n} post${n === 1 ? '' : 's'}`;

/** What a cell or a slot does while a post is dragged over it. */
function dropProps(droppable, isOver, setOver, onDrop) {
  return {
    onDragOver: (e) => {
      if (!droppable) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!isOver) setOver(true);
    },
    onDragLeave: () => isOver && setOver(false),
    onDrop: (e) => {
      if (!droppable) return;
      e.preventDefault();
      setOver(false);
      onDrop();
    },
  };
}

export function MonthView({ date, today, days, byDay, loading, chip, now, onSelectDay, onMoveDay, onNewPost }) {
  const [overDay, setOverDay] = useState(null);
  const dragging = chip.dragging;
  const dayPosts = byDay.get(date) || [];
  const newWhen = onNewPost ? newPostWhen(date, null, now) : null;
  const newPost = newWhen && (
    <button type="button" className="btn btn-sm" onClick={() => onNewPost(newWhen)}>
      <Icon name="plus" /> New post
    </button>
  );
  return (
    <div data-view="month">
      <div className={`sc-month ${loading ? 'is-reading' : ''}`} role="grid" aria-label="Days of the month">
        {WEEKDAYS.map((d) => (
          <div key={d} className="sc-weekday" role="columnheader">
            {d}
          </div>
        ))}
        {days.map((key) => {
          const list = byDay.get(key) || [];
          const inMonth = key.slice(0, 7) === date.slice(0, 7);
          const droppable = Boolean(dragging) && canDropOn(dragging, key, now);
          const isOver = overDay === key;
          return (
            <button
              key={key}
              type="button"
              role="gridcell"
              data-day={key}
              aria-pressed={key === date}
              aria-label={`${dayLabel(key)}, ${plural(list.length)}`}
              onClick={() => onSelectDay(key)}
              className={`sc-cell ${inMonth ? '' : 'is-out'} ${key === today ? 'is-today' : ''} ${key === date ? 'is-chosen' : ''} ${
                isOver ? 'is-over' : droppable ? 'can-drop' : dragging ? 'no-drop' : ''
              }`}
              {...dropProps(
                droppable,
                isOver,
                (on) => setOverDay(on ? key : null),
                () => onMoveDay(dragging, key),
              )}
            >
              <span className="sc-cell-day">{dayNumber(key)}</span>
              {list.length > 0 && (
                <span className="sc-dots">
                  {list.slice(0, 6).map((p) => (
                    <span
                      key={p.id}
                      className={`sc-dot is-${statusTone(p.status)}`}
                      title={`${p.status}: ${(p.content || '').slice(0, 60)}`}
                    />
                  ))}
                  {list.length > 6 && <span className="muted">+{list.length - 6}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="sc-day-head">
        <span>{dayLabel(date)}</span>
        {dayPosts.length > 0 && newPost}
      </div>
      {dayPosts.length === 0 ? (
        <Empty icon="calendar-days" title="Nothing on this day" action={newPost || undefined}>
          {newPost
            ? 'Write a post for this day and it shows here.'
            : onNewPost
              ? 'This day has passed. Pick today or a later day to plan a post.'
              : 'Schedule a post from the Compose tab.'}
        </Empty>
      ) : (
        <PostRows posts={dayPosts} chip={chip} />
      )}
    </div>
  );
}

const slotId = (day, hour) => `${day}|${hour}`;

export function HourGrid({ days, byDay, today, now, chip, loading = false, allHours, onAllHours, onMoveTo, onNewPost, onOpenDay }) {
  const single = days.length === 1;
  const grid = useRef(null);
  const [over, setOver] = useState(null);
  const [cursor, setCursor] = useState(null); // the slot whose "New post" button is the tab stop
  const dragging = chip.dragging;
  const rows = hourRows(busyHours(byDay, days), { allHours });
  const hours = rows.filter((r) => r.type === 'hour').map((r) => r.hour);
  const byDayHour = new Map(days.map((day) => [day, postsByHour(byDay.get(day))]));
  const whenOf = (day, hour) => (onNewPost ? newPostWhen(day, hour, now) : null);
  // the tab stop: the slot the arrows left it on while it still has a button, else the first hour still to come
  const open = [];
  for (const hour of hours) for (const day of days) if (whenOf(day, hour)) open.push({ day, hour });
  const tabStop = open.find((s) => cursor && s.day === cursor.day && s.hour === cursor.hour) || open[0] || null;
  const onKeys = (e, slot) => {
    let next = moveCursor(slot, e.key, days, hours);
    if (!next) return;
    e.preventDefault();
    // walk on past the hours that are gone (they have no button), stop at the edge
    for (let guard = 0; guard < 40 && !whenOf(next.day, next.hour); guard += 1) {
      const further = moveCursor(next, e.key, days, hours);
      if (!further || (further.day === next.day && further.hour === next.hour)) return;
      next = further;
    }
    setCursor(next);
    grid.current?.querySelector(`[data-new-post="${slotId(next.day, next.hour)}"]`)?.focus();
  };
  return (
    <div data-view={single ? 'day' : 'week'}>
      <div
        ref={grid}
        role="group"
        aria-label={single ? 'Hours of the day' : 'Hours of the week'}
        className={`sc-hours ${single ? 'is-day' : ''} ${loading ? 'is-reading' : ''}`}
        style={{ '--sc-days': days.length }}
      >
        {!single && (
          <>
            <div className="sc-hour" />
            {days.map((day) => (
              <button
                key={day}
                type="button"
                className={`sc-col-head ${day === today ? 'is-today' : ''}`}
                data-open-day={day}
                aria-label={`Open ${dayLabel(day)}, ${plural(byDay.get(day)?.length || 0)}`}
                onClick={() => onOpenDay(day)}
              >
                <span>{weekdayLabel(day)}</span>
                <span className="sc-cell-day">{dayNumber(day)}</span>
              </button>
            ))}
          </>
        )}
        {rows.map((row) =>
          row.type === 'fold' ? (
            <button
              key={`fold-${row.from}`}
              type="button"
              className="sc-fold"
              data-fold={`${row.from}-${row.to}`}
              onClick={() => onAllHours(true)}
              onDragEnter={() => dragging && onAllHours(true)}
            >
              <Icon name="chevrons-up-down" size={13} />
              No posts from {hourLabel(row.from)} to {hourLabel(row.to % 24)}. Show these hours
            </button>
          ) : (
            <HourRow key={row.hour} hour={row.hour}>
              {days.map((day) => {
                const id = slotId(day, row.hour);
                const posts = byDayHour.get(day).get(row.hour) || [];
                const droppable = Boolean(dragging) && canDropAt(dragging, day, row.hour, now);
                const when = whenOf(day, row.hour);
                const past = hourIsPast(day, row.hour, now);
                const isOver = over === id;
                return (
                  <div
                    key={id}
                    data-slot={id}
                    data-past={past || undefined}
                    className={`sc-slot ${past ? 'is-past' : ''} ${isOver ? 'is-over' : droppable ? 'can-drop' : dragging ? 'no-drop' : ''}`}
                    {...dropProps(
                      droppable,
                      isOver,
                      (on) => setOver(on ? id : null),
                      () => onMoveTo(dragging, slotMoment(dragging, day, row.hour)),
                    )}
                  >
                    {single
                      ? posts.length > 0 && <PostRows posts={posts} chip={chip} bare />
                      : posts.map((post) => <PostChip key={post.id} post={post} variant="compact" chip={chip} />)}
                    {when && (
                      <button
                        type="button"
                        className="sc-new"
                        data-new-post={id}
                        tabIndex={tabStop && tabStop.day === day && tabStop.hour === row.hour ? 0 : -1}
                        aria-label={`New post on ${dayLabel(day)} at ${when.slice(11)}`}
                        onClick={() => onNewPost(when)}
                        onFocus={() => setCursor({ day, hour: row.hour })}
                        onKeyDown={(e) => onKeys(e, { day, hour: row.hour })}
                      >
                        <Icon name="plus" size={12} />
                        {single && <span>New post</span>}
                      </button>
                    )}
                  </div>
                );
              })}
            </HourRow>
          ),
        )}
      </div>
      <div className="sc-hours-foot">
        <p className="muted">
          {allHours ? 'Showing all 24 hours.' : 'Showing 07:00 to 21:00 and any other hour with a post.'}
          {open.length > 0 && ' On a keyboard, the arrow keys move between the New post buttons.'}
        </p>
        <button type="button" className="btn btn-sm" onClick={() => onAllHours(!allHours)}>
          <Icon name="chevrons-up-down" /> {allHours ? 'Show fewer hours' : 'Show all hours'}
        </button>
      </div>
    </div>
  );
}

function HourRow({ hour, children }) {
  return (
    <>
      <div className="sc-hour" data-hour={hour}>
        {hourLabel(hour)}
      </div>
      {children}
    </>
  );
}
