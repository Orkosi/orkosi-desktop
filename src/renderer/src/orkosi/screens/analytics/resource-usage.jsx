/**
 * Analytics › Resource usage — what one copy of the site used: requests, errors, how fast it answered, how much ran at
 * once, processor and memory, and (asked for) what its server wrote. A figure this kind of hosting does not measure
 * says so: never a nought or a dash that looks like a reading.
 *
 *   GET /api/customer-apps/:appId/hosting                                     the copies: Development, Production
 *   GET /api/customer-apps/:appId/hosting/environments/:env/metrics?range=1h|24h|7d|30d
 *   GET /api/customer-apps/:appId/hosting/environments/:env/logs              (_usage-logs.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Empty, Icon, Load, Page, Panel, Skeleton, Stats, Tabs, fmt, useLoad } from '../../kit.jsx';
import { Choose, withApp } from './_parts.jsx';
import { Plot } from './_plot.jsx';
import { UsageLogs } from './_usage-logs.jsx';
import { has, momentWords, ms, percent, plural } from './_words.js';
import { resolutionWords } from './r2-exp-model.js';
import './r2-exp.css';

const RANGES = [
  ['1h', 'Last hour'],
  ['24h', 'Last 24 hours'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
];
const NOTHING = 'No traffic in this period';

/** Several `[{ t, v }]` as rows with a column each, in order of time. */
function rowsOf(series, keys) {
  const at = new Map();
  for (const key of keys) for (const p of series?.[key] || []) at.set(p.t, { ...(at.get(p.t) || { t: p.t }), [key]: p.v });
  return [...at.values()].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
}

/** The requests of each moment by how they ended, as far as this kind of hosting tells them apart. */
function requestsOf(series, split) {
  if (split) {
    const fine = series.statusOk?.length ? 'statusOk' : 'status2xx';
    return rowsOf(series, [fine, 'status4xx', 'status5xx']).map((r) => ({ ...r, fine: r[fine] }));
  }
  return rowsOf(series, ['requests', 'failed']).map((r) => ({
    t: r.t,
    fine: Math.max(0, (Number(r.requests) || 0) - (Number(r.failed) || 0)),
    status5xx: Number(r.failed) || 0,
  }));
}

/** The bones of the page before its first answer: six figures and the first chart. */
const Bones = () => (
  <div className="ax-bones">
    <Skeleton tiles={6} />
    <Skeleton height={240} card />
  </div>
);

function Usage({ data, onReload, reading }) {
  const { totals = {}, series = {}, measures = {}, range, period } = data;
  const words = RANGES.find(([id]) => id === range)?.[1] || range;
  const split = measures.statusSplit !== false;
  const measured = measures.cpuMemory !== false;
  const together = measures.instances === 'concurrent_executions';
  const limit = has(measures.instanceLimit) ? Number(measures.instanceLimit) : null;
  const traffic = Number(totals.requests) > 0;
  const errors = traffic && has(totals.errorRate) ? Number(totals.errorRate) * 100 : null;
  const orNone = (value, write, hint) => (has(value) && traffic ? { value: write(value), hint } : { value: 'No traffic', hint: NOTHING });
  const chart = { words: momentWords(range), height: 200 };
  return (
    <>
      <Stats
        items={[
          {
            label: 'Requests',
            value: fmt.num(totals.requests || 0),
            hint: !traffic
              ? NOTHING
              : split
                ? `${fmt.num(totals.statusOk ?? totals.status2xx ?? 0)} answered well`
                : 'Requests that reached your site',
          },
          {
            label: 'Error rate',
            value: errors === null ? 'No traffic' : percent(errors, 2),
            tone: errors === null ? undefined : errors <= 1 ? 'ok' : errors <= 5 ? 'warn' : 'bad',
            hint:
              errors === null
                ? NOTHING
                : split
                  ? `${fmt.num(totals.status4xx || 0)} refused (4xx), ${fmt.num(totals.status5xx || 0)} failed (5xx)`
                  : `${plural(totals.failed || 0, 'request')} crashed or timed out`,
          },
          { label: 'Latency (p50)', ...orNone(totals.latencyP50, ms, 'Half of the requests were faster') },
          { label: 'Latency (p95)', ...orNone(totals.latencyP95, ms, '95 in 100 requests were faster') },
          {
            label: together ? 'Most at once' : 'Most servers at once',
            ...orNone(
              totals.instancesMax,
              fmt.num,
              `${together ? 'Requests handled at the same moment' : 'Servers running together'}${limit === null ? '' : `, limit ${fmt.num(limit)}`}`,
            ),
          },
          measured
            ? {
                label: 'Processor and memory',
                value: has(totals.cpuAvg) ? percent(totals.cpuAvg) : 'No readings',
                hint: has(totals.memoryAvg) ? `${percent(totals.memoryAvg)} memory, on average` : 'No readings in this period',
              }
            : { label: 'Processor and memory', value: 'None', hint: 'Not measured for this kind of hosting' },
        ]}
      />
      <div className="ax-fine">
        <Badge>{words}</Badge>
        {resolutionWords(period) && <span>{resolutionWords(period)}: one reading per step of the charts</span>}
        <button type="button" className="btn btn-sm btn-ghost ax-right" disabled={reading} onClick={onReload}>
          <Icon name={reading ? 'loader-circle' : 'rotate-cw'} className={reading ? 'spin' : ''} /> Read again
        </button>
      </div>
      <Columns>
        <Panel title="Requests" hint={split ? 'By how they were answered' : 'Served, and crashed or timed out'}>
          <Plot
            {...chart}
            kind="bars"
            rows={traffic ? requestsOf(series, split) : []}
            series={[
              { key: 'fine', label: split ? 'Answered well' : 'Served' },
              ...(split ? [{ key: 'status4xx', label: 'Refused (4xx)', tone: 2 }] : []),
              { key: 'status5xx', label: split ? 'Failed (5xx)' : 'Crashed or timed out', tone: 'bad' },
            ]}
            empty={`${NOTHING}.`}
            label="Requests"
          />
        </Panel>
        <Panel title="Latency" hint="How long an answer took">
          <Plot
            {...chart}
            rows={rowsOf(series, ['latencyP50', 'latencyP95'])}
            series={[
              { key: 'latencyP50', label: 'p50' },
              { key: 'latencyP95', label: 'p95', tone: 2, dashed: true },
            ]}
            write={ms}
            empty={`${NOTHING}.`}
            label="Latency"
          />
        </Panel>
      </Columns>
      <Columns>
        <Panel title="Processor and memory" hint="How much of it was in use, on average">
          {measured ? (
            <Plot
              {...chart}
              rows={rowsOf(series, ['cpu', 'memory'])}
              series={[
                { key: 'cpu', label: 'Processor' },
                { key: 'memory', label: 'Memory', tone: 1, dashed: true },
              ]}
              to={100}
              write={(v) => percent(v, 0)}
              empty="No readings in this period."
              label="Processor and memory"
            />
          ) : (
            <Empty icon="cpu" title="Not measured for this kind of hosting">
              Your site runs on demand: capacity is added for each request, so there is no fixed server whose processor or memory could be
              read.
            </Empty>
          )}
        </Panel>
        <Panel
          title={together ? 'Requests at the same moment' : 'Servers running'}
          hint={together ? 'The most your site handled at once' : "They come and go within your plan's limits"}
        >
          <Plot
            {...chart}
            rows={rowsOf(series, ['instances'])}
            series={[{ key: 'instances', label: together ? 'At once' : 'Servers' }]}
            empty={`${NOTHING}.`}
            label={together ? 'Requests at the same moment' : 'Servers running'}
          />
        </Panel>
      </Columns>
    </>
  );
}

function Copy({ base, env, range }) {
  const read = useLoad(() => api.get(`${base}/environments/${env.env}/metrics`, { range }), [base, env.env, range]);
  return (
    <>
      <Load state={read} skeleton={<Bones />}>
        {(body) =>
          itemOf(body).available === true ? (
            <Usage data={{ range, ...itemOf(body) }} onReload={() => read.reload()} reading={read.loading} />
          ) : (
            <Panel>
              <Empty icon="activity" title="No metrics yet">
                Metrics appear a few minutes after the first deployment of {env.label || env.env} is live and starts receiving requests.
              </Empty>
            </Panel>
          )
        }
      </Load>
      <UsageLogs key={env.env} base={base} env={env} />
    </>
  );
}

function ResourceUsage({ app }) {
  const { go } = useOrkosi();
  const base = `/customer-apps/${app.id}/hosting`;
  const [range, setRange] = useState('24h');
  const [chosen, setChosen] = useState('prod');
  const hosting = useLoad(() => api.get(base), [base]);
  const envs = itemOf(hosting.data)?.environments || [];
  const env = envs.find((e) => e.env === chosen) || envs[0];
  return (
    <Page
      hint={env?.hostname ? `Requests, errors, latency and resources for ${env.hostname}` : undefined}
      actions={
        env && (
          <>
            {envs.length > 1 && (
              <Tabs
                items={envs.map((e) => ({ id: e.env, label: e.label || e.env }))}
                value={env.env}
                onChange={setChosen}
                label="Copy of the site"
              />
            )}
            <Choose label="Period" value={range} options={RANGES} onChange={setRange} />
          </>
        )
      }
    >
      <Load
        state={hosting}
        skeleton={<Bones />}
        isEmpty={() => !env}
        empty={
          <Panel>
            <Empty
              icon="server"
              title="Not hosted yet"
              action={
                <button type="button" className="btn btn-sm" onClick={() => go('hosting')}>
                  <Icon name="server" /> Open hosting
                </button>
              }
            >
              What your site uses shows here once Orkosi hosts it.
            </Empty>
          </Panel>
        }
      >
        {() => <Copy base={base} env={env} range={range} />}
      </Load>
    </Page>
  );
}

export default withApp(ResourceUsage);
