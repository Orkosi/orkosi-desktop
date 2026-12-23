/**
 * _book-hours.jsx: the hours of a week, for the business or for one person.
 * Route: PUT /customer-apps/:app/bookings/hours `{ staff_id, days }`. A person sent no day at all follows the business.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Modal, Toggle, useAct } from '../../kit.jsx';
import { Bin, Btn } from './_parts.jsx';
import { WEEKDAYS, minuteOf, timeOf } from './_book-lib.js';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const MORNING = { start_minute: 540, end_minute: 1080 };

/** The open periods of one day, each with its two times. */
export function Spans({ name, spans, set }) {
  const change = (n, key, time) =>
    time && set(spans.map((s, i) => (i === n ? { ...s, [key]: minuteOf(time) || (key === 'end_minute' ? 1440 : 0) } : s)));
  return (
    <span className="ok-stack">
      {spans.map((s, n) => (
        <span key={n} className="cm-line">
          <input
            className="input"
            type="time"
            aria-label={`${name}, opens`}
            value={timeOf(s.start_minute)}
            onChange={(e) => change(n, 'start_minute', e.target.value)}
          />
          <input
            className="input"
            type="time"
            aria-label={`${name}, closes`}
            value={timeOf(s.end_minute)}
            onChange={(e) => change(n, 'end_minute', e.target.value)}
          />
          {n > 0 && <Bin label={`Remove this period of ${name}`} onClick={() => set(spans.filter((_s, i) => i !== n))} />}
          {n === spans.length - 1 && n < 3 && s.end_minute < 1380 && (
            <Btn
              icon="plus"
              aria-label={`Another period on ${name}`}
              title="Another period, for a break"
              onClick={() => set([...spans, { start_minute: s.end_minute + 60, end_minute: Math.min(1440, s.end_minute + 240) }])}
            />
          )}
        </span>
      ))}
    </span>
  );
}

export function HoursModal({ base, title, staffId = null, days, usual, onClose, onDone }) {
  const [own, setOwn] = useState(!staffId || Boolean(days));
  const [week, setWeek] = useState(() => {
    const known = days || usual || [];
    return ORDER.map((weekday) => ({ weekday, intervals: known.find((d) => d.weekday === weekday)?.intervals || [] }));
  });
  const { run, busy } = useAct();
  return (
    <Modal
      title={title}
      busy={busy}
      wide
      onClose={onClose}
      onSubmit={async () => {
        const out = await run(
          async () => (await api.put(`${base}/hours`, { staff_id: staffId, days: own ? week : [] })) ?? true,
          'The hours are saved.',
        );
        if (!out) return;
        onDone();
        onClose();
      }}
    >
      {staffId && <Toggle checked={own} label="Their own hours" hint="Off: the same as the business." onChange={setOwn} />}
      {own &&
        week.map((d) => {
          const set = (intervals) => setWeek(week.map((x) => (x.weekday === d.weekday ? { ...x, intervals } : x)));
          return (
            <div key={d.weekday} className="cm-hours">
              <Toggle checked={d.intervals.length > 0} label={WEEKDAYS[d.weekday]} onChange={(on) => set(on ? [MORNING] : [])} />
              <Spans name={WEEKDAYS[d.weekday]} spans={d.intervals} set={set} />
            </div>
          );
        })}
    </Modal>
  );
}
