/**
 * r2-host-usage.jsx — the Usage dashboard of an environment, as the website draws it (hosting/UsageTiles.jsx and
 * HostingMetricsCharts.jsx): six figures, then four charts — requests by status class, latency p50 and p95, CPU and
 * memory, the instances (or the requests handled at once on a site on demand). What may be said of the answer is
 * decided in r2-host-usage.js; a chart with nothing to draw says why in its own place, never an empty plot.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/metrics?range=   { series, totals, measures, available }
 */
import { useMemo, useState } from 'react';
import { Chart, Icon, Stats, fmt } from '../../kit.jsx';
import { labelEvery, tickCountFor, ticksOf } from '../../chart-scale.js';
import { useChartWidth } from '../../chart-size.js';
import { took } from './_words.js';
import { NO_READING, axisWord, errorTone, gather, usageCharts, usageReadings } from './r2-host-usage.js';
import './r2-host.css';

const pct = (v) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(Number(v) < 10 ? 1 : 0)}%`);

/** The six figures at the top: a reading, or in a few words why there is none. */
export function UsageTiles({ metrics }) {
  const r = usageReadings(metrics);
  const { measures, why } = r;
  // (words in place of a figure: smaller than a number, so they are never cut in a tile)
  const none = (reason) => <span className="r2h-word">{reason === NO_READING.notMeasured ? 'Not measured' : 'No traffic'}</span>;
  const because = (reason) => (reason === NO_READING.notMeasured ? 'Not measured for this hosting type' : 'No traffic in this period');
  const limit = measures.instanceLimit;
  return (
    <div className="r2h-tiles">
      <Stats
        items={[
          {
            label: 'Requests',
            value: why.requests ? none(why.requests) : fmt.num(r.requests),
            hint: why.requests
              ? because(why.requests)
              : measures.statusSplit
                ? `${fmt.num(r.ok)} answered well`
                : 'Requests that reached your site',
          },
          {
            label: 'Error rate',
            value: why.errorRate ? none(why.errorRate) : pct(r.errorPct),
            tone: why.errorRate ? undefined : errorTone(r.errorPct),
            hint: why.errorRate
              ? because(why.errorRate)
              : measures.statusSplit
                ? `${fmt.num(r.status4xx)} client errors · ${fmt.num(r.status5xx)} server errors`
                : `${fmt.num(r.failed)} ${r.failed === 1 ? 'request' : 'requests'} crashed or timed out`,
          },
          {
            label: 'Typical answer',
            value: why.latencyP50 ? none(why.latencyP50) : took(r.latencyP50),
            hint: why.latencyP50 ? because(why.latencyP50) : 'Half of the requests were faster',
          },
          {
            label: 'Slow answers',
            value: why.latencyP95 ? none(why.latencyP95) : took(r.latencyP95),
            hint: why.latencyP95 ? because(why.latencyP95) : '95 in 100 requests were faster',
          },
          measures.concurrency
            ? {
                label: 'Peak at once',
                value: why.instances ? none(why.instances) : fmt.num(r.instancesMax),
                hint: why.instances
                  ? because(why.instances)
                  : limit === null
                    ? 'Most requests handled at the same moment'
                    : `Most requests handled at the same moment · limit ${fmt.num(limit)}`,
              }
            : {
                label: 'Most copies',
                value: why.instances ? none(why.instances) : fmt.num(r.instancesMax),
                hint: why.instances
                  ? because(why.instances)
                  : limit === null
                    ? 'Most copies of the site running at once'
                    : `Plan limit ${fmt.num(limit)}`,
              },
          {
            label: 'CPU and memory',
            value: why.cpu ? none(why.cpu) : pct(r.cpu),
            hint: why.cpu ? because(why.cpu) : `${pct(r.memory)} of the memory`,
          },
        ]}
      />
    </div>
  );
}

/** A chart's card: its name, what it shows, then the plot or the reason there is none. */
function ChartCard({ icon, title, hint, why, children }) {
  return (
    <section className="r2h-chart" aria-label={title}>
      <header>
        <Icon name={icon} size={14} />
        <div>
          <h3>{title}</h3>
          {hint && <p className="muted">{hint}</p>}
        </div>
      </header>
      {why ? (
        <div className="r2h-chart-none" data-chart-note="">
          <strong>{why === NO_READING.notMeasured ? 'Not measured for this hosting type' : 'No traffic in this period'}</strong>
          {why === NO_READING.notMeasured ? (
            <span className="muted">
              Your site runs on demand: capacity is added for each request, so there is no fixed server whose CPU or memory could be read.
            </span>
          ) : (
            <span className="muted">It is charted once your site receives requests.</span>
          )}
        </div>
      ) : (
        children
      )}
    </section>
  );
}

/**
 * Bars stacked by kind, one per interval: the answers that went well under the errors. Plain SVG; the values are
 * read out under the plot for the interval under the pointer, and the key names every kind in words, so nothing
 * rests on colour alone.
 */
export function StackedBars({ rows, keys, range, height = 170, label = 'Requests' }) {
  const [at, setAt] = useState(null);
  const [box, W] = useChartWidth();
  const H = height;
  const pad = { l: 44, r: 10, t: 10, b: 22 };
  const totals = rows.map((row) => keys.reduce((n, k) => n + (Number(row[k.key]) || 0), 0));
  const ticks = ticksOf(Math.max(1, ...totals), { whole: true, count: tickCountFor(H - pad.t - pad.b) });
  const nice = ticks[ticks.length - 1];
  const n = rows.length;
  const band = (W - pad.l - pad.r) / n;
  const yOf = (v) => pad.t + (1 - v / nice) * (H - pad.t - pad.b);
  const every = labelEvery(n, W - pad.l - pad.r);
  return (
    <figure className="ok-chart r2h-stack" aria-label={label} ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={label} onMouseLeave={() => setAt(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="ok-chart-grid" x1={pad.l} x2={W - pad.r} y1={yOf(t)} y2={yOf(t)} />
            <text className="ok-chart-axis" x={pad.l - 6} y={yOf(t) + 4} textAnchor="end">
              {fmt.num(t, true)}
            </text>
          </g>
        ))}
        {rows.map((row, i) =>
          i % every === 0 ? (
            <text key={row.t} className="ok-chart-axis" x={pad.l + band * (i + 0.5)} y={H - 6} textAnchor="middle">
              {axisWord(row.t, range)}
            </text>
          ) : null,
        )}
        {rows.map((row, i) => {
          let base = 0;
          return (
            <g key={row.t} className={at === i ? 'is-at' : ''} onMouseEnter={() => setAt(i)}>
              <rect className="ok-chart-hit" x={pad.l + band * i} width={band} y={0} height={H} />
              {keys.map((k) => {
                const v = Number(row[k.key]) || 0;
                const y1 = yOf(base + v);
                const y0 = yOf(base);
                base += v;
                return v > 0 ? (
                  <rect
                    key={k.key}
                    className={`r2h-bar is-${k.tone}`}
                    x={pad.l + band * i + band * 0.15}
                    width={Math.max(1, band * 0.7)}
                    y={y1}
                    height={Math.max(0.5, y0 - y1)}
                  />
                ) : null;
              })}
            </g>
          );
        })}
      </svg>
      <figcaption>
        {at !== null && <strong>{axisWord(rows[at].t, range)}</strong>}
        {keys.map((k) => (
          <span key={k.key} className={`r2h-key is-${k.tone}`}>
            {k.label}
            {at !== null ? `: ${fmt.num(rows[at][k.key] ?? 0)}` : ''}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** The four charts, two by two. */
export function UsageCharts({ series = {}, measures, range = '24h' }) {
  const charts = useMemo(() => usageCharts(series, measures), [series, measures]);
  const { statusSplit, concurrency } = charts.measures;
  const rows = (c, keys, how) => gather(c.rows, keys, how);
  const line = (gathered, keys) =>
    keys.map(([key, label]) => ({ label, points: gathered.map((row) => ({ x: axisWord(row.t, range), y: row[key] })) }));
  const requestKeys = statusSplit
    ? [
        { key: 'ok', label: 'Answered well', tone: 'ok' },
        { key: 'status4xx', label: 'Client errors', tone: 'warn' },
        { key: 'status5xx', label: 'Server errors', tone: 'bad' },
      ]
    : [
        { key: 'served', label: 'Requests', tone: 'ok' },
        { key: 'failed', label: 'Crashed or timed out', tone: 'bad' },
      ];
  return (
    <div className="r2h-charts">
      <ChartCard
        icon="activity"
        title="Requests"
        hint={
          statusSplit
            ? 'Answers per interval, by how they ended.'
            : 'Requests per interval. This hosting type does not record how an answer ended: a failed request is one that crashed or timed out.'
        }
        why={charts.requests.why}
      >
        <StackedBars
          rows={rows(
            charts.requests,
            requestKeys.map((k) => k.key),
            'sum',
          )}
          keys={requestKeys}
          range={range}
        />
      </ChartCard>
      <ChartCard
        icon="timer"
        title="Latency"
        hint="How long an answer took: half were faster than p50, 95 in 100 faster than p95."
        why={charts.latency.why}
      >
        <Chart
          label="Latency"
          height={170}
          format={(v) => took(v)}
          series={line(rows(charts.latency, ['latencyP50', 'latencyP95'], 'mean'), [
            ['latencyP50', 'p50'],
            ['latencyP95', 'p95'],
          ])}
        />
      </ChartCard>
      <ChartCard icon="cpu" title="CPU and memory" hint="Average use across the copies of the site, in percent." why={charts.resources.why}>
        <Chart
          label="CPU and memory"
          height={170}
          format={(v) => pct(v)}
          series={line(rows(charts.resources, ['cpu', 'memory'], 'mean'), [
            ['cpu', 'CPU'],
            ['memory', 'Memory'],
          ])}
        />
      </ChartCard>
      <ChartCard
        icon="layers"
        title={concurrency ? 'Requests at once' : 'Copies of the site'}
        hint={
          concurrency
            ? 'The most requests your site handled at the same moment, per interval.'
            : 'Copies serving visitors, within the limits of your plan.'
        }
        why={charts.instances.why}
      >
        <Chart
          label={concurrency ? 'Requests at once' : 'Copies of the site'}
          kind="bars"
          height={170}
          format={(v) => fmt.num(v)}
          series={line(rows(charts.instances, ['instances'], 'max'), [['instances', concurrency ? 'Requests at once' : 'Copies']])}
        />
      </ChartCard>
    </div>
  );
}
