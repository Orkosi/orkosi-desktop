/**
 * _prospects-sequences.jsx: a first e-mail and its follow-ups: from which mailbox, when, with or without asking.
 * Routes (under /marketing/outbound): GET/POST /sequences, PATCH /sequences/:id, GET /mailboxes.
 */
import { useState } from 'react';
import { api, listOf, seg } from '../../api.js';
import { Badge, Empty, Icon, Load, Modal, Panel, Stats, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pick, Text, Tick, count } from './_parts.jsx';
import { SEQUENCE_STATUSES, WEEKDAYS, stepTitle, windowLabel } from './_prospect-words.js';
import {
  MAX_STEPS,
  emptySequenceForm,
  formFromSequence,
  localUtcOffset,
  sequenceBody,
  sequenceProblems,
  utcLabel,
} from './_prospect-forms.js';

const OUT = '/marketing/outbound';
const COUNTS = [
  ['enrolled', 'Prospects'],
  ['writing', 'Being written'],
  ['awaiting_approval', 'Waiting for you'],
  ['scheduled', 'Scheduled'],
  ['sent', 'Sent'],
  ['replied', 'Answered'],
];

export default function Sequences({ slug, changed, show }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [editing, setEditing] = useState(null);
  const state = useLoad(() => api.get(`${OUT}/sequences`, { product_slug: slug }), [slug]);
  const boxes = useLoad(() => api.get(`${OUT}/mailboxes`, { product_slug: slug }), [slug]);
  const again = () => {
    state.reload(true);
    changed();
  };
  const set = async (s, status) => {
    if (status === 'active') {
      const n = Number(s.counts?.enrolled || 0);
      const yes = await confirm({
        title: `Start sending ${s.name}?`,
        body: `${count(n, 'prospect is', 'prospects are')} in it. ${
          s.approval === 'auto' ? 'Their e-mails go out without asking you again' : 'Each e-mail goes out only after you approve it'
        }, ${windowLabel(s.send_window)}, up to ${s.daily_limit} a day.`,
        yes: 'Start sending',
      });
      if (!yes) return;
    }
    if (status === 'archived') {
      const yes = await confirm({
        title: `Archive ${s.name}?`,
        body: 'Its e-mails that have not gone out are skipped and nothing more is sent. E-mails already sent and their answers stay.',
        yes: 'Archive sequence',
        danger: true,
      });
      if (!yes) return;
    }
    if (await run(() => api.patch(`${OUT}/sequences/${seg(s.id)}`, { status }), 'Saved.')) again();
  };
  const create = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
      <Icon name="plus" /> New sequence
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {editing && (
        <SequenceWindow
          sequence={editing.id ? editing : null}
          mailboxes={listOf(boxes.data)}
          slug={slug}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            again();
          }}
        />
      )}
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).some((s) => s.status !== 'archived')}
        empty={
          <Empty icon="list-checks" title="No sequence so far" action={create}>
            A sequence is a first e-mail and a few follow-ups, written for each prospect from what you offer.
          </Empty>
        }
      >
        {(body) => (
          <>
            <div className="row between">
              <p className="muted em-sentence">
                Add prospects to a sequence from the Prospects list. Their e-mails are written within minutes and wait for you under
                E-mails.
              </p>
              {create}
            </div>
            {listOf(body)
              .filter((s) => s.status !== 'archived')
              .map((s) => {
                const word = SEQUENCE_STATUSES[s.status] || { label: fmt.words(s.status), tone: 'muted' };
                const waiting = Number(s.counts?.awaiting_approval || 0);
                return (
                  <Panel
                    key={s.id}
                    label={s.name}
                    title={
                      <>
                        {s.name} <Badge tone={word.tone}>{word.label}</Badge>
                      </>
                    }
                    hint={`${count(s.steps.length, 'e-mail', 'e-mails')} from ${s.mailbox_email || 'no mailbox yet'}. ${windowLabel(s.send_window)}, up to ${s.daily_limit} a day. ${s.approval === 'auto' ? 'Sent without asking you.' : 'You approve each e-mail.'}`}
                    actions={
                      <>
                        {s.status === 'active' ? (
                          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => set(s, 'paused')}>
                            <Icon name="pause" /> Pause
                          </button>
                        ) : (
                          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => set(s, 'active')}>
                            <Icon name="play" /> {s.status === 'paused' ? 'Resume' : 'Start sending'}
                          </button>
                        )}
                        <button type="button" className="btn btn-sm" onClick={() => setEditing(s)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => set(s, 'archived')}>
                          Archive
                        </button>
                      </>
                    }
                  >
                    <Stats items={COUNTS.map(([key, label]) => ({ label, value: fmt.num(s.counts?.[key] || 0) }))} />
                    {waiting > 0 && (
                      <div className="row">
                        <button type="button" className="btn btn-sm" onClick={() => show('emails')}>
                          Read the {waiting} waiting for you
                        </button>
                      </div>
                    )}
                  </Panel>
                );
              })}
          </>
        )}
      </Load>
    </div>
  );
}

const hours = (from, to) => Array.from({ length: to - from + 1 }, (_, n) => [String(from + n), `${String(from + n).padStart(2, '0')}:00`]);

function SequenceWindow({ sequence, mailboxes, slug, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [form, setForm] = useState(() =>
    sequence
      ? formFromSequence(sequence)
      : emptySequenceForm({ utcOffset: localUtcOffset(), mailboxId: mailboxes.length === 1 ? mailboxes[0].id : null }),
  );
  const [problems, setProblems] = useState([]);
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const setWindow = (patch) => setForm((was) => ({ ...was, send_window: { ...was.send_window, ...patch } }));
  const setStep = (n, patch) => setForm((was) => ({ ...was, steps: was.steps.map((s, i) => (i === n ? { ...s, ...patch } : s)) }));
  const save = async () => {
    const found = sequenceProblems(form);
    setProblems(found);
    if (found.length) return;
    const body = sequenceBody(form, { productSlug: slug, creating: !sequence });
    const ask = () => (sequence ? api.patch(`${OUT}/sequences/${seg(sequence.id)}`, body) : api.post(`${OUT}/sequences`, body));
    if (await run(ask, sequence ? 'Saved.' : 'Sequence made. It sends nothing until you start it.')) onSaved();
  };
  const w = form.send_window;
  return (
    <Modal
      title={sequence ? `Change ${sequence.name}` : 'New sequence'}
      wide
      onClose={onClose}
      onSubmit={save}
      yes={sequence ? 'Save' : 'Create sequence'}
      busy={busy}
    >
      {problems.map((p) => (
        <Note key={p} tone="bad">
          {p}
        </Note>
      ))}
      <div className="em-split">
        <div className="ok-form">
          <Text label="Name" value={form.name} onChange={set('name')} placeholder="Hotels, first contact" autoFocus />
          <Pick
            label="Send from"
            value={form.channel_id ?? ''}
            onChange={(v) => set('channel_id')(v ? Number(v) : null)}
            options={[['', 'No mailbox yet'], ...mailboxes.map((m) => [m.id, m.email])]}
          />
          <Text
            label="What you offer, and what you want from them"
            rows={3}
            value={form.pitch}
            onChange={set('pitch')}
            placeholder="We roast coffee for small hotels. I would like to bring a tasting box."
          />
          {form.steps.map((step, n) => (
            <div key={n} className="ok-field">
              <span className="ok-field-label">{stepTitle(n, step)}</span>
              <div className="em-step">
                {n > 0 ? (
                  <Pick
                    name={`Days before e-mail ${n + 1}`}
                    value={String(step.delay_days)}
                    onChange={(v) => setStep(n, { delay_days: Number(v) })}
                    options={Array.from({ length: 30 }, (_, d) => [String(d + 1), count(d + 1, 'day', 'days')])}
                  />
                ) : (
                  <span className="muted">Sent first</span>
                )}
                <input
                  className="input"
                  aria-label={`What e-mail ${n + 1} is about`}
                  placeholder="What it is about (optional)"
                  value={step.angle}
                  onChange={(e) => setStep(n, { angle: e.target.value })}
                />
                {n > 0 && (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Take e-mail ${n + 1} out`}
                    onClick={() => set('steps')(form.steps.filter((_, i) => i !== n))}
                  >
                    <Icon name="x" />
                  </button>
                )}
              </div>
            </div>
          ))}
          {form.steps.length < MAX_STEPS && (
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => set('steps')([...form.steps, { delay_days: 3, angle: '' }])}>
                <Icon name="plus" /> Add a follow-up
              </button>
            </div>
          )}
        </div>
        <div className="ok-form">
          <Text label="Your name, as the reader sees it" value={form.sender_name} onChange={set('sender_name')} />
          <Text label="Signature" rows={2} value={form.signature} onChange={set('signature')} />
          <Text label="Your business postal address" rows={2} value={form.postal_address} onChange={set('postal_address')} />
          <Pick
            label="Before an e-mail goes out"
            value={form.approval}
            onChange={set('approval')}
            options={[
              ['manual', 'I read and approve each one'],
              ['auto', 'Send without asking me'],
            ]}
          />
          <div className="ok-form-row">
            <Pick label="From" value={String(w.start_hour)} onChange={(v) => setWindow({ start_hour: Number(v) })} options={hours(0, 23)} />
            <Pick label="To" value={String(w.end_hour)} onChange={(v) => setWindow({ end_hour: Number(v) })} options={hours(1, 24)} />
            <Text label="E-mails a day" type="number" min={1} max={200} value={form.daily_limit} onChange={set('daily_limit')} />
          </div>
          <div className="em-ticks">
            {WEEKDAYS.map((day, n) => (
              <Tick
                key={day}
                checked={w.weekdays.includes(n)}
                onChange={(on) => setWindow({ weekdays: on ? [...w.weekdays, n] : w.weekdays.filter((d) => d !== n) })}
              >
                {day}
              </Tick>
            ))}
          </div>
          <p className="muted em-sentence">Hours are in {utcLabel(w.utc_offset_minutes)}.</p>
        </div>
      </div>
    </Modal>
  );
}
