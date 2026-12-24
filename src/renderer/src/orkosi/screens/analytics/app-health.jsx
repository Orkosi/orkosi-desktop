/**
 * Analytics › App health — how the product's own server is doing: requests, errors and speed over an hour to a month,
 * each function and each address of its API, what the server wrote, and the alerts with the limits that raise them.
 *
 *   GET  /api/telemetry/:appId/overview?range=1h|6h|24h|7d|30d
 *   (logs and alerts: _health-logs.jsx, _health-alerts.jsx; the numbers: _health-numbers.jsx)
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Load, Page, Skeleton, Stats, Tabs, fmt, useLoad, useTab } from '../../kit.jsx';
import { Choose, withApp } from './_parts.jsx';
import { Alerts } from './_health-alerts.jsx';
import { FunctionLogs } from './_health-logs.jsx';
import { ApiNumbers, Functions, Overview } from './_health-numbers.jsx';
import { has, ms, percent } from './_words.js';
import './r2-exp.css';

const RANGES = [
  ['1h', 'Last hour'],
  ['6h', 'Last 6 hours'],
  ['24h', 'Last 24 hours'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
];
const TABS = [
  { id: 'overview', label: 'Overview', of: Overview },
  { id: 'functions', label: 'Functions', of: Functions },
  { id: 'api', label: 'API', of: ApiNumbers },
  { id: 'logs', label: 'Logs', of: FunctionLogs },
  { id: 'alerts', label: 'Alerts', of: Alerts },
];
const toneOfRate = (rate) => (!has(rate) ? undefined : rate <= 1 ? 'ok' : rate <= 5 ? 'warn' : 'bad');

function Health({ app }) {
  const [range, setRange] = useState('7d');
  // (the tab is part of the address: the arrows and a "go to" land on the same one)
  const [tab, setTab] = useTab(TABS, 'overview');
  const base = `/telemetry/${app.id}`;
  const read = useLoad(() => api.get(`${base}/overview`, { range }), [base, range]);
  const Shown = (TABS.find((t) => t.id === tab) || TABS[0]).of;
  return (
    <Page actions={<Choose label="Period" value={range} options={RANGES} onChange={setRange} />}>
      <Load
        state={read}
        skeleton={
          <div className="ax-bones">
            <Skeleton tiles={3} />
            <Skeleton tiles={4} />
            <Skeleton height={240} card />
          </div>
        }
      >
        {(body) => {
          const data = itemOf(body);
          const all = data.lambda?.aggregate;
          const calls = data.api?.summary || {};
          return (
            <>
              <Tabs items={TABS} value={tab} onChange={setTab} label="App health" />
              <Stats
                items={[
                  {
                    label: 'Total requests',
                    value: fmt.num((Number(all?.totalInvocations) || 0) + (Number(calls.total_requests) || 0)),
                    hint: 'Functions and API',
                  },
                  {
                    label: 'Error rate',
                    value: has(all?.errorRate) ? percent(all.errorRate, 2) : 'No traffic',
                    tone: toneOfRate(all?.errorRate),
                    hint: 'Errors, out of all function calls',
                  },
                  {
                    label: 'Average latency',
                    value: has(all?.avgDuration || calls.avg_response_ms) ? ms(all?.avgDuration || calls.avg_response_ms) : 'No traffic',
                    hint: 'How long an answer takes',
                  },
                ]}
              />
              <Shown data={data} base={base} range={range} />
            </>
          );
        }}
      </Load>
    </Page>
  );
}

export default withApp(Health);
