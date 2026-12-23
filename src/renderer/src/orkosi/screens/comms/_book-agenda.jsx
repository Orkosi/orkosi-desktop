/**
 * _book-agenda.jsx: the agenda on the clock of the business: a day with one column per person, or a week for one
 * person, drawn as a grid of the hours (r2-crm-agenda.jsx; the maths in r2-crm-grid.js); who waits for a free time.
 * Routes (`/customer-apps/:app/bookings`): GET /appointments, /blocks, /staff, /services, /hours, GET/POST /waitlist,
 * DELETE /waitlist/:id. One appointment and a new one are in `_book-appointment.jsx`.
 */
import { useEffect, useMemo, useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Empty, Load, Panel, Rows, Skeleton, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, Pick, useDo } from './_parts.jsx';
import { choices, dayWords, timeOf } from './_book-lib.js';
import { Appointment, NewAppointment } from './_book-appointment.jsx';
import {
  agendaColumns,
  agendaDays,
  agendaStaff,
  columnAppointments,
  columnBlocks,
  defaultStart,
  gridRange,
  minutesLabel,
  rangeIso,
  stepDate,
  todayIn,
  weekDates,
  workingIntervals,
  zonedParts,
} from './r2-crm-grid.js';
import { TimeGrid } from './r2-crm-agenda.jsx';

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
      <Load state={list} skeleton={<Skeleton rows={2} cols={2} />}>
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

/** The clock of the business, read again every minute while the agenda is on screen. */
function useBusinessNow(zone) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  // (the tick is what makes the clock move: the same zone a minute later is a new reading)
  return useMemo(() => zonedParts(new Date(Date.now() + tick * 0), zone), [zone, tick]);
}

const weekWords = (days) =>
  `${dayWords(days[0], { day: 'numeric', month: 'long' })} to ${dayWords(days[6], { day: 'numeric', month: 'long' })}`;

export function Agenda({ base, page, zone, currency, onDone }) {
  const today = todayIn(zone);
  const interval = Number(page?.slot_interval_minutes) > 0 ? Number(page.slot_interval_minutes) : 30;
  const [view, setView] = useState('day');
  const [day, setDay] = useState(today);
  const [who, setWho] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [open, setOpen] = useState(null);
  const [fresh, setFresh] = useState(null);
  const now = useBusinessNow(zone);
  const { first, last } = agendaDays(view, day);
  const { from, to } = rangeIso(first, last, zone);
  const staff = useLoad(() => api.get(`${base}/staff`), [base]);
  const services = useLoad(() => api.get(`${base}/services`), [base]);
  const hours = useLoad(() => api.get(`${base}/hours`), [base]);
  const list = useLoad(
    () => api.get(`${base}/appointments`, { from, to, include_cancelled: cancelled || undefined, limit: 500 }),
    [base, from, to, cancelled],
    { every: 30000 },
  );
  const blocks = useLoad(() => api.get(`${base}/blocks`, { from, to }), [base, from, to]);
  const rows = listOf(list.data);
  const team = useMemo(() => agendaStaff(listOf(staff.data), rows), [staff.data, rows]);
  const chosen = team.find((s) => s.id === who) || team[0] || null;
  const single = view === 'day' && Boolean(who);
  const columns = useMemo(() => {
    const week = view === 'week';
    const h = itemOf(hours.data) || {};
    const off = listOf(blocks.data);
    return agendaColumns({ mode: view, date: day, staff: team, staffId: chosen?.id, single }).map((column) => {
      const person = team.find((s) => s.id === column.staffId);
      return {
        ...column,
        label: week ? dayWords(column.date) : person?.name || 'Agenda',
        head: week ? (
          dayWords(column.date, { weekday: 'short', day: 'numeric' })
        ) : (
          <>
            <span className="bk-dot" aria-hidden="true" />
            {person?.name}
          </>
        ),
        today: column.date === today,
        intervals: workingIntervals(h, column.staffId, column.date),
        items: columnAppointments(rows, column, zone, { withCancelled: cancelled }),
        blocks: columnBlocks(off, column, zone),
      };
    });
  }, [view, day, team, chosen?.id, single, hours.data, blocks.data, rows, zone, today, cancelled]);
  const range = useMemo(
    () =>
      gridRange(
        columns.map((c) => c.intervals),
        columns.flatMap((c) => [...c.items, ...c.blocks]),
      ),
    [columns],
  );
  const again = () => {
    list.reload(true);
    onDone();
  };
  const book = (column, minute) => {
    const h = itemOf(hours.data) || {};
    const start =
      minute ?? defaultStart({ date: column.date, timeZone: zone, interval, intervals: workingIntervals(h, column.staffId, column.date) });
    setFresh({ day: column.date, staff_id: column.staffId, time: minutesLabel(start) });
  };
  const title = view === 'week' ? weekWords(weekDates(day)) : dayWords(day);
  return (
    <>
      <Panel
        title={title}
        hint={view === 'week' && chosen ? `The week of ${chosen.name}.` : undefined}
        actions={
          <>
            <Btn
              aria-label={view === 'week' ? 'The week before' : 'The day before'}
              icon="chevron-left"
              onClick={() => setDay(stepDate(view, day, -1))}
            />
            <Btn onClick={() => setDay(today)}>Today</Btn>
            <Btn
              aria-label={view === 'week' ? 'The week after' : 'The day after'}
              icon="chevron-right"
              onClick={() => setDay(stepDate(view, day, 1))}
            />
            <Btn
              primary
              icon="plus"
              disabled={!chosen}
              onClick={() => chosen && book({ staffId: chosen.id, date: day < today ? today : day }, null)}
            >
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
              { id: 'day', label: 'A day' },
              { id: 'week', label: 'A week' },
            ]}
          />
          <Pick label="Person" value={who} onChange={setWho} options={choices(team, view === 'week' ? 'The first person' : 'Everyone')} />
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
        <Load state={staff} skeleton={<Skeleton height={320} />}>
          {() =>
            !team.length ? (
              <Empty icon="users" title="Add your team first">
                The agenda has one column for each person who takes appointments. Add them under Team.
              </Empty>
            ) : (
              <Load state={list} skeleton={<Skeleton height={320} />}>
                {() => <TimeGrid columns={columns} range={range} interval={interval} now={now} onSlot={book} onOpen={setOpen} />}
              </Load>
            )
          }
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
