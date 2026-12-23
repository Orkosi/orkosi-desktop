/**
 * _phone-calls.jsx: the calls of the business's numbers, what was said and what each cost, and calling somebody: the
 * person's own phone rings first.
 * Routes (`/marketing/telephony`): GET /calls, /calls/:id, /calls/quote, POST /calls, GET/DELETE /calls/:id/recording.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Facts, Load, Modal, Panel, SearchBox, Table, fmt, useLoad } from '../../kit.jsx';
import { Btn, FormModal, More, Pick, Recording, Two, pressKey, useDo, usePages } from './_parts.jsx';
import { callLength, chargeNote, costLines, timelineWords } from './r2-msg-phone.js';
import './r2-msg.css';

const PHONE = '/marketing/telephony';
const OUTCOME = {
  answered: ['Answered', 'ok'],
  agent: ['The assistant answered', 'ok'],
  voicemail: ['Left a message', 'info'],
  missed: ['Missed', 'warn'],
  failed: ['Did not go through', 'bad'],
};
const long = callLength;
const money = (n) => fmt.money(Number(n || 0));
const other = (c) => c.party || (c.direction === 'outbound' ? c.to : c.from) || 'Hidden number';
const Outcome = ({ c }) => <Badge tone={OUTCOME[c.outcome]?.[1]}>{OUTCOME[c.outcome]?.[0] || fmt.words(c.status)}</Badge>;
const stepWords = (t) => timelineWords(t, money);

/** What the call cost, line by line, and what is to be said about its charge. */
function Cost({ c }) {
  const lines = costLines(c.cost, money);
  const note = chargeNote(c.cost, c);
  if (!lines.length && !note) return null;
  return (
    <Panel title="What it cost">
      {lines.length > 0 && (
        <Table
          label="Cost of the call"
          rows={lines}
          keyOf={(l) => l.key}
          cols={[
            { key: 'label', label: 'What' },
            { key: 'sum', label: 'How much' },
            { key: 'credits', label: 'Credits', align: 'right' },
          ]}
        />
      )}
      {note && <p className="muted">{note}</p>}
    </Panel>
  );
}

function OneCall({ id, onClose, onDone, onBack }) {
  const one = useLoad(() => api.get(`${PHONE}/calls/${id}`), [id], { every: 8000 });
  const { act, asking, busy } = useDo(() => {
    one.reload(true);
    onDone();
  });
  return (
    <Modal title="Call" wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {(body) => {
          const c = itemOf(body);
          const a = c.assistant;
          return (
            <div className="ok-stack">
              <div className="cm-line">
                <Two title={c.contact_name || other(c)} sub={c.contact_name ? other(c) : null} />
                <span className="r2-copy muted" data-r2="call-id">
                  Call {c.id} <Copy text={String(c.id)} label="Copy the ID" />
                </span>
              </div>
              <Facts
                items={[
                  ['What happened', <Outcome key="o" c={c} />],
                  ['Your number', c.number_phone],
                  ['Began', fmt.time(c.started_at)],
                  ['Lasted', long(c.duration_seconds)],
                  ['Cost', c.cost?.billed_by === 'carrier' ? 'Paid to your carrier' : fmt.money(Number(c.charged_credits || 0))],
                  ['Caller', a?.caller_name],
                  ['About', a?.about],
                  ['Call them back', a?.callback],
                  ['Handed to a person', a ? (a.handed_over ? 'Yes' : 'No') : null],
                ]}
              />
              {c.has_recording && (
                <div className="cm-actions">
                  <Recording path={`${PHONE}/calls/${id}/recording`} label="Listen to the message" />
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      act(() => api.del(`${PHONE}/calls/${id}/recording`), 'Deleted.', {
                        title: 'Delete this recording?',
                        body: 'The sound and its text are gone for good. The call stays in the list.',
                        yes: 'Delete',
                        danger: true,
                      })
                    }
                  >
                    Delete the recording
                  </Btn>
                </div>
              )}
              {c.transcript && (
                <Panel title="What was said">
                  <p className="cm-text">{c.transcript}</p>
                </Panel>
              )}
              {!c.transcript && c.transcript_status === 'pending' && <p className="muted">What was said is being written down.</p>}
              {c.timeline?.length > 0 && (
                <Panel title="Step by step">
                  <Facts items={c.timeline.map((t, n) => [t.at ? fmt.time(t.at) : `Step ${n + 1}`, stepWords(t)])} />
                </Panel>
              )}
              <Cost c={c} />
              {c.direction !== 'outbound' && other(c).startsWith('+') && (
                <span>
                  <Btn primary icon="phone" onClick={() => onBack(other(c), c.number_id)}>
                    Call back
                  </Btn>
                </span>
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

function Quote({ number_id, to, agent_phone }) {
  const ready = /^\+\d{8,}/.test(to.replace(/[\s().-]/g, '')) && /^\+\d{8,}/.test(agent_phone.replace(/[\s().-]/g, ''));
  const quote = useLoad(() => api.get(`${PHONE}/calls/quote`, { number_id, to, agent_phone }), [number_id, to, agent_phone], {
    skip: !ready,
  });
  const q = itemOf(quote.data);
  if (!ready || !q) return <p className="muted">Two phones ring, yours and theirs, and both are charged by the minute.</p>;
  if (q.billed_by === 'carrier') return <p className="muted">Your carrier bills this call. Nothing is charged here.</p>;
  return (
    <p className={q.affordable === false ? 'cm-note is-bad' : 'muted'}>
      {q.affordable === false
        ? 'There are not enough credits for this call.'
        : `${q.estimated ? 'About ' : ''}${fmt.money(Number(q.per_minute_credits || 0))} a minute${q.limit_minutes ? `, ${q.limit_minutes} minutes at most` : ''}.`}
    </p>
  );
}

function Call({ numbers, start, onClose, onDone }) {
  const [key] = useState(pressKey);
  return (
    <FormModal
      title="Call somebody"
      hint="Your own phone rings first. Pick it up and the other person is called, from your business number."
      yes="Call now"
      start={start}
      fields={[
        {
          key: 'number_id',
          label: 'From',
          type: 'select',
          number: true,
          options: numbers.map((n) => ({ id: n.id, label: n.phone_number })),
        },
        { key: 'to', label: 'Who to call', required: true, placeholder: '+351 912 000 000' },
        { key: 'agent_phone', label: 'Your phone', required: true, placeholder: '+351 913 000 000' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        await api.post(`${PHONE}/calls`, { ...v, idempotency_key: key });
        onDone();
      }}
    >
      {(v) => <Quote number_id={v.number_id} to={v.to || ''} agent_phone={v.agent_phone || ''} />}
    </FormModal>
  );
}

export function Calls({ numbers, onNumbers }) {
  const { product } = useOrkosi();
  const [q, setQ] = useState('');
  const [direction, setDirection] = useState('');
  const [state, setState] = useState('');
  const [number, setNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState(null);
  const [call, setCall] = useState(null);
  // (a range whose end is before its start asks nothing: the list keeps what it has and the field says so)
  const badRange = Boolean(from && to && from > to);
  const list = usePages(
    (page) =>
      api.get(`${PHONE}/calls`, {
        ...page,
        product: product.slug,
        q: q.trim() || undefined,
        direction: direction || undefined,
        state: state || undefined,
        number_id: number || undefined,
        from: from && !badRange ? from : undefined,
        to: to && !badRange ? to : undefined,
      }),
    [product.slug, q.trim(), direction, state, number, badRange ? '' : from, badRange ? '' : to],
    { every: 15000 },
  );
  const able = numbers.filter((n) => n.status === 'active' && n.capabilities?.voice !== false);
  const filtered = Boolean(q || direction || state || number || from || to);
  return (
    <Panel
      flush
      title="Calls"
      actions={
        <Btn primary icon="phone" disabled={!able.length} onClick={() => setCall({})}>
          Call somebody
        </Btn>
      }
    >
      <div className="cm-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search a name or a number" />
        <Pick
          label="Direction"
          value={direction}
          onChange={setDirection}
          options={[
            { id: '', label: 'In and out' },
            { id: 'inbound', label: 'They called' },
            { id: 'outbound', label: 'You called' },
          ]}
        />
        <Pick
          label="What happened"
          value={state}
          onChange={setState}
          options={[{ id: '', label: 'Anything' }, ...Object.entries(OUTCOME).map(([id, [label]]) => ({ id, label }))]}
        />
        {numbers.length > 1 && (
          <Pick
            label="Number"
            value={number}
            onChange={setNumber}
            options={[{ id: '', label: 'Any number' }, ...numbers.map((n) => ({ id: String(n.id), label: n.phone_number }))]}
          />
        )}
        <span className="r2-days">
          <input className="input r2-day" type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="muted">to</span>
          <input className="input r2-day" type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
        </span>
        {badRange && <span className="ok-field-error">The end is before the start.</span>}
      </div>
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty
            icon="phone"
            title={filtered ? 'No call matches' : 'No call yet'}
            action={!able.length && <Btn onClick={onNumbers}>Get a number</Btn>}
          >
            {filtered ? 'Try another search.' : 'Calls to and from your numbers show here, with the messages people leave.'}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Calls"
              rows={list.rows}
              onRow={(c) => setOpen(c.id)}
              cols={[
                {
                  key: 'who',
                  label: 'Who',
                  render: (c) => <Two title={c.contact_name || other(c)} sub={c.transcript || (c.contact_name ? other(c) : null)} />,
                },
                { key: 'way', label: '', render: (c) => (c.direction === 'outbound' ? 'You called' : 'They called') },
                { key: 'outcome', label: 'What happened', render: (c) => <Outcome c={c} /> },
                { key: 'long', label: 'Lasted', align: 'right', render: (c) => long(c.duration_seconds) },
                {
                  key: 'cost',
                  label: 'Cost',
                  align: 'right',
                  render: (c) => (Number(c.charged_credits) ? fmt.money(Number(c.charged_credits)) : ''),
                },
                { key: 'at', label: 'When', align: 'right', render: (c) => fmt.ago(c.started_at) },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && (
        <OneCall
          id={open}
          onClose={() => setOpen(null)}
          onDone={() => list.reload(true)}
          onBack={(to, number_id) => {
            setOpen(null);
            setCall({ to, number_id });
          }}
        />
      )}
      {call && <Call numbers={able} start={call} onClose={() => setCall(null)} onDone={() => list.reload(true)} />}
    </Panel>
  );
}
