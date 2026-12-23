/**
 * _results-business.jsx — the month of the Results tab: what came in beside what the ads cost, in one sentence
 * first, then four figures against the same days of the month before, the goals with where the month stands and
 * where it ends at this pace, the days, and where the ads spent.
 *
 *   GET /api/marketing/ads/business?product&month        PUT /api/marketing/ads/business/goals?product
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Chart, Empty, Field, Icon, Load, Meter, Modal, Panel, Skeleton, useAct, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Amount, isSet, money, networkWords, roundMoney, toCents, toText } from './_parts.jsx';
import {
  GOAL_FIELDS,
  comparedText,
  goalRows,
  hasNumbers,
  monthLabel,
  networkRows,
  noticesOf,
  periodText,
  summaryOf,
  tilesOf,
} from './_results-model.js';

function Goals({ goals, currency, onClose, onSaved }) {
  const { product } = useOrkosi();
  const cur = goals?.currency || currency || 'USD';
  const [form, setForm] = useState({
    revenue_cents: toText(goals?.revenue_cents),
    ad_spend_cents: toText(goals?.ad_spend_cents),
    return_ratio: isSet(goals?.return_ratio) ? String(goals.return_ratio) : '',
    cost_per_customer_cents: toText(goals?.cost_per_customer_cents),
  });
  const { run, busy } = useAct();
  const save = async () => {
    const body = {
      currency: cur,
      revenue_cents: toCents(form.revenue_cents) || null,
      ad_spend_cents: toCents(form.ad_spend_cents) || null,
      return_ratio: Number(form.return_ratio) || null,
      cost_per_customer_cents: toCents(form.cost_per_customer_cents) || null,
    };
    if (!(await run(() => api.put('/marketing/ads/business/goals', body, { product: product.slug }), 'Goals saved.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal
      title="Goals for each month"
      hint="Leave one empty when you have none. A goal changes no campaign."
      onClose={onClose}
      onSubmit={save}
      busy={busy}
    >
      {GOAL_FIELDS.map((f) => (
        <Field
          key={f.id}
          label={f.money ? f.label : 'Return'}
          hint={f.money ? `${f.bound}.` : 'At least. 3 means three times what the ads cost.'}
        >
          {f.money ? (
            <Amount value={form[f.id]} currency={cur} label={f.label} onChange={(v) => setForm({ ...form, [f.id]: v })} />
          ) : (
            <input
              className="input"
              type="number"
              min={0}
              step="0.1"
              value={form[f.id]}
              onChange={(e) => setForm({ ...form, [f.id]: e.target.value })}
            />
          )}
        </Field>
      ))}
    </Modal>
  );
}

/** A figure's change against the days before. */
function Delta({ value }) {
  if (value === null || value === undefined) return null;
  const up = value > 0;
  return (
    <span className={`adb-delta ${up ? 'is-up' : value < 0 ? 'is-down' : ''}`}>
      {value !== 0 && <Icon name={up ? 'trending-up' : 'trending-down'} size={12} />}
      {up ? '+' : ''}
      {value}%
    </span>
  );
}

function Tiles({ tiles }) {
  return (
    <div className="ok-stats">
      {tiles.map((t) => (
        <div key={t.id} className="ok-stat" data-tile={t.id}>
          <span className="ok-stat-label">{t.label}</span>
          <strong>{t.value}</strong>
          <span className="adb-sub">
            {t.sub && <span className="muted">{t.sub}</span>}
            <Delta value={t.delta} />
          </span>
        </div>
      ))}
    </div>
  );
}

function GoalRows({ data, onEdit }) {
  const rows = goalRows(data, money);
  return (
    <Panel
      title="Goals"
      hint={rows.length ? 'Where the month stands against what you asked of it.' : 'No goal is set for this product.'}
      actions={
        <button type="button" className="btn btn-sm" onClick={onEdit}>
          <Icon name="target" /> {rows.length ? 'Change the goals' : 'Set goals'}
        </button>
      }
    >
      {rows.length > 0 && (
        <div className="adb-goals">
          {rows.map((r) => (
            <div key={r.id} className="adb-goal" data-goal={r.id}>
              <div className="adb-goal-head">
                <span>{r.label}</span>
                <Badge tone={r.standing[0]}>{r.standing[1]}</Badge>
              </div>
              {r.pct !== null && <Meter value={Math.min(100, r.pct)} of={100} tone={r.over ? 'warn' : 'ok'} />}
              <span className="muted">
                {r.pct !== null && `${r.now} now. `}Goal: {r.target.toLowerCase()}. {r.pace}
              </span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

function Networks({ data }) {
  const rows = networkRows(data, money);
  if (rows.length < 2) return null;
  return (
    <Panel title="Where the ads spent">
      <div className="adb-shares">
        {rows.map((r) => (
          <div key={r.id} className="adb-share">
            <span>
              <NetworkMark id={r.id} size={16} />
              <span>{networkWords(r.id)}</span>
            </span>
            <Meter value={r.share} of={100} tone="ok" />
            <span>{r.amount}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export default function Business() {
  const { product, go } = useOrkosi();
  const [month, setMonth] = useState('');
  const [editing, setEditing] = useState(false);
  const read = useLoad(
    () => api.get('/marketing/ads/business', { product: product.slug, ...(month ? { month } : {}) }),
    [product.slug, month],
  );
  const data = read.data;
  const months = [...new Set([data?.month, ...(Array.isArray(data?.months) ? data.months : [])].filter(Boolean))];
  return (
    <>
      {editing && data && (
        <Goals goals={data.goals} currency={data.currency} onClose={() => setEditing(false)} onSaved={() => read.reload(true)} />
      )}
      <Panel
        title={data ? periodText(data) : 'This month'}
        hint="What came in beside what the ads cost. The return sets all of one against all of the other: it never claims which sale an ad caused."
        actions={
          <>
            {months.length > 0 && (
              <select className="input select select-sm" aria-label="Month" value={data.month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                  </option>
                ))}
              </select>
            )}
          </>
        }
      >
        <Load
          state={read}
          skeleton={
            <div className="ok-stack">
              <Skeleton lines={1} />
              <Skeleton tiles={4} />
            </div>
          }
        >
          {(b) => {
            const cur = b.currency;
            const notices = noticesOf(b, money);
            const summary = summaryOf(b, money);
            const tiles = tilesOf(b, money);
            const compared = comparedText(b);
            if (!hasNumbers(b))
              return (
                <Empty
                  icon="banknote"
                  title={`Nothing on record for ${monthLabel(b.month)}`}
                  action={
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditing(true)}>
                      <Icon name="target" /> Set goals
                    </button>
                  }
                >
                  {b.revenue ? 'No payment came in and no ad spend was reported' : 'No ad spend was reported'} for this product in the
                  month. Set goals now and the month is measured against them as soon as there is something to count.
                </Empty>
              );
            return (
              <div className="ok-stack">
                <div>
                  <p className="adb-summary">{summary || `${periodText(b)}.`}</p>
                  {compared && tiles.some((t) => t.delta !== null) && <span className="muted">Changes are against {compared}.</span>}
                </div>
                {notices.length > 0 && (
                  <ul className="adb-notes">
                    {notices.map((n) => (
                      <li key={n.id} data-notice={n.id}>
                        <Icon name="info" size={14} />
                        <span>{n.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Tiles tiles={tiles} />
                {!b.revenue && (
                  <p className="muted">
                    Connect the payments of {product.name} to see what the ads bring back.{' '}
                    <button type="button" className="btn btn-sm" onClick={() => go('payments')}>
                      Payments
                    </button>
                  </p>
                )}
                {b.daily?.length > 1 && b.daily.some((d) => Number(d.spend_cents) > 0 || Number(d.revenue_cents) > 0) && (
                  <Chart
                    label="Earned and spent by day"
                    format={(v) => roundMoney(v, cur)}
                    series={[
                      ...(b.revenue ? [{ label: 'Earned', points: b.daily.map((d) => ({ x: d.date, y: d.revenue_cents })) }] : []),
                      { label: 'Spent on ads', points: b.daily.map((d) => ({ x: d.date, y: d.spend_cents })) },
                    ]}
                  />
                )}
              </div>
            );
          }}
        </Load>
      </Panel>
      {data && hasNumbers(data) && (
        <>
          <GoalRows data={data} onEdit={() => setEditing(true)} />
          <Networks data={data} />
          {data.revenue && (
            <p className="muted adb-how">
              What came in is every payment on the product&rsquo;s own payment account, refunds taken off.
              {data.new_customer_lookback_days
                ? ` A new customer is a payer with no earlier payment in the ${data.new_customer_lookback_days} days before.`
                : ''}
            </p>
          )}
        </>
      )}
    </>
  );
}
