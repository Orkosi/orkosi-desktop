/**
 * _routine-form.jsx — making a routine or changing one: what kind of work, which agents, and when. The next runs of
 * a schedule are worked out by the server while it is being chosen.
 *
 *   POST  /api/persona-agents/routines                     PATCH /api/persona-agents/routines/:id
 *   POST  /api/persona-agents/routines/schedule-preview    { schedule } → { words, next_runs, timezone }
 *   GET   /api/apps                                        the products a support review can read
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Field, Modal, Toggle, useAct, useLoad } from '../../kit.jsx';
import { WEEKDAYS, needsOf, oneAgent, ownZone, routineBody, routineForm, routineMissing, runTime, scheduleOf } from './_agents.js';
import { Face } from './_face.jsx';

const zones = () => [...new Set([ownZone(), 'UTC', ...Intl.supportedValuesOf('timeZone')])];

export function RoutineForm({ routine, options, agents, onClose, onSaved }) {
  const [form, setForm] = useState(() => routineForm(routine));
  const { run, busy } = useAct();
  const put = (patch) => setForm({ ...form, ...patch });
  const set = (name) => (e) => put({ [name]: e.target.value });
  const missing = routineMissing(form, routine, options);
  const one = oneAgent(form.kind);
  const save = async () => {
    const body = routineBody(form, routine, options);
    const out = await run(
      () => (routine ? api.patch(`/persona-agents/routines/${routine.id}`, body) : api.post('/persona-agents/routines', body)),
      routine ? 'Saved.' : `${form.name.trim()} is on.`,
    );
    if (out) onSaved();
  };
  const seat = (id, on) =>
    put({ agent_ids: one ? (on ? [id] : []) : on ? [...form.agent_ids, id] : form.agent_ids.filter((x) => x !== id) });
  return (
    <Modal
      title={routine ? `Edit ${routine.name}` : 'New routine'}
      wide
      onClose={onClose}
      onSubmit={save}
      yes={routine ? 'Save' : 'Create the routine'}
      busy={busy}
      disabled={Boolean(missing)}
    >
      {!routine && (
        <Field label="What kind of work" hint={options.kinds?.find((k) => k.key === form.kind)?.help}>
          <select
            className="input select"
            value={form.kind}
            onChange={(e) => put({ kind: e.target.value, agent_ids: form.agent_ids.slice(-1) })}
          >
            {(options.kinds || []).map((k) => (
              <option key={k.key} value={k.key}>
                {k.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Name">
        <input className="input" autoFocus maxLength={120} value={form.name} onChange={set('name')} />
      </Field>
      <What form={form} routine={routine} set={set} put={put} />
      <strong>{one ? 'Which agent' : 'Which agents'}</strong>
      <div className="ac-checks">
        {agents
          .filter((a) => a.status === 'active' || form.agent_ids.includes(a.id))
          .map((a) => (
            <label key={a.id} className="ac-check">
              <input
                type={one ? 'radio' : 'checkbox'}
                name="routine-agent"
                checked={form.agent_ids.includes(a.id)}
                onChange={(e) => seat(a.id, e.target.checked)}
              />
              <Face agent={a} size={20} />
              <span>
                {a.name}
                <span className="muted">{a.role}</span>
              </span>
            </label>
          ))}
      </div>
      {form.kind === 'discussion' && (
        <div className="ok-form-row">
          <Field label="Turns at most">
            <input
              className="input"
              type="number"
              min={1}
              max={options.limits?.max_turns}
              value={form.max_turns}
              onChange={set('max_turns')}
            />
          </Field>
          <Field label="Credits at most">
            <input className="input" type="number" min={0} value={form.credit_cap_cents} onChange={set('credit_cap_cents')} />
          </Field>
        </div>
      )}
      <When form={form} set={set} options={options} />
      {missing && <p className="muted">{missing}</p>}
    </Modal>
  );
}

function What({ form, routine, set, put }) {
  const apps = useLoad(() => api.get('/apps', { limit: 200 }), [], { skip: form.kind !== 'support_review' || Boolean(routine) });
  if (form.kind === 'web_watch')
    return (
      <>
        <Field label="Address of the page">
          <input className="input" value={form.watch_url} onChange={set('watch_url')} placeholder="https://example.com/pricing" />
        </Field>
        <Field label="What to watch on it">
          <textarea className="input" rows={2} value={form.prompt} onChange={set('prompt')} placeholder="The monthly price of each plan." />
        </Field>
      </>
    );
  if (form.kind === 'support_review')
    return (
      <>
        {!routine && (
          <Field label="Product whose conversations are read">
            <select className="input select" value={form.app_id} onChange={set('app_id')}>
              <option value="">Choose a product</option>
              {listOf(apps.data, 'apps').map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="How to answer (optional)">
          <textarea
            className="input"
            rows={2}
            value={form.prompt}
            onChange={set('prompt')}
            placeholder="Short and warm. Never promise a refund; say I will look into it."
          />
        </Field>
        <Toggle
          label="Send the answers when autonomous mode allows it"
          hint="Off: every answer waits as a draft for you."
          checked={form.send_when_allowed}
          onChange={(send_when_allowed) => put({ send_when_allowed })}
        />
      </>
    );
  return (
    <Field label="What it is about">
      <textarea
        className="input"
        rows={3}
        value={form.prompt}
        onChange={set('prompt')}
        placeholder="Review yesterday's signups and propose one growth experiment and one cost cut."
      />
    </Field>
  );
}

function When({ form, set, options }) {
  const needs = needsOf(options, form.preset);
  const schedule = scheduleOf(form, options);
  const ready = !needs.includes('cron') || form.cron.trim().split(/\s+/).length === 5;
  const next = useLoad(() => api.post('/persona-agents/routines/schedule-preview', { schedule }), [JSON.stringify(schedule)], {
    skip: !ready,
  });
  const runs = itemOf(next.data)?.next_runs || [];
  return (
    <>
      <div className="ok-form-row">
        <Field label="When">
          <select className="input select" value={form.preset} onChange={set('preset')}>
            {(options.presets || []).map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        {needs.includes('weekday') && (
          <Field label="Day">
            <select className="input select" value={form.weekday} onChange={set('weekday')}>
              {WEEKDAYS.map((d, n) => (
                <option key={d} value={n}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
        )}
        {needs.includes('time') && (
          <Field label="Time" hint={form.preset === 'twice_daily' ? 'It runs again twelve hours later.' : undefined}>
            <input className="input" type="time" value={form.time} onChange={set('time')} />
          </Field>
        )}
        {needs.includes('cron') && (
          <Field label="Cron expression">
            <input className="input" value={form.cron} onChange={set('cron')} placeholder="0 9 * * 1-5" />
          </Field>
        )}
        <Field label="Time zone">
          <select className="input select" value={form.timezone} onChange={set('timezone')}>
            {[...new Set([form.timezone, ...zones()])].map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {next.error ? (
        <p className="ok-field-error">{next.error.message}</p>
      ) : (
        runs.length > 0 && (
          <p className="muted">
            Next runs:{' '}
            {runs
              .slice(0, 3)
              .map((at) => runTime(at, form.timezone))
              .join('; ')}
          </p>
        )
      )}
    </>
  );
}
