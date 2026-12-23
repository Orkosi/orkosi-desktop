/**
 * _budget.jsx — the Budget and rules tab of Ads: what each campaign spent against its limits (changed here, after a
 * question when it can spend more), and under it the rules that watch them (_rules.jsx).
 *
 *   GET   /api/marketing/ads/budget?product    `{ currency, totals, items, events }`
 *   PATCH /api/marketing/ads/campaigns/:id     `{ daily_budget_cents, spend_cap_cents, auto_pause_at_cap, … }`
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Load, Meter, Modal, Panel, Stats, Table, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Amount, Status, money, toCents, toText } from './_parts.jsx';
import Rules from './_rules.jsx';

function Limits({ row, onClose, onSaved }) {
  const daily = row.budget?.daily_cents;
  const [form, setForm] = useState({ daily: toText(daily), cap: toText(row.spend_cap_cents), stop: row.auto_pause_at_cap !== false });
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const save = async () => {
    const body = { spend_cap_cents: toCents(form.cap), auto_pause_at_cap: form.stop };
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
    <Modal title={row.name} hint="What this campaign may spend." onClose={onClose} onSubmit={save} busy={busy}>
      {daily > 0 && (
        <Field label="Budget each day">
          <Amount value={form.daily} currency={row.currency} label="Budget each day" onChange={(v) => setForm({ ...form, daily: v })} />
        </Field>
      )}
      <Field label="Never spend more than" hint="Left empty, there is no limit in all.">
        <Amount value={form.cap} currency={row.currency} label="Never spend more than" onChange={(v) => setForm({ ...form, cap: v })} />
      </Field>
      <Toggle checked={form.stop} label="Pause it when it reaches the limit" onChange={(on) => setForm({ ...form, stop: on })} />
    </Modal>
  );
}

export default function BudgetTab() {
  const { product } = useOrkosi();
  const [open, setOpen] = useState(null);
  const read = useLoad(() => api.get('/marketing/ads/budget', { product: product.slug }), [product.slug]);
  const rows = listOf(read.data);
  return (
    <div className="ok-stack">
      {open && <Limits row={open} onClose={() => setOpen(null)} onSaved={() => read.reload(true)} />}
      <Load state={read}>
        {(b) => (
          <>
            {b.totals && (
              <Stats
                items={[
                  { label: 'Spent today', value: money(b.totals.spent_today_cents ?? 0, b.currency) },
                  { label: 'Spent this month', value: money(b.totals.spent_period_cents ?? 0, b.currency) },
                  {
                    label: 'By the end of it',
                    value: money(b.totals.projected_spend_cents, b.currency) || 'Not known',
                    hint: 'at this pace',
                  },
                  { label: 'Budget each day', value: money(b.totals.daily_budget_cents ?? 0, b.currency) },
                ]}
              />
            )}
            <Panel title="Limits" hint="Press a campaign to change what it may spend." flush>
              <Table
                label="Limits"
                rows={rows}
                onRow={setOpen}
                empty="No campaign yet."
                cols={[
                  { key: 'name', label: 'Campaign' },
                  { key: 'status', label: 'State', render: (r) => <Status value={r.status} /> },
                  {
                    key: 'budget',
                    label: 'Budget',
                    align: 'right',
                    render: (r) =>
                      r.budget?.daily_cents
                        ? `${money(r.budget.daily_cents, r.currency)} a day`
                        : r.budget?.lifetime_cents
                          ? `${money(r.budget.lifetime_cents, r.currency)} in total`
                          : 'None',
                  },
                  { key: 'spent', label: 'Spent in all', align: 'right', render: (r) => money(r.spent_total_cents ?? 0, r.currency) },
                  {
                    key: 'cap',
                    label: 'Of its limit',
                    width: 200,
                    render: (r) =>
                      r.spend_cap_cents ? (
                        <span className="ad-two is-wide">
                          <Meter value={r.spent_total_cents || 0} of={r.spend_cap_cents} />
                          <span className="muted">{money(r.spend_cap_cents, r.currency)}</span>
                        </span>
                      ) : (
                        'No limit'
                      ),
                  },
                ]}
              />
            </Panel>
          </>
        )}
      </Load>
      <Rules campaigns={rows} />
    </div>
  );
}
