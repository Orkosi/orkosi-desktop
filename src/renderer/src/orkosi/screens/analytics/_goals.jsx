/**
 * _goals.jsx — what counts as a conversion (an event the site sends, or a page reached) and how many of the visitors
 * in view did it. A goal pressed becomes a filter of the whole page.
 *
 *   GET    /api/customer-apps/:appId/insights/stats/conversions
 *   POST   /api/customer-apps/:appId/insights/stats/goals { kind, event_name | page_path, name?, currency? }
 *   DELETE /api/customer-apps/:appId/insights/stats/goals/:id
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Empty, Field, Icon, Load, Modal, Panel, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { percent } from './_words.js';

function AddGoal({ stats, onClose, onSaved }) {
  const [kind, setKind] = useState('event');
  const [target, setTarget] = useState('');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('');
  const { run, busy } = useAct();
  const event = kind === 'event';
  const save = async () => {
    const goal = {
      kind,
      [event ? 'event_name' : 'page_path']: target.trim(),
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(event && currency.trim() ? { currency: currency.trim().toUpperCase() } : {}),
    };
    if (!(await run(() => api.post(`${stats}/goals`, goal), 'Goal added.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal title="Add a goal" yes="Add goal" busy={busy} disabled={!target.trim()} onClose={onClose} onSubmit={save}>
      <div className="ok-form">
        <Field label="The visitor">
          <select className="input select" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="event">Triggers a custom event</option>
            <option value="page">Visits a page</option>
          </select>
        </Field>
        <Field
          label={event ? 'Event name' : 'Page path'}
          hint={
            event
              ? "The name your site sends: orkosi.track('signup'). Link clicks, downloads, form submits and 404s are sent for you as outbound_click, file_download, form_submit and not_found."
              : 'Starts with /. * matches one part of the path, ** any depth: /blog/**'
          }
        >
          <input
            className="input"
            value={target}
            maxLength={event ? 64 : 300}
            placeholder={event ? 'signup' : '/thanks'}
            autoFocus
            onChange={(e) => setTarget(e.target.value)}
          />
        </Field>
        <Field label="Display name (optional)">
          <input className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        {event && (
          <Field
            label="Revenue currency (optional)"
            hint="Set it when the event carries an amount: orkosi.track('purchase', { revenue: { amount: 49, currency: 'EUR' } })."
          >
            <input className="input" value={currency} maxLength={3} placeholder="EUR" onChange={(e) => setCurrency(e.target.value)} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

export function Goals({ stats, query, definitions, onPick, onSaved }) {
  const [adding, setAdding] = useState(false);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const known = definitions.goals || [];
  const canEdit = definitions.can_edit === true;
  // (the names are part of the question: a goal added or deleted is counted at once)
  const conversions = useLoad(() => api.get(`${stats}/conversions`, query), [stats, JSON.stringify(query), known.map((g) => g.id).join()], {
    skip: !known.length,
    every: 60000,
  });
  const add = (
    <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
      <Icon name="plus" /> Add goal
    </button>
  );
  const remove = async (event, goal) => {
    event.stopPropagation();
    const yes = await confirm({
      title: `Delete the goal ${goal.name}?`,
      body: 'What visitors did stays recorded; it is no longer counted as a conversion.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${stats}/goals/${goal.id}`), 'Goal deleted.'))) onSaved();
  };
  const withMoney = known.some((g) => g.currency);
  const cols = [
    { key: 'name', label: 'Goal' },
    { key: 'uniques', label: 'Uniques', align: 'right', render: (g) => fmt.num(g.uniques) },
    { key: 'total', label: 'Total', align: 'right', render: (g) => fmt.num(g.total) },
    { key: 'rate', label: 'Rate', align: 'right', render: (g) => percent(g.conversion_rate) },
    withMoney && {
      key: 'revenue',
      label: 'Revenue',
      align: 'right',
      render: (g) => (g.revenue ? fmt.money(g.revenue.total * 100, g.revenue.currency) : ''),
    },
    canEdit && {
      key: 'delete',
      label: '',
      align: 'right',
      render: (g) => (
        <button type="button" className="icon-btn" disabled={busy} aria-label={`Delete goal ${g.name}`} onClick={(e) => remove(e, g)}>
          <Icon name="trash-2" size={13} />
        </button>
      ),
    },
  ].filter(Boolean);
  return (
    <Panel
      title="Goal conversions"
      hint="Visitors who reached each goal, of the visitors in view"
      actions={canEdit && known.length > 0 && add}
      flush={known.length > 0}
    >
      {known.length ? (
        <Load state={conversions} skeleton={<Skeleton rows={known.length} cols={cols.length} />}>
          {(body) => (
            <Table
              label="Goal conversions"
              rows={itemOf(body).goals || []}
              cols={cols}
              onRow={(g) => onPick({ dim: 'goal', op: 'is', value: g.name })}
            />
          )}
        </Load>
      ) : (
        <Empty icon="target" title="No goals yet" action={canEdit && add}>
          {canEdit ? 'Add a goal to see how many visitors sign up, buy, or reach a page.' : 'The owner of this product has not set a goal.'}
        </Empty>
      )}
      {adding && <AddGoal stats={stats} onClose={() => setAdding(false)} onSaved={onSaved} />}
      {asking}
    </Panel>
  );
}
