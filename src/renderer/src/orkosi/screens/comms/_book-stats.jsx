/**
 * _book-stats.jsx: how the bookings went over a period. Route: GET /customer-apps/:app/bookings/stats.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Columns, Facts, Load, Panel, Stats as Numbers, Table, fmt, useLoad } from '../../kit.jsx';
import { Pick } from './_parts.jsx';
import { SOURCE } from './_book-lib.js';
import { PERIODS, periodOf } from './_book-sales.jsx';

const cols = (label, currency) => [
  { key: 'name', label, render: (r) => r.name || 'No longer here' },
  { key: 'count', label: 'Appointments', align: 'right', render: (r) => fmt.num(Number(r.count || 0)) },
  { key: 'revenue', label: 'Worth', align: 'right', render: (r) => fmt.money(Number(r.revenue_cents || 0), currency) },
];

export function Stats({ base, zone, currency }) {
  const [days, setDays] = useState('30');
  const state = useLoad(() => api.get(`${base}/stats`, periodOf(days, zone)), [base, days]);
  return (
    <>
      <div className="cm-filters">
        <Pick label="Period" value={days} onChange={setDays} options={PERIODS} />
      </div>
      <Load state={state}>
        {(body) => {
          const s = itemOf(body);
          const by = s.by_status || {};
          return (
            <>
              <Numbers
                items={[
                  { label: 'Appointments', value: fmt.num(s.total || 0) },
                  { label: 'Came', value: fmt.num(by.completed || 0) },
                  { label: 'Did not come', value: fmt.num(by.no_show || 0) },
                  { label: 'Cancelled', value: fmt.num(by.cancelled || 0) },
                  { label: 'Worth of who came', value: fmt.money(Number(s.revenue_cents || 0), currency) },
                  { label: 'New clients', value: fmt.num(s.new_clients || 0) },
                ]}
              />
              <Panel title="Appointments a day">
                <Chart
                  kind="bars"
                  label="Appointments a day"
                  series={[{ label: 'Appointments', points: (s.by_day || []).map((d) => ({ x: d.date, y: Number(d.count || 0) })) }]}
                />
              </Panel>
              <Columns>
                <Panel flush title="By service">
                  <Table label="By service" keyOf={(r) => r.service_id} rows={s.by_service || []} cols={cols('Service', currency)} />
                </Panel>
                <Panel flush title="By person">
                  <Table label="By person" keyOf={(r) => r.staff_id} rows={s.by_staff || []} cols={cols('Person', currency)} />
                </Panel>
              </Columns>
              <Panel title="Where they came from">
                <Facts
                  items={Object.entries(s.by_source || {}).map(([key, n]) => [SOURCE[key] || fmt.words(key), fmt.num(Number(n || 0))])}
                />
              </Panel>
            </>
          );
        }}
      </Load>
    </>
  );
}
