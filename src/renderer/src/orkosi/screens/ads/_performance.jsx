import { useState, useMemo, useRef } from 'react';
import { useOrkosi } from '../../context.js';
import { api } from '../../api.js';
import { Load, Panel, Tabs, Empty, Picture, useLoad, Badge } from '../../kit.jsx';
import { rangeOf } from './_budget-model.js';
import { explore, measures, formatted, historyOf, currenciesOf } from './_performance-model.js';
import './ads-performance.css';

const kinds = { creatives: 'Creatives', icps: 'ICPs', tests: 'Marketing tests', campaigns: 'Campaigns', accounts: 'Accounts' };
const labelOf = (item) => item.name || item.headline || 'Untitled';
const dateLabel = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function History({ days, currency, interval }) {
  const [cursor, setCursor] = useState(null);
  const covered = days.filter((day) => day.metric?.value != null);
  if (!covered.length)
    return <Empty title="No values at this interval">Try a shorter interval. Missing values are never counted as zero.</Empty>;
  const max = Math.max(0.01, ...covered.map((d) => d.metric.value));
  const index = cursor ?? days.indexOf(covered.at(-1));
  const selected = days[index];
  const period = selected.date === selected.end ? selected.date : selected.date + ' – ' + selected.end;
  const tick = (value) => formatted({ ...covered[0].metric, value }, currency);
  const ticks = Math.min(days.length, 5);
  const width = Math.min(8, days.length * 0.8);
  return (
    <div className="ap-history">
      <div className="ap-line">
        <strong>
          {period} · {formatted(selected.metric, currency)}
        </strong>
        {selected.partial && <Badge tone="warn">May be partial</Badge>}
        <span className="muted">
          {covered.length} of {days.length} {interval.toLowerCase()}
          {days.length === 1 ? '' : 's'} reported
        </span>
      </div>
      <div className="ap-graph">
        <div className="ap-ticks">
          {[max, max / 2, 0].map((v) => (
            <span key={v}>{tick(v)}</span>
          ))}
        </div>
        <div className="ap-plot">
          <svg viewBox={`0 0 ${days.length * 10} 110`} preserveAspectRatio="none" aria-hidden="true">
            {[5, 55, 105].map((y) => (
              <line key={y} x1={0} x2={days.length * 10} y1={y} y2={y} stroke="var(--border)" />
            ))}
            {days.map((day, i) => {
              const value = day.metric?.value;
              const height = value == null ? 0 : Math.max(1.5, (100 * value) / max);
              return (
                <g key={day.date}>
                  {i === index && <rect x={i * 10} y="0" width="10" height="110" fill="var(--active)" />}
                  {value != null && (
                    <rect
                      x={10 * i + 5 - width / 2}
                      width={width}
                      y={105 - height}
                      height={height}
                      fill={day.partial ? 'var(--warn)' : 'var(--link)'}
                      opacity={i === index ? 1 : 0.72}
                    />
                  )}
                </g>
              );
            })}
          </svg>
          <input
            aria-label="Inspect day"
            aria-valuetext={period + ' ' + formatted(selected.metric, currency)}
            type="range"
            min="0"
            max={days.length - 1}
            value={index}
            onChange={(e) => setCursor(+e.target.value)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setCursor(Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - rect.left) * days.length) / rect.width))));
            }}
          />
        </div>
        <div className="ap-axis">
          {Array.from({ length: ticks }, (_, i) => {
            const index = Math.round((i * (days.length - 1)) / Math.max(ticks - 1, 1));
            const date = days[index].date;
            return (
              <span key={date} style={{ left: ((index + 0.5) * 100) / days.length + '%' }}>
                {dateLabel(date)}
                {days[0].date.slice(0, 4) !== days.at(-1).date.slice(0, 4) ? ' ' + date.slice(0, 4) : ''}
              </span>
            );
          })}
        </div>
      </div>
      <span className="muted">
        Gaps are unreported ·{' '}
        <span className="ap-warn">
          <i className="ap-key" /> May be partial
        </span>
      </span>
    </div>
  );
}
function Summary({ item, range, currency, today, onBack }) {
  const [chosen, setChosen] = useState('Spend');
  const values = useMemo(() => measures(item.rows, currency), [item, currency]);
  const [interval, setIntervalName] = useState('Day');
  const history = useMemo(
    () => historyOf(item.rows, currency, interval, range.from, range.to, today),
    [item.rows, currency, interval, range, today],
  );
  const available = Object.keys(values).filter((key) => values[key].value != null || history.some((day) => day.values[key]?.value != null));
  const metric = available.includes(chosen) ? chosen : available[0];
  const days = history.map((day) => ({ ...day, metric: day.values[metric] }));
  const featured = ['Spend', 'Impressions', 'CTR', 'CPC', 'CPL', 'CAC', 'ROAS', ...available]
    .filter((k, i, list) => available.includes(k) && list.indexOf(k) === i)
    .slice(0, 6);
  if (metric && !featured.includes(metric)) featured.splice(5, 1, metric);
  return (
    <Panel
      title={item.name || item.headline || 'Overview'}
      hint={[item.source, item.status, item.summary, item.goal, item.winner && 'Winner ' + item.winner, item.primary_text]
        .filter(Boolean)
        .join(' · ')}
      actions={
        onBack && (
          <button className="btn" onClick={onBack}>
            Back to overview
          </button>
        )
      }
    >
      {!metric ? (
        <Empty title="No measurements in this range">
          Choose another period or inspect the list below. An ad can be in the library without any delivery.
        </Empty>
      ) : (
        <>
          <div className="ap-tiles">
            {featured.map((key) => (
              <button key={key} aria-pressed={metric === key} title={values[key].hint} onClick={() => setChosen(key)}>
                {key}
                <strong>{formatted(values[key], currency)}</strong>
              </button>
            ))}
          </div>
          <div className="ap-line">
            <select className="input" aria-label="Chart metric" value={metric} onChange={(e) => setChosen(e.target.value)}>
              {available.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <Tabs
              label="Interval"
              value={interval}
              onChange={setIntervalName}
              items={['Day', 'Week', 'Month'].map((id) => ({ id, label: id }))}
            />
            <span className="muted">{values[metric].hint || metric + ' by ' + interval.toLowerCase()}</span>
          </div>
          <History key={metric + range.from + range.to + interval} days={days} currency={currency} interval={interval} />
          <div className="ap-all">
            {available
              .filter((k) => k.startsWith('Free signups') || k.startsWith('First paying customers'))
              .map((key) => (
                <button key={key} aria-pressed={metric === key} onClick={() => setChosen(key)}>
                  {key}
                  <strong>{formatted(values[key], currency)}</strong>
                </button>
              ))}
          </div>
          <details>
            <summary>All metrics ({available.length})</summary>
            <div className="ap-all">
              {available.map((key) => (
                <button key={key} title={values[key].hint} onClick={() => setChosen(key)}>
                  {key}
                  <strong>{formatted(values[key], currency)}</strong>
                </button>
              ))}
            </div>
          </details>
        </>
      )}
    </Panel>
  );
}

function Breakdown({ groups, select, currency }) {
  const { products } = useOrkosi();
  const [kind, setKind] = useState('creatives');
  const [search, setSearch] = useState('');
  const items = [...groups[kind].values()].filter((item) =>
    [item.name, item.headline, item.source, item.provider].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const columns = ['Spend', 'Impressions', 'Clicks', 'CTR', 'CPC', 'CPL', 'CAC', 'ROAS'];
  return (
    <Panel
      title="Breakdown"
      actions={
        <input
          className="input"
          type="search"
          aria-label="Find in breakdown"
          placeholder="Find in list"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      }
    >
      <Tabs
        label="Break down by"
        items={Object.entries(kinds).map(([id, label]) => ({ id, label, count: groups[id].size }))}
        value={kind}
        onChange={(id) => {
          setKind(id);
          setSearch('');
        }}
      />
      <p className="muted">
        {
          {
            creatives: 'Only ads linked to a creative count here. Campaign-only spend stays in the overview.',
            icps: 'Profiles use ad set reports first. Campaign totals apply only when no ad set overrides the campaign profile.',
            tests: 'Named campaign tests use campaign reports. Variants use linked ads. Visitor counts cover the full test.',
            campaigns: 'Campaign reports include spend without creative detail.',
            accounts: 'Each ad account includes only its linked campaign reports.',
          }[kind]
        }
      </p>
      {!items.length ? (
        <Empty title={search ? 'No matches' : 'Nothing here yet'} />
      ) : (
        <div className="ap-table">
          <table>
            <thead>
              <tr>
                <th>{kinds[kind]}</th>
                {columns.map((k) => (
                  <th key={k}>{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const values = measures(item.rows, currency);
                const product = products.find((p) => p.slug === item.product_slug);
                return (
                  <tr key={item.id}>
                    <td>
                      <button onClick={() => select(kind, item.id)}>
                        {item.image_url && <Picture src={item.image_url} size={36} />}
                        <span>
                          <strong>{labelOf(item)}</strong>
                          <small>
                            {[product?.name, item.provider, item.source, item.status, !item.rows.length && 'No reports']
                              .filter(Boolean)
                              .join(' · ')
                              .replaceAll('_', ' ')}
                          </small>
                        </span>
                      </button>
                    </td>
                    {columns.map((k) => (
                      <td key={k}>{formatted(values[k], currency)}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Coverage({ data, groups }) {
  const reports = data.hydration?.campaigns;
  if (!reports?.length) return null;
  const partial = reports.some((r) => r.covered_days < r.spend_days || ['failed', 'deferred', 'partial', 'unavailable'].includes(r.status));
  const labels = {
    stored: 'Saved',
    live: 'Read from Meta',
    cached: 'Recent Meta report',
    partial: 'Partial',
    failed: 'Read failed',
    deferred: 'Pending',
    unavailable: 'Unavailable',
  };
  return (
    <details>
      <summary>
        <Badge tone={partial ? 'warn' : 'ok'}>{partial ? 'Partial coverage' : 'Covered'}</Badge> Meta ad history · {reports.length}{' '}
        {reports.length === 1 ? 'campaign' : 'campaigns'}
      </summary>
      <p className="muted">Days with ad details out of days with spend across the report. An ad may have no linked creative.</p>
      {reports.map((r) => (
        <p key={r.campaign_id}>
          <strong>{groups.campaigns.get(r.campaign_id)?.name || 'Campaign'}</strong> · {labels[r.status] || 'Unknown'} · {r.covered_days} of{' '}
          {r.spend_days} days
        </p>
      ))}
    </details>
  );
}
function Report({ data, scope, range, today, readLive }) {
  const { product } = useOrkosi();
  const [focus, setFocus] = useState(null);
  const [selected, setSelected] = useState('');
  const top = useRef(null);
  const { overview, groups, campaignOnly, incomplete } = useMemo(() => explore(data, range.from, range.to), [data, range]);
  const parent = focus && groups[focus.kind].get(focus.id);
  const detail = parent?.variants?.find((v) => v.id === focus.variant) || parent;
  const item = detail || {
    ...overview,
    name: scope === 'account' ? 'Whole account' : scope === 'unassigned' ? 'Unassigned campaigns' : product.name,
  };
  const itemCurrencies = currenciesOf(item.rows);
  const currencies = itemCurrencies.length ? itemCurrencies : currenciesOf(overview.rows);
  const currency = currencies.includes(selected) ? selected : currencies[0];
  const withoutCreative = measures(campaignOnly, currency).Spend;
  const select = (kind, id, variant) => {
    setFocus(kind ? { kind, id, variant } : null);
    top.current.scrollIntoView({ block: 'start' });
  };
  return (
    <>
      <div ref={top} className="ap-line">
        {currencies.length > 1 && (
          <select
            className="input"
            aria-label="Reporting currency"
            value={currency || ''}
            onChange={(e) => setSelected(e.target.value || null)}
          >
            {currencies.map((c) => (
              <option key={c || ''} value={c || ''}>
                {c || 'Unknown currency'}
              </option>
            ))}
          </select>
        )}
        <span className="muted">
          Reported totals only · A dash means unavailable.{' '}
          {scope !== 'product' ? 'Choose a product for signup and customer data.' : 'Acquisition costs use only linked paid events.'}
        </span>
      </div>
      {data.campaigns.some((c) => c.provider === 'meta' && c.account_id && !c.deleted_at) && (
        <div className="ap-line">
          <select
            className="input"
            aria-label="Read Meta campaign"
            value=""
            disabled={Date.parse(range.to) - Date.parse(range.from) >= 90 * 86400000}
            onChange={(e) => readLive({ live_campaign: e.target.value, ...range })}
          >
            <option disabled value="">
              Read from Meta…
            </option>
            {data.campaigns
              .filter((c) => c.provider === 'meta' && c.account_id && !c.deleted_at)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <span className="muted">Read one connected campaign for up to 90 days. Saved history stays unchanged.</span>
        </div>
      )}
      {!detail && withoutCreative.value != null && (
        <div className="ap-warn">
          Partial creative coverage · {formatted(withoutCreative, currency)} of spend comes from campaign days without linked creative
          reports.
        </div>
      )}
      {!detail && incomplete.some((row) => row.currency === currency) && (
        <div className="ap-warn">Partial creative coverage · Linked spend differs from campaign totals on some days.</div>
      )}
      <Coverage data={data} groups={groups} />
      {[...new Set([...data.warnings, ...(!data.acquisition && data.acquisition_reason ? [data.acquisition_reason] : [])])].map((w) => (
        <div className="ap-warn" key={w}>
          {w}
        </div>
      ))}
      <Summary
        key={JSON.stringify([focus, currency])}
        item={item}
        currency={currency}
        range={range}
        today={today}
        onBack={detail ? () => select() : null}
      />
      {!!parent?.variants?.length && (
        <Panel
          title={labelOf(parent) + ' · variants'}
          hint="Visitors and conversions cover the full test. Choose a variant for its linked ad history."
        >
          <div className="ap-all">
            {parent.variants.map((v) => (
              <button key={v.id} aria-pressed={v === detail} onClick={() => select('tests', parent.id, v.id)}>
                {labelOf(v)}
                <strong>
                  {v.visitors ?? '—'} visitors · {v.conversions ?? '—'} conversions
                </strong>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <Breakdown groups={groups} select={select} currency={currency} />
    </>
  );
}

export default function PerformanceTab() {
  const { product } = useOrkosi();
  const [scope, setScope] = useState('product');
  const [range, setRange] = useState(() => rangeOf(30));
  const [live, setLive] = useState(null);
  const today = rangeOf(1).to;
  const read = useLoad(
    () => api.get('/marketing/ads/explorer', { ...(scope === 'product' ? { product: product.slug } : { [scope]: 1 }), ...live }),
    [product.slug, scope, live],
  );
  const valid = range.from && range.from <= range.to && range.to <= today && range.from >= '2000-01-01';
  return (
    <div className="ok-stack ap">
      <div className="ap-line">
        <select
          aria-label="Performance scope"
          className="input"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setLive(null);
          }}
        >
          <option value="product">{product.name}</option>
          {(read.data?.can_unassign || scope !== 'product') && (
            <>
              <option value="account">Whole account</option>
              <option value="unassigned">Unassigned campaigns</option>
            </>
          )}
        </select>
        {[7, 30, 90].map((n) => (
          <button
            className="btn"
            key={n}
            aria-pressed={range.from === rangeOf(n).from && range.to === today}
            onClick={() => setRange(rangeOf(n))}
          >
            {n} days
          </button>
        ))}
        <button
          className="btn"
          disabled={!read.data?.rows.length}
          onClick={() => setRange({ from: read.data.rows.reduce((min, r) => (r.date < min ? r.date : min), today), to: today })}
        >
          All history
        </button>
        {['from', 'to'].map((key) => (
          <input
            key={key}
            aria-label={key === 'from' ? 'Start date' : 'End date'}
            className="input"
            type="date"
            min="2000-01-01"
            max={today}
            value={range[key]}
            onChange={(e) => setRange({ ...range, [key]: e.target.value })}
          />
        ))}
        <button className="btn" disabled={read.loading} onClick={() => read.reload()}>
          Refresh
        </button>
      </div>
      {live && (
        <button className="btn" onClick={() => setLive(null)}>
          Return to saved history
        </button>
      )}
      {valid ? (
        <Load state={read}>
          {(data) => <Report readLive={setLive} key={scope} data={data} scope={scope} range={range} today={today} />}
        </Load>
      ) : (
        <div role="alert">Choose a valid date range ending today or earlier.</div>
      )}
    </div>
  );
}
