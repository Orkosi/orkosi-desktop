/**
 * _credit-lists.jsx — where the credits went, four ways: the use of a period (by day, kind of work, model, product),
 * the history with who did it, every movement of the ledger, and what each task was estimated and charged.
 * Routes: GET /credits/usage-breakdown, /credits/usage-summary, /credits/history, /credits/transactions,
 * /credits/task-history, /credits/per-task/:id/charges.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Columns, Field, Load, Modal, Panel, Rows, Table, Tabs, fmt, toneOf, useLoad } from '../../kit.jsx';
import { Pager, Pick } from './_parts.jsx';
import { count, credits, creditsOf, usd } from './_words.js';

const SIZE = 50;
const signed = (n) => `${Number(n) > 0 ? '+' : ''}${count(n)}`;

export function Usage() {
  const [days, setDays] = useState('30');
  const state = useLoad(() => api.get('/credits/usage-breakdown', { days }), [days]);
  const models = useLoad(() => api.get('/credits/usage-summary'), []);
  return (
    <>
      <Panel
        title="Credits used"
        actions={
          <Tabs label="Days shown" value={days} onChange={setDays} items={['7', '30', '90'].map((d) => ({ id: d, label: `${d} days` }))} />
        }
      >
        <Load state={state}>
          {(body) => {
            const data = itemOf(body) || {};
            const part = (rows) =>
              (rows || [])
                .filter((r) => Number(r.credits) > 0)
                .slice(0, 8)
                .map((r, n) => ({
                  id: r.category || r.model || r.customer_app_id || n,
                  title: r.label || r.model_label || r.product_name || 'Not tied to one product',
                  sub: `${count(r.count)} ${Number(r.count) === 1 ? 'charge' : 'charges'}`,
                  right: credits(r.credits),
                }));
            return (
              <div className="ok-stack">
                <p>
                  <strong>{credits(data.totals?.credits)}</strong>{' '}
                  <span className="muted">
                    in {count(data.totals?.count)} charges over the last {data.days} days
                  </span>
                </p>
                <Chart
                  kind="bars"
                  label="Credits used by day"
                  series={[{ label: 'Credits', points: (data.by_day || []).map((d) => ({ x: d.day, y: d.credits })) }]}
                />
                <Columns>
                  <Part title="By kind of work" items={part(data.by_category)} />
                  <Part title="By model" items={part(data.by_model)} />
                  <Part title="By product" items={part(data.by_product)} />
                </Columns>
              </div>
            );
          }}
        </Load>
      </Panel>
      <Panel flush title="Tokens and cost by model">
        <Load state={models}>
          {(body) => (
            <Table
              label="Tokens and cost by model"
              rows={itemOf(body)?.by_model || []}
              keyOf={(m, n) => `${m.model_label}${n}`}
              empty="No AI usage yet. Each run of a task, a chat or a creative tool is listed here with its cost."
              cols={[
                { key: 'model', label: 'Model', render: (m) => m.model_label || 'AI model' },
                { key: 'provider', label: 'Provider', render: (m) => m.provider_label || 'AI model' },
                { key: 'calls', label: 'Calls', align: 'right', render: (m) => count(m.call_count) },
                { key: 'in', label: 'Input tokens', align: 'right', render: (m) => count(m.total_input_tokens) },
                { key: 'out', label: 'Output tokens', align: 'right', render: (m) => count(m.total_output_tokens) },
                { key: 'cost', label: 'Cost', align: 'right', render: (m) => usd(m.total_cents) },
              ]}
            />
          )}
        </Load>
      </Panel>
    </>
  );
}

const Part = ({ title, items }) => (
  <div>
    <h3 className="bl-sub">{title}</h3>
    <Rows items={items} empty="Nothing in this period." />
  </div>
);

export function History() {
  const [page, setPage] = useState(0);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { go } = useOrkosi();
  const state = useLoad(
    () => api.get('/credits/history', { limit: SIZE, offset: page * SIZE, from: from || undefined, to: to || undefined }),
    [page, from, to],
  );
  const pick = (set) => (e) => {
    set(e.target.value);
    setPage(0);
  };
  return (
    <Panel
      flush
      title="Credit history"
      actions={
        <>
          <Field label="From">
            <input className="input" type="date" value={from} max={to || undefined} onChange={pick(setFrom)} />
          </Field>
          <Field label="To">
            <input className="input" type="date" value={to} min={from || undefined} onChange={pick(setTo)} />
          </Field>
        </>
      }
    >
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Credit history"
              rows={listOf(body)}
              empty="Nothing in these dates."
              cols={[
                { key: 'date', label: 'Date', render: (r) => fmt.time(r.date) },
                { key: 'type', label: 'Type', render: (r) => <Badge>{KINDS[r.type] || fmt.words(r.type)}</Badge> },
                {
                  key: 'what',
                  label: 'What for',
                  render: (r) =>
                    r.task_id ? (
                      <button type="button" className="bl-link" onClick={() => go('tasks', { task: r.task_id })}>
                        {r.task_title || r.description}
                      </button>
                    ) : (
                      r.description || r.task_title || ''
                    ),
                },
                { key: 'who', label: 'Who', render: (r) => r.actor_name || '' },
                { key: 'n', label: 'Credits', align: 'right', render: (r) => count(r.credits_used) },
                { key: 'after', label: 'Balance', align: 'right', render: (r) => count(r.balance_after) },
              ]}
            />
            <Pager page={page} size={SIZE} total={totalOf(body)} onPage={setPage} one="line" />
          </>
        )}
      </Load>
    </Panel>
  );
}

const KINDS = { deposit: 'Deposit', debit: 'Use', refund: 'Refund', adjustment: 'Adjustment' };

export function Transactions({ perDollar }) {
  const [page, setPage] = useState(0);
  const state = useLoad(() => api.get('/credits/transactions', { limit: SIZE, offset: page * SIZE }), [page]);
  return (
    <Panel flush title="Transactions" hint="Every movement of the balance, newest first.">
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Transactions"
              rows={listOf(body)}
              empty="No transactions yet."
              cols={[
                { key: 'date', label: 'Date', render: (r) => fmt.time(r.created_at) },
                {
                  key: 'type',
                  label: 'Type',
                  render: (r) => <Badge tone={r.type === 'debit' ? 'muted' : 'ok'}>{KINDS[r.type] || fmt.words(r.type)}</Badge>,
                },
                { key: 'what', label: 'Description', render: (r) => r.description || '' },
                { key: 'model', label: 'Model', render: (r) => r.model_label || '' },
                {
                  key: 'tokens',
                  label: 'Tokens in / out',
                  align: 'right',
                  render: (r) =>
                    Number(r.input_tokens) || Number(r.output_tokens) ? `${count(r.input_tokens)} / ${count(r.output_tokens)}` : '',
                },
                { key: 'n', label: 'Credits', align: 'right', render: (r) => signed(creditsOf(r.amount_cents, perDollar) ?? 0) },
                { key: 'after', label: 'Balance', align: 'right', render: (r) => count(creditsOf(r.balance_after_cents, perDollar)) },
              ]}
            />
            <Pager page={page} size={SIZE} total={totalOf(body)} onPage={setPage} one="transaction" />
          </>
        )}
      </Load>
    </Panel>
  );
}

const STATES = [
  ['', 'All statuses'],
  ['done', 'Done'],
  ['in_progress', 'Running'],
  ['review', 'Review'],
  ['todo', 'Queued'],
  ['cancelled', 'Cancelled'],
];

export function PerTask({ perDollar }) {
  const { go } = useOrkosi();
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState('');
  const [order, setOrder] = useState('desc');
  const [open, setOpen] = useState(null);
  const state = useLoad(
    () => api.get('/credits/task-history', { limit: SIZE, offset: page * SIZE, order, status: status || undefined }),
    [page, status, order],
  );
  return (
    <Panel
      flush
      title="Credits per task"
      hint="What each task was estimated and what it was charged. Press one to see its charges."
      actions={
        <>
          <Pick
            label="Filter by status"
            value={status}
            options={STATES}
            onChange={(v) => {
              setStatus(v);
              setPage(0);
            }}
          />
          <Pick
            label="Order"
            value={order}
            options={[
              ['desc', 'Newest first'],
              ['asc', 'Oldest first'],
            ]}
            onChange={(v) => {
              setOrder(v);
              setPage(0);
            }}
          />
        </>
      }
    >
      <Load state={state}>
        {(body) => (
          <>
            <Table
              label="Credits per task"
              rows={listOf(body)}
              keyOf={(r) => r.task_id}
              empty="No tasks yet."
              onRow={setOpen}
              cols={[
                { key: 'title', label: 'Task', render: (r) => r.title },
                { key: 'at', label: 'Date', render: (r) => fmt.time(r.created_at) },
                { key: 'status', label: 'Status', render: (r) => <Badge tone={toneOf(r.status)}>{fmt.words(r.status)}</Badge> },
                {
                  key: 'est',
                  label: 'Estimate',
                  align: 'right',
                  render: (r) => (r.estimated_credits === null ? '' : count(r.estimated_credits)),
                },
                { key: 'cost', label: 'Charged', align: 'right', render: (r) => count(r.charged_credits) },
                {
                  key: 'back',
                  label: 'Given back',
                  align: 'right',
                  render: (r) => (Number(r.refunded_credits) > 0 ? count(r.refunded_credits) : ''),
                },
                {
                  key: 'diff',
                  label: 'Difference',
                  align: 'right',
                  render: (r) => (r.delta_credits === null ? '' : signed(r.delta_credits)),
                },
              ]}
            />
            {body.meta?.totals && (
              <div className="bl-total">
                <span className="muted">All matching tasks</span>
                <span>
                  {credits(body.meta.totals.charged_credits)} charged, {count(body.meta.totals.estimated_credits)} estimated
                </span>
              </div>
            )}
            <Pager page={page} size={SIZE} total={totalOf(body)} onPage={setPage} one="task" />
          </>
        )}
      </Load>
      {open && (
        <Charges task={open} perDollar={perDollar} onClose={() => setOpen(null)} onOpenTask={() => go('tasks', { task: open.task_id })} />
      )}
    </Panel>
  );
}

function Charges({ task, perDollar, onClose, onOpenTask }) {
  const state = useLoad(() => api.get(`/credits/per-task/${seg(task.task_id)}/charges`), []);
  return (
    <Modal
      wide
      title={task.title}
      onClose={onClose}
      footer={
        <div className="row end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="btn" onClick={onOpenTask}>
            Open the task
          </button>
        </div>
      }
    >
      <Load state={state}>
        {(body) => (
          <Table
            label="Charges of this task"
            rows={listOf(body)}
            empty="Nothing was charged for this task."
            cols={[
              { key: 'at', label: 'Date', render: (r) => fmt.time(r.created_at) },
              { key: 'what', label: 'What for', render: (r) => r.label },
              { key: 'n', label: 'Credits', align: 'right', render: (r) => count(r.credits ?? creditsOf(r.amount_cents, perDollar)) },
            ]}
          />
        )}
      </Load>
    </Modal>
  );
}
