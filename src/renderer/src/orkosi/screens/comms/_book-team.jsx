/**
 * _book-team.jsx: the people clients book with, the hours each one works, and the time they are away.
 * Routes (`/customer-apps/:app/bookings`): GET/POST/PATCH/DELETE /staff, GET /services and /members, GET/PUT /hours,
 * GET/POST/DELETE /blocks.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Load, Panel, Rows, Table, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, Two, addDays, useDo } from './_parts.jsx';
import { COLORS, WEEKDAYS, choices, clockDay, clockTime, dayWords, momentOf, spansWords } from './_book-lib.js';
import { HoursModal } from './_book-hours.jsx';
import { staffWeek } from './r2-crm-grid.js';
import './r2-crm.css';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The week of a person as seven cells, Monday first: filled on a day they work, with its hours as the title. */
function WeekStrip({ week, own }) {
  const days = [1, 2, 3, 4, 5, 6, 0].map((weekday) => week.find((d) => d.weekday === weekday)?.intervals || []);
  const worked = days.filter((d) => d.length).length;
  return (
    <span className="bk-week" title={own ? 'Their own hours' : 'The hours of the business'}>
      <span
        className="bk-week-days"
        role="img"
        aria-label={`${worked} days a week, ${own ? 'their own hours' : 'the hours of the business'}`}
      >
        {days.map((spans, n) => (
          <span
            key={n}
            className={`bk-week-day ${spans.length ? 'is-on' : ''}`}
            title={`${WEEKDAYS[[1, 2, 3, 4, 5, 6, 0][n]]}: ${spansWords(spans)}`}
          >
            {DAY_LETTERS[n]}
          </span>
        ))}
      </span>
      <span className="muted">{own ? 'Their own' : 'As the business'}</span>
    </span>
  );
}

function Away({ base, zone, staff }) {
  const today = clockDay(new Date(), zone);
  const from = momentOf(today, '00:00', zone);
  const list = useLoad(() => api.get(`${base}/blocks`, { from, to: momentOf(addDays(today, 365), '00:00', zone) }), [base, from]);
  const [form, setForm] = useState(false);
  const { act, asking } = useDo(() => list.reload(true));
  const when = (b) =>
    `${dayWords(clockDay(b.starts_at, zone), { day: 'numeric', month: 'short' })} ${clockTime(b.starts_at, zone)} to ${dayWords(clockDay(b.ends_at, zone), { day: 'numeric', month: 'short' })} ${clockTime(b.ends_at, zone)}`;
  return (
    <Panel
      flush
      title="Time off"
      hint="Nobody can book in it."
      actions={
        <Btn icon="plus" onClick={() => setForm(true)}>
          Add time off
        </Btn>
      }
    >
      {asking}
      <Load state={list}>
        {(body) => (
          <Rows
            empty="Nothing planned."
            items={listOf(body).map((b) => ({
              id: b.id,
              title: staff.find((s) => s.id === b.staff_id)?.name || 'The whole business',
              sub: [when(b), b.note].filter(Boolean).join(', '),
              right: (
                <Bin
                  label="Remove this time off"
                  onClick={() =>
                    act(() => api.del(`${base}/blocks/${b.id}`), 'Removed.', {
                      title: 'Remove this time off?',
                      body: 'People can book in it again.',
                      yes: 'Remove',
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
          title="Add time off"
          start={{ day: today, last: today, from: '09:00', to: '18:00' }}
          fields={[
            { key: 'staff_id', label: 'Who', type: 'select', options: choices(staff, 'The whole business') },
            { key: 'day', label: 'From', type: 'date', required: true },
            { key: 'from', label: 'At', type: 'time', required: true },
            { key: 'last', label: 'Until', type: 'date', required: true },
            { key: 'to', label: 'At', type: 'time', required: true },
            { key: 'note', label: 'Note (only the team sees it)', max: 300 },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.post(`${base}/blocks`, {
              staff_id: v.staff_id,
              starts_at: momentOf(v.day, v.from, zone),
              ends_at: momentOf(v.last, v.to, zone),
              note: v.note,
            });
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Team({ base, zone, onDone }) {
  const list = useLoad(() => api.get(`${base}/staff`), [base]);
  const services = useLoad(() => api.get(`${base}/services`), [base]);
  const hours = useLoad(() => api.get(`${base}/hours`), [base]);
  const members = useLoad(() => api.get(`${base}/members`), [base]);
  const [form, setForm] = useState(null);
  const [week, setWeek] = useState(null);
  const again = () => {
    list.reload(true);
    hours.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  const h = itemOf(hours.data) || {};
  const people = listOf(list.data);
  return (
    <>
      <Panel
        flush
        title="Team"
        actions={
          <Btn primary icon="plus" onClick={() => setForm({})}>
            Add a person
          </Btn>
        }
      >
        {asking}
        <Load
          state={list}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="users" title="Nobody yet">
              Add the people clients book with, yourself included.
            </Empty>
          }
        >
          {() => (
            <Table
              label="Team"
              rows={people}
              cols={[
                { key: 'name', label: 'Person', render: (p) => <Two title={p.name} sub={[p.email, p.phone].filter(Boolean).join(', ')} /> },
                {
                  key: 'does',
                  label: 'Does',
                  render: (p) =>
                    listOf(services.data)
                      .filter((s) => p.service_ids?.includes(s.id))
                      .map((s) => s.name)
                      .join(', ') || 'Nothing yet',
                },
                {
                  key: 'hours',
                  label: 'Hours',
                  render: (p) => <WeekStrip week={staffWeek(h, p.id)} own={Boolean(h.staff?.[p.id]?.some((d) => d.intervals?.length))} />,
                },
                {
                  key: 'signin',
                  label: 'Signs in',
                  render: (p) => (p.user_id === null || p.user_id === undefined ? 'No' : p.user_name ? `As ${p.user_name}` : 'Yes'),
                },
                {
                  key: 'state',
                  label: 'State',
                  render: (p) =>
                    p.active === false ? (
                      <Badge>Left</Badge>
                    ) : (
                      <Badge tone={p.bookable === false ? 'muted' : 'ok'}>{p.bookable === false ? 'Not booked' : 'Can be booked'}</Badge>
                    ),
                },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (p) => (
                    <span className="cm-actions">
                      <Btn onClick={() => setWeek(p)}>Hours</Btn>
                      <Btn onClick={() => setForm(p)}>Edit</Btn>
                      <Bin
                        label={`Remove ${p.name}`}
                        disabled={busy}
                        onClick={() =>
                          act(() => api.del(`${base}/staff/${p.id}`), 'Removed.', {
                            title: `Remove ${p.name}?`,
                            body: 'Nobody can book with them any more. Somebody with appointments can only be marked as left.',
                            yes: 'Remove',
                            danger: true,
                          })
                        }
                      />
                    </span>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Away base={base} zone={zone} staff={people} />
      {week && (
        <HoursModal
          base={base}
          title={`Hours of ${week.name}`}
          staffId={week.id}
          days={h.staff?.[week.id] || null}
          usual={h.business || []}
          onClose={() => setWeek(null)}
          onDone={again}
        />
      )}
      {form && (
        <FormModal
          title={form.id ? `Change ${form.name}` : 'Add a person'}
          start={{ bookable: true, active: true, color: 'blue', ...form }}
          fields={[
            { key: 'name', label: 'Name', required: true, max: 120 },
            { key: 'email', label: 'E-mail', type: 'email' },
            { key: 'phone', label: 'Phone', max: 40 },
            { key: 'color', label: 'Colour in the agenda', type: 'select', options: COLORS },
            {
              key: 'service_ids',
              label: 'What they do',
              type: 'checks',
              options: listOf(services.data).map((s) => ({ id: s.id, label: s.name })),
              none: 'Add a service first.',
            },
            listOf(members.data).length > 0 && {
              key: 'user_id',
              label: 'Signs in to Orkosi as',
              type: 'select',
              number: true,
              hint: 'They then see their own agenda.',
              options: [{ id: '', label: 'Nobody' }, ...listOf(members.data).map((m) => ({ id: m.id, label: m.name || m.email }))],
            },
            { key: 'bookable', label: 'Clients can book with them', type: 'toggle' },
            form.id && { key: 'active', label: 'Works here', type: 'toggle' },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/staff/${form.id}`, v) : api.post(`${base}/staff`, v));
            again();
          }}
        />
      )}
    </>
  );
}
