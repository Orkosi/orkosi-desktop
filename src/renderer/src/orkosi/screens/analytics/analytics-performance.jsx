/**
 * Analytics › Performance — how fast tasks finish, how deploys go, and whether the site stays up: the vitals the
 * server measures (task speed, success, deploy time, uptime, response time). No page-speed vital is measured by any
 * route, so none is drawn.
 *
 *   GET /api/customer-apps/:appId/insights/performance?range=7d|30d|90d
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Columns, Load, Page, Panel, Stats, fmt, useLoad } from '../../kit.jsx';
import { RangeSelect, Ranked, withApp } from './_parts.jsx';
import { Plot } from './_plot.jsx';
import { NumbersSkeleton } from './_r2-ana-parts.jsx';
import { dayWords, duration, has, ms, percent, plural, rangeWords } from './_words.js';

const tone = (value, good, fair) => (!has(value) ? undefined : value >= good ? 'ok' : value >= fair ? 'warn' : 'bad');
const orNone = (value, write, none = 'No data') => (has(value) ? write(value) : none);

function Performance({ data, range }) {
  const { tasks = {}, deploys = {}, uptime = {} } = data;
  const words = rangeWords(range);
  const live = Number(deploys.by_environment?.production) || 0;
  const dev = Number(deploys.by_environment?.dev) || 0;
  const waiting = Number(tasks.still_waiting) || 0;
  const days = uptime.by_day || [];
  const lowest = Math.min(99, ...days.filter((d) => has(d.up_pct)).map((d) => Number(d.up_pct)));
  const chart = { x: 'day', words: dayWords, height: 240 };
  return (
    <>
      <Stats
        items={[
          {
            label: 'Median task duration',
            value: orNone(tasks.p50_duration_seconds, duration),
            hint: has(tasks.p50_duration_seconds) ? `Half of the tasks were faster, ${words}` : 'No completed tasks in this period',
          },
          {
            label: 'Slowest 10% of tasks',
            value: orNone(tasks.p90_duration_seconds, duration),
            hint: has(tasks.avg_duration_seconds)
              ? `Or longer. Average ${duration(tasks.avg_duration_seconds)}`
              : 'No completed tasks in this period',
          },
          {
            label: 'Average queue time',
            value: orNone(tasks.avg_queue_seconds, duration),
            hint: `From creation to an agent picking it up.${waiting ? ` Includes ${plural(waiting, 'task')} still waiting.` : ''}`,
          },
          {
            label: 'Success rate',
            value: orNone(tasks.success_rate_pct, percent),
            tone: tone(tasks.success_rate_pct, 90, 70),
            hint: has(tasks.success_rate_pct)
              ? `${plural(tasks.completed || 0, 'task')} done, ${fmt.num(tasks.failed || 0)} stopped or waiting for you`
              : 'No finished tasks in this period',
          },
        ]}
      />
      <Columns>
        <Panel title="Average task duration" hint={`Per completed task, per day, ${words}`}>
          <Plot
            {...chart}
            rows={tasks.by_day || []}
            series={[{ key: 'avg_duration_seconds', label: 'Average duration' }]}
            write={duration}
            empty="No completed tasks in this period. Durations are charted once tasks finish."
            label="Average task duration per day"
          />
        </Panel>
        <Panel title="Tasks completed" hint={`Per day, ${words}`}>
          <Plot
            {...chart}
            kind="bars"
            rows={(tasks.by_day || []).some((d) => Number(d.completed) > 0) ? tasks.by_day : []}
            series={[{ key: 'completed', label: 'Completed', tone: 1 }]}
            empty="Nothing completed yet. Completed tasks will stack up here."
            label="Tasks completed per day"
          />
        </Panel>
      </Columns>
      <Stats
        items={[
          {
            label: 'Deploys',
            value: fmt.num(deploys.count || 0),
            hint: live + dev > 0 ? `${fmt.num(live)} to your live site, ${fmt.num(dev)} to development` : `In the ${words}`,
          },
          { label: 'Average deploy time', value: orNone(deploys.avg_duration_seconds, duration), hint: 'Build to live' },
          {
            label: 'Deploy success rate',
            value: orNone(deploys.success_rate_pct, percent),
            tone: tone(deploys.success_rate_pct, 90, 70),
            hint: has(deploys.success_rate_pct) ? 'Successful, out of those finished' : 'No deploys in this period',
          },
          {
            label: 'Uptime, 30 days',
            value: orNone(uptime.pct_30d, (v) => percent(v, 2), 'No signal'),
            tone: tone(uptime.pct_30d, 99.5, 95),
            hint: has(uptime.avg_response_ms) ? `Average response ${ms(uptime.avg_response_ms)}` : 'No uptime checks reporting yet',
          },
        ]}
      />
      {live + dev > 0 && (
        <Panel title="Deploys by environment" hint={`Where the ${plural(deploys.count || 0, 'deploy')} of the ${words} went`}>
          <Ranked
            label="Deploys by environment"
            items={Object.entries(deploys.by_environment || {})
              .filter(([, n]) => Number(n) > 0)
              .map(([env, n]) => ({
                key: env,
                label: env === 'production' ? 'Live site' : env === 'dev' ? 'Development' : fmt.words(env),
                value: Number(n),
                words: plural(Number(n), 'deploy'),
              }))}
          />
        </Panel>
      )}
      <Columns>
        <Panel title="Uptime" hint="Share of checks passing, per day">
          <Plot
            {...chart}
            rows={days}
            series={[{ key: 'up_pct', label: 'Uptime', tone: 1 }]}
            from={Math.max(0, Math.floor(lowest) - 1)}
            to={100}
            write={(v) => percent(v, 2)}
            empty="No uptime checks yet. Once your production site is monitored, daily uptime shows here."
            label="Uptime per day"
          />
        </Panel>
        <Panel title="Response time" hint="Average per day">
          <Plot
            {...chart}
            rows={days}
            series={[{ key: 'avg_response_ms', label: 'Response' }]}
            write={ms}
            empty="No response times yet. Measured by the same uptime checks."
            label="Average response time per day"
          />
        </Panel>
      </Columns>
    </>
  );
}

function Screen({ base }) {
  const [range, setRange] = useState('30d');
  const read = useLoad(() => api.get(`${base}/performance`, { range }), [base, range]);
  return (
    <Page actions={<RangeSelect value={range} onChange={setRange} />}>
      <Load state={read} skeleton={<NumbersSkeleton tiles={4} />}>
        {(body) => <Performance data={itemOf(body)} range={itemOf(body).range || range} />}
      </Load>
    </Page>
  );
}

export default withApp(Screen);
