/**
 * r2-acct-ai.jsx — Credits › AI usage: what the model calls of the period used (the balance, the credits after
 * refunds, the calls and the average charge of one), usage by model as shares with the maker's mark, the credits of
 * each day, the latest calls; then where every credit went, by model and service and by service alone, with the line
 * of what refunds gave back. Prices are nowhere here: a call is charged by what it uses.
 * Routes: GET /billing/usage-dashboard?days, GET /billing/summary?days.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Empty, Icon, Load, Panel, Skeleton, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { markKeyOf } from '../../network-marks.js';
import { count, credits, usd } from './_words.js';
import { shareOfCharged, shareWords, viewTotals } from './r2-acct-usage.js';
import { Shares } from './r2-acct-usage.jsx';
import './r2-acct.css';

const DAYS = ['7', '30', '90'].map((d) => ({ id: d, label: `${d} days` }));

/** The maker's mark beside a model (when the app has it), a plain icon beside a kind of work. */
export function ModelMark({ model, vendor, work, refund = false }) {
  const id = String(vendor || '').toLowerCase();
  const icon = refund ? 'undo-2' : work || !model ? 'layers' : 'cpu';
  return model && markKeyOf(id) ? <NetworkMark id={id} size={14} /> : <Icon name={icon} size={13} />;
}

export function ModelName({ model, vendor, label, work, refund = false }) {
  return (
    <span className="ra-model">
      <ModelMark model={model} vendor={vendor} work={work} refund={refund} />
      <span>{label || model || 'AI model'}</span>
    </span>
  );
}

/** A credit figure with decimals kept while it is small: the average charge of one call. */
const small = (n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  return v >= 10 ? count(v) : v.toFixed(2);
};

export function AiUsage() {
  const [days, setDays] = useState('30');
  const dash = useLoad(() => api.get('/billing/usage-dashboard', { days }), [days]);
  const summary = useLoad(() => api.get('/billing/summary', { days }), [days]);
  return (
    <div className="ok-stack" data-testid="credits-ai">
      <Panel
        title="AI model calls"
        hint="Model calls only. Hosting, domains, e-mail and the other services are under Usage."
        actions={<Tabs label="Days shown" value={days} onChange={setDays} items={DAYS} />}
      >
        <Load state={dash} skeleton={<Skeleton tiles={4} />}>
          {(body) => <Dashboard data={itemOf(body) || {}} days={days} />}
        </Load>
      </Panel>
      <Load state={summary} skeleton={<Skeleton rows={4} cols={4} />}>
        {(body) => <WhereItWent data={itemOf(body) || {}} />}
      </Load>
    </div>
  );
}

function Dashboard({ data, days }) {
  const s = data.summary || {};
  const byModel = data.by_model || [];
  const daily = data.daily_usage || [];
  const recent = data.recent_calls || [];
  const calls = Number(s.total_calls) || 0;
  const charged = Number(s.charged_cents) || 0;
  if (calls === 0 && byModel.length === 0 && recent.length === 0)
    return (
      <Empty icon="sparkles" title={`No AI model call in the last ${days} days`}>
        Each model call a task, a chat or a creative tool makes appears here with what it was charged.
      </Empty>
    );
  const models = byModel
    .filter((g) => !g.refund)
    .map((g) => ({
      key: g.key || g.label,
      name: g.label || 'Other',
      credits: Number(g.credits) || 0,
      count: Number(g.calls) || 0,
      pct: charged > 0 ? Math.min(100, ((Number(g.total_cents) || 0) / charged) * 100) : null,
      group: g,
    }));
  const back = byModel.find((g) => g.refund);
  return (
    <div className="ok-stack">
      <Stats
        items={[
          { label: 'Credit balance', value: count(data.balance?.balance_credits), hint: 'credits' },
          {
            label: 'AI credits used',
            value: count(s.total_spend_credits),
            hint: Number(s.refunded_cents) > 0 ? 'after refunds' : `worth ${usd(s.total_spend_cents)}`,
          },
          { label: 'Model calls', value: count(calls), hint: `in ${count(days)} days` },
          {
            label: 'Average charge a call',
            value: calls > 0 ? small(s.avg_cost_per_call_credits) : 'None yet',
            hint: calls > 0 ? 'credits' : 'no call yet',
          },
        ]}
      />
      <div className="ra-heading">
        <div>
          <h3>Usage by model</h3>
          {models.length ? (
            <Shares rows={models} markOf={(r) => <ModelMark model={r.group.model} vendor={r.group.vendor} work={r.group.work} />} />
          ) : (
            <p className="ok-none muted">No model named yet.</p>
          )}
          {back && (
            <p className="muted ra-range">
              <Icon name="undo-2" size={12} /> {credits(-Number(back.credits || back.total_cents) || 0)} given back in {count(back.refunds)}{' '}
              {Number(back.refunds) === 1 ? 'refund' : 'refunds'}.
            </p>
          )}
        </div>
        <div>
          <h3>AI credits used per day</h3>
          <Chart
            kind="bars"
            height={150}
            label="AI credits used per day"
            series={[{ label: 'Credits', points: daily.map((d) => ({ x: d.date, y: d.spend_credits })) }]}
          />
        </div>
      </div>
      {recent.length > 0 && (
        <div className="ra-part">
          <h3>Latest model calls</h3>
          <Table
            label="Latest model calls"
            rows={recent.slice(0, 10)}
            keyOf={(_r, n) => n}
            cols={[
              {
                key: 'model',
                label: 'Model',
                render: (r) => <ModelName model={r.model} vendor={r.vendor} label={r.label} work={r.work} />,
              },
              { key: 'what', label: 'What for', render: (r) => r.description || '' },
              { key: 'credits', label: 'Charged', align: 'right', render: (r) => count(r.amount_credits) },
              {
                key: 'tokens',
                label: 'Tokens',
                align: 'right',
                render: (r) => count((Number(r.input_tokens) || 0) + (Number(r.output_tokens) || 0)),
              },
              { key: 'at', label: 'Time', render: (r) => fmt.time(r.created_at) },
            ]}
          />
        </div>
      )}
    </div>
  );
}

/** The ledger folded two ways: by model and service, and by service alone; refunds are one line of their own. */
function WhereItWent({ data }) {
  const period = Number(data.ledger_period_days) || 30;
  const models = data.cost_breakdown || [];
  const services = data.credit_spend_by_category || [];
  if (!models.length && !services.length)
    return (
      <Panel title="Where the credits went">
        <Empty icon="receipt" title="No charge in these days">
          Where your credits went, by AI model and by service, appears here once a task or a chat has run.
        </Empty>
      </Panel>
    );
  return (
    <>
      <View
        title={`By model and service, last ${period} days`}
        rows={models}
        first="Model or service"
        countOf={(r) => r.requests}
        nameOf={(r) => <ModelName model={r.model} vendor={r.vendor} label={r.label} refund={Boolean(r.refund)} />}
      />
      <View
        title={`By service, types together, last ${period} days`}
        rows={services}
        first="Service"
        countOf={(r) => r.count}
        nameOf={(r) => r.label || fmt.words(r.category)}
      />
    </>
  );
}

function View({ title, rows, first, countOf, nameOf }) {
  const totals = viewTotals(rows);
  return (
    <Panel flush title={title} hint={`${totals.hasRefunds ? 'After refunds, ' : 'In all, '}${credits(totals.netCents)}.`}>
      <Table
        label={title}
        rows={rows}
        keyOf={(r, n) => r.key || r.category || `${r.service}-${r.provider}-${n}`}
        cols={[
          { key: 'name', label: first, render: nameOf },
          {
            key: 'n',
            label: 'Charges',
            align: 'right',
            render: (r) => (r.refund ? `${count(r.refunds)} ${Number(r.refunds) === 1 ? 'refund' : 'refunds'}` : count(countOf(r))),
          },
          {
            key: 'used',
            label: 'Used',
            align: 'right',
            render: (r) => (r.refund ? `${count(-Number(r.total_cents))} returned` : count(r.total_cents)),
          },
          {
            key: 'share',
            label: 'Of what was charged',
            align: 'right',
            render: (r) => {
              const pct = shareOfCharged(r, totals.chargedCents);
              return pct === null ? '' : shareWords(pct);
            },
          },
        ]}
      />
    </Panel>
  );
}
