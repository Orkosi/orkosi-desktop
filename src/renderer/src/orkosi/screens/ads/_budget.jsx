/**
 * _budget.jsx — the Budget and rules tab of Ads: what each campaign spent against its limits and where it is heading
 * at its pace (changed here, after a question when it can spend more), the accounts they run on, what happened to
 * the budgets, the plan's daily ad allowance, and under it the rules that watch them (_rules.jsx).
 *
 *   GET   /api/marketing/ads/budget?product&from&to   `{ currency, totals, totals_by_currency, accounts, items, events }`
 *   PATCH /api/marketing/ads/campaigns/:id            `{ daily_budget_cents, spend_cap_cents, budget_alert_pct, auto_pause_at_cap }`
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Empty,
  Field,
  Load,
  Modal,
  Panel,
  Skeleton,
  Stats,
  Tabs,
  Toggle,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { Amount, count, money, toCents, toText } from './_parts.jsx';
import { RANGES, rangeOf } from './_budget-model.js';
import BudgetCard from './_budget-card.jsx';
import { BudgetEvents, RailMeter, SpendChart } from './_budget-side.jsx';
import Rules from './_rules.jsx';
import './ads-b.css';

function Limits({ row, onClose, onSaved }) {
  const daily = row.budget?.daily_cents;
  const [form, setForm] = useState({
    daily: toText(daily),
    cap: toText(row.spend_cap_cents),
    alert: String(row.budget_alert_pct || 80),
    stop: row.auto_pause_at_cap !== false,
  });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const cap = toCents(form.cap);
  const alert = Number(form.alert);
  const ready = (cap === null || cap >= 0) && Number.isInteger(alert) && alert >= 1 && alert <= 100;
  const spent = row.spent_total_cents || 0;
  const save = async () => {
    const body = { spend_cap_cents: cap && cap > 0 ? cap : null, budget_alert_pct: alert, auto_pause_at_cap: form.stop };
    const next = toCents(form.daily);
    if (daily && next && next !== Number(daily)) body.daily_budget_cents = next;
    const what = [
      body.daily_budget_cents ? `It can spend ${money(next, row.currency)} a day, instead of ${money(daily, row.currency)}.` : '',
      body.spend_cap_cents ? `It never spends more than ${money(body.spend_cap_cents, row.currency)} in all.` : 'It has no limit in all.',
    ];
    if (
      row.status === 'active' &&
      !(await confirm({ title: `Change the budget of "${row.name}"?`, body: what.join(' '), yes: 'Change it' }))
    )
      return;
    if (!(await run(() => api.patch(`/marketing/ads/campaigns/${row.id}`, body), 'Saved.'))) return;
    onSaved();
    onClose();
  };
  if (asking) return asking;
  return (
    <Modal
      title={row.name}
      hint={`The cap is the most it may ever spend. Spent so far: ${money(spent, row.currency)}.${row.paused_reason === 'spend_cap' ? ' It is paused at its cap: raise the cap or turn the pause off, then resume it.' : ''}`}
      onClose={onClose}
      onSubmit={save}
      busy={busy}
      disabled={!ready}
    >
      {daily > 0 && (
        <Field label="Budget each day">
          <Amount value={form.daily} currency={row.currency} label="Budget each day" onChange={(v) => setForm({ ...form, daily: v })} />
        </Field>
      )}
      <Field
        label="Never spend more than"
        hint={
          cap && cap > 0 && cap <= spent
            ? 'Below what is already spent: the campaign pauses at the next read.'
            : 'Left empty, there is no limit in all.'
        }
      >
        <Amount value={form.cap} currency={row.currency} label="Never spend more than" onChange={(v) => setForm({ ...form, cap: v })} />
      </Field>
      <Field label="Tell me at this share of the cap" hint="In percent. Of the lifetime budget when there is no cap.">
        <input
          className="input"
          type="number"
          min={1}
          max={100}
          value={form.alert}
          onChange={(e) => setForm({ ...form, alert: e.target.value })}
        />
      </Field>
      <Toggle
        checked={form.stop}
        label="Pause it when it reaches the limit"
        hint="Checked every 15 minutes."
        onChange={(on) => setForm({ ...form, stop: on })}
      />
    </Modal>
  );
}

function Accounts({ accounts }) {
  if (!accounts?.length) return null;
  return (
    <div className="adb-accounts">
      {accounts.map((a) => (
        <div key={a.id} className="adb-account">
          <div>
            <span className="ad-inline">
              <strong>{a.name || a.external_id || 'An ad account'}</strong>
              {a.is_platform_default && <Badge>Orkosi's account</Badge>}
              <Badge>{a.currency || '—'}</Badge>
            </span>
            <div className="adb-figures">
              <div>
                <span className="muted">Balance</span>
                <strong>{money(a.balance_cents, a.currency) || '—'}</strong>
              </div>
              <div>
                <span className="muted">Spent on the account</span>
                <strong>{money(a.amount_spent_cents, a.currency) || '—'}</strong>
              </div>
              <div>
                <span className="muted">Account cap</span>
                <strong>{a.spend_cap_cents ? money(a.spend_cap_cents, a.currency) : 'None'}</strong>
              </div>
            </div>
            <span className="muted">
              {a.account_synced_at
                ? `Read ${fmt.ago(a.account_synced_at)}.`
                : 'Not read yet: the figures come with the first read of the numbers.'}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BudgetTab({ onOpen }) {
  const { product } = useOrkosi();
  const [days, setDays] = useState(7);
  const [open, setOpen] = useState(null);
  const [chosen, setChosen] = useState(null);
  const range = rangeOf(days);
  const read = useLoad(() => api.get('/marketing/ads/budget', { product: product.slug, ...range }), [product.slug, days]);
  const items = read.data?.items || [];
  const selected = items.find((c) => String(c.id) === String(chosen)) || items.find((c) => c.status === 'active') || items[0] || null;
  return (
    <div className="ok-stack">
      {open && <Limits row={open} onClose={() => setOpen(null)} onSaved={() => read.reload(true)} />}
      <Panel
        title="Budget"
        hint="What each campaign spent against its cap and budget, where it heads at its pace, and what happened. Caps are enforced on the network every 15 minutes."
        actions={
          <Tabs
            items={RANGES.map((r) => ({ id: String(r), label: `${r} days` }))}
            value={String(days)}
            onChange={(v) => setDays(Number(v))}
            label="Days"
          />
        }
      >
        <Load
          state={read}
          skeleton={
            <div className="ok-stack">
              <Skeleton tiles={4} />
              <Skeleton card />
            </div>
          }
        >
          {(b) => {
            const t = b.totals;
            const cur = b.currency || t?.currency || 'USD';
            const mixed = !b.currency && Object.keys(b.totals_by_currency || {}).length > 1;
            if (!t)
              return (
                <Empty icon="gauge" title="No campaign yet">
                  Make a campaign under Campaigns; its budget, cap and pace appear here.
                </Empty>
              );
            return (
              <div className="ok-stack">
                <Accounts accounts={b.accounts} />
                <Stats
                  items={[
                    {
                      label: `Spent, last ${days} days`,
                      value: money(t.spent_period_cents ?? 0, cur),
                      hint: `${money(t.spent_total_cents ?? 0, cur)} in all${mixed ? `, in ${cur} only` : ''}`,
                    },
                    {
                      label: 'Today',
                      value: money(t.spent_today_cents ?? 0, cur),
                      hint: t.daily_budget_cents
                        ? `${money(t.daily_budget_cents, cur)} of daily budgets running`
                        : 'No daily budget running',
                    },
                    {
                      label: 'Projected',
                      value: money(t.projected_spend_cents, cur) || 'Not known',
                      hint: t.spend_cap_cents ? `Caps add up to ${money(t.spend_cap_cents, cur)}` : 'No cap set',
                    },
                    {
                      label: 'Campaigns',
                      value: `${count(t.active)} running`,
                      hint: `${count(t.capped)} with a cap, ${count(t.paused_by_cap)} paused at it`,
                    },
                  ]}
                />
              </div>
            );
          }}
        </Load>
      </Panel>
      {items.length > 0 && (
        <Columns wide>
          <div className="adb-cards">
            {items.map((c) => (
              <BudgetCard
                key={c.id}
                c={c}
                selected={selected && String(selected.id) === String(c.id)}
                onSelect={(x) => setChosen(x.id)}
                onCap={setOpen}
                onOpen={onOpen}
                onChanged={() => read.reload(true)}
              />
            ))}
          </div>
          <div className="ok-stack">
            {selected && <SpendChart campaign={selected} range={range} days={days} />}
            <BudgetEvents events={read.data?.events} items={items} currency={read.data?.currency || 'USD'} />
            <RailMeter />
          </div>
        </Columns>
      )}
      {!items.length && read.data && <RailMeter />}
      <Rules campaigns={items} />
    </div>
  );
}
