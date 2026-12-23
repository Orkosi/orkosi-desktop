/**
 * _explore-live.jsx — Explore › Live: who is on the site now (the last five minutes), read again every ten seconds.
 *
 *   GET /api/customer-apps/:appId/insights/analytics/live
 */
import { api, itemOf } from '../../api.js';
import { Badge, Columns, Icon, Load, Panel, Skeleton, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { Ranked } from './_parts.jsx';
import { countryName, deviceWords, placeWords } from './_words.js';
import { deviceIconOf } from './r2-exp-model.js';

export function Live({ base }) {
  const read = useLoad(() => api.get(`${base}/analytics/live`), [base], { every: 10000 });
  return (
    <Load
      state={read}
      skeleton={
        <div className="ax-bones">
          <Skeleton tiles={3} />
          <Skeleton rows={4} cols={2} />
        </div>
      }
    >
      {(body) => {
        const { visitors, visits, views, countries = [], pages = [], hits = [], window_minutes: n = 5 } = itemOf(body);
        const hint = `Last ${n} minutes`;
        return (
          <>
            <Stats
              items={[
                { label: 'Visitors right now', value: fmt.num(visitors), hint },
                { label: 'Visits', value: fmt.num(visits), hint },
                { label: 'Page views', value: fmt.num(views), hint },
              ]}
            />
            <Columns>
              <Panel title="Countries" hint={hint}>
                <Ranked
                  label="Countries"
                  empty="Nobody online right now. This is read again every 10 seconds."
                  items={countries.map((c) => ({ key: c.country, label: countryName(c.country) || 'Unknown', value: c.visitors }))}
                />
              </Panel>
              <Panel title="Pages" hint={hint}>
                <Ranked
                  label="Pages"
                  empty="No page open right now."
                  items={pages.map((p) => ({ key: p.path, label: p.path, value: p.visitors }))}
                />
              </Panel>
            </Columns>
            <Panel title="Latest hits" hint="Newest first" flush>
              <Table
                label="Latest hits"
                rows={hits}
                keyOf={(h, i) => `${h.at}${i}`}
                empty={`Nothing in the last ${n} minutes.`}
                cols={[
                  { key: 'at', label: 'When', render: (h) => fmt.ago(h.at) },
                  { key: 'path', label: 'Page', mono: true, render: (h) => h.path || '/' },
                  { key: 'event', label: 'Event', render: (h) => (h.kind === 'event' ? <Badge tone="info">{h.name}</Badge> : '') },
                  { key: 'where', label: 'Where', render: placeWords },
                  {
                    key: 'device',
                    label: 'Device',
                    render: (h) => (
                      <span className="ax-marked">
                        <Icon name={deviceIconOf(h.device)} size={14} /> <span>{deviceWords(h.device)}</span>
                      </span>
                    ),
                  },
                ]}
              />
            </Panel>
          </>
        );
      }}
    </Load>
  );
}
