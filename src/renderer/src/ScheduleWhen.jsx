/**
 * ScheduleWhen.jsx — when a schedule runs, as the person chooses it: every day, every weekday, some days of the week,
 * every so many hours, or a cron expression; and under it the next times that comes to, as the app reads it.
 */
import { useEffect, useState } from 'react';
import { call } from './desktop.js';
import './ScheduleWhen.css';

const DAYS = [
  [1, 'Mon', 'Monday'],
  [2, 'Tue', 'Tuesday'],
  [3, 'Wed', 'Wednesday'],
  [4, 'Thu', 'Thursday'],
  [5, 'Fri', 'Friday'],
  [6, 'Sat', 'Saturday'],
  [0, 'Sun', 'Sunday'],
];

export const momentOf = (iso) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The words of a time; an expression in them is drawn in the code font (the interface's own has no asterisk). */
export function WhenWords({ words }) {
  const [, before, cron] = /^(At the times of the cron expression )(.+)$/.exec(words) || [];
  if (!cron) return words;
  return (
    <>
      {before}
      <span className="mono">{cron}</span>
    </>
  );
}

/** What the form holds as the app takes it; null while something is still to be chosen or written. */
export function whenOf({ kind, at, every, days, cron }) {
  if (kind === 'hours') return every ? { kind, every: Number(every) } : null;
  if (kind === 'cron') return cron.trim() ? { kind, cron } : null;
  if (!at) return null;
  if (kind === 'days') return days.length ? { kind, days, at } : null;
  return { kind, at };
}

/** @param {{ value: any, onChange: (value: any) => void }} props */
export default function ScheduleWhen({ value, onChange }) {
  const set = (change) => onChange({ ...value, ...change });
  const turn = (day) => set({ days: value.days.includes(day) ? value.days.filter((d) => d !== day) : [...value.days, day] });
  return (
    <>
      <select className="input select select-sm" aria-label="When" value={value.kind} onChange={(e) => set({ kind: e.target.value })}>
        <option value="weekdays">Every weekday at</option>
        <option value="daily">Every day at</option>
        <option value="days">On chosen days at</option>
        <option value="hours">Every so many hours</option>
        <option value="cron">Cron expression</option>
      </select>
      {value.kind === 'days' && (
        <div className="seg sched-days" role="group" aria-label="Days of the week">
          {DAYS.map(([day, short, name]) => (
            <button
              key={day}
              type="button"
              className={value.days.includes(day) ? 'is-on' : ''}
              aria-pressed={value.days.includes(day)}
              aria-label={name}
              onClick={() => turn(day)}
            >
              {short}
            </button>
          ))}
        </div>
      )}
      {value.kind === 'hours' ? (
        <input
          className="input sched-n"
          type="number"
          min={1}
          max={168}
          aria-label="Hours between runs"
          value={value.every}
          onChange={(e) => set({ every: e.target.value })}
        />
      ) : value.kind === 'cron' ? (
        <input
          className="input sched-cron"
          aria-label="Cron expression"
          title="Minute, hour, day of the month, month, day of the week"
          placeholder="0 9 * * 1-5"
          spellCheck={false}
          maxLength={200}
          value={value.cron}
          onChange={(e) => set({ cron: e.target.value })}
        />
      ) : (
        <input
          className="input sched-at"
          type="time"
          aria-label="Time of day"
          value={value.at}
          onChange={(e) => set({ at: e.target.value })}
        />
      )}
    </>
  );
}

/** The next times of what is chosen now, or why it is no time. @param {{ value: any }} props */
export function ScheduleNext({ value }) {
  const [said, setSaid] = useState(null);
  const asked = JSON.stringify(whenOf(value));
  useEffect(() => {
    let live = true;
    const when = JSON.parse(asked);
    if (!when) {
      setSaid(null);
      return undefined;
    }
    call('sched:preview', when)
      .then((now) => live && setSaid(now))
      .catch((err) => live && setSaid({ wrong: err.message }));
    return () => {
      live = false;
    };
  }, [asked]);
  const hint = value.kind === 'cron' ? 'Minute, hour, day of the month, month, day of the week.' : 'Choose at least one day and a time.';
  return (
    <p className={`sched-next ${said?.wrong ? 'is-wrong' : ''}`} role="status">
      {said?.next ? (
        <>
          <WhenWords words={said.words} />. Next: {said.next.map(momentOf).join('; ')}.
        </>
      ) : (
        said?.wrong || hint
      )}
    </p>
  );
}
