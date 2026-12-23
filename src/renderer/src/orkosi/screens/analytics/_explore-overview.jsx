/**
 * _explore-overview.jsx — Explore › Overview: one question about the visits (period, comparison, filters) and its
 * answer: the measures with their change, the chosen measure over time, what the visits are grouped by, the goals and
 * the funnels. Pressing a row anywhere adds it to the filters, so the whole page is about it.
 *
 *   GET /api/customer-apps/:appId/insights/stats/overview      totals, change, series
 *   GET /api/customer-apps/:appId/insights/stats/definitions   goals, funnels, saved segments
 *   GET /api/customer-apps/:appId/insights/stats/properties    the custom properties the site's events carry
 *   (the lists: _breakdown.jsx; goals: _goals.jsx; funnels: _funnels.jsx; filters: _filters.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Columns, Empty, Load, Panel, Skeleton, useLoad } from '../../kit.jsx';
import { Change, Choose, SaveCsv } from './_parts.jsx';
import { Plot } from './_plot.jsx';
import { Breakdown } from './_breakdown.jsx';
import { Filters } from './_filters.jsx';
import { Funnels } from './_funnels.jsx';
import { Goals } from './_goals.jsx';
import {
  COMPARISONS,
  INTERVALS,
  METRICS,
  PERIODS,
  PROP,
  bucketWords,
  dayWords,
  dimensionWords,
  isoDay,
  metricOf,
  metricWords,
  queryOf,
  withFilter,
} from './_words.js';

const CARDS = [
  { title: 'Top sources', dims: ['source', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] },
  { title: 'Top pages', dims: ['page', 'entry_page', 'exit_page'] },
  { title: 'Locations', dims: ['country', 'region', 'city'] },
  { title: 'Devices', dims: ['device', 'browser', 'browser_version', 'os', 'os_version'] },
];

const weekAgo = () => isoDay(new Date(Date.now() - 6 * 86400000));

/** Which days, and against which other days. */
function PeriodBar({ view, onChange, range }) {
  const custom = view.period === 'custom';
  const comparable = view.period !== 'realtime' && view.period !== 'all';
  return (
    <div className="an-bar">
      <Choose
        label="Period"
        value={view.period}
        options={PERIODS}
        onChange={(period) =>
          onChange({ ...view, period, interval: null, ...(period === 'custom' && !view.from ? { from: weekAgo(), to: isoDay() } : {}) })
        }
      />
      {custom && (
        <>
          <input
            className="input"
            type="date"
            aria-label="From"
            value={view.from}
            max={view.to}
            onChange={(e) => e.target.value && onChange({ ...view, from: e.target.value, interval: null })}
          />
          <input
            className="input"
            type="date"
            aria-label="To"
            value={view.to}
            min={view.from}
            max={isoDay()}
            onChange={(e) => e.target.value && onChange({ ...view, to: e.target.value, interval: null })}
          />
        </>
      )}
      {comparable && (
        <Choose label="Comparison" value={view.compare} options={COMPARISONS} onChange={(compare) => onChange({ ...view, compare })} />
      )}
      {range?.from && view.period !== 'realtime' && (
        <span className="muted">{range.from === range.to ? dayWords(range.from) : `${dayWords(range.from)} to ${dayWords(range.to)}`}</span>
      )}
    </div>
  );
}

/** Every measure as a button (pressed, it is the one on the chart) and the chart itself. */
function Headline({ data, metric, onMetric, view, onInterval, csv }) {
  const { totals = {}, delta, previous, series = [], range = {} } = data;
  const chosen = metricOf(metric);
  const intervals = range.intervals || [];
  return (
    <>
      <div className="an-metrics" role="group" aria-label="Measures">
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`an-metric ${metric === m.key ? 'is-on' : ''}`}
            aria-pressed={metric === m.key}
            onClick={() => onMetric(m.key)}
          >
            <span className="muted">{m.label}</span>
            <strong>{metricWords(m.key, totals[m.key])}</strong>
            {delta && (
              <span>
                <Change delta={delta[m.key]} bad={m.bad} />{' '}
                <span className="muted">
                  {previous?.[m.key] === null ? 'not measured before' : `was ${metricWords(m.key, previous?.[m.key])}`}
                </span>
              </span>
            )}
          </button>
        ))}
      </div>
      <Panel
        title={chosen.label}
        actions={
          <>
            {intervals.length > 1 && (
              <Choose
                label="Chart interval"
                value={view.interval || range.interval}
                options={intervals.map((id) => [id, INTERVALS[id] || id])}
                onChange={onInterval}
              />
            )}
            {csv}
          </>
        }
      >
        {Number(totals.pageviews) > 0 || Number(totals.visits) > 0 ? (
          <Plot
            rows={series}
            series={[{ key: metric, label: chosen.label }]}
            words={(t) => bucketWords(t, range.interval)}
            write={(v) => metricWords(metric, v)}
            height={230}
            label={`${chosen.label} over time`}
          />
        ) : (
          <Empty icon="chart-line" title="No visits in this period">
            Try a longer period, or remove a filter.
          </Empty>
        )}
      </Panel>
    </>
  );
}

export function Overview({ base }) {
  const [view, setView] = useState({ period: '30d', from: '', to: '', compare: 'previous', interval: null, filters: [] });
  const [metric, setMetric] = useState('visitors');
  const stats = `${base}/stats`;
  const every = view.period === 'realtime' ? 30000 : 60000;
  const query = queryOf(view);
  const asked = queryOf(view, { interval: true });
  const overview = useLoad(() => api.get(`${stats}/overview`, asked), [stats, JSON.stringify(asked)], { every });
  const definitions = useLoad(() => api.get(`${stats}/definitions`), [stats]);
  const properties = useLoad(() => api.get(`${stats}/properties`, query), [stats, JSON.stringify(query)]);
  const known = itemOf(definitions.data);
  const props = (itemOf(properties.data)?.properties || []).map((p) => `${PROP}${p.key}`);
  const pick = (filter) => setView((v) => ({ ...v, filters: withFilter(v.filters, filter) }));
  const card = { stats, query, every, onPick: pick };
  return (
    <>
      <PeriodBar view={view} onChange={setView} range={itemOf(overview.data)?.range} />
      <Filters
        stats={stats}
        filters={view.filters}
        onChange={(filters) => setView({ ...view, filters })}
        definitions={known}
        properties={props}
        onSaved={() => definitions.reload(true)}
      />
      <Load
        state={overview}
        skeleton={
          <div className="ax-bones">
            <Skeleton tiles={METRICS.length} />
            <Skeleton height={290} card />
          </div>
        }
      >
        {(body) => (
          <Headline
            data={itemOf(body)}
            metric={metric}
            onMetric={setMetric}
            view={view}
            onInterval={(interval) => setView({ ...view, interval })}
            csv={<SaveCsv path={`${stats}/overview`} query={{ ...asked, format: 'csv' }} name="analytics-overview.csv" />}
          />
        )}
      </Load>
      <div className="an-pairs">
        {CARDS.map((c) => (
          <Breakdown key={c.title} title={c.title} dims={c.dims.map((d) => [d, dimensionWords(d)])} {...card} />
        ))}
      </div>
      {known && (
        <Columns>
          <Goals stats={stats} query={query} definitions={known} onPick={pick} onSaved={() => definitions.reload(true)} />
          <Funnels stats={stats} query={query} definitions={known} onSaved={() => definitions.reload(true)} />
        </Columns>
      )}
      <Breakdown
        title="Events and properties"
        dims={['event', ...props].map((d) => [d, dimensionWords(d)])}
        empty="No event in this period. Signups, link clicks, downloads and forms show here, and whatever your site sends with orkosi.track('name')."
        {...card}
      />
    </>
  );
}
