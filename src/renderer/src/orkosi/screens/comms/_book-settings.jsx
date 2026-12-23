/**
 * _book-settings.jsx: how the business takes bookings: its page, its rules, its hours and its places, what it asks who
 * books. The messages and the calendars are `_book-messages.jsx` and `_book-calendars.jsx`.
 * Routes (`/customer-apps/:app/bookings`): PUT /page, GET /page/slug-check, POST /page/image, GET /hours (PUT in
 * `_book-hours.jsx`), GET/PUT/DELETE /special-hours, GET /payments/state.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Columns, Copy, Facts, Field, Load, Modal, Panel, Picture, Rows, Tabs, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { Bin, Btn, FileButton, FormModal, Two, addDays, useDo } from './_parts.jsx';
import { WEEKDAYS, clockDay, dayWords, longWords, spansWords } from './_book-lib.js';
import { HoursModal, Spans } from './_book-hours.jsx';
import { bytesOf } from './_book-services.jsx';
import { Campaigns, Messages } from './_book-messages.jsx';
import { PlacesAndQuestions } from './_book-questions.jsx';
import { Calendars } from './_book-calendars.jsx';

const lengths = (list, none) => list.map((n) => ({ id: String(n), label: n ? longLead(n) : none }));
const longLead = (n) => (n >= 1440 ? `${n / 1440} ${n === 1440 ? 'day' : 'days'}` : longWords(n));

function ThePage({ base, page, publicUrl, onDone }) {
  const [form, setForm] = useState(false);
  const { act, busy } = useDo(onDone);
  const image = (kind, file) =>
    act(async () => api.post(`${base}/page/image`, { kind, data_base64: await bytesOf(file) }), 'The picture is on.');
  return (
    <Panel
      title="The booking page"
      actions={
        <Btn primary onClick={() => setForm(true)}>
          Edit
        </Btn>
      }
    >
      <div className="ok-stack">
        <Toggle
          checked={page.online}
          disabled={busy}
          label="Clients can book on the page"
          hint="Off: only the team books."
          onChange={(online) => act(() => api.put(`${base}/page`, { online }), online ? 'The page is open.' : 'The page is closed.')}
        />
        <Facts
          items={[
            ['Address', publicUrl && <Copy key="u" text={publicUrl} label={publicUrl} />],
            ['Name', page.title],
            ['About', page.description],
            ['Phone', page.phone],
            ['Where', page.address],
            ['Time zone', page.timezone],
            ['Currency', page.currency],
          ]}
        />
        <div className="cm-actions">
          {page.logo_url && <Picture src={page.logo_url} size={40} alt="Logo" />}
          <FileButton
            icon="image"
            label="Logo"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onFiles={([f]) => image('logo', f)}
          />
          {page.cover_url && <Picture src={page.cover_url} size={40} alt="Cover" />}
          <FileButton
            icon="image"
            label="Cover"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            onFiles={([f]) => image('cover', f)}
          />
        </div>
      </div>
      {form && (
        <FormModal
          title="The booking page"
          wide
          start={page}
          fields={[
            { key: 'title', label: 'Name of the business', required: true, max: 120 },
            {
              key: 'slug',
              label: 'Address of the page',
              required: true,
              max: 60,
              hint: 'The last words of the link. Links given before stop working.',
            },
            { key: 'description', label: 'About', type: 'area', rows: 3, max: 1000 },
            { key: 'phone', label: 'Phone', max: 40 },
            { key: 'address', label: 'Where', max: 300 },
            { key: 'timezone', label: 'Time zone', required: true },
            { key: 'currency', label: 'Currency', required: true, max: 3 },
            { key: 'website_url', label: 'Website', type: 'url' },
            { key: 'instagram_url', label: 'Instagram', type: 'url' },
            { key: 'facebook_url', label: 'Facebook', type: 'url' },
            { key: 'footer_note', label: 'Words at the foot', max: 500 },
            {
              key: 'appearance',
              label: 'Look',
              type: 'select',
              options: [
                { id: 'auto', label: 'As the device of the client' },
                { id: 'light', label: 'Always light' },
              ],
            },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            if (v.slug !== page.slug) {
              const free = itemOf(await api.get(`${base}/page/slug-check`, { slug: v.slug }));
              if (free?.available === false) throw new Error('This address is taken or not allowed. Choose another one.');
            }
            await api.put(`${base}/page`, v);
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

const PAY = { none: 'Nothing, they pay at the visit', deposit: 'A part of the price', full: 'The whole price' };

function Rules({ base, page, onDone }) {
  const [form, setForm] = useState(false);
  const pay = useLoad(() => api.get(`${base}/payments/state`), [base]);
  const p = itemOf(pay.data);
  const yes = (v) => (v ? 'Yes' : 'No');
  return (
    <Panel
      title="Rules"
      actions={
        <Btn primary onClick={() => setForm(true)}>
          Edit
        </Btn>
      }
    >
      <Facts
        items={[
          ['A time every', longWords(page.slot_interval_minutes)],
          ['Book at least', page.min_notice_minutes ? `${longLead(page.min_notice_minutes)} before` : 'At any moment'],
          ['Book at most', `${fmt.num(page.max_advance_days || 0)} days ahead`],
          ['Cancel until', page.cancel_deadline_minutes ? `${longLead(page.cancel_deadline_minutes)} before` : 'The start'],
          ['Clients choose the person', yes(page.allow_staff_choice)],
          ['E-mail is needed', yes(page.require_email)],
          ['Reminder', page.reminder_lead_minutes ? `${longLead(page.reminder_lead_minutes)} before` : 'None'],
          ['Pay when booking', PAY[page.payment_mode] || PAY.none],
          ['Waiting list', yes(page.waitlist_enabled)],
          [
            'Loyalty card',
            page.loyalty_enabled ? `${fmt.num(page.loyalty_visits || 0)} visits, then ${page.loyalty_reward || 'a reward'}` : 'Off',
          ],
          ['The team sees', page.staff_access === 'own' ? 'Only their own agenda' : 'The whole agenda'],
        ]}
      />
      {p && p.ready === false && p.reason_text && <p className="cm-note">{p.reason_text}</p>}
      {form && (
        <FormModal
          title="Rules"
          wide
          start={{
            ...page,
            slot_interval_minutes: String(page.slot_interval_minutes),
            reminder_lead_minutes: String(page.reminder_lead_minutes ?? 0),
            reminder_second_lead_minutes: String(page.reminder_second_lead_minutes ?? 0),
          }}
          fields={(v) => [
            {
              key: 'slot_interval_minutes',
              label: 'Offer a time every',
              type: 'select',
              number: true,
              options: lengths([5, 10, 15, 20, 30, 45, 60, 90, 120]),
            },
            { key: 'min_notice_minutes', label: 'Book at least this many minutes before', type: 'number', min: 0, empty: 0 },
            { key: 'max_advance_days', label: 'Book at most this many days ahead', type: 'number', min: 1, required: true },
            { key: 'cancel_deadline_minutes', label: 'Cancel until this many minutes before', type: 'number', min: 0, empty: 0 },
            { key: 'allow_staff_choice', label: 'Clients choose the person', type: 'toggle' },
            { key: 'allow_any_staff', label: 'Clients can say "anyone"', type: 'toggle' },
            { key: 'require_email', label: 'Clients must give an e-mail', type: 'toggle' },
            {
              key: 'reminder_lead_minutes',
              label: 'Remind them',
              type: 'select',
              number: true,
              options: lengths([0, 60, 120, 180, 360, 720, 1440, 2880, 4320], 'Never'),
            },
            v.reminder_lead_minutes !== '0' && {
              key: 'reminder_second_lead_minutes',
              label: 'And again',
              type: 'select',
              number: true,
              options: lengths([0, 10, 15, 30, 60, 120, 180, 360, 720, 1440], 'No second reminder'),
            },
            {
              key: 'payment_mode',
              label: 'Pay when booking',
              type: 'select',
              options: Object.entries(PAY).map(([id, label]) => ({ id, label })),
            },
            v.payment_mode === 'deposit' && {
              key: 'deposit_percent',
              label: 'Part of the price (%)',
              type: 'number',
              min: 1,
              max: 100,
              required: true,
            },
            { key: 'waitlist_enabled', label: 'A waiting list for full days', type: 'toggle' },
            { key: 'birthday_message_enabled', label: 'Write to clients on their birthday', type: 'toggle' },
            { key: 'loyalty_enabled', label: 'Loyalty card', type: 'toggle' },
            v.loyalty_enabled && { key: 'loyalty_visits', label: 'Visits for a reward', type: 'number', min: 2, max: 50, required: true },
            v.loyalty_enabled && { key: 'loyalty_reward', label: 'The reward', required: true, max: 120 },
            {
              key: 'staff_access',
              label: 'A person of the team sees',
              type: 'select',
              options: [
                { id: 'all', label: 'The whole agenda' },
                { id: 'own', label: 'Only their own agenda' },
              ],
            },
            v.staff_access === 'own' && { key: 'staff_edit_own', label: 'They can change their own agenda', type: 'toggle' },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.put(`${base}/page`, v);
            onDone();
          }}
        />
      )}
    </Panel>
  );
}

function SpecialDay({ base, start, onClose, onDone }) {
  const [day, setDay] = useState(start);
  const [note, setNote] = useState('');
  const [closed, setClosed] = useState(true);
  const [spans, setSpans] = useState([{ start_minute: 540, end_minute: 1080 }]);
  const { run, busy } = useAct();
  return (
    <Modal
      title="A special day"
      busy={busy}
      onClose={onClose}
      onSubmit={async () => {
        const body = { staff_id: null, day, note: note.trim() || null, ...(closed ? { closed: true } : { intervals: spans }) };
        if ((await run(async () => (await api.put(`${base}/special-hours`, body)) ?? true, 'Saved.')) === undefined) return;
        onDone();
        onClose();
      }}
    >
      <Field label="Day">
        <input className="input" type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
      </Field>
      <Field label="Why">
        <input className="input" maxLength={200} placeholder="A holiday, a fair" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Toggle checked={closed} label="Closed all day" onChange={setClosed} />
      {!closed && <Spans name="This day" spans={spans} set={setSpans} />}
    </Modal>
  );
}

function Hours({ base, zone, onDone }) {
  const today = clockDay(new Date(), zone);
  const state = useLoad(() => api.get(`${base}/hours`), [base]);
  const special = useLoad(() => api.get(`${base}/special-hours`, { from: today, to: addDays(today, 365) }), [base, today]);
  const [week, setWeek] = useState(false);
  const [day, setDay] = useState(false);
  const { act, asking } = useDo(() => special.reload(true));
  const business = itemOf(state.data)?.business || [];
  return (
    <Columns>
      <Panel
        title="Opening hours"
        actions={
          <Btn primary onClick={() => setWeek(true)}>
            Set the hours
          </Btn>
        }
      >
        <Load state={state}>
          {() => (
            <Facts items={[1, 2, 3, 4, 5, 6, 0].map((n) => [WEEKDAYS[n], spansWords(business.find((d) => d.weekday === n)?.intervals)])} />
          )}
        </Load>
      </Panel>
      <Panel
        flush
        title="Special days"
        actions={
          <Btn icon="plus" onClick={() => setDay(true)}>
            Add a day
          </Btn>
        }
      >
        {asking}
        <Load state={special}>
          {(body) => (
            <Rows
              empty="No holiday and no other hours planned."
              items={listOf(body).map((d) => ({
                id: `${d.day}:${d.staff_id || ''}`,
                title: dayWords(String(d.day).slice(0, 10)),
                sub: [d.closed ? 'Closed' : spansWords(d.intervals), d.staff_id && 'One person', d.note].filter(Boolean).join(', '),
                right: (
                  <Bin
                    label="Remove this day"
                    onClick={() =>
                      act(
                        () => api.del(`${base}/special-hours`, { day: String(d.day).slice(0, 10), staff_id: d.staff_id || undefined }),
                        'Removed.',
                        {
                          title: 'Remove this day?',
                          body: 'It goes back to the usual hours.',
                          yes: 'Remove',
                        },
                      )
                    }
                  />
                ),
              }))}
            />
          )}
        </Load>
      </Panel>
      {week && (
        <HoursModal
          base={base}
          title="Opening hours"
          days={business}
          onClose={() => setWeek(false)}
          onDone={() => {
            state.reload(true);
            onDone();
          }}
        />
      )}
      {day && <SpecialDay base={base} start={addDays(today, 1)} onClose={() => setDay(false)} onDone={() => special.reload(true)} />}
    </Columns>
  );
}

export function Settings(props) {
  const [part, setPart] = useState('page');
  return (
    <>
      <Tabs
        label="Settings"
        value={part}
        onChange={setPart}
        items={[
          { id: 'page', label: 'Page and rules' },
          { id: 'hours', label: 'Hours' },
          { id: 'ask', label: 'Places and questions' },
          { id: 'messages', label: 'Messages' },
          { id: 'campaigns', label: 'Campaigns' },
          { id: 'calendars', label: 'Calendars' },
        ]}
      />
      {part === 'page' && (
        <Columns>
          <ThePage {...props} />
          <Rules {...props} />
        </Columns>
      )}
      {part === 'hours' && <Hours {...props} />}
      {part === 'ask' && <PlacesAndQuestions {...props} />}
      {part === 'messages' && <Messages {...props} />}
      {part === 'campaigns' && <Campaigns {...props} />}
      {part === 'calendars' && <Calendars {...props} />}
    </>
  );
}
