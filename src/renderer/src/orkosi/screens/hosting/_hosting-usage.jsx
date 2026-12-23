/**
 * _hosting-usage.jsx — how much an environment is used: visits, how they ended, how fast it answers, what it runs on.
 * The six figures and the four charts are r2-host-usage.jsx; what may be said of the answer, r2-host-usage.js.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/metrics?range=   { series, totals, measures, available }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Load, Panel, Skeleton, Tabs, useLoad } from '../../kit.jsx';
import { UsageCharts, UsageTiles } from './r2-host-usage.jsx';

const RANGES = [
  { id: '1h', label: '1 hour' },
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];

export function Usage({ app, env }) {
  const [range, setRange] = useState('24h');
  const state = useLoad(
    async () => itemOf(await api.get(`${app.hub}/hosting/environments/${env}/metrics`, { range })),
    [app.id, env, range],
  );
  return (
    <Panel
      title="Usage"
      hint="Requests your site answered, how they ended, how long an answer took and what it ran on."
      actions={<Tabs items={RANGES} value={range} onChange={setRange} label="Period" />}
    >
      <Load
        state={state}
        skeleton={
          <div className="ok-stack">
            <Skeleton tiles={6} />
            <Skeleton height={190} />
          </div>
        }
      >
        {(metrics) =>
          metrics.available === false ? (
            <p className="ok-none muted">There are no usage numbers for this environment yet: they start with its first visitor.</p>
          ) : (
            <div className="ok-stack" data-usage-range={range}>
              <UsageTiles metrics={metrics} />
              <UsageCharts series={metrics.series} measures={metrics.measures} range={range} />
            </div>
          )
        }
      </Load>
    </Panel>
  );
}
