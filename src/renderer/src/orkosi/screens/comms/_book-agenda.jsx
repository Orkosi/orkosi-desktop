/**
 * _book-agenda.jsx: the agenda, a week or a day at a time, on the clock of the business; who waits for a free time.
 * Routes (`/customer-apps/:app/bookings`): GET /appointments, /blocks, /staff, /services, GET/POST /waitlist,
 * DELETE /waitlist/:id. One appointment and a new one are in `_book-appointment.jsx`.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Icon, Load, Panel, Rows, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, Pick, addDays, useDo } from './_parts.jsx';
import { STATUS, choices, clockDay, clockTime, dayWords, momentOf, mondayOf, timeOf } from './_book-lib.js';
import { Appointment, NewAppointment } from './_book-appointment.jsx';

const TONE = { completed: 'is-ok', no_show: 'is-warn', cancelled: 'is-bad' };

function Waitlist({ base, services, staff }) {
  const list = useLoad(() => api.get(`${base}/waitlist`), [base], { every: 60000 });
  const [form, setForm] = useState(false);
  const { act, asking } = useDo(() => list.reload(true));
  return (
    <Panel
      flush
      title="Waiting for a free time"
      hint="People told by a message when a time opens on their day."
      actions={
        <Btn icon="plus" disabled={!services.length} onClick={() => setForm(true)}>
          Add a person
        </Btn>
      }
    >
      {asking}
      <Load state={list}>
        {(body) => (
          <Rows
            empty="Nobody waits."
            items={listOf(body).map((w) => ({
              id: w.id,
              title: w.name,
              sub: [
                w.service?.name,
                w.staff?.name,
                dayWords(String(w.day).slice(0, 10)),
                w.from_minute !== null && w.from_minute !== undefined && `from ${timeOf(w.from_minute)}`,
                w.phone || w.email,
                w.status === 'offered' && 'was offered a time',
              ]
                .filter(Boolean)
                .join(', '),
              right: (
                <Bin
                  label={`Take ${w.name} off the list`}
                  onClick={() =>
                    act(() => api.del(`${base}/waitlist/${w.id}`), 'Taken off the list.', {
                      title: `Take ${w.name} off the list?`,
                      body: 'They are not told when a time opens.',
                      yes: 'Take off',
                      danger: true,
                    })
                  }
                />
              ),
            }))}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title="Add a person to the list"
          yes="Add"
          fields={[
            { key: 'service_id', label: 'Service', type: 'select', options: choices(services) },
            { key: 'staff_id', label: 'With', type: 'select', options: choices(staff, 'Anyone') },
            { key: 'day', label: 'Day', type: 'date', required: true },
            { key: 'from', label: 'Not before', type: 'time' },
            { key: 'to', label: 'Not after', type: 'time' },
            { key: 'name', label: 'Name', required: true, max: 120 },
            { key: 'phone', label: 'Phone', max: 40 },
            { key: 'email', label: 'E-mail', type: 'email' },
            { key: 'note', label: 'Note', max: 500 },
          ]}
          onClose={() => setForm(false)}
          onSave={async ({ name, phone, email, from, to, ...v }) => {
            const at = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
            await api.post(`${base}/waitlist`, { ...v, from_minute: at(from), to_minute: at(to), client: { name, phone, email } });
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Agenda({ base, zone, currency, onDone }) {
  const today = clockDay(new Date(), zone);
  const [view, setView] = useState('week');
  const [day, setDay] = useState(today);
  const [who, setWho] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [open, setOpen] = useState(null);
  const [fresh, setFresh] = useState(null);
  const first = view === 'week' ? mondayOf(day) : day;
  const count = view === 'week' ? 7 : 1;
  const from = momentOf(first, '00:00', zone);
  const to = momentOf(addDays(first, count), '00:00', zone);
  const staff = useLoad(() => api.get(`${base}/staff`), [base]);
  const services = useLoad(() => api.get(`${base}/services`), [base]);
  const list = useLoad(
    () => api.get(`${base}/appointments`, { from, to, staff_id: who || undefined, include_cancelled: cancelled || undefined, limit: 500 }),
    [base, from, to, who, cancelled],
    { every: 30000 },
  );
  const blocks = useLoad(() => api.get(`${base}/blocks`, { from, to }), [base, from, to]);
  const team = listOf(staff.data);
  const again = () => {
    list.reload(true);
    onDone();
  };
  const days = Array.from({ length: count }, (_, n) => addDays(first, n));
  const on = (rows, d) =>
    rows.filter((r) => clockDay(r.starts_at, zone) === d).sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
  return (
    <>
      <Panel
        flush
        title={
          view === 'week'
            ? `${dayWords(first, { day: 'numeric', month: 'long' })} to ${dayWords(addDays(first, 6), { day: 'numeric', month: 'long' })}`
            : dayWords(day)
        }
        actions={
          <>
            <Btn
              aria-label={view === 'week' ? 'The week before' : 'The day before'}
              icon="chevron-left"
              onClick={() => setDay(addDays(day, -count))}
            />
            <Btn onClick={() => setDay(today)}>Today</Btn>
            <Btn
              aria-label={view === 'week' ? 'The week after' : 'The day after'}
              icon="chevron-right"
              onClick={() => setDay(addDays(day, count))}
            />
            <Btn primary icon="plus" onClick={() => setFresh({ day: day < today ? today : day })}>
              New appointment
            </Btn>
          </>
        }
      >
        <div className="cm-filters">
          <Pick
            label="Show"
            value={view}
            onChange={setView}
            options={[
              { id: 'week', label: 'A week' },
              { id: 'day', label: 'A day' },
            ]}
          />
          <Pick label="Person" value={who} onChange={setWho} options={choices(team, 'Everyone')} />
          <Pick
            label="Cancelled ones"
            value={cancelled ? 'yes' : ''}
            onChange={(v) => setCancelled(v === 'yes')}
            options={[
              { id: '', label: 'Without the cancelled' },
              { id: 'yes', label: 'With the cancelled' },
            ]}
          />
        </div>
        <Load state={list}>
          {(body) => {
            const rows = listOf(body);
            const off = listOf(blocks.data).filter((b) => !who || !b.staff_id || b.staff_id === who);
            if (view === 'day')
              return (
                <Rows
                  empty="Nothing on this day."
                  onOpen={(row) => row.a && setOpen(row.a)}
                  items={[
                    ...on(off, day).map((b) => ({
                      id: b.id,
                      title: `${clockTime(b.starts_at, zone)} to ${clockTime(b.ends_at, zone)}, not available`,
                      sub: [team.find((s) => s.id === b.staff_id)?.name || 'Everyone', b.note].filter(Boolean).join(', '),
                    })),
                    ...on(rows, day).map((a) => ({
                      id: a.id,
                      a,
                      title: `${clockTime(a.starts_at, zone)} ${a.client?.name || a.client_name || 'Walk-in'}`,
                      sub: [a.service?.name, a.staff?.name].filter(Boolean).join(', '),
                      right: <span className="muted">{STATUS[a.status]?.[0]}</span>,
                    })),
                  ]}
                />
              );
            return (
              <div className="cm-days is-week">
                {days.map((d) => (
                  <div key={d} className={`cm-day ${d === today ? 'is-today' : ''}`}>
                    <button
                      type="button"
                      className="cm-day-name cm-link"
                      onClick={() => {
                        setDay(d);
                        setView('day');
                      }}
                    >
                      {dayWords(d, { weekday: 'short', day: 'numeric' })}
                    </button>
                    {on(off, d).map((b) => (
                      <span key={b.id} className="muted">
                        <Icon name="ban" size={11} /> {clockTime(b.starts_at, zone)}{' '}
                        {b.note || team.find((s) => s.id === b.staff_id)?.name || 'Closed'}
                      </span>
                    ))}
                    {on(rows, d).map((a) => (
                      <button key={a.id} type="button" className={`cm-event ${TONE[a.status] || ''}`} onClick={() => setOpen(a)}>
                        <strong>{clockTime(a.starts_at, zone)}</strong> {a.client?.name || a.client_name || 'Walk-in'}
                        <br />
                        {a.service?.name}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            );
          }}
        </Load>
      </Panel>
      <Waitlist base={base} services={listOf(services.data)} staff={team} />
      {open && (
        <Appointment base={base} zone={zone} currency={currency} start={open} staff={team} onClose={() => setOpen(null)} onDone={again} />
      )}
      {fresh && (
        <NewAppointment
          base={base}
          zone={zone}
          currency={currency}
          start={fresh}
          services={listOf(services.data)}
          staff={team}
          onClose={() => setFresh(null)}
          onDone={again}
        />
      )}
    </>
  );
}
