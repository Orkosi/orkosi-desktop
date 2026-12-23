/**
 * _health-numbers.jsx — App health › Overview, Functions and API: the server's work over the period as charts, then
 * each function and each address on a line of its own. All of it is in the one answer app-health.jsx read.
 */
import { Badge, Columns, Empty, Panel, Stats, Table, fmt } from '../../kit.jsx';
import { Plot } from './_plot.jsx';
import { dayWords, has, momentWords, ms, percent } from './_words.js';
import { measured } from './r2-exp-model.js';

/**
 * The same measure of every function as one series: added up, or (for a duration) their average. A long period is
 * told by the day, a short one as it was measured.
 */
function together(functions, measure, range, average = false) {
  const daily = /d$/.test(range);
  const at = new Map();
  for (const fn of functions)
    for (const p of fn.telemetry?.[measure]?.series || []) {
      const d = new Date(p.ts);
      const key = daily ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : p.ts;
      const row = at.get(key) || { t: key, sum: 0, n: 0 };
      row.sum += Number(p.value) || 0;
      row.n += 1;
      at.set(key, row);
    }
  return [...at.values()].sort((a, b) => (a.t < b.t ? -1 : 1)).map((r) => ({ t: r.t, v: average ? r.sum / r.n : r.sum }));
}
const someOf = (rows) => (rows.some((r) => r.v > 0) ? rows : []);

/**
 * What a phone app, a desktop app, a plain website or a video product counts besides requests. A count the server
 * did not answer reads "Not measured", never a nought.
 */
function kindOf(type, d) {
  const n = (label, value, hint) => ({ label, value: measured(value, fmt.num), hint });
  if (type === 'mobile')
    return [
      n('Push sent', d.push?.total_sent),
      n('Delivered', d.push?.delivered),
      n('Opened', d.push?.opened),
      n('Active devices', d.devices?.active_devices),
    ];
  if (type === 'desktop')
    return [
      n('Crashes', d.crashes?.total_crashes),
      n('Affected sessions', d.crashes?.affected_sessions),
      n('Active installs', d.installs?.active_installs),
    ];
  if (type === 'informational')
    return [
      n('Page views', d.pageViews?.total_views),
      n('Unique visitors', d.pageViews?.unique_visitors),
      { label: 'Average time on page', value: measured(d.pageViews?.avg_time_seconds, (s) => `${s}s`) },
    ];
  if (type === 'video')
    return [
      n('Generations', d.video?.generations),
      { label: 'Average processing', value: measured(d.video?.avg_processing_seconds, (s) => `${s}s`, 'None yet') },
      { label: 'Total processing', value: measured(d.video?.total_processing_seconds, (s) => `${Math.round(s / 60)} min`, 'None yet') },
      { label: 'Storage used', value: measured(d.video?.total_storage_bytes, fmt.bytes) },
    ];
  return null;
}

export function Overview({ data, range }) {
  const functions = data.lambda?.functions || [];
  const all = data.lambda?.aggregate || {};
  const words = /d$/.test(range) ? dayWords : momentWords(range);
  const chart = { words, height: 200 };
  const kind = data.product && Object.keys(data.product).length ? kindOf(data.productType, data.product) : null;
  const days = data.api?.byDay || [];
  return (
    <>
      <Stats
        items={[
          { label: 'Function calls', value: fmt.num(all.totalInvocations ?? 0), hint: 'In this period' },
          {
            label: '95 in 100 took less than',
            value: has(all.p95Duration) ? ms(all.p95Duration) : 'No traffic',
            hint: 'Function duration, p95',
          },
          { label: 'Most at once', value: fmt.num(all.maxConcurrency ?? 0), hint: 'Peak of calls at the same moment' },
          { label: 'Functions', value: fmt.num(functions.length), hint: 'Running your app' },
        ]}
      />
      {kind && <Stats items={kind} />}
      <Columns>
        <Panel title="Function calls" hint="Requests over time">
          <Plot
            {...chart}
            kind="bars"
            rows={someOf(together(functions, 'invocations', range))}
            series={[{ key: 'v', label: 'Calls' }]}
            empty="No calls in this period."
            label="Function calls over time"
          />
        </Panel>
        <Panel title="Function errors" hint="Calls that failed">
          <Plot
            {...chart}
            kind="bars"
            rows={someOf(together(functions, 'errors', range))}
            series={[{ key: 'v', label: 'Errors', tone: 'bad' }]}
            empty="No errors in this period."
            label="Function errors over time"
          />
        </Panel>
      </Columns>
      <Columns>
        <Panel title="Average duration" hint="How long a call took">
          <Plot
            {...chart}
            rows={together(functions, 'duration', range, true)}
            series={[{ key: 'v', label: 'Average duration' }]}
            write={ms}
            empty="No duration measured in this period."
            label="Average function duration over time"
          />
        </Panel>
        <Panel title="API requests" hint="Per day">
          <Plot
            rows={days
              .filter((d) => Number(d.requests) > 0)
              .map((d) => ({
                day: d.day,
                fine: Math.max(0, Number(d.requests) - (Number(d.client_errors) || 0) - (Number(d.server_errors) || 0)),
                client: Number(d.client_errors) || 0,
                server: Number(d.server_errors) || 0,
              }))}
            x="day"
            words={dayWords}
            height={200}
            kind="bars"
            series={[
              { key: 'fine', label: 'Answered' },
              { key: 'client', label: 'Refused (4xx)', tone: 2 },
              { key: 'server', label: 'Failed (5xx)', tone: 'bad' },
            ]}
            empty="No API traffic. Requests will chart once your app handles traffic."
            label="API requests per day"
          />
        </Panel>
      </Columns>
    </>
  );
}

export function Functions({ data }) {
  const functions = data.lambda?.functions || [];
  const col = (key, label, render) => ({ key, label, align: 'right', render });
  return (
    <Panel title="Functions" hint="Each part of your app that runs on a server" flush>
      {functions.length ? (
        <Table
          label="Functions"
          rows={functions}
          keyOf={(f) => f.name}
          cols={[
            {
              key: 'name',
              label: 'Function',
              render: (f) => (
                <span className="an-plan">
                  <span>{f.env === 'prod' ? 'Live site' : f.env === 'dev' ? 'Test copy' : f.name}</span>
                  <span className="muted">{f.hostname || f.name}</span>
                </span>
              ),
            },
            col('calls', 'Calls', (f) => fmt.num(f.telemetry?.invocations?.total ?? 0)),
            col('avg', 'Average', (f) => ms(f.telemetry?.duration?.avg)),
            col('p95', 'p95', (f) => ms(f.telemetry?.duration?.p95)),
            col('failed', 'Errors', (f) => fmt.num(f.telemetry?.errors?.total ?? 0)),
            col('errors', 'Error rate', (f) => {
              const rate = f.telemetry?.errors?.rate;
              return has(rate) ? <Badge tone={rate > 5 ? 'bad' : rate > 1 ? 'warn' : 'ok'}>{percent(rate, 2)}</Badge> : '';
            }),
            col('throttles', 'Held back', (f) => fmt.num(f.telemetry?.throttles?.total ?? 0)),
            col('most', 'Most at once', (f) => fmt.num(f.telemetry?.concurrency?.max ?? 0)),
          ]}
        />
      ) : (
        <Empty icon="cloud" title="No functions yet">
          Functions are created when your app is deployed.
        </Empty>
      )}
    </Panel>
  );
}

export function ApiNumbers({ data }) {
  const { summary = {}, byEndpoint = [], errors = [] } = data.api || {};
  const time = (v) => (has(v) ? ms(v) : 'No traffic');
  return (
    <>
      <Stats
        items={[
          { label: 'API requests', value: fmt.num(summary.total_requests || 0) },
          { label: 'Average response', value: time(summary.avg_response_ms) },
          { label: 'p95 response', value: time(summary.p95_response_ms), hint: '95 in 100 were faster' },
          { label: 'Different addresses', value: fmt.num(summary.unique_ips || 0), hint: 'People or machines asking' },
          {
            label: 'Refused (4xx)',
            value: fmt.num(summary.client_errors || 0),
            tone: Number(summary.client_errors) > 0 ? 'warn' : undefined,
          },
          {
            label: 'Failed (5xx)',
            value: fmt.num(summary.server_errors || 0),
            tone: Number(summary.server_errors) > 0 ? 'bad' : undefined,
          },
        ]}
      />
      <Panel title="Endpoints" hint="Requests by address of your API" flush>
        <Table
          label="Endpoints"
          rows={byEndpoint}
          keyOf={(e) => `${e.method} ${e.endpoint}`}
          empty="No API traffic. Requests will appear once your app handles traffic."
          cols={[
            { key: 'endpoint', label: 'Endpoint', mono: true },
            { key: 'method', label: 'Method', render: (e) => <Badge>{e.method}</Badge> },
            { key: 'requests', label: 'Requests', align: 'right', render: (e) => fmt.num(e.requests) },
            { key: 'avg', label: 'Average', align: 'right', render: (e) => ms(e.avg_ms) },
            { key: 'p95', label: 'p95', align: 'right', render: (e) => ms(e.p95_ms) },
            { key: 'errors', label: 'Errors', align: 'right', render: (e) => fmt.num(e.errors || 0) },
          ]}
        />
      </Panel>
      <Panel title="Error breakdown" hint="What was answered, and where" flush>
        <Table
          label="Error breakdown"
          rows={errors}
          keyOf={(e) => `${e.status_code}${e.endpoint}`}
          empty="No errors in this period."
          cols={[
            { key: 'status', label: 'Status', render: (e) => <Badge tone={e.status_code >= 500 ? 'bad' : 'warn'}>{e.status_code}</Badge> },
            { key: 'endpoint', label: 'Endpoint', mono: true },
            { key: 'count', label: 'Times', align: 'right', render: (e) => fmt.num(e.count) },
          ]}
        />
      </Panel>
    </>
  );
}
