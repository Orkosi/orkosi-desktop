/**
 * _social-times.jsx: the weekly times posts should go out at, and the time zone they are read in (GET / PUT
 * /posting-times). "At my next posting time" in the composer puts a post into the first of these that is still
 * free. A product without its own times uses the ones shared by all products (`inherited`); saving here gives it
 * its own. Times are wall-clock times of the chosen zone: 09:00 stays 09:00 when the clocks change. What is on
 * screen is saved with one press, and the screen says whether it was.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Load, Panel, Skeleton, useAct, useLoad } from '../../kit.jsx';
import { SOCIAL } from './_social-compose.jsx';
import {
  addSlot,
  copyToWeekdays,
  dayChoices,
  daysOf,
  removeSlot,
  slotsByWeekday,
  slotsChanged,
  timezoneChoices,
} from './_social-planning.js';
import './social-auto.css';

const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** The editor of what the server holds (`saved`); it starts over when the server's answer changes (its key). */
function Editor({ saved, onSaved }) {
  const { product } = useOrkosi();
  const never = !saved.updated_at && !(saved.slots || []).length;
  const [timezone, setTimezone] = useState(never ? here() : saved.timezone || 'UTC');
  const [slots, setSlots] = useState(saved.slots || []);
  const [day, setDay] = useState('weekdays');
  const [time, setTime] = useState('09:00');
  const [savedAt, setSavedAt] = useState(null);
  const { run, busy } = useAct();
  const dirty = timezone !== (saved.timezone || timezone) || slotsChanged(slots, saved.slots || []) || (never && slots.length > 0);
  const change = (next) => {
    setSlots(next);
    setSavedAt(null);
  };
  const week = slotsByWeekday(slots);
  const monday = week.find((d) => d.value === 1)?.times || [];
  const zones = timezoneChoices(timezone, here());
  const save = async () => {
    const out = await run(
      () => api.put(`${SOCIAL}/posting-times`, { product_slug: product.slug, timezone, slots }),
      'Posting times saved.',
    );
    if (!out) return;
    setSavedAt(Date.now());
    onSaved(out);
  };
  return (
    <div className="ok-stack">
      {saved.inherited && !dirty && (
        <p className="cm-note">These are the times shared by all your products. Saving a change here gives this product its own.</p>
      )}
      <Field label="Time zone" hint="Times follow the clock of this zone, also when it changes between summer and winter time.">
        <select
          className="select"
          value={timezone}
          onChange={(e) => {
            setTimezone(e.target.value);
            setSavedAt(null);
          }}
        >
          {zones.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replace(/_/g, ' ')}
              {tz === here() ? ' (this computer)' : ''}
            </option>
          ))}
        </select>
      </Field>
      <form
        className="sa-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (time) change(daysOf(day).reduce((acc, weekday) => addSlot(acc, weekday, time), slots));
        }}
      >
        <Field label="Day">
          <select className="select" aria-label="Day" value={day} onChange={(e) => setDay(e.target.value)}>
            {dayChoices().map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Time">
          <input className="input cm-time" type="time" value={time} required onChange={(e) => setTime(e.target.value)} />
        </Field>
        <button type="submit" className="btn" disabled={!time}>
          <Icon name="plus" /> Add time
        </button>
      </form>
      <ul className="sa-week" aria-label="Posting times by weekday">
        {week.map((d) => (
          <li key={d.value}>
            <span className="cm-weekday">{d.label}</span>
            {d.times.length === 0 ? (
              <span className="muted">Nothing goes out</span>
            ) : (
              d.times.map((t) => (
                <button
                  key={t}
                  type="button"
                  className="chip"
                  aria-label={`Remove ${t} on ${d.label}`}
                  disabled={busy}
                  onClick={() => change(removeSlot(slots, d.value, t))}
                >
                  {t} <Icon name="x" size={11} />
                </button>
              ))
            )}
          </li>
        ))}
      </ul>
      <div className="cm-filters">
        <button type="button" className="btn btn-sm btn-primary" disabled={!dirty || busy} onClick={save}>
          <Icon name={busy ? 'loader-circle' : 'save'} className={busy ? 'spin' : ''} /> Save posting times
        </button>
        {monday.length > 0 && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => change(copyToWeekdays(slots, 1))}>
            Use Monday's times Monday to Friday
          </button>
        )}
        <span className="sa-status" role="status">
          {savedAt ? 'Saved.' : dirty ? 'Not saved yet.' : ''}
        </span>
      </div>
    </div>
  );
}

export function PostingTimes() {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get(`${SOCIAL}/posting-times`, { product: product.slug }), [product.slug]);
  return (
    <Panel
      title="Posting times"
      hint="The days and hours your posts should go out. Choosing the next posting time in the composer puts a post into the first of these that is still free."
    >
      <Load state={state} skeleton={<Skeleton height={200} />}>
        {(body) => {
          const saved = itemOf(body);
          return (
            <Editor
              key={JSON.stringify([saved.timezone, saved.slots, saved.updated_at])}
              saved={saved}
              onSaved={(out) => state.setData(out)}
            />
          );
        }}
      </Load>
    </Panel>
  );
}
