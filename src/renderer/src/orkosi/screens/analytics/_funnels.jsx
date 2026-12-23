/**
 * _funnels.jsx — the journeys the person saved, step by step: how many of the visitors in view reached each step and
 * where the others left.
 *
 *   GET    /api/customer-apps/:appId/insights/stats/funnels/:id
 *   POST   /api/customer-apps/:appId/insights/stats/funnels { name, steps: [{ kind, value }] }     (2 to 8 steps)
 *   DELETE /api/customer-apps/:appId/insights/stats/funnels/:id
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Empty, Field, Icon, Load, Modal, Panel, Skeleton, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Choose } from './_parts.jsx';
import { percent, plural } from './_words.js';

const MOST = 8;

/** `[{ key, label, count, share (0 to 100), right }]` */
export const Steps = ({ steps, label }) => (
  <ol className="an-funnel" aria-label={label}>
    {steps.map((s) => (
      <li key={s.key}>
        <span className="an-funnel-words">
          <span>{s.label}</span>
          <span className="muted">
            <strong>{fmt.num(s.count)}</strong> {s.right}
          </span>
        </span>
        <span className="an-funnel-bar">
          <span style={{ width: `${Math.min(100, s.share)}%` }} />
        </span>
      </li>
    ))}
  </ol>
);

function NewFunnel({ stats, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [steps, setSteps] = useState([
    { n: 1, kind: 'page', value: '/' },
    { n: 2, kind: 'page', value: '' },
  ]);
  const { run, busy } = useAct();
  const change = (n, part) => setSteps(steps.map((s) => (s.n === n ? { ...s, ...part } : s)));
  const save = async () => {
    const body = { name: name.trim(), steps: steps.map(({ kind, value }) => ({ kind, value: value.trim() })) };
    const made = await run(() => api.post(`${stats}/funnels`, body), 'Funnel saved.');
    if (!made) return;
    onSaved(itemOf(made));
    onClose();
  };
  return (
    <Modal
      title="New funnel"
      hint="The steps a visitor takes, in order. A visitor counts for a step only after doing the one before it."
      yes="Save funnel"
      wide
      busy={busy}
      disabled={!name.trim() || steps.some((s) => !s.value.trim())}
      onClose={onClose}
      onSubmit={save}
    >
      <div className="ok-form">
        <Field label="Name">
          <input className="input" value={name} maxLength={120} placeholder="Signup" autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="an-steps" role="group" aria-label="Steps">
          {steps.map((s, i) => (
            <div key={s.n} className="an-step">
              <span className="muted">{i + 1}</span>
              <select
                className="input select"
                aria-label={`Step ${i + 1}: kind`}
                value={s.kind}
                onChange={(e) => change(s.n, { kind: e.target.value })}
              >
                <option value="page">Page</option>
                <option value="event">Event</option>
              </select>
              <input
                className="input"
                aria-label={`Step ${i + 1}: ${s.kind === 'page' ? 'page path' : 'event name'}`}
                value={s.value}
                maxLength={300}
                placeholder={s.kind === 'page' ? '/pricing' : 'signup'}
                onChange={(e) => change(s.n, { value: e.target.value })}
              />
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove step ${i + 1}`}
                disabled={steps.length <= 2}
                onClick={() => setSteps(steps.filter((x) => x.n !== s.n))}
              >
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}
        </div>
        <div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={steps.length >= MOST}
            onClick={() => setSteps([...steps, { n: Math.max(...steps.map((s) => s.n)) + 1, kind: 'page', value: '' }])}
          >
            <Icon name="plus" /> Add step
          </button>
        </div>
        <p className="muted">A page starts with / and may use * (one part) or ** (any depth). An event is the name your site sends.</p>
      </div>
    </Modal>
  );
}

function Funnel({ funnel }) {
  return (
    <div className="an-stack">
      <p>
        <strong>{percent(funnel.conversion_rate)}</strong>{' '}
        <span className="muted">
          of the {plural(funnel.entered, 'visitor')} who began it finished it ({fmt.num(funnel.completed)}).
        </span>
      </p>
      <Steps
        label={funnel.name}
        steps={(funnel.steps || []).map((s, i) => ({
          key: i,
          label: `${i + 1}. ${s.label || s.value}`,
          count: s.visitors,
          share: s.share_of_first,
          right: i ? `${percent(s.share_of_first)}, ${fmt.num(s.dropoff)} left (${percent(s.dropoff_rate)})` : 'began',
        }))}
      />
    </div>
  );
}

export function Funnels({ stats, query, definitions, onSaved }) {
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState(null);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const known = definitions.funnels || [];
  const canEdit = definitions.can_edit === true;
  const current = known.find((f) => String(f.id) === picked) || known[0];
  const read = useLoad(() => api.get(`${stats}/funnels/${current.id}`, query), [stats, current?.id, JSON.stringify(query)], {
    skip: !current,
    every: 60000,
  });
  const add = (
    <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
      <Icon name="plus" /> New funnel
    </button>
  );
  const remove = async () => {
    const yes = await confirm({
      title: `Delete the funnel ${current.name}?`,
      body: 'What visitors did stays recorded; only these saved steps go.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${stats}/funnels/${current.id}`), 'Funnel deleted.'))) onSaved();
  };
  return (
    <Panel
      title="Funnels"
      hint={current ? `${current.name}, step by step` : 'Where visitors drop off on the way to a goal'}
      actions={
        current && (
          <>
            {known.length > 1 && (
              <Choose label="Funnel" value={String(current.id)} options={known.map((f) => [String(f.id), f.name])} onChange={setPicked} />
            )}
            {canEdit && add}
            {canEdit && (
              <button type="button" className="icon-btn" disabled={busy} aria-label={`Delete funnel ${current.name}`} onClick={remove}>
                <Icon name="trash-2" size={13} />
              </button>
            )}
          </>
        )
      }
    >
      {current ? (
        <Load state={read} skeleton={<Skeleton rows={3} cols={2} />}>
          {(body) => <Funnel funnel={itemOf(body).funnel} />}
        </Load>
      ) : (
        <Empty icon="funnel" title="No funnels yet" action={canEdit && add}>
          {canEdit
            ? 'Save the steps of a journey, like Home, Pricing, Signup, to see where visitors leave.'
            : 'The owner of this product has not saved a funnel.'}
        </Empty>
      )}
      {adding && (
        <NewFunnel
          stats={stats}
          onClose={() => setAdding(false)}
          onSaved={(made) => {
            if (made?.id) setPicked(String(made.id));
            onSaved();
          }}
        />
      )}
      {asking}
    </Panel>
  );
}
