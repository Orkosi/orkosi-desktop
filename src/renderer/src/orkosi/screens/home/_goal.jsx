/**
 * _goal.jsx — the one goal of the product: what the owner wants, the number that says they got there, and the day
 * they decide. Set, changed, replaced or ended here; a goal the assistant suggested is accepted or dismissed.
 *
 *   GET   /api/customer-apps/:appId/goal       { data: { goal, proposal, suggestion, last, metrics } } (every write answers the same)
 *   POST  …/goal, …/goal/replace { statement, metric, target_value, decision_day, metric_label?, currency?, start_value? }
 *   PATCH …/goal { statement, target_value, decision_day }      POST …/goal/close
 *   POST  …/goal/entries { value }                              POST …/goal/proposals/:id/accept | /dismiss
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Field, Load, Meter, Modal, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { dayWords } from './_words.js';

const PACE = {
  reached: ['Reached', 'ok'],
  ahead: ['Ahead of pace', 'ok'],
  on_pace: ['On pace', 'ok'],
  behind: ['Behind', 'warn'],
  unknown: ['Number not available', 'muted'],
};
function paceOf(goal) {
  const state = goal.numbers?.pace?.state || 'unknown';
  if (goal.numbers?.days?.passed && state !== 'reached') return ['Date passed', 'bad'];
  return PACE[state] || PACE.unknown;
}
function daysWords(goal) {
  const days = goal.numbers?.days;
  if (!days) return '';
  if (days.passed) return `The date passed on ${dayWords(goal.decision_day)}`;
  if (days.left <= 0) return 'Today is the last day';
  return `${days.left} ${days.left === 1 ? 'day' : 'days'} left, until ${dayWords(goal.decision_day)}`;
}

export function Goal({ base, canEdit }) {
  const read = useLoad(() => api.get(`${base}/goal`), [base]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [form, setForm] = useState(null); // 'set' | 'change' | 'replace'
  const [value, setValue] = useState('');
  const view = itemOf(read.data) || {};
  const { goal, proposal, last } = view;
  const send = async (path, body, words) => {
    const out = await run(() => api.post(`${base}/goal${path}`, body), words);
    if (out) read.setData(out);
    return out;
  };
  const close = async () => {
    if (
      await confirm({ title: 'End this goal?', body: 'It ends on the number it stands on and stays in the history.', yes: 'End the goal' })
    )
      send('/close', {}, 'The goal ended.');
  };
  const [word, tone] = goal ? paceOf(goal) : [];
  const percent = goal?.numbers?.percent;
  return (
    <Panel
      title="Goal"
      actions={
        goal && (
          <>
            <Badge tone={tone}>{word}</Badge>
            {canEdit && (
              <>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setForm('change')}>
                  Change goal
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setForm('replace')}>
                  Replace it
                </button>
                <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={close}>
                  End it
                </button>
              </>
            )}
          </>
        )
      }
    >
      {asking}
      <Load state={read}>
        {() => (
          <>
            {proposal && (
              <div className="hm-note">
                <strong>The assistant suggests a goal</strong>
                <p>
                  {proposal.statement} (by {dayWords(proposal.decision_day)})
                </p>
                {proposal.reason && <p className="muted">{proposal.reason}</p>}
                {canEdit && (
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={busy}
                      onClick={() => send(`/proposals/${proposal.id}/accept`, {}, 'The goal is set.')}
                    >
                      {goal ? 'Accept and replace my goal' : 'Accept this goal'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => send(`/proposals/${proposal.id}/dismiss`, {})}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            )}
            {goal ? (
              <>
                <p>
                  <strong>{goal.statement}</strong>
                </p>
                <div className="row between">
                  <span className="hm-big">{goal.words?.headline || 'The number could not be read just now.'}</span>
                  <span className="muted">{daysWords(goal)}</span>
                </div>
                {percent !== null && percent !== undefined && <Meter value={percent} of={100} tone={tone === 'bad' ? 'bad' : 'ok'} />}
                {goal.words?.pace && <p>{goal.words.pace}</p>}
                <p className="muted hm-small">{[goal.source, goal.note].filter(Boolean).join(' ')}</p>
                {goal.metric === 'custom' && canEdit && (
                  <form
                    className="row"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await send('/entries', { value: Number(value) }, "Today's number is saved.")) setValue('');
                    }}
                  >
                    <input
                      className="input hm-short"
                      type="number"
                      min={0}
                      step="any"
                      aria-label={`Where ${goal.metric_label || 'your number'} stands today`}
                      placeholder={`${goal.metric_label || 'Your number'} today`}
                      value={value}
                      onChange={(e) => setValue(e.target.value)}
                    />
                    <button type="submit" className="btn btn-sm" disabled={busy || value === ''}>
                      Save today&apos;s number
                    </button>
                  </form>
                )}
              </>
            ) : (
              <>
                {last?.words?.outcome && <p>{last.words.outcome}</p>}
                <p className="muted">
                  One goal for this product: what you want, the number that says you got there, and the day you decide.
                  {view.suggestion?.based_on ? ` ${view.suggestion.based_on}` : ''}
                </p>
                {canEdit && (
                  <button type="button" className="btn btn-sm hm-start" onClick={() => setForm('set')}>
                    Set the goal
                  </button>
                )}
              </>
            )}
            {form && (
              <GoalForm
                mode={form}
                view={view}
                base={base}
                onClose={() => setForm(null)}
                onSaved={(next) => {
                  read.setData(next);
                  setForm(null);
                }}
              />
            )}
          </>
        )}
      </Load>
    </Panel>
  );
}

const WORDS = {
  set: ['Set the goal', 'What you want, the number that says you got there, and the day you decide.', 'Set this goal'],
  change: [
    'Change the goal',
    'Change the words, the number to reach or the day. What is counted and where it started stay as they are.',
    'Save the goal',
  ],
  replace: [
    'Replace the goal',
    'The goal you have now ends on the number it stands on and stays in the history. The new one starts today.',
    'Replace the goal',
  ],
};

function GoalForm({ mode, view, base, onClose, onSaved }) {
  const { run, busy } = useAct();
  const metrics = view.metrics || [];
  const from = (mode === 'change' ? view.goal : mode === 'set' ? view.suggestion : null) || {};
  // money is typed in whole units and kept in cents
  const inCents = (key) => metrics.find((m) => m.key === key)?.unit === 'cents';
  const first = from.metric || view.goal?.metric || metrics[0]?.key || 'signups';
  const shown = (n) => (n === null || n === undefined ? '' : String(inCents(first) ? n / 100 : n));
  const [form, setForm] = useState({
    statement: from.statement || '',
    metric: first,
    label: first === 'custom' ? from.metric_label || '' : '',
    target: shown(from.target_value),
    start: mode === 'set' ? shown(from.start_value) : '',
    currency: from.currency || view.goal?.currency || 'usd',
    day: String(from.decision_day || '').slice(0, 10),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const [title, hint, yes] = WORDS[mode];
  const whole = mode !== 'change';
  const money = inCents(form.metric);
  const amount = (text) => Math.round(Number(text) * (money ? 100 : 1));
  const own = form.metric === 'custom';
  const ready = form.statement.trim().length >= 3 && form.target !== '' && form.day && (!whole || !own || form.label.trim());

  const save = async () => {
    const body = { statement: form.statement.trim(), target_value: amount(form.target), decision_day: form.day };
    if (own && form.label.trim()) body.metric_label = form.label.trim();
    if (whole) {
      body.metric = form.metric;
      if (money) body.currency = form.currency.trim().toLowerCase();
      if (form.start !== '') body.start_value = amount(form.start);
    }
    const out = await run(
      () => (mode === 'change' ? api.patch(`${base}/goal`, body) : api.post(`${base}/goal${mode === 'replace' ? '/replace' : ''}`, body)),
      mode === 'change' ? 'The goal was changed.' : 'The goal is set.',
    );
    if (out) onSaved(out);
  };

  return (
    <Modal title={title} hint={hint} yes={yes} onClose={onClose} onSubmit={save} busy={busy} disabled={!ready}>
      <Field label="The goal, in your words">
        <textarea
          className="input"
          rows={2}
          autoFocus
          maxLength={280}
          placeholder="Reach the first 100 sign-ups"
          value={form.statement}
          onChange={set('statement')}
        />
      </Field>
      {whole && (
        <Field label="What is counted" hint={metrics.find((m) => m.key === form.metric)?.source}>
          <select className="input select" value={form.metric} onChange={set('metric')}>
            {metrics.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {own && (
        <Field label="What your number counts">
          <input className="input" maxLength={60} placeholder="preorders" value={form.label} onChange={set('label')} />
        </Field>
      )}
      <div className="ok-form-row">
        <Field label={money ? 'Amount to reach' : 'Number to reach'}>
          <input className="input" type="number" min={0} step="any" value={form.target} onChange={set('target')} />
        </Field>
        <Field label="Decide on">
          <input className="input" type="date" value={form.day} onChange={set('day')} />
        </Field>
        {whole && money && (
          <Field label="Currency">
            <input className="input" maxLength={3} value={form.currency} onChange={set('currency')} />
          </Field>
        )}
        {whole && (
          <Field label="Starting from" hint="Empty: from where the number stands today.">
            <input className="input" type="number" min={0} step="any" value={form.start} onChange={set('start')} />
          </Field>
        )}
      </div>
    </Modal>
  );
}
