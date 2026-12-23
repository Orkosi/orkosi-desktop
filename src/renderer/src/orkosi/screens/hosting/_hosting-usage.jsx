/**
 * _hosting-usage.jsx — how much an environment is used: visits, how fast it answers, what failed.
 *
 *   GET /api/customer-apps/:appId/hosting/environments/:env/metrics?range=   { series, totals, available }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Load, Panel, Stats, Tabs, fmt, useLoad } from '../../kit.jsx';
import { took } from './_words.js';

const RANGES = [
  { id: '1h', label: '1 hour' },
  { id: '24h', label: '24 hours' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];

/** At most sixty points: the server answers one every five minutes, more than a line this wide can show. */
function gathered(points = [], range = '24h') {
  const size = Math.ceil(points.length / 60) || 1;
  const out = [];
  for (let i = 0; i < points.length; i += size) {
    const part = points.slice(i, i + size);
    const sum = part.reduce((n, p) => n + (Number(p.v) || 0), 0);
    // (within a day the axis is hours, not one date again and again)
    const x = /h$/.test(range)
      ? new Date(part[0].t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })
      : part[0].t;
    out.push({ x, y: sum });
  }
  return out;
}

export function Usage({ app, env }) {
  const [range, setRange] = useState('24h');
  const state = useLoad(
    async () => itemOf(await api.get(`${app.hub}/hosting/environments/${env}/metrics`, { range })),
    [app.id, env, range],
  );
  return (
    <Panel
      title="Usage"
      hint="Requests your site answered, and how long an answer took."
      actions={<Tabs items={RANGES} value={range} onChange={setRange} label="Period" />}
    >
      <Load state={state}>
        {({ series = {}, totals = {}, available }) =>
          available === false ? (
            <p className="ok-none muted">There are no usage numbers for this environment yet.</p>
          ) : (
            <div className="ok-stack">
              <Stats
                items={[
                  { label: 'Requests', value: fmt.num(totals.requests ?? 0) },
                  { label: 'Failed', value: fmt.num(totals.failed ?? totals.status5xx ?? 0), tone: totals.failed ? 'bad' : undefined },
                  { label: 'Typical answer', value: took(totals.latencyP50) || 'None yet', hint: 'Half are faster' },
                  { label: 'Slow answers', value: took(totals.latencyP95) || 'None yet', hint: '95 of 100 are faster' },
                ]}
              />
              <Chart label="Requests" height={150} series={[{ label: 'Requests', points: gathered(series.requests, range) }]} />
            </div>
          )
        }
      </Load>
    </Panel>
  );
}
