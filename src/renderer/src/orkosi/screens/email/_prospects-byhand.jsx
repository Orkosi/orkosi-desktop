/**
 * _prospects-byhand.jsx: what a person does themselves: today's invitations, messages and calls, and the plans that
 * write them. Nothing here is sent by Orkosi.
 * Routes (under /marketing/outbound): GET /todos, POST /todos/:id/act, GET/POST /todo-plans, PATCH /todo-plans/:id.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Icon, Load, Modal, Out, Panel, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pager, Pick, PlainText, Text, Tick, count } from './_parts.jsx';
import {
  PLAN_STATUS,
  TODO_ACTIONS,
  TODO_KINDS,
  WEEKDAYS,
  actedSentence,
  hourLabel,
  kindOf,
  paceSentence,
  personName,
  personRole,
  planBody,
  planForm,
  planProblems,
  stepSentence,
  stepsSentence,
  todoTarget,
} from './_byhand-words.js';

const OUT = '/marketing/outbound';
const LIMIT = 25;

export default function ByHand({ slug, show }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [due, setDue] = useState('today');
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(null);
  const todos = useLoad(() => api.get(`${OUT}/todos`, { due, limit: LIMIT, offset }), [due, offset]);
  const plans = useLoad(() => api.get(`${OUT}/todo-plans`, { product_slug: slug }), [slug]);
  const again = () => {
    todos.reload(true);
    plans.reload(true);
  };
  const act = async (todo, action) => {
    if (action === 'do_not_contact') {
      const yes = await confirm({
        title: `Never contact ${personName(todo.prospect)} again?`,
        body: 'They go on your do-not-contact list. Nothing else goes out to them, in any sequence.',
        yes: 'Do not contact again',
        danger: true,
      });
      if (!yes) return;
    }
    const out = itemOf(await run(() => api.post(`${OUT}/todos/${seg(todo.id)}/act`, { action })));
    if (!out) return;
    toast(actedSentence({ action, ...out }, personName(todo.prospect)), 'ok');
    again();
  };
  const set = async (plan, status) => {
    if (status === 'archived') {
      const yes = await confirm({
        title: `Archive ${plan.name}?`,
        body: 'Its open to-dos leave your list.',
        yes: 'Archive plan',
        danger: true,
      });
      if (!yes) return;
    }
    if (await run(() => api.patch(`${OUT}/todo-plans/${seg(plan.id)}`, { status }), 'Saved.')) again();
  };
  const create = (
    <button type="button" className="btn btn-sm" onClick={() => setEditing({})}>
      <Icon name="plus" /> New plan
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {editing && (
        <PlanWindow
          plan={editing.id ? editing : null}
          limits={plans.data?.meta || {}}
          slug={slug}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            again();
          }}
        />
      )}
      <Tabs
        items={[
          { id: 'today', label: 'Today' },
          { id: 'all', label: 'Everything planned' },
        ]}
        value={due}
        onChange={(id) => {
          setDue(id);
          setOffset(0);
        }}
        label="Which to-dos"
      />
      <Load
        state={todos}
        isEmpty={(b) => !listOf(b).length && !offset}
        empty={
          <Empty
            icon="list-todo"
            title={due === 'today' ? 'Nothing to do by hand today' : 'Nothing planned'}
            action={
              <button type="button" className="btn btn-sm" onClick={() => show('people')}>
                Choose prospects
              </button>
            }
          >
            Make a plan, then choose prospects and press Reach by hand: an invitation, a message or a call for each shows here on its day.
          </Empty>
        }
      >
        {(body) => (
          <>
            {listOf(body).map((todo) => {
              const target = todoTarget(todo);
              const kind = kindOf(todo.kind);
              return (
                <Panel
                  key={todo.id}
                  title={`${kind.task}: ${personName(todo.prospect)}`}
                  hint={[personRole(todo.prospect), stepSentence(todo), `Due ${fmt.date(todo.due_at)}`].filter(Boolean).join('. ')}
                  actions={
                    <>
                      <Pick
                        name={`What happened with ${personName(todo.prospect)}`}
                        value=""
                        disabled={busy}
                        onChange={(action) => action && act(todo, action)}
                        options={[['', 'Something else'], ...TODO_ACTIONS.filter((a) => a.value !== 'done').map((a) => [a.value, a.label])]}
                      />
                      <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => act(todo, 'done')}>
                        <Icon name="check" /> Done
                      </button>
                    </>
                  }
                >
                  {todo.note && <PlainText text={todo.note} />}
                  <div className="row">
                    {target.missing ? (
                      <span className="muted">{target.missing}</span>
                    ) : todo.kind === 'call' ? (
                      <Copy text={todo.prospect.phone} label={todo.prospect.phone} />
                    ) : (
                      <Out href={target.href}>{target.label}</Out>
                    )}
                    {todo.note && <Copy text={todo.note} label="Copy the text" />}
                  </div>
                </Panel>
              );
            })}
            <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
          </>
        )}
      </Load>
      <Panel title="Plans" hint="The steps, and how many people start each day." flush actions={create}>
        <Load state={plans} isEmpty={(b) => !listOf(b).length} empty={<p className="ok-none muted">No plan yet.</p>}>
          {(body) => (
            <ul className="ok-rows">
              {listOf(body).map((p) => (
                <li key={p.id}>
                  <div className="ok-row">
                    <span className="em-cell ok-row-words">
                      <span className="ok-row-title">{p.name}</span>
                      <span className="muted">{stepsSentence(p.steps)}</span>
                      <span className="muted">
                        {paceSentence(p)}. {count(p.counts?.people, 'person', 'people')}, {Number(p.counts?.open || 0)} open.
                      </span>
                    </span>
                    <Badge tone={PLAN_STATUS[p.status]?.tone}>{PLAN_STATUS[p.status]?.label || fmt.words(p.status)}</Badge>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => set(p, p.status === 'active' ? 'paused' : 'active')}
                    >
                      {p.status === 'active' ? 'Pause' : 'Resume'}
                    </button>
                    <button type="button" className="icon-btn" aria-label={`Change ${p.name}`} onClick={() => setEditing(p)}>
                      <Icon name="pencil" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Archive ${p.name}`}
                      disabled={busy}
                      onClick={() => set(p, 'archived')}
                    >
                      <Icon name="archive" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Load>
      </Panel>
    </div>
  );
}

function PlanWindow({ plan, limits, slug, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [form, setForm] = useState(() => planForm(plan, limits));
  const [problems, setProblems] = useState([]);
  const set = (key) => (value) => setForm((was) => ({ ...was, [key]: value }));
  const setStep = (n, patch) => set('steps')(form.steps.map((s, i) => (i === n ? { ...s, ...patch } : s)));
  const save = async () => {
    const found = planProblems(form, limits);
    setProblems(found);
    if (found.length) return;
    const body = planBody(form, { productSlug: slug, editing: Boolean(plan) });
    const ask = () => (plan ? api.patch(`${OUT}/todo-plans/${seg(plan.id)}`, body) : api.post(`${OUT}/todo-plans`, body));
    if (await run(ask, 'Plan saved.')) onSaved();
  };
  const hours = Array.from({ length: 25 }, (_, h) => [String(h), hourLabel(h)]);
  return (
    <Modal
      title={plan ? `Change ${plan.name}` : 'New plan'}
      hint="You do each step yourself; the plan tells you when."
      wide
      onClose={onClose}
      onSubmit={save}
      yes="Save plan"
      busy={busy}
    >
      {problems.map((p) => (
        <Note key={p} tone="bad">
          {p}
        </Note>
      ))}
      <div className="ok-form">
        <Text label="Name" value={form.name} onChange={set('name')} autoFocus />
        {form.steps.map((step, n) => (
          <div key={n} className="em-step">
            <div className="ok-form">
              <Pick
                name={`Step ${n + 1}`}
                value={step.kind}
                onChange={(kind) => setStep(n, { kind })}
                options={TODO_KINDS.map((k) => [k, kindOf(k).label])}
              />
              {n > 0 && (
                <Pick
                  name={`Days before step ${n + 1}`}
                  value={String(step.delay_days)}
                  onChange={(v) => setStep(n, { delay_days: Number(v) })}
                  options={Array.from({ length: 30 }, (_, d) => [String(d + 1), `${count(d + 1, 'day', 'days')} later`])}
                />
              )}
            </div>
            <Text
              label={kindOf(step.kind).noteLabel}
              hint={kindOf(step.kind).noteHint}
              rows={2}
              value={step.note}
              onChange={(note) => setStep(n, { note })}
            />
            {form.steps.length > 1 && (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Take step ${n + 1} out`}
                onClick={() => set('steps')(form.steps.filter((_, i) => i !== n))}
              >
                <Icon name="x" />
              </button>
            )}
          </div>
        ))}
        {form.steps.length < Number(limits.max_steps || 5) && (
          <div className="row">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => set('steps')([...form.steps, { kind: 'call', delay_days: 3, note: '' }])}
            >
              <Icon name="plus" /> Add a step
            </button>
          </div>
        )}
        <div className="ok-form-row">
          <Text label="People who start each day" type="number" min={1} value={form.per_day} onChange={set('per_day')} />
          <Pick label="From" value={String(form.start_hour)} onChange={(v) => set('start_hour')(Number(v))} options={hours.slice(0, 24)} />
          <Pick label="To" value={String(form.end_hour)} onChange={(v) => set('end_hour')(Number(v))} options={hours.slice(1)} />
        </div>
        <div className="em-ticks">
          {WEEKDAYS.map((d) => (
            <Tick
              key={d.value}
              checked={form.weekdays.includes(d.value)}
              onChange={(on) => set('weekdays')(on ? [...form.weekdays, d.value] : form.weekdays.filter((v) => v !== d.value))}
            >
              {d.label}
            </Tick>
          ))}
        </div>
        <p className="muted em-sentence">Hours are in {form.time_zone}.</p>
      </div>
    </Modal>
  );
}
