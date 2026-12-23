/**
 * _results.jsx — the Results tab of Ads: what the business earned beside what the ads cost, month by month, the
 * goals set for it, and which creatives bring the results.
 *
 *   GET /api/marketing/ads/business?product&month        revenue (the product's own payments), spend, return, goals
 *   PUT /api/marketing/ads/business/goals?product        the whole set; empty is "not set"
 *   GET /api/marketing/ads/creatives/insights?product    the creatives by what they cost and brought
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Field, Icon, Load, Meter, Modal, Panel, Stats, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Amount, count, isSet, money, networkWords, roundMoney, toCents, toText } from './_parts.jsx';

const monthWords = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

function Goals({ goals, currency, onClose, onSaved }) {
  const { product } = useOrkosi();
  const cur = goals?.currency || currency || 'USD';
  const [form, setForm] = useState({
    revenue: toText(goals?.revenue_cents),
    spend: toText(goals?.ad_spend_cents),
    ratio: isSet(goals?.return_ratio) ? String(goals.return_ratio) : '',
    customer: toText(goals?.cost_per_customer_cents),
  });
  const { run, busy } = useAct();
  const save = async () => {
    const body = {
      currency: cur,
      revenue_cents: toCents(form.revenue) || null,
      ad_spend_cents: toCents(form.spend) || null,
      return_ratio: Number(form.ratio) || null,
      cost_per_customer_cents: toCents(form.customer) || null,
    };
    if (!(await run(() => api.put('/marketing/ads/business/goals', body, { product: product.slug }), 'Goals saved.'))) return;
    onSaved();
    onClose();
  };
  const amount = (key, label, hint) => (
    <Field label={label} hint={hint}>
      <Amount value={form[key]} currency={cur} label={label} onChange={(v) => setForm({ ...form, [key]: v })} />
    </Field>
  );
  return (
    <Modal
      title="Goals for each month"
      hint="Leave one empty when you have none. A goal changes no campaign."
      onClose={onClose}
      onSubmit={save}
      busy={busy}
    >
      {amount('revenue', 'Earn')}
      {amount('spend', 'Spend on ads', 'At most.')}
      <Field label="Earn for each unit spent" hint="3 means three times what the ads cost.">
        <input
          className="input"
          type="number"
          min={0}
          step="0.1"
          value={form.ratio}
          onChange={(e) => setForm({ ...form, ratio: e.target.value })}
        />
      </Field>
      {amount('customer', 'Pay for a new customer', 'At most.')}
    </Modal>
  );
}

function Creatives({ slug }) {
  const read = useLoad(() => api.get('/marketing/ads/creatives/insights', { product: slug }), [slug]);
  return (
    <Panel title="Which creatives bring results" hint="The last 30 days, the most spent first." flush>
      <Load
        state={read}
        isEmpty={(b) => !b?.creatives?.length}
        empty={<p className="ok-none muted">No creative has spent anything yet.</p>}
      >
        {(body) => (
          <>
            <Table
              label="Creatives by result"
              rows={body.creatives}
              cols={[
                {
                  key: 'name',
                  label: 'Creative',
                  render: (c) => (
                    <span className="ad-inline">
                      {c.headline || c.name}
                      {String(c.id) === String(body.best_id) && <Badge tone="ok">Make more of this</Badge>}
                      {c.fatigue?.state === 'fatigued' && <Badge tone="warn">People are tired of it</Badge>}
                    </span>
                  ),
                },
                { key: 'spend_cents', label: 'Spent', align: 'right', render: (c) => money(c.spend_cents, c.currency || body.currency) },
                { key: 'results', label: 'Results', align: 'right', render: (c) => count(c.results) },
                {
                  key: 'cost',
                  label: 'Each result',
                  align: 'right',
                  render: (c) => money(c.cost_per_result_cents, c.currency || body.currency),
                },
                { key: 'ctr', label: 'Clicked when shown', align: 'right', render: (c) => fmt.pct(c.ctr, true) },
              ]}
            />
            {(body.groups || []).map((g) => (
              <Table
                key={g.attribute}
                label={g.label}
                rows={g.values}
                keyOf={(v) => v.value}
                cols={[
                  { key: 'value', label: g.label, render: (v) => fmt.words(v.value) },
                  { key: 'spend_share_pct', label: 'Of the money', align: 'right', render: (v) => fmt.pct(v.spend_share_pct, true) },
                  { key: 'result_share_pct', label: 'Of the results', align: 'right', render: (v) => fmt.pct(v.result_share_pct, true) },
                ]}
              />
            ))}
          </>
        )}
      </Load>
    </Panel>
  );
}

export default function ResultsTab() {
  const { product, go } = useOrkosi();
  const [month, setMonth] = useState('');
  const [editing, setEditing] = useState(false);
  const read = useLoad(
    () => api.get('/marketing/ads/business', { product: product.slug, ...(month ? { month } : {}) }),
    [product.slug, month],
  );
  return (
    <div className="ok-stack">
      <Load state={read}>
        {(b) => {
          const { spend = {}, revenue, blended = {}, goals = {} } = b;
          const cur = b.currency;
          const goalCur = goals.currency || cur;
          const bars = [
            ['Earned', revenue?.cents, goals.revenue_cents, 'ok'],
            ['Spent on ads', spend.cents, goals.ad_spend_cents, undefined],
          ].filter(([, , goal]) => goal);
          return (
            <>
              {editing && <Goals goals={goals} currency={cur} onClose={() => setEditing(false)} onSaved={() => read.reload(true)} />}
              <Panel
                title={monthWords(b.month)}
                actions={
                  <>
                    <select
                      className="input select select-sm"
                      aria-label="Month"
                      value={b.month}
                      onChange={(e) => setMonth(e.target.value)}
                    >
                      {[...new Set([b.month, ...(Array.isArray(b.months) ? b.months : [])])].map((m) => (
                        <option key={m} value={m}>
                          {monthWords(m)}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
                      <Icon name="target" /> Goals
                    </button>
                  </>
                }
              >
                <Stats
                  items={[
                    {
                      label: 'Earned',
                      value: revenue ? money(revenue.cents, revenue.currency || cur) : 'Not known',
                      hint: revenue ? `${count(revenue.payments)} payments` : 'No payments are connected.',
                    },
                    { label: 'Spent on ads', value: money(spend.cents ?? 0, cur) },
                    { label: 'Earned for each unit spent', value: isSet(blended.return_ratio) ? `${blended.return_ratio}x` : 'Not known' },
                    { label: 'A new customer cost', value: money(blended.cost_per_new_customer_cents, cur) || 'Not known' },
                  ]}
                />
                {!revenue && (
                  <p className="muted">
                    Connect the payments of {product.name} to see what the ads bring back.{' '}
                    <button type="button" className="btn btn-sm" onClick={() => go('payments')}>
                      Payments
                    </button>
                  </p>
                )}
                {bars.length > 0 && (
                  <div className="ad-goals">
                    {bars.map(([label, now, goal, tone]) => (
                      <div key={label}>
                        <span>{label}</span>
                        <Meter value={now || 0} of={goal} tone={tone} />
                        <span className="muted">
                          {money(now || 0, goalCur)} of {money(goal, goalCur)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {b.daily?.length > 1 && (
                  <Chart
                    label="Earned and spent by day"
                    format={(v) => roundMoney(v, cur)}
                    series={[
                      { label: 'Earned', points: b.daily.map((d) => ({ x: d.date, y: d.revenue_cents })) },
                      { label: 'Spent on ads', points: b.daily.map((d) => ({ x: d.date, y: d.spend_cents })) },
                    ]}
                  />
                )}
              </Panel>
              {spend.by_network?.length > 0 && (
                <Panel title="Spent by network" flush>
                  <Table
                    label="Spent by network"
                    rows={spend.by_network}
                    keyOf={(n) => n.network || n.provider}
                    cols={[
                      { key: 'network', label: 'Network', render: (n) => networkWords(n.network || n.provider) },
                      { key: 'cents', label: 'Spent', align: 'right', render: (n) => money(n.cents ?? n.spend_cents, n.currency || cur) },
                    ]}
                  />
                </Panel>
              )}
            </>
          );
        }}
      </Load>
      <Creatives slug={product.slug} />
    </div>
  );
}
