/**
 * _book-appointment.jsx: one appointment (came or not, moved, a note, a reminder, the money, cancelled) and a new one.
 * Routes (`/customer-apps/:app/bookings`): GET/PATCH /appointments/:id, POST /appointments, POST /appointments/:id/cancel,
 * /remind and /refund, GET /appointments/:id/messages, /payment and /sale, GET /availability, GET /clients, POST /series,
 * POST /series/:id/cancel.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Facts, Field, Icon, Load, Modal, Out, Panel, Rows, Toggle, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, useDo } from './_parts.jsx';
import { SOURCE, STATUS, choices, clockDay, clockTime, dayWords, longWords, momentOf, priceWords } from './_book-lib.js';
import { Till } from './_book-till.jsx';
import { Who } from './_book-who.jsx';

const KIND = {
  confirmation: 'Booking confirmed',
  reminder: 'Reminder',
  rescheduled: 'Booking moved',
  cancelled: 'Booking cancelled',
  no_show: 'Missed appointment',
  birthday: 'Birthday greeting',
  remind: 'Reminder sent now',
};
const CHANNEL = { email: 'E-mail', sms: 'Text message', whatsapp: 'WhatsApp' };

/** The free times of a day, to press one; or any time, typed, when the team knows better. */
function Times({ base, service, staff, day, value, onChange, own, setOwn }) {
  const free = useLoad(
    () => api.get(`${base}/availability`, { service_id: service, staff_id: staff || undefined, from: day, days: 1 }),
    [base, service, staff, day],
    { skip: !service || !day || own },
  );
  const slots = (itemOf(free.data)?.days || []).find((d) => d.date === day)?.slots || [];
  return (
    <fieldset className="ok-field" aria-label="Time">
      <span className="ok-field-label">Time</span>
      {own ? (
        <input className="input" type="time" aria-label="Time" required value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Load state={free}>
          {() => (
            <div className="cm-actions">
              {slots.map((s) => (
                <button
                  key={s.time}
                  type="button"
                  aria-pressed={value === s.time}
                  className={`btn btn-sm ${value === s.time ? 'btn-primary' : ''}`}
                  onClick={() => onChange(s.time)}
                >
                  {s.time}
                </button>
              ))}
              {!slots.length && <span className="muted">No free time on this day.</span>}
              {value && slots.length > 0 && !slots.some((s) => s.time === value) && (
                <span className="muted">{value} is not free: pick one of these, or another time below.</span>
              )}
            </div>
          )}
        </Load>
      )}
      <Toggle checked={own} label="Another time, even if it is taken or closed" onChange={setOwn} />
    </fieldset>
  );
}

function Move({ base, zone, a, staff, onClose, onDone }) {
  const [time, setTime] = useState(clockTime(a.starts_at, zone));
  const [own, setOwn] = useState(false);
  return (
    <FormModal
      title="Move the appointment"
      yes="Move it"
      start={{ day: clockDay(a.starts_at, zone), staff_id: a.staff?.id, notify: true }}
      fields={[
        { key: 'staff_id', label: 'With', type: 'select', options: choices(staff) },
        { key: 'day', label: 'Day', type: 'date', required: true },
        { key: 'notify', label: 'Tell the client', type: 'toggle' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        if (!time) throw new Error('Pick a time.');
        await api.patch(`${base}/appointments/${a.id}`, {
          starts_at: momentOf(v.day, time, zone),
          staff_id: v.staff_id,
          notify: v.notify,
          ...(own ? { force: true } : {}),
        });
        onDone();
      }}
    >
      {(v) => (
        <Times
          base={base}
          service={a.service?.id}
          staff={v.staff_id}
          day={v.day}
          value={time}
          onChange={setTime}
          own={own}
          setOwn={setOwn}
        />
      )}
    </FormModal>
  );
}

function Cancel({ base, a, onClose, onDone }) {
  return (
    <FormModal
      title="Cancel the appointment?"
      hint="The time is free again."
      yes="Cancel the appointment"
      danger
      start={{ notify: true, all: false }}
      fields={[
        { key: 'notify', label: 'Tell the client', type: 'toggle' },
        a.series_id && { key: 'all', label: 'Cancel the ones that repeat after it too', type: 'toggle' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        await (v.all
          ? api.post(`${base}/series/${a.series_id}/cancel`, { from: a.starts_at, notify: v.notify })
          : api.post(`${base}/appointments/${a.id}/cancel`, { notify: v.notify }));
        onDone();
      }}
    />
  );
}

export function Appointment({ base, zone, currency, start, staff, onClose, onDone }) {
  const at = `${base}/appointments/${start.id}`;
  const one = useLoad(() => api.get(at), [at]);
  const paid = useLoad(() => api.get(`${at}/payment`), [at]);
  const sent = useLoad(() => api.get(`${at}/messages`), [at]);
  const [form, setForm] = useState('');
  const again = () => {
    one.reload(true);
    paid.reload(true);
    sent.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  const a = itemOf(one.data) || start;
  const money = itemOf(paid.data);
  const open = a.status !== 'cancelled';
  const mark = (status, done) => act(() => api.patch(at, { status }), done);
  const close = () => setForm('');
  return (
    <Modal
      title={a.client?.name || a.client_name || 'Walk-in'}
      hint={[a.service?.name, a.staff?.name].filter(Boolean).join(', ')}
      wide
      onClose={onClose}
    >
      {asking}
      <div className="ok-stack">
        <Facts
          items={[
            ['When', `${dayWords(clockDay(a.starts_at, zone))}, ${clockTime(a.starts_at, zone)} to ${clockTime(a.ends_at, zone)}`],
            [
              'State',
              <Badge key="s" tone={STATUS[a.status]?.[1]}>
                {STATUS[a.status]?.[0]}
              </Badge>,
            ],
            ['Price', priceWords(a.price_cents, currency)],
            ['Phone', a.client?.phone],
            ['E-mail', a.client?.email],
            ['Booked by', SOURCE[a.source]],
            ['Number', a.reference],
            ['Video call', a.meeting_url && <Out href={a.meeting_url}>Open the call</Out>],
            ['What the client wrote', a.client_note],
            ['Note of the team', a.notes],
            ['Reminded', fmt.time(a.reminded_at)],
            [
              'Paid online',
              money?.id &&
                `${fmt.money(money.amount_cents, money.currency)}${money.refunded_at ? ', given back' : money.status === 'paid' ? '' : `, ${fmt.words(money.status)}`}`,
            ],
          ]}
        />
        {open && (
          <div className="cm-actions">
            {a.status !== 'completed' && (
              <Btn primary icon="check" disabled={busy} onClick={() => mark('completed', 'Marked as came.')}>
                Came
              </Btn>
            )}
            {a.status !== 'no_show' && (
              <Btn disabled={busy} onClick={() => mark('no_show', 'Marked as did not come.')}>
                Did not come
              </Btn>
            )}
            {a.status !== 'confirmed' && (
              <Btn disabled={busy} onClick={() => mark('confirmed', 'Back to confirmed.')}>
                Back to confirmed
              </Btn>
            )}
            <Btn onClick={() => setForm('sale')}>Charge</Btn>
            <Btn onClick={() => setForm('move')}>Move</Btn>
            <Btn
              disabled={busy}
              onClick={() =>
                act(() => api.post(`${at}/remind`, {}), 'The reminder was sent.', {
                  title: 'Send a reminder now?',
                  body: 'The client gets it by e-mail, and on WhatsApp where that is set up.',
                  yes: 'Send it',
                })
              }
            >
              Remind
            </Btn>
            {money?.status === 'paid' && !money.refunded_at && (
              <Btn
                disabled={busy}
                onClick={() =>
                  act(() => api.post(`${at}/refund`, {}), 'The money goes back to the client.', {
                    title: `Give back ${fmt.money(money.amount_cents, money.currency)}?`,
                    body: 'It returns to the card it was paid with. This cannot be undone.',
                    yes: 'Give it back',
                    danger: true,
                  })
                }
              >
                Give the money back
              </Btn>
            )}
            <Btn danger onClick={() => setForm('cancel')}>
              Cancel it
            </Btn>
          </div>
        )}
        <span>
          <Btn icon="pencil" onClick={() => setForm('note')}>
            {a.notes ? 'Change the note' : 'Add a note'}
          </Btn>
        </span>
        {listOf(sent.data).length > 0 && (
          <Panel flush title="What the client was sent">
            <Rows
              items={listOf(sent.data).map((m) => ({
                id: m.id,
                title: `${KIND[m.kind] || fmt.words(m.kind)}, ${CHANNEL[m.channel] || m.channel}`,
                sub: m.detail || m.recipient,
                right: (
                  <span className="cm-actions">
                    <Badge tone={m.status === 'sent' ? 'ok' : m.status === 'failed' ? 'bad' : 'muted'}>{fmt.words(m.status)}</Badge>
                    <span className="muted">{fmt.ago(m.created_at)}</span>
                  </span>
                ),
              }))}
            />
          </Panel>
        )}
      </div>
      {form === 'move' && <Move base={base} zone={zone} a={a} staff={staff} onClose={close} onDone={again} />}
      {form === 'cancel' && <Cancel base={base} a={a} onClose={close} onDone={again} />}
      {form === 'sale' && <Till base={base} currency={currency} appointment={a} onClose={close} onDone={again} />}
      {form === 'note' && (
        <FormModal
          title="Note of the team"
          hint="The client does not see it."
          start={{ notes: a.notes }}
          fields={[{ key: 'notes', label: 'Note', type: 'area', max: 2000 }]}
          onClose={close}
          onSave={async (v) => {
            await api.patch(at, v);
            again();
          }}
        />
      )}
    </Modal>
  );
}

export function NewAppointment({ base, zone, currency, start, services, staff, onClose, onDone }) {
  const [who, setWho] = useState({ mode: 'known' });
  // (the agenda hands the time of the slot that was pressed: it is chosen already when it is free)
  const [time, setTime] = useState(start.time || '');
  const [own, setOwn] = useState(false);
  const [skipped, setSkipped] = useState(null);
  const sold = services.filter((s) => s.active !== false);
  if (skipped)
    return (
      <Modal title="Some dates were not free" onClose={onClose}>
        <p>The others are booked. These were left out:</p>
        <Rows
          items={skipped.map((s) => ({
            id: s.starts_at,
            title: `${dayWords(clockDay(s.starts_at, zone))}, ${clockTime(s.starts_at, zone)}`,
            sub: s.reason,
          }))}
        />
      </Modal>
    );
  const doing = (id) => {
    const able = sold.find((s) => s.id === id)?.staff_ids;
    return staff.filter((p) => p.bookable !== false && (!able?.length || able.includes(p.id)));
  };
  return (
    <FormModal
      title="New appointment"
      yes="Book it"
      wide
      start={{
        service_id: sold[0]?.id,
        staff_id: doing(sold[0]?.id)[0]?.id,
        day: start.day,
        notify: true,
        frequency: '',
        occurrences: 4,
        ...start,
      }}
      fields={(v) => [
        {
          key: 'service_id',
          label: 'Service',
          type: 'select',
          options: sold.map((s) => ({
            id: s.id,
            label: `${s.name}, ${longWords(s.duration_minutes)}, ${priceWords(s.price_cents, currency)}`,
          })),
        },
        { key: 'staff_id', label: 'With', type: 'select', options: choices(doing(v.service_id)) },
        { key: 'day', label: 'Day', type: 'date', required: true },
        { key: 'notes', label: 'Note of the team', max: 2000 },
        {
          key: 'frequency',
          label: 'Repeats',
          type: 'select',
          options: [
            { id: '', label: 'Never' },
            { id: 'daily', label: 'Every day' },
            { id: 'weekly', label: 'Every week' },
            { id: 'monthly', label: 'Every month' },
          ],
        },
        v.frequency && { key: 'interval_count', label: 'Every how many', type: 'number', min: 1, max: 12, empty: 1 },
        v.frequency && { key: 'occurrences', label: 'How many times', type: 'number', min: 2, max: 52, required: true },
        { key: 'notify', label: 'Tell the client', type: 'toggle' },
      ]}
      onClose={onClose}
      onSave={async ({ day, frequency, interval_count, occurrences, ...v }) => {
        if (!time) throw new Error('Pick a time.');
        if (who.mode === 'known' && !who.client) throw new Error('Pick a client, or write a new one.');
        const body = {
          ...v,
          staff_id: v.staff_id || doing(v.service_id)[0]?.id,
          starts_at: momentOf(day, time, zone),
          ...(who.mode === 'walk'
            ? { walk_in: true }
            : who.mode === 'new'
              ? { client: { name: who.name, phone: who.phone || null, email: who.email || null } }
              : { client_id: who.client.id }),
          ...(own ? { force: true } : {}),
        };
        if (!frequency) await api.post(`${base}/appointments`, body);
        else {
          const out = itemOf(await api.post(`${base}/series`, { ...body, repeat: { frequency, interval_count, occurrences } }));
          onDone();
          if (out.skipped?.length) {
            setSkipped(out.skipped);
            return false;
          }
        }
        onDone();
        return true;
      }}
    >
      {(v) => (
        <>
          <Times
            base={base}
            service={v.service_id}
            staff={v.staff_id || doing(v.service_id)[0]?.id}
            day={v.day}
            value={time}
            onChange={setTime}
            own={own}
            setOwn={setOwn}
          />
          <Who base={base} value={who} onChange={setWho} />
          {!sold.length && (
            <Field label="Services">
              <span className="muted">
                <Icon name="info" size={12} /> Add a service first.
              </span>
            </Field>
          )}
        </>
      )}
    </FormModal>
  );
}
