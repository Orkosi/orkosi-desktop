/**
 * r2-acct-usage.jsx — Credits › Usage as a dashboard: the four figures of the period, credits and charges per day on a
 * continuous axis, where the month is heading (the balance at the window's pace), and where the credits went: by
 * kind of work as shares, by product, by teammate, by model and service. Every figure is the server's
 * (r2-acct-usage.js works out the shares and the days).
 * Routes: GET /credits/usage-breakdown?days, GET /billing/meter/debits?days.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Columns, Empty, Load, Meter, Panel, Skeleton, Stats, Table, Tabs, fmt, useLoad } from '../../kit.jsx';
import { count, credits, usd } from './_words.js';
import {
  creditsCellWords,
  dailySeries,
  headingWords,
  periodFigures,
  rangeWords,
  shareRows,
  shareWords,
  sourceShares,
} from './r2-acct-usage.js';
import './r2-acct.css';

const DAYS = ['7', '30', '90'].map((d) => ({ id: d, label: `${d} days` }));
const dayWords = (day) => fmt.date(day);

export function Usage() {
  const [days, setDays] = useState('30');
  const breakdown = useLoad(() => api.get('/credits/usage-breakdown', { days }), [days]);
  const meter = useLoad(() => api.get('/billing/meter/debits', { days }), [days]);
  return (
    <div className="ok-stack" data-testid="credits-usage">
      <Panel
        title="Credits used"
        hint={rangeWords(itemOf(breakdown.data), dayWords)}
        actions={<Tabs label="Days shown" value={days} onChange={setDays} items={DAYS} />}
      >
        <Load state={breakdown} skeleton={<Skeleton tiles={4} />}>
          {(body) => <Period data={itemOf(body) || {}} days={days} />}
        </Load>
      </Panel>
      <Panel title="Where the month is heading" hint="The balance against the pace of the days shown.">
        <Load state={meter} skeleton={<Skeleton tiles={3} />}>
          {(body) => <Heading data={itemOf(body) || {}} />}
        </Load>
      </Panel>
      <Load state={breakdown} skeleton={<Skeleton card />}>
        {(body) => <Breakdowns data={itemOf(body) || {}} />}
      </Load>
    </div>
  );
}

/** The four figures and the two charts of the period. */
function Period({ data, days }) {
  const series = dailySeries(data);
  const f = periodFigures(data, series);
  if (f.empty)
    return (
      <Empty icon="chart-column" title={`No credits used in the last ${days} days`}>
        What each day uses appears here once a task, a chat or a creative tool uses credits.
      </Empty>
    );
  return (
    <div className="ok-stack">
      <Stats
        items={[
          { label: 'Credits spent', value: count(f.spent), hint: f.cents !== null ? `worth ${usd(f.cents)}` : '' },
          { label: 'Charges', value: count(f.count), hint: 'each a debit of the ledger' },
          {
            label: 'Per active day',
            value: f.perActiveDay === null ? 'None yet' : count(f.perActiveDay),
            hint: f.activeDays ? `${count(f.activeDays)} ${f.activeDays === 1 ? 'day' : 'days'} with usage` : 'no day with usage',
          },
          { label: 'Days shown', value: count(series.length), hint: `${count(series.length - f.activeDays)} without a charge` },
        ]}
      />
      <Columns>
        <div className="ra-part">
          <h3>Credits used per day</h3>
          <Chart
            kind="bars"
            height={160}
            label="Credits used per day"
            series={[{ label: 'Credits', points: series.map((d) => ({ x: d.day, y: d.credits })) }]}
          />
        </div>
        <div className="ra-part">
          <h3>Charges per day</h3>
          <Chart
            kind="bars"
            height={160}
            label="Charges per day"
            format={(v) => fmt.num(v)}
            series={[{ label: 'Charges', points: series.map((d) => ({ x: d.day, y: d.count })) }]}
          />
        </div>
      </Columns>
    </div>
  );
}

/** The balance, the pace and the days it lasts, with the buckets of the meter as shares. */
function Heading({ data }) {
  const s = data.summary || {};
  const heading = headingWords(s);
  const shares = sourceShares(data.by_source);
  return (
    <div className="ra-heading" data-testid="credits-heading">
      <Stats
        items={[
          { label: 'Balance', value: count(s.balance_credits), hint: 'credits' },
          {
            label: `Pace, last ${count(s.window_days)} days`,
            value: Number(s.credits_per_day) > 0 ? `${count(s.credits_per_day)} a day` : 'None',
            hint:
              Number(s.spent_credits) > 0 ? `${credits(s.spent_credits)} in all${s.partial ? ', at least' : ''}` : 'nothing was charged',
          },
          { label: 'Balance lasts', value: heading.words, hint: heading.hint, tone: heading.tone },
        ]}
      />
      <div>
        <h3>By source</h3>
        {shares.length ? <Shares rows={shares} /> : <p className="muted ra-range">Nothing was charged in these days.</p>}
      </div>
    </div>
  );
}

/** Rows with a share bar each: the name, the credits with their share, the bar. */
export function Shares({ rows, markOf }) {
  return (
    <ul className="ra-shares">
      {rows.map((r) => (
        <li key={r.key} className={`ra-share ${r.pct === null ? 'is-back' : ''}`}>
          <span className="ra-share-name">
            {markOf?.(r)}
            <span title={r.name}>{r.name}</span>
          </span>
          <span className="ra-share-figure">
            {creditsCellWords(r.credits, count)}
            {r.pct === null ? '' : ` · ${shareWords(r.pct)}`}
          </span>
          {r.pct !== null && <Meter value={r.pct} of={100} tone="info" />}
        </li>
      ))}
    </ul>
  );
}

/** Where the credits went: by kind of work as shares, then by product, teammate, model and service as tables. */
function Breakdowns({ data }) {
  const cpd = data.credits_per_dollar;
  const kinds = shareRows(data.by_category, cpd, (r) => r.label || fmt.words(r.category));
  const products = shareRows(
    data.by_product,
    cpd,
    (r) =>
      r.product_name ||
      (r.customer_app_id !== null && r.customer_app_id !== undefined ? `Product ${r.customer_app_id}` : 'Not tied to one product'),
  );
  const people = shareRows(
    data.by_user,
    cpd,
    (r) => r.username || r.email || 'Unknown',
    (r) => (r.username && r.email ? r.email : null),
  );
  const models = shareRows(
    data.by_model,
    cpd,
    (r) => r.model_label || 'AI model',
    (r) => r.provider_label || null,
  );
  return (
    <div className="ra-grid">
      <Panel title="By kind of work" label="Credits by kind of work">
        {kinds.length ? <Shares rows={kinds} /> : <p className="ok-none muted">No usage by kind of work yet.</p>}
      </Panel>
      <Panel title="By product" flush label="Credits by product">
        <Part rows={products} first="Product" empty="No usage by product yet." />
      </Panel>
      <Panel title="By teammate" flush label="Credits by teammate">
        <Part rows={people} first="Teammate" empty="No usage by teammate yet." />
      </Panel>
      <Panel title="By model and service" flush label="Credits by model and service">
        <Part rows={models} first="Model or service" empty="No usage by model yet." />
      </Panel>
    </div>
  );
}

function Part({ rows, first, empty }) {
  return (
    <Table
      label={`Credits by ${first.toLowerCase()}`}
      rows={rows}
      keyOf={(r) => r.key}
      empty={empty}
      cols={[
        {
          key: 'name',
          label: first,
          render: (r) => (
            <span className="ra-model" title={r.name}>
              <span>
                {r.name}
                {r.sub && <span className="muted ra-sub">{r.sub}</span>}
              </span>
            </span>
          ),
        },
        { key: 'n', label: 'Requests', align: 'right', render: (r) => count(r.count) },
        { key: 'credits', label: 'Credits', align: 'right', render: (r) => creditsCellWords(r.credits, count) },
        { key: 'share', label: 'Share', align: 'right', render: (r) => (r.pct === null ? '' : shareWords(r.pct)) },
      ]}
    />
  );
}
