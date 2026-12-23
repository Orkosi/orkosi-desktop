/**
 * _book-stats.jsx: how the bookings went over a period that ends today (7, 30 or 90 days, or this month, on the
 * calendar of the business): five figures, the appointments per day, how they ended, where they came from, and the
 * busiest services and people. Route: GET /customer-apps/:app/bookings/stats (`from`, `to`). Every figure is a field
 * of the answer or a share of two of them (r2-crm-model.js); a share with nothing to share says so.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Chart, Empty, Load, Panel, Skeleton, Stats as Numbers, Tabs, fmt, useLoad } from '../../kit.jsx';
import { dayWords } from './_book-lib.js';
import { todayIn } from './r2-crm-grid.js';
import {
  DEFAULT_PERIOD,
  PERIODS,
  fillDays,
  noShowPercent,
  periodRange,
  sharePercent,
  sourceRows,
  statusSlices,
  topRows,
} from './r2-crm-model.js';
import { Donut, Rank } from './r2-crm-stats.jsx';

const pct = (n) => (n === null ? 'Nothing to count yet' : `${n}%`);

/** What the revenue figure counts, said under it; what the counter sold is a figure of its own (Sales). */
export function revenueNote(stats, currency) {
  const sold = Number(stats?.sales_cents);
  return Number.isFinite(sold) && stats?.sales_cents !== null && stats?.sales_cents !== undefined
    ? `The price of the appointments clients came to. Sold at the counter: ${fmt.money(sold, currency)}, under Sales.`
    : 'The price of the appointments clients came to. What you sell at the counter is under Sales.';
}

export function Stats({ base, zone, currency }) {
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const { from, to, first, last } = periodRange(period, todayIn(zone), zone);
  const state = useLoad(() => api.get(`${base}/stats`, { from, to }), [base, from, to]);
  const when = `${dayWords(first, { day: 'numeric', month: 'short' })} to ${dayWords(last, { day: 'numeric', month: 'short' })}`;
  return (
    <>
      <div className="bk-toolbar">
        <p className="muted" aria-live="polite">
          {when}
        </p>
        <Tabs label="Period" items={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <Load
        state={state}
        skeleton={
          <>
            <Skeleton tiles={5} />
            <Skeleton card />
          </>
        }
      >
        {(body) => {
          const s = itemOf(body) || {};
          const total = Number(s.total) || 0;
          const by = s.by_status || {};
          const ended = statusSlices(by);
          const sources = sourceRows(s.by_source);
          const online = sharePercent(s.by_source?.online, sources.total);
          const noShow = noShowPercent(by);
          const services = topRows(s.by_service);
          const people = topRows(s.by_staff);
          const nothing = <Empty icon="calendar-days" title="Nothing was booked in this period" />;
          return (
            <>
              <Numbers
                items={[
                  { label: 'Appointments', value: fmt.num(total), hint: when },
                  {
                    label: 'Revenue from appointments',
                    value: fmt.money(Number(s.revenue_cents || 0), currency),
                    hint: revenueNote(s, currency),
                  },
                  { label: 'New clients', value: fmt.num(Number(s.new_clients || 0)) },
                  {
                    label: 'No-shows',
                    value: pct(noShow),
                    hint: noShow === null ? 'Of the appointments that were due' : `${fmt.num(Number(by.no_show || 0))} did not come`,
                    tone: noShow !== null && noShow > 0 ? 'warn' : undefined,
                  },
                  {
                    label: 'Booked online',
                    value: pct(online),
                    hint:
                      online === null
                        ? 'Of every appointment'
                        : `${fmt.num(Number(s.by_source?.online || 0))} of ${fmt.num(sources.total)}`,
                  },
                ]}
              />
              <Panel title="Appointments per day" hint="The ones that were not cancelled, on the calendar of the business.">
                {total ? (
                  <Chart
                    kind="bars"
                    label={`Appointments per day, ${when}: ${fmt.num(total)} in total`}
                    series={[{ label: 'Appointments', points: fillDays(s.by_day, first, last).map((d) => ({ x: d.date, y: d.count })) }]}
                    format={(v) => fmt.num(v)}
                  />
                ) : (
                  nothing
                )}
              </Panel>
              <div className="bk-two">
                <Panel title="How they ended" label="How they ended">
                  {ended.total ? <Donut rows={ended.rows} total={ended.total} label="Appointments by status" /> : nothing}
                </Panel>
                <Panel title="Where they came from" label="Where they came from">
                  {sources.total ? <Donut rows={sources.rows} total={sources.total} label="Appointments by origin" /> : nothing}
                </Panel>
                <Panel title="Top services" hint="Appointments and revenue" label="Top services">
                  {services.length ? (
                    <Rank rows={services} currency={currency} label="Top services" keyOf={(r) => r.service_id || r.name} />
                  ) : (
                    <Empty icon="tag" title="No service booked in this period" />
                  )}
                </Panel>
                <Panel title="Per person" hint="Appointments and revenue" label="Per person">
                  {people.length ? (
                    <Rank rows={people} currency={currency} label="Appointments per person" keyOf={(r) => r.staff_id || r.name} />
                  ) : (
                    <Empty icon="users" title="Nobody was booked in this period" />
                  )}
                </Panel>
              </div>
            </>
          );
        }}
      </Load>
    </>
  );
}
