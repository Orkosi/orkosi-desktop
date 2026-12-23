/**
 * _budgets.jsx — Billing › Budgets: how many credits tasks may spend in a day and in a month, for the whole account
 * or for one product, and the tasks that wait because a budget is used up.
 * Routes: GET/PUT /billing/budgets, POST /billing/budgets/holds/:id/resume.
 */
import { useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Load, Meter, Panel, Rows, Toggle, useAct, useLoad } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { count, credits, known, plural, usd } from './_words.js';

const ACCOUNT = 'account';

/** "midnight, Lisbon time" */
function resetWords(timezone) {
  const city = String(timezone || '')
    .split('/')
    .pop()
    .replace(/_/g, ' ')
    .trim();
  return city && city !== 'UTC' ? `midnight, ${city} time` : 'midnight UTC';
}

export function Budgets() {
  const state = useLoad(() => api.get('/billing/budgets'), []);
  const [scope, setScope] = useState(ACCOUNT);
  return (
    <Load state={state}>
      {(body) => {
        const data = itemOf(body) || {};
        return (
          <div className="ok-stack">
            <Budget key={`${scope}:${state.loading}`} data={data} scope={scope} onScope={setScope} onSaved={() => state.reload(true)} />
            <Holds data={data} onChanged={() => state.reload(true)} />
          </div>
        );
      }}
    </Load>
  );
}

function Spent({ label, usage, periods, kind }) {
  const limit = known(usage?.limit_credits);
  const seen = periods?.find((p) => p.period === kind);
  return (
    <div className="bl-bar">
      <span>{label}</span>
      <span className="muted">
        {limit === null ? `${credits(usage?.spent_credits)}, no limit` : `${count(usage?.spent_credits)} of ${credits(limit)}`}
      </span>
      <Meter value={usage?.spent_credits || 0} of={limit || 0} tone={seen?.exceeded ? 'bad' : undefined} />
    </div>
  );
}

function Budget({ data, scope, onScope, onSaved }) {
  const { role, toast } = useOrkosi();
  const { run, busy } = useAct();
  const account = scope === ACCOUNT;
  const product = account ? null : (data.products || []).find((p) => String(p.product_id) === scope);
  const now = account ? data.account : product;
  const row = account ? data.account?.row : product?.override;
  const [daily, setDaily] = useState(String(row?.daily_credits ?? ''));
  const [monthly, setMonthly] = useState(String(row?.monthly_credits ?? ''));
  const [stop, setStop] = useState(Boolean(row ? row.hard_stop : (now?.budget?.hard_stop ?? true)));
  const may = role === 'owner' || role === 'admin';
  const rate = Number(data.credits_per_usd) || 0;
  const worth = (v) => (v === '' || !rate ? 'credits' : Number(v) === 0 ? '0 means no limit' : `credits, ${usd((Number(v) / rate) * 100)}`);
  const good = [daily, monthly].every((v) => v === '' || /^\d+$/.test(v));

  const save = async () => {
    const out = itemOf(
      await run(() =>
        api.put('/billing/budgets', {
          product_id: account ? null : Number(scope),
          daily_credits: daily === '' ? null : Number(daily),
          monthly_credits: monthly === '' ? null : Number(monthly),
          hard_stop: stop,
        }),
      ),
    );
    if (!out) return;
    const n = out.resumed?.length || 0;
    toast(n ? `Budget saved. ${plural(n, 'held task')} resumed.` : 'Budget saved.', 'ok');
    onSaved();
  };
  return (
    <Panel
      title="Spending budget"
      hint={`Credits for tasks, per day and per month. A new task waits when its estimate would take the spend past the budget, and resumes when the period resets (${resetWords(data.timezone)}) or when you raise the budget.`}
      actions={
        data.products?.length > 0 && (
          <Pick
            label="Applies to"
            value={scope}
            onChange={onScope}
            options={[
              [ACCOUNT, 'Whole account'],
              ...data.products.map((p) => [String(p.product_id), `${p.name}${p.has_override ? ' (own budget)' : ''}`]),
            ]}
          />
        )
      }
    >
      <div className="ok-stack">
        <div className="bl-bars">
          <Spent label="Today" kind="day" usage={now?.usage?.day} periods={now?.evaluation?.periods} />
          <Spent label="This month" kind="month" usage={now?.usage?.month} periods={now?.evaluation?.periods} />
        </div>
        {!account && (
          <p className="muted">
            {product?.has_override
              ? 'The whole-account budget still applies to this product as well.'
              : 'This product has no budget of its own: its tasks are held by the whole-account budget. Enter values to give it its own.'}
          </p>
        )}
        {account && row?.source === 'tier_default' && (
          <p className="muted">
            The monthly figure comes from the plan, not from you. It only sends a notice and holds no task. Saving this form makes the
            budget your own.
          </p>
        )}
        <div className="ok-form-row">
          <Field label="Per day" hint={worth(daily)} error={daily !== '' && !/^\d+$/.test(daily) ? 'Write a whole number.' : ''}>
            <input
              className="input"
              inputMode="numeric"
              placeholder="no limit"
              value={daily}
              disabled={!may}
              onChange={(e) => setDaily(e.target.value.trim())}
            />
          </Field>
          <Field label="Per month" hint={worth(monthly)} error={monthly !== '' && !/^\d+$/.test(monthly) ? 'Write a whole number.' : ''}>
            <input
              className="input"
              inputMode="numeric"
              placeholder="no limit"
              value={monthly}
              disabled={!may}
              onChange={(e) => setMonthly(e.target.value.trim())}
            />
          </Field>
        </div>
        <Toggle
          checked={stop}
          onChange={setStop}
          disabled={!may}
          label="Pause tasks at the limit"
          hint={`Off: you are told at ${now?.budget?.notify_at_pct ?? data.defaults?.notify_at_pct}% and 100%, and tasks keep running.`}
        />
        <p className="muted">
          {data.pause_running_over_cap
            ? 'When a whole-account budget that pauses tasks is used up, running tasks finish their current step and then pause. '
            : 'Running tasks are not stopped. '}
          A budget holds tasks only: chat, generated media, hosting and build minutes keep spending past it.
        </p>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!may || busy || !good} onClick={save}>
            Save budget
          </button>
          {!may && <span className="muted">Only an owner or admin changes the budget.</span>}
        </div>
      </div>
    </Panel>
  );
}

function Holds({ data, onChanged }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const holds = data.holds || [];
  const resume = async (id) => {
    if (await run(() => api.post(`/billing/budgets/holds/${seg(id)}/resume`, {}), 'Task resumed.')) onChanged();
  };
  return (
    <Panel
      flush
      title="On hold for budget"
      hint="Tasks that would cross the budget wait here. They resume on their own when the period resets, or now if you raise the budget."
      actions={holds.length > 0 && <Badge tone="warn">{count(holds.length)}</Badge>}
    >
      <Rows
        empty="No task is waiting for budget."
        items={holds.map((h) => ({
          id: h.id,
          title: h.title,
          sub: h.reason,
          right: (
            <span className="row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => go('tasks', { task: h.id })}>
                Open
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} aria-label={`Resume task ${h.id}`} onClick={() => resume(h.id)}>
                Resume
              </button>
            </span>
          ),
        }))}
      />
    </Panel>
  );
}
